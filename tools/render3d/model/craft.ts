import { tiles } from './tiles.ts';
/**
 * craft.ts — 据点、鲛人村与养鱼场共用的手作造型组件。
 *
 * 这一层只做形体，不做材质口径：底色仍由各建造器从 base.ts 的 mat() 取，
 * 平涂棱面与圆面柔化由共享材质层统一处理。放在这里的是三处场景会反复使用、
 * 而且一旦改动就该三处同步的形体——小圆角木梁、两层石基、四坡屋顶、带窗台与
 * 花箱的窗、带门套和门芯板的大门、条纹雨棚、木桶木箱与盆栽。
 *
 * 为什么新增这一层：此前 hub-buildings.ts 与 village-buildings.ts 各自复制了
 * rectWindow / archMesh / namePlank，三份实现已经漂移（窗台外挑深度与门套厚度
 * 不同），细化时每改一处都要同步两处，最容易漏。共用组件只保留一份形体口径；
 * 招牌等被外部规格引用的尺寸仍留在各文件原位，因为锚点常量属于规格，不属于造型。
 */
import * as THREE from 'three';
import { mat, mesh, blob, stone, finFan, latheMesh } from './base.ts';
import { softBox } from './finish.ts';

/** 全项目共用的奶油亮面 / 暖杏 / 珊瑚橙 / 海盐薄荷 / 清透海蓝 / 靛青紫阴影族。
 *  只列常用几档，具体建筑仍按自己的主色成对取用，避免所有房子读成同一种颜色。 */
export const CRAFT = {
  cream: 0xfff3dd, creamDeep: 0xf0ddb8, creamShadow: 0xd8c39a,
  apricot: 0xf0b277, apricotDeep: 0xca8250, apricotShadow: 0x8f5a44,
  coral: 0xe97a60, coralDeep: 0xb5544a, coralShadow: 0x7d3d47,
  mint: 0x8fd4c0, mintDeep: 0x5fa48f, mintShadow: 0x477a78,
  sea: 0x74c2e4, seaDeep: 0x4a8fb4, seaShadow: 0x38627f,
  indigo: 0x4b4076, indigoDeep: 0x342c55,
  wood: 0xd9a06d, woodDeep: 0xa56f47, woodDark: 0x724c34,
  rope: 0xd8b17a, brass: 0xd9a94f,
  stone: 0xb8c0c3, stoneDeep: 0x8c989f,
  leaf: 0x74b483, leafDeep: 0x4f8767,
  glow: 0xffd79a,
};

/**
 * 小圆角木构件：倒角半径按三条边的最小值封顶，薄板不会被倒角吃掉厚度，
 * 定位仍以未倒角的外沿为准——坐标可以直接沿用 replace 前的盒体坐标。
 * 108 个三角面换来木件边缘一圈柔和的亮线，只给看得见的主体木梁用；
 * 小钉、细缝这类细节仍用普通盒体，避免面数堆在没有轮廓收益的地方。
 */
export function craftBox(w: number, h: number, d: number, material: THREE.Material,
  x = 0, y = 0, z = 0, radius = 0.014) {
  const r = Math.max(0.003, Math.min(radius, w * 0.44, h * 0.44, d * 0.44));
  return softBox(w, h, d, material, x, y, z, r);
}

/** 窄条木件：板缝、椽头、瓦垄这类宽度不足一指的零件保留直角盒体。
 *  倒角在 1.5 像素宽的东西上看不出来，面数却要翻九倍，留给大体量木梁即可。 */
export function stripBox(w: number, h: number, d: number, material: THREE.Material,
  x = 0, y = 0, z = 0) {
  return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
}

/**
 * 两层石基：下层深色宽板落地，上层浅色收分托墙，正面一排错位扁石把基脚打碎成
 * 砌石感；大门正前方留空不摆石，免得绊住门口。返回上层顶面高度，墙体从那里起。
 */
export function stoneFooting(parent: THREE.Group, o: {
  w: number; d: number; front: number;
  light: THREE.Material; dark: THREE.Material;
  doorX?: number; doorHalf?: number; top?: number;
}): number {
  const baseTop = o.top ?? 0.145;
  parent.add(craftBox(o.w + 0.3, 0.11, o.d + 0.2, o.dark, 0, 0.055, 0, 0.03));
  parent.add(craftBox(o.w + 0.18, 0.1, o.d + 0.12, o.light, 0, baseTop, 0, 0.028));
  const n = Math.max(5, Math.round(o.w / 0.28));
  for (let i = 0; i < n; i++) {
    const bx = -o.w / 2 + (o.w / (n - 1)) * i;
    if (Math.abs(bx - (o.doorX ?? 0)) < (o.doorHalf ?? 0.34)) continue;
    parent.add(stone(0.1, 0.05, 0.045, i % 2 ? o.light : o.dark, bx, 0.07, o.front + 0.1));
  }
  for (const sx of [-1, 1]) {
    parent.add(stone(0.075, 0.045, 0.05, sx < 0 ? o.light : o.dark, sx * (o.w / 2 + 0.1), 0.07, o.front - 0.08));
  }
  return baseTop + 0.05;
}

/** 四坡屋顶面的顶点缓冲：四个坡面各自成面，平涂材质下读得到清楚的四条斜棱。
 *  topD=0 时顶部收成一条屋脊；topD>0 时顶部保留一块矩形台面，用重檐的下层
 *  腰檐（上层墙体从台面里长出来），不再把方盒一层层摞到顶。 */
function hipGeometry(w: number, d: number, rise: number, ridge: number, topD: number, eaveY: number) {
  const hw = w / 2, hd = d / 2;
  const hr = Math.max(0.02, Math.min(ridge, w * 0.62)) / 2;
  const hrd = Math.max(0, Math.min(topD, d * 0.8)) / 2;
  const y0 = eaveY + 0.055;
  const y1 = y0 + rise;
  const A = [-hw, y0, hd], B = [hw, y0, hd], Cc = [hw, y0, -hd], D = [-hw, y0, -hd];
  const R1 = [-hr, y1, hrd], R2 = [hr, y1, hrd];
  const R3 = [hr, y1, -hrd], R4 = [-hr, y1, -hrd];
  const pos: number[] = [];
  const tri = (a: number[], b: number[], c: number[]) => pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  tri(A, B, R2); tri(A, R2, R1);       // 前坡（朝 +Z）
  tri(Cc, D, R4); tri(Cc, R4, R3);     // 后坡
  tri(D, A, R1); tri(D, R1, R4);       // 左坡
  tri(B, Cc, R3); tri(B, R3, R2);      // 右坡
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return { geo, y1, hr, hrd };
}

/**
 * 四坡屋顶：宽檐板 + 四坡屋面 + 弧面筒瓦 + 檐下椽头 + 屋脊压条和端头圆套。
 * 返回屋脊顶高度，供屋脊装饰（月亮牌、珍珠、天线碟等）按实际高度挂接。
 *
 * 为什么不用收分四棱台叠层：三层变径棱柱在正交正面看是三个梯形盒子，正是
 * 这一轮要消掉的「方块堆砌」读法。四坡屋面给出一条连续的斜边轮廓，檐板外挑、
 * 椽头露出一排方头，近看是木作，远看是干净的屋顶剪影。
 */
export function hipRoof(parent: THREE.Group, o: {
  w: number; d: number; rise: number; ridge: number;
  x?: number; y?: number; z?: number;
  roof: THREE.Material; trim: THREE.Material; cap: THREE.Material;
  courses?: boolean; topD?: number;
}): number {
  const g = new THREE.Group();
  g.position.set(o.x ?? 0, o.y ?? 0, o.z ?? 0);
  parent.add(g);
  const topD = o.topD ?? 0;
  const { geo, y1, hr, hrd } = hipGeometry(o.w, o.d, o.rise, o.ridge, topD, 0);
  g.add(mesh(geo, o.roof));
  // 檐口挑板：比屋面四周各宽出一指，底沿压深色滴水线
  g.add(craftBox(o.w + 0.16, 0.055, o.d + 0.16, o.trim, 0, 0.026, 0, 0.02));
  g.add(stripBox(o.w + 0.18, 0.022, o.d + 0.18, o.cap, 0, -0.006, 0));
  // 正坡檐板与椽头：三根方椽承檐，位置按跨度等分
  g.add(craftBox(o.w + 0.2, 0.06, 0.05, o.trim, 0, 0.058, o.d / 2 + 0.06, 0.016));
  for (let i = 0; i < 3; i++) {
    const rx = -o.w / 2 + 0.2 + (i * (o.w - 0.4)) / 2;
    g.add(stripBox(0.05, 0.05, 0.2, o.cap, rx, 0.028, o.d / 2 + 0.06));
  }
  tiles(g, o.w, hr*2, .055, o.rise, o.d/2, hrd, o.roof, o.courses===false?1:o.rise>.35?3:2);
  // 屋脊压条与两端圆套：脊长比坡顶略长，端头做圆角套头收势
  const ridgeLen = Math.max(0.06, hr * 2);
  g.add(craftBox(ridgeLen + 0.16, 0.055, 0.11, o.cap, 0, y1 + 0.02, 0, 0.02));
  for (const sx of [-1, 1]) {
    g.add(craftBox(0.075, 0.075, 0.115, o.trim, sx * (ridgeLen + 0.16) / 2, y1 + 0.02, 0, 0.036));
  }
  return g.position.y + y1 + 0.04;
}

/** 拱形门板/门框轮廓：拱顶两段四分之一弧过渡到直墙段，挤出成厚度带小倒角。 */
export function archPanel(w: number, h: number, depth: number, material: THREE.Material, radius = 0.012) {
  const s = new THREE.Shape();
  const r = w / 2;
  const springY = Math.max(0.001, h - r);
  s.moveTo(-r, 0);
  s.lineTo(-r, springY);
  s.absarc(0, springY, r, Math.PI, 0, true);
  s.lineTo(r, 0);
  s.closePath();
  return mesh(
    new THREE.ExtrudeGeometry(s, {
      depth, bevelEnabled: true, bevelSize: radius, bevelThickness: radius * 0.7,
      bevelSegments: 1, curveSegments: 16,
    }),
    material,
  );
}

/**
 * 方窗：深色洞口 + 发光窗面 + 圆角木窗套 + 窗棂 + 外挑窗台，可选折叠窗扇与花箱。
 * 组原点在窗心、正面朝 +Z。窗面用 emissive 而非纯色块，因为水下与夜间场景
 * 光照偏暗，纯色窗会读成墙上的窟窿。
 */
export function windowUnit(parent: THREE.Group, o: {
  x: number; y: number; z: number; w: number; h: number;
  frame: THREE.Material; glass?: THREE.Material;
  glowColor?: number; intensity?: number;
  bars?: 'cross' | 'vbars' | 'none';
  shutters?: boolean; flower?: boolean; sill?: boolean;
}) {
  const g = new THREE.Group();
  g.position.set(o.x, o.y, o.z);
  parent.add(g);
  const w = o.w, h = o.h;
  const glass = o.glass ?? mat(0xffe9c8, 0.28, {
    emissive: o.glowColor ?? 0xffb257, emissiveIntensity: o.intensity ?? .68,
  });
  // 洞口：比窗面外扩一圈的深色底，窗套压在上面形成一圈阴影缝
  g.add(craftBox(w + 0.05, h + 0.05, 0.03, mat(0x4a3b3a, 0.8), 0, 0, -0.012, 0.01));
  g.add(craftBox(w, h, 0.035, glass, 0, 0, 0.006, 0.008));
  // 窗套：四根圆角木条，顶梁比两侧略长，与窗台一起把窗面框成一个木匣
  g.add(craftBox(w + 0.16, 0.055, 0.075, o.frame, 0, h / 2 + 0.028, 0.018, 0.016));
  g.add(craftBox(0.055, h + 0.05, 0.075, o.frame, -(w / 2 + 0.028), 0, 0.018, 0.016));
  g.add(craftBox(0.055, h + 0.05, 0.075, o.frame, w / 2 + 0.028, 0, 0.018, 0.016));
  if (o.sill !== false) {
    // 窗台向两侧各挑出一个拳头的宽度，下沿再压一条细阴影线
    g.add(craftBox(w + 0.22, 0.06, 0.11, o.frame, 0, -(h / 2 + 0.035), 0.03, 0.018));
    g.add(craftBox(w + 0.18, 0.018, 0.06, mat(0x7a5242, 0.85), 0, -(h / 2 + 0.07), 0.02, 0.006));
  }
  // 窗棂：十字或竖条，条宽收细，远看是窗格而不是把窗面切碎
  if ((o.bars ?? 'cross') === 'cross') {
    g.add(craftBox(0.022, h, 0.02, o.frame, 0, 0, 0.032, 0.008));
    g.add(craftBox(w, 0.022, 0.02, o.frame, 0, 0, 0.032, 0.008));
  } else if (o.bars === 'vbars') {
    const n = Math.max(2, Math.round(w / 0.17));
    for (let i = 0; i <= n; i++) {
      g.add(craftBox(0.018, h, 0.018, o.frame, -w / 2 + (i * w) / n, 0, 0.032, 0.007));
    }
  }
  // 折叠窗扇：两片窄板贴着窗套外缘向内半开，板面两道横压条读作百叶
  if (o.shutters) {
    for (const sx of [-1, 1]) {
      const sh = new THREE.Group();
      sh.position.set(sx * (w / 2 + 0.1), 0, 0.02);
      sh.rotation.y = sx * 0.5;
      g.add(sh);
      sh.add(craftBox(0.13, h + 0.04, 0.03, o.frame, 0, 0, 0, 0.012));
      for (const fy of [-0.2, 0.2]) {
        sh.add(craftBox(0.1, 0.022, 0.014, mat(0x7a5242, 0.85), 0, fy * h, 0.02, 0.005));
      }
    }
  }
  if (o.flower) flowerBox(g, 0, -(h / 2 + 0.12), 0.09, w * 0.82);
  return g;
}

/** 门前的花箱：木槽 + 两朵暖色小花 + 两片叶，给店面一档「有人在住」的生活感。 */
export function flowerBox(parent: THREE.Group, x: number, y: number, z: number, w: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  const wood = mat(CRAFT.woodDeep, 0.8);
  g.add(craftBox(w, 0.1, 0.13, wood, 0, 0, 0, 0.016));
  g.add(craftBox(w - 0.04, 0.02, 0.1, mat(0x4c3a2a, 0.95), 0, 0.05, 0, 0.006));
  const petal = mat(CRAFT.coral, 0.6);
  const petal2 = mat(0xf3d27a, 0.6);
  const leaf = mat(CRAFT.leaf, 0.7);
  for (let i = 0; i < 2; i++) {
    const fx = -w * 0.2 + i * w * 0.4;
    g.add(blob(0.042, 0.038, 0.038, i ? petal2 : petal, fx, 0.1, 0.012));
    g.add(finFan(0.1, 0.07, 0.014, leaf, fx + (i ? 0.068 : -0.068), 0.075, 0.02, Math.PI / 2 + (i ? -0.35 : 0.35), 'round'));
  }
  return g;
}

/** 陶盆小植物：lathe 盆身 + 三片圆扇叶，盆沿一圈唇线。给门边、墙角补一档矮景。 */
export function potPlant(parent: THREE.Group, x: number, z: number, opts: {
  scale?: number; pot?: number; leaf?: number; leafDeep?: number;
} = {}) {
  const s = opts.scale ?? 1;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  parent.add(g);
  const potM = mat(opts.pot ?? CRAFT.apricotDeep, 0.8, { side: THREE.DoubleSide });
  g.add(mesh(new THREE.CylinderGeometry(0.075, 0.055, 0.11, 14, 1, true), potM, 0, 0.055, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.012, 12), mat(opts.pot ?? CRAFT.apricotDeep, 0.85), 0, 0.006, 0));
  g.add(mesh(new THREE.TorusGeometry(0.075, 0.011, 6, 18), mat(CRAFT.creamShadow, 0.7), 0, 0.11, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 12), mat(0x4c3a2a, 0.95), 0, 0.105, 0));
  const leafM = mat(opts.leaf ?? CRAFT.leaf, 0.7);
  const leafDarkM = mat(opts.leafDeep ?? CRAFT.leafDeep, 0.7);
  for (let i = 0; i < 3; i++) {
    g.add(finFan(0.17, 0.08, 0.014, i === 1 ? leafDarkM : leafM, (i - 1) * 0.02, 0.14, (i - 1) * 0.012, Math.PI / 2 + (i - 1) * 0.45, 'round'));
  }
  return g;
}

/**
 * 大门：外圈门套拱、内圈门板拱、三块竖向门芯板、两道门铰、门环与门槛石。
 * 组原点在门槛中线、正面朝 +Z；门套比门板外扩一圈形成一圈阴影缝。
 */
export function doorUnit(parent: THREE.Group, o: {
  x: number; y: number; z: number; w: number; h: number;
  leaf: THREE.Material; frame: THREE.Material;
  threshold?: THREE.Material; glow?: number;
}) {
  const g = new THREE.Group();
  g.position.set(o.x, o.y, o.z);
  parent.add(g);
  const w = o.w, h = o.h;
  // 门套：比门洞大一圈的拱，向外挑出一点厚度
  const frame = archPanel(w + 0.16, h + 0.14, 0.05, o.frame);
  frame.position.set(0, -0.012, -0.012);
  g.add(frame);
  // 门板：内圈拱，门芯三块竖板用浅一档的木色区分
  const leaf = archPanel(w, h, 0.055, o.leaf, 0.01);
  leaf.position.set(0, 0, 0.018);
  g.add(leaf);
  const zf = 0.078;
  g.add(craftBox(w * 0.78, 0.02, 0.014, mat(0x8a5f45, 0.85), 0, h * 0.52, zf, 0.005));
  for (const gx of [-w / 6, w / 6]) {
    g.add(craftBox(0.018, h * 0.72, 0.012, mat(0x7a5242, 0.85), gx, h * 0.42, zf, 0.004));
  }
  // 门铰与门环：门铰两条短横带落在门板中腰，门环带一个圆底座
  for (const hy of [h * 0.33, h * 0.6]) {
    g.add(craftBox(w * 0.42, 0.03, 0.016, mat(CRAFT.brass, 0.45, { metalness: 0.35 }), -w * 0.2, hy, zf + 0.004, 0.005));
  }
  g.add(mesh(new THREE.TorusGeometry(0.032, 0.008, 6, 14), mat(CRAFT.brass, 0.45), w / 2 - 0.09, h * 0.46, zf + 0.02));
  g.add(blob(0.024, 0.024, 0.018, mat(CRAFT.brass, 0.45), w / 2 - 0.09, h * 0.46, zf + 0.012));
  if (o.threshold) {
    g.add(craftBox(w + 0.3, 0.06, 0.26, o.threshold, 0, 0.03, 0.13, 0.022));
  }
  return g;
}

/** 空白招牌板：浅木圆角板面 + 深色压边 + 可选拼缝与四角钉点。
 *  几何外沿严格等于 w×h：外部规格按这个尺寸计算叠字区，板面不得外扩。 */
export function signBoard(w: number, h: number, faceMat: THREE.Material, frameMat: THREE.Material,
  nails = false, seams = false) {
  const g = new THREE.Group();
  g.add(craftBox(w, h, 0.05, faceMat, 0, 0, 0, 0.016));
  const d = 0.03;
  g.add(craftBox(w, 0.032, 0.018, frameMat, 0, h / 2 - 0.016, d, 0.006));
  g.add(craftBox(w, 0.032, 0.018, frameMat, 0, -(h / 2 - 0.016), d, 0.006));
  g.add(craftBox(0.032, h, 0.018, frameMat, -(w / 2 - 0.016), 0, d, 0.006));
  g.add(craftBox(0.032, h, 0.018, frameMat, w / 2 - 0.016, 0, d, 0.006));
  if (seams) {
    for (const fy of [-1 / 6, 1 / 6]) {
      g.add(craftBox(w - 0.08, 0.011, 0.01, frameMat, 0, h * fy, d - 0.004, 0.004));
    }
  }
  if (nails) {
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.02, 8),
          mat(0x4a423e, 0.4), sx * (w / 2 - 0.06), sy * (h / 2 - 0.05), d + 0.008));
      }
    }
  }
  return g;
}

/** 条纹雨棚：六条窄板拼成一块前低后高的坡面，前沿再挂一排圆角垂片。
 *  组原点在棚面后上沿，向前（+Z）伸出 depth；宽度 w 与两侧托臂由调用方定位。 */
export function awning(parent: THREE.Group, o: {
  x: number; y: number; z: number; w: number; depth: number;
  stripeA: THREE.Material; stripeB: THREE.Material; frame: THREE.Material;
}) {
  const g = new THREE.Group();
  g.position.set(o.x, o.y, o.z);
  g.rotation.x = 0.42;
  parent.add(g);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const sw = o.w / n;
    g.add(craftBox(sw - 0.006, 0.022, o.depth, i % 2 ? o.stripeA : o.stripeB,
      -o.w / 2 + sw * (i + 0.5), 0, o.depth / 2, 0.006));
  }
  g.add(craftBox(o.w + 0.03, 0.03, 0.028, o.frame, 0, 0, 0.01, 0.008));
  // 前沿垂片：半圆角小块，随条纹同色，底边参差一点点
  for (let i = 0; i < n; i++) {
    const sw = o.w / n;
    g.add(craftBox(sw - 0.02, 0.075, 0.016, i % 2 ? o.stripeA : o.stripeB,
      -o.w / 2 + sw * (i + 0.5), -0.045, o.depth + 0.004, 0.022));
  }
  return g;
}

/** 木桶：lathe 桶身两头略收、两道铁箍、顶面盖板。原点在桶底中心。 */
export function barrel(parent: THREE.Group, x: number, y: number, z: number, r: number, h: number,
  o: { wood?: number; hoop?: THREE.Material } ) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  const woodM = mat(o.wood ?? CRAFT.woodDeep, 0.8);
  const body = latheMesh(
    [[r * 0.78, 0], [r * 0.92, h * 0.18], [r, h * 0.5], [r * 0.92, h * 0.82], [r * 0.78, h]],
    woodM, 18,
  );
  g.add(body);
  const hoopM = o.hoop ?? mat(0x7d6a5a, 0.5, { metalness: 0.25 });
  for (const hy of [h * 0.18, h * 0.82]) {
    const hoop = mesh(new THREE.TorusGeometry(r * 0.94, 0.012, 6, 20), hoopM, 0, hy, 0);
    hoop.rotation.x = Math.PI / 2;
    g.add(hoop);
  }
  g.add(mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.78, 0.02, 16), mat(CRAFT.creamDeep, 0.7), 0, h + 0.005, 0));
  return g;
}

/** 木箱：箱体 + 三条面板压条 + 四角竖包角 + 顶部一圈盖沿。原点在箱底中心。 */
export function crateBox(parent: THREE.Group, x: number, y: number, z: number, s: number,
  o: { wood?: number; edge?: number; ry?: number } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = o.ry ?? 0;
  parent.add(g);
  const woodM = mat(o.wood ?? CRAFT.wood, 0.78);
  const edgeM = mat(o.edge ?? CRAFT.woodDark, 0.8);
  g.add(craftBox(s, s * 0.94, s * 0.8, woodM, 0, s * 0.47, 0, 0.018));
  for (const py of [0.26, 0.5, 0.74]) {
    g.add(craftBox(s * 0.96, s * 0.16, s * 0.02, edgeM, 0, s * py, s * 0.41, 0.006));
  }
  for (const sx of [-1, 1]) {
    g.add(craftBox(s * 0.1, s * 0.94, s * 0.04, edgeM, sx * s * 0.45, s * 0.47, s * 0.415, 0.008));
  }
  g.add(craftBox(s * 1.04, s * 0.08, s * 0.86, edgeM, 0, s * 0.95, 0, 0.012));
  return g;
}

/** 绳圈：两圈盘绳加一个斜搭的绳头，给码头和农场角落补一档作业痕迹。 */
export function ropeCoil(parent: THREE.Group, x: number, y: number, z: number, r: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  const ropeM = mat(CRAFT.rope, 0.9);
  for (const [rr, hy] of [[r, 0.012], [r * 0.82, 0.03], [r * 0.64, 0.046]] as const) {
    const loop = mesh(new THREE.TorusGeometry(rr, 0.014, 6, 22), ropeM, 0, hy, 0);
    loop.rotation.x = Math.PI / 2;
    g.add(loop);
  }
  g.add(blob(0.02, 0.015, 0.02, ropeM, r * 0.5, 0.06, r * 0.4));
  return g;
}

/** 檐角吊盆：组原点在挂点，短绳垂下 0.2、陶盆口朝上、三片长叶向两侧垂落。
 *  用来填补檐下墙角这块最容易被忽略的空白，读起来是有人每天在打理的店。 */
export function hangingPlanter(parent: THREE.Group, x: number, y: number, z: number, opts: {
  scale?: number; pot?: number; leaf?: number; rope?: number;
} = {}) {
  const s = opts.scale ?? 1;
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(s);
  parent.add(g);
  const ropeM = mat(opts.rope ?? CRAFT.rope, 0.9);
  g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), ropeM, 0, -0.1, 0));
  g.add(mesh(new THREE.TorusGeometry(0.022, 0.007, 6, 12), ropeM, 0, -0.2, 0));
  const potM = mat(opts.pot ?? CRAFT.apricotDeep, 0.8, { side: THREE.DoubleSide });
  g.add(mesh(new THREE.CylinderGeometry(0.075, 0.05, 0.1, 14, 1, true), potM, 0, -0.27, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 12), mat(opts.pot ?? CRAFT.apricotDeep, 0.85), 0, -0.32, 0));
  g.add(mesh(new THREE.TorusGeometry(0.075, 0.01, 6, 18), mat(CRAFT.creamShadow, 0.7), 0, -0.22, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.008, 12), mat(0x4c3a2a, 0.95), 0, -0.221, 0));
  const leafM = mat(opts.leaf ?? CRAFT.leaf, 0.75);
  for (let i = 0; i < 3; i++) {
    g.add(finFan(0.2, 0.075, 0.012, leafM, (i - 1) * 0.03, -0.26, (i - 1) * 0.012, -Math.PI / 2 + (i - 1) * 0.5, 'round'));
  }
  return g;
}
