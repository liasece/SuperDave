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
 * y∈[-2.7,2.7]）。固定相机已于 2026-12-11 向下倾斜 15°（render.ts 清单条目
 * viewElevDeg/viewCenterUp 登记，中心上移 0.132 单位）：x 像素仍一一对应，
 * y 像素改为 up = y·cos15° − z·sin15°、像素行 = 360 − (up−0.132)·720/5.4，
 * 近处（z 大）下沉、远处上浮，台面与地板顶面就此露出。玩法层在同一坐标系
 * 的关键落点（1280×720 口径）：吧台台面顶 y=-0.195 在前缘（z=-0.125）落到
 * 398px、后缘（z=-1.275）落到 359px，台面带约 39px；柜台与凳面一起降低高度差，让顾客脚下留出操作栏。
 * 2D 玩法层的全部落点由 restaurant.ts 的 CAM 段按同一公式换算，
 * 本文件只管模型几何，两处数值改动必须同步。
 * 纵深排布（z）：海滩背景板 -3.55（沙滩/近海/礁岛/长尾船/棕榈）→ 天空 -3.45 →
 * 星 -3.38（夜）→ 云 -3.3 → 海面亮带 -2.8（只到地平线以下）→ 日月 -2.5 →
 * 灯笼横梁 -2.2 → 菜单板/挂画/搁架 -2.4（无墙悬浮，2026-12-11 海滩改造后保留原位）
 * → 水缸 -1.5 → 灯笼 -1.6 → 后厨料理台 -1.2 → 吧台（面 -0.7、体前缘约 -0.35）
 * → 吧凳 +0.55 → 地板前景带。开放式海滩棚没有后墙：天光、
 * 海面与沙滩直接构成餐厅背景，横梁与吊灯悬空横跨画面上部。
 * 日夜共用同一形制只换配色：`opts.mode='restaurant_night'` 时灯笼点亮、天空
 * 出月与星、海滩与海面压暗；组件 opts 同样认 `mode`，单独检视时切到夜模式看同一形制。
 *
 * 可动部件（poseAnim 只认命名节点，规则在 scene.ts 的 partDelta）：外景组
 * `seaGlint` 平移示意波光、`restClouds` 单向漂移满 tile 宽轮播、灯笼 `lanternN`
 * 绕挂点轻晃、水缸鱼 `tankFishN`
 * 摆尾巡游、吊扇叶组 `fanBlade` 旋转、盆栽叶 `restLeafN` 轻摇、茶壶蒸汽
 * `steam` 上下浮动。静态家具与结构（吧台/吧凳/地板/横梁/海滩背景等）本身没有
 * 可动子组，根组只给身份名并恒静止；单独成模时没有轨道就是合法静态模型
 * （GLB 无片段、预览无动作条），loop_check 对这类固有静止件只验首尾一致，
 * 不再要求它们必须有可动节点——整件家具跟着原点缓晃是这里要删掉的假动画。
 *
 * 2026-12-11 海滩改造：餐厅后墙整体拆除——墙体、窗框、踢脚线三件连同清单登记、
 * 分发接线与 .glb 文件一并删除，全景背景换成开放式东南亚海滩（buildRestBeach：
 * 沙滩带、近海、石灰岩礁岛、长尾船、两株棕榈）。原挂墙件（菜单板/挂画/搁架）
 * 按需求悬浮保留原位，盆栽改站搁架上层板左端，横梁继续悬空挂灯笼；天空/云层/
 * 海面亮带/日月星层原样保留并在海滩板上继续工作。此前同日审计给踢脚线补的压边
 * 与收口柱随组件删除一并作废（历史口径不再适用）。
 */
import * as THREE from 'three';
import { SEAT_WORLD_XS, SEAT_Z, PLATE_Z } from '../../../src/scripts/data/restaurant-layout.ts';
import { horizon, softBox, tintHeight } from './finish.ts';
import { mat, mesh, blob, finFan, taperedTube, latheMesh, REST_CLOUD_TILE_W } from './base.ts';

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
function hoop(x: number, y: number, z: number, radius: number, tube: number, material: Mat) {
  const ring = mesh(new THREE.TorusGeometry(radius, tube, 6, 24), material, x, y, z);
  ring.rotation.x = Math.PI / 2;
  return ring;
}

// 同一朵五瓣小花会出现在灯纸、茶具和盆栽上，朝向正交相机，留出中心色。
function blossom(x: number, y: number, z: number, r: number, color: number) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const petal = mat(color, .48);
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * .4;
    const m = blob(r * .35, r * .56, r * .21, petal, -Math.sin(a) * r * .49, Math.cos(a) * r * .49);
    m.rotation.z = a;
    g.add(m);
  }
  g.add(blob(r * .29, r * .29, r * .2, mat(0xffbf49), 0, 0, r * .18));
  return g;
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
 * （buildRestClouds），各层在全景里按纵深拼合在海滩背景板（buildRestBeach）之前。
 * 海面带再加一排静态波光薄片与地平线下缘一排浪花点，给海面纹理；
 * 细节全走 seeded(opts.seed||71) 确定性排布，只挂 restSea 组名下、不新增动画节点
 * （动态波光仍由独立组件 seaGlint 承担，两件在全景里前后错层不重影）。
 * 本件是固有静止件：底带与亮带本身不动，单独成模没有轨道。 */
export function buildRestSea(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restSea');
  const seaM = mat(p.sea ?? (night ? 0x184767 : 0x5db8d9), 0.6);
  const horM = mat(p.horizon ?? (night ? 0x417793 : 0xbfeef7), 0.45);
  g.add(bx(9.6, 0.3, 0.1, seaM, 0, 1.17, 0)); // 拆掉墙后，远海必须和天空、近海一样铺满取景宽度。
  g.add(bx(9.6, 0.038, 0.06, horM, 0, 1.32, 0.06)); // 地平线亮带压在海面上沿与天交界处
  // 静态波光：14 枚扁平亮色薄盒沿海面带横向错落排布，姿态微斜只读出碎光感、不当动态波光
  const rnd = seeded(opts.seed || 71);
  const sparkM = mat(p.seaSpark ?? (night ? 0x4a7a9e : 0xeaf7ff), 0.35);
  const foamM = mat(p.seaFoam ?? (night ? 0x2a5a7a : 0xdff4fb), 0.5);
  for (let i = 0; i < 14; i++) {
    const x = -4.42 + i * 0.68 + (rnd() - 0.5) * 0.18;
    const piece = bx(0.2 + rnd() * 0.14, 0.018, 0.025, sparkM, x, 1.075 + rnd() * 0.17, 0.062, (rnd() - 0.5) * 0.22);
    g.add(piece);
  }
  // 地平线亮带下缘的浪花点：小扁球串紧贴亮带下沿起伏，读出贴地平线的碎白浪
  for (let i = 0; i < 16; i++) {
    const x = -4.5 + i * 0.6 + (rnd() - 0.5) * 0.12;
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
    const moonM = mat(p.moon ?? 0xfff6db, .4, { emissive: 0xffe7ad, emissiveIntensity: .58 });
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
    g.add(blob(0.3, 0.3, 0.1, mat(p.sun ?? 0xffe199, .4, { emissive: 0xffc549, emissiveIntensity: 1.4 }), 0, 0, 0));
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

/** 天空层在全景中位于星空、远岛和海面后方。 */
export function buildRestSky(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restSky');
  g.add(horizon(9.6, [
    [1.05, p.skyLow ?? (night ? 0xf5adab : 0xffedbd)],
    [1.52, night ? 0x9472bc : 0xb8f3ed],
    [2.04, night ? 0x464694 : 0x76ddec],
    [2.75, p.skyTop ?? (night ? 0x1e2359 : 0x4396df)],
  ], .05));
  return g;
}

/** 云层在星空前方独立移动。
 * 一份 tile 图样（REST_CLOUD_TILE_W 宽，含大云一团＋小云一团、每团三排叠球）
 * 按 tile 宽盖七份横铺整幅，poseAnim 的 restClouds 按云自身速度（绝对时间）
 * 向左单向漂移并模 tile 宽轮播（与养鱼场背景云同一口径，不回摆、与餐厅循环
 * 相位无关）；墙体拆除后云层直接构成天空的一部分，平铺范围放宽到全幅。夜里整团压暗。 */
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

/** 海滩背景板（2026-12-11 新组件，取代已拆除的墙体/窗框/踢脚）：全幅铺开的
 * 开放式海滩——下半幅近海与沙滩，上半幅留给天空层（buildRestSky 在本板之前
 * 2 层执行）。地平线沿用既有口径 y=1.32 与海面亮带（buildRestSea）相接，本板
 * 的近海带从其下缘续到海岸线 y≈0.1，再往下是整幅沙滩、泡沫海岸线与沙纹点；
 * 两侧各一株棕榈框住画面上沿，两座石灰岩礁岛压在地平线上，一艘长尾船停在
 * 近海水面上。日夜共用形制只换配色；本板是固有静止件，不挂任何动画节点
 * （波光仍由 seaGlint 在前层承担）。原点即全景定位原点（组装时放 (0,0,-3.55)）。 */
export function buildRestBeach(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restBeach');
  const sandDarkM = mat(p.beachSandDark ?? (night ? 0x54432e : 0xd9b97e), 0.95);
  const sandLightM = mat(p.beachSandLight ?? (night ? 0x7a6a4c : 0xf4e3b8), 0.95);
  const foamM = mat(p.beachFoam ?? (night ? 0x9fc4d8 : 0xf7fcff), 0.5);
  g.add(horizon(9.6, [[.1, night ? 0x36a7bd : 0x82f1dc], [.5, night ? 0x1c799b : 0x30cfd5],
    [1.14, p.beachSea ?? (night ? 0x184767 : 0x5db8d9)]], .04));
  g.add(horizon(9.6, [[-3.6, night ? 0x443466 : 0xd9915a], [-.55, p.beachSand ?? (night ? 0x9c7290 : 0xffd499)],
    [.13, night ? 0xd6a0ac : 0xffefc4]], .06));
  // 相机俯角使前后两层在画面上错开。浅滩先搭接到沙面，再让起伏的水线盖住交界。
  const rndFoam = seeded((opts.seed || 71) + 5);
  const lagoon = mat(night ? 0x266579 : 0x66d7cc);
  const surf = new THREE.Shape();
  surf.moveTo(-4.8, .07);
  for (let i = 0; i <= 48; i++) {
    const x = -4.8 + i * .2;
    const y = .19 + .044 * Math.sin(x * 3.2) + .015 * Math.cos(6 * x);
    surf.lineTo(x, y);
    if (i < 48) {
      const mid = x + .1;
      g.add(blob(.139, .012 + rndFoam() * .016, .018, foamM, mid, .19 + .044 * Math.sin(mid * 3.2) + .015 * Math.cos(6 * mid), .136));
    }
  }
  surf.lineTo(4.8, .07); surf.closePath();
  g.add(mesh(new THREE.ExtrudeGeometry(surf, {depth:.025, bevelEnabled:false}), lagoon, 0, 0, .07));

  const shine = mat(night ? 0x91d4e8 : 0xfff6ce, .33);
  const ripple = mat(night ? 0x347993 : 0x7edee2, .53);
  for (let i = 0; i < 42; i++) {
    const y = .26 + rndFoam() * .83;
    const x = (rndFoam() - .5) * 9.3;
    g.add(bx(.065 + rndFoam() * .34, .008 + rndFoam() * .015, .02, ripple, x, y, .082));
  }
  // 反光沿日月所在的横坐标逐渐散开。动态碎光由前层的 seaGlint 独立驱动。
  for (let i = 0; i < 18; i++) {
    const spread = i / 18;
    const x = (night ? 2.7 : -2.8) + (rndFoam() - .5) * (.14 + spread * 1.2);
    g.add(bx(.07 + rndFoam() * .21, .017, .012, i % 3 ? shine : ripple, x, 1.1 - spread * .8, .124));
  }
  // 沙纹点：暗点与亮点各半，沿沙滩带下半幅错落（seeded 确定性排布，单排不抢戏）
  const rndSand = seeded((opts.seed || 71) + 11);
  for (let i = 0; i < 26; i++) {
    const rx = 0.05 + rndSand() * 0.07;
    g.add(blob(rx, rx * 0.32, 0.025, i % 2 ? sandDarkM : sandLightM, -4.6 + rndSand() * 9.2, -0.25 - rndSand() * 2.7, 0.09));
  }
  const limestone = mat(p.beachIslet ?? (night ? 0x15384c : 0x5f8264));
  const canopy = mat(p.beachIsletTop ?? (night ? 0x23535d : 0x74926f));
  const windows = mat(0xffc985, .4, { emissive: 0xffac54, emissiveIntensity: .7 });
  const shore = seeded(217);
  // 岛根要藏在远海后面，山脊要露在天空前面。亮窗不应穿过海面。
  for (const [ix, width, height] of [[-3.51,1.34,.46],[-.31,1.04,.26],[1.74,.83,.34],[3.74,1.25,.55]]) {
    for (let i = 0; i < 7; i++) {
      const u = (i - 3) / 3.6;
      const x = ix + width * u;
      const h = height * (.46 + shore() * .54) * (1 - u*u);
      const rock = cyl(width * .06, width * .34, h + .19, limestone, x, 1.14 + h * .5, .46, 7);
      rock.scale.z = .35;
      g.add(rock);
      g.add(blob(width * .139, .065 + h * .18, .075, canopy, x, 1.163 + h, .47));
    }
    if (night) for (let i = 0; i < 9; i++) {
      const x = ix + width * (shore() - .5) * 1.2;
      g.add(bx(.015 + shore() * .024, .024, .018, windows, x, 1.292 + shore() * .041, .628));
    }
  }
  const skiff = new THREE.Group();
  skiff.position.set(-.75, .9, .97);
  skiff.add(bx(.42, .048, .09, limestone));
  skiff.add(bx(.012, .42, .012, limestone, 0, .2));
  for (const side of [-1, 1]) {
    const sail = new THREE.Shape();
    sail.moveTo(side * .018, .056);
    sail.lineTo(side * .018, side < 0 ? .38 : .29);
    sail.quadraticCurveTo(side * .09, .21, side * .185, .056);
    sail.closePath();
    skiff.add(mesh(new THREE.ExtrudeGeometry(sail, {depth:.013, bevelEnabled:false}), side < 0 ? shine : foamM));
  }
  skiff.add(bx(.32, .012, .02, ripple, .025, -.055));
  g.add(skiff);
  // 长尾船在远海亮带前侧，船身与帆船留出不同的航线。
  const boat = new THREE.Group();
  boat.position.set(-2.15, 1.16, 0.85);
  const woodM = mat(p.beachBoat ?? (night ? 0x4a3220 : 0x9a5a34), 0.8);
  boat.add(bx(0.9, 0.15, 0.12, woodM, 0, 0, 0));
  boat.add(bx(0.3, 0.12, 0.12, woodM, 0.54, 0.1, 0, 0.5)); // 高挑船头探出水面
  boat.add(bx(0.34, 0.22, 0.14, mat(p.beachBoatCabin ?? (night ? 0x8a8474 : 0xe8e0cc), 0.8), -0.15, 0.18, 0));
  boat.add(bx(0.52, 0.045, 0.2, mat(p.beachBoatCanopy ?? (night ? 0x7a3a2c : 0xd95f43), 0.85), -0.15, 0.34, 0));
  g.add(boat);
  // 棕榈两株：三节弯干＋七片垂叶＋双椰果，左右各一株向画面中心探冠（基部落在海岸线沙地）
  const trunkM = mat(p.beachPalmTrunk ?? (night ? 0x4a3a26 : 0x8a6a42), 0.9);
  const frondAM = mat(p.beachPalmLeaf ?? (night ? 0x1e3a26 : 0x3f9a4a), 0.85);
  const frondBM = mat(p.beachPalmLeaf2 ?? (night ? 0x162c1e : 0x2c7a3e), 0.85);
  const nutM = mat(p.beachPalmNut ?? (night ? 0x3a2c1c : 0x7a5a34), 0.9);
  const palm = (lean: number) => {
    const pg = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const seg = cyl(0.075 - i * 0.012, 0.09 - i * 0.012, 0.62, trunkM, lean * (0.02 * i * i + 0.03 * i), 0.08 + 0.31 + i * 0.56, 0, 10);
      seg.rotation.z = -lean * 0.13 * i; // 干身向中心倾斜
      pg.add(seg);
      const ring = cyl(0.098 - i * 0.012, 0.098 - i * 0.012, 0.045, trunkM, lean * (0.02 * i * i + 0.03 * i) + lean * 0.02 * i, 0.08 + i * 0.56 + 0.05, 0, 10);
      pg.add(ring); // 节环：分节干的接缝读数
    }
    const crownY = 1.86, crownX = lean * 0.24;
    for (let fi = 0; fi < 8; fi++) {
      const a = Math.PI * fi / 7;
      const dx = Math.cos(a) * (fi % 2 ? 1.04 : .95), dy = Math.sin(a) * .7;
      const frond = taperedTube([[0,0], [dx * .33, dy * .52 + .09], [dx * .69, dy * .89],
        [dx, dy - .34]], t => .013 + .097 * Math.sin(Math.PI * t), fi % 2 ? frondAM : frondBM, 11, 6);
      frond.position.set(crownX, crownY, .024 * fi);
      pg.add(frond);
    }
    pg.add(blob(0.075, 0.085, 0.07, nutM, crownX - 0.09, crownY - 0.08, 0.04));
    pg.add(blob(0.07, 0.08, 0.065, nutM, crownX + 0.1, crownY - 0.06, 0.03));
    return pg;
  };
  const palmL = palm(1); palmL.position.set(-4.15, 0.14, 1.06); g.add(palmL);
  const palmR = palm(-1); palmR.position.set(4.2, 0.14, 1.06); g.add(palmR);
  return g;
}

/* ---------- 结构：横梁、地板（墙体/窗框/踢脚已于 2026-12-11 海滩改造拆除） ---------- */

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
  // 梁端悬空收口：两侧各一枚方榫头，横梁是无墙海滩棚的悬空棚架梁（端头露在棚外）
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

/* ---------- 家具：吧台系统 ---------- */

/**
 * 吧台（主台）：台面（厚板＋前缘圆角压边）＋台身分段（竖板缝）＋脚踏横档＋底座踢脚。
 * 台面顶 y=0 为组件原点基准，组装时原点放到世界 y=-0.195，
 * 台面前缘（朝顾客，+Z）与台面后缘（朝厨师）同深 1.1，台身前脸在 z=+0.2 一带。
 */
export function buildRestCounter(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restCounter');
  const topM = mat(p.counterTop ?? 0xc98850, 0.45);
  const bodyM = mat(p.counterBody ?? (night ? 0x854134 : 0x9d543e), 0.7);
  const darkM = mat(p.counterDark ?? 0x5d3f28, 0.8);
  const hiM = mat(p.counterHi ?? 0xc98d54, 0.5);
  // 台面厚板：顶面即基准面（原点 y=0），厚 0.16 向下伸，前缘（+Z）比台身多探 0.22 形成悬挑沿
  g.add(softBox(8.8, 0.16, 1.15, topM, 0, -0.08, 0));
  g.add(bx(8.8, 0.05, 0.06, hiM, 0, -0.03, 0.575)); // 台面前缘高光线，灯下读出边沿
  // 台身：前脸平面 z=+0.28，后缘 z=-0.55 与台面后缘差一阶（厨师站位区让深）
  g.add(bx(8.6, .58, 0.83, bodyM, 0, -.45, -0.135));
  for (let i = 1; i < SEAT_WORLD_XS.length; i++) {
    const joint = (SEAT_WORLD_XS[i - 1] + SEAT_WORLD_XS[i]) / 2;
    g.add(bx(.045, .58, .03, darkM, joint, -.45, .285));
  }
  const brass = mat(0xf7bd67, .37, { metalness: .27 });
  for (const x of SEAT_WORLD_XS) {
    g.add(softBox(1.09, .37, .035, mat(0x6b3431), x, -.40, .29));
    g.add(softBox(1.05, .33, .035, bodyM, x, -.40, .304));
    for (let n = 1; n <= 3; n++) {
      g.add(mesh(new THREE.TorusGeometry(.047 * n, .01, 5, 16, Math.PI), brass, x, -.47, .325));
    }
    for (const side of [-1, 1]) g.add(blob(.12, .012, .01, brass, x + side * .34, -.44, .33));
  }
  // 脚踏横档：台身下部一根圆杆，供顾客搁脚（圆杆沿 X，贴近下沿）
  const bar = cyl(0.04, 0.04, 8.4, darkM, 0, -.66, 0.38, 10);
  bar.rotation.z = Math.PI / 2; // 长轴转到 X：横贯全台
  g.add(bar);
  for (const fx of [-4.0, -1.35, 1.35, 4.0]) {
    const foot = cyl(0.03, 0.03, 0.2, darkM, fx, -.66, 0.3, 8);
    foot.rotation.x = Math.PI / 2; // 支杆沿 Z 把脚踏杆顶回台身
    g.add(foot);
  }
  // 底座踢脚：台身最底一圈深色收边，落地感靠这条
  g.add(bx(8.6, 0.12, 0.06, mat(0x3f2a18, 0.85), 0, -.73, 0.29));
  return g;
}

/** 吧凳按独立模型制作，原点取凳面中心。 */
export function buildRestStool(p: any = {}, opts: any = {}) {
  const g = swayGroup('restStool');
  const wood = mat(p.stoolWood ?? 0xae6035, .52);
  const dark = mat(p.stoolDark ?? 0x5b3031);
  const brass = mat(0xffba5e, .34, { metalness: .32 });
  const pad = mat(p.stoolPad ?? (isNight(opts) ? 0x20a6aa : 0x25bdaf), .7);
  // 软包顶面、落脚高度与客人的坐姿共用原有两个基准面。
  g.add(latheMesh([[0,-.165],[.24,-.165],[.307,-.115],[.305,-.086],[0,-.086]], wood, 24));
  g.add(latheMesh([[0,-.106],[.273,-.106],[.302,-.082],[.305,-.04],[.28,-.012],[.21,0],[0,0]], pad, 32));
  g.add(hoop(0,-.068,0,.305,.01,mat(0xffedb5)), hoop(0,-.141,0,.276,.011,brass));
  for (const sx of [-1,1]) for (const sz of [-1,1]) {
    const leg = taperedTube([[sx*.145,-.13,sz*.145],[sx*.2,-.32,sz*.19],[sx*.215,-.52,sz*.2],
      [sx*.248,-.692,sz*.22]], t => .045-.016*t, wood, 8, 8);
    g.add(leg, cyl(.034,.038,.057,brass,sx*.248,-.686,sz*.22,10));
  }
  g.add(hoop(0,-.48,0,.286,.025,dark), hoop(0,-.47,0,.304,.009,brass));
  return g;
}

/** 餐具在台面前部对齐顾客，叠盘留在后排供厨师拿取。 */
export function buildRestTableware(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restTableware');
  const plateM = mat(p.plate ?? 0xfff6df, .27);
  const edge = mat(p.plateEdge ?? 0x1d8eaa, .33);
  const lacquer = mat(p.tablewareDark ?? 0x5b2430, .36);
  const bamboo = mat(night ? 0x466866 : 0x4b9990, .75);
  for (const x of SEAT_WORLD_XS) {
    g.add(softBox(1.0,.016,.59,bamboo,x+.04,.008,0));
    for (const side of [-1,1]) g.add(bx(.013,.005,.56,mat(0xffce7a),x+.04+side*.46,.017,0));
    const plate = latheMesh([[.001,.015],[.18,.015],[.238,.029],[.303,.069],[.295,.081],[.272,.079],
      [.217,.052],[.16,.041],[.001,.041]], plateM, 28);
    plate.position.x = x;
    g.add(plate, hoop(x,.079,0,.282,.009,edge), hoop(x,.045,0,.18,.005,edge));
    g.add(softBox(.134,.044,.05,plateM,x+.389,.039,.09));
    for (const dx of [.362,.416]) {
      g.add(taperedTube([[x+dx,.04,-.235],[x+dx,.073,.09],[x+dx,.088,.245]], t=>.008+t*.008, lacquer, 4, 6));
    }
  }
  // 调料碟三枚：芥末绿、姜粉白、酱油褐，排在台面前缘作共享件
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
  const board = softBox(0.95, 0.05, 0.6, boardM, -0.35, 0.025, 0.02);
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
  g.add(softBox(0.42, 0.09, 0.24, mat(p.whetstone ?? 0x8a8f96, 0.8), 0.62, 0.045, 0.08));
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
  const bottleCols = [0xc46137, 0x187caa, 0x60b45e, 0xd53754];
  for (let i = 0; i < 4; i++) {
    const bx0 = -0.68 + i * 0.34;
    g.add(latheMesh([[0.001, 0], [0.085, 0.01], [0.09, 0.16], [0.045, 0.24], [0.045, 0.3], [0.055, 0.33]], mat(bottleCols[i], 0.35), 18));
    const bottle = g.children[g.children.length - 1] as THREE.Mesh;
    bottle.position.set(bx0, 0, 0);
    g.add(cyl(.091,.092,.095,mat(0xffe5ab),bx0,.108,0,18));
    g.add(blob(.027,.033,.009,mat(bottleCols[i]),bx0,.108,.093));
    g.add(hoop(bx0,.30,0,.05,.012,mat(0xffbd65)));
    g.add(cyl(0.05, 0.055, 0.05, darkM, bx0, 0.355, 0, 12)); // 瓶盖
  }
  g.add(cyl(0.14, 0.15, 0.3, mat(0xd9c9a8, 0.55), 0.72, 0.15, 0, 16)); // 大罐（米/盐）
  g.add(bx(0.3, 0.04, 0.3, darkM, 0.72, 0.32, 0));
  // 上层：酒瓶两只高细颈＋叠碗
  for (let i = 0; i < 2; i++) {
    const bx0 = -0.55 + i * 0.5;
    g.add(latheMesh([[0.001, 0], [0.1, 0.01], [0.1, 0.26], [0.04, 0.38], [0.04, 0.46], [0.05, 0.48]], mat(i ? 0x2a5a3a : 0x6b4a2f, 0.3), 18));
    const bottle = g.children[g.children.length - 1] as THREE.Mesh;
    bottle.position.set(bx0, .52, 0);
    g.add(cyl(.102,.103,.15,mat(0xffe2a7),bx0,.664,0));
    g.add(blob(.041,.05,.01,mat(0xbd3040),bx0,.665,.101));
    g.add(cyl(.052,.055,.054,darkM,bx0,1.02,0,12));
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
  const cap = mat(p.lanternCap ?? 0x82293b, .45);
  const rib = mat(p.lanternRib ?? 0xe66c39, .46);
  const brass = mat(0xffba4a, .4, { metalness: .25 });
  const paper = mat(p.lanternPaper ?? (night ? 0xff8f41 : 0xffcc83), .78,
    { emissive: 0xff5619, emissiveIntensity: night ? .53 : .11 });
  g.add(cyl(.012,.012,.4,ropeM,0,-.2,0,8));
  g.add(blob(.029,.044,.029,brass,0,-.34,0));
  g.add(latheMesh([[.089,-.744],[.13,-.719],[.167,-.659],[.18,-.58],[.174,-.508],
    [.135,-.44],[.088,-.405]],paper,26));
  for (const [y,r] of [[-.713,.135],[-.669,.164],[-.5,.174],[-.45,.145]]) g.add(hoop(0,y,0,r,.007,rib));
  for (const y of [-.746,-.403]) {
    g.add(cyl(.112,.111,.052,cap,0,y,0,22), hoop(0,y,0,.112,.009,brass));
  }
  g.add(blossom(0,-.58,.178,.067,0xffeed5));
  g.add(blob(.036,.039,.036,brass,0,-.791,0), cyl(.019,.046,.109,cap,0,-.867,0,12));
  g.add(hoop(0,-.831,0,.023,.007,brass));
  return g;
}

/** 菜单板：深绿黑板＋木框＋四行菜名条（白条示意字行）＋板下小搁架，原点在板中心。 */
export function buildRestMenuBoard(p: any = {}, opts: any = {}) {
  const night = isNight(opts);
  const g = swayGroup('restMenuBoard');
  const frameM = mat(p.menuFrame ?? 0x6b4a2f, 0.7);
  const boardM = mat(p.menuBoard ?? 0x174044, 0.65);
  const chalkM = mat(p.menuChalk ?? 0xf7f3e8, 0.7);
  const priceM = mat(p.menuPrice ?? 0xf2c94c, 0.6);
  // 木框：四边框料围出内板（板 2.4×1.1，框宽 0.12）
  g.add(bx(2.64, 0.12, 0.1, frameM, 0, 0.61, 0));
  g.add(bx(2.64, 0.12, 0.1, frameM, 0, -0.61, 0));
  for (const sx of [-1, 1]) g.add(bx(0.12, 1.1, 0.1, frameM, sx * 1.26, 0, 0));
  g.add(bx(2.4, 1.1, 0.06, boardM, 0, 0, -0.02));
  for (const x of [-1.25,1.25]) for (const y of [-.61,.61])
    g.add(blob(.036,.036,.021,mat(0xffbf53),x,y,.052));
  // 菜名四行：左白条（菜名）＋右短金条（价码），行距 0.22 自板顶向下排
  if (!opts.veranda) for (let r = 0; r < 4; r++) {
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
  g.add(softBox(1.22, .74, .084, frameM), bx(1.12,.64,.024,mat(0xffbd68),0,0,.042));
  g.add(bx(1.06, .58, .04, paperM, 0, 0, .05));
  const koi = littleFish(p.picFish ?? 0xff7546);
  koi.scale.set(1.72, 1.84, .63);
  koi.position.set(-.048,0,.089);
  koi.rotation.z = -.12;
  g.add(koi);
  for (const side of [-1,1]) for (let i = 0; i < 3; i++) {
    const kelp = blob(.037,.079+.045*(i%2),.014,mat(i%2?0x2cb095:0x368390),side*.4 + (i-1)*.05,-.20,.083);
    kelp.rotation.z = (1-i)*.52;
    g.add(kelp);
  }
  return g;
}

// 挂画和水缸使用同款小鱼。尾鳍从尾柄生出，转向时留在身体上。
function littleFish(color: number) {
  const g = new THREE.Group();
  const body = mat(color,.45);
  g.add(blob(.157,.088,.065,body),blob(.103,.042,.052,mat(0xffdc97),-.019,-.043,.005));
  for (const side of [-1,1]) {
    const tail = blob(.073,.03,.017,body,.186,side*.029,0);
    tail.rotation.z = side*.55;
    g.add(tail);
    g.add(blob(.024,.026,.012,mat(0x25223d),-.089,.019,side*.052));
    g.add(blob(.008,.008,.006,mat(0xffffff),-.097,.027,side*.063));
    const fin = blob(.049,.026,.013,mat(0xffb83c),.036,-.018,side*.062);
    fin.rotation.z = -.35;
    g.add(fin);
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
  const glassM = mat(p.tankGlass ?? 0x79ecff, .23, { transparent: true, opacity: .12, depthWrite: false });
  const frameM = mat(p.tankFrame ?? 0x2a2118, 0.7);
  const sandM = mat(p.tankSand ?? 0xc9a86a, 0.9);
  const W = 1.7, H = 0.85, D = 0.5;
  // 玻璃四面：前脸（朝相机）＋背板＋左右侧板，侧板用同透明度薄板
  const glassF = bx(W, H, 0.03, glassM, 0, H / 2, D / 2);
  g.add(horizon(W, [[.07,0x163d77],[.48,0x087ca3],[.81,0x72f1df]],-D/2+.022));
  g.add(glassF);
  g.add(bx(W, H, 0.03, glassM, 0, H / 2, -D / 2));
  for (const sx of [-1, 1]) g.add(bx(0.03, H, D, glassM, sx * (W / 2), H / 2, 0));
  // 顶框与底座：深色框料把玻璃收口，底座加高 0.1 落地
  g.add(bx(W + 0.08, 0.08, D + 0.06, frameM, 0, H + 0.04, 0));
  g.add(bx(W + 0.1, 0.12, D + 0.08, frameM, 0, 0.06, 0));
  // 沙层与水面亮线：沙在缸底内侧、水面在缸口下 0.06 的亮线（鱼在沙与水面之间巡游）
  g.add(bx(W - 0.08, 0.12, D - 0.06, sandM, 0, 0.18, 0));
  g.add(bx(W - 0.04, 0.03, D - 0.02, mat(0xbfeef7, 0.2), 0, H - 0.06, 0));
  for (const wx of [-.72,-.31,.22,.7]) {
    for (let i = -1; i <= 1; i++) {
      const h = i ? .13 : .22;
      const leaf = blob(.045,h,.029,mat(i ? 0x18c59a : 0x3fd77d),wx+i*.059,.22+h*.8,-.09);
      leaf.rotation.z = -i*.47;
      g.add(leaf);
    }
    g.add(blob(.13,.06,.083,mat(0xeda681),wx,.241,0));
  }
  for (const [i,color] of [0xff6226,0xffb619,0xfa4160].entries()) {
    const tg = littleFish(color);
    tg.name = 'tankFish' + i;
    tg.position.set(-.45+i*.45,.42+(i%2)*.18,.12);
    if (i === 1) tg.rotation.y = Math.PI;
    g.add(tg);
  }
  // 顶框小灯：缸口一盏迷你灯罩，水面亮线在夜模式由灯补光（形制不变、只换灯色）
  g.add(cyl(0.09, 0.13, 0.08, mat(night ? 0xffd98a : 0xc9d4dc, 0.4), -0.5, H + 0.13, 0, 14));
  g.add(cyl(0.02, 0.02, 0.06, frameM, -0.5, H + 0.19, 0, 8));
  return g;
}

/** 搁架上的花盆以盆底为原点。 */
export function buildRestPlant(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  g.name = 'restPlant';
  const potM = mat(p.plantPot ?? 0xb0653a, 0.75);
  const rimM = mat(p.plantRim ?? 0x8a4a2a, 0.75);
  const leafM = mat(p.plantLeaf ?? 0x3e9a6a, 0.65);
  const leaf2M = mat(p.plantLeaf2 ?? 0x2a7a5c, 0.65);
  // 盆体：Lathe 陶盆轮廓（口宽底窄、足圈收口），盆沿一圈 rim
  const pot = latheMesh([[0.09, 0], [0.13, 0.02], [0.17, 0.12], [0.18, 0.2], [0.2, 0.22]], potM, 24);
  g.add(pot, hoop(0,.123,0,.167,.014,mat(0xffcb80)));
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
    const leaf = blob(.078, .19 - (i%2)*.04,.036,i%2 ? leafM : leaf2M);
    leaf.rotation.z = (2-i)*.48;
    leaf.position.set((i-2)*.057,.147-Math.abs(i-2)*.024,Math.sin(a)*.073);
    lg.add(leaf);
    if (i === 1 || i === 4) lg.add(blossom((i-2)*.084, i === 1 ? .227 : .14, .105, .079, i === 1 ? 0xff6c60 : 0xffae61));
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
    const blade = blob(.49, .024, .146, bladeM, .51, 0, 0);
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
  const potM = mat(0xffffff, .27, { vertexColors: true });
  const cupM = mat(p.teaCup ?? 0xf2ead8, 0.4);
  const teaM = mat(p.teaWater ?? 0xb98a4a, 0.3);
  // 茶壶：Lathe 壶身＋弯嘴管＋提把环＋壶盖钮，原点在壶底
  const kettle = latheMesh([[0,0],[.115,.007],[.17,.045],[.195,.117],[.192,.17],[.158,.227],
    [.103,.248],[.107,.262],[0,.272]],potM,28);
  tintHeight(kettle.geometry,0x163352,p.teaPot ?? 0x39cabb);
  const bronze = mat(0xf9b456,.34,{ metalness: .3 });
  g.add(kettle, hoop(0,.25,0,.113,.013,bronze),blob(.112,.03,.112,mat(0x207783),0,.268,0));
  g.add(taperedTube([[.14,.093,0],[.233,.15,0],[.26,.225,0],[.312,.291,0]],t=>.064-.047*t+.017*t**6, mat(0x187a82,.26),14,10));
  g.add(taperedTube([[-.158,.206],[-.174,.345],[-.104,.425],[.008,.451],[.142,.38],[.139,.212]],()=>.021,mat(0x683738),16,8));
  g.add(blob(.034,.032,.034,bronze,0,.314,0),blossom(-.026,.14,.193,.067,0xfff3d5));
  const steam = swayGroup('steam');
  const vapor = mat(0xfff9eb,.92,{ transparent:true, opacity:.42, depthWrite:false });
  for (const side of [-1,1]) {
    const x = .319 + side*.026;
    steam.add(taperedTube([[x,.317],[x+.039,.396],[x-.011,.508],[x+.052,.65+side*.06]],
      t=>.003+.016*Math.sin(t*Math.PI), vapor,16,6));
  }
  g.add(steam);
  // 茶杯两只：杯身＋茶水面，搁在壶右侧台面上
  for (const cx of [0.52, 0.78]) {
    const cup = latheMesh([[0.035, 0], [0.07, 0.01], [0.085, 0.09], [0.09, 0.13]], cupM, 20);
    cup.position.set(cx, 0, 0.05);
    g.add(cup, hoop(cx,.108,.05,.086,.009,mat(0x118a94)));
    g.add(cyl(0.07, 0.06, 0.015, teaM, cx, 0.12, 0.05, 16));
  }
  return g;
}

/* ---------- 全景组装（日/夜共用同一形制，只换配色与亮灯） ---------- */

/**
 * 餐厅全景：把上面每个独立组件按固定坐标组装成整幅 9.6×5.4 画面。
 * 海滩、远岛、天空与海面各有独立的纵深。横梁和吊灯从上方框住远景，
 * 搁架和水缸悬在后厨与外景之间。前景从后厨料理台向外依次摆放。
 * 吧台 → 餐具 → 茶具 → 吧凳 → 地板前景。组件定位都取自模块头口径，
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
  // 海滩组件以近海为原点。远岛和船各有独立的纵深，避免天空盖住岛峰或海面盖住船。
  if (!opts.veranda) {
    add(buildRestBeach(p, o), 0, 0, -3.55);
    add(buildRestSky(p, o), 0, 0, -3.45);
    if (night) add(buildRestStars(p, o), 0, 0, -3.38);
    add(buildRestClouds(p, o), 0, 0, -3.3);
    add(buildRestSea(p, o), 0, 0, -2.8);
    add(buildRestSeaGlint(p, o), 0, 0, -2.55);
    add(buildRestSunMoon(p, o), night ? .83 : -.83, 1.67, -2.5);
  }
  // 结构层：横梁仍悬空横跨画面上部挂灯笼（无墙棚架，梁端榫头悬空露出）
  add(buildRestBeam(p, o), 0, 0, -2.2);
  // 两边陈设避开中间月光水道。挂绳连接搁板，避免瓶子与鱼画投影重叠。
  add(buildRestMenuBoard(p, o), -3.50, 0.32, -2.45).scale.set(.69, .76, 1);
  add(buildRestFishPicture(p, o), -2.04, .65, -2.42).scale.setScalar(.65);
  add(buildRestShelf(p, o), 3.40, .60, -2.35).scale.setScalar(.82);
  add(buildRestPlant(p, o), 2.70, 1.03, -2.35).scale.setScalar(.68);
  add(buildRestFishTank(p, o), 3.55, -0.32, -1.5);
  const twine = mat(0x985836);
  for (const x of [-4.18,-2.82,-2.04,2.56,4.24]) {
    const base = x < -2.1 ? .78 : x < 0 ? .86 : .58;
    add(cyl(.014, .014, 2.3 - base, twine, 0,0,0,6), x, (2.3 + base) / 2, -2.38);
  }
  // 横梁比灯笼远，俯视投影会把横梁抬高。固定吊杆与悬绳分开，晃动只发生在挂点以下。
  const hook = mat(night ? 0x392331 : 0x765132);

  for (let i = 0; i < 5; i++) {
    const x = -3.2 + i * 1.6;
    add(cyl(.024, .018, .36, hook, 0, 0, 0, 8), x, 2.18, -1.6);
    add(buildRestLantern(p, { ...o, index: i }), x, 2, -1.6);
  }
  add(buildRestFan(p, o), -1.9, 2.7, -1.9); // 吊扇挂顶沿偏左，避开右侧月亮与水缸灯
  // 后厨层（z=-1.2）：料理台在厨师身前，茶具搁吧台靠厨师侧
  add(buildRestPrepStation(p, o), 0.55, -0.35, -1.15); // 料理台面高于吧台面 0.15：砧板鱼身与刀具从吧台后沿探头，厨师磨刀区可见
  add(buildRestTeaSet(p, o), -1.35, -0.195, -1.12); // 茶具站在吧台面后沿空档（菜单板右缘与挂画之间），壶身不压任何字行
  // 吧台层：台面顶对齐画布吧台面（世界 y=-0.195），餐具落在台面前部（z=-0.45）
  add(buildRestCounter(p, o), 0, -0.195, -0.7);
  add(buildRestTableware(p, o), 0, -.195, PLATE_Z);
  for (const sx of SEAT_WORLD_XS) {
    add(buildRestStool(p, o), sx, -1.03, SEAT_Z);
  }
  // 地面层：地板顶沿 y=-1.75 接住凳脚与顾客鞋底（z 取前景 0.3）
  add(buildRestFloor(p, o), 0, .45, 0.3);
  return g;
}
