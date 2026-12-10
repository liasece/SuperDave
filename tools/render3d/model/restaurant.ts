/**
 * restaurant.ts — 餐厅场景独立组件（每件家具与墙面/外景单独建模）＋ 日夜全景组装。
 *
 * 拆分动机：旧实现把窗、海面、墙、吧台、凳、灯笼全写在 scene.ts 的一个
 * restaurant 分支里，窗外还压着一整面海色块、墙体用单块大盒、吧台与玩法层的
 * 画布吧台（restaurant.ts 的 drawCounter，y=468..560）双层重影，根源是全景的
 * 每个部件没有独立身份、无法单独在预览页旋转检视与替换。本文件把每个部件
 * 拆成一个 `buildRestXxx(p, opts)` 导出函数，统一登记进 render.ts 清单、各导出
 * 一份独立 .glb 到 models/scene/（键 `scene:rest_*`），全景
 * `buildRestaurant(mode, p, opts)` 只是把这些组件按固定坐标组装起来——组件在
 * 全景里的位置与单独检视时的原点必须一致，否则组装出来的画面会对错位。
 *
 * 坐标口径（与固定相机同一套）：全景画布 9.6×5.4 单位（x∈[-4.8,4.8]，
 * y∈[-2.7,2.7]），1280×720 像素一一对应（x 像素 = (x+4.8)/9.6×1280，
 * y 像素 = (2.7-y)/5.4×720）。玩法层落点切入本坐标系就是：吧台面 y=468px →
 * 世界 y=-0.195，吧台底 y=560px → 世界 y=-1.425；五个座位 x=240/420/600/780/960px
 * → 世界 x=-3.0/-1.65/-0.3/1.05/2.4（间距 1.35）；厨师脚底在吧台面之后（其下半身
 * 被画布吧台遮住，组件只需要在场）；顾客入座脚底 y=661px → 世界 y=-2.26，
 * 顾客图片高 156px，所以臀部约在世界 y=-1.5 一带——吧凳座面顶必须落在
 * y≈-1.62 并位于吧台前面（z 大于吧台前缘），否则凳面会压住顾客腿或悬空。
 * 纵深排布（z）：天空 -3.45 → 星 -3.38 → 云 -3.3 → 墙面 -3.1 → 海面 -2.8
 * （只到地平线以下）→ 窗 -2.65（玻璃面由天空/海面在框后承接）→ 菜单板/挂画/搁架
 * -2.4 → 水缸 -1.5 → 灯笼 -1.6 → 后厨料理台 -1.2 → 吧台（面 -0.7、体前缘约 -0.35）
 * → 吧凳 +0.55 → 地面前景带只到顶沿 -2.2 以下。
 * 日夜共用同一形制只换配色：`opts.mode='restaurant_night'` 时灯笼点亮、窗外
 * 出月与星、墙面压暗；组件 opts 同样认 `mode`，单独检视时切到夜模式看同一形制。
 *
 * 可动部件（poseAnim 只认命名节点，规则在 scene.ts 的 partDelta）：外景组
 * `seaGlint` 平移示意波光、`restClouds` 单向漂移满 tile 宽轮播、灯笼 `lanternN`
 * 绕挂点轻晃、水缸鱼 `tankFishN`
 * 摆尾巡游、吊扇叶组 `fanBlade` 旋转、盆栽叶 `restLeafN` 轻摇、茶壶蒸汽
 * `steam` 上下浮动。静态家具与墙面（吧台/吧凳/墙面/地板/横梁等）本身没有
 * 可动子组，根组只给身份名并恒静止；单独成模时没有轨道就是合法静态模型
 * （GLB 无片段、预览无动作条），loop_check 对这类固有静止件只验首尾一致，
 * 不再要求它们必须有可动节点——整件家具跟着原点缓晃是这里要删掉的假动画。
 *
 * 2026-12-11 全面审计整改（scene 部分）：审计点名最单薄的 rest_skirting 与 rest_sea
 * 只加细节件——踢脚线补顶部压边与三分格收口柱、海面带补静态波光薄片与浪花点；
 * 两件的组件原点、全景拼装坐标与既有节点的尺寸/颜色口径全部不动，新增件不进
 * seaGlint 等动画组、不新增动画节点，单独检视与全景组装仍一一对应。
 */
import * as THREE from 'three';
import { mat, mesh, blob, fin, finFan, taperedTube, latheMesh, REST_CLOUD_TILE_W } from './base.ts';

/* ---------- 本地小工具（只在本文件内用） ---------- */

type Mat = THREE.Material;

function bx(w: number, h: number, d: number, material: Mat, x = 0, y = 0, z = 0, rz = 0): THREE.Mesh {
  const m = mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  m.rotation.z = rz;
  return m;
}
function cyl(rt: number, rb: number, h: number, material: Mat, x = 0, y = 0, z = 0, seg = 18): THREE.Mesh {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material, x, y, z);
}
function roundedBox(w: number, h: number, d: number, material: Mat, x = 0, y = 0, z = 0): THREE.Mesh {
  // 圆角箱：Extrude 圆角矩形轮廓挤出，正面轮廓先圆角再给边角留倒角，替代生硬的直角盒
  const r = Math.min(0.06, Math.min(w, h) * 0.18);
  const s = new THREE.Shape();
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2;
  s.moveTo(x0 + r, y0);
  s.lineTo(x1 - r, y0); s.quadraticCurveTo(x1, y0, x1, y0 + r);
  s.lineTo(x1, y1 - r); s.quadraticCurveTo(x1, y1, x1 - r, y1);
  s.lineTo(x0 + r, y1); s.quadraticCurveTo(x0, y1, x0, y1 - r);
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0);
  const geo = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.015, bevelSegments: 1, curveSegments: 8 });
  geo.translate(0, 0, -d / 2);
  return mesh(geo, material, x, y, z);
}
function seeded(seed: number) {
  let st = (Math.max(1, Math.floor(seed || 7)) >>> 0) || 7;
  return () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
}
function isNight(opts: any): boolean {
  return String(opts?.mode || '') === 'restaurant_night';
}
/** 组件根组：只给身份名，不再兼任“凑轨道”的摆动组。静态件以根组恒静止
 * 成模，真动效全在命名子组（灯笼/吊扇叶/缸鱼/盆栽叶/蒸汽/波光/云）里。
 * 旧实现里这个组还挂着 0.004rad 整件微摆，墙面与家具会跟着晃，
 * 现在组名只作 GLB 节点身份，partDelta 不再给它增量。 */
function swayGroup(name = 'restSway'): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  return g;
}

/* ---------- 外景：窗外海面 / 日月 / 星空（全部拆开） ---------- */

/** 窗外远海天际：地平线以下的海色底带 + 一道地平线亮带（波光另有 seaGlint 组）。
 * 海面只到 y=1.32 地平线为止，上方是独立的天空层（buildRestSky）与云层
 * （buildRestClouds），各层在全景里按纵深拼合、靠墙体窗洞互相遮挡成透视。
 * 海面带再加一排静态波光薄片与地平线下缘一排浪花点，给窗外景纹理；
 * 细节全走 seeded(opts.seed||71) 确定性排布，只挂 restSea 组名下、不新增动画节点
 * （动态波光仍由独立组件 seaGlint 承担，两件在全景里前后错层不重影）。
 * 本件是固有静止件：底带与亮带本身不动，单独成模没有轨道。 */
export function buildRestSea(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restSea');
  const seaM = mat(p.sea ?? (night ? 0x0d2a44 : 0x5db8d9), 0.6);
  const horM = mat(p.horizon ?? (night ? 0x2a5a7a : 0xbfeef7), 0.45);
  g.add(bx(7.6, 0.3, 0.1, seaM, 0, 1.17, 0)); // 海面带 y 1.02..1.32（下沿被窗底横梁遮住）
  g.add(bx(7.6, 0.07, 0.06, horM, 0, 1.32, 0.06)); // 地平线亮带压在海面上沿与天交界处
  // 静态波光：14 枚扁平亮色薄盒沿海面带横向错落排布，姿态微斜只读出碎光感、不当动态波光
  const rnd = seeded(opts.seed || 71);
  const sparkM = mat(p.seaSpark ?? (night ? 0x4a7a9e : 0xeaf7ff), 0.35);
  const foamM = mat(p.seaFoam ?? (night ? 0x2a5a7a : 0xdff4fb), 0.5);
  for (let i = 0; i < 14; i++) {
    const x = -3.55 + i * 0.545 + (rnd() - 0.5) * 0.18;
    const piece = bx(0.2 + rnd() * 0.14, 0.018, 0.025, sparkM, x, 1.075 + rnd() * 0.17, 0.062, (rnd() - 0.5) * 0.22);
    g.add(piece);
  }
  // 地平线亮带下缘的浪花点：小扁球串紧贴亮带下沿起伏，读出贴地平线的碎白浪
  for (let i = 0; i < 16; i++) {
    const x = -3.6 + i * 0.48 + (rnd() - 0.5) * 0.12;
    const r = 0.028 + rnd() * 0.016;
    g.add(blob(r, r * 0.55, 0.02, foamM, x, 1.258 + rnd() * 0.026, 0.095));
  }
  return g;
}

/** 海面波光：12 枚扁亮片包进 seaGlint 组，poseAnim 整组平移示意波光流动（组装进全景与单独成模共用同一规则）。 */
export function buildRestSeaGlint(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const rnd = seeded(opts.seed || 71);
  const g = new THREE.Group();
  g.name = 'seaGlint';
  const glintM = mat(p.glint ?? (night ? 0x3a6a8a : 0xbfeef7), 0.4);
  for (let i = 0; i < 12; i++) {
    const x = -3.5 + i * 0.62 + (rnd() - 0.5) * 0.2;
    g.add(blob(0.2, 0.03, 0.04, glintM, x, 1.21 + rnd() * 0.09, 0)); // 只落在地平线下海面带内（y 1.21..1.30）
  }
  return g;
}

/** 日月：太阳光晕团 / 月亮＋月晕，位置随昼夜左右黄道对调（白天在左、夜里在右，与旧全景同口径）。 */
export function buildRestSunMoon(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup(night ? 'restMoon' : 'restSun');
  if (night) {
    const moonM = mat(p.moon ?? 0xf2ecd8, 0.3);
    // 月晕先铺一层半透明大扁球，再压月盘本体，晕在盘后约 0.04 就够读出光晕又不糊掉窗框
    const halo = blob(0.46, 0.46, 0.04, mat(0xf2ecd8, 0.15), 0, 0, -0.06);
    (halo.material as THREE.MeshStandardMaterial).transparent = true;
    (halo.material as THREE.MeshStandardMaterial).opacity = 0.26;
    g.add(halo);
    g.add(blob(0.28, 0.28, 0.1, moonM, 0, 0, 0));
    // 月面环形山：三枚浅灰小扁点错落贴在盘面，只在月盘上做凹凸暗示
    const craterM = mat(0xd8d0b8, 0.6);
    g.add(blob(0.07, 0.06, 0.03, craterM, -0.08, 0.07, 0.09));
    g.add(blob(0.05, 0.045, 0.03, craterM, 0.09, -0.05, 0.09));
    g.add(blob(0.04, 0.035, 0.03, craterM, 0.02, -0.12, 0.09));
  } else {
    // 太阳双层：外晕大扁球＋内芯亮盘，晕透 0.35 只读出热气感、不盖住海面
    const halo = blob(0.5, 0.5, 0.05, mat(0xffe9a8, 0.25), 0, 0, -0.05);
    (halo.material as THREE.MeshStandardMaterial).transparent = true;
    (halo.material as THREE.MeshStandardMaterial).opacity = 0.32;
    g.add(halo);
    g.add(blob(0.3, 0.3, 0.1, mat(p.sun ?? 0xffdf8a, 0.25), 0, 0, 0));
  }
  return g;
}

/** 夜空星点：26 枚小亮点只在夜模式出现（白天组件本身为空组——清单里只登记夜版，全景白天不挂星）。 */
export function buildRestStars(p: any = {}, opts: any = {}) {
  const rnd = seeded(opts.seed || 97);
  const g = swayGroup('restStars');
  const starM = mat(p.star ?? 0xeaf4ff, 0.2);
  for (let i = 0; i < 26; i++) {
    const s = 0.016 + rnd() * 0.014;
    g.add(blob(s, s, 0.01, starM, -3.6 + rnd() * 7.2, 1.5 + rnd() * 0.75, 0));
  }
  return g;
}

/** 窗外天空底板：上下两带色面铺满整幅（全景里放在墙后最远层 z=-3.45，窗洞外
 * 被墙体遮挡，只透过窗洞可见）。与海面在地平线 y=1.32 处相接。 */
export function buildRestSky(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restSky');
  const upperM = mat(p.skyTop ?? (night ? 0x12233e : 0x6fb3dd), 0.85);
  const lowerM = mat(p.skyLow ?? (night ? 0x16284a : 0x9fd4e8), 0.85);
  g.add(bx(9.6, 0.85, 0.08, upperM, 0, 2.32, 0)); // 上带 y 1.90..2.75
  g.add(bx(9.6, 0.9, 0.08, lowerM, 0, 1.5, 0.01)); // 下带 y 1.05..1.95（与海面在地平线相接）
  return g;
}

/** 窗外白云：独立云层模型（全景里在墙后 z=-3.3、星层之前、窗框之后成透视层）。
 * 一份 tile 图样（REST_CLOUD_TILE_W 宽，含大云一团＋小云一团、每团三排叠球）
 * 按 tile 宽盖七份横铺整幅，poseAnim 的 restClouds 按云自身速度（绝对时间）
 * 向左单向漂移并模 tile 宽轮播（与养鱼场背景云同一口径，不回摆、与餐厅循环
 * 相位无关）；图样盖出窗洞外的
 * 部分在墙后被墙体遮挡，所以平铺范围可以放宽到全幅而不漏到墙面。夜里整团压暗。 */
export function buildRestClouds(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const rnd = seeded(opts.seed || 99);
  const g = swayGroup('restClouds');
  const topM = mat(p.cloudTop ?? (night ? 0x33455e : 0xffffff), 0.95);
  const shadeM = mat(p.cloudShade ?? (night ? 0x22344c : 0xd7e5ef), 0.95);
  // 单团球位（相对团心，单位=团体量）：[dx, dy, rx, ry, dz, 层]，层 0=底排阴影面
  const ROWS: Array<[number, number, number, number, number, number]> = [
    [-0.36, 0, 0.22, 0.12, -0.03, 0],
    [-0.12, 0.04, 0.27, 0.15, -0.01, 0],
    [0.15, 0.03, 0.25, 0.14, -0.02, 0],
    [0.38, 0, 0.2, 0.11, -0.04, 0],
    [-0.22, 0.13, 0.21, 0.13, 0.01, 1],
    [0.02, 0.17, 0.25, 0.16, 0.02, 1],
    [0.26, 0.11, 0.19, 0.12, 0, 1],
    [0.06, 0.28, 0.18, 0.13, 0.03, 1],
  ];
  const defs = [
    { x: -0.55, y: 2.0, s: 1.0 }, // 大云：宽约 1.15、高约 0.5（顶在窗顶横梁后沿）
    { x: 0.6, y: 2.16, s: 0.55 }, // 小云：更高更小，错开大云的节奏
  ];
  const tilePuffs: Array<{ x: number; y: number; z: number; rx: number; ry: number; layer: number }> = [];
  for (const def of defs) {
    const cx = def.x + (rnd() - 0.5) * 0.12;
    const cy = def.y + (rnd() - 0.5) * 0.05;
    const s = def.s * (0.92 + rnd() * 0.16);
    for (const [dx, dy, rx, ry, dz, layer] of ROWS) {
      tilePuffs.push({
        x: cx + (dx + (rnd() - 0.5) * 0.04) * s,
        y: cy + (dy + (rnd() - 0.5) * 0.03) * s,
        z: dz * s,
        rx: rx * s * (0.9 + rnd() * 0.2),
        ry: ry * s * (0.9 + rnd() * 0.2),
        layer,
      });
    }
  }
  for (const k of [-3, -2, -1, 0, 1, 2, 3]) {
    const off = k * REST_CLOUD_TILE_W;
    for (const puff of tilePuffs) {
      g.add(blob(puff.rx, puff.ry, 0.06, puff.layer === 0 ? shadeM : topM, puff.x + off, puff.y, puff.z));
    }
  }
  return g;
}

/* ---------- 墙面：窗框、墙体、横梁、地板、踢脚（全部拆开） ---------- */

/** 窗框：四立柱＋上下横梁＋中梃＋窗台板，框料带压边收口；玻璃面单独由 restSea 在框后承接。 */
export function buildRestWindowFrame(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restWindowFrame');
  const frameM = mat(p.frame ?? (night ? 0x3a2c1e : 0x6b4a2f), 0.7);
  const darkM = mat(p.frameDark ?? (night ? 0x241a10 : 0x4a3220), 0.75);
  // 外框四边：立柱与横梁同宽 0.18、深 0.16，框内净空约 7.24×1.0 供海面透出
  for (const x of [-3.49, -1.15, 1.15, 3.49]) g.add(bx(0.18, 1.42, 0.16, frameM, x, 0, 0));
  g.add(bx(7.6, 0.18, 0.16, frameM, 0, 0.66, 0));
  g.add(bx(7.6, 0.18, 0.16, frameM, 0, -0.66, 0));
  // 压边：内侧一道细深条沿框内缘收口，框料与玻璃的分界靠这条深线读出来
  g.add(bx(7.28, 0.06, 0.05, darkM, 0, 0.545, 0.05));
  g.add(bx(7.28, 0.06, 0.05, darkM, 0, -0.545, 0.05));
  for (const x of [-3.49, -1.15, 1.15, 3.49]) g.add(bx(0.06, 1.06, 0.05, darkM, x, 0, 0.05));
  // 窗台板：底框下探出一块浅色木台面，盆栽就站在台面上（原点在窗中心，台顶 y=-0.7 附近）
  g.add(bx(7.8, 0.09, 0.34, mat(p.sill ?? 0x8a623c, 0.65), 0, -0.72, 0.1));
  return g;
}

/** 墙体：上墙带（窗上沿到顶）＋下墙带（窗台下沿到地面）＋两侧墙垛，四块错缝拼成整墙，
 * 砖缝用细深条分段（不做纹理贴图，靠几何缝读出砌块尺度）；窗洞由窗框组占据、墙体不封窗。 */
export function buildRestWall(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restWall');
  const wallM = mat(p.wall ?? (night ? 0x2e2418 : 0xd9b98a), 0.9);
  const seamM = mat(p.seam ?? (night ? 0x1e160d : 0xb8935e), 0.9);
  // 上墙带：y 2.38..2.7 全宽一条（窗顶横梁之上到画面顶沿）
  g.add(bx(9.6, 0.34, 0.12, wallM, 0, 2.54, 0));
  // 下墙带：y -2.7..1.05（窗台下沿到地面线）整幅，先铺面再切竖缝
  g.add(bx(9.6, 3.75, 0.12, wallM, 0, -0.82, 0));
  // 两侧墙垛：窗框之外的左右墙面补齐（与上下带在 y 向搭接，避免窗洞转角漏缝）
  g.add(bx(1.05, 1.3, 0.12, wallM, -4.32, 1.75, 0));
  g.add(bx(1.05, 1.3, 0.12, wallM, 4.32, 1.75, 0));
  // 砖缝：横缝加密成木板行（行高 0.42）＋缝下高光条，缝条探出表面 0.02；
  // 下墙带横贯整幅，靠这组几何缝读出板条尺度，不再是一整块平板
  const hiM = mat(p.wallHi ?? (night ? 0x4a3826 : 0xe8cda0), 0.9);
  for (let i = 0; i < 9; i++) {
    const y = 0.95 - i * 0.42;
    g.add(bx(9.6, 0.035, 0.04, seamM, 0, y, 0.07));
    g.add(bx(9.6, 0.028, 0.035, hiM, 0, y - 0.045, 0.068)); // 缝下高光：上下板面交界处的一线亮边
  }
  // 竖缝错排：每行在缝间错开一道短竖缝（行高 0.42），只落在行中，不贯穿整墙
  for (let r = 0; r < 9; r++) {
    const yMid = 0.95 - r * 0.42 - 0.21;
    for (let i = 0; i < 6; i++) {
      const x = -4.0 + i * 1.6 + (r % 2) * 0.8;
      g.add(bx(0.03, 0.36, 0.035, seamM, x, yMid, 0.07));
    }
  }
  // 下墙带腰线：窗台下沿一道深色压边，把上墙与下墙在视觉上分层（与窗台板同高）
  g.add(bx(9.6, 0.07, 0.04, seamM, 0, 1.02, 0.07));
  return g;
}

/** 天花横梁与吊灯挂杆基座：三根横梁贯穿画面上部，灯笼吊绳就挂在梁底（梁底 y≈2.18）。 */
export function buildRestBeam(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restBeam');
  const beamM = mat(p.beam ?? (night ? 0x241a10 : 0x5d3f28), 0.8);
  const capM = mat(p.beamCap ?? (night ? 0x171008 : 0x3f2a18), 0.85);
  for (const y of [2.28, 2.5]) {
    g.add(bx(9.6, 0.2, 0.3, beamM, 0, y, 0));
    g.add(bx(9.6, 0.05, 0.34, capM, 0, y - 0.12, 0)); // 梁底压边：与墙面交界的深线，也是挂灯杆的落点带
  }
  // 梁端入墙收口：两侧各一枚方榫头，示意横梁插进两侧墙体
  for (const sx of [-1, 1]) {
    g.add(bx(0.3, 0.26, 0.36, capM, sx * 4.72, 2.39, 0));
  }
  return g;
}

/** 地板：木地板带（板缝几何条）＋前景压边，顶沿压住吧凳脚与顾客脚底线（顶沿 y=-2.2）。 */
export function buildRestFloor(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restFloor');
  const floorM = mat(p.floor ?? (night ? 0x3a2a1a : 0x8a6a42), 0.85);
  const seamM = mat(p.floorSeam ?? (night ? 0x241a0e : 0x6b4e2c), 0.9);
  g.add(bx(9.6, 0.52, 0.5, floorM, 0, -2.44, 0));
  // 地板板缝：沿 X 每 0.8 一道竖缝，地板带被切成板条尺度
  for (let i = 0; i < 12; i++) g.add(bx(0.04, 0.52, 0.03, seamM, -4.4 + i * 0.8, -2.44, 0.26));
  // 前景压边：地板上沿一道深色收边，正好接住吧凳脚横档与顾客鞋底的落线
  g.add(bx(9.6, 0.07, 0.06, seamM, 0, -2.2, 0.26));
  return g;
}

/** 踢脚线：贴墙根的一道横条，墙面与地板的交界收口（y≈-2.14，薄条不抢戏）。
 * 审计整改：原两条横盒再加顶部压边细条与两端＋中点三根竖向收口柱，把踢脚读成分格
 * 而非两条裸盒；既有两盒的高度/落点与高光线不动，压边落在其上沿（y≈-2.045），
 * 收口柱从地板顶沿到压边、全深略探出踢脚前面形成分格节。 */
export function buildRestSkirting(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restSkirting');
  const kickM = mat(p.kick ?? (night ? 0x1e160d : 0x6b4a2f), 0.8);
  g.add(bx(9.6, 0.14, 0.08, kickM, 0, -2.13, 0));
  g.add(bx(9.6, 0.035, 0.03, mat(p.kickHi ?? 0xa9743f, 0.7), 0, -2.07, 0.045)); // 上沿高光线
  // 顶部压边：截面比踢脚小一档的长盒压在上沿，颜色比墙裙深一档（沿用本文件深框料色派生）
  const capM = mat(p.kickCap ?? (night ? 0x171008 : 0x4a3220), 0.8);
  g.add(bx(9.6, 0.05, 0.06, capM, 0, -2.04, 0.01));
  // 竖向收口柱：两端与中点各一根小方柱，从地板顶（y=-2.20）顶到压边下（y≈-2.065），分格收口
  for (const px of [-4.68, 0, 4.68]) g.add(bx(0.09, 0.18, 0.1, capM, px, -2.11, 0.01));
  return g;
}

/* ---------- 家具：吧台系统 ---------- */

/**
 * 吧台（主台）：台面（厚板＋前缘圆角压边）＋台身分段（竖板缝）＋脚踏横档＋底座踢脚。
 * 台面顶 y=0 为组件原点基准，组装时原点放到世界 y=-0.195（画布 y=468px），
 * 台面前缘（朝顾客，+Z）与台面后缘（朝厨师）同深 1.1，台身前脸在 z=+0.2 一带。
 */
export function buildRestCounter(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restCounter');
  const topM = mat(p.counterTop ?? 0xa9743f, 0.45);
  const bodyM = mat(p.counterBody ?? (night ? 0x6e4525 : 0x8a5a33), 0.7);
  const darkM = mat(p.counterDark ?? 0x5d3f28, 0.8);
  const hiM = mat(p.counterHi ?? 0xc98d54, 0.5);
  // 台面厚板：顶面即基准面（原点 y=0），厚 0.16 向下伸，前缘（+Z）比台身多探 0.22 形成悬挑沿
  g.add(bx(8.8, 0.16, 1.15, topM, 0, -0.08, 0));
  g.add(bx(8.8, 0.05, 0.06, hiM, 0, -0.03, 0.575)); // 台面前缘高光线，灯下读出边沿
  // 台身：前脸平面 z=+0.28，后缘 z=-0.55 与台面后缘差一阶（厨师站位区让深）
  g.add(bx(8.6, 1.05, 0.83, bodyM, 0, -0.685, -0.135));
  // 台身分段竖缝：每 1.35 一道（与座位间距对齐），台身被切成五段对应五个餐位
  for (let i = 0; i < 6; i++) g.add(bx(0.05, 1.05, 0.03, darkM, -3.375 + i * 1.35, -0.685, 0.285));
  // 脚踏横档：台身下部一根圆杆，供顾客搁脚（圆杆沿 X，靠近平地面处 y=-1.05）
  const bar = cyl(0.04, 0.04, 8.4, darkM, 0, -1.08, 0.38, 10);
  bar.rotation.z = Math.PI / 2; // 长轴转到 X：横贯全台
  g.add(bar);
  for (const fx of [-4.0, -1.35, 1.35, 4.0]) {
    const foot = cyl(0.03, 0.03, 0.2, darkM, fx, -1.08, 0.3, 8);
    foot.rotation.x = Math.PI / 2; // 支杆沿 Z 把脚踏杆顶回台身
    g.add(foot);
  }
  // 底座踢脚：台身最底一圈深色收边，落地感靠这条
  g.add(bx(8.6, 0.12, 0.06, mat(0x3f2a18, 0.85), 0, -1.18, 0.29));
  return g;
}

/**
 * 吧凳（单张）：圆凳面＋座垫＋四腿＋踏圈＋中央立柱，组件原点在凳面顶中心，
 * 组装时放到座位世界坐标 (SEAT_X → -3.0/-1.65/-0.3/1.05/2.4, y=-1.50, z=0.55)，
 * 凳面向下总高约 0.72：凳面顶压在顾客臀下沿、踏圈约在小腿中段、凳脚落在
 * 地板顶沿（y=-2.34）附近，与地板组件上沿咬合，不悬空也不陷地。
 */
/**
 * 吧凳（单张）：方木座面＋暖红座垫＋四腿外张＋双侧踏横档，组件原点在座面顶中心，
 * 组装时放到座位世界坐标 (SEAT_X → -3.0/-1.65/-0.3/1.05/2.4, y=-1.50, z=0.55)，
 * 凳面向下总高约 0.72：座垫顶压在顾客臀下沿、踏档约在小腿中段、凳脚落在
 * 地板顶沿（y=-2.34）附近，与地板组件上沿咬合，不悬空也不陷地。
 * 旧版圆凳面在正交侧视下只剩一条薄边、读不出「凳」形，故改方座面正面成形。
 */
export function buildRestStool(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restStool');
  const woodM = mat(p.stoolWood ?? 0x7a4b28, 0.65);
  const darkM = mat(p.stoolDark ?? 0x4a2e16, 0.8);
  const padM = mat(p.stoolPad ?? 0xb55a3a, 0.7);
  // 座面：方木板（宽 0.62、深 0.5）＋座垫压顶；组件原点即垫顶，木板在垫下 0.07..0.13
  g.add(bx(0.62, 0.06, 0.5, woodM, 0, -0.1, 0));
  g.add(roundedBox(0.56, 0.07, 0.44, padM, 0, -0.035, 0));
  // 四腿：方柱腿从座面向下外张接地（上端收进座面、下端落在 y≈-0.72）
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = bx(0.07, 0.6, 0.07, woodM, sx * 0.24, -0.43, sz * 0.17);
      leg.rotation.z = sx * 0.1;
      leg.rotation.x = -sz * 0.08;
      g.add(leg);
    }
  }
  // 踏横档：左右两侧各一根横档（沿 Z），小腿搁放处在凳面下 0.42
  for (const sx of [-1, 1]) {
    const bar = cyl(0.026, 0.026, 0.42, darkM, sx * 0.27, -0.55, 0, 8);
    bar.rotation.x = Math.PI / 2;
    g.add(bar);
  }
  // 前横档：朝相机面一根沿 X 的踏杆，与侧档围成踏圈正面读法
  const frontBar = cyl(0.026, 0.026, 0.56, darkM, 0, -0.55, 0.21, 8);
  frontBar.rotation.z = Math.PI / 2;
  g.add(frontBar);
  // 凳脚横档底连：左右腿下端各一小横撑，落地感靠这条
  for (const sx of [-1, 1]) g.add(bx(0.1, 0.05, 0.4, darkM, sx * 0.27, -0.7, 0));
  return g;
}

/** 吧台备餐件：餐盘×5 对位座位（空盘＋叠盘）、筷架、调料碟、茶杯托，给桌面加生活密度。
 * 组件原点在台面顶，组装时放到吧台面顶 y=-0.195、z=-0.45 一带：盘心对准
 * 五个座位世界 x，盘子落在台面前部（顾客面前），不压到厨师侧的砧板区。 */
export function buildRestTableware(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restTableware');
  const plateM = mat(p.plate ?? 0xf2ead8, 0.4);
  const plateEdgeM = mat(p.plateEdge ?? 0xb9c4c9, 0.45);
  const darkM = mat(p.tablewareDark ?? 0x4a3a2a, 0.7);
  const seatX = [-3.0, -1.65, -0.3, 1.05, 2.4];
  for (const x of seatX) {
    // 餐盘：盘底圆片＋盘沿环（torus 平躺）＋中央凹碟，叠出盘口深度
    g.add(cyl(0.3, 0.24, 0.045, plateM, x, 0.022, 0, 24));
    const rim = mesh(new THREE.TorusGeometry(0.285, 0.022, 8, 32), plateEdgeM, x, 0.045, 0);
    rim.rotation.x = Math.PI / 2;
    g.add(rim);
    g.add(cyl(0.19, 0.16, 0.03, mat(0xe6dcc4, 0.45), x, 0.045, 0, 24));
    // 筷架＋一双筷子：台面前沿小横架，筷子斜搁盘右
    g.add(bx(0.3, 0.035, 0.06, darkM, x + 0.42, 0.03, 0.18));
    for (const dz of [-0.03, 0.03]) {
      const stick = cyl(0.011, 0.014, 0.34, mat(0x8a5a33, 0.6), x + 0.42, 0.075, 0.18 + dz, 8);
      stick.rotation.z = Math.PI / 2 - 0.18; stick.rotation.y = dz * 2;
      g.add(stick);
    }
  }
  // 调料碟三枚：芥末绿、姜粉白、酱油褐，排在第二、三座位之间作共享件
  const dishCols = [0x63c76a, 0xf2d8d8, 0x5c3a21];
  for (let i = 0; i < 3; i++) {
    const dx = -0.975 + i * 0.34;
    g.add(cyl(0.11, 0.08, 0.04, plateM, dx, 0.02, 0.3, 18));
    g.add(cyl(0.085, 0.07, 0.025, mat(dishCols[i], 0.5), dx, 0.045, 0.3, 18));
  }
  // 叠盘组：靠厨师侧台面后排两叠备用空盘，错一格叠高示意「刚洗好」
  for (const [sx, n] of [[-3.6, 3], [3.1, 2]] as Array<[number, number]>) {
    for (let i = 0; i < n; i++) g.add(cyl(0.26, 0.2, 0.04, plateM, sx + (i % 2 ? 0.03 : -0.02), 0.02 + i * 0.045, -0.32, 22));
  }
  return g;
}

/* ---------- 家具：后厨区 ---------- */

/**
 * 后厨料理台：砧板＋菜刀＋鱼身（切菜区）、磨刀石、寿司帘、备料碗，
 * 组件原点在台面顶，组装时放到厨师身前（世界 x≈0.55、y=-0.55、z=-1.2），
 * 厨师精灵下沿被吧台遮住，料理台在吧台后方露出台面与刀具，读出「师傅在做菜」。
 */
export function buildRestPrepStation(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restPrepStation');
  const benchM = mat(p.prepBench ?? 0x6e4525, 0.7);
  const boardM = mat(p.board ?? 0xd9b98a, 0.6);
  const steelM = mat(p.steel ?? 0xc9d4dc, 0.3);
  const darkM = mat(p.prepDark ?? 0x3f2a18, 0.8);
  // 台体：厚台面板＋柜肚（柜门缝＋把手），原点在台面顶、台面向下 0.16、柜肚向下 0.85
  g.add(bx(1.9, 0.16, 0.7, benchM, 0, -0.08, 0));
  g.add(bx(1.78, 0.72, 0.58, mat(0x5c3a1e, 0.8), 0, -0.52, -0.03));
  g.add(bx(0.04, 0.6, 0.03, darkM, 0, -0.52, 0.27)); // 柜门中缝
  for (const gx of [-0.45, 0.45]) {
    g.add(bx(0.7, 0.5, 0.025, mat(0x6e4525, 0.75), gx, -0.52, 0.27)); // 柜门面
    const knob = cyl(0.03, 0.03, 0.08, steelM, gx * 0.35, -0.52, 0.32, 10);
    knob.rotation.x = Math.PI / 2;
    g.add(knob);
  }
  // 砧板：浅木圆角板平放台面左段，板面鱼身斜搁（鱼腹朝上、尾朝右）
  const board = roundedBox(0.95, 0.05, 0.6, boardM, -0.35, 0.025, 0.02);
  g.add(board);
  const fishBody = blob(0.3, 0.11, 0.11, mat(p.prepFish ?? 0xf2824a, 0.45), -0.42, 0.13, 0.0);
  fishBody.rotation.z = 0.16;
  g.add(fishBody);
  g.add(finFan(0.2, 0.18, 0.04, mat(0xf2824a, 0.5), -0.13, 0.16, 0, 0.5, 'round')); // 鱼尾薄片
  g.add(blob(0.045, 0.04, 0.04, mat(0x22303f, 0.4), -0.66, 0.16, 0.09)); // 鱼眼点
  // 菜刀：刀身扁片＋刀柄，斜压在鱼背上（刀刃朝左下）
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.07); bladeShape.lineTo(0.34, -0.07); bladeShape.lineTo(0.4, 0.02);
  bladeShape.lineTo(0.34, 0.09); bladeShape.lineTo(0, 0.09); bladeShape.closePath();
  const blade = mesh(new THREE.ExtrudeGeometry(bladeShape, { depth: 0.02, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 1 }), steelM, -0.28, 0.2, 0.06);
  blade.rotation.z = -0.5;
  g.add(blade);
  const handle = bx(0.2, 0.045, 0.045, mat(0x4a2e16, 0.7), -0.05, 0.3, 0.06, -0.5);
  g.add(handle);
  // 磨刀石：台面右段一块灰石＋一摊水亮面，刀光提示区与厨师「磨刀」动作对应
  g.add(roundedBox(0.42, 0.09, 0.24, mat(p.whetstone ?? 0x8a8f96, 0.8), 0.62, 0.045, 0.08));
  g.add(cyl(0.13, 0.15, 0.015, mat(0xbfeef7, 0.2), 0.62, 0.095, 0.08, 18));
  // 寿司帘：卷起的竹帘斜搁台面后沿（圆杆＋横纹），与砧板区相隔一档
  const matRoll = cyl(0.07, 0.07, 0.8, mat(0xd9b98a, 0.7), 0.15, 0.07, -0.24, 14);
  matRoll.rotation.z = Math.PI / 2;
  g.add(matRoll);
  for (let i = 0; i < 5; i++) g.add(bx(0.03, 0.145, 0.145, mat(0xb8935e, 0.75), -0.15 + i * 0.16, 0.07, -0.24));
  // 备料碗组：三只小碗排在台面后排（绿芥末、白萝卜丝、红鱼籽）
  const bowlCols = [0x63c76a, 0xf7f3e8, 0xe05a4a];
  for (let i = 0; i < 3; i++) {
    const bx0 = -0.72 + i * 0.42;
    g.add(cyl(0.13, 0.09, 0.09, mat(0xf2ead8, 0.45), bx0, 0.045, -0.2, 18));
    g.add(cyl(0.1, 0.07, 0.03, mat(bowlCols[i], 0.5), bx0, 0.095, -0.2, 18));
  }
  return g;
}

/** 后厨搁架：双层搁板＋酱料瓶×4＋酒瓶×2＋小罐，挂在厨师身后墙面（组装进全景 y≈0.55、z=-2.35）。 */
export function buildRestShelf(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restShelf');
  const shelfM = mat(p.shelf ?? 0x5d3f28, 0.75);
  const darkM = mat(p.shelfDark ?? 0x3f2a18, 0.85);
  // 双层板：两块横板＋左右托臂＋墙靠边，层板原点在下层板顶
  for (const ly of [0, 0.52]) {
    g.add(bx(1.9, 0.06, 0.34, shelfM, 0, ly - 0.03, 0));
    for (const sx of [-0.78, 0.78]) g.add(bx(0.07, 0.2, 0.3, darkM, sx, ly - 0.16, -0.02)); // 托臂三角示意
  }
  // 下层：酱料瓶四只（细颈＋盖）＋一只大罐
  const bottleCols = [0x8a4a2a, 0x2a6ea8, 0x63c76a, 0xb5493a];
  for (let i = 0; i < 4; i++) {
    const bx0 = -0.68 + i * 0.34;
    g.add(latheMesh([[0.001, 0], [0.085, 0.01], [0.09, 0.16], [0.045, 0.24], [0.045, 0.3], [0.055, 0.33]], mat(bottleCols[i], 0.35), 18));
    const bottle = g.children[g.children.length - 1] as THREE.Mesh;
    bottle.position.set(bx0, 0, 0);
    g.add(cyl(0.05, 0.055, 0.05, darkM, bx0, 0.355, 0, 12)); // 瓶盖
  }
  g.add(cyl(0.14, 0.15, 0.3, mat(0xd9c9a8, 0.55), 0.72, 0.15, 0, 16)); // 大罐（米/盐）
  g.add(bx(0.3, 0.04, 0.3, darkM, 0.72, 0.32, 0));
  // 上层：酒瓶两只高细颈＋叠碗
  for (let i = 0; i < 2; i++) {
    const bx0 = -0.55 + i * 0.5;
    g.add(latheMesh([[0.001, 0], [0.1, 0.01], [0.1, 0.26], [0.04, 0.38], [0.04, 0.46], [0.05, 0.48]], mat(i ? 0x2a5a3a : 0x6b4a2f, 0.3), 18));
    const bottle = g.children[g.children.length - 1] as THREE.Mesh;
    bottle.position.set(bx0, 0.52, 0);
  }
  for (let i = 0; i < 3; i++) g.add(cyl(0.16, 0.11, 0.07, mat(0xf2ead8, 0.45), 0.55, 0.555 + i * 0.065, 0, 18));
  return g;
}

/* ---------- 家具：墙面陈设 ---------- */

/**
 * 吊灯笼（单盏）：挂绳＋灯笼纸面（Lathe 南瓜棱）＋上下盖＋流苏，原点在挂点、
 * 向下垂约 0.75，组装进全景挂点在横梁底 y=2.18、z=-1.6，灯底约落到 y=1.43
 * （窗下沿之上、不遮海面过多）。夜模式点亮暖橙、白天素白；命名 `lantern0`
 * —— 单盏成模时 poseAnim 以 lanternN 规则绕挂点轻晃（N 取盏序号，单独检视
 * 用 0 号）；全景里五盏依次 lantern0..4 错相位晃，仍是同一规则。
 */
export function buildRestLantern(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const idx = Math.max(0, Math.floor(opts.index ?? 0));
  const g = new THREE.Group();
  g.name = 'lantern' + idx;
  const ropeM = mat(p.lanternRope ?? 0x3a2a1a, 0.8);
  const capM = mat(p.lanternCap ?? 0x8a3b2a, 0.6);
  const paperM = mat(p.lanternPaper ?? (night ? 0xffb257 : 0xf7d98a), night ? 0.25 : 0.55);
  const ribM = mat(p.lanternRib ?? (night ? 0xb55a2a : 0xc0392b), 0.6);
  // 挂绳：从挂点向下 0.42 到灯顶盖
  g.add(cyl(0.018, 0.018, 0.42, ropeM, 0, -0.21, 0, 8));
  // 灯盖：上下两片扁圆盘夹住纸面，盖沿压边
  g.add(cyl(0.11, 0.13, 0.05, capM, 0, -0.445, 0, 18));
  g.add(cyl(0.13, 0.11, 0.05, capM, 0, -0.705, 0, 18));
  // 纸面：Lathe 南瓜棱轮廓（中段饱满、上下收进盖口），竖棱用细圈环示意
  const paper = latheMesh(
    [[0.02, -0.13], [0.1, -0.12], [0.145, -0.06], [0.155, 0], [0.145, 0.06], [0.1, 0.12], [0.02, 0.13]],
    paperM, 28,
  );
  paper.position.set(0, -0.575, 0);
  g.add(paper);
  for (const ry of [-0.64, -0.575, -0.51]) {
    const hoop = mesh(new THREE.TorusGeometry(ry === -0.575 ? 0.157 : 0.132, 0.008, 6, 28), ribM, 0, ry, 0);
    hoop.rotation.x = Math.PI / 2;
    g.add(hoop);
  }
  // 流苏：底盖下三根细线垂 0.14，相位随灯身摆（同组子节点）
  for (const dx of [-0.05, 0, 0.05]) g.add(cyl(0.009, 0.009, 0.15, ribM, dx, -0.8, 0, 6));
  g.add(blob(0.03, 0.045, 0.03, capM, 0, -0.74, 0)); // 流苏束头小疙瘩
  return g;
}

/** 菜单板：深绿黑板＋木框＋四行菜名条（白条示意字行）＋板下小搁架，原点在板中心。 */
export function buildRestMenuBoard(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restMenuBoard');
  const frameM = mat(p.menuFrame ?? 0x6b4a2f, 0.7);
  const boardM = mat(p.menuBoard ?? 0x1f3a2a, 0.65);
  const chalkM = mat(p.menuChalk ?? 0xf7f3e8, 0.7);
  const priceM = mat(p.menuPrice ?? 0xf2c94c, 0.6);
  // 木框：四边框料围出内板（板 2.4×1.1，框宽 0.12）
  g.add(bx(2.64, 0.12, 0.1, frameM, 0, 0.61, 0));
  g.add(bx(2.64, 0.12, 0.1, frameM, 0, -0.61, 0));
  for (const sx of [-1, 1]) g.add(bx(0.12, 1.1, 0.1, frameM, sx * 1.26, 0, 0));
  g.add(bx(2.4, 1.1, 0.06, boardM, 0, 0, -0.02));
  // 菜名四行：左白条（菜名）＋右短金条（价码），行距 0.22 自板顶向下排
  for (let r = 0; r < 4; r++) {
    const ly = 0.33 - r * 0.22;
    g.add(bx(1.5 - (r % 2) * 0.3, 0.065, 0.03, chalkM, -0.35 - (r % 2) * 0.1, ly, 0.03));
    g.add(bx(0.38, 0.065, 0.03, priceM, 0.82, ly, 0.03));
  }
  // 板下粉笔搁：窄条＋一截粉笔横搁条上，搁板靠墙示意
  g.add(bx(1.2, 0.05, 0.14, frameM, 0, -0.72, 0.08));
  const chalk = cyl(0.018, 0.018, 0.16, chalkM, -0.3, -0.675, 0.08, 8);
  chalk.rotation.z = Math.PI / 2;
  g.add(chalk);
  return g;
}

/** 鱼形挂画：木框＋浅青画芯＋橙鱼剪影（身＋尾＋鳍＋眼点），原点在画中心。 */
export function buildRestFishPicture(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restFishPicture');
  const frameM = mat(p.picFrame ?? 0x6b4a2f, 0.7);
  const paperM = mat(p.picPaper ?? (night ? 0x9fc8d8 : 0xd8eef7), 0.75);
  const fishM = mat(p.picFish ?? 0xf2824a, 0.6);
  g.add(bx(1.22, 0.74, 0.07, frameM, 0, 0, 0));
  g.add(bx(1.06, 0.58, 0.04, paperM, 0, 0, 0.03));
  // 鱼身：纺锤扁球＋叉尾 fin＋背鳍小三角＋眼黑点，朝左游定格
  g.add(blob(0.24, 0.13, 0.035, fishM, -0.06, 0, 0.07));
  g.add(fin(0.16, 0.17, 0.035, fishM, 0.2, 0, 0.07, Math.PI * 0.9));
  g.add(fin(0.12, 0.08, 0.03, mat(0xd96a3a, 0.6), -0.04, 0.13, 0.07, Math.PI / 2.6));
  g.add(blob(0.025, 0.025, 0.02, mat(0x22303f, 0.5), -0.2, 0.03, 0.1));
  // 水草两束：画芯下沿两簇绿叶剪影，把平面画读出「水槽」氛围
  for (const wx of [-0.38, 0.3]) {
    for (let i = 0; i < 3; i++) g.add(fin(0.16, 0.05, 0.02, mat(0x3e9a6a, 0.65), wx + (i - 1) * 0.05, -0.2, 0.06, Math.PI / 2 + (i - 1) * 0.35));
  }
  return g;
}

/**
 * 活鱼水缸：缸体（半透明玻璃面＋顶框＋底座）＋沙层＋水面＋水草＋三尾缸鱼，
 * 组件原点在缸底中心，组装进全景时缸底贴墙面下沿、靠右壁（世界 x≈3.55、
 * y=-0.32、z=-1.5，缸体高 0.85）。缸鱼以 `tankFishN` 命名在组内巡游（poseAnim
 * 摆尾小幅平移），单独成模时三尾鱼同规则巡游；玻璃用透明材质薄板围四面，
 * 鱼在缸内 z 小于玻璃前脸，透过玻璃读得见鱼身。
 */
export function buildRestFishTank(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restFishTank');
  const glassM = mat(p.tankGlass ?? 0x1d4a5a, 0.15);
  (glassM as THREE.MeshStandardMaterial).transparent = true;
  (glassM as THREE.MeshStandardMaterial).opacity = 0.45;
  const frameM = mat(p.tankFrame ?? 0x2a2118, 0.7);
  const sandM = mat(p.tankSand ?? 0xc9a86a, 0.9);
  const W = 1.7, H = 0.85, D = 0.5;
  // 玻璃四面：前脸（朝相机）＋背板＋左右侧板，侧板用同透明度薄板
  const glassF = bx(W, H, 0.03, glassM, 0, H / 2, D / 2);
  (glassF.material as THREE.MeshStandardMaterial).opacity = 0.35;
  g.add(glassF);
  g.add(bx(W, H, 0.03, glassM, 0, H / 2, -D / 2));
  for (const sx of [-1, 1]) g.add(bx(0.03, H, D, glassM, sx * (W / 2), H / 2, 0));
  // 顶框与底座：深色框料把玻璃收口，底座加高 0.1 落地
  g.add(bx(W + 0.08, 0.08, D + 0.06, frameM, 0, H + 0.04, 0));
  g.add(bx(W + 0.1, 0.12, D + 0.08, frameM, 0, 0.06, 0));
  // 沙层与水面亮线：沙在缸底内侧、水面在缸口下 0.06 的亮线（鱼在沙与水面之间巡游）
  g.add(bx(W - 0.08, 0.12, D - 0.06, sandM, 0, 0.18, 0));
  g.add(bx(W - 0.04, 0.03, D - 0.02, mat(0xbfeef7, 0.2), 0, H - 0.06, 0));
  // 缸内水草：三簇叶丛贴在沙面，叶面 fin 扇开（静止件，巡游只在鱼身上）
  for (const wx of [-0.55, 0.05, 0.6]) {
    for (let i = 0; i < 3; i++) {
      const leaf = fin(0.26, 0.07, 0.03, mat(0x3e9a6a, 0.65), wx + (i - 1) * 0.07, 0.36, (i - 1) * 0.08, Math.PI / 2 + (i - 1) * 0.4);
      g.add(leaf);
    }
  }
  // 缸鱼三尾：橙身＋叉尾＋眼点，命名组 tankFishN 以原点为组心摆尾巡游
  const fishCols = [0xf2824a, 0xf2a65a, 0xe8836b];
  for (let i = 0; i < 3; i++) {
    const tg = new THREE.Group();
    tg.name = 'tankFish' + i;
    tg.position.set(-0.45 + i * 0.45, 0.42 + (i % 2) * 0.18, 0.12);
    tg.add(blob(0.16, 0.08, 0.06, mat(fishCols[i], 0.5), 0, 0, 0));
    tg.add(fin(0.14, 0.12, 0.03, mat(fishCols[i], 0.5), 0.2, 0, 0, Math.PI * 0.85));
    tg.add(blob(0.018, 0.018, 0.015, mat(0x22303f, 0.5), -0.11, 0.02, 0.05));
    g.add(tg);
  }
  // 顶框小灯：缸口一盏迷你灯罩，水面亮线在夜模式由灯补光（形制不变、只换灯色）
  g.add(cyl(0.09, 0.13, 0.08, mat(night ? 0xffd98a : 0xc9d4dc, 0.4), -0.5, H + 0.13, 0, 14));
  g.add(cyl(0.02, 0.02, 0.06, frameM, -0.5, H + 0.19, 0, 8));
  return g;
}

/** 窗台盆栽：陶盆＋盆沿＋三叶绿植，原点在盆底；全景里站在窗台板上（世界 y=-0.68）。 */
export function buildRestPlant(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'restPlant';
  const potM = mat(p.plantPot ?? 0xb0653a, 0.75);
  const rimM = mat(p.plantRim ?? 0x8a4a2a, 0.75);
  const leafM = mat(p.plantLeaf ?? 0x3e9a6a, 0.65);
  const leaf2M = mat(p.plantLeaf2 ?? 0x2a7a5c, 0.65);
  // 盆体：Lathe 陶盆轮廓（口宽底窄、足圈收口），盆沿一圈 rim
  const pot = latheMesh([[0.09, 0], [0.13, 0.02], [0.17, 0.12], [0.18, 0.2], [0.2, 0.22]], potM, 24);
  g.add(pot);
  const rim = mesh(new THREE.TorusGeometry(0.19, 0.025, 8, 24), rimM, 0, 0.23, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  g.add(cyl(0.16, 0.15, 0.03, mat(0x4a3421, 0.9), 0, 0.2, 0, 18)); // 盆土面
  // 叶丛：五片叶以 restLeafN 命名绕盆心轻摇（poseAnim 规则），叶根埋进土面
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    const lg = new THREE.Group();
    lg.name = 'restLeaf' + i;
    lg.position.set(0, 0.2, 0);
    const leaf = fin(0.34 - (i % 2) * 0.07, 0.11, 0.04, i % 2 ? leafM : leaf2M, Math.cos(a) * 0.12, 0.12, Math.sin(a) * 0.12, Math.PI / 2 + (i - 2) * 0.22);
    lg.add(leaf);
    g.add(lg);
  }
  g.add(blob(0.06, 0.09, 0.06, leaf2M, 0, 0.3, 0)); // 心芽
  return g;
}

/**
 * 吊扇：挂杆＋罩壳＋三叶，叶组名 `fanBlade` 绕 Y 轴旋转（poseAnim 规则），
 * 原点在挂杆顶（全景挂点在画面顶沿 y=2.7 下探，扇面约在 y=2.05 一带）。
 * 单独成模时叶组旋转就是唯一可动源；全景里扇面在横梁之下、灯笼之上，
 * 不遮顾客与厨师面孔（扇叶半径 0.55、组装在画面上沿中央偏右）。
 */
export function buildRestFan(p: any = {}, opts: any = {}) {
  const g = swayGroup('restFan');
  const rodM = mat(p.fanRod ?? 0x3f2a18, 0.7);
  const shellM = mat(p.fanShell ?? 0x8a623c, 0.6);
  const bladeM = mat(p.fanBlade ?? 0xd9b98a, 0.65);
  g.add(cyl(0.035, 0.045, 0.5, rodM, 0, -0.25, 0, 10)); // 挂杆
  g.add(cyl(0.14, 0.18, 0.12, shellM, 0, -0.55, 0, 18)); // 罩壳
  const blades = new THREE.Group();
  blades.name = 'fanBlade';
  blades.position.set(0, -0.62, 0);
  for (let i = 0; i < 3; i++) {
    const holder = new THREE.Group();
    holder.rotation.y = (i / 3) * Math.PI * 2;
    const blade = bx(0.85, 0.025, 0.22, bladeM, 0.55, 0, 0);
    blade.rotation.x = 0.22; // 叶面微倾，旋起时读出送风角
    holder.add(blade);
    blades.add(holder);
  }
  g.add(blades);
  g.add(blob(0.06, 0.05, 0.06, shellM, 0, -0.66, 0)); // 轴盖
  return g;
}

/** 茶壶与茶杯组：壶身＋壶嘴＋把手＋两只茶杯＋蒸汽，放在吧台靠厨师侧台面（茶服务道具）。 */
export function buildRestTeaSet(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'restTeaSet';
  const potM = mat(p.teaPot ?? 0x4a5568, 0.35);
  const cupM = mat(p.teaCup ?? 0xf2ead8, 0.4);
  const teaM = mat(p.teaWater ?? 0xb98a4a, 0.3);
  // 茶壶：Lathe 壶身＋弯嘴管＋提把环＋壶盖钮，原点在壶底
  const kettle = latheMesh([[0.02, 0], [0.16, 0.02], [0.2, 0.1], [0.18, 0.2], [0.1, 0.26], [0.09, 0.3]], potM, 24);
  g.add(kettle);
  g.add(taperedTube([[0.14, 0.16, 0], [0.26, 0.22, 0], [0.3, 0.3, 0]], (t) => 0.045 - t * 0.025, potM, 10, 8));
  const handle = mesh(new THREE.TorusGeometry(0.13, 0.022, 8, 20, Math.PI), mat(0x2e3440, 0.6), -0.05, 0.3, 0);
  handle.rotation.z = 0.2;
  g.add(handle);
  g.add(blob(0.045, 0.035, 0.045, mat(0x2e3440, 0.6), 0, 0.32, 0)); // 盖钮
  // 蒸汽：三缕细管自壶口向上，包进 steam 组整组浮动
  const steam = new THREE.Group();
  steam.name = 'steam';
  const steamM = mat(0xeaf4ff, 0.9);
  (steamM as THREE.MeshStandardMaterial).transparent = true;
  (steamM as THREE.MeshStandardMaterial).opacity = 0.75;
  for (let i = 0; i < 3; i++) {
    steam.add(blob(0.05 + i * 0.015, 0.07 + i * 0.02, 0.04, steamM, 0.28 + (i - 1) * 0.06, 0.42 + i * 0.13, 0));
  }
  g.add(steam);
  // 茶杯两只：杯身＋茶水面，搁在壶右侧台面上
  for (const cx of [0.52, 0.78]) {
    const cup = latheMesh([[0.035, 0], [0.07, 0.01], [0.085, 0.09], [0.09, 0.13]], cupM, 20);
    cup.position.set(cx, 0, 0.05);
    g.add(cup);
    g.add(cyl(0.07, 0.06, 0.015, teaM, cx, 0.12, 0.05, 16));
  }
  return g;
}

/* ---------- 全景组装（日/夜共用同一形制，只换配色与亮灯） ---------- */

/**
 * 餐厅全景：把上面每个独立组件按固定坐标组装成整幅 9.6×5.4 画面。
 * 分层（由后向前）：外景天空/星/云（在墙后）→ 墙体/踢脚 → 海面/波光/日月 →
 * 窗框 → 横梁 →
 * 搁架/菜单板/挂画/盆栽（贴墙）→ 水缸 → 灯笼/吊扇（悬空）→ 后厨料理台 →
 * 吧台 → 餐具 → 茶具 → 五张吧凳 → 地板前景。组件定位都取自模块头口径，
 * 因此单独检视组件与全景里的部件一一对应、位置可互校。
 */
export function buildRestaurant(mode: string, p: any = {}, opts: any = {}) {
  const night = mode === 'restaurant_night';
  const o = { ...opts, mode: night ? 'restaurant_night' : 'restaurant_day' };
  const g = new THREE.Group();
  const add = (child: THREE.Object3D, x: number, y: number, z: number) => {
    child.position.set(x, y, z);
    g.add(child);
    return child;
  };
  // 外景层（由远及近）：天空底板 -3.45 → 星 -3.38（只在夜里）→ 云 -3.3，
  // 三层都在墙体（-3.1）之后，窗洞外被墙遮挡、透过窗洞才见，与窗框成透视；
  // 海面 -2.8 只剩地平线以下一条（在墙前、范围限窗洞宽），波光压在海面带内，
  // 日月在窗框后一层（-2.5）。
  add(buildRestSky(p, o), 0, 0, -3.45);
  if (night) add(buildRestStars(p, o), 0, 0, -3.38);
  add(buildRestClouds(p, o), 0, 0, -3.3);
  add(buildRestSea(p, o), 0, 0, -2.8);
  add(buildRestSeaGlint(p, o), 0, 0, -2.55);
  add(buildRestSunMoon(p, o), night ? 2.7 : -2.8, 2.05, -2.5);
  // 墙面层：墙体在 z=-3.1、窗框在 z=-2.65（框口相对海面 z=-2.8 前探 0.15，不贴死）
  add(buildRestWall(p, o), 0, 0, -3.1);
  add(buildRestWindowFrame(p, o), 0, 1.75, -2.65);
  add(buildRestSkirting(p, o), 0, 0, -2.95);
  add(buildRestBeam(p, o), 0, 0, -2.2);
  // 贴墙陈设层（z≈-2.4）：菜单板左、挂画中、搁架中右、水缸右、盆栽站窗台
  add(buildRestMenuBoard(p, o), -2.9, 0.35, -2.45);
  add(buildRestFishPicture(p, o), 0.55, 0.35, -2.42);
  add(buildRestShelf(p, o), 1.45, 0.28, -2.35);
  add(buildRestFishTank(p, o), 3.55, -0.32, -1.5);
  add(buildRestPlant(p, o), 1.7, 0.96, -2.4);
  // 悬空层：五盏灯笼挂点在横梁底（y=2.18、z=-1.6）等距排开，吊扇挂在顶沿中央偏右
  for (let i = 0; i < 5; i++) {
    add(buildRestLantern(p, { ...o, index: i }), -3.2 + i * 1.6, 2.0, -1.6);
  }
  add(buildRestFan(p, o), -1.9, 2.7, -1.9); // 吊扇挂顶沿偏左，避开右侧月亮与水缸灯
  // 后厨层（z=-1.2）：料理台在厨师身前，茶具搁吧台靠厨师侧
  add(buildRestPrepStation(p, o), 0.55, -0.35, -1.15); // 料理台面高于吧台面 0.15：砧板鱼身与刀具从吧台后沿探头，厨师磨刀区可见
  add(buildRestTeaSet(p, o), -1.35, -0.195, -1.12); // 茶具站在吧台面后沿空档（菜单板右缘与挂画之间），壶身不压任何字行
  // 吧台层：台面顶对齐画布吧台面（世界 y=-0.195），餐具落在台面前部（z=-0.45）
  add(buildRestCounter(p, o), 0, -0.195, -0.7);
  add(buildRestTableware(p, o), 0, -0.195, -0.45);
  // 客座层：五张吧凳对位五个座位世界 x，凳面顶 y=-1.50、z=0.55（吧台前缘之外，凳脚横撑落在地板顶沿 -2.20）
  for (const sx of [-3.0, -1.65, -0.3, 1.05, 2.4]) {
    add(buildRestStool(p, o), sx, -1.50, 0.55); // 凳面顶回到顾客臀下沿，凳脚横撑（原点下 0.70）正好落在地板顶沿 -2.20
  }
  // 地面层：地板顶沿 y=-2.2 接住凳脚与顾客鞋底（z 取前景 0.3）
  add(buildRestFloor(p, o), 0, 0, 0.3);
  return g;
}
