/**
 * run.ts — 验收套件并发运行器：把套件子进程并行跑起来后统一汇总。
 *
 * 历史问题：`make test` 用 `&&` 把 9 个套件串行排队，每个套件都要自己
 * spawn 一遍 headless shell 并空转等待，墙钟时间全是等待而不是断言
 * （实测串行约 115 秒，其中 flow 与 endings 两套件占七成以上）。
 * 套件之间没有共享状态（各自独立的调试端口与 /tmp PROFILE，见 cdp.ts），
 * 并发跑是安全的；runner 限制并发数（默认 4，可用 --jobs 或 DAVE_JOBS 调），
 * 每个套件的输出独立缓冲，跑完按套件整段打印，不再满屏交错。
 *
 * 每个套件有硬超时（默认 240 秒，--timeout 或 DAVE_TEST_TIMEOUT_MS 可调），
 * 超时强杀并记失败，避免某个套件卡在页面等待里拖垮整轮验收。
 *
 * 用法：
 *   node tools/run.ts smoke single flow        # 跑指定的套件（stem 或文件名均可）
 *   node tools/run.ts --jobs 2 systems panels  # 限制并发为 2
 *   make test-fast / make test-full             # Makefile 已封装分组
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SUITES: Record<string, string> = {
  architecture: 'architecture_test.ts',
  gameplay: 'gameplay_test.ts',
  voyage: 'voyage_test.ts',
  voyage_browser: 'voyage_browser_test.ts',
  lifecycle: 'lifecycle_test.ts',
  smoke: 'smoke.ts',
  reef: 'reef_test.ts',
  single: 'single_test.ts',
  flow: 'flow_test.ts',
  systems: 'systems_test.ts',
  panels: 'panels_test.ts',
  tools: 'tools_test.ts',
  minigames: 'minigames_test.ts',
  endings: 'endings_test.ts',
  settle: 'systems_settle_test.ts',
  systems_settle: 'systems_settle_test.ts',
  shots: 'shots_test.ts',
  sceneui: 'scene_ui_test.ts',
  service: 'service_test.ts',
  preview: 'preview_test.ts',
};

function parseArgs(argv) {
  const opts = {
    jobs: Number(process.env.DAVE_JOBS || 4),
    timeoutMs: Number(process.env.DAVE_TEST_TIMEOUT_MS || 240000),
    names: [] as string[],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--jobs') opts.jobs = Number(argv[++i]);
    else if (a === '--timeout') opts.timeoutMs = Number(argv[++i]);
    else if (a.startsWith('--jobs=')) opts.jobs = Number(a.slice(7));
    else if (a.startsWith('--timeout=')) opts.timeoutMs = Number(a.slice(10));
    else opts.names.push(a);
  }
  if (!Number.isFinite(opts.jobs) || opts.jobs < 1) opts.jobs = 4;
  if (!Number.isFinite(opts.timeoutMs) || opts.timeoutMs < 1000) opts.timeoutMs = 240000;
  return opts;
}

function resolveSuite(name) {
  const stem = name.replace(/\.ts$/, '').replace(/_test$/, '');
  const key = SUITES[stem] || SUITES[name];
  if (key) return { stem, file: path.join(ROOT, 'tools', key) };
  const asPath = path.isAbsolute(name) ? name : path.join(ROOT, 'tools', path.basename(name));
  if (fs.existsSync(asPath)) return { stem: path.basename(name).replace(/\.ts$/, '').replace(/_test$/, ''), file: asPath };
  throw new Error(`未知套件「${name}」。可用：${Object.keys(SUITES).join(', ')}`);
}

function runOne(suite, timeoutMs) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [suite.file], { cwd: ROOT, env: process.env });
    let out = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGKILL'); } catch (e) { /* 已退出 */ }
    }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ stem: suite.stem, code: -1, ms: Date.now() - started, out: out + String(e && e.message), timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ stem: suite.stem, code: timedOut ? -1 : (code ?? -1), ms: Date.now() - started, out, timedOut });
    });
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.names.length) {
    console.error('用法：node tools/run.ts [--jobs N] [--timeout MS] <套件...>');
    process.exitCode = 2;
    return;
  }
  const suites = opts.names.map((n) => resolveSuite(n));
  const started = Date.now();
  const results: any[] = [];
  let next = 0;

  const worker = async () => {
    while (next < suites.length) {
      const suite = suites[next++];
      const r = (await runOne(suite, opts.timeoutMs)) as any;
      results.push(r);
      const secs = (r.ms / 1000).toFixed(1);
      const tag = r.timedOut ? '超时强杀' : `exit ${r.code}`;
      console.log(`===== ${r.stem} · ${secs}s · ${tag} =====`);
      process.stdout.write(r.out.endsWith('\n') || !r.out ? r.out : r.out + '\n');
    }
  };

  const workers = Array.from({ length: Math.min(opts.jobs, suites.length) }, () => worker());
  await Promise.all(workers);

  const passed = results.filter((r) => r.code === 0 && !r.timedOut).length;
  const total = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`===== run.ts：${passed}/${results.length} 通过，总耗时 ${total}s（并发上限 ${opts.jobs}） =====`);
  if (passed !== results.length) process.exitCode = 1;
}

main().catch((e) => { console.error('run.ts FAIL:', e.message); process.exitCode = 1; });
