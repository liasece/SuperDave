import { tiles } from './tiles.ts';
import { windowUnit, signBoard, craftBox } from './craft.ts';
/**
 * village-buildings.ts — 鲛人村建筑组件：居民建筑四变体（工坊/铁匠铺/村长宅/小屋）、
 * 游戏厅、村口门与村牌四个 builder，供主代理按统一契约拼入村庄场景。
 *
 * 拼合契约（与主代理的约定，本文件单方面保证）：
 * - 根组原点在地面中心 (0,0,0)，+Y 向上，正面朝 +Z（相机侧），底部贴 y=0。
 * - 全部确定性：无 Math.random，变化只来自 opts.seed 派生的线性同余序列。
 * - 可动节点只用约定名：lanternN / kelpN / flag / vSmoke / vNeon / vGlowN /
 *   vForge / vSign；其余部件一律匿名，主代理的 poseAnim 据此补规则即可。
 * - 招牌只做空白 plank 不做文字几何：建筑 plank 中心固定在建筑高度约 51%、
 *   宽约占建筑宽 42%，游戏厅状态带在高度 62% 宽占 60%，村口门悬牌中心约高度
 *   68%，村牌大 plank 中心约高度 70% 宽占全宽 78%——文字由主代理按这些相对
 *   位置用 Canvas 叠加，几何侧不预留别的口径。
 */
import * as THREE from 'three';
import { mat, mesh, blob, stone, fin, finFan, taperedTube, latheMesh, limbSegment } from './base.ts';

/* ---------- 确定性序列（与 scene.ts 的 rnd 同口径的 LCG） ----------
 * 每个 builder 只在入口派生一条序列并按固定顺序消费，同一 seed 永远得到
 * 同一栋房子；换 seed 才换形，避免拼村时每栋都靠手调参数区分。 */
function makeRnd(seed: number) {
  let state = (Math.floor(Number(seed) || 0) >>> 0) || 7;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/* ---------- 构件小工具（都直接挂 parent，坐标为 parent 本地系） ---------- */
function addBox(parent: THREE.Group, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, rz = 0) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  m.rotation.z = rz;
  parent.add(m);
  return m;
}

function addCyl(parent: THREE.Group, rTop: number, rBottom: number, h: number, material: THREE.Material, x: number, y: number, z: number, seg = 16) {
  const m = mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), material, x, y, z);
  parent.add(m);
  return m;
}

/** 屋顶收分层：四棱台（变径圆柱旋转成方台再按深宽比压扁），底宽顶窄使整栋向顶收分，
 * 不是把方盒子平堆到顶——这条轮廓线是村里所有建筑共用的语言。 */
function roofTier(parent: THREE.Group, wBottom: number, dBottom: number, wTop: number, h: number, material: THREE.Material, x: number, y: number, z: number) {
  const geo = new THREE.CylinderGeometry(wTop / Math.SQRT2, wBottom / Math.SQRT2, h, 4, 1);
  geo.rotateY(Math.PI / 4); // 棱落在四角后，scale.z 才是沿正面的深度方向压扁
  const m = mesh(geo, material, x, y, z);
  m.scale.z = dBottom / wBottom;
  parent.add(m);
  return m;
}

/** 拱形门板/门框轮廓（Shape 以门洞底缘中点为原点向上 Extrude）：拱顶用两段四分之一弧
 * 近似，挤出深度成门板厚，不再用方板加半圆柱拼装。 */
function archMesh(w: number, h: number, depth: number, material: THREE.Material) {
  const s = new THREE.Shape();
  const r = w / 2;
  const springY = h - r; // 拱顶起拱点：直墙段到此为止，往上收成半圆
  s.moveTo(-r, 0);
  s.lineTo(-r, springY);
  s.absarc(0, springY, r, Math.PI, 0, true);
  s.lineTo(r, 0);
  s.closePath();
  return mesh(
    new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 18 }),
    material,
  );
}

/** 方窗组件：深色窗框 + 发光窗面 + 十字棂 + 窗台，组原点在窗心、正面朝 +Z。
 * 发光面用 emissive 而非纯色块，是因为水下场景光照偏暗，纯色窗在夜景里会读成窟窿。 */
function rectWindow(parent: THREE.Group, x: number, y: number, z: number, w: number, h: number, frameMat: THREE.Material, glowColor = 0xffb257, intensity = 1.6, bars: 'cross' | 'vbars' | 'none' = 'cross') {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  addBox(g, w + 0.12, h + 0.12, 0.07, frameMat, 0, 0, 0);
  addBox(g, w, h, 0.04, mat(0xffe2b0, 0.3, { emissive: glowColor, emissiveIntensity: intensity }), 0, 0, 0.025);
  if (bars === 'cross') {
    addBox(g, 0.035, h, 0.02, frameMat, 0, 0, 0.055);
    addBox(g, w, 0.035, 0.02, frameMat, 0, 0, 0.055);
  } else if (bars === 'vbars') {
    const n = Math.max(2, Math.round(w / 0.18));
    for (let i = 0; i <= n; i++) {
      addBox(g, 0.03, h, 0.02, frameMat, -w / 2 + (i * w) / n, 0, 0.055);
    }
  }
  addBox(g, w + 0.18, 0.05, 0.1, frameMat, 0, -(h / 2 + 0.09), 0.02); // 窗台
  return g;
}

/** 圆窗组件：圆环框 + 发光圆盘 + 十字棂，组原点在圆心、正面朝本地 +Z，
 * 挂到侧墙时由调用方转 Y 轴即可（舷窗、村长宅圆窗共用这一只）。 */
function roundWindow(parent: THREE.Group, x: number, y: number, z: number, r: number, frameMat: THREE.Material, glowColor = 0xffd9a0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  g.add(mesh(new THREE.TorusGeometry(r + 0.015, 0.035, 10, 28), frameMat, 0, 0, 0));
  const disc = mesh(
    new THREE.CylinderGeometry(r, r, 0.035, 24),
    mat(0xffe6bb, 0.3, { emissive: glowColor, emissiveIntensity: 1.5 }),
    0, 0, 0.004,
  );
  disc.rotation.x = Math.PI / 2;
  g.add(disc);
  addBox(g, r * 2, 0.03, 0.018, frameMat, 0, 0, 0.032);
  addBox(g, 0.03, r * 2, 0.018, frameMat, 0, 0, 0.032);
  return g;
}

/** 空白招牌 plank：浅木板面 + 深色边框条贴在正面边缘，组原点在 plank 中心。
 * 文字不进几何，因为主代理要按建筑状态换字（Canvas 每帧可改），几何只留拍位。
 * nails=true 时四角加钉点，村口门牌与村牌用，钉点是远看时的定位锚。 */
function namePlank(w: number, h: number, faceMat: THREE.Material, frameMat: THREE.Material, nails = false, seams = false) {
  const g = new THREE.Group();
  addBox(g, w, h, 0.05, faceMat, 0, 0, 0);
  const d = 0.032;
  addBox(g, w, 0.035, 0.018, frameMat, 0, h / 2 - 0.018, d);
  addBox(g, w, 0.035, 0.018, frameMat, 0, -(h / 2 - 0.018), d);
  addBox(g, 0.035, h, 0.018, frameMat, -(w / 2 - 0.018), 0, d);
  addBox(g, 0.035, h, 0.018, frameMat, w / 2 - 0.018, 0, d);
  if (seams) {
    // 木板拼缝在文字区上下三分处，叠字后仍露边框、缝线不抢字
    for (const fy of [-1 / 6, 1 / 6]) {
      addBox(g, w - 0.08, 0.012, 0.01, frameMat, 0, h * fy, 0.028);
    }
  }
  if (nails) {
    const nailM = mat(0x3a3f46, 0.4);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const nail = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.02, 10), nailM, sx * (w / 2 - 0.065), sy * (h / 2 - 0.055), 0.04);
        nail.rotation.x = Math.PI / 2;
        g.add(nail);
      }
    }
  }
  return g;
}

/** 烟气组 vSmoke：原点在烟口，3 个半透明浅灰球沿漂移方向串升、越往上越大越淡，
 * 模拟热气上升扩散；三球同组供 poseAnim 整组浮动，不逐球做形变。 */
function smoke(parent: THREE.Group, x: number, y: number, z: number, drift = 0.09) {
  const g = new THREE.Group();
  g.name = 'vSmoke';
  g.position.set(x, y, z);
  parent.add(g);
  for (let i = 0; i < 3; i++) {
    const sm = mat(0xdfe5ea, 0.95, { transparent: true, opacity: 0.5 - i * 0.13, depthWrite: false });
    g.add(blob(0.065 + i * 0.03, 0.055 + i * 0.025, 0.06 + i * 0.028, sm, drift * i * 1.6, 0.07 + i * 0.17, i % 2 ? 0.025 : -0.015));
  }
  return g;
}

/** 小灯笼组件：组原点在挂点，绳—顶盖—Lathe 灯身—底盖—流苏整串下垂，晕组 vGlowN
 * 只罩住灯身（不罩流苏），供 poseAnim 以挂点为轴摆动、亮度脉动只作用于晕。 */
function lantern(parent: THREE.Group, name: string, glowName: string, x: number, y: number, z: number, bodyColor = 0xffc06a, scale = 1) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);
  const darkM = mat(0x6e3324, 0.7);
  addCyl(g, 0.012, 0.012, 0.09, darkM, 0, -0.045, 0, 8); // 挂绳
  addCyl(g, 0.05, 0.066, 0.035, darkM, 0, -0.105, 0, 14); // 顶盖
  const bodyM = mat(bodyColor, 0.5, { emissive: 0xff9a3c, emissiveIntensity: 1.4 });
  const body = latheMesh(
    [[0.02, -0.1], [0.07, -0.08], [0.095, -0.02], [0.095, 0.04], [0.07, 0.09], [0.02, 0.1]],
    bodyM, 24,
  );
  body.position.y = -0.23;
  g.add(body);
  // 灯身竖纹：三根深红细条沿球面贴在正面弧上，远看就是灯笼的肋
  const ribM = mat(0xb55a2a, 0.6);
  for (const [rx, rz2, ry] of [[-0.055, 0.078, 0.6], [0.055, 0.078, -0.6], [0, 0.097, 0]] as const) {
    const rib = addBox(g, 0.015, 0.16, 0.01, ribM, rx, -0.23, rz2);
    rib.rotation.y = ry;
  }
  addCyl(g, 0.066, 0.05, 0.035, darkM, 0, -0.345, 0, 14); // 底盖
  for (const dx of [-0.03, 0, 0.03]) {
    addCyl(g, 0.006, 0.006, 0.11, ribM, dx, -0.415, 0, 6); // 流苏
  }
  g.add(blob(0.018, 0.018, 0.018, ribM, 0, -0.475, 0));
  const glow = new THREE.Group();
  glow.name = glowName;
  glow.position.set(0, -0.23, 0);
  g.add(glow);
  glow.add(blob(0.17, 0.18, 0.17, mat(0xffc98a, 1, { transparent: true, opacity: 0.16, depthWrite: false, emissive: 0xff9a3c, emissiveIntensity: 0.6 }), 0, 0, 0));
  return g;
}

/** 海草小簇 kelpN：五片 round 扇叶自根部向外扇开，组原点在根部供整簇摆动；
 * 只做墙脚点缀量级（半米高），不与主代理另布的海草地被抢戏。 */
function kelpTuft(parent: THREE.Group, name: string, x: number, y: number, z: number, leafMat: THREE.Material, scale = 1) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  g.scale.setScalar(scale);
  parent.add(g);
  for (let i = 0; i < 5; i++) {
    const spread = (i - 2) * 0.24;
    const blade = finFan(0.19, 0.07, 0.014, leafMat, Math.sin(spread) * 0.03, 0, (i % 2 ? 0.02 : -0.015), Math.PI / 2 + spread, 'round');
    g.add(blade);
  }
  return g;
}

/** 墙脚小石/贝点缀：扁球石头加一枚扇贝，石头压住墙根避免建筑像浮在沙上。 */
function footDressing(parent: THREE.Group, cx: number, cz: number, stoneM: THREE.Material, shellM: THREE.Material) {
  parent.add(stone(0.11, 0.055, 0.08, stoneM, cx, 0.035, cz));
  const shell = blob(0.05, 0.042, 0.02, shellM, cx + 0.09, 0.05, cz + 0.04);
  shell.rotation.z = 0.5;
  parent.add(shell);
}

/* ============================================================
 * 居民建筑四变体共用骨架
 * ============================================================ */

// 变体配色按「亮面 / 主色 / 暗面」三档存，墙、屋顶、门各自成档，拼村时换档不换形。
const HUT_PRESETS: Record<string, any> = {
  kobura: {
    totalW: 2.3, totalH: 2.0, wallW: 1.88, wallH: 1.02, wallD: 0.76, tiers: 3,
    light: 0x63d2c2, main: 0x2f9a8f, dark: 0x1d6b64,
    roofLight: 0x4a97a8, roofMain: 0x2e6f7d, roofDark: 0x1d4c59,
    door: 0x6b4a30, doorX: -0.3, winX: 0.52,
  },
  smith: {
    totalW: 2.3, totalH: 2.0, wallW: 1.88, wallH: 1.02, wallD: 0.76, tiers: 3,
    light: 0xc08a54, main: 0x9a6a3e, dark: 0x6e4a2a,
    roofLight: 0xb06544, roofMain: 0x8c4f36, roofDark: 0x653525,
    door: 0x4f3520, doorX: -0.34, winX: 0.52, forgeWin: true,
  },
  elder: {
    // 村长宅略窄高：墙窄一截、墙身拉高、屋顶只做两大檐，屋脊珍珠补足高度不靠堆层数
    totalW: 2.0, totalH: 2.15, wallW: 1.78, wallH: 1.16, wallD: 0.76, tiers: 2,
    light: 0xa98bd6, main: 0x7f63b0, dark: 0x5a4390,
    roofLight: 0x65509c, roofMain: 0x4a3876, roofDark: 0x372a5c,
    door: 0x4a3566, doorX: 0, winX: 0,
  },
};

const HOUSE_PALETTES = [
  { light: 0x8fd0c2, main: 0x4f9a8a, dark: 0x2e6b5e, roofLight: 0xd9a86a, roofMain: 0xb57e4a, roofDark: 0x83582f, door: 0x6b4a30 },
  { light: 0xf2b8a0, main: 0xd97e63, dark: 0xa3543e, roofLight: 0x7fb6c9, roofMain: 0x558aa8, roofDark: 0x3a6480, door: 0x5d4030 },
  { light: 0xb5d68a, main: 0x7aa85a, dark: 0x4f7538, roofLight: 0xc9734f, roofMain: 0xa3543a, roofDark: 0x753a28, door: 0x6b4a30 },
  { light: 0xd9c9a8, main: 0xb3a07c, dark: 0x7d6f4f, roofLight: 0x5f8a9a, roofMain: 0x3f6d7d, roofDark: 0x2c4f5c, door: 0x5d4030 },
];

/**
 * 鲛人村居民建筑骨架 + 四变体：石基、竖板墙、分层收分屋顶、拱门、暖光窗与空白招牌
 * plank 五层共用，变体只在屋顶附件与墙边陈设上分化身份——柯布拉工坊（青蓝）靠
 * 舷窗、天线碟、排烟管与无人机零件读出修械行当；铁匠铺（暖棕）靠高烟囱、炉火大窗、
 * 砧台、水桶与侧墙武器架读出锻造营生；村长大宅（紫）靠双檐屋顶、宝珠屋脊、双圆窗、
 * 门帘与石阶读出体面；居民小屋按 seed 在配色/屋顶层数/烟囱/窗形间确定性变化，
 * 传入 palette 时只覆盖主色档、形制逻辑不变。
 */
export function buildVillageHut(variant: string, p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const houseRnd = variant === 'house' ? makeRnd((Math.floor(Number(opts.seed) || 1) - 1 + 4000) * 7919 + 13) : null;
  let cfg: any;
  if (variant === 'house') {
    const seed = Math.min(4, Math.max(1, Math.floor(Number(opts.seed) || 1)));
    cfg = {
      ...HOUSE_PALETTES[(seed - 1) % 4],
      totalW: 2.3, totalH: 2.0, wallW: 1.88, wallH: 1.02, wallD: 0.76,
      tiers: houseRnd!() > 0.45 ? 3 : 2,
      houseChimney: houseRnd!() > 0.4,
      winRound: houseRnd!() > 0.5,
      doorX: 0,
    };
    cfg.doorX = houseRnd!() > 0.5 ? -0.32 : 0.28;
    cfg.winX = cfg.doorX > 0 ? -0.52 : 0.52;
    // palette 传入时覆盖色档：认 wall/roof 主色与 light/dark 明暗档，别名一并兜底
    const pal = p.palette;
    if (pal && typeof pal === 'object') {
      if (pal.wall ?? pal.main ?? pal.wallMain) cfg.main = pal.wall ?? pal.main ?? pal.wallMain;
      if (pal.roof ?? pal.roofMain) cfg.roofMain = pal.roof ?? pal.roofMain;
      if (pal.light ?? pal.wallLight) cfg.light = pal.light ?? pal.wallLight;
      if (pal.dark ?? pal.wallDark) cfg.dark = pal.dark ?? pal.wallDark;
      if (pal.roofLight) cfg.roofLight = pal.roofLight;
      if (pal.roofDark ?? pal.darkRoof) cfg.roofDark = pal.roofDark ?? pal.darkRoof;
      if (pal.door) cfg.door = pal.door;
    }
    if (p.wall) cfg.main = p.wall;
    if (p.roof) cfg.roofMain = p.roof;
  } else {
    // 未知变体退回小屋形制并补齐尺寸字段，避免墙宽缺失时整栋塌成 NaN
    cfg = { ...(HUT_PRESETS[variant] || { ...HOUSE_PALETTES[0], wallW: 1.88, wallH: 1.02, wallD: 0.76, tiers: 3, doorX: 0, winX: 0.52 }) };
    if (p.palette && typeof p.palette === 'object') {
      const pal = p.palette;
      if (pal.wall ?? pal.main) cfg.main = pal.wall ?? pal.main;
      if (pal.roof) cfg.roofMain = pal.roof;
    }
  }

  const lightM = mat(cfg.light, 0.75);
  const mainM = mat(cfg.main, 0.8);
  const darkM = mat(cfg.dark, 0.85);
  const roofLightM = mat(cfg.roofLight, 0.8, { flatShading: true });
  const roofMainM = mat(cfg.roofMain, 0.85, { flatShading: true });
  const roofDarkM = mat(cfg.roofDark, 0.85);
  const trimM = mat(0x784d45, 0.75);
  const stoneLightM = mat(0x9aa0a3, 0.95);
  const stoneDarkM = mat(0x6e7478, 0.95);
  const ropeM = mat(0xa8845c, 0.85);

  const wallW = cfg.wallW, wallH = cfg.wallH, wallD = cfg.wallD;
  const frontZ = wallD / 2;
  const wallBottom = 0.14;
  const wallTop = wallBottom + wallH;

  /* --- 石基座：两级叠石（下级深色宽、上级浅色收分），墙体坐进上层 ----- */
  addBox(g, wallW + 0.3, 0.11, wallD + 0.2, stoneDarkM, 0, 0.055, 0);
  addBox(g, wallW + 0.18, 0.1, wallD + 0.12, stoneLightM, 0, 0.145, 0);
  // 基座前缘石块：扁球错位排布把基座下沿打碎成砌石感，避开门洞正前方不挡步
  for (let i = 0; i < 7; i++) {
    const bx = -wallW / 2 - 0.02 + i * ((wallW + 0.06) / 6);
    if (Math.abs(bx - cfg.doorX) < 0.34) continue;
    g.add(stone(0.1, 0.055, 0.045, i % 2 ? stoneLightM : stoneDarkM, bx, 0.07, frontZ + 0.1));
  }

  /* --- 木板墙：主墙体外贴一排竖向薄板，亮主色交替 + 高度方向上下沿压条结构化，
   * 板缝就是墙面的读法，深色角柱把四角收住避免纸糊感 ------------------- */
  addBox(g, wallW, wallH, wallD, mainM, 0, wallBottom + wallH / 2, 0);
  const plankCount = Math.max(5, Math.floor(wallW / 0.24));
  const plankW = wallW / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const px = -wallW / 2 + plankW * (i + 0.5);
    // z 微错位用正弦确定性扰动：相邻板不齐平，墙面才有手钉木板的呼吸感
    addBox(g, plankW - 0.018, wallH - 0.02, 0.045, i % 2 ? lightM : mainM, px, wallBottom + wallH / 2, frontZ + 0.006 + Math.sin(i * 2.7 + wallW) * 0.004);
  }
  for (const sx of [-1, 1]) {
    for (const pz of [-0.24, 0.02, 0.26]) {
      addBox(g, 0.04, wallH - 0.04, 0.2, pz === 0.02 ? darkM : mainM, sx * (wallW / 2 + 0.008), wallBottom + wallH / 2, pz);
    }
  }
  addBox(g, wallW + 0.04, 0.07, 0.06, trimM, 0, wallTop - 0.045, frontZ + 0.02); // 墙顶横梁
  addBox(g, wallW + 0.04, 0.06, 0.06, trimM, 0, wallBottom + 0.045, frontZ + 0.02); // 墙脚地梁
  for (const sx of [-1, 1]) {
    addBox(g, 0.09, wallH + 0.02, 0.07, trimM, sx * (wallW / 2 - 0.045), wallBottom + wallH / 2, frontZ + 0.02); // 角柱
  }

  /* --- 分层屋顶：3 级（村长宅/部分小屋 2 级）收窄叠层，层间压深色檐条，
   * 顶层压屋脊圆柱加瓦头端帽。层与层之间留 3cm 咬合，风大也不露缝 ---------- */
  const rows = cfg.tiers === 3
    ? [
        { wB: wallW + 0.42, dB: wallD + 0.22, wT: wallW - 0.08, h: 0.28 },
        { wB: wallW - 0.08, dB: wallD + 0.08, wT: wallW - 0.58, h: 0.26 },
        { wB: wallW - 0.58, dB: wallD - 0.08, wT: wallW - 0.98, h: 0.24 },
      ]
    : [
        { wB: wallW + 0.26, dB: wallD + 0.26, wT: wallW - 0.26, h: 0.33 },
        { wB: wallW - 0.26, dB: wallD + 0.1, wT: wallW - 0.76, h: 0.29 },
      ];
  let cursorY = wallTop - 0.05;
  let roofTopY = cursorY;
  rows.forEach((row, idx) => {
    const tierM = idx === rows.length - 1 ? roofLightM : idx % 2 ? roofLightM : roofMainM;
    addBox(g, row.wB + 0.07, 0.05, row.dB + 0.07, roofDarkM, 0, cursorY + 0.026, 0); // 层间檐条
    roofTier(g, row.wB, row.dB, row.wT, row.h, tierM, 0, cursorY + row.h / 2, 0);
    tiles(g,row.wB,row.wT,cursorY,row.h,row.dB/2,row.dB/2*row.wT/row.wB,tierM,2);
    roofTopY = cursorY + row.h;
    cursorY += row.h - 0.03;
  });
  const topRow = rows[rows.length - 1];
  const ridgeY = roofTopY + 0.03;
  const ridgeLen = topRow.wT + 0.34;
  const ridge = mesh(new THREE.CylinderGeometry(0.06, 0.06, ridgeLen, 12), roofDarkM, 0, ridgeY, 0);
  ridge.rotation.z = Math.PI / 2;
  g.add(ridge);
  for (const sx of [-1, 1]) {
    const cap = mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.055, 12), roofDarkM, sx * ridgeLen / 2, ridgeY, 0);
    cap.rotation.z = Math.PI / 2;
    g.add(cap);
  }

  /* --- 拱顶门：大一号深色框拱在后、门板拱在前，门楣横梁压住拱顶，门面竖槽与把手
   * 在同一层，门槛石板把门与石基接上 ------------------------------------- */
  const doorW = 0.52, doorH = variant === 'elder' ? 0.74 : 0.7;
  const doorFrame = archMesh(doorW + 0.15, doorH + 0.13, 0.045, trimM);
  doorFrame.position.set(cfg.doorX, wallBottom - 0.01, frontZ - 0.005);
  g.add(doorFrame);
  const door = archMesh(doorW, doorH, 0.055, mat(cfg.door, 0.7));
  door.position.set(cfg.doorX, wallBottom, frontZ + 0.025);
  g.add(door);
  const doorFrontZ=frontZ+.095;
  const brass=mat(0xf4be69,.42);
  const ringY=wallBottom+doorH*.717;
  g.add(mesh(new THREE.TorusGeometry(.085,.015,8,22),brass,cfg.doorX,ringY,doorFrontZ+.027));
  g.add(blob(.076,.076,.018,mat(0x82efe0,.29,{emissive:0x289995,emissiveIntensity:.3}),cfg.doorX,ringY,doorFrontZ+.021));
  for(const yy of [.27,.479]){
    g.add(craftBox(.16,.039,.026,brass,cfg.doorX-.184,yy,doorFrontZ+.023));
    g.add(blob(.014,.014,.011,trimM,cfg.doorX-.14,yy,doorFrontZ+.038));
  }
  for (const gx of [-doorW / 6, doorW / 6]) {
    addBox(g, 0.02, doorH * 0.72, 0.012, trimM, cfg.doorX + gx, wallBottom + doorH * 0.42, doorFrontZ);
  }
  addBox(g, doorW + 0.34, 0.09, 0.09, trimM, cfg.doorX, wallBottom + doorH + 0.1, frontZ + 0.05); // 门楣
  g.add(blob(0.028, 0.028, 0.028, mat(0x8a7a5a, 0.35), cfg.doorX + doorW / 2 - 0.09, wallBottom + doorH * 0.48, doorFrontZ + 0.015)); // 把手
  addBox(g, doorW + 0.26, 0.06, 0.26, stoneLightM, cfg.doorX, wallBottom + 0.03, frontZ + 0.14); // 门槛石

  /* --- 窗：变体另有大窗时跳过通用窗（铁匠炉火窗、村长双圆窗在分化段自建） --- */
  if (variant === 'elder') {
    roundWindow(g, -0.64, 1.02, frontZ + 0.05, 0.16, trimM);
    roundWindow(g, 0.64, 1.02, frontZ + 0.05, 0.16, trimM);
  } else if (!cfg.forgeWin) {
    if (cfg.winRound) {
      roundWindow(g, cfg.winX, 0.74, frontZ + 0.05, 0.19, trimM);
    } else {
      windowUnit(g,{x:cfg.winX,y:.718,z:frontZ+.058,w:.41,h:.34,frame:trimM,flower:true});
    }
  }

  /* --- 招牌 plank：中心固定高度 51%、宽占建筑宽 42%（拼合与叠字口径，不随变体漂移），
   * 两根短绳把 plank 吊在墙顶横梁下，绳脚钉点落在横梁高度 ------------------ */
  const signY = cfg.totalH * 0.51;
  const signW = cfg.totalW * 0.42;
  const sign=signBoard(signW,.22,mat(0xffce87),trimM,true,true);
  // plank 面比窗框与门楣前面再前突一截，背面不切进窗框顶角，吊挂读法才完整
  sign.position.set(0, signY, frontZ + 0.125);
  g.add(sign);
  for (const sx of [-1, 1]) {
    g.add(limbSegment([sx * signW * 0.42, signY + 0.11, frontZ + 0.1], [sx * signW * 0.3, signY + 0.2, frontZ + 0.015], 0.012, ropeM));
  }

  /* ==========================================================
   * 变体分化细节
   * ========================================================== */
  if (variant === 'kobura') {
    const metalM = mat(0x8a97a3, 0.35);
    const metalDarkM = mat(0x3a4a55, 0.45);

    // 侧墙圆形舷窗：朝 -X 的那面墙，圆环加六颗铆钉盘在发光盘外缘，是工坊的船舱味来源
    const port = roundWindow(g, -(wallW / 2 + 0.05), 0.82, 0.02, 0.19, metalDarkM, 0xffc978);
    port.rotation.y = -Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.26;
      port.add(blob(0.016, 0.016, 0.016, metalM, Math.cos(a) * 0.245, Math.sin(a) * 0.245, 0.02));
    }

    // 屋顶天线碟：立柱自顶层台面斜起，Lathe 浅碗碟面朝前上倾，馈源臂尖端小球包进
    // vGlow0 组（组原点在尖端球心），碟面双面材质避免仰视时背侧透空
    const dishBaseY = roofTopY - 0.04;
    g.add(limbSegment([0.32, dishBaseY, -0.08], [0.44, dishBaseY + 0.2, -0.05], 0.02, metalDarkM));
    g.add(limbSegment([0.2, dishBaseY + 0.01, -0.08], [0.42, dishBaseY + 0.14, -0.06], 0.011, metalDarkM));
    const dish = new THREE.Group();
    dish.position.set(0.46, dishBaseY + 0.24, -0.04);
    dish.rotation.x = 0.9;
    g.add(dish);
    const bowl = latheMesh(
      [[0.015, 0], [0.09, 0.012], [0.16, 0.035], [0.21, 0.07], [0.225, 0.095]],
      mat(0x7fc9c0, 0.35, { side: THREE.DoubleSide }), 28,
    );
    dish.add(bowl);
    const rim = mesh(new THREE.TorusGeometry(0.225, 0.012, 8, 32), metalM, 0, 0.095, 0);
    rim.rotation.x = Math.PI / 2;
    dish.add(rim);
    dish.add(limbSegment([0, 0.02, 0], [0, 0.16, 0], 0.01, metalDarkM));
    const tipGlow = new THREE.Group();
    tipGlow.name = 'vGlow0';
    tipGlow.position.set(0, 0.17, 0);
    dish.add(tipGlow);
    tipGlow.add(blob(0.027, 0.027, 0.027, mat(0xbffcff, 0.25, { emissive: 0x54e0e8, emissiveIntensity: 2.2 }), 0, 0, 0));
    tipGlow.add(blob(0.065, 0.065, 0.065, mat(0x9fe8f2, 1, { transparent: true, opacity: 0.2, depthWrite: false, emissive: 0x54e0e8, emissiveIntensity: 0.8 }), 0, 0, 0));

    // 墙边立管排烟：竖管贴右墙角上到檐下，中段两道抱箍、横撑钉回墙面，烟口在管顶
    const pipeX = wallW / 2 + 0.13, pipeZ = 0.16;
    addCyl(g, 0.055, 0.068, 1.14, metalDarkM, pipeX, 0.75, pipeZ, 14);
    addCyl(g, 0.095, 0.11, 0.07, metalM, pipeX, 0.2, pipeZ, 14);
    for (const hy of [0.5, 0.92]) {
      const band = mesh(new THREE.TorusGeometry(0.062, 0.012, 8, 20), metalM, pipeX, hy, pipeZ);
      band.rotation.x = Math.PI / 2;
      g.add(band);
    }
    const mouth = mesh(new THREE.TorusGeometry(0.055, 0.014, 8, 20), metalM, pipeX, 1.32, pipeZ);
    mouth.rotation.x = Math.PI / 2;
    g.add(mouth);
    g.add(limbSegment([pipeX, 1.05, pipeZ], [wallW / 2, 1.05, pipeZ], 0.014, metalDarkM));
    smoke(g, pipeX, 1.34, pipeZ, 0.07);

    // 墙边无人机零件箱：木箱上放方盒机体（十字旋翼臂加四片旋翼盘），与门内工坊呼应，
    // 摆在门左侧墙根、避开石基前缘的石块列
    const drone = new THREE.Group();
    drone.position.set(-0.8, 0, 0.6);
    drone.rotation.y = 0.4;
    g.add(drone);
    addBox(drone, 0.42, 0.18, 0.34, trimM, 0, 0.09, 0);
    addBox(drone, 0.27, 0.11, 0.21, lightM, 0, 0.24, 0);
    drone.add(blob(0.09, 0.05, 0.07, metalDarkM, 0, 0.32, 0));
    addBox(drone, 0.46, 0.03, 0.05, metalDarkM, 0, 0.305, 0);
    addBox(drone, 0.05, 0.03, 0.36, metalDarkM, 0, 0.305, 0);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCyl(drone, 0.055, 0.055, 0.014, mat(0x2c2f33, 0.5, { transparent: true, opacity: 0.85 }), sx * 0.2, 0.33, sz * 0.155, 16);
        drone.add(blob(0.016, 0.016, 0.016, metalM, sx * 0.2, 0.34, sz * 0.155));
      }
    }
    footDressing(g, 0.92, 0.55, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'smith') {
    const steelM = mat(0xa8b2ba, 0.3);
    const steelDarkM = mat(0x555f6a, 0.45);

    // 高石烟囱：四段错缝石块叠成直柱穿过屋顶，顶盖压沿、烟口居中，烟组在盖上出生
    const chimX = 0.68, chimZ = -0.2;
    let chimY = 0.78;
    for (let i = 0; i < 4; i++) {
      const cw = i % 2 ? 0.3 : 0.34;
      addBox(g, cw, 0.3, cw, i % 2 ? stoneLightM : stoneDarkM, chimX + (i % 2 ? 0.012 : -0.01), chimY + 0.15, chimZ);
      chimY += 0.3;
    }
    addBox(g, 0.42, 0.07, 0.42, stoneDarkM, chimX, chimY + 0.035, chimZ); // chimney cap
    addBox(g, 0.2, 0.05, 0.2, mat(0x1c1c1e, 0.9), chimX, chimY + 0.075, chimZ); // smoke mouth
    smoke(g, chimX, chimY + 0.1, chimZ, 0.1);

    // 炉火大窗 vForge：全屋最亮的一块，窗面压橙、两团火焰舌加底层火星，十字棂在组外
    // 静置，否则火焰脉动时会带着窗框一起缩放（主代理规则只认这块发光面的呼吸）
    const forgeX = 0.52, forgeY = 0.64;
    addBox(g, 0.76, 0.66, 0.08, trimM, forgeX, forgeY, frontZ + 0.03);
    const forge = new THREE.Group();
    forge.name = 'vForge';
    forge.position.set(forgeX, forgeY, frontZ + 0.075);
    g.add(forge);
    addBox(forge, 0.62, 0.52, 0.035, mat(0xff8a3c, 0.35, { emissive: 0xff7a26, emissiveIntensity: 2.1 }), 0, 0, 0);
    const flameM = mat(0xffd166, 0.3, { emissive: 0xffb02e, emissiveIntensity: 2.6 });
    forge.add(blob(0.09, 0.17, 0.03, flameM, -0.13, -0.04, 0.028));
    forge.add(blob(0.065, 0.13, 0.03, flameM, 0.11, -0.08, 0.028));
    forge.add(blob(0.05, 0.09, 0.03, mat(0xfff3b0, 0.3, { emissive: 0xffd166, emissiveIntensity: 3 }), 0.0, -0.12, 0.03));
    for (let i = 0; i < 4; i++) {
      forge.add(blob(0.016, 0.016, 0.016, flameM, -0.18 + i * 0.12, -0.2, 0.03));
    }
    addBox(g, 0.04, 0.52, 0.02, trimM, forgeX, forgeY, frontZ + 0.115);
    addBox(g, 0.62, 0.04, 0.02, trimM, forgeX, forgeY, frontZ + 0.115);
    addBox(g, 0.84, 0.06, 0.12, stoneDarkM, forgeX, forgeY - 0.39, frontZ + 0.05); // 窗台石

    // 门前砧台：木桩墩承钢砧，砧身方基、腰、顶板加侧伸尖角，角朝门洞方便锻打时顺手
    const anvil = new THREE.Group();
    anvil.position.set(0.6, 0, 0.68);
    anvil.rotation.y = -0.35;
    g.add(anvil);
    addCyl(anvil, 0.13, 0.15, 0.24, mat(0x6b4a2f, 0.8), 0, 0.12, 0, 14);
    const stumpRing = mesh(new THREE.TorusGeometry(0.132, 0.013, 8, 22), steelDarkM, 0, 0.2, 0);
    stumpRing.rotation.x = Math.PI / 2;
    anvil.add(stumpRing);
    addBox(anvil, 0.3, 0.07, 0.16, steelDarkM, 0, 0.275, 0);
    addBox(anvil, 0.16, 0.1, 0.12, steelDarkM, -0.02, 0.36, 0);
    addBox(anvil, 0.46, 0.09, 0.15, steelM, 0, 0.45, 0);
    const horn = mesh(new THREE.CylinderGeometry(0.004, 0.055, 0.24, 12), steelM, 0.33, 0.45, 0);
    horn.rotation.z = -Math.PI / 2; // 锥尖朝 +X（组转过后指向门前空地）
    anvil.add(horn);
    addBox(anvil, 0.1, 0.07, 0.14, steelM, -0.26, 0.445, 0); // 砧尾方墩

    // 门前左侧水桶：两道铁箍 + 桶口水面，水面比桶沿低一截才看得出装着水
    const bucket = new THREE.Group();
    bucket.position.set(-0.88, 0, 0.6);
    g.add(bucket);
    const bucketM = mat(0xb88452, 0.75, { side: THREE.DoubleSide });
    const bucketBody = mesh(new THREE.CylinderGeometry(0.105, 0.082, 0.2, 18, 1, true), bucketM, 0, 0.1, 0);
    bucket.add(bucketBody);
    addCyl(bucket, 0.09, 0.09, 0.015, mat(0x8a97a3, 0.4), 0, 0.012, 0, 18); // 桶底
    addCyl(bucket, 0.096, 0.096, 0.012, mat(0x7fb6c9, 0.2), 0, 0.175, 0, 18); // 水面
    for (const [hy, hr] of [[0.06, 0.089], [0.16, 0.101]] as const) {
      const hoop = mesh(new THREE.TorusGeometry(hr, 0.012, 8, 24), steelDarkM, 0, hy, 0);
      hoop.rotation.x = Math.PI / 2;
      bucket.add(hoop);
    }

    // 侧墙武器架（朝 -X 侧墙）：双立柱双横杆，三杆矛斜倚其上，中杆尖端分叉成叉形，
    // 沿墙面展开才读得出「架」，正立三杆只是摆拍
    const rackX = -(wallW / 2 + 0.15);
    for (const rz3 of [-0.3, 0.3]) {
      addBox(g, 0.06, 1.02, 0.07, trimM, rackX, 0.69, rz3);
    }
    for (const hy of [0.48, 1.06]) {
      const bar = mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.74, 10), trimM, rackX - 0.02, hy, 0);
      bar.rotation.x = Math.PI / 2;
      g.add(bar);
    }
    const spearTipM = steelM;
    [-0.19, 0, 0.19].forEach((sz, i) => {
      const topX = -(wallW / 2 + 0.06), topY = 1.2;
      g.add(limbSegment([rackX - 0.14, 0.14, sz], [topX, topY, sz + sz * 0.15], 0.016, mat(0x6b4a2f, 0.75)));
      if (i === 1) {
        // 叉尖：主尖下再分两股细杆向外叉开，锻造痕迹靠这把叉而不是第三杆矛
        for (const side of [-1, 1]) {
          g.add(limbSegment([topX, topY, sz], [topX - 0.02, topY + 0.14, sz + side * 0.055], 0.009, spearTipM));
        }
      } else {
        const tip = mesh(new THREE.CylinderGeometry(0.002, 0.028, 0.16, 10), spearTipM, topX - 0.008, topY + 0.07, sz + sz * 0.15);
        tip.rotation.z = 0.13;
        g.add(tip);
      }
    });
    footDressing(g, -0.85, 0.62, stoneLightM, mat(0xf2a65a, 0.55));
  }

  if (variant === 'elder') {
    const curtainLightM = mat(cfg.light, 0.9);
    const curtainDarkM = mat(cfg.dark, 0.9);

    // 屋脊珍珠：Lathe 珠身立在屋脊正中，下压深色珠座领，整组包 vGlow0 供呼吸pulse；
    // 珍珠只给村长宅，屋脊两端瓦头照常保留，珠子是身份不是装饰噪音
    const pearlBase = new THREE.Group();
    pearlBase.position.set(0, ridgeY + 0.1, 0);
    g.add(pearlBase);
    addCyl(pearlBase, 0.09, 0.11, 0.06, roofDarkM, 0, -0.09, 0, 16);
    const pearlGlow = new THREE.Group();
    pearlGlow.name = 'vGlow0';
    pearlBase.add(pearlGlow);
    const pearl = latheMesh(
      [[0.012, -0.1], [0.075, -0.07], [0.105, -0.01], [0.09, 0.05], [0.05, 0.09], [0.012, 0.11]],
      mat(0xf4e9ff, 0.25, { emissive: 0xb79aff, emissiveIntensity: 0.9 }), 28,
    );
    pearlGlow.add(pearl);
    pearlGlow.add(blob(0.18, 0.18, 0.18, mat(0xd9c2ff, 1, { transparent: true, opacity: 0.15, depthWrite: false, emissive: 0xb79aff, emissiveIntensity: 0.7 }), 0, 0, 0));

    // 门口双侧垂布帘：铜杆贯穿门洞上沿，两幅帘各三段窄盒叠垂、逐段错位半寸成波浪，
    // 亮暗紫交替使帘子在阴影里也分得出褶皱走向
    const rod = mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.04, 10), mat(0xa8845a, 0.4), 0, 1.0, frontZ + 0.16);
    rod.rotation.z = Math.PI / 2;
    g.add(rod);
    for (const sx of [-1, 1]) {
      g.add(blob(0.035, 0.035, 0.035, mat(0xa8845a, 0.4), sx * 0.53, 1.0, frontZ + 0.16));
      for (let i = 0; i < 3; i++) {
        const seg = addBox(
          g, 0.22, 0.25, 0.035, i % 2 ? curtainDarkM : curtainLightM,
          sx * 0.36 + (i % 2 ? sx * 0.012 : -sx * 0.01),
          0.86 - i * 0.23,
          frontZ + 0.15 + Math.sin(i * 1.4 + (sx > 0 ? 0.6 : 0)) * 0.022,
          (i % 2 ? -1 : 1) * sx * 0.035,
        );
        if (i === 2) {
          addBox(g, 0.22, 0.035, 0.04, mat(0xd9b98a, 0.6), seg.position.x, 0.365, seg.position.z);
        }
      }
    }

    // 门前石阶两级：下级宽而矮、上级窄而高贴石基，台阶面平整不放石块（放了像绊脚）
    addBox(g, 0.88, 0.09, 0.36, stoneLightM, cfg.doorX, 0.045, frontZ + 0.24);
    addBox(g, 0.7, 0.09, 0.27, stoneDarkM, cfg.doorX, 0.135, frontZ + 0.13);

    // 墙角珊瑚栏杆小段：右前角两株鹿角珊瑚式立柱加横杆收边，珊瑚色在紫墙面上跳出来，
    // 是村长宅的地界暗示而不是围墙的一部分
    const coralM = mat(0xe8836b, 0.65);
    const coralPost = (pz: number) => {
      g.add(taperedTube(
        [[wallW / 2 + 0.18, 0.02, pz], [wallW / 2 + 0.16, 0.2, pz + 0.02], [wallW / 2 + 0.19, 0.36, pz]],
        (t) => 0.04 - t * 0.018, coralM, 8, 8,
      ));
      g.add(taperedTube(
        [[wallW / 2 + 0.17, 0.24, pz], [wallW / 2 + 0.24, 0.33, pz + 0.05]],
        (t) => 0.022 - t * 0.01, coralM, 6, 6,
      ));
    };
    coralPost(0.42);
    coralPost(0.08);
    g.add(limbSegment([wallW / 2 + 0.19, 0.35, 0.42], [wallW / 2 + 0.19, 0.35, 0.08], 0.028, coralM));

    // 石阶旁珊瑚盆栽：陶盆加三片扇叶作静态陪衬（匿名不进动画名录）
    addCyl(g, 0.13, 0.09, 0.16, mat(0xb0653a, 0.8), -0.72, 0.08, 0.56, 14);
    for (let i = 0; i < 3; i++) {
      g.add(finFan(0.2, 0.09, 0.018, mat(0xd96a8a, 0.6), -0.76 + i * 0.045, 0.16, 0.56, Math.PI / 2 + (i - 1) * 0.35, 'round'));
    }
  }

  if (variant === 'house') {
    // 小烟囱按 seed 有无：石砌小柱只露出屋顶一截，烟组原点在盖顶，随建筑一起拼不另设挂点
    if (cfg.houseChimney) {
      const hx = 0.66, hz = -0.16;
      addBox(g, 0.24, 0.3, 0.24, stoneDarkM, hx, 1.58, hz);
      addBox(g, 0.28, 0.26, 0.28, stoneLightM, hx, 1.82, hz);
      addBox(g, 0.34, 0.06, 0.34, stoneDarkM, hx, 1.98, hz);
      smoke(g, hx, 2.02, hz, 0.06);
    }
    // 柴堆：圆木沿纵深躺放、端面朝镜头，端面浅色圆盘让柴堆读成「劈好的干柴」而非石头
    const logM = mat(0x7a5a3c, 0.85);
    const logEndM = mat(0xd9b98a, 0.8);
    const logRows: Array<[number, number, number]> = [[-0.8, 0.055, 0.5], [-0.7, 0.055, 0.5], [-0.9, 0.055, 0.5], [-0.75, 0.14, 0.5], [-0.85, 0.14, 0.5], [-0.8, 0.225, 0.5]];
    for (const [lx, ly, lz] of logRows) {
      const log = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.36, 12), logM, lx, ly, lz);
      log.rotation.x = Math.PI / 2;
      g.add(log);
      const end = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.014, 12), logEndM, lx, ly, lz + 0.185);
      end.rotation.x = Math.PI / 2;
      g.add(end);
    }
    // 水缸：Lathe 罐身立在窗下墙根，罐口一圈唇沿，陶土色与木墙拉开一档
    const jar = latheMesh(
      [[0.02, 0], [0.11, 0.02], [0.14, 0.12], [0.11, 0.24], [0.07, 0.3], [0.085, 0.34]],
      mat(0xb0653a, 0.8), 20,
    );
    jar.position.set(0.78, 0, 0.54);
    g.add(jar);
    const jarLip = mesh(new THREE.TorusGeometry(0.082, 0.013, 8, 20), mat(0x8a4f2c, 0.8), 0.78, 0.34, 0.54);
    jarLip.rotation.x = Math.PI / 2;
    g.add(jarLip);
    footDressing(g, -0.45, 0.62, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  return g;
}

/**
 * 鲛人村游戏厅建筑：深蓝墙体与石基之上，顶部前突一张粉色大招牌框（边框一圈小球灯加
 * 背板同包 vNeon 组供霓虹脉动），招牌下方留一条空白状态带供 Canvas 写字；檐下灯串、
 * 售票横窗加竖栏与台面、竖条门帘与门侧三角旗（flag 组）是这栋「营业中」建筑的全部
 * 身份符号，static 小球灯串不进动画（只有招牌组闪）。
 */
export function buildVillageArcade(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const lightM = mat(0x35508a, 0.8);
  const mainM = mat(0x24365e, 0.85);
  const darkM = mat(0x16233f, 0.9);
  const trimM = mat(0x101a30, 0.8);
  const stoneLightM = mat(0x9aa0a3, 0.95);
  const stoneDarkM = mat(0x6e7478, 0.95);
  const woodM = mat(0x8a5a3c, 0.75);

  const wallW = 2.2, wallD = 0.82, wallBottom = 0.14, wallH = 1.4;
  const wallTop = wallBottom + wallH;
  const frontZ = wallD / 2;

  /* --- 石基 + 深蓝墙体：基座两级收分同居民房口径，墙面竖向分色板条 ----- */
  addBox(g, wallW + 0.28, 0.11, wallD + 0.18, stoneDarkM, 0, 0.055, 0);
  addBox(g, wallW + 0.16, 0.1, wallD + 0.12, stoneLightM, 0, 0.145, 0);
  addBox(g, wallW, wallH, wallD, mainM, 0, wallBottom + wallH / 2, 0);
  const panelCount = 9;
  for (let i = 0; i < panelCount; i++) {
    const px = -wallW / 2 + (wallW / panelCount) * (i + 0.5);
    addBox(g, wallW / panelCount - 0.03, wallH - 0.06, 0.04, i % 2 ? lightM : mainM, px, wallBottom + wallH / 2, frontZ + 0.004);
  }
  addBox(g, wallW + 0.04, 0.07, 0.06, trimM, 0, wallTop - 0.04, frontZ + 0.02);
  // 门前石台：横贯门面的宽石板，售票窗台面与门帘都落在这块台面上
  addBox(g, 2.2, 0.08, 0.42, stoneLightM, 0, 0.04, frontZ + 0.21);

  /* --- 屋顶收分：檐板、前方上层块与顶板三步收窄，招牌框托在这组台阶上前突 ----- */
  addBox(g, wallW + 0.22, 0.12, wallD + 0.16, darkM, 0, wallTop + 0.06, 0); // 檐板
  addBox(g, 1.95, 0.34, 0.74, mainM, 0, wallTop + 0.29, -0.04); // 上层墙块
  addBox(g, 1.6, 0.1, 0.62, lightM, 0, wallTop + 0.51, -0.06); // 顶板
  roofTier(g, 1.78, 0.7, 1.3, 0.12, darkM, 0, wallTop + 0.6, -0.08); // 顶脊小收分

  /* --- 大招牌框 vNeon：粉色背板居组心，外圈小球灯交替粉/金沿框边排布，
   * 再压一圈霓虹细条成内框；背板随组呼吸、球灯与条同组同闪，不再另设闪烁子组 --- */
  const signC = { x: 0, y: 1.84, z: frontZ + 0.11 };
  const neon = new THREE.Group();
  neon.name = 'vNeon';
  neon.position.set(signC.x, signC.y, signC.z);
  g.add(neon);
  addBox(neon, 2.7, 0.62, 0.1, mat(0xd94f86, 0.55), 0, 0, 0);
  addBox(neon, 2.5, 0.44, 0.04, mat(0xe87aa6, 0.5), 0, 0, 0.045);
  const neonTubeM = mat(0xff7ab8, 0.3, { emissive: 0xff4f9e, emissiveIntensity: 2.4 });
  addBox(neon, 2.34, 0.035, 0.02, neonTubeM, 0, 0.2, 0.07);
  addBox(neon, 2.34, 0.035, 0.02, neonTubeM, 0, -0.2, 0.07);
  addBox(neon, 0.035, 0.44, 0.02, neonTubeM, -1.17, 0, 0.07);
  addBox(neon, 0.035, 0.44, 0.02, neonTubeM, 1.17, 0, 0.07);
  const bulbPinkM = mat(0xffd1e6, 0.3, { emissive: 0xff5da2, emissiveIntensity: 2.2 });
  const bulbGoldM = mat(0xffe6b0, 0.3, { emissive: 0xffc94f, emissiveIntensity: 2.2 });
  const bulbAt = (bx: number, by: number, i: number) => {
    neon.add(blob(0.034, 0.034, 0.034, i % 2 ? bulbPinkM : bulbGoldM, bx, by, 0.075));
  };
  let bi = 0;
  for (let bx = -1.26; bx <= 1.261; bx += 0.21) {
    bulbAt(bx, 0.27, bi++);
    bulbAt(bx, -0.27, bi++);
  }
  for (const by of [-0.135, 0.135]) {
    bulbAt(-1.26, by, bi++);
    bulbAt(1.26, by, bi++);
  }
  // 招牌托架：两根横臂伸出墙面承住招牌框底，再加斜撑回墙根，框子才不像贴上去的
  for (const sx of [-1, 1]) {
    addBox(g, 0.12, 0.08, 0.34, trimM, sx * 0.92, 1.58, frontZ + 0.02);
    g.add(limbSegment([sx * 0.92, 1.4, frontZ + 0.12], [sx * 0.92, 1.6, frontZ - 0.12], 0.02, trimM));
  }

  /* --- 空白状态带：招牌下方横条，中心高度 62%、宽占 60%，只留空板供 Canvas 写字，
   * 与招牌框之间空一线墙面，两块板在构图上分得清 --------------------------- */
  const band = namePlank(1.62, 0.18, mat(0xf2e3c6, 0.6), trimM);
  band.position.set(0, 1.36, frontZ + 0.045);
  g.add(band);

  /* --- 檐下灯串（静态）：细管沿弧线垂在檐板下沿，小球灯每隔一节点垂一颗，
   * 这串只发光不闪烁，闪烁的名额归招牌组 ----------------------------------- */
  const wirePts: number[][] = [];
  for (let i = 0; i <= 8; i++) {
    const wx = -1.05 + i * (2.1 / 8);
    wirePts.push([wx, 1.5 + Math.pow(Math.abs(wx) / 1.05, 2) * 0.04, frontZ + 0.1]);
  }
  g.add(taperedTube(wirePts, () => 0.008, trimM, 32, 6));
  wirePts.forEach((pt, i) => {
    if (i % 2 === 1) return;
    addCyl(g, 0.006, 0.006, 0.045, trimM, pt[0], pt[1] - 0.025, pt[2], 6);
    g.add(blob(0.027, 0.032, 0.027, i % 4 === 0 ? bulbGoldM : bulbPinkM, pt[0], pt[1] - 0.07, pt[2]));
  });

  /* --- 售票窗：横窗竖栏 + 外突台面 + 条纹小檐，营业窗口读法全在这三件上 --- */
  const ticketX = -0.55, ticketY = 1.0;
  rectWindow(g, ticketX, ticketY, frontZ + 0.04, 0.82, 0.32, trimM, 0x9fe8f2, 1.1, 'vbars');
  addBox(g, 0.98, 0.05, 0.2, woodM, ticketX, ticketY - 0.26, frontZ + 0.1); // 售票台面
  const awning = new THREE.Group();
  awning.position.set(ticketX, ticketY + 0.27, frontZ + 0.1);
  awning.rotation.x = 0.38; // 前沿下沉成排水坡度，条纹只在檐面读
  g.add(awning);
  for (let i = 0; i < 5; i++) {
    addBox(awning, 0.19, 0.03, 0.3, i % 2 ? mat(0xf2e3c6, 0.7) : mat(0xd94f86, 0.7), -0.38 + i * 0.19, 0, 0.05);
  }

  /* --- 正门竖条帘：深色门洞后衬，五条帘布各三段错层，粉青交替在夜间灯光下仍分得出条纹 --- */
  const doorX = 0.58;
  addBox(g, 0.82, 1.14, 0.06, mat(0x10131c, 0.9), doorX, 0.72, frontZ + 0.015);
  addBox(g, 0.07, 1.2, 0.08, trimM, doorX - 0.44, 0.72, frontZ + 0.04);
  addBox(g, 0.07, 1.2, 0.08, trimM, doorX + 0.44, 0.72, frontZ + 0.04);
  addBox(g, 0.95, 0.08, 0.08, trimM, doorX, 1.3, frontZ + 0.04);
  const curtainRod = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.86, 10), woodM, doorX, 1.24, frontZ + 0.09);
  curtainRod.rotation.z = Math.PI / 2;
  g.add(curtainRod);
  const curtainCols = [0xb23a6b, 0x2fa8a0, 0xd95f8a, 0x2fa8a0, 0xb23a6b];
  for (let i = 0; i < 5; i++) {
    const stripM = mat(curtainCols[i], 0.85);
    for (let s2 = 0; s2 < 3; s2++) {
      addBox(g, 0.13, 0.36, 0.03, stripM, doorX - 0.28 + i * 0.14, 1.03 - s2 * 0.35, frontZ + 0.07 + (s2 % 2) * 0.018, (i % 2 ? 0.02 : -0.015));
    }
  }

  /* --- 门侧旗杆 + 三角旗 flag：杆立在门右侧石台上，旗面朝门内飘（避免旗尖戳出招牌外沿
   * 把包围盒拉长），组原点在旗角挂点供 poseAnim 绕杆摆旗 --------------------- */
  const poleX = 1.2, poleZ = frontZ + 0.12;
  addBox(g, 0.24, 0.12, 0.24, stoneDarkM, poleX, 0.06, poleZ);
  addCyl(g, 0.022, 0.03, 1.42, woodM, poleX, 0.83, poleZ, 10);
  g.add(blob(0.045, 0.045, 0.045, mat(0xd94f86, 0.4, { emissive: 0xff5da2, emissiveIntensity: 0.9 }), poleX, 1.58, poleZ));
  const flagG = new THREE.Group();
  flagG.name = 'flag';
  flagG.position.set(poleX, 1.42, poleZ);
  g.add(flagG);
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0.11);
  flagShape.lineTo(-0.38, 0.01);
  flagShape.lineTo(0, -0.11);
  flagShape.closePath();
  flagG.add(mesh(
    new THREE.ExtrudeGeometry(flagShape, { depth: 0.025, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 }),
    mat(0xd94f86, 0.6), 0, 0, -0.012,
  ));
  const flagStripe = addBox(flagG, 0.15, 0.03, 0.014, mat(0x2fa8a0, 0.6), -0.12, 0.02, 0.028);
  flagStripe.rotation.z = 0.16;

  /* --- 墙脚海草两簇 kelp0/kelp1：贴墙根角落的点缀量级，衬托营业建筑的海底地基 --- */
  kelpTuft(g, 'kelp0', -(wallW / 2 + 0.1), 0.02, frontZ - 0.05, mat(0x3e9a6a, 0.7), 0.9);
  kelpTuft(g, 'kelp1', wallW / 2 + 0.1, 0.02, frontZ - 0.02, mat(0x2a7a5c, 0.7), 0.8);
  footDressing(g, -0.95, frontZ + 0.3, stoneDarkM, mat(0xf2e3c6, 0.5));

  return g;
}

/**
 * 鲛人村村口门：双石柱夹着双层门梁围合门洞——下梁直、上梁沿弧线分段微弯，梁顶一排
 * 小瓦脊；梁端各垂一盏小灯笼（lantern0/lantern1，晕 vGlow0/vGlow1），正中悬挂牌组
 * vSign（双绳 + 空白竖牌，牌心约高度 68%）供主代理在牌上叠村名；柱身两道珊瑚箍环与
 * 柱脚礁石贝壳是这座海底门独有的质地，不学陆地牌坊的方柱直梁。
 */
export function buildVillageGate(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const stoneLightM = mat(0xa8adb0, 0.95);
  const stoneDarkM = mat(0x767c80, 0.95);
  const pillarM = mat(0x8b9296, 0.9);
  const woodLightM = mat(0xa8764a, 0.75);
  const woodDarkM = mat(0x6e4a2c, 0.8);
  const coralM = mat(0xe8836b, 0.6);
  const coralPinkM = mat(0xf2a0a8, 0.6);
  const roofDarkM = mat(0x372a5c, 0.85);

  const pillarXs = [-0.85, 0.85];
  const pillarTilt = 0.035;
  pillarXs.forEach((px, pi) => {
    const side = px < 0 ? -1 : 1;
    const rz = side * pillarTilt; // 两柱顶端微微向门洞内倾，门洞上口比下口窄一分
    // 柱础：宽石板加矮柱墩，墩面比柱身粗一圈，接地不悬空
    addBox(g, 0.56, 0.12, 0.56, stoneDarkM, px, 0.06, 0);
    addBox(g, 0.46, 0.12, 0.46, stoneLightM, px, 0.18, 0);
    const pillar = mesh(new THREE.CylinderGeometry(0.155, 0.215, 1.95, 18), pillarM, px, 1.2, 0);
    pillar.rotation.z = rz;
    g.add(pillar);
    // 珊瑚箍环两道：环位随倾斜偏移（顶向内漂的量 = sin(倾角)×到心高度），环面跟柱身同倾近似
    for (const [hy, hr, hm] of [[0.72, 0.2, coralM], [1.5, 0.172, coralPinkM]] as const) {
      const hoop = mesh(new THREE.TorusGeometry(hr, 0.028, 10, 26), hm, px - Math.sin(rz) * (hy - 1.2), hy, 0);
      hoop.rotation.x = Math.PI / 2;
      hoop.rotation.y = rz;
      g.add(hoop);
    }
    // 柱顶小盖：石板帽压住柱口，帽面随柱倾同角
    const capM = addBox(g, 0.34, 0.08, 0.34, stoneLightM, px - Math.sin(rz) * 0.98, 2.2, 0, rz);
    capM.scale.set(1, 1, 1);
    // 柱脚礁石与贝壳：三块扁石错落加一片扇贝，礁石色比柱身深一档
    g.add(stone(0.16, 0.09, 0.12, stoneDarkM, px + side * 0.3, 0.05, 0.22));
    g.add(stone(0.11, 0.07, 0.09, stoneLightM, px - side * 0.26, 0.04, 0.28));
    const shell = blob(0.055, 0.045, 0.022, mat(0xf2e3c6, 0.5), px + side * 0.14, 0.06, 0.34);
    shell.rotation.z = side * 0.5;
    g.add(shell);
    void pi;
  });
  // 一株小珊瑚自右柱脚探出：变径管三段带弯，梢端发散，礁石区里的活体点缀
  g.add(taperedTube(
    [[1.12, 0.03, 0.3], [1.18, 0.18, 0.34], [1.1, 0.32, 0.38]],
    (t) => 0.035 - t * 0.02, coralM, 10, 8,
  ));
  g.add(taperedTube(
    [[1.15, 0.2, 0.35], [1.24, 0.3, 0.4]],
    (t) => 0.02 - t * 0.01, coralPinkM, 6, 6,
  ));
  for (let i = 0; i < 3; i++) {
    g.add(fin(0.07, 0.16, 0.025, coralPinkM, -1.14 + i * 0.07, 0.09, 0.3, 1.25 + (i - 1) * 0.3));
  }

  /* --- 双层门梁：下梁直木贯穿两柱（梁底 y≈1.85），上梁分 7 段盒沿抛物线
   * 排列成弧（梁心最高约 2.16），每段按该点切线斜率旋转，弧才连得上不露齿 --- */
  addBox(g, 2.3, 0.15, 0.24, woodDarkM, 0, 1.92, 0);
  for (const sx of [-1, 1]) {
    addBox(g, 0.1, 0.21, 0.3, woodLightM, sx * 1.12, 1.92, 0); // 梁端封头
  }
  const arcY = (x: number) => 2.16 - 0.14 * Math.pow(x / 1.1, 2);
  const arcAngle = (x: number) => Math.atan(-0.28 * x / 1.21);
  for (let i = 0; i < 7; i++) {
    const cx = -0.96 + i * 0.32;
    addBox(g, 0.34, 0.13, 0.24, i % 2 ? woodDarkM : woodLightM, cx, arcY(cx), 0, arcAngle(cx));
  }
  // 梁上小瓦脊：五片小盖瓦沿弧线顶面排开，瓦片随弧倾，端头两片压住石柱帽
  for (const tx of [-0.82, -0.41, 0, 0.41, 0.82]) {
    addBox(g, 0.24, 0.07, 0.32, roofDarkM, tx, arcY(tx) + 0.1, 0, arcAngle(tx));
    const tileRoll = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.26, 10), roofDarkM, tx, arcY(tx) + 0.145, 0);
    tileRoll.rotation.x = Math.PI / 2;
    tileRoll.rotation.y = -arcAngle(tx);
    g.add(tileRoll);
  }

  /* --- 梁端灯笼 lantern0/lantern1：托臂自下梁前伸出，灯笼组原点在臂端挂点，
   * 灯体垂到门洞上沿两侧，正好落在进村视线的前景边缘 ------------------------- */
  for (const sx of [-1, 1]) {
    addBox(g, 0.05, 0.05, 0.24, woodDarkM, sx * 0.98, 1.88, 0.16);
    lantern(
      g,
      sx < 0 ? 'lantern0' : 'lantern1',
      sx < 0 ? 'vGlow0' : 'vGlow1',
      sx * 0.98, 1.86, 0.28,
      sx < 0 ? 0xffc06a : 0xffb257, 1,
    );
  }

  /* --- 中央悬挂牌 vSign：组原点在下梁底中点，牌心落在高度 68%（≈1.56），
   * 两绳自梁底斜吊牌顶两角，绳在组内、摆动时牌与绳同摆不脱位 ----------------- */
  const vSign = new THREE.Group();
  vSign.name = 'vSign';
  vSign.position.set(0, 1.845, 0.16);
  g.add(vSign);
  const ropeM = mat(0xa8845c, 0.85);
  for (const sx of [-1, 1]) {
    vSign.add(limbSegment([sx * 0.17, 0, 0], [sx * 0.21, -0.1, 0.02], 0.013, ropeM));
  }
  const gatePlank = namePlank(0.58, 0.37, mat(0xe8d3a8, 0.65), woodDarkM, true);
  gatePlank.position.set(0, -0.285, 0.02);
  vSign.add(gatePlank);
  vSign.add(blob(0.025, 0.025, 0.025, mat(0xd94f86, 0.5, { emissive: 0xff5da2, emissiveIntensity: 0.8 }), 0, -0.5, 0.03)); // 牌下垂珠

  // 门内侧地面水纹石板路一截：两块扁石板从门洞往里引，不做整条路（路由主代理铺）
  addBox(g, 0.7, 0.05, 0.5, stoneLightM, -0.15, 0.025, -0.45);
  addBox(g, 0.6, 0.05, 0.44, stoneDarkM, 0.22, 0.025, -0.88);

  return g;
}

/**
 * 鲛人村村牌：两根斜切顶木桩夹一张大横牌（中心约高度 70%、宽占全宽 78%，四角钉点），
 * 桩顶横梁分段微弯承住牌身，牌两端各垂一串贝壳饰、梁端各挂一盏小灯笼
 * （lantern0/lantern1），桩脚压石固定——「鲛人村」三字由主代理按牌心位置叠字，
 * 几何侧只保证牌面平整、边框不抢字沿。
 */
export function buildVillageSign(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const postLightM = mat(0xa8764a, 0.8);
  const postDarkM = mat(0x6e4a2c, 0.85);
  const plankFaceM = mat(0xe8d3a8, 0.65);
  const stoneDarkM = mat(0x767c80, 0.95);
  const stoneLightM = mat(0xa8adb0, 0.95);

  const postXs = [-0.68, 0.68];
  postXs.forEach((px) => {
    const side = px < 0 ? -1 : 1;
    const rz = side * 0.04; // 双桩顶端内倾，与牌框的横向张力构成一个收口的门脸
    // 桩脚石：方石墩加两块压石，墩面比桩身粗，木桩插进石里不露悬空根
    addBox(g, 0.34, 0.16, 0.34, stoneDarkM, px, 0.08, 0);
    addBox(g, 0.26, 0.1, 0.26, stoneLightM, px - Math.sin(rz) * 0.1, 0.2, 0);
    const post = mesh(new THREE.CylinderGeometry(0.055, 0.088, 1.3, 14), side < 0 ? postLightM : postDarkM, px, 0.87, 0);
    post.rotation.z = rz;
    g.add(post);
    // 桩顶斜切面：浅色切面圆盘斜压在顶端，切面与圆柱顶口错开半角，读作斧子削过的口
    const dirX = -Math.sin(rz), dirY = Math.cos(rz);
    const cut = mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.028, 14), plankFaceM, px + dirX * 0.66, 0.87 + dirY * 0.66, 0);
    cut.rotation.z = rz + 0.42;
    g.add(cut);
    // 桩脚礁石加一枚贝
    g.add(stone(0.12, 0.07, 0.09, stoneDarkM, px + side * 0.22, 0.05, 0.18));
    const shell = blob(0.045, 0.038, 0.02, mat(0xf2e3c6, 0.5), px - side * 0.18, 0.05, 0.24);
    shell.rotation.z = side * 0.4;
    g.add(shell);
  });

  /* --- 顶梁微弯：5 段盒沿浅弧排列（中高两端低），段角按切线斜率，梁端各探出桩外一截 --- */
  const beamArcY = (x: number) => 1.44 - 0.12 * Math.pow(x / 0.95, 2);
  for (let i = 0; i < 5; i++) {
    const cx = -0.76 + i * 0.38;
    const ang = Math.atan(-0.24 * cx / 0.9025);
    addBox(g, 0.4, 0.1, 0.14, i % 2 ? postDarkM : postLightM, cx, beamArcY(cx), 0, ang);
  }
  for (const sx of [-1, 1]) {
    g.add(blob(0.05, 0.05, 0.05, postDarkM, sx * 0.97, beamArcY(sx * 0.95) + 0.02, 0));
  }

  /* --- 大横牌：牌心高度 70%（≈1.05）、宽占全宽 78%（≈1.48），钉在两桩正面，
   * 木板横拼缝在牌面上下三分处（seams），边框与四角钉点都是给叠字留的框 ---------- */
  const bigPlank = namePlank(1.48, 0.34, plankFaceM, postDarkM, true, true);
  bigPlank.position.set(0, 1.05, 0.1);
  g.add(bigPlank);
  for (const sx of [-1, 1]) {
    // 牌面背后的两根横枋把牌绑在桩上，正面看不到、侧面看得到，双面视角都不露馅
    addBox(g, 0.07, 0.26, 0.05, postDarkM, sx * 0.68, 1.05, 0.045);
  }

  /* --- 梁端贝壳串：牌两端各垂一串，小扁球贝壳由大到小列成链，起点在横牌上角外侧 --- */
  const shellCols = [0xf2e3c6, 0xf2a0a8, 0xf7d98a];
  for (const sx of [-1, 1]) {
    const stringTopY = 1.3;
    addCyl(g, 0.007, 0.007, 0.34, mat(0xa8845c, 0.85), sx * 0.82, stringTopY - 0.17, 0.12, 6);
    for (let i = 0; i < 4; i++) {
      const s = 0.042 - i * 0.006;
      const bs = blob(s, s * 0.85, 0.02, mat(shellCols[i % 3], 0.5), sx * 0.82 + Math.sin(i * 1.8 + sx) * 0.012, stringTopY - 0.07 - i * 0.085, 0.12);
      bs.rotation.z = sx * (0.3 + i * 0.12);
      g.add(bs);
    }
  }

  /* --- 梁端小灯笼 lantern0/lantern1：自梁端前伸的短托钩挂下（同村口门口径），
   * 灯体落在横牌两端外侧，不遮牌面中央的叠字区 -------------------------------- */
  for (const sx of [-1, 1]) {
    addBox(g, 0.05, 0.05, 0.2, postDarkM, sx * 0.88, beamArcY(sx * 0.88), 0.1);
    lantern(
      g,
      sx < 0 ? 'lantern0' : 'lantern1',
      sx < 0 ? 'vGlow0' : 'vGlow1',
      sx * 0.88, beamArcY(sx * 0.88) - 0.02, 0.2,
      0xffc06a, 0.85,
    );
  }

  // 牌前地面一圈小石：半环扁石把村牌的「门脸」地面圈出来，引导视线在牌下聚拢
  for (let i = 0; i < 5; i++) {
    const sx2 = -0.5 + i * 0.25;
    g.add(stone(0.08, 0.04, 0.06, i % 2 ? stoneLightM : stoneDarkM, sx2, 0.03, 0.42 + Math.abs(i - 2) * -0.03));
  }

  return g;
}
