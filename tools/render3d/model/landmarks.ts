/**
 * landmarks.ts — 潜水场景地标类程序化模型（沉船、鲸落、热泉、船锚、沉没石像）。
 *
 * 均为静态地标组：原点在底部中心贴地（y=0），+Y 向上，正面朝 +Z；组装时由
 * 主理人统一缩放与注册。热泉烟羽组命名 plume0 供 poseAnim 呼吸浮动，其余
 * 地标根组静态。palette：p.body 主色、p.dark 深部色、p.accent 锈/苔/骨色
 * （鲸落另用 p.bone 骨白，主理人传入）。确定性：种子经 LCG 派生，禁用随机源。
 */
import * as THREE from 'three';
import { mat, mesh, blob, stone, fin, taperedTube, latheMesh, limbSegment } from './base.ts';

/** opts.seed（缺省 7）派生的 LCG，保证同种子逐次建模一致。 */
function makeRng(opts: any) {
  let s = Math.floor(opts?.seed || 7) >>> 0;
  if (!s) s = 7;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* 小锚（躺放沙面拼法，供沉船船旁暂存用）：杆 + 横木 + 双弯爪 + 锚环，整体平躺。 */
function miniAnchor(matDark: THREE.Material, cx: number, cz: number) {
  const a = new THREE.Group();
  a.add(limbSegment([cx - 0.17, 0.09, cz], [cx + 0.16, 0.09, cz], 0.035, matDark)); // 锚杆
  a.add(limbSegment([cx - 0.1, 0.09, cz - 0.14], [cx - 0.1, 0.09, cz + 0.14], 0.03, matDark)); // 锚冠横木
  for (const s of [-1, 1]) {
    a.add(taperedTube(
      [[cx + 0.16, 0.09, cz], [cx + 0.26, 0.08, cz + s * 0.13], [cx + 0.3, 0.15, cz + s * 0.2]],
      (t) => 0.033 * (1 - t * 0.55), matDark, 12, 8,
    )); // 双爪弯钩
  }
  const ring = mesh(new THREE.TorusGeometry(0.065, 0.02, 8, 20), matDark, cx - 0.24, 0.09, cz);
  ring.rotation.x = Math.PI / 2; // 平躺在沙面
  a.add(ring);
  return a;
}

/** 沉船：Extrude 侧面船体破损版横倾陷沙 + 裂口 + 外露肋条 + 断桅破帆 + 船旁锚链小锚。 */
export function buildWreck(p: any = {}, opts: any = {}) {
  const rng = makeRng(opts);
  const g = new THREE.Group();
  const bodyM = mat(p.body ?? 0x5d4a36, 0.75);
  const darkM = mat(p.dark ?? 0x2a2118, 0.8);
  const accentM = mat(p.accent ?? 0x8a5a3c, 0.7);
  const sandM = mat(0x9a8a68, 0.9);
  // 倾斜组（船体 + 裂口 + 肋条 + 断桅随船一起横倾）：绕长轴 X 横倾约 15°
  const tilt = new THREE.Group();
  tilt.rotation.x = -0.26;
  tilt.position.y = 0.2;
  g.add(tilt);
  // 船体：侧面轮廓挤出（船头朝左尖、艉方、龙骨弧）；甲板中段下凹出破损缺口
  const s = new THREE.Shape();
  s.moveTo(-1.05, 0.6);
  s.lineTo(-0.25, 0.6);
  s.quadraticCurveTo(-0.02, 0.58, 0.08, 0.44); // 破损下凹
  s.quadraticCurveTo(0.2, 0.56, 0.42, 0.6);
  s.lineTo(1.0, 0.6); // 平甲板线至艉
  s.quadraticCurveTo(1.08, 0.6, 1.08, 0.32); // 方艉封板
  s.quadraticCurveTo(1.08, 0.02, 0.55, -0.06); // 艉下弧
  s.lineTo(-0.4, -0.14); // 龙骨底（最深）
  s.quadraticCurveTo(-0.75, -0.12, -0.92, 0.12); // 船头下缘上收
  s.quadraticCurveTo(-1.04, 0.34, -1.05, 0.6); // 收回船头尖
  tilt.add(mesh(
    new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 14 }),
    bodyM, 0, 0, -0.4,
  ));
  // 舷侧裂口：朝 +Z 面贴一条深色窄长扁球示意纵向裂开
  const crack = blob(0.55, 0.055, 0.045, darkM, 0.18, 0.04, 0.46);
  crack.rotation.z = -0.07;
  tilt.add(crack);
  // 甲板残板：艉侧一段斜翘的薄板，强化破损感
  const plank = mesh(new THREE.BoxGeometry(0.62, 0.045, 0.7), accentM, 0.62, 0.6, 0);
  plank.rotation.z = 0.16;
  tilt.add(plank);
  // 外露肋条 3 根：自船腹（侧下）弯 tube 探出 +Z 后尖端上翘，间距错开
  for (const [rx, lift] of [[-0.55, 0.2], [0.05, 0.26], [0.62, 0.18]] as Array<[number, number]>) {
    tilt.add(taperedTube(
      [[rx, 0.2, 0.28], [rx + 0.02, 0.02, 0.54], [rx + 0.07, lift, 0.7]],
      (t) => 0.042 * (1 - t * 0.62), accentM, 20, 8,
    ));
  }
  // 断桅：一截斜插进甲板残孔（根粗梢细），桅顶挂半截破帆三角片垂落
  const mast = mesh(new THREE.CylinderGeometry(0.032, 0.055, 1.05, 10), accentM, -0.35, 1.02, 0);
  mast.rotation.z = 0.42; // 向艉侧（右）斜倒
  tilt.add(mast);
  const sail = fin(0.52, 0.72, 0.045, mat(0xb3a284, 0.85), -0.12, 1.28, 0.03, 2.55); // 三角帆尖朝下垂挂
  tilt.add(sail);
  // 沙底半埋（根级，不随倾）：大沙丘托住龙骨 + 船首艉两小堆掩住船底
  g.add(blob(1.25, 0.17, 0.68, sandM, 0, 0.0, 0));
  g.add(blob(0.5, 0.12, 0.5, sandM, -0.95, 0.0, 0.25));
  g.add(blob(0.45, 0.11, 0.45, sandM, 0.95, 0.0, 0.15));
  // 船首锚链：自船头垂落沙面再贴地 S 弯到小锚锚环（根级，符合重力下垂）
  g.add(taperedTube(
    [[-0.98, 0.72, 0.18], [-1.16, 0.42, 0.4], [-1.2, 0.13, 0.58], [-1.02, 0.05, 0.76], [-0.86, 0.07, 0.84]],
    () => 0.024, darkM, 32, 8,
  ));
  g.add(miniAnchor(darkM, -0.68, 0.9));
  return g;
}

/** 鲸落：脊椎微弧排列 + 两侧肋骨弧线 + 头骨 + 尾椎散落骨片 + 附着物点缀。 */
export function buildWhaleFall(p: any = {}, opts: any = {}) {
  const rng = makeRng(opts);
  const g = new THREE.Group();
  const boneM = mat(p.bone ?? 0xe9e2cf, 0.6);
  const darkM = mat(p.dark ?? 0x3a3428, 0.7);
  const accentM = mat(p.accent ?? 0xa8bfa5, 0.65);
  const sandM = mat(0x9a8a68, 0.9);
  g.add(blob(1.35, 0.11, 0.85, sandM, 0.05, -0.02, 0)); // 落骨沙面（骨条半陷其中）
  // 脊椎 6 节：扁平短圆柱由头端大向尾端小，沿 X 微弧（Z 正弦）排列、中心贴沙
  const spineX: number[] = [];
  const radii = [0.17, 0.16, 0.15, 0.14, 0.125, 0.11];
  for (let i = 0; i < 6; i++) {
    const x = -0.62 + i * 0.28;
    const z = Math.sin(i * 0.7) * 0.045;
    spineX.push(x);
    const r = radii[i];
    const vtx = mesh(new THREE.CylinderGeometry(r * 0.9, r, 0.2, 14), boneM, x, r * 0.82, z);
    vtx.rotation.z = Math.PI / 2; // 柱轴沿脊椎方向
    vtx.rotation.y = -0.08 * Math.cos(i * 0.7);
    g.add(vtx);
  }
  // 肋骨 4 对：自脊椎前 4 节发散，弧线向外上弯再收，尾端上翘
  for (let i = 0; i < 4; i++) {
    const x = spineX[i];
    const z = Math.sin(i * 0.7) * 0.045;
    for (const sd of [-1, 1]) {
      g.add(taperedTube(
        [[x, 0.2, z + sd * 0.08], [x + 0.1, 0.34, z + sd * 0.44], [x + 0.17, 0.36, z + sd * 0.7], [x + 0.24, 0.48, z + sd * 0.86]],
        (t) => 0.04 * (1 - t * 0.68), boneM, 24, 8,
      ));
    }
  }
  // 头骨（脊椎前端 -X）：大扁球颅 + 收窄吻部前伸 + 两侧眼窝深圆盘
  g.add(blob(0.35, 0.21, 0.28, boneM, -1.04, 0.2, 0));
  g.add(blob(0.27, 0.13, 0.17, boneM, -1.32, 0.15, 0)); // 吻部收窄
  for (const sd of [-1, 1]) {
    const eye = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.035, 16), darkM, -0.98, 0.26, sd * 0.25);
    eye.rotation.x = Math.PI / 2;
    g.add(eye);
  }
  // 尾椎散落：脊椎末端后 3 小节脱开，角度/间距随机散落在沙面
  for (let i = 0; i < 3; i++) {
    const r = 0.09 - i * 0.018;
    const b = mesh(new THREE.CylinderGeometry(r * 0.9, r, 0.14, 12), boneM,
      1.0 + i * 0.2 + rng() * 0.05, r * 0.8, (rng() - 0.5) * 0.24);
    b.rotation.z = Math.PI / 2 + (rng() - 0.5) * 0.5;
    b.rotation.y = (rng() - 0.5) * 0.8;
    g.add(b);
  }
  // 附着物：脊椎与肋根处 3 团浅色小扁球（海鞘/苔藓类，accent）
  for (const ax of [-0.4, 0.2, 0.62]) {
    g.add(blob(0.09, 0.05, 0.08, accentM, ax + (rng() - 0.5) * 0.08, 0.26, 0.1 + (rng() - 0.5) * 0.14));
  }
  return g;
}

/** 热泉烟囱：lathe 台阶主干 + 侧岔小烟囱 + 深色口缘 + 矿物晕/硫磺点 + 半透明烟羽 plume0。 */
export function buildVent(p: any = {}, opts: any = {}) {
  const rng = makeRng(opts);
  const g = new THREE.Group();
  const bodyM = mat(p.body ?? 0x6e5a48, 0.7);
  const darkM = mat(p.dark ?? 0x241a12, 0.75);
  const accentM = mat(p.accent ?? 0xe3b93d, 0.55);
  const mineralM = mat(0xe9e2d0, 0.65);
  const rockM = mat(0x5a5148, 0.85);
  // 碎岩座：底部一圈大小错落的扁石环抱烟囱基
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rng() * 0.4;
    const rr = 0.34 + rng() * 0.1;
    const s = 0.13 + rng() * 0.07;
    const rock = stone(s, s * 0.62, s * 0.85, rockM, Math.cos(a) * rr, s * 0.5, Math.sin(a) * rr);
    rock.rotation.y = rng() * Math.PI;
    g.add(rock);
  }
  // 主烟囱：lathe 多层台阶——下粗上窄，口径在顶部微收
  const chimney = latheMesh([
    [0.42, 0.0], [0.4, 0.14], [0.31, 0.38], [0.34, 0.55],
    [0.25, 0.82], [0.28, 1.02], [0.21, 1.22], [0.23, 1.34],
  ], bodyM, 28);
  chimney.position.y = 0.06;
  g.add(chimney);
  // 侧岔小烟囱：主干中段旁斜出的细烟囱（同法 lathe 缩放组，整体倾斜）
  const sub = new THREE.Group();
  const subBody = latheMesh([[0.16, 0], [0.15, 0.16], [0.11, 0.34], [0.12, 0.48]], bodyM, 20);
  sub.add(subBody);
  const subRim = mesh(new THREE.TorusGeometry(0.11, 0.035, 8, 20), darkM, 0, 0.48, 0);
  subRim.rotation.x = Math.PI / 2;
  sub.add(subRim);
  sub.position.set(0.3, 0.42, 0.12);
  sub.rotation.z = -0.38;
  g.add(sub);
  // 口缘：深色环托住内盘（黑口），环在顶部（主干顶 y≈1.4）
  const rim = mesh(new THREE.TorusGeometry(0.21, 0.055, 10, 24), darkM, 0, 1.4, 0);
  rim.rotation.x = Math.PI / 2;
  g.add(rim);
  g.add(mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.04, 20), darkM, 0, 1.38, 0));
  // 白色矿物质晕：浅色小扁球贴烟囱表面数团（角度/高度由种子错开）
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2;
    const y = 0.3 + rng() * 0.8;
    const rad = 0.42 - y * 0.13;
    g.add(blob(0.1 + rng() * 0.05, 0.07, 0.09, mineralM, Math.cos(a) * rad, y, Math.sin(a) * rad));
  }
  // 硫磺黄点：accent 小球点缀口缘与侧岔附近
  for (let i = 0; i < 4; i++) {
    const a = rng() * Math.PI * 2;
    g.add(blob(0.045, 0.04, 0.045, accentM, Math.cos(a) * 0.24, 1.3 + rng() * 0.12, Math.sin(a) * 0.24));
  }
  // 烟羽组 plume0：自口部向上一串半透明浅灰球，越上越大越淡，供动画呼吸浮动
  const plume = new THREE.Group();
  plume.name = 'plume0';
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const r = 0.15 + t * 0.26;
    const pm = mat(0xdfe8ec, 0.9, { transparent: true, opacity: 0.55 - t * 0.43, depthWrite: false });
    const puff = blob(r, r * 0.82, r, pm, (rng() - 0.5) * 0.16 - t * 0.1, 1.55 + i * 0.3, (rng() - 0.5) * 0.14);
    plume.add(puff);
  }
  g.add(plume);
  return g;
}

/** 船锚：杆 + 冠横木 + 双爪弯钩 + 锚环，整锚横倾倚砾石，杆身锈带 + 短链垂沙。 */
export function buildAnchor(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const bodyM = mat(p.body ?? 0x45413b, 0.6, { metalness: 0.35 });
  const darkM = mat(p.dark ?? 0x2e2a24, 0.65, { metalness: 0.3 });
  const rustM = mat(p.accent ?? 0x9a5a34, 0.8);
  const rockM = mat(0x76726a, 0.85);
  // 锚身内组：杆沿 Y 直立构建，整体再向 +X 横倾倚靠（重力感）
  const a = new THREE.Group();
  a.add(mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 12), bodyM, 0, 0.85, 0)); // 锚杆
  const stock = mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.78, 10), darkM, 0, 1.18, 0);
  stock.rotation.x = Math.PI / 2; // 锚冠横木横穿杆顶（沿 Z）
  a.add(stock);
  a.add(mesh(new THREE.TorusGeometry(0.14, 0.035, 10, 24), darkM, 0, 1.56, 0)); // 锚环
  for (const sd of [-1, 1]) {
    a.add(taperedTube(
      [[0, 0.3, 0], [sd * 0.34, 0.2, 0], [sd * 0.52, 0.24, 0], [sd * 0.6, 0.42, 0]],
      (t) => 0.055 * (1 - t * 0.72), bodyM, 24, 10,
    )); // 锚爪：自杆底弧形外展再上收收尖
    const tip = fin(0.14, 0.2, 0.045, darkM, sd * 0.62, 0.48, 0, sd * -0.35); // 爪尖扁片朝上
    tip.rotation.y = Math.PI / 2;
    a.add(tip);
  }
  // 锈皮条带：两道锈色小环绕杆身中段示意锈蚀环带
  for (const ry of [0.58, 0.98]) {
    const band = mesh(new THREE.TorusGeometry(0.072, 0.028, 8, 18), rustM, 0, ry, 0);
    band.rotation.x = Math.PI / 2;
    a.add(band);
  }
  a.rotation.z = -0.4; // 整锚横倾，杆顶倒向 +X
  a.position.set(-0.25, 0.14, 0);
  g.add(a);
  // 倚靠砾石：卡住横倾锚身的承力点（杆身下部压在其上）
  g.add(stone(0.32, 0.18, 0.26, rockM, 0.18, 0.09, 0));
  g.add(blob(0.16, 0.1, 0.14, sandM2(), -0.5, 0.05, 0.2));
  // 短链：自横倾后的锚环位置（x 约 0.32、y 约 1.45）垂落，沙面 S 弯收尾
  g.add(taperedTube(
    [[0.32, 1.42, 0], [0.5, 1.0, 0.16], [0.38, 0.5, 0.28], [0.62, 0.07, 0.4], [0.85, 0.06, 0.34]],
    () => 0.022, darkM, 36, 8,
  ));
  return g;
}
function sandM2() { return mat(0x9a8a68, 0.9); }

/** 沉没石像：半埋人头（眉脊/眼窝/鼻棱）+ 断颈 + 斜倒肩胸残段与手臂残段，藤壶与珊瑚点缀。 */
export function buildSunkenStatue(p: any = {}, opts: any = {}) {
  const rng = makeRng(opts);
  const g = new THREE.Group();
  const stoneM = mat(p.body ?? 0x8b8d84, 0.85);
  const darkM = mat(p.dark ?? 0x3a3d38, 0.8);
  const accentM = mat(p.accent ?? 0xd97b5a, 0.65);
  const barnacleM = mat(0xe8e2d4, 0.7);
  const sandM = mat(0x9a8a68, 0.9);
  g.add(blob(0.95, 0.22, 0.7, sandM, 0.1, -0.08, 0)); // 沙丘半埋残件根基
  // 人头：blob 拉长（竖长颅），整体微微前倾沉入沙中
  const head = new THREE.Group();
  head.position.set(-0.28, 0.34, 0);
  head.rotation.set(0.16, 0.1, 0.1);
  head.add(blob(0.27, 0.37, 0.26, stoneM, 0, 0.08, 0));
  // 眉脊：横贯眉部的一条粗管（limbSegment 沿 X）
  head.add(limbSegment([-0.18, 0.16, 0.21], [0.18, 0.18, 0.21], 0.042, stoneM));
  // 眼窝：两枚深色圆盘嵌进眼部
  for (const sx of [-1, 1]) {
    const eye = mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.035, 16), darkM, sx * 0.12, 0.06, 0.24);
    eye.rotation.x = Math.PI / 2;
    head.add(eye);
  }
  // 鼻梁小棱：小扁锥尖朝下立在两眼之间
  head.add(fin(0.055, 0.17, 0.05, stoneM, 0, -0.04, 0.26, Math.PI));
  // 嘴部暗缝：一条深色窄扁球示意横口
  const mouth = blob(0.1, 0.02, 0.03, darkM, 0, -0.2, 0.24);
  head.add(mouth);
  g.add(head);
  // 断颈：头部下方短柱，上端断口以深色盘收口（与颅体脱开的残截面）
  const neck = mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.24, 14), stoneM, -0.3, 0.14, 0);
  g.add(neck);
  g.add(mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 14), darkM, -0.3, 0.26, 0));
  // 肩胸残段：斜倒的半截圆柱（轴沿 X 横躺，压进沙里）+ 前胸一团石块衔接
  const torso = mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.55, 16), stoneM, 0.48, 0.2, -0.05);
  torso.rotation.z = Math.PI / 2;
  torso.rotation.y = 0.35;
  g.add(torso);
  g.add(stone(0.3, 0.24, 0.28, stoneM, 0.42, 0.26, 0.08));
  // 肩上断口盘：残段上缘一块深色圆面示意臂膀扯断处
  const stump = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.035, 14), darkM, 0.52, 0.46, 0.12);
  stump.rotation.z = 0.3;
  g.add(stump);
  // 手臂残段：limbSegment 粗管斜伸半埋沙面，末端没入沙中
  g.add(limbSegment([0.3, 0.16, 0.3], [0.78, 0.05, 0.5], 0.095, stoneM));
  g.add(stone(0.11, 0.07, 0.1, stoneM, 0.78, 0.04, 0.5));
  // 藤壶小白点：数颗贴头颅与胸面表层点缀侵蚀感
  const barnacleSpots: Array<[number, number, number]> = [
    [-0.42, 0.62, 0.14], [-0.16, 0.72, 0.12], [-0.5, 0.3, 0.1],
    [0.38, 0.36, 0.24], [0.58, 0.3, 0.2], [0.3, 0.16, 0.34],
  ];
  for (const [bx, by, bz] of barnacleSpots) {
    const r = 0.025 + rng() * 0.018;
    g.add(blob(r, r * 0.7, r, barnacleM, bx, by, bz));
  }
  // 珊瑚尖：肩胸残段上 3 根 accent 细管分枝竖起（简单示意，不引用 corals）
  for (const [sx, sz, bend] of [[-0.06, 0.0, 0.1], [0.05, 0.1, -0.08], [0.1, -0.08, 0.14]] as Array<[number, number, number]>) {
    g.add(taperedTube(
      [[0.48 + sx, 0.38, -0.05 + sz], [0.5 + sx + bend * 0.4, 0.55, -0.03 + sz], [0.52 + sx + bend, 0.68, -0.02 + sz]],
      (t) => 0.032 * (1 - t * 0.75), accentM, 14, 8,
    ));
  }
  return g;
}
