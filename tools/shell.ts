/**
 * shell.ts — 验收脚本共享的 headless shell 解析（唯一出处）。
 *
 * 历史问题：同一个硬编码路径（ms-playwright 缓存 + 版本号 1243）在 9 个
 * 工具脚本里各写一遍，Playwright 升级或换机器时全部静默失效，改路径时
 * 漏改一处就是隐形故障。此后版本号与搜索路径只允许在这里出现。
 *
 * 解析顺序：
 *  1) 环境变量 DAVE_SHELL（显式指定，任何平台可用）；
 *  2) ms-playwright 缓存中版本号最高的一个 chromium_headless_shell-*，
 *     逐个候选子目录探活可执行文件（允许缓存里堆多个版本）；
 *  3) 兜底：给出一眼可懂的错误（安装方法+版本号钉子策略见 README 验收节）。
 *
 * 版本钉子策略：路径通配取最高版本，不在此钉死编号；README 写「需要
 * Playwright 的 chromium headless shell，安装后自动发现」即可与代码对齐。
 */
import fs from 'node:fs';
import path from 'node:path';

export function resolveShell() {
  const fromEnv = process.env.DAVE_SHELL;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  const cache = path.join(process.env.HOME || '', 'Library/Caches/ms-playwright');
  let best: any = null;
  if (fs.existsSync(cache)) {
    for (const name of fs.readdirSync(cache)) {
      const m = /^chromium_headless_shell-(\d+)$/.exec(name);
      if (!m) continue;
      const ver = Number(m[1]);
      const cand = path.join(cache, name, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell');
      if (fs.existsSync(cand) && (!best || ver > best.ver)) best = { ver, cand };
    }
  }
  if (best) return best.cand;

  throw new Error(
    '找不到 Playwright 的 chromium headless shell。安装方法：npx playwright install chromium（会写入 ~/Library/Caches/ms-playwright/），' +
    '或设置环境变量 DAVE_SHELL=/path/to/chrome-headless-shell 后重跑。');
}
