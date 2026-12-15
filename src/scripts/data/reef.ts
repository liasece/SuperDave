/** 坐标原点在地图左上。台面 y 决定落点，depth 是礁体的厚度，不是海拔。 */
export const WORLD_W = 7680, WORLD_H = 4800;
export const SURFACE_Y = 140, FLOOR_H = 100, PLAYER_TERRAIN_MARGIN = 20;
export const MAX_DIVE_Y = WORLD_H - FLOOR_H - PLAYER_TERRAIN_MARGIN;
// 深度刻度只覆盖潜水员中心能到达的水层。
export const PX_PER_M = (MAX_DIVE_Y - SURFACE_Y) / 1900;

export interface Platform {
  cx: number;
  ty: number;
  w: number;
  depth: number;
  kind: 'tower' | 'ledge';
}

// 设计时用左右边界对齐相邻的台阶，物理、海图和渲染共用同一组矩形。
function rock(left: number, right: number, ty: number, depth: number): Platform {
  return { cx: (left+right)/2, w: right-left, ty, depth, kind: depth <= 155 ? 'ledge' : 'tower' };
}
export const PLATFORMS: Platform[] = [
  // 船下的两座花园把视线引向中央裂谷。在左侧的石拱下可以掉头游到西边。
  rock(3060, 3660, 438, 488), rock(2630, 3060, 740, 186),
  rock(4070, 4510, 558, 550), rock(4510, 4890, 398, 710),
  rock(3190, 3610, 1190, 120), rock(2870, 3190, 1350, 500),
  rock(2520, 2870, 1570, 280), rock(4160, 4690, 1400, 195),
  // 西侧留出一条从水面直达摄影石门的通道。往下游，短台从两侧交错伸入。
  rock(0, 480, 365, 1015), rock(480, 780, 600, 450),
  rock(780, 1400, 760, 290), rock(1630, 2030, 505, 555),
  rock(2030, 2410, 930, 130), rock(1090, 1680, 1400, 150),
  rock(0, 880, 1700, 620), rock(880, 1150, 2020, 300),
  rock(1810, 2400, 1850, 410), rock(1460, 1810, 2120, 140),
  // 东侧是高低错落的烟囱群。主拱下留空，向右有通往海沟的捷径。
  rock(5120, 5570, 710, 108), rock(5790, 6190, 510, 1030),
  rock(6190, 6630, 920, 620), rock(6980, 7680, 390, 510),
  rock(7200, 7680, 1190, 410), rock(4920, 5460, 1140, 135),
  rock(4850, 5620, 1800, 402), rock(5620, 6010, 2010, 192),
  rock(6360, 7100, 1850, 145), rock(6660, 6930, 2210, 710),
  rock(6930, 7680, 2500, 420),
  // 中段有两个转弯。西边越过断崖后能看见沉船，东边的鲸落上方是开阔水域。
  rock(3110, 3870, 1880, 180), rock(4230, 4520, 1900, 160),
  rock(4150, 4730, 2420, 750), rock(4730, 4950, 2670, 500),
  rock(3270, 3700, 2590, 520), rock(2790, 3270, 2380, 730),
  rock(2510, 2790, 2710, 400), rock(1530, 2510, 2820, 290),
  rock(0, 525, 2600, 960), rock(525, 1210, 2860, 155),
  rock(920, 1680, 3330, 440), rock(1680, 2090, 3560, 210),
  rock(4950, 5730, 2840, 330), rock(5730, 6220, 2520, 650),
  rock(6120, 6550, 3490, 148), rock(6930, 7680, 3740, 510),
  // 深部采用长石桥、窄井和连到海床的台阶。中间的回弯通向海底平原。
  rock(2260, 2900, 3460, 120), rock(2900, 3660, 3330, 250),
  rock(0, 590, 3870, 830), rock(590, 1480, 4120, 580),
  rock(1480, 1900, 4420, 280), rock(2120, 2520, 3930, 770),
  rock(2520, 3030, 4350, 350), rock(3030, 3600, 4000, 135),
  rock(3300, 3710, 4480, 220), rock(3890, 4190, 3840, 235),
  rock(4630, 5230, 3480, 660), rock(5230, 5830, 3900, 240),
  rock(4490, 4860, 4350, 350), rock(4860, 5600, 4500, 200),
  rock(6090, 6500, 3960, 740), rock(6500, 6820, 4270, 430),
  rock(7080, 7680, 4480, 220),
];

// 同一条竖线上可能叠着三块石台。拾取物必须指明所在的台面。
export const SCROLL = { x: 1500, y: 1400 };
export const SHARDS = [{x: 900, y: 760}, {x: 2300, y: 1850}, {x: 3120, y: 1350}, {x: 6250, y: 3490}];
export const CHESTS = [{x: 3530, y: 438}, {x: 6900, y: 1850}, {x: 2340, y: 2820}, {x: 3400, y: 4000}];
export const VENTS = [{x: 1310, y: 760}, {x: 5060, y: 1800}, {x: 5550, y: 3900}];

export function below(x: number, y: number): Platform | null {
  let nearest: Platform | null = null;
  for (const p of PLATFORMS) {
    if (Math.abs(x - p.cx) <= p.w / 2 && p.ty >= y && (!nearest || p.ty < nearest.ty)) nearest = p;
  }
  return nearest;
}

export function reefAt(x: number, y: number): Platform | null {
  return PLATFORMS.find(p => Math.abs(x - p.cx) <= p.w / 2 && y >= p.ty && y <= p.ty + p.depth) ?? null;
}

/** 离目标最近的可用水层。同一列可能有两层彼此很近的石台，先合并禁入段，再挑最近的边界。 */
export function waterY(x: number, y: number, radius: number, min: number, max: number): number | null {
  const target = Math.max(min, Math.min(max, y));
  let above = target, under = target;
  for (const p of vertical) {
    if (Math.abs(x - p.cx) > p.w / 2) continue;
    const top = p.ty - radius, bottom = p.ty + p.depth + radius;
    if (under > top && under < bottom) under = bottom;
  }
  if (under === target) return target;
  for (let i = vertical.length - 1; i >= 0; i--) {
    const p = vertical[i];
    if (Math.abs(x - p.cx) <= p.w/2 && above > p.ty-radius && above < p.ty+p.depth+radius) above = p.ty-radius;
  }
  if (under > max) return above >= min ? above : null;
  return above >= min && target - above <= under - target ? above : under;
}
const vertical = PLATFORMS.slice().sort((a, b) => a.ty - b.ty);

// 分轴求最近接触面。保留切向位移，按住斜向可以沿壁滑入通道。
export function moveInWater(from: {x: number; y: number}, x: number, y: number, radius: number) {
  for (const p of PLATFORMS) {
    if (from.y <= p.ty-radius || from.y >= p.ty+p.depth+radius) continue;
    const left = p.cx - p.w/2-radius, right = p.cx+p.w/2+radius;
    if (from.x <= left && x > left) x = left;
    if (from.x >= right && x < right) x = right;
  }
  for (const p of PLATFORMS) {
    if (Math.abs(x-p.cx) >= p.w/2+radius) continue;
    const top = p.ty-radius, bottom = p.ty+p.depth+radius;
    if (from.y <= top && y > top) y = top;
    if (from.y >= bottom && y < bottom) y = bottom;
  }
  return { x, y };
}
