import { grain, headland, oval, palm, poly, pool, wash } from '../../../drawing/coast-light.ts';
import { W } from '../../../data/hub.ts';
import { hubHash, HUB_SHORE, HUB_SAND_TOP } from './shore.ts';
import { drawGround } from './ground.ts';

/** 外景只读取世界相机与场景时间，标牌、碰撞与人物排序由据点场景处理。 */
export function drawHarbour(ctx: CanvasRenderingContext2D, cx: number, t: number, tower: HTMLCanvasElement | null) {
  drawBackdrop(ctx, cx, t, tower);
  drawGround(ctx, cx);
}

const HUB_SKY_CLOUDS: Array<[number, number, number, number]> = [ // [相位, y, 体量, 速度 px/s]
  [120, 84, 1.0, 16],
  [540, 140, 0.72, 11],
  [920, 64, 0.62, 20],
  [1260, 118, 0.9, 14],
  [300, 182, 0.55, 10],
];
const CLOUD_PUFFS: Array<[number, number, number]> = [ // [dx, dy, r]，相对团心
  [-32, 7, 19], [-11, 0, 26], [12, 2, 24], [31, 8, 16],
  [-19, -9, 18], [1, -14, 22], [19, -8, 15], [4, -24, 13],
];
function drawPuffCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.fillStyle = 'rgba(178,206,228,0.5)';
  for (const [dx, dy, r] of CLOUD_PUFFS) {
    ctx.beginPath(); ctx.arc(x + dx * s, y + (dy + 7) * s, r * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (const [dx, dy, r] of CLOUD_PUFFS) {
    ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
  }
}
function drawHubSkyClouds(ctx: CanvasRenderingContext2D, cx: number, t: number) {
  const tile = W + 420;
  for (const [phase, cy, cs, spd] of HUB_SKY_CLOUDS) {
    const sx = (((phase - t * spd - cx * 0.65) % tile) + tile) % tile - 210;
    drawPuffCloud(ctx, cx + sx, cy, cs);
  }
}

// 每层按各自的视差系数从世界坐标换算回屏幕。系数为 1 时随街道移动。
const HUB_HORIZON = 340;      // 海天线
const HUB_SUN_X = 1010;       // 太阳初始屏幕位置
const HUB_SUN_P = 0.08;       // 太阳视差：几乎钉在屏幕上
const HUB_ISLAND_P = 0.42;    // 远岛视差：比街道慢，比远山快

function hubNoise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hubHash(i);
  const b = hubHash(i + 1);
  return a + (b - a) * u;
}
/* 山脊剖面：大尺度山脉走势 + 中尺度主峰 + 尖脊噪声三层叠加。 */
function hubRidge(L: number, scale: number, seed: number): number {
  const a = hubNoise(L / scale + seed);
  const b = hubNoise(L / (scale * 0.46) + seed * 5.31);
  const c = hubNoise(L / (scale * 0.19) + seed * 11.7);
  return a * 0.42 + b * 0.32 + (1 - Math.abs(2 * c - 1)) * 0.26;
}

function drawHubSun(ctx: CanvasRenderingContext2D, sx: number) {
  const sy = 148;
  const glow = ctx.createRadialGradient(sx, sy, 12, sx, sy, 178);
  glow.addColorStop(0, 'rgba(255,246,205,0.7)');
  glow.addColorStop(0.3, 'rgba(255,232,170,0.22)');
  glow.addColorStop(1, 'rgba(255,228,160,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 182, sy - 182, 364, 364);
  ctx.fillStyle = '#fff0b6';
  ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fffbe4';
  ctx.beginPath(); ctx.arc(sx, sy, 21, 0, Math.PI * 2); ctx.fill();
}

/* 四层远山：越远越淡越蓝（大气透视），最前一层转成热带绿丘。 */
const HUB_RANGES = [
  { p: 0.16, baseY: 340, amp: 66, scale: 540, seed: 1.7, top: '#cbdae1', bot: '#aec5d2' },
  { p: 0.27, baseY: 340, amp: 52, scale: 390, seed: 6.3, top: '#a3bdcb', bot: '#8ba8ba' },
  { p: 0.40, baseY: 340, amp: 40, scale: 285, seed: 12.9, top: '#82a5b4', bot: '#6b94a6' },
  { p: 0.56, baseY: 340, amp: 28, scale: 210, seed: 21.4, top: '#5f9184', bot: '#4e7f74' },
];
function drawHubRanges(ctx: CanvasRenderingContext2D, cx: number) {
  const x0 = cx - 60, x1 = cx + W + 60;
  for (const r of HUB_RANGES) {
    const g = ctx.createLinearGradient(0, r.baseY - r.amp, 0, r.baseY);
    g.addColorStop(0, r.top);
    g.addColorStop(1, r.bot);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x0, r.baseY);
    for (let wx = x0; wx <= x1; wx += 8) {
      const L = (wx - cx) + cx * r.p;
      ctx.lineTo(wx, r.baseY - hubRidge(L, r.scale, r.seed) * r.amp);
    }
    ctx.lineTo(x1, r.baseY);
    ctx.closePath();
    ctx.fill();
  }
}

function drawHubSea(ctx: CanvasRenderingContext2D, cx: number, sunScreenX: number, t: number) {
  const g = ctx.createLinearGradient(0, HUB_HORIZON, 0, HUB_SHORE);
  g.addColorStop(0, '#2f7099');
  g.addColorStop(0.4, '#3f92b4');
  g.addColorStop(0.76, '#5bb3b8');
  g.addColorStop(1, '#84ccb4');
  ctx.fillStyle = g;
  ctx.fillRect(cx - 60, HUB_HORIZON, W + 120, HUB_SHORE - HUB_HORIZON);
  /* 日光反光：贴着太阳在水面的竖向碎光带，越近岸越宽越亮。 */
  const gx = cx + sunScreenX;
  for (let row = 0; row < 9; row++) {
    const p = row / 8;
    const y = HUB_HORIZON + 10 + p * (HUB_SHORE - HUB_HORIZON - 22);
    const half = 22 + p * 76;
    const count = 2 + row;
    for (let i = 0; i < count; i++) {
      const seed = row * 13.7 + i * 4.3;
      const jitter = (hubHash(seed) * 2 - 1) * half;
      const flick = 0.45 + 0.55 * Math.sin(t * (1.4 + hubHash(seed + 1) * 1.7) + seed);
      const a = (0.22 + 0.5 * p) * flick;
      if (a <= 0.05) continue;
      const w = 4 + hubHash(seed + 2) * (6 + p * 12);
      ctx.fillStyle = 'rgba(255,252,224,' + a.toFixed(3) + ')';
      ctx.fillRect(gx + jitter - w / 2, y, w, p > 0.5 ? 2 : 1.5);
    }
  }
  /* 海面条纹：按世界格锚定，随镜头连续推移。 */
  for (let row = 0; row < 5; row++) {
    const y = HUB_HORIZON + 16 + row * 21 + row * row * 2;
    const cw = 170 - row * 12;
    const c0 = Math.floor((cx - 60) / cw);
    const c1 = Math.ceil((cx + W + 60) / cw);
    for (let c = c0; c <= c1; c++) {
      const h = hubHash(c * 3.7 + row * 17.3);
      const wx = c * cw + h * cw * 0.6;
      const len = 14 + h * 26 - row * 1.5;
      ctx.fillStyle = 'rgba(255,255,255,' + (0.16 - row * 0.02).toFixed(3) + ')';
      ctx.fillRect(wx, y + h * 4, len, 1.5);
      ctx.fillStyle = 'rgba(8,54,86,0.08)';
      ctx.fillRect(wx + 6, y + h * 4 + 5, len * 0.5, 1.5);
    }
  }
  /* 岸线泡沫：两道浪线压在水面上、贴着沙滩上沿。位置以沙滩上沿为准，
   * 不能挂在水面下沿，否则会被随后画上的沙滩整段盖掉。 */
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let wx = cx - 60; wx < cx + W + 60; wx += 9) {
    const w = Math.sin(wx * 0.021 + t * 0.9) * 2.2 + Math.sin(wx * 0.007 - t * 0.5) * 1.6;
    ctx.fillRect(wx, HUB_SAND_TOP - 9 + w, 9, 3);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.24)';
  for (let wx = cx - 60; wx < cx + W + 60; wx += 14) {
    const w = Math.sin(wx * 0.016 + 1.3 + t * 0.7) * 2.4;
    ctx.fillRect(wx, HUB_SAND_TOP - 4 + w, 14, 3);
  }
  /* 深浅水色分层：靠岸是浅松石，越靠地平线越深 */
  const deep = ctx.createLinearGradient(0, HUB_HORIZON, 0, HUB_HORIZON + 34);
  deep.addColorStop(0, 'rgba(22,66,104,0.4)');
  deep.addColorStop(1, 'rgba(22,66,104,0)');
  ctx.fillStyle = deep;
  ctx.fillRect(cx - 60, HUB_HORIZON, W + 120, 34);
}

/* 热带小岛：层空间里排布，镜头右移时按各自视差缓慢左移。
 * far 层贴地平线做远景轮廓，near 层落在海面中段，体积更大、细节更多，
 * 两层之间形成纵深梯度。 */
const HUB_ISLANDS = [
  { L: 180, w: 86, h: 20, palms: 2, s: 0.85, p: HUB_ISLAND_P, near: false },
  { L: 720, w: 52, h: 12, palms: 1, s: 0.65, p: HUB_ISLAND_P, near: false },
  { L: 1160, w: 104, h: 24, palms: 3, s: 0.95, p: HUB_ISLAND_P, near: false },
  { L: 1620, w: 62, h: 14, palms: 1, s: 0.7, p: HUB_ISLAND_P, near: false },
  { L: 2010, w: 80, h: 18, palms: 2, s: 0.8, p: HUB_ISLAND_P, near: false },
  { L: 2460, w: 48, h: 11, palms: 1, s: 0.6, p: HUB_ISLAND_P, near: false },
  { L: 2740, w: 70, h: 16, palms: 2, s: 0.75, p: HUB_ISLAND_P, near: false },
  { L: 430, w: 124, h: 27, palms: 3, s: 1.0, p: 0.72, near: true },
  { L: 1380, w: 148, h: 32, palms: 4, s: 1.1, p: 0.66, near: true },
  { L: 2280, w: 106, h: 23, palms: 3, s: 0.95, p: 0.75, near: true },
];
function drawHubPalm(ctx: CanvasRenderingContext2D, x: number, baseY: number, h: number, s: number) {
  ctx.fillStyle = '#4a3a26';
  ctx.beginPath();
  ctx.moveTo(x - 1.8 * s, baseY);
  ctx.lineTo(x - 0.8 * s, baseY - h);
  ctx.lineTo(x + 0.8 * s, baseY - h);
  ctx.lineTo(x + 1.8 * s, baseY);
  ctx.closePath();
  ctx.fill();
  const tx = x, ty = baseY - h;
  for (let i = 0; i < 7; i++) {
    const ang = -Math.PI + (i / 6) * Math.PI;
    const len = (13 + hubHash(i * 3.1 + x) * 6) * s;
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(ang);
    ctx.fillStyle = i % 2 ? '#27603f' : '#30724a';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len, -2.6 * s);
    ctx.lineTo(len * 0.42, 1.8 * s);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
function drawHubIslands(ctx: CanvasRenderingContext2D, cx: number, t: number) {
  /* 先远后近：远岛小而淡，近岛大而实，前后关系靠体量与清晰度分。 */
  for (const isl of HUB_ISLANDS) {
    const wx = isl.L + cx * (1 - isl.p);
    if (wx < cx - 260 || wx > cx + W + 260) continue;
    const by = isl.near ? 408 : HUB_HORIZON + 3;
    const half = isl.w / 2;
    const sand = isl.near ? '#e8d6a0' : '#d9cb9f';
    const leaf = isl.near ? '#2c6b4e' : '#39775a';
    /* 水中的倒影：按岛的形状拉长竖影，越靠下越淡，不用方块 */
    const rg = ctx.createLinearGradient(0, by, 0, by + (isl.near ? 26 : 14));
    rg.addColorStop(0, 'rgba(18,72,86,0.34)');
    rg.addColorStop(1, 'rgba(18,72,86,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(wx - half * 0.42, by);
    ctx.lineTo(wx + half * 0.42, by);
    ctx.lineTo(wx + half * 0.22, by + (isl.near ? 26 : 14));
    ctx.lineTo(wx - half * 0.22, by + (isl.near ? 26 : 14));
    ctx.closePath();
    ctx.fill();
    /* 岛形：宽缓的圆丘 + 一处次级隆起 + 左右不对称，读作岛而不是三角包 */
    const skew = (hubHash(isl.L) - 0.5) * 0.44;
    const bump = 0.16 + hubHash(isl.L + 3.3) * 0.14;
    const peakAt = 0.42 + hubHash(isl.L + 7.1) * 0.24;
    const prof = (p: number, scale: number) => {
      const dome = Math.sin(Math.PI * Math.pow(p, 1 + skew * 0.5));
      const dome2 = Math.sin(Math.PI * Math.min(1, Math.max(0, (p - peakAt) / 0.34)));
      return (dome * (1 - bump) + dome2 * dome2 * bump) * scale;
    };
    ctx.fillStyle = sand;
    ctx.beginPath();
    ctx.moveTo(wx - half, by);
    for (let i = 1; i < 13; i++) {
      const p = i / 13;
      ctx.lineTo(wx - half + isl.w * p, by - prof(p, isl.h * 1.05));
    }
    ctx.lineTo(wx + half, by);
    ctx.closePath();
    ctx.fill();
    /* 林冠 */
    ctx.fillStyle = leaf;
    ctx.beginPath();
    ctx.moveTo(wx - half * 0.84, by - 1);
    for (let i = 1; i < 13; i++) {
      const p = i / 13;
      ctx.lineTo(wx - half * 0.84 + isl.w * 0.84 * p, by - 3 - prof(p, isl.h * 1.42));
    }
    ctx.lineTo(wx + half * 0.84, by - 1);
    ctx.closePath();
    ctx.fill();
    /* 林冠受光面：迎光侧更亮 */
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(wx - half * 0.44, by - 4);
    for (let i = 1; i < 8; i++) {
      const p = i / 8;
      ctx.lineTo(wx - half * 0.44 + isl.w * 0.44 * p, by - 6 - prof(p, isl.h * 1.2));
    }
    ctx.lineTo(wx, by - 4);
    ctx.closePath();
    ctx.fill();
    /* 林冠暗侧：压出体积 */
    ctx.fillStyle = 'rgba(12,52,42,0.18)';
    ctx.beginPath();
    ctx.moveTo(wx + half * 0.2, by - 3);
    for (let i = 1; i < 8; i++) {
      const p = i / 8;
      ctx.lineTo(wx + half * 0.2 + isl.w * 0.5 * p, by - 5 - prof(0.2 + p * 0.64, isl.h * 1.3));
    }
    ctx.lineTo(wx + half * 0.84, by - 2);
    ctx.closePath();
    ctx.fill();
    /* 岛上的棕榈 */
    for (let i = 0; i < isl.palms; i++) {
      const seed = isl.L + i * 7.3;
      const px = wx + (i - (isl.palms - 1) / 2) * isl.w * 0.17 + (hubHash(seed) - 0.5) * 9;
      const rel = Math.min(1, Math.max(0, (px - (wx - half * 0.84)) / (half * 1.68)));
      const base = by - 3 - prof(rel, isl.h * 1.42);
      drawHubPalm(ctx, px, base, (17 + hubHash(seed + 1) * 12) * (isl.near ? 1.15 : 1), isl.s);
    }
    /* 岛脚泡沫 */
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    for (let i = 0; i < 6; i++) {
      const fx = wx - half * 0.8 + (half * 1.6 * i) / 5;
      ctx.fillRect(fx, by - 1 + Math.sin(fx * 0.2 + t) * 0.8, 7, 2);
    }
  }
}

/* 海面上的小船：世界坐标锚定（与海面同速），随浪轻摇，给海港一点人造尺度。
 * 只画视口内的几条，开销可忽略。 */
const HUB_BOATS = [
  { x: 260, y: 392, s: 1.0, hull: '#8a4a3a' },
  { x: 1180, y: 404, s: 0.85, hull: '#4a6a7a' },
  { x: 2050, y: 386, s: 1.1, hull: '#6a5a3a' },
  { x: 2960, y: 400, s: 0.9, hull: '#7a4a5a' },
  { x: 3860, y: 390, s: 1.05, hull: '#4a7a6a' },
];
function drawHubBoats(ctx: CanvasRenderingContext2D, cx: number, t: number) {
  for (const b of HUB_BOATS) {
    const x = b.x;
    if (x < cx - 80 || x > cx + W + 80) continue;
    const bob = Math.sin(t * 1.1 + b.x * 0.01) * 1.8;
    const y = b.y + bob;
    const w = 26 * b.s, h = 7 * b.s;
    ctx.fillStyle = 'rgba(12,52,74,0.22)';
    ctx.fillRect(x - w / 2 + 2, y + h - 1, w, 2);
    ctx.fillStyle = b.hull;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + w / 2 - 5 * b.s, y + h);
    ctx.lineTo(x - w / 2 + 5 * b.s, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(x - w / 2, y, w, 1.5);
    ctx.fillStyle = '#d8cbb0';
    ctx.fillRect(x - 1, y - 11 * b.s, 2, 11 * b.s);
    ctx.fillStyle = '#f2ecd8';
    ctx.beginPath();
    ctx.moveTo(x + 1, y - 11 * b.s);
    ctx.lineTo(x + 10 * b.s, y - 2 * b.s);
    ctx.lineTo(x + 1, y - 2 * b.s);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBackdrop(ctx: CanvasRenderingContext2D, cx: number, t: number, tower: HTMLCanvasElement | null) {
  const sky = ctx.createLinearGradient(0, 0, 0, HUB_HORIZON + 16);
  sky.addColorStop(0, '#296eac');
  sky.addColorStop(0.42, '#72cbdc');
  sky.addColorStop(0.76, '#f8db99');
  sky.addColorStop(1, '#ffab6c');
  ctx.fillStyle = sky;
  ctx.fillRect(cx - 60, -10, W + 120, HUB_HORIZON + 26);
  const sunScreenX = HUB_SUN_X - cx * HUB_SUN_P;
  drawHubSun(ctx, cx + sunScreenX);
  drawHubSkyClouds(ctx, cx, t);
  /* 海面先铺，远山再压上来：山脚被水面切在海平线上，读作隔水相望的岸。 */
  drawHubSea(ctx, cx, sunScreenX, t);
  drawHubRanges(ctx, cx);
  drawHubIslands(ctx, cx, t);
  drawHeadlands(ctx, cx, t, tower);
  drawHubBoats(ctx, cx, t);
  /* 地平线雾带：把海天、远山与远岛压进同一层大气 */
  ctx.fillStyle = 'rgba(226,240,238,0.3)';
  ctx.fillRect(cx - 60, HUB_HORIZON - 4, W + 120, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(cx - 60, HUB_HORIZON + 2, W + 120, 2);
}

function drawHeadlands(c: CanvasRenderingContext2D, cx: number, t: number, tower: HTMLCanvasElement | null) {
  const dx = cx * .73;
  const x = dx + 286;
  headland(c, dx - 136, 361, 487, 213, false, 29);
  headland(c, dx + 1080, 354, 408, 170, false, 37);
  headland(c, dx + 1650, 355, 342, 192, false, 18);
  // 灯塔建在海岬的次峰上。相机向右移动时，它逐渐退出视野。
  if (tower) {
    c.drawImage(tower,x-35,103,70,150);
    pool(c, x, 143, 48, 47, '#ffdd7299');
  }
  palm(c, dx+102, 210, 116, t);
  palm(c, dx+150, 200, 78, t);
  for (let i = 0; i < 7; i++) {
    const x = ((590 + i*40 + t*29 - cx*.23) % 1510 + 1510) % 1510 - 210;
    const y = 135 + grain(i)*79 + Math.sin(t*1.2+i)*14;
    const a = Math.sin(t*4.8 + i) * 6;
    poly(c, '#254964', cx+x-13,y+a,cx+x-5,y-1,cx+x,y+3,cx+x+6,y-1,cx+x+13,y+a,cx+x,y+7);
  }
  wash(c, cx, 295, W, 75,'#ffdd9900','#ffe5b24d');
}

export function drawWharf(c: CanvasRenderingContext2D, left: number) {
  wash(c,left,490,W,156,'#5427405a','#ffd98909','#86402328');
  pool(c,956+left*.77,575,512,88,'#ffe09577');
  wash(c,left,645,W,75,'#24373300','#102237da');
  for (let i = Math.floor(left/250); i < (left+W)/250+1; i++) {
    const x = i*250-13;
    c.beginPath();
    c.moveTo(x,666);
    c.quadraticCurveTo(x+125,738,x+250,666);
    c.lineWidth=9;
    c.strokeStyle='#38293a';
    c.stroke();
    c.strokeStyle='#c59a63';
    c.lineWidth=4;
    c.stroke();
    c.fillStyle='#342533';
    c.fillRect(x-14,658,28,62);
    c.fillStyle='#714538';
    c.fillRect(x-4,658,13,62);
    oval(c,'#d1985f',x,658,14,5);
    for(let j=0;j<3;j++){
      c.fillStyle='#d7ad6f';
      c.fillRect(x-15,663+j*6,30,4);
    }
  }
}
