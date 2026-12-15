import { H, W, WALK_TOP, WALK_BOTTOM } from '../../../data/hub.ts';
import { hubHash, HUB_SHORE, HUB_SAND_BOT, HUB_SAND_TOP } from './shore.ts';

/* 木栈道板：沿街道方向铺板，近端板更宽（纵深越大投影越宽）。 */
const deckEdges = [WALK_TOP, 513, 527, 542, 558, 575, 593, 613, WALK_BOTTOM];
const HUB_DECK_ROWS = deckEdges.slice(0, -1).map((y, i) => [y, deckEdges[i + 1] - y]);
const HUB_DECK_TONES = ['#b79363', '#a88455', '#c19c6c', '#af8d5e', '#bd9967', '#a58257', '#c5a273', '#b18f60'];

function drawHubTufts(ctx: CanvasRenderingContext2D, cx: number, baseY: number, cell: number, color: string, tip: string) {
  const c0 = Math.floor((cx - 60) / cell);
  const c1 = Math.ceil((cx + W + 60) / cell);
  for (let c = c0; c <= c1; c++) {
    const h = hubHash(c * 2.9 + baseY);
    if (h < 0.26) continue;
    const px = c * cell + h * cell * 0.8;
    for (let b = 0; b < 3; b++) {
      const dx = (b - 1) * 3 + (hubHash(c * 3.7 + b) - 0.5) * 2;
      const bh = (5 + hubHash(c * 5.7 + baseY + b) * 9) * (b === 1 ? 1.15 : 0.8);
      ctx.fillStyle = b === 1 ? tip : color;
      ctx.fillRect(px + dx, baseY - bh, 2, bh);
    }
  }
}

/* 近景棕榈叶：从画面下缘长出来，给栈道加一层前景框。 */
function drawHubFrond(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, color: string) {
  ctx.strokeStyle = '#2b5734';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + len * 0.18, y - len * 0.6, x + len * 0.42, y - len * 0.92);
  ctx.stroke();
  for (let i = 0; i < 7; i++) {
    const p = 0.18 + (i / 6) * 0.72;
    const bx = x + len * 0.42 * p;
    const by = y - len * 0.92 * p;
    const size = len * (0.30 - p * 0.12);
    ctx.fillStyle = i % 2 ? color : '#204a2c';
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + size * 0.5, by - size * 0.45, bx + size, by - size * 0.1);
    ctx.quadraticCurveTo(bx + size * 0.5, by + size * 0.35, bx, by);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx - size * 0.5, by - size * 0.45, bx - size, by - size * 0.1);
    ctx.quadraticCurveTo(bx - size * 0.5, by + size * 0.35, bx, by);
    ctx.closePath();
    ctx.fill();
  }
}

export function drawGround(ctx: CanvasRenderingContext2D, cx: number) {
  /* 近景四层：浅水木桩与湿沙 → 草地缓坡 → 木栈道 → 前景草坡与棕榈叶。
   * 板缝、木纹、草丛、灌木全部按世界格锚定，角色横移时纹理连续推移，
   * 既不会塌成一整块平色，也不会出现跳动重排。 */
  const x0 = cx - 60, x1 = cx + W + 60;
  /* 浅水木桩 */
  for (let c = Math.floor((cx - 60) / 150); c <= Math.ceil((cx + W + 60) / 150); c++) {
    const h = hubHash(c * 5.1);
    if (h < 0.3) continue;
    const px = c * 150 + h * 70;
    const top = 450 - h * 10;
    ctx.fillStyle = '#7a5a3a';
    ctx.fillRect(px, top, 5, HUB_SHORE + 4 - top);
    ctx.fillStyle = '#5c4128';
    ctx.fillRect(px, top, 2, HUB_SHORE + 4 - top);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(px + 5, HUB_SHORE - 2, 3, 7);
    /* 系缆桩顶的绳圈 */
    ctx.fillStyle = '#c8b088';
    ctx.fillRect(px - 1, top - 2, 7, 2);
  }
  /* 湿沙 */
  ctx.fillStyle = '#e7d7a6';
  ctx.fillRect(x0, HUB_SAND_TOP, x1 - x0, HUB_SAND_BOT - HUB_SAND_TOP);
  const wet = ctx.createLinearGradient(0, HUB_SAND_TOP, 0, HUB_SAND_TOP + 24);
  wet.addColorStop(0, 'rgba(120,152,144,0.42)');
  wet.addColorStop(1, 'rgba(120,152,144,0)');
  ctx.fillStyle = wet;
  ctx.fillRect(x0, HUB_SAND_TOP, x1 - x0, 24);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  for (let wx = Math.floor(x0 / 23) * 23; wx < x1; wx += 23) {
    const h = hubHash(wx * 0.07);
    ctx.fillRect(wx + h * 12, HUB_SAND_TOP + 4 + h * 14, 2 + h * 2, 1.5);
  }
  /* 滩石与贝壳：断续的小体块让沙滩有细节 */
  for (let c = Math.floor((cx - 60) / 74); c <= Math.ceil((cx + W + 60) / 74); c++) {
    const h = hubHash(c * 3.7);
    if (h < 0.42) continue;
    const px = c * 74 + h * 50;
    const py = HUB_SAND_TOP + 5 + hubHash(c * 5.1) * 11;
    const r = 2.5 + h * 3.5;
    ctx.fillStyle = h > 0.72 ? '#9aa096' : '#8a9188';
    ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.ellipse(px - r * 0.28, py - r * 0.3, r * 0.44, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  }
  for (let c = Math.floor((cx - 60) / 53); c <= Math.ceil((cx + W + 60) / 53); c++) {
    const h = hubHash(c * 6.3);
    if (h < 0.55) continue;
    const px = c * 53 + h * 36;
    const py = HUB_SAND_TOP + 8 + hubHash(c * 9.9) * 8;
    ctx.fillStyle = h > 0.8 ? '#f0e0c4' : '#e6d3b4';
    ctx.fillRect(px, py, 3, 2);
  }
  /* 搁浅的小艇：给海港一个近景的人造物锚点 */
  for (let c = Math.floor((cx - 60) / 420); c <= Math.ceil((cx + W + 60) / 420); c++) {
    const h = hubHash(c * 15.1);
    if (h < 0.5) continue;
    const px = c * 420 + h * 220;
    const py = HUB_SAND_TOP + 2;
    ctx.fillStyle = 'rgba(40,60,50,0.2)';
    ctx.fillRect(px - 22, py + 1, 44, 4);
    ctx.fillStyle = '#c85f42';
    ctx.beginPath();
    ctx.moveTo(px - 24, py);
    ctx.lineTo(px + 24, py);
    ctx.lineTo(px + 18, py + 9);
    ctx.lineTo(px - 18, py + 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f0e6d2';
    ctx.fillRect(px - 24, py, 48, 2);
    ctx.fillStyle = '#8a442f';
    ctx.fillRect(px - 2, py - 9, 3, 9);
  }
  /* 草地缓坡 */
  ctx.fillStyle = '#6f9a4e';
  ctx.fillRect(x0, HUB_SAND_BOT, x1 - x0, WALK_TOP - HUB_SAND_BOT);
  const gg = ctx.createLinearGradient(0, HUB_SAND_BOT, 0, WALK_TOP);
  gg.addColorStop(0, 'rgba(255,240,180,0.18)');
  gg.addColorStop(1, 'rgba(40,70,36,0.18)');
  ctx.fillStyle = gg;
  ctx.fillRect(x0, HUB_SAND_BOT, x1 - x0, WALK_TOP - HUB_SAND_BOT);
  drawHubTufts(ctx, cx, HUB_SAND_BOT + 3, 54, '#5b8840', '#8fbc63');
  /* 灌木：几簇热带灌木压在草地与栈道交界 */
  for (let c = Math.floor((cx - 60) / 190); c <= Math.ceil((cx + W + 60) / 190); c++) {
    const h = hubHash(c * 4.3);
    if (h < 0.45) continue;
    const px = c * 190 + h * 120;
    const py = HUB_SAND_BOT + 5;
    const r = 9 + h * 8;
    ctx.fillStyle = '#3f6f3a';
    ctx.beginPath(); ctx.arc(px - r * 0.4, py, r, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(px + r * 0.4, py + 1, r * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4f8846';
    ctx.beginPath(); ctx.arc(px - r * 0.2, py - r * 0.35, r * 0.7, 0, Math.PI * 2); ctx.fill();
  }
  /* 栈道后缘：分段石缘 + 木桩护栏，避免一条横直的硬线贯穿全画面 */
  for (let c = Math.floor((cx - 60) / 46); c <= Math.ceil((cx + W + 60) / 46); c++) {
    const h = hubHash(c * 8.9);
    const px = c * 46;
    const tone = h > 0.5 ? '#9aa39a' : '#8b948b';
    ctx.fillStyle = tone;
    ctx.fillRect(px, WALK_TOP - 7 + h * 1.5, 45, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(px, WALK_TOP - 7 + h * 1.5, 45, 1.5);
    ctx.fillStyle = 'rgba(40,52,46,0.22)';
    ctx.fillRect(px + 43, WALK_TOP - 7 + h * 1.5, 2, 7);
  }
  /* 草坡与栈道之间的一排矮草，把石缘和木板分开 */
  for (let c = Math.floor((cx - 60) / 26); c <= Math.ceil((cx + W + 60) / 26); c++) {
    const h = hubHash(c * 12.7);
    if (h < 0.4) continue;
    const px = c * 26 + h * 16;
    ctx.fillStyle = h > 0.72 ? '#6ba247' : '#4f8438';
    ctx.fillRect(px, WALK_TOP - 9, 2, 7);
  }
  /* 板面 */
  for (let i = 0; i < HUB_DECK_ROWS.length; i++) {
    const ry = HUB_DECK_ROWS[i][0];
    const rh = HUB_DECK_ROWS[i][1];
    ctx.fillStyle = HUB_DECK_TONES[i];
    ctx.fillRect(x0, ry, x1 - x0, rh);
    ctx.fillStyle = 'rgba(60,34,16,0.28)';
    ctx.fillRect(x0, ry + rh - 2, x1 - x0, 2);
    ctx.fillStyle = 'rgba(255,238,198,0.14)';
    ctx.fillRect(x0, ry, x1 - x0, 1.5);
  }
  /* 栈道后缘的暗部：让板面有厚度 */
  const back = ctx.createLinearGradient(0, WALK_TOP, 0, WALK_TOP + 44);
  back.addColorStop(0, 'rgba(22,42,50,0.28)');
  back.addColorStop(1, 'rgba(22,42,50,0)');
  ctx.fillStyle = back;
  ctx.fillRect(x0, WALK_TOP, x1 - x0, 44);
  /* 斜射的日光：越靠近画面右侧越暖亮，与太阳在屏幕右上方对得上 */
  const sunWash = ctx.createLinearGradient(cx, 0, cx + W, 0);
  sunWash.addColorStop(0, 'rgba(255,214,140,0)');
  sunWash.addColorStop(0.55, 'rgba(255,220,150,0.06)');
  sunWash.addColorStop(1, 'rgba(255,226,160,0.14)');
  ctx.fillStyle = sunWash;
  ctx.fillRect(x0, WALK_TOP, x1 - x0, WALK_BOTTOM - WALK_TOP);
  /* 板缝：每排只在少数位置断开，接缝错开，读作顺着街铺的长条木板，
   * 而不是一层层的砖墙。 */
  for (let i = 0; i < HUB_DECK_ROWS.length; i++) {
    const ry = HUB_DECK_ROWS[i][0];
    const rh = HUB_DECK_ROWS[i][1];
    const pitch = 150 + i * 26;
    for (let c = Math.floor((cx - 60) / pitch); c <= Math.ceil((cx + W + 60) / pitch); c++) {
      const jx = c * pitch + (hubHash(c * 2.3 + i * 11) - 0.5) * 40;
      ctx.fillStyle = 'rgba(66,38,17,0.34)';
      ctx.fillRect(jx, ry, 2, rh);
      ctx.fillStyle = 'rgba(255,240,206,0.16)';
      ctx.fillRect(jx + 2, ry + 1, 1.5, rh - 3);
    }
  }
  /* 木纹与钉头：按世界格锚定 */
  for (let c = Math.floor((cx - 60) / 31); c <= Math.ceil((cx + W + 60) / 31); c++) {
    const h = hubHash(c * 9.1);
    if (h < 0.42) continue;
    const px = c * 31;
    const row = Math.floor(hubHash(c * 4.4) * HUB_DECK_ROWS.length);
    const ry = HUB_DECK_ROWS[row][0];
    const rh = HUB_DECK_ROWS[row][1];
    const py = ry + 3 + hubHash(c * 7.7) * (rh - 7);
    ctx.fillStyle = 'rgba(92,56,26,0.16)';
    ctx.fillRect(px, py, 8 + hubHash(c * 3.3) * 16, 1.5);
    ctx.fillStyle = 'rgba(60,38,18,0.3)';
    ctx.fillRect(px + 2, ry + rh * 0.5, 2, 2);
  }
  /* 栈道前沿封边与投在前坡上的阴影 */
  ctx.fillStyle = '#7d5533';
  ctx.fillRect(x0, WALK_BOTTOM, x1 - x0, 9);
  ctx.fillStyle = 'rgba(255,226,180,0.16)';
  ctx.fillRect(x0, WALK_BOTTOM, x1 - x0, 1.5);
  ctx.fillStyle = '#5c3f26';
  ctx.fillRect(x0, WALK_BOTTOM + 7, x1 - x0, 2);
  /* 前景草坡 */
  ctx.fillStyle = '#5f8a44';
  ctx.fillRect(x0, WALK_BOTTOM + 9, x1 - x0, H - (WALK_BOTTOM + 9));
  const fg = ctx.createLinearGradient(0, WALK_BOTTOM + 9, 0, H);
  fg.addColorStop(0, 'rgba(28,58,32,0)');
  fg.addColorStop(1, 'rgba(18,44,26,0.5)');
  ctx.fillStyle = fg;
  ctx.fillRect(x0, WALK_BOTTOM + 9, x1 - x0, H - (WALK_BOTTOM + 9));
  const sh = ctx.createLinearGradient(0, WALK_BOTTOM + 9, 0, WALK_BOTTOM + 34);
  sh.addColorStop(0, 'rgba(24,40,30,0.32)');
  sh.addColorStop(1, 'rgba(24,40,30,0)');
  ctx.fillStyle = sh;
  ctx.fillRect(x0, WALK_BOTTOM + 9, x1 - x0, 26);
  drawHubTufts(ctx, cx, WALK_BOTTOM + 13, 34, '#4a7636', '#79a952');
  /* 前景坡上的草丛簇：几撮高草压住画面下沿 */
  for (let c = Math.floor((cx - 60) / 118); c <= Math.ceil((cx + W + 60) / 118); c++) {
    const h = hubHash(c * 11.3);
    if (h < 0.34) continue;
    const px = c * 118 + h * 84;
    const py = H + 4;
    for (let b = 0; b < 4; b++) {
      const lean = (hubHash(c * 13.9 + b) - 0.5) * 12;
      const bh = 16 + hubHash(c * 17.1 + b) * 26;
      ctx.fillStyle = b % 2 ? '#3f6b31' : '#4d7f3a';
      ctx.beginPath();
      ctx.moveTo(px + (b - 1.5) * 5, py);
      ctx.quadraticCurveTo(px + (b - 1.5) * 5 + lean * 0.4, py - bh * 0.6, px + (b - 1.5) * 5 + lean, py - bh);
      ctx.lineTo(px + (b - 1.5) * 5 + lean + 2.4, py - bh);
      ctx.quadraticCurveTo(px + (b - 1.5) * 5 + lean * 0.4 + 2, py - bh * 0.6, px + (b - 1.5) * 5 + 2.4, py);
      ctx.closePath();
      ctx.fill();
    }
  }
  /* 近景棕榈叶：给栈道加一层前景框。间距刻意不均匀，避免读成排成行的装饰。 */
  for (let c = Math.floor((cx - 60) / 260); c <= Math.ceil((cx + W + 60) / 260); c++) {
    const h = hubHash(c * 3.9);
    if (h < 0.24) continue;
    const px = c * 260 + h * 190;
    const flip = h > 0.62 ? -1 : 1;
    ctx.save();
    ctx.translate(px, H + 8);
    ctx.scale(flip, 1);
    drawHubFrond(ctx, 0, 0, 38 + h * 46, h > 0.5 ? '#25512f' : '#1e4429');
    ctx.restore();
  }
}
