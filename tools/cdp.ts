/**
 * cdp.ts — 验收套件共享的 CDP 引导层（唯一出处）。
 *
 * 历史问题：8 个套件文件各写了一遍「spawn headless shell → 等调试端口 →
 * 建 WebSocket → 挂消息监听 → Runtime/Page.enable → evalPage/check/waitFor」
 * 样板（合计约 400 行），且互有漂移：有的把 eval 异常吞掉只记日志，有的
 * 直接抛错；有的收控制台错误有的不收。修一处启动参数要改八个文件，漏一
 * 处就是隐形故障。样板自此只允许出现在这里，套件只写玩法断言。
 *
 * 每次启动使用独立的临时目录和由操作系统分配的端口，允许同一套件并发执行。
 *
 * 截图口径：s.shot() 默认不落盘（只返回 null），设 DAVE_SHOTS=1 才写
 * tools/shots/。验收看的是断言不是图片，截图是失败时的人工留证；
 * 以前每次跑完留 40 多张 PNG、还得人工分辨哪张是这次的。
 * tools/shots_test.ts 是唯一的纯截图套件，它用 { force: true } 强制落盘。
 *
 * 错误口径（与旧套件逐一对齐后收敛）：
 *  - 页面未捕获异常（Runtime.exceptionThrown）一律记入 s.errors；
 *  - Runtime.evaluate 的异常：s.ev() 记一次并返回 undefined，
 *    s.evStrict() 抛错（endings 一类靠抛错中断的探测用它）；
 *  - s.waitFor() 轮询期间的求值异常不记账（模块还没加载完是常态），
 *    等到超时由 s.ready() 统一抛错，文案带上表达式便于定位；
 *  - 控制台 error 默认不记账（旧 flow/systems/panels/tools 就是不收的，
 *    页面偶发 console.error 不应让验收误报）；需要收的套件传
 *    collectConsoleErrors: true（minigames/endings/settle）。
 *
 * 用法：
 *   import { launchSession } from './cdp.ts';
 *   const s = await launchSession({ profile: '/tmp/dave-systems' });
 *   try {
 *     await s.navigate(GAME_URL + '?autostart=hub');
 *     await s.ready("Game.state === 'hub'", 8000);
 *     const ok = await s.ev('Game.S.day === 1');
 *     s.check('第 1 天', ok === true);
 *   } finally { await s.close(); }
 *   s.finish('SYSTEMS DONE');
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveShell } from './shell.ts';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const GAME_URL = 'file://' + path.join(ROOT, 'dist', 'dave-demo.html');
export const SHOTS_DIR = path.join(ROOT, 'tools', 'shots');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 截图默认关闭；DAVE_SHOTS=1 时 s.shot() 才真正落盘。 */
export function shotsEnabled() {
  return process.env.DAVE_SHOTS === '1';
}

export interface LaunchSessionOptions {
  profile: string;
  label?: string;
  collectConsoleErrors?: boolean;
  ignoreErrorPattern?: RegExp | null;
}

export interface CdpSession {
  label: string;
  errors: string[];
  failed: number;
  chrome: import('node:child_process').ChildProcess;
  port: number;
  profile: string;
  send(method: string, params?: Record<string, unknown>): Promise<any>;
  ev(expression: string): Promise<any>;
  evQuiet(expression: string): Promise<any>;
  evStrict(expression: string): Promise<any>;
  sleep(ms: number): Promise<void>;
  check(name: string, ok: unknown, detail?: string): void;
  waitFor(expression: string, timeoutMs?: number, intervalMs?: number): Promise<boolean>;
  ready(expression: string, timeoutMs?: number, what?: string): Promise<unknown>;
  navigate(url: string): Promise<any>;
  reload(): Promise<any>;
  shot(name: string, opts?: { force?: boolean }): Promise<string | null>;
  key(type: string, code: string, keyCode?: number): Promise<void>;
  keyDown(code: string, keyCode?: number): Promise<void>;
  keyUp(code: string, keyCode?: number): Promise<void>;
  tapKey(code: string, keyCode?: number): Promise<void>;
  finish(doneMsg?: string): void;
  close(): Promise<void>;
}

export async function launchSession({
  profile,
  label = 'suite',
  collectConsoleErrors = false,
  ignoreErrorPattern = null,
}: LaunchSessionOptions): Promise<CdpSession> {
  if (!profile) throw new Error('launchSession 需要 profile（每个套件用自己唯一的 /tmp 目录，保证 localStorage 隔离）');

  const SHELL = resolveShell();
  // 调用方提供前缀。每个进程只会清理自己刚刚创建的目录。
  profile = fs.mkdtempSync(profile + '-');
  const chrome = spawn(SHELL, [
    '--headless', '--disable-gpu', '--use-mock-keychain', '--no-first-run',
    '--user-data-dir=' + profile, '--remote-debugging-port=0',
    '--window-size=1280,720', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  // 只接受本进程启动时宣布的地址。探测固定端口会在两组验收并行时误连其他页面。
  let port = 0;
  let message = '';
  chrome.stderr.setEncoding('utf8');
  chrome.stderr.on('data', (chunk: string) => {
    if (port) return;
    message = (message + chunk).slice(-4096);
    const ready = message.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
    if (ready) port = Number(ready[1]);
  });

  let msgId = 0;
  const pending = new Map<number, { resolve: (v: any) => void; reject: (e: unknown) => void }>();
  let ws: WebSocket | null = null;
  const errors: string[] = [];

  const s = {
    label,
    errors,
    failed: 0,
    chrome,
    port,
    profile,
  } as unknown as CdpSession & Record<string, any>;

  const recordError = (text: unknown): void => {
    const t = String(text);
    if (ignoreErrorPattern && ignoreErrorPattern.test(t)) return;
    errors.push(t);
  };

  const send = (method: string, params: Record<string, unknown> = {}): Promise<any> => new Promise<any>((resolve, reject) => {
    const id = ++msgId;
    pending.set(id, { resolve, reject });
    if (!ws) throw new Error('CDP WebSocket 未连接');
    ws.send(JSON.stringify({ id, method, params }));
  });
  s.send = send;

  // 求值内核：record=true 时把求值异常记入 s.errors（直调用语义），
  // waitFor 轮询用 record=false，避免模块加载期的正常未就绪刷爆错误账。
  const rawEval = async (expression, record) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      const text = d.exception && d.exception.description ? String(d.exception.description) : String(d.text);
      if (record) recordError(text);
      return { exception: text, value: undefined };
    }
    return { exception: null, value: r.result && r.result.value };
  };

  s.ev = async (expression) => (((await rawEval(expression, true) as any)) as any).value;
  // 静默求值：异常既不抛错也不记账，只回 undefined。仅 flow_test 用它对齐
  // 原 ev() 语义（它的断言读的是返回值，页面未捕获异常仍由事件通道记账）。
  s.evQuiet = async (expression) => (((await rawEval(expression, false) as any)) as any).value;
  s.sleep = async (ms: number) => { await sleep(ms); };
  s.evStrict = async (expression) => {
    const r = (await rawEval(expression, false) as any);
    if (r.exception) throw new Error(r.exception);
    return r.value;
  };

  s.check = (name, ok, detail) => {
    const good = !!ok;
    console.log(`${good ? 'OK  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
    if (!good) s.failed++;
    return good;
  };

  s.waitFor = async (expression, timeoutMs = 8000, intervalMs = 150) => {
    const deadline = Date.now() + timeoutMs;
    let last;
    for (;;) {
      const r = (await rawEval(expression, false) as any);
      last = r.value;
      if (last) return last;
      if (Date.now() >= deadline) return last;
      await sleep(intervalMs);
    }
  };

  // 等到条件成立为止，超时抛错并带出表达式——套件开头等模块就绪用它，
  // 取代旧套件「40 次循环等 ready、等不到也假装没事继续往下跑」的写法。
  s.ready = async (expression, timeoutMs = 10000, what = '页面就绪') => {
    const v = await s.waitFor(expression, timeoutMs);
    if (!v) throw new Error(`${what}超时（${timeoutMs}ms）：${expression}`);
    return v;
  };

  s.navigate = (url) => send('Page.navigate', { url });
  s.reload = () => send('Page.reload');

  s.shot = async (name, { force = false } = {}) => {
    if (!force && !shotsEnabled()) return null;
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    const file = name.endsWith('.png') ? name : name + '.png';
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS_DIR, file), Buffer.from(r.data, 'base64'));
    console.log('shot:', file);
    return file;
  };

  s.key = async (type, code, keyCode = 0) => {
    // key 字段必须与真实按键一致：Space→' '，Digit1→'1'，KeyS→'s'
    let k = ' ';
    if (code.startsWith('Digit')) k = code.slice(5);
    else if (code.startsWith('Key')) k = code.slice(3).toLowerCase();
    else if (code.length === 1) k = code;
    await send('Input.dispatchKeyEvent', { type, code, key: k, windowsVirtualKeyCode: keyCode });
  };
  s.keyDown = (code, keyCode = 0) => s.key('keyDown', code, keyCode);
  s.keyUp = (code, keyCode = 0) => s.key('keyUp', code, keyCode);
  s.tapKey = async (code, keyCode = 0) => { await s.keyDown(code, keyCode); await s.keyUp(code, keyCode); };

  s.finish = (doneMsg) => {
    if (errors.length) console.log('page errors:\n  ' + errors.slice(0, 8).join('\n  '));
    if (s.failed || errors.length) {
      console.log(`${label.toUpperCase()} FAILURES: ${s.failed}${errors.length ? `（页面错误 ${errors.length} 条）` : ''}`);
      process.exitCode = 1;
      return false;
    }
    console.log(doneMsg);
    return true;
  };

  s.close = async () => {
    try { if (ws) ws.close(); } catch (e) { /* 已关过 */ }
    try { chrome.kill('SIGKILL'); } catch (e) { /* 已退出 */ }
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 清理失败不冒充测试失败 */ }
  };

  // ---- 等调试端口起来，再建 WebSocket 并先挂监听后发命令 ----
  // 顺序不能反：监听挂在首批命令之后时，它们的响应无人接收会直接死锁
  // （cdp_test 曾经踩过这个坑）。
  const deadline = Date.now() + 10000;
  let pageTarget: { webSocketDebuggerUrl: string } | undefined;
  while (Date.now() < deadline && chrome.exitCode === null && !pageTarget) {
    if (port) {
      try {
        const list = await (await fetch('http://127.0.0.1:' + port + '/json')).json();
        pageTarget = list.find((t) => t.type === 'page');
      } catch {
        // 调试服务刚开始监听时，首个页面可能还没有注册。
      }
    }
    if (!pageTarget) await sleep(100);
  }
  if (!pageTarget) {
    await s.close();
    throw new Error('浏览器未在 10 秒内提供调试页面，程序路径为 ' + SHELL);
  }
  s.port = port;
  ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  ws.addEventListener('close', () => {
    for (const request of pending.values()) request.reject(new Error('浏览器调试连接已断开'));
    pending.clear();
  });
  ws.addEventListener('message', (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.id && pending.has(m.id)) {
      const hit = pending.get(m.id);
      pending.delete(m.id);
      if (!hit) return;
      if (m.error) hit.reject(new Error(m.error.message)); else hit.resolve(m.result as any);
      return;
    }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      recordError(d.exception && d.exception.description ? d.exception.description : d.text);
    } else if (collectConsoleErrors && m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      recordError(m.params.args.map((a) => a.value || a.description || '').join(' '));
    }
  });
  try {
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    await send('Runtime.enable');
    await send('Page.enable');
    return s;
  } catch (error) {
    await s.close();
    throw error;
  }
}
