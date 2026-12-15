import * as THREE from 'three';
import { mat, mesh, blob, stone } from './base.ts';
import { tintHeight } from './finish.ts';
import { PLATFORMS, WORLD_W } from '../../../src/scripts/data/reef.ts';

/** 预览带的水平采样间隔。 */
export const SLOPE_TREAD_W = WORLD_W / PLATFORMS.length;
/** 台阶沿（riser）过渡半宽：离散块之间已是陡崖式跳变，这个值只作背景带体分段采样步距下限，不再插值。 */
export const SLOPE_RISER_BLEND = 55;

/** 预览背景按最浅台面形成连续剪影。游戏中的真实水道仍由各独立实体决定。 */
function slopeWorldY(wx: number): number {
  const x = THREE.MathUtils.clamp(wx, 0, WORLD_W);
  let left = -Infinity, right = Infinity, ly = 0, ry = 0, top = Infinity;
  for (const { cx, ty, w } of PLATFORMS) {
    const l = cx - w / 2, r = cx + w / 2;
    if (r < x && r > left) { left = r; ly = ty; }
    if (l > x && l < right) { right = l; ry = ty; }
    if (x >= l && x <= r) top = Math.min(top, ty);
  }
  if (isFinite(top)) return top;
  if (!isFinite(left)) return ry;
  // 旧全景的右缘收在最后一层石桥上。保留这条轮廓，避免重建预览后最右一段出现断崖。
  if (!isFinite(right)) {
    for (let i = PLATFORMS.length - 1; i >= 0; i--) {
      const p = PLATFORMS[i];
      if (p.kind === 'ledge' && p.cx < x) return p.ty;
    }
    return ly;
  }
  return ly + (ry - ly) * ((x - left) / (right - left));
}

/**
 * 单独预览时把整张地图压入 9.6 × 5.4 的正交画幅。窄水道里的最浅岩面会
 * 突然跳到深海，按相邻采样做加权平均，让前景有连续落脚面，保留上方水域。
 * 游戏里的碰撞仍逐块读取 PLATFORMS，不使用这条预览剪影。
 */
export function slopeY(x: number): number {
  const wx = ((x + 4.8) / 9.6) * WORLD_W;
  let depth = 0;
  for (let i = -3; i <= 3; i++) depth += (4 - Math.abs(i)) * slopeWorldY(wx + i * 52);
  return -.84 - Math.min(1.38, depth / (16 * 1350));
}

/** 确定性 LCG：与全仓其他建造器同口径，禁止 Math.random。 */
function makeRnd(opts: any) {
  let s = ((Math.floor(Math.abs(Number(opts?.seed) || 0)) || 7) >>> 0) || 7;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 色值派生：按系数深浅生成同色系材质，避免每层另写色板导致色调漂移。 */
function shadeMat(color: any, f: number, rough = 0.92) {
  const c = new THREE.Color(color);
  c.multiplyScalar(f);
  const m = mat(c.getHex(), rough);
  m.flatShading = true;
  return m;
}

/**
 * 分段地形带：沿 x∈[-4.8,4.8] 切段，顶面跟随 slopeY 并可叠加额外抬升，
 * 底部统一压到 -2.9（低于固定取景下沿），正面挤出厚度 depth。
 * 这样每一层都是一个可以整带平铺的独立模型，z 只决定图层先后。
 *
 * 参数 lift 是图层间的高差（远景略高、中景居中、近景略低），
 * 保证三层坡面在画面里错开而不是完全重合；depth 决定带体厚度，
 * 远景薄、近景厚，符合透视里近大远小的体量关系。
 */
function slopeBand(
  material: THREE.Material,
  opts: { lift?: number; depth?: number; bottom?: number; segs?: number; jitter?: number; seed?: number } = {},
) {
  const lift = opts.lift ?? 0;
  const depth = opts.depth ?? 0.5;
  const bottom = opts.bottom ?? -2.9;
  const segs = opts.segs ?? 144; // 144 段：台阶沿过渡带约占 4 段，读得出陡沿而不是斜切大面
  const rnd = makeRnd({ seed: opts.seed ?? 7 });
  const jitter = opts.jitter ?? 0.045;
  const xs: number[] = [];
  const tops: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const x = -4.8 + (9.6 * i) / segs;
    xs.push(x);
    // 顶面起伏只在内部段加（两端保持与 slopeY 一致，避免边缘翘起穿帮）
    const edge = i <= 1 || i >= segs - 1;
    const j = edge ? 0 : (rnd() - 0.5) * 2 * jitter;
    tops.push(slopeY(x) + lift + j);
  }
  // 挤出剖面：正面轮廓（顶面左→右 + 底部右→左）再沿 z 拉 depth 成实体
  const shape = new THREE.Shape();
  shape.moveTo(xs[0], tops[0]);
  for (let i = 1; i < xs.length; i++) shape.lineTo(xs[i], tops[i]);
  shape.lineTo(xs[xs.length - 1], bottom);
  shape.lineTo(xs[0], bottom);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: false, steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  tintHeight(geo, 0x715791, 0xfff8e6);
  if (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshBasicMaterial) material.vertexColors = true;
  const m = mesh(geo, material);
  return m;
}

/**
 * 远景坡体：只给大轮廓和剪影色，不加细节颗粒。
 * 因为它在最远层，细节会被水雾吃掉，所以做成一整条平滑的深色坡带，
 * 与海域背景的 cfg.far 色同源，拼装时压在水色层之前。
 * 顶面的主坡走向必须与近景完全一致，只是 lift 抬高 0.18、
 * 厚度更薄，透视上靠后所以显得更高更远。
 */
export function buildSlopeFar(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'slopeFar';
  const bodyM = shadeMat(p.body ?? 0x3a7ca8, 1.0, 0.95);
  const band = slopeBand(bodyM, { lift: 0.18, depth: 0.35, jitter: 0.03, seed: opts.seed ?? 11 });
  g.add(band);
  // 远景剪影岩肩：沿坡面错落放几块大石，只给轮廓不给纹理
  const rnd = makeRnd(opts);
  const rockM = shadeMat(p.dark ?? 0x2e658a, 1.0, 0.95);
  for (let i = 0; i < 9; i++) {
    const x = -4.2 + i * 1.05 + (rnd() - 0.5) * 0.5;
    const y = slopeY(x) + 0.18 - 0.06;
    const s = stone(0.34 + rnd() * 0.3, 0.22 + rnd() * 0.2, 0.28, rockM, x, y, -0.05, { seed: Math.floor(rnd() * 1000000) + 1, amp: 0.9 });
    g.add(s);
  }
  // 可动节点：远景整带挂 reefBreath 由分发层套（静态件呼吸），这里不另造假节点
  return g;
}

/**
 * 中景坡面：当前深度带色调的海带、珊瑚栖息基底，细节比远景多但比近景少。
 * 拼装层会再往这条带上克隆 reef_* 物种，本建造器只负责坡体本身和
 * 一层中颗粒沙粒，保证物种是「长在坡上」而不是贴在背景上。
 */
export function buildSlopeMid(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'slopeMid';
  const bodyM = shadeMat(p.body ?? 0x5d7d8a, 1.0, 0.92);
  const band = slopeBand(bodyM, { lift: 0.04, depth: 0.55, jitter: 0.05, seed: opts.seed ?? 23 });
  g.add(band);
  // 坡面沙粒：扁石沿顶面错落，只露半截，近看有颗粒感、远看仍是坡面
  const rnd = makeRnd(opts);
  const grainM = shadeMat(p.dark ?? 0x4a4034, 1.1, 0.92);
  for (let i = 0; i < 26; i++) {
    const x = -4.5 + rnd() * 9.0;
    const y = slopeY(x) + 0.04 - 0.03;
    const s = stone(0.07 + rnd() * 0.1, 0.045 + rnd() * 0.05, 0.07, grainM, x, y, 0.18 + rnd() * 0.12, { seed: Math.floor(rnd() * 1000000) + 1, amp: 0.7 });
    g.add(s);
  }
  return g;
}

/**
 * 近景沙面跟随同一条预览轮廓，贝壳与砾石可以直接用 slopeY 定位。
 * 沙波用扁球沿坡顶连排，和旧 seafloor 条带的沙波同口径，只是跟着坡走。
 */
export function buildSlopeSurface(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'slopeSurface';
  const sandHex = p.body ?? 0xc9a86a;
  // 近景沙面用 MeshBasicMaterial 平色兜底：与旧条带同口径，保证沙地必现、不受光照吃色
  const sand = new THREE.MeshBasicMaterial({ color: sandHex });
  const band = slopeBand(sand, { lift: 0, depth: 0.6, jitter: 0.035, seed: opts.seed ?? 37 });
  g.add(band);
  // 沙波纹：扁球沿坡顶错落，高度跟随坡面，正面看是连绵的波浪顶线
  const rnd = makeRnd(opts);
  const rippleM = mat(p.dark ?? 0xdcc08c, 0.9);
  for (let x = -4.6; x <= 4.6; x += 0.36) {
    const y = slopeY(x) + 0.035 + Math.abs(Math.sin(x * 2.3)) * 0.012;
    const b = blob(0.19, 0.035, 0.16, rippleM, x + Math.sin(x * 3.1) * 0.04, y, 0.32);
    g.add(b);
  }
  // 砾石与小贝壳点缀：贴坡面半埋，给近景脚边的尺度感
  const pebbleM = shadeMat(p.accent ?? 0x8a7355, 1.0, 0.9);
  for (let i = 0; i < 18; i++) {
    const x = -4.4 + rnd() * 8.8;
    const y = slopeY(x) - 0.02;
    const s = stone(0.05 + rnd() * 0.07, 0.035 + rnd() * 0.04, 0.05, pebbleM, x, y, 0.34 + rnd() * 0.14, { seed: Math.floor(rnd() * 1000000) + 1, amp: 0.6 });
    g.add(s);
  }
  return g;
}

/**
 * 岩面点缀带：裸露岩壁和大砾石组成的近景岩面，与沙面拼装时交替出现，
 * 让坡面不是一整条沙带。色调比沙面深一档，拼装层按深度选沙/岩占比：
 * 浅海沙多岩少，中海岩多，深海几乎全岩。
 */
export function buildSlopeRock(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'slopeRock';
  const bodyM = shadeMat(p.body ?? 0x6e6252, 1.0, 0.92);
  const band = slopeBand(bodyM, { lift: -0.02, depth: 0.6, jitter: 0.07, seed: opts.seed ?? 53 });
  g.add(band);
  // 岩面大石：比沙面砾石大一圈，半埋在坡顶，轮廓棱角明显
  const rnd = makeRnd(opts);
  const rockM = shadeMat(p.dark ?? 0x4a4034, 1.05, 0.92);
  for (let i = 0; i < 14; i++) {
    const x = -4.3 + rnd() * 8.6;
    const y = slopeY(x) - 0.04;
    const s = stone(0.14 + rnd() * 0.18, 0.1 + rnd() * 0.12, 0.13, rockM, x, y, 0.3 + rnd() * 0.16, { seed: Math.floor(rnd() * 1000000) + 1, amp: 1.0 });
    g.add(s);
  }
  return g;
}

/**
 * 台地（参考原作浅海礁壁构图）：一段有顶面沙层与崖壁的台阶平台。
 * 原点在底部中心，宽约 2、高约 1；顶面左高右低有一级小台阶，
 * 崖壁由三层错落岩块堆成，拼装时沿坡面量化高度排布就成阶梯礁壁。
 * 与坡带的区别：坡带是贯通整屏的斜面，台地是可单独摆放的台阶块，
 * 两者叠放才能得到「前景台地—中景崖壁—后景礁山」的纵深。
 */
export function buildTerrace(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'slopeTerrace';
  const rnd = makeRnd({ seed: opts.seed ?? 7 });
  const bodyM = shadeMat(p.body ?? 0x5d7d8a, 1.0, 0.92);
  const darkM = shadeMat(p.dark ?? 0x3d4a55, 1.0, 0.92);
  const paleM = shadeMat(p.sand ?? 0xc9a86a, 1.0, 0.9);
  const sandM = new THREE.MeshBasicMaterial({ color: p.sand ?? 0xc9a86a });
  // 密实崖壁：先铺满底层大岩体，再叠错层石块。
  // 旧版只有三层孤立石块，运行时裁到平台矩形后中间全是透明留白，
  // 平台看起来就像一块灰格子板；现在底层先用三块大石横向拼满，
  // 上层石块只负责打断轮廓，留白消失，台地在任何缩放下都是实心崖壁。
  const coreRows = [
    { y: 0.22, w: 1.02, n: 3, sx: 0.72, sy: 0.48 },
    { y: 0.52, w: 0.97, n: 3, sx: 0.7, sy: 0.44 },
    { y: 0.74, w: 0.9, n: 2, sx: 0.78, sy: 0.34 },
  ];
  for (const row of coreRows) {
    for (let i = 0; i < row.n; i++) {
      const x = row.n === 1 ? 0 : -row.w + (2 * row.w * i) / Math.max(1, row.n - 1) + (rnd() - 0.5) * 0.05;
      const s = stone(row.sx + rnd() * 0.08, row.sy, 0.44, i % 2 ? darkM : bodyM, x, row.y, (rnd() - 0.5) * 0.06, { seed: Math.floor(rnd() * 1000000) + 1, amp: 0.82 });
      g.add(s);
    }
  }
  // 表层错落小石：贴在大岩体前面，只做轮廓与明暗，不再承担结构
  for (let i = 0; i < 9; i++) {
    const x = -0.92 + i * 0.23 + (rnd() - 0.5) * 0.07;
    const y = 0.18 + (i % 3) * 0.25 + rnd() * 0.05;
    g.add(stone(0.28 + rnd() * 0.12, 0.18 + rnd() * 0.08, 0.2, i % 2 ? paleM : darkM, x, y, 0.26, { seed: Math.floor(rnd() * 1000000) + 1, amp: 1.0 }));
  }
  // 顶面沙帽：10px 裁定口径（世界 10px / 320px 每单位 ≈ 0.03 模型单位），旧两级沙台厚 0.1（约 32px）与裁定不符已收敛；
  // 左台与右台只差高度错层、不差厚度，台边略外探读被踩平的礁顶（#35 沙帽 10px，模型与 diving SAND_CAP_H 同值）。
  const slabL = mesh(new THREE.BoxGeometry(1.25, 0.03, 0.78), sandM, -0.5, 0.92, 0);
  const slabR = mesh(new THREE.BoxGeometry(1.15, 0.03, 0.78), sandM, 0.54, 0.86, 0.02);
  g.add(slabL, slabR);
  // 台沿碎砾：顶面边缘贴几块小石，打断直边
  for (let i = 0; i < 7; i++) {
    const x = -1.02 + i * 0.34 + (rnd() - 0.5) * 0.08;
    const y = x < 0 ? 0.99 : 0.93;
    g.add(stone(0.07 + rnd() * 0.05, 0.045 + rnd() * 0.03, 0.07, darkM, x, y, 0.34, { seed: Math.floor(rnd() * 1000000) + 1, amp: 0.7 }));
  }
  return g;
}
/**
 * 前景大岩：贴近镜头的一整团深色岩体（原点底部中心，高约 1.6、宽约 1.4）。
 * 拼装时放大放在画面左右下角与边缘，只露一角压住构图，
 * 制造「镜头贴着礁壁往前游」的纵深感；色比中景深两档，不挂细节。
 */
export function buildForegroundRock(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'slopeForeground';
  const rnd = makeRnd({ seed: opts.seed ?? 13 });
  const bodyM = shadeMat(p.body ?? 0x2c3e4c, 1.0, 0.95);
  const darkM = shadeMat(p.dark ?? 0x1e2c38, 1.0, 0.95);
  const main = stone(0.85, 1.0, 0.6, bodyM, 0, 0.75, 0, { seed: Math.floor(rnd() * 1000000) + 1, amp: 1.15 });
  g.add(main);
  const shoulder = stone(0.55, 0.6, 0.45, darkM, -0.55, 0.35, 0.15, { seed: Math.floor(rnd() * 1000000) + 1, amp: 1.1 });
  const foot = stone(0.6, 0.4, 0.5, darkM, 0.5, 0.2, 0.1, { seed: Math.floor(rnd() * 1000000) + 1, amp: 1.0 });
  const cap = stone(0.5, 0.35, 0.4, bodyM, 0.25, 1.41, -0.05, { seed: Math.floor(rnd() * 1000000) + 1, amp: 0.9 });
  g.add(shoulder, foot, cap);
  return g;
}

/** 崖柱：竖向岩柱（原点底部中心，高约 1.8），拼装时插在台地之间成礁塔。 */
export function buildCliffColumn(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'slopeColumn';
  const rnd = makeRnd({ seed: opts.seed ?? 29 });
  const bodyM = shadeMat(p.body ?? 0x4a6172, 1.0, 0.92);
  const darkM = shadeMat(p.dark ?? 0x33454f, 1.0, 0.92);
  for (let i = 0; i < 4; i++) {
    const y = 0.25 + i * 0.42;
    const s = stone(0.3 - i * 0.02 + rnd() * 0.06, 0.34, 0.31, i % 2 ? darkM : bodyM, (rnd() - 0.5) * 0.12, y, (rnd() - 0.5) * 0.1, { seed: Math.floor(rnd() * 1000000) + 1, amp: 1.0 });
    g.add(s);
  }
  // 沙面压入最后一块岩肩，柱身的随机切面也不会让顶盖悬空。
  g.add(stone(.365,.156,.33,bodyM,0,1.67,0,{seed:15,amp:.68}));
  g.add(stone(.34,.064,.295,mat(p.sand ?? 0xffdea0),0,1.779,0,{seed:27,amp:.56}));
  return g;
}
