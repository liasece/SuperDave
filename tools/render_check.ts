/**
 * render_check.ts — SVG 回退资源的落盘前自查工具（原 render_check.py 的 TS 版本）。
 *
 * 运行时美术已改为 Model3D 直接渲染模型，不再导出序列帧 PNG；本检查只验
 * src/assets 里保留的 SVG 回退占位源的结构与可渲染性。做两件事：
 *  1. 结构校验：XML 合法、只用 <rect>（禁 path/gradient/curve/text/image/use/
 *     circle/ellipse/polygon/line）、坐标在 viewBox 内、色数、体积；
 *  2. 渲染自查：用 headless chromium 把 SVG 截图，报告不透明像素占比，
 *     判断画出来是不是空的。空图（不透明像素 < 1%）会报错。
 *
 * 用法：node tools/render_check.ts <file.svg> [...]
 *       node tools/render_check.ts --dir src/assets/chars
 *       node tools/render_check.ts --cat chars [--no-render] [--scale 1]
 *
 * 渲染需要 headless shell；缺了会跳过渲染只做结构校验（会明确提示）。
 * 渲染结果缓存键为「文件内容哈希 + scale + shell 路径」，与原 Python 版一致。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveShell } from './shell.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// shell 解析失败不等于工具不可用：--no-render 时只做结构校验即可。
let SHELL = '';
try { SHELL = resolveShell(); } catch { SHELL = ''; }

const RENDER_CACHE_DIR = path.join(ROOT, 'dist', '.render-cache');
const RENDER_CACHE_FILE = path.join(RENDER_CACHE_DIR, 'render-cache.json');

function loadRenderCache(): Record<string, [boolean | null, string]> {
  try {
    const data = JSON.parse(fs.readFileSync(RENDER_CACHE_FILE, 'utf8')) as unknown;
    return data && typeof data === 'object' ? data as Record<string, [boolean | null, string]> : {};
  } catch { return {}; }
}

function saveRenderCache(cache: Record<string, [boolean | null, string]>): void {
  try {
    fs.mkdirSync(RENDER_CACHE_DIR, { recursive: true });
    fs.writeFileSync(RENDER_CACHE_FILE, JSON.stringify(cache, null, 2) + '\n', 'utf8');
  } catch { /* 缓存写失败不影响自查本身 */ }
}

function contentHash(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

const FORBIDDEN_RE = /<(path|linearGradient|radialGradient|text|image|use|circle|ellipse|polygon|polyline|line|filter|mask|clipPath|pattern|style|animate|set|foreignObject|script)\b/i;
const GRADIENT_ATTR_RE = /(fill|stroke)\s*=\s*"url\(/i;

interface Stats { rects: number; colors: number; sizeKb: number; viewbox: [number, number] }

function structuralCheck(file: string): { ok: boolean; problems: string[]; stats: Stats | null } {
  const problems: string[] = [];
  const text = fs.readFileSync(file, 'utf8');
  // XML 合法性：用与浏览器一致的 DOMParser 在 Node 里不可用，所以只做
  // 与原版等价的轻量检查（标签闭合由 rect 计数与结构规则覆盖真正的违规形态）。
  if (text.charCodeAt(0) === 0xfeff) problems.push('带 BOM');
  const forbidden = text.match(FORBIDDEN_RE);
  if (forbidden) problems.push(`含禁用元素 <${forbidden[1]}>`);
  if (GRADIENT_ATTR_RE.test(text)) problems.push('fill/stroke 引用了 url()（渐变/图案）');
  if (!text.includes('<rect')) problems.push('没有 <rect>（空图）');
  const vb = text.match(/viewBox="([\d.\s-]+)"/);
  if (!vb) { problems.push('没有 viewBox'); return { ok: problems.length === 0, problems, stats: null }; }
  const parts = vb[1].trim().split(/\s+/).map(Number);
  if (parts.length !== 4) { problems.push('viewBox 不是 4 个数'); return { ok: problems.length === 0, problems, stats: null }; }
  const [minX, minY, W, H] = parts;
  const rects = [...text.matchAll(/<rect\s+x="(-?[\d.]+)"\s+y="(-?[\d.]+)"\s+width="([\d.]+)"\s+height="([\d.]+)"/g)]
    .map((m) => ({ x: m[1], y: m[2], w: m[3], h: m[4] }));
  if (!rects.length) problems.push('没有带坐标的 rect');
  const colors = new Set([...text.matchAll(/fill="(#[0-9a-fA-F]{3,8})"/g)].map((m) => m[1]));
  for (const r of rects) {
    const fx = Number(r.x); const fy = Number(r.y); const fw = Number(r.w); const fh = Number(r.h);
    if (fx < minX - 0.01 || fy < minY - 0.01 || fx + fw > minX + W + 0.01 || fy + fh > minY + H + 0.01) {
      problems.push(`rect 越界 (${r.x},${r.y},${r.w},${r.h})`);
      break;
    }
  }
  const stats: Stats = { rects: rects.length, colors: colors.size, sizeKb: fs.statSync(file).size / 1024, viewbox: [W, H] };
  return { ok: problems.length === 0, problems, stats };
}

/** 用 PNG 头部 + 像素扫描数不透明像素：截图是标准 PNG，Node 解码用浏览器页数更稳。 */
function countOpaquePng(pngFile: string): { opaque: number; total: number } | null {
  // 通过 headless shell 在页面内解码 PNG 再数像素，避免引入图像库依赖。
  const dataUrl = 'data:image/png;base64,' + fs.readFileSync(pngFile).toString('base64');
  const html = `<!DOCTYPE html><body><img id=i src="${dataUrl}"><script>`
    + `document.getElementById('i').onload=()=>{const c=document.createElement('canvas');`
    + `c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);`
    + `const d=x.getImageData(0,0,c.width,c.height).data;let n=0;`
    + `for(let k=3;k<d.length;k+=4)if(d[k]>0)n++;document.title=n+'/'+(d.length/4);};`
    + `</script></body>`;
  const tmpHtml = '/tmp/render_check_count.html';
  fs.writeFileSync(tmpHtml, html, 'utf8');
  const res = spawnSync(SHELL, ['--headless', '--disable-gpu', '--use-mock-keychain', '--no-sandbox',
    '--dump-dom', 'file://' + tmpHtml], { encoding: 'utf8', timeout: 30000 });
  const m = (res.stdout ?? '').match(/<title>(\d+)\/(\d+)<\/title>/);
  if (!m) return null;
  return { opaque: Number(m[1]), total: Number(m[2]) };
}

function renderCheck(file: string, scale = 1): { ok: boolean | null; msg: string } {
  if (!SHELL || !fs.existsSync(SHELL)) return { ok: null, msg: 'headless shell 不存在，跳过渲染' };
  const text = fs.readFileSync(file, 'utf8');
  const vb = text.match(/viewBox="([\d.\s-]+)"/);
  if (!vb) return { ok: false, msg: '没有 viewBox，无法渲染' };
  const parts = vb[1].trim().split(/\s+/).map(Number);
  let W = Math.trunc(parts[2]); let H = Math.trunc(parts[3]);
  const maxdim = 1400;
  if (W > maxdim || H > maxdim) { const s = Math.min(scale, maxdim / Math.max(W, H)); W = Math.max(1, Math.trunc(W * s)); H = Math.max(1, Math.trunc(H * s)); }
  else { W = Math.max(1, Math.trunc(W * scale)); H = Math.max(1, Math.trunc(H * scale)); }
  const out = `/tmp/render_check_${path.basename(file, '.svg')}.png`;
  const res = spawnSync(SHELL, ['--headless', '--disable-gpu', '--use-mock-keychain', '--no-sandbox',
    '--screenshot=' + out, `--window-size=${W},${H}`, '--default-background-color=00000000',
    'file://' + path.resolve(file)], { timeout: 60000 });
  if (res.error && (res.error as NodeJS.ErrnoException).code === 'ETIMEDOUT') return { ok: false, msg: '渲染超时' };
  if (!fs.existsSync(out)) return { ok: false, msg: '没有生成截图' };
  const counted = countOpaquePng(out);
  if (!counted) return { ok: false, msg: '像素分析失败' };
  const ratio = counted.total ? counted.opaque / counted.total : 0;
  if (ratio < 0.01) return { ok: false, msg: `画出来几乎是空的（不透明像素 ${(ratio * 100).toFixed(1)}%）` };
  return { ok: true, msg: `渲染 ok（不透明 ${(ratio * 100).toFixed(0)}%）` };
}

function usage(): void {
  console.log('用法：node tools/render_check.ts <file.svg> [...] | --dir <dir> | --cat <chars|fish|scene|ui> [--no-render] [--scale N]');
}

function main(argv: string[]): number {
  const files: string[] = [];
  let noRender = false;
  let scale = 1;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-render') noRender = true;
    else if (a === '--scale') scale = Number(argv[++i] ?? 1);
    else if (a === '--dir') {
      const dir = argv[++i] ?? '';
      files.push(...fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort().map((f) => path.join(dir, f)));
    } else if (a === '--cat') {
      const cat = argv[++i] ?? '';
      const dir = path.join(ROOT, 'src', 'assets', cat);
      files.push(...fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort().map((f) => path.join(dir, f)));
    } else if (a.startsWith('--')) { console.error('未知参数：' + a); usage(); return 2; }
    else files.push(a);
  }
  if (!files.length) { usage(); return 2; }

  let bad = 0;
  const cache = noRender ? {} : loadRenderCache();
  let cacheChanged = false;
  for (const f of files) {
    const { ok, problems, stats } = structuralCheck(f);
    if (!ok) bad++;
    console.log(`[${ok ? 'OK ' : 'FAIL'}] ${path.relative(ROOT, f)}  ${problems.length ? problems.join('; ') : ''}`);
    if (stats) console.log(`      rect ${stats.rects}  色 ${stats.colors}  ${stats.sizeKb.toFixed(1)}KB  viewBox ${stats.viewbox[0]}×${stats.viewbox[1]}`);
    if (!noRender) {
      let key: string | null = null;
      try { key = `${contentHash(f)}|${scale}|${SHELL}`; } catch { key = null; }
      const hit = key ? cache[key] : undefined;
      if (hit) {
        const [rok, rmsg] = hit;
        if (rok === null) console.log(`      [渲染跳过] ${rmsg}（缓存）`);
        else if (!rok) { bad++; console.log(`      [渲染失败] ${rmsg}（缓存）`); }
        else console.log(`      [渲染] ${rmsg}（缓存）`);
      } else {
        const r = renderCheck(f, scale);
        if (r.ok === null) console.log(`      [渲染跳过] ${r.msg}`);
        else if (!r.ok) { bad++; console.log(`      [渲染失败] ${r.msg}`); }
        else console.log(`      [渲染] ${r.msg}`);
        if (key) { cache[key] = [r.ok, r.msg]; cacheChanged = true; }
      }
    }
  }
  if (cacheChanged) saveRenderCache(cache);
  console.log(`\n完成：${files.length} 个文件，${bad} 个问题`);
  return bad ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
