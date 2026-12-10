/**
 * contact_sheet.ts — 把一个类别目录里的 SVG 渲染成一张拼图，方便肉眼批量检查。
 * （原 contact_sheet.py 的 TS 版本：截图仍由 headless shell 完成，拼图改在
 * 浏览器页面里用 Canvas 拼成，所以不再依赖 Pillow。）
 *
 * 每个 SVG 先截成 PNG（限制最大边 200px），再按六列网格拼成一张图，
 * 每格下方标注文件名。输出到 /tmp/contact_<cat>.png。
 *
 * 用法：node tools/contact_sheet.ts chars|fish|scene|ui
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveShell } from './shell.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHELL = resolveShell();
const CELL = 200;
const PAD = 8;
const LABEL_H = 16;

function renderOne(file: string, outPng: string): boolean {
  const text = fs.readFileSync(file, 'utf8');
  const vb = text.match(/viewBox="([\d.\s-]+)"/);
  if (!vb) return false;
  const parts = vb[1].trim().split(/\s+/).map(Number);
  const W = Math.trunc(parts[2]); const H = Math.trunc(parts[3]);
  const scale = Math.min(1, CELL / Math.max(W, H));
  const winW = Math.max(1, Math.trunc(W * scale));
  const winH = Math.max(1, Math.trunc(H * scale));
  spawnSync(SHELL, ['--headless', '--disable-gpu', '--use-mock-keychain', '--no-sandbox',
    '--screenshot=' + outPng, `--window-size=${winW},${winH}`,
    '--default-background-color=00000000', 'file://' + path.resolve(file)], { timeout: 90000 });
  return fs.existsSync(outPng);
}

function main(): number {
  const cat = process.argv[2] ?? 'ui';
  const dir = path.join(ROOT, 'src', 'assets', cat);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.svg')).sort().map((f) => path.join(dir, f));
  if (!files.length) { console.log('没有文件', cat); return 1; }

  const cells: Array<{ label: string; dataUrl: string | null }> = [];
  files.forEach((f, i) => {
    const tmp = `/tmp/_cs_${i}.png`;
    const ok = renderOne(f, tmp);
    cells.push({
      label: path.basename(f, '.svg'),
      dataUrl: ok ? 'data:image/png;base64,' + fs.readFileSync(tmp).toString('base64') : null,
    });
  });

  const cols = Math.min(6, cells.length);
  const rows = Math.ceil(cells.length / cols);
  const sheetW = cols * (CELL + PAD) + PAD;
  const sheetH = rows * (CELL + LABEL_H + PAD) + PAD;
  const payload = JSON.stringify({ cells, cols, sheetW, sheetH, cell: CELL, pad: PAD, labelH: LABEL_H });
  const html = `<!DOCTYPE html><body><canvas id=c width=${sheetW} height=${sheetH}></canvas><script>`
    + `const D=${payload};const x=c.getContext('2d');x.fillStyle='#141e2a';x.fillRect(0,0,D.sheetW,D.sheetH);`
    + `let done=0;const finish=()=>{if(++done>=D.cells.length){const a=document.createElement('a');`
    + `a.href=c.toDataURL('image/png');a.download='sheet.png';a.textContent='READY';document.body.appendChild(a);}};`
    + `D.cells.forEach((cell,i)=>{const r=Math.floor(i/D.cols),col=i%D.cols;`
    + `const px=D.pad+col*(D.cell+D.pad),py=D.pad+r*(D.cell+D.labelH+D.pad);`
    + `x.fillStyle='#dcecf7';x.font='11px system-ui';x.fillText(cell.label,px,py+D.cell+12);`
    + `if(!cell.dataUrl){finish();return;}const img=new Image();`
    + `img.onload=()=>{const s=Math.min(D.cell/img.width,D.cell/img.height,1);`
    + `x.drawImage(img,px+(D.cell-img.width*s)/2,py+(D.cell-img.height*s)/2,img.width*s,img.height*s);finish();};`
    + `img.onerror=finish;img.src=cell.dataUrl;});`
    + `</script></body>`;
  const pagePath = '/tmp/contact_sheet_page.html';
  fs.writeFileSync(pagePath, html, 'utf8');
  const out = `/tmp/contact_${cat}.png`;
  const res = spawnSync(SHELL, ['--headless', '--disable-gpu', '--use-mock-keychain', '--no-sandbox',
    '--screenshot=' + out, `--window-size=${sheetW},${sheetH}`, '--virtual-time-budget=30000',
    'file://' + pagePath], { timeout: 120000, encoding: 'utf8' });
  if (!fs.existsSync(out)) { console.error('拼图失败', res.stderr ?? ''); return 1; }
  console.log(out, `${sheetW}x${sheetH}`);
  return 0;
}

process.exitCode = main();
