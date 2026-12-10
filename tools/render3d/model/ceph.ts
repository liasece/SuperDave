/**
 * ceph.ts — 头足（鱿鱼/章鱼）、甲壳（蟹/龙虾）、水母、海马与奇虾（Anomalocaris）。
 * 拆分自原聚合模块（2026-12-11），行为不变；细化改动直接在本文件进行。
 * 2026-12-11 全面审计整改：海马按 feature 分化（crown 默认/dwarf/lined/spiky/golden）、
 * 头足斗篷轮廓按物种拆分且尺寸随 height 参数化（s=(height??0.9)/0.9）、甲壳各节随 wide
 * 比例化（u=wide/1.6）并兑现龙虾不对称双钳与帝王蟹弯钩钳指、水母触手交替与波浪偏移；
 * 另新增 buildAnomalocaris——分节扁平身（9 节重叠节片、每节一对侧向扇鳍）、头部一对带内刺
 * 前肢与两侧大复眼、尾端三叶尾扇，根组分 body 前段与 tail 后段供左右摆动（见该函数注释）。
 */
import * as THREE from 'three';
import { mat, mesh, blob, fin, finFan, taperedTube, latheMesh, limbSegment } from './base.ts';

/* ---------- 本文件本地小工具（不改 base.ts，沿用原语口径） ---------- */

/** 把色值往黑里压一点，供伞面辐射纹等同色系深纹使用；十六进制进、整数出。 */
function shadeDeepen(color, factor) {
  const c = new THREE.Color(color);
  c.multiplyScalar(Math.max(0.05, Math.min(1, factor)));
  return c.getHex();
}

/** 阴影贴面扁球：只探出表面一点点，用来做斑点、疣点这类贴在壳面上的小凸起。 */
function wart(r, material, x, y, z, flat = 0.38) {
  const m = blob(r, r * flat, r, material, x, y, z);
  return m;
}

/** 两点之间的细锥刺：根在 a、尖指向 b，长度略短于 ab，基部埋进本体避免悬空。 */
function spikeBetween(a, b, r, material) {
  const A = new THREE.Vector3(a[0], a[1], a[2] ?? 0);
  const B = new THREE.Vector3(b[0], b[1], b[2] ?? 0);
  const dir = B.clone().sub(A);
  const len = Math.max(0.02, dir.length());
  const geo = new THREE.ConeGeometry(r, len * 1.25, 10);
  geo.translate(0, len * 0.62, 0); // 锥根落在 a 附近，只把尖端送到 b
  const m = mesh(geo, material, A.x, A.y, A.z);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/** 沿 Catmull 曲线取一点的坐标数组，供在已有管点上继续挂小部件。 */
function curvePoint(points, t) {
  const curve = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(q[0], q[1], q[2] ?? 0)));
  const c = curve.getPoint(THREE.MathUtils.clamp(t, 0, 1));
  return [c.x, c.y, c.z];
}

/** 浅色扇形蹼膜：根部一小片三角形面，连接相邻触手根部，第三点只是向外顶出一点点。 */
function webBetween(a, b, mid, material) {
  const A = new THREE.Vector3(a[0], a[1], a[2] ?? 0);
  const B = new THREE.Vector3(b[0], b[1], b[2] ?? 0);
  const M = new THREE.Vector3(mid[0], mid[1], mid[2] ?? 0);
  // 两面三角形拼同一张膜，避免单面朝向不对时从侧面看不见
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    A.x, A.y, A.z, B.x, B.y, B.z, M.x, M.y, M.z,
    B.x, B.y, B.z, A.x, A.y, A.z, M.x, M.y, M.z,
  ]), 3));
  geo.computeVertexNormals();
  return mesh(geo, material);
}

/** 头足（鱿鱼/章鱼）：Lathe 一体斗篷+头 + CatmullRom 变径管触手，触手组名 tentacles 供摆动。 */
export function buildCeph(p: any, opts: any = {}) {
  const g = new THREE.Group();
  const headM = mat(p.body);
  const tentM = mat(p.fin ?? p.body, 0.65);
  const bellyM = mat(p.belly ?? p.body, 0.6);
  const webM = mat(p.belly ?? p.fin ?? p.body, 0.7, { side: THREE.DoubleSide });
  const feature = opts.feature;
  const H = opts.height ?? 0.9;
  // 内部尺寸缩放系数：斗篷以外的一切写死尺寸（触手长径、眼球、吸盘、鳍、膜）都按它走，
  // 这样 giantsquid 的 height=1.15 是真·等比放大，而不是只把斗篷纵向拉高 15%
  const s = H / 0.9;
  // 物种识别：清单 feature 既有旧写法（squidFins/suckers/cloak）也有新写法（物种名本身），
  // 两套都认，免得清单迁移期间某只头足的专属轮廓/配件掉队
  const isSquid = feature === 'squid' || feature === 'giantsquid' || feature === 'squidFins';
  const isOctoLike = feature === 'octopus' || feature === 'vampiresquid' || feature === 'suckers' || feature === 'cloak';
  const isOctopus = feature === 'octopus' || feature === 'suckers';
  const isVampire = feature === 'vampiresquid' || feature === 'cloak';
  // 连续斗篷+头：一根 Lathe 轮廓自右侧触手入口（半径收窄）鼓到左侧圆头前端；
  // 轴转到 X 后入口在右下、头在左上，与旧拼装的构图一致但轮廓中途不断层
  const mantleGroup = new THREE.Group();
  mantleGroup.name = 'mantle'; // poseAnim 按名做喷水推进的斗篷脉冲
  mantleGroup.position.set(-0.28, 0.34, 0);
  mantleGroup.rotation.z = -0.3;
  const mantleProfileBase = [
    [0.16, -0.52], [0.3, -0.44], [0.43, -0.3], [0.5, -0.12], [0.53, 0.06],
    [0.5, 0.24], [0.41, 0.4], [0.27, 0.5], [0.12, 0.57], [0.015, 0.6],
  ];
  // 斗篷轮廓按物种分档（默认档不动）：鱿鱼拉长收尖——轴向（转到 X 后的长度向）×1.3，
  // 同时沿轴渐进收细，尖端半径压到最大半径的约 1.5%（0.008），读出长尖斗篷剪影；
  // 章鱼/吸血鬼乌贼用梨形——轴向下半段（入口侧）半径 ×1.12，下宽上圆
  let mantleProfile = mantleProfileBase;
  if (isSquid) {
    mantleProfile = mantleProfileBase.map(([r, y], idx) => {
      const axLen = y * 1.3;
      const taperEnd = Math.max(0, (idx - 4) / Math.max(1, mantleProfileBase.length - 5)); // 0（入口半）→1（尖端）
      const rr = idx === mantleProfileBase.length - 1 ? 0.008 : r * (1 - taperEnd * 0.45);
      return [rr, axLen];
    });
  } else if (isOctoLike) {
    mantleProfile = mantleProfileBase.map(([r, y]) => (y < 0.06 ? [r * 1.12, y] : [r, y]));
  }
  const mantle = latheMesh(mantleProfile, headM, 40);
  mantle.geometry.rotateZ(Math.PI / 2); // 轴向 +Y → -X：轮廓首端（斗篷入口）在右、圆头前端在左
  mantle.scale.set(1.02, H, H * 0.78);
  mantleGroup.add(mantle);
  // 斗篷口领圈：管径压到原来的 0.45 倍并改触手同色系（tentM），只剩一道浅领咬合头与触手，
  // 不再是与全身对比的橡胶救生圈；管径随 s 等比，巨型鱿鱼的领圈也按比例长
  const collar = mesh(new THREE.TorusGeometry(0.27, 0.08 * s * 0.45, 12, 28), tentM, 0.48, 0, 0);
  collar.rotation.y = Math.PI / 2;
  collar.scale.set(H * 0.78, H, 1);
  mantleGroup.add(collar);
  g.add(mantleGroup);
  // 触手：每条一根变径 Tube，根埋在斗篷口内，向右后方扇形拖开，带波浪与梢部下垂；组名与旧版一致供 poseAnim 摆动
  const tents = new THREE.Group();
  tents.name = 'tentacles';
  const n = opts.tentacles ?? 8;
  const tentPointsList: any[] = [];
  const toothM = mat(p.belly ?? 0xf2d8e0, 0.35); // 吸盘用 belly 浅色、低粗糙度，与深色触手拉开对比
  for (let i = 0; i < n; i++) {
    const spread = n === 1 ? 0 : i / (n - 1) - 0.5; // -0.5..0.5，同时作竖向扇形 spread 与前后层位
    // 长短交错加强：保留原确定性长度表（(i*37)%10），只是把映射幅度放到 0.78..1.30 倍系数，
    // 触手不再等长如意面；长度整体再乘 s（giantsquid 按 height 等比放大）
    const stagger = ((i * 37) % 10) / 9; // 同一张确定性表归一到 0..1
    const len = 1.15 * (0.78 + stagger * 0.52) * s;
    const wave = i % 2 ? 1 : -1;
    const root = [-0.2, 0.05 - Math.abs(spread) * 0.06, spread * 0.3];
    const points = [
      root,
      [root[0] + len * 0.34, root[1] - spread * 0.35 + wave * 0.04, root[2] * 1.2],
      [root[0] + len * 0.68, root[1] - spread * len * 0.42 - 0.08 - wave * 0.03, root[2] * 1.35],
      [root[0] + len, root[1] - spread * len * 0.55 - 0.2 + wave * 0.02, root[2] * 1.45],
    ];
    // 章鱼触手末端卷曲：最后两个管点加横向（z）回弯并微上挑，梢端钩回，方向按索引奇偶交错
    if (isOctopus) {
      const curlDir = i % 2 ? 1 : -1;
      points[2][2] += curlDir * 0.08 * s;
      points[3][2] += curlDir * 0.18 * s;
      points[3][1] += 0.1 * s;
    }
    tentPointsList.push(points);
    tents.add(taperedTube(points, (t) => THREE.MathUtils.lerp(0.062, 0.018, t) * s, tentM, 44, 10));
    const tip = points[3];
    tents.add(blob(0.02 * s, 0.02 * s, 0.02 * s, tentM, tip[0], tip[1], tip[2])); // 收口小球，盖住管梢开孔
    // 章鱼吸盘：沿触手下侧双列错位排 5 枚小圆盘，只在章鱼类 feature 时加；盘径名义 0.05*s、
    // 但不超管径的 0.85 倍（梢部管细时盘跟着收），z 方向 ±0.02 交错成双列，颜色走 belly 浅色拉对比
    if (isOctopus) {
      const curve = new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(q[0], q[1], q[2])));
      for (let k = 0; k < 5; k++) {
        const tt = 0.18 + k * 0.16;
        const c = curve.getPoint(tt);
        const rTube = THREE.MathUtils.lerp(0.062, 0.018, tt) * s;
        const discR = Math.min(0.05 * s, rTube * 0.85);
        const disc = mesh(
          new THREE.CylinderGeometry(discR, discR, 0.014 * s, 14),
          toothM, c.x, c.y - rTube * 0.82, c.z + (k % 2 ? 0.02 : -0.02),
        );
        disc.rotation.x = Math.PI / 2; // 圆盘面朝下侧，与触手下缘贴合
        tents.add(disc);
      }
    }
  }
  // 触手根部蹼膜：相邻触手根之间各一张浅色扇形膜，把根部连成一片
  for (let i = 0; i < n - 1; i++) {
    const a = tentPointsList[i][0];
    const b = tentPointsList[i + 1][0];
    const mid = [(a[0] + b[0]) / 2 + 0.13, (a[1] + b[1]) / 2 - 0.1, (a[2] + b[2]) / 2];
    tents.add(webBetween(a, b, mid, webM));
  }
  tents.position.set(0.04, 0, 0);
  g.add(tents);
  // 眼：两侧各一（正面那只在侧视中可见），半嵌进斗篷表面；眼睑为 body 色小球半盖眼上缘。
  // 球径与眼睑/高光随 s 等比（位置保持不变），height 调大时眼睛同步长，不留“大身体小眼睛”
  for (const sd of [-1, 1]) {
    // 吸血鬼乌贼青绿虹膜圈：外层大一圈的虹膜球先放、黑眼球后放，虹膜只从眼球后半探出一圈边
    if (isVampire) {
      g.add(blob(0.105 * s * 1.25, 0.105 * s * 1.25, 0.055 * s * 1.25, mat(0x2e8f86, 0.35), -0.505, 0.37, sd * 0.285));
    }
    g.add(blob(0.105 * s, 0.105 * s, 0.055 * s, mat(0x14181f, 0.25), -0.52, 0.37, sd * 0.3));
    g.add(blob(0.115 * s, 0.07 * s, 0.06 * s, headM, -0.52, 0.45, sd * 0.31)); // 眼睑隆起，压住眼球上半
    g.add(blob(0.035 * s, 0.035 * s, 0.025 * s, mat(0xffffff, 0.2), -0.55, 0.43, sd * 0.355));
  }
  // 斗篷背浅色斑点：小扁球贴在斗篷上侧，位置按斗篷倾斜后的表面估算，避免悬在半空
  for (let i = 0; i < 4; i++) {
    const bx = -0.32 + i * 0.19 + ((i * 17) % 10) * 0.008;
    const by = 0.62 + ((i * 23) % 10) * 0.01;
    const bz = ((i * 29) % 5 - 2) * 0.07;
    const spot = blob(0.07 - (i % 2) * 0.015, 0.02, 0.055, bellyM, bx, by, bz);
    spot.rotation.z = -0.3;
    g.add(spot);
  }
  // 鱿鱼鳍：移到斗篷尖端尾侧——按拉长后轮廓的尖端位置摆放（由轮廓末点轴长经斗篷组旋转反推到根组坐标），
  // 两鳍以根为轴向外张开约 0.5 rad（Z 向主扇角 ±(π-0.4) 定上下展开、Y 向 ±0.5 定侧向展开），尺寸 ×s
  if (isSquid) {
    const tipAxial = mantleProfile[mantleProfile.length - 1][1];
    const tipLocalX = -tipAxial * 1.02; // 几何 rotateZ(π/2) 后轴向 +Y→-X，再乘斗篷 x 向缩放 1.02
    const tipX = -0.28 + tipLocalX * Math.cos(-0.3);
    const tipY = 0.34 + tipLocalX * Math.sin(-0.3);
    for (const sd of [-1, 1]) {
      const f = finFan(0.34 * s, 0.22 * s, 0.035 * s, tentM, tipX + 0.04, tipY, sd * 0.06 * s, sd < 0 ? Math.PI - 0.4 : -(Math.PI - 0.4), 'round');
      f.rotation.y = sd * 0.5;
      f.name = sd < 0 ? 'finL' : 'finR'; // 复用脚蹼名口径：poseAnim 按名扇动（与潜水员脚蹼同规则）
      g.add(f);
    }
  }
  // 吸血鬼乌贼斗篷膜：圆锥面把触手根围住，只露触手梢；斗篷色用 p.fin。
  // 半径/高度放大到 0.42*s × 0.5*s 罩得住根部，锥缘 8 枚小棘锥（cirri）沿口圈向外后探出
  if (isVampire) {
    const cloakM = mat(p.fin ?? p.body, 0.7, { side: THREE.DoubleSide });
    const cloakR = 0.42 * s;
    const cloakH = 0.5 * s;
    const cloak = mesh(new THREE.ConeGeometry(cloakR, cloakH, 24, 1, true), cloakM, 0.08, -0.02, 0);
    cloak.rotation.z = Math.PI / 2; // 锥口朝右罩住触手根，尖端朝左贴斗篷口
    cloak.scale.set(1, 1, 1);
    g.add(cloak);
    const rimCx = 0.08 + cloakH / 2; // 锥底（口）中心在根组中的 x：局部 -Y 端经 rotation.z=π/2 转到 +X
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const base = [rimCx, -0.02 + Math.cos(a) * cloakR * 0.92, Math.sin(a) * cloakR * 0.92];
      const tipP = [base[0] + 0.05 * s, base[1] + Math.cos(a) * 0.07 * s, base[2] + Math.sin(a) * 0.07 * s];
      g.add(spikeBetween(base, tipP, 0.018 * s, cloakM));
    }
  }
  return g;
}

/** 蟹/龙虾：Lathe 分段壳（轮廓带节沟）+ Capsule 分段腿与钳；钳命名 clawL/clawR 可开合。 */
export function buildCrustacean(p: any, opts: any = {}) {
  const g = new THREE.Group();
  const shellM = mat(p.body);
  const legM = mat(p.fin ?? p.body, 0.65);
  const bellyM = mat(p.belly ?? p.body, 0.6);
  const spineM = mat(p.fin ?? p.body, 0.55);
  const feature = opts.feature;
  const wide = opts.wide ?? 1.5;
  // 内部比例系数：壳宽本身仍由 wide 决定（见下方 shell.scale），但钳/步足各节坐标与半径、
  // 眼球、疣点、刺长都按 u=wide/1.6 等比缩放，wide 调大时四肢同步变粗长、而不是只胀壳体
  const u = wide / 1.6;
  // 物种识别兼容两套 feature 写法：旧写法 spines（蟹）/rostrum（龙虾）/kingSpines（帝王蟹）与物种名本身
  const isCrab = feature === 'crab' || feature === 'spines';
  const isLobster = feature === 'lobster' || feature === 'rostrum';
  const isKing = feature === 'kingcrab' || feature === 'kingSpines';
  // 分段壳：一根 Lathe 轮廓贯通前后，半径在节界处收成浅沟（凹点 0.38/0.43/0.46），
  // 前端（-X，钳与眼一侧）收窄、后端（+X）收圆；压扁成横宽竖扁的甲壳剖面
  const shellProfile = [
    [0.02, -0.55], [0.28, -0.48], [0.42, -0.36], [0.38, -0.28], [0.47, -0.16], [0.43, -0.06],
    [0.5, 0.08], [0.46, 0.18], [0.47, 0.3], [0.4, 0.42], [0.26, 0.5], [0.02, 0.55],
  ];
  const shell = latheMesh(shellProfile, shellM, 40);
  shell.geometry.rotateZ(Math.PI / 2);
  shell.scale.set(wide * 1.05, 0.78, 1.25);
  shell.position.set(0, 0.18, 0);
  g.add(shell);
  // 节界箍带：两道贴壳环落在轮廓浅沟处把分段读出来；环半径与壳同比例，只露出环身一半的厚度
  for (const a of [-0.06, 0.18]) {
    const bandR = a < 0 ? 0.43 : 0.46;
    const band = mesh(new THREE.TorusGeometry(bandR, 0.032, 10, 36), legM, -a * wide * 1.05, 0.18, 0);
    band.rotation.y = Math.PI / 2;
    band.scale.set(1.25, 0.78, 1);
    g.add(band);
  }
  // 腹甲：壳下一只短一号的 Lathe，只从壳底缘探出浅色下腹
  const bellyProfile = [
    [0.02, -0.46], [0.3, -0.36], [0.42, -0.12], [0.44, 0.12], [0.34, 0.34], [0.02, 0.46],
  ];
  const under = latheMesh(bellyProfile, bellyM, 32);
  under.geometry.rotateZ(Math.PI / 2);
  under.scale.set(wide * 0.92, 0.52, 1.05);
  under.position.set(0.04, -0.04, 0);
  g.add(under);
  // 壳面粗糙疣点：小扁球确定性散布在上壳，沿壳顶弧面贴放，大多探在侧视图可见的上沿
  for (let i = 0; i < 12; i++) {
    const px = -wide * 0.38 + ((i * 37) % 10) * wide * 0.075;
    const pz = (((i * 19) % 7) - 3) * 0.11;
    const py = 0.18 + 0.78 * (0.5 - Math.abs(pz) * 0.38) * (1 - Math.abs(px) / (wide * 1.05) * 0.35);
    const rr = (0.035 + ((i * 13) % 10) * 0.002) * u;
    g.add(wart(rr, spineM, px, py, pz));
  }
  // 眼柄 + 眼：胶囊柄自壳前上缘探出，梢端坐眼；中途加关节球咬合
  for (const s of [-1, 1]) {
    const stalkBase = [-wide * 0.36, 0.34, s * 0.13];
    const stalkMid = [-wide * 0.415, 0.44, s * 0.158];
    const stalkTip = [-wide * 0.46, 0.52, s * 0.18];
    g.add(limbSegment(stalkBase, stalkMid, 0.035, legM));
    g.add(blob(0.042, 0.042, 0.042, legM, stalkMid[0], stalkMid[1], stalkMid[2])); // 眼柄关节球
    g.add(limbSegment(stalkMid, stalkTip, 0.03, legM));
    g.add(blob(0.07 * u, 0.07 * u, 0.07 * u, mat(0x14181f, 0.25), -wide * 0.47, 0.55, s * 0.19));
  }
  // 大钳（前端，朝左前方）：腕-掌-双指三节胶囊串接，关节处补球咬合，两指张开留口；组名不变供 poseAnim 开合摆动
  const clawM = mat(p.stripe ?? p.body);
  for (const s of [-1, 1]) {
    const claw = new THREE.Group();
    claw.name = s < 0 ? 'clawL' : 'clawR';
    claw.position.set(-wide * 0.42, 0.02, s * 0.42);
    // 钳每节坐标与半径统一乘 clawScale（=u × 物种不对称系数）：cp 把组内点坐标整体缩放，
    // 龙虾一侧 ×1.25 作碎壳钳、另一侧 ×0.8 作切割钳（真实龙虾的双螯分工），沿用现有钳组写法只改缩放
    const clawScale = u * (isLobster ? (s > 0 ? 1.25 : 0.8) : 1);
    const cp = (x: number, y: number, z: number) => [x * clawScale, y * clawScale, z * clawScale];
    claw.add(limbSegment(cp(0.14, 0, 0), cp(-0.16, 0.02, s * 0.05), 0.105 * clawScale, clawM)); // 腕节
    const wristP = cp(-0.16, 0.02, s * 0.05);
    claw.add(blob(0.115 * clawScale, 0.115 * clawScale, 0.115 * clawScale, clawM, wristP[0], wristP[1], wristP[2])); // 腕关节
    claw.add(limbSegment(cp(-0.14, 0.02, s * 0.05), cp(-0.42, 0.03, s * 0.09), 0.145 * clawScale, clawM)); // 掌节（最粗）
    if (isCrab) {
      // 蟹钳掌节加宽：掌部补一枚 z 向拉宽 1.5 倍的扁球，读出螃蟹标志性的宽掌螯
      const palmP = cp(-0.28, 0.025, s * 0.07);
      claw.add(blob(0.16 * clawScale, 0.145 * clawScale, 0.145 * clawScale * 1.5, clawM, palmP[0], palmP[1], palmP[2]));
    }
    claw.add(limbSegment(cp(-0.4, -0.01, s * 0.09), cp(-0.66, -0.07, s * 0.11), 0.062 * clawScale, clawM)); // 固定指（下）
    if (isKing) {
      // 帝王蟹钳指弯钩化：可动指分两节，第二截方向相对第一截在 XY 平面再下折 0.5 rad 钩向固定指；
      // 只改折点坐标，节点名与既有 clawL/clawR 完全不变
      const fingerA = [-0.36, 0.09, s * 0.09];
      const fingerDir = [-0.22, 0.13, s * 0.02]; // 原直指方向（到 [-0.58,0.22] 的全程）
      const midRaw = [fingerA[0] + fingerDir[0] * 0.55, fingerA[1] + fingerDir[1] * 0.55, fingerA[2] + fingerDir[2] * 0.55];
      const fold = -0.5;
      const tipRaw = [
        midRaw[0] + (fingerDir[0] * 0.45 * Math.cos(fold) - fingerDir[1] * 0.45 * Math.sin(fold)),
        midRaw[1] + (fingerDir[0] * 0.45 * Math.sin(fold) + fingerDir[1] * 0.45 * Math.cos(fold)),
        midRaw[2] + fingerDir[2] * 0.45,
      ];
      claw.add(limbSegment(cp(fingerA[0], fingerA[1], fingerA[2]), cp(midRaw[0], midRaw[1], midRaw[2]), 0.052 * clawScale, clawM)); // 可动指第一节
      claw.add(limbSegment(cp(midRaw[0], midRaw[1], midRaw[2]), cp(tipRaw[0], tipRaw[1], tipRaw[2]), 0.048 * clawScale, clawM)); // 可动指第二节（下折钩）
    } else {
      claw.add(limbSegment(cp(-0.36, 0.09, s * 0.09), cp(-0.58, 0.22, s * 0.11), 0.052 * clawScale, clawM)); // 可动指（上）
    }
    if (isKing) {
      // 钳刺放在钳组内，poseAnim 转 clawL/clawR 时刺跟着钳一起摆（坐标/半径同乘 clawScale）
      claw.add(spikeBetween(cp(-0.24, 0.13, s * 0.08), cp(-0.26, 0.27, s * 0.1), 0.04 * clawScale, spineM));
      claw.add(spikeBetween(cp(-0.4, 0.14, s * 0.09), cp(-0.43, 0.29, s * 0.11), 0.034 * clawScale, spineM));
    }
    g.add(claw);
    // 步足：两侧三对，每足髋-膝-踝-趾四节胶囊弯折，髋节埋在壳侧下缘；
    // 每足包进以髋为原点的组（名 walkL/R+i），节段坐标改相对髋，poseAnim 按名错相位摆腿成步态
    for (let i = 0; i < 3; i++) {
      const hipX = wide * (0.22 - i * 0.24);
      const hip = [hipX, -0.06, s * 0.3];
      // 髋点以下各节偏移整体乘 u（髋点本身贴壳不动、仍由 wide 定），节半径同步乘 u；
      // 偏移量 = 旧绝对坐标减髋的相对值，逐项 ×u 后与旧版在 u=1（wide=1.6）时严格重合
      const kneeR = [0.06 * u, -0.2 * u, s * 0.26 * u];
      const ankleR = [-0.1 * u, -0.4 * u, s * 0.4 * u];
      const toeR = [-0.16 * u, -0.5 * u, s * 0.46 * u];
      const legG = new THREE.Group();
      legG.name = (s < 0 ? 'walkL' : 'walkR') + i;
      legG.position.set(hip[0], hip[1], hip[2]);
      g.add(legG);
      legG.add(limbSegment([0, 0, 0], kneeR, 0.058 * u, legM));
      legG.add(blob(0.06 * u, 0.06 * u, 0.06 * u, legM, kneeR[0], kneeR[1], kneeR[2]));
      legG.add(limbSegment(kneeR, ankleR, 0.045 * u, legM));
      legG.add(limbSegment(ankleR, toeR, 0.03 * u, legM));
      // 趾节末端小钩爪：小锥自趾尖再向前下探一截（探出量与半径同乘 u）
      legG.add(spikeBetween(toeR, [toeR[0] - 0.07 * u, toeR[1] - 0.05 * u, toeR[2] + s * 0.02 * u], 0.016 * u, legM));
      // 帝王蟹节上棘列：膝与踝外侧各加一小棘（偏移与半径同乘 u）
      if (isKing) {
        legG.add(spikeBetween(kneeR, [kneeR[0] + 0.03 * u, kneeR[1] + 0.06 * u, kneeR[2] + s * 0.04 * u], 0.022 * u, spineM));
        legG.add(spikeBetween(ankleR, [ankleR[0] - 0.01 * u, ankleR[1] + 0.05 * u, ankleR[2] + s * 0.035 * u], 0.018 * u, spineM));
      }
    }
  }
  // 蟹刺：壳背一列短刺 + 眼柄间两枚大刺，刺根埋进壳面、尖朝上略向后（刺长与基半径同乘 u）
  if (isCrab) {
    for (let i = 0; i < 5; i++) {
      const sx = -wide * 0.1 + i * wide * 0.14;
      g.add(spikeBetween([sx, 0.52, 0], [sx + 0.03 * u, 0.52 + 0.12 * u, 0], 0.028 * u, spineM));
    }
    for (const s of [-1, 1]) {
      g.add(spikeBetween([-wide * 0.44, 0.42, s * 0.07], [-wide * 0.44 - 0.06 * wide * u, 0.42 + 0.16 * u, s * (0.07 + 0.03 * u)], 0.038 * u, spineM));
    }
  }
  // 帝王蟹棘列：更大的壳刺与钳刺（刺长与基半径同乘 u），步足节上棘列已在步足循环里加
  if (isKing) {
    for (let i = 0; i < 6; i++) {
      const sx = -wide * 0.22 + i * wide * 0.17;
      const szSide = (i % 2) ? 0.08 : -0.08;
      g.add(spikeBetween([sx, 0.5, szSide], [sx + 0.04 * u, 0.5 + 0.2 * u, szSide + (szSide > 0 ? 0.02 : -0.02) * u], 0.045 * u, spineM));
    }
    // 钳刺已在钳循环里放进钳组，这里只留壳刺
  }
  // 龙虾额角：壳前中央一根细长变径刺 + 尾扇五片横展，尾扇五片张角整体 ×1.35 展开得更开
  if (isLobster) {
    const rostrumPts = [[-wide * 0.5, 0.38, 0], [-wide * 0.78, 0.5, 0], [-wide * 1.05, 0.46, 0]];
    g.add(taperedTube(rostrumPts, (t) => THREE.MathUtils.lerp(0.045, 0.008, t) * u, spineM, 24, 10));
    // 尾部五片扇：中央一根扁扇 + 两侧两对 finFan，根部留在壳后端、向 +X 横展；
    // 五片共包 tailfan 组（原点在扇根），poseAnim 绕根摆尾扇
    const tailX = wide * 0.5;
    const tailG = new THREE.Group();
    tailG.name = 'tailfan';
    tailG.position.set(tailX, 0.06, 0);
    g.add(tailG);
    tailG.add(finFan(0.42, 0.3, 0.04, legM, 0, 0, 0, 0.1 * 1.35, 'round'));
    for (const s of [-1, 1]) {
      const midFan = finFan(0.38, 0.26, 0.035, legM, -0.02, s * 0.13 - 0.06, s * 0.02, s * 0.5 * 1.35, 'round');
      midFan.rotation.y = s * 0.35 * 1.35;
      tailG.add(midFan);
      const outerFan = finFan(0.34, 0.22, 0.035, legM, -0.06, s * 0.24 - 0.06, s * 0.04, s * 0.85 * 1.35, 'round');
      outerFan.rotation.y = s * 0.55 * 1.35;
      tailG.add(outerFan);
    }
  }
  // 长须（龙虾）：变径管自壳前上缘向前上方探出再微垂；每须包进以须根为原点的组供 poseAnim 摆动
  if (opts.whiskers) {
    for (const s of [-1, 1]) {
      const points = [
        [-wide * 0.4, 0.28, s * 0.1],
        [-wide * 0.72, 0.4, s * 0.2],
        [-wide * 1.02, 0.38, s * 0.28],
        [-wide * 1.22, 0.2, s * 0.33],
      ];
      const wg = new THREE.Group();
      wg.name = s < 0 ? 'whiskerL' : 'whiskerR';
      wg.position.set(points[0][0], points[0][1], points[0][2]);
      g.add(wg);
      const relPts = points.map((p) => [p[0] - points[0][0], p[1] - points[0][1], p[2] - points[0][2]]);
      wg.add(taperedTube(relPts, (t) => THREE.MathUtils.lerp(0.032, 0.01, t), legM, 36, 8));
    }
  }
  return g;
}

/** 水母：Lathe 伞盖（顶圆、缘内卷）+ 变径管触手与中央口腕（命名 bell/tentacles）。 */
export function buildJelly(p: any, opts: any = {}) {
  const g = new THREE.Group();
  const bellM = mat(p.body, 0.35, { transparent: true, opacity: 0.82, side: THREE.DoubleSide });
  const tentM = mat(p.fin ?? p.body, 0.5, { transparent: true, opacity: 0.75 });
  const bellyM = mat(p.belly ?? p.body, 0.4);
  const rayM = mat(shadeDeepen(p.fin ?? p.body, 0.78), 0.5, { transparent: true, opacity: 0.85 });
  const ruffleM = mat(p.belly ?? p.body, 0.55, { transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  const feature = opts.feature;
  // 伞盖：一根 Lathe 轮廓从顶心鼓到伞缘再内卷收口，双面渲染避免从下方看时背壁缺面；
  // poseAnim 按名把 bell 的 scale.y 直接写成 0.8 基准脉动，所以基准缩放放在组上、满高轮廓建在组内
  const bell = new THREE.Group();
  bell.name = 'bell';
  bell.position.set(0, 0.3, 0);
  bell.scale.set(1, 0.8, 1);
  const bellProfile = [
    [0.015, 0.52], [0.2, 0.5], [0.36, 0.44], [0.49, 0.34], [0.58, 0.2],
    [0.63, 0.06], [0.64, -0.05], [0.6, -0.11], [0.52, -0.13],
  ];
  const umbrella = latheMesh(bellProfile, bellM, 44);
  umbrella.scale.set(1, 1, 0.82);
  bell.add(umbrella);
  bell.add(blob(0.36, 0.24, 0.29, bellyM, 0, 0.1, 0)); // 伞内脏团，随伞一起脉动
  // 伞面辐射纹：六条细管自伞顶向缘走，颜色略深，贴着轮廓外侧
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.35;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const top = [dx * 0.16, 0.49, dz * 0.13];
    const mid = [dx * 0.47, 0.33, dz * 0.385];
    const edge = [dx * 0.63, 0.0, dz * 0.52];
    bell.add(taperedTube([top, mid, edge], () => 0.012, rayM, 20, 6));
  }
  // jellyRim 波浪缘：十四枚小球沿椭圆排布，探出伞缘外侧；半径整体 ×1.2 且大小交替（奇偶环×1.15/0.85）
  if (feature === 'jellyRim') {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const rimScale = (i % 2 ? 1.15 : 0.85) * 1.2;
      bell.add(blob(0.055 * rimScale, 0.045 * rimScale, 0.055 * rimScale, ruffleM, Math.cos(a) * 0.65, -0.06, Math.sin(a) * 0.535));
    }
  }
  g.add(bell);
  // 缘触手：每根一根变径 Tube 自伞缘下垂，根粗梢细、左右微摆；组名 tentacles 供 poseAnim 摆动
  const tents = new THREE.Group();
  tents.name = 'tentacles';
  const n = opts.tentacles ?? 7;
  for (let i = 0; i < n; i++) {
    const spread = n === 1 ? 0 : i / (n - 1) - 0.5;
    // 长短交替：确定性基础长再按索引奇偶乘 0.85/1.15，相邻触手错落成帘
    const len = (0.85 + ((i * 29) % 10) / 10 * 0.45) * (i % 2 ? 1.15 : 0.85);
    const x = spread * 0.95;
    const z = ((i * 13) % 5 - 2) * 0.09 * Math.max(0.3, 1 - Math.abs(spread) * 1.2); // 越靠缘的触手 z 越收进伞缘椭圆
    const sway = (i % 2 ? 1 : -1) * 0.05;
    // 横向波浪：管点加幅度 0.03 的正弦偏移，相位按触手索引 i 确定性错开（不用随机数），
    // 中间两点反相、梢点再半相，整根触手呈柔和 S 弯而非直线下垂
    const waveX = (seg) => Math.sin(seg * 1.9 + i * 1.37) * 0.03;
    const waveZ = (seg) => Math.cos(seg * 1.6 + i * 0.91) * 0.03;
    const points = [
      [x, 0.02, z],
      [x + sway + waveX(1), -len * 0.35, z * 1.1 + waveZ(1)],
      [x - sway * 0.7 + waveX(2), -len * 0.7, z * 1.15 + waveZ(2)],
      [x + sway * 0.4 + waveX(3), -len, z * 1.2 + waveZ(3)],
    ];
    tents.add(taperedTube(points, (t) => THREE.MathUtils.lerp(0.034, 0.011, t), tentM, 40, 8));
    const tip = points[3];
    tents.add(blob(0.013, 0.013, 0.013, tentM, tip[0], tip[1], tip[2]));
  }
  // 中央口腕：三条粗短管束在伞下正中垂着，比缘触手短而粗；上半段各加一圈荷叶边小扇。
  // 整体 ×1.3：管点坐标（长度与横向间距）、管径与荷叶边扇同乘 1.3，在伞下读成更醒目的中央束
  for (let k = -1; k <= 1; k++) {
    const len = (0.55 - Math.abs(k) * 0.06) * 1.3;
    const points = [
      [k * 0.11 * 1.3, 0.06, k * 0.03 * 1.3],
      [k * 0.14 * 1.3, -len * 0.4, 0],
      [k * 0.09 * 1.3, -len * 0.75, k * 0.02 * 1.3],
      [k * 0.12 * 1.3, -len, 0],
    ];
    tents.add(taperedTube(points, (t) => THREE.MathUtils.lerp(0.065, 0.028, t) * 1.3, tentM, 32, 10));
    const tip = points[3];
    tents.add(blob(0.03 * 1.3, 0.03 * 1.3, 0.03 * 1.3, tentM, tip[0], tip[1], tip[2]));
    const cuff = curvePoint(points, 0.45);
    const frill = finFan(0.16 * 1.3, 0.09 * 1.3, 0.018 * 1.3, ruffleM, cuff[0], cuff[1], cuff[2], k * 0.4, 'round');
    frill.rotation.y = k * 0.6;
    tents.add(frill);
  }
  tents.position.set(0, 0.16, 0);
  g.add(tents);
  return g;
}

/** 海马：TubeGeometry 沿 S 曲线一气呵成的连续躯干 + Lathe 头（保留 dorsal 背鳍扇动组名）。
 * 按 opts.feature 分化物种（清单侧写入，缺省 crown 与旧版逐行为一致）：
 * crown 角冠三叉刺（五只共用基线的地方）；dwarf 压扁加宽体、短粗吻、角冠改肉瘤疣；
 * lined 拉长颈段并把环带做成深浅交替竖纹；spiky 每道环带背侧加棘锥且背棘放大；
 * golden 环带加粗、背鳍与角冠同步放大作稀有款。 */
export function buildSeahorse(p: any, opts: any = {}) {
  const g = new THREE.Group();
  const bodyM = mat(p.body);
  const finM = mat(p.fin ?? p.body, 0.6);
  const ringM = mat(shadeDeepen(p.fin ?? p.body, 0.85), 0.6);
  // lined 的深环：fin 派生色基础上再 shade ×0.72，与浅环交替走出竖纹感
  const ringDeepM = mat(shadeDeepen(p.fin ?? p.body, 0.85 * 0.72), 0.6);
  const hf = opts.feature ?? 'crown';
  // 整体缩放组合：躯干+头+鳍都进这一组，opts.scale 只在这里生效
  const all = new THREE.Group();
  const s = opts.scale ?? 1;
  all.scale.set(s, s, s);
  g.add(all);
  // 连续躯干：一条变径 TubeGeometry 沿 S 曲线走完全程——颈顶埋进头下，腹部前凸下沉，尾巴向右上卷收。
  // 半径由锚点表沿弧长平滑插值（颈 0.125 → 腹 0.205 → 尾梢 0.034），整根管子无球链节缝
  const spineBase = [
    [-0.4, 0.36, 0], [-0.35, 0.22, 0], [-0.29, 0.04, 0], [-0.27, -0.14, 0],
    [-0.17, -0.3, 0], [0, -0.4, 0], [0.18, -0.41, 0], [0.31, -0.33, 0], [0.38, -0.2, 0], [0.37, -0.06, 0],
  ];
  // spine 点列按 feature 调整（只在写死常量区复制调整，默认 crown 路径逐点不变）：
  // dwarf 整体压扁加宽（x ×1.06、y ×0.92）；lined 只拉长头与腹之间的颈段点（前 4 点 y ×1.18，头组同步上移见下）
  const spine = spineBase.map((q, idx) => {
    let [qx, qy, qz] = q;
    if (hf === 'dwarf') { qx *= 1.06; qy *= 0.92; }
    if (hf === 'lined' && idx < 4) { qy *= 1.18; }
    return [qx, qy, qz];
  });
  const radiusAnchors = [[0, 0.125], [0.22, 0.16], [0.48, 0.205], [0.72, 0.14], [0.9, 0.07], [1, 0.034]];
  const radiusAt = (t) => {
    for (let i = 1; i < radiusAnchors.length; i++) {
      if (t <= radiusAnchors[i][0]) {
        const [t0, r0] = radiusAnchors[i - 1];
        const [t1, r1] = radiusAnchors[i];
        const s = (t - t0) / Math.max(1e-6, t1 - t0);
        return r0 + (r1 - r0) * s * s * (3 - 2 * s);
      }
    }
    return radiusAnchors[radiusAnchors.length - 1][1];
  };
  const trunk = taperedTube(spine, radiusAt, bodyM, 96, 16);
  trunk.scale.set(1, 1, 0.82); // 海马躯干侧扁：只压深向，不动 S 曲线平面形状
  all.add(trunk);
  // 躯干环带节纹：沿锚点在四五处放扁环，环面垂直于曲线切线、半径略小于管径嵌入半身
  const spineCurve = new THREE.CatmullRomCurve3(spine.map((q) => new THREE.Vector3(q[0], q[1], q[2] ?? 0)));
  for (const tt of [0.16, 0.34, 0.52, 0.68, 0.84]) {
    const c = spineCurve.getPoint(tt);
    const tan = spineCurve.getTangent(tt);
    const r = Math.max(0.03, radiusAt(tt) * 0.92);
    const ring = mesh(new THREE.TorusGeometry(r, 0.018, 10, 24), ringM, c.x, c.y, c.z);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan);
    ring.scale.set(1, 1, 0.82);
    all.add(ring);
  }
  const tailTip = spine[spine.length - 1];
  all.add(blob(0.04, 0.04, 0.033, bodyM, tailTip[0], tailTip[1], 0)); // 卷尾梢收口球
  // 背棘三枚：顺躯干凸缘外侧立起，基部埋进管壁、梢端探出（角度按指向外法线取 rz）
  for (const [x, y, rz] of [[-0.15, 0.22, -1.1], [-0.01, -0.22, -1.35], [0.46, -0.18, -1.35]]) {
    all.add(fin(0.07, 0.16, 0.05, finM, x, y, 0, rz));
  }
  // 头：Lathe 一体头，自颈后（右）鼓到吻前（左），轴转到 X 后头朝左；颈管顶端正埋进头下缘咬合
  const headGroup = new THREE.Group();
  headGroup.name = 'head'; // poseAnim 按名让海马头随背鳍节拍轻点
  headGroup.position.set(-0.42, 0.42, 0);
  headGroup.rotation.z = 0.12;
  const headProfile = [
    [0.1, -0.22], [0.16, -0.14], [0.19, -0.02], [0.185, 0.1], [0.15, 0.2], [0.09, 0.27], [0.05, 0.31],
  ];
  const head = latheMesh(headProfile, bodyM, 36);
  head.geometry.rotateZ(Math.PI / 2);
  head.scale.set(1, 0.95, 0.8);
  headGroup.add(head);
  // 管状嘴：前探细管（根粗梢细）+ 口唇环，朝左与旧版一致
  const snout = mesh(new THREE.CylinderGeometry(0.042, 0.062, 0.32, 14), bodyM, -0.4, 0, 0);
  snout.rotation.z = Math.PI / 2; // 与 fishBody 同口径：+Y 转到 -X，细端（radiusTop）朝左尖
  headGroup.add(snout);
  const lip = mesh(new THREE.TorusGeometry(0.045, 0.016, 10, 18), finM, -0.555, 0, 0);
  lip.rotation.y = Math.PI / 2;
  headGroup.add(lip);
  // 头吻管横纹：两道细环贴在吻管上
  for (const [rx, rr] of [[-0.34, 0.052], [-0.47, 0.046]]) {
    const stripe = mesh(new THREE.TorusGeometry(rr, 0.009, 8, 16), ringM, rx, 0, 0);
    stripe.rotation.y = Math.PI / 2;
    headGroup.add(stripe);
  }
  // 角冠：头顶三刺加长分叉感，主刺旁各跟一枚短小分叉刺
  for (let i = 0; i < 3; i++) {
    const cx = -0.08 + i * 0.09;
    const rz = 0.25 - i * 0.2;
    headGroup.add(fin(0.07, 0.22, 0.06, finM, cx, 0.22, 0, rz));
    headGroup.add(fin(0.045, 0.12, 0.045, finM, cx + 0.045, 0.18, 0, rz - 0.45));
  }
  // 颊刺一枚：头侧后方小刺，左右各一的取一侧可见的那只即可，两侧都放保持对称
  for (const sd of [-1, 1]) {
    headGroup.add(spikeBetween([0.08, 0.02, sd * 0.1], [0.16, 0.09, sd * 0.16], 0.02, finM));
  }
  // 眼：两侧各一，半嵌进头侧面
  for (const sd of [-1, 1]) {
    headGroup.add(blob(0.055, 0.055, 0.035, mat(0x14181f, 0.25), -0.12, 0.06, sd * 0.135));
  }
  all.add(headGroup);
  // 背鳍：中背一片扇形，根部留在组原点、鳍面向后上方展开；组名 dorsal，poseAnim 转 rotation.y 扇动
  const dorsal = new THREE.Group();
  dorsal.name = 'dorsal';
  dorsal.position.set(-0.2, -0.02, 0);
  dorsal.add(finFan(0.38, 0.27, 0.05, finM, 0.06, 0.08, 0, 0.55, 'round'));
  all.add(dorsal);
  return g;
}

/** 巨奇虾（奇虾）：分节扁平躯干 + 两侧扇鳍 + 头部双前肢与大复眼，头部朝左（-X）与鱼类口径一致。
 * 九节重叠节片深浅交替，避免单一拉长体读成普通大虫；每节一对侧向扇鳍随节收放，是奇虾最显眼的轮廓；
 * 前肢带内刺是奇虾与鲨鱼拉开识别的第二标志，刺沿内侧四枚排布；尾端三叶扇放在 tail 组内随摆动扫水，
 * 根组只分 body 前段与 tail 后段两组（接线位置在 x=0.35 分节处），扇鳍本身不再另做动画以免与尾摆打架。 */
export function buildAnomalocaris(p: any, opts: any = {}) {
  const g = new THREE.Group();
  const bodyM = mat(p.body, 0.45);
  const darkM = mat(shadeDeepen(p.body, 0.7), 0.55);
  const finM = mat(p.fin ?? shadeDeepen(p.body, 0.82), 0.5, { side: THREE.DoubleSide });
  const eyeM = mat(0x10131a, 0.25);
  const hiM = mat(0xf4f8fb, 0.35);
  const spineM = mat(p.belly ?? 0xe8eef2, 0.5);
  const body = new THREE.Group();
  body.name = 'body';
  const tail = new THREE.Group();
  tail.name = 'tail';
  tail.position.set(0.35, 0, 0); // 尾摆枢轴：此后三节与尾扇的局部坐标都相对此点
  const taper = [0.72, 0.9, 1, 1, 0.98, 0.94, 0.88, 0.78, 0.64];
  for (let i = 0; i < 9; i++) {
    const wx = -0.95 + i * 0.225;
    const t = taper[i];
    const host = i >= 6 ? tail : body;
    const lx = i >= 6 ? wx - 0.35 : wx;
    host.add(blob(0.17, 0.08 * t, 0.17 * t, i % 2 ? darkM : bodyM, lx, 0, 0));
    for (const sd of [-1, 1]) {
      const fan = finFan(0.2 * t, 0.13 * t, 0.018, finM, lx, -0.01, sd * 0.13 * t, 0, 'round');
      fan.rotation.x = sd * 1.15; // 扇面向外侧倾成水平侧鳍：根贴节侧、扇面朝外展开
      host.add(fan);
    }
  }
  // 头：扁圆头接在第一节之前，大复眼带眼柄与高光点，两侧对称
  body.add(blob(0.2, 0.09, 0.17, bodyM, -1.12, 0, 0));
  for (const sd of [-1, 1]) {
    body.add(blob(0.05, 0.045, 0.05, darkM, -1.14, 0.045, sd * 0.13));
    body.add(blob(0.062, 0.055, 0.045, eyeM, -1.15, 0.06, sd * 0.165));
    body.add(blob(0.018, 0.018, 0.012, hiM, -1.18, 0.09, sd * 0.19));
  }
  // 口器：头部前端下方一枚暗色小口，体量小到只在侧面读出轮廓缺口
  body.add(blob(0.055, 0.032, 0.07, darkM, -1.26, -0.055, 0));
  // 前肢：自头前下方向前探出再向内弯钩，内侧四枚浅色刺沿肢体排布（奇虾的头号识别点）
  for (const sd of [-1, 1]) {
    const pts = [[-1.24, -0.03, sd * 0.1], [-1.42, -0.09, sd * 0.13], [-1.54, -0.07, sd * 0.1], [-1.56, -0.01, sd * 0.05]];
    body.add(taperedTube(pts, (t) => THREE.MathUtils.lerp(0.035, 0.016, t), darkM, 24, 8));
    for (let k = 0; k < 4; k++) {
      const base = curvePoint(pts, 0.22 + k * 0.2);
      body.add(spikeBetween(base, [base[0] - 0.035, base[1] + 0.01, base[2] - sd * 0.055], 0.011, spineM));
    }
  }
  // 尾扇：中央平叶加两侧斜叶，全部在 tail 组内，摆动时整扇扫水保住三叶轮廓
  tail.add(blob(0.17, 0.02, 0.085, finM, 0.72, 0, 0));
  for (const sd of [-1, 1]) {
    const lobe = blob(0.15, 0.018, 0.075, finM, 0.68, 0, sd * 0.1);
    lobe.rotation.y = sd * 0.55;
    tail.add(lobe);
  }
  g.add(body);
  g.add(tail);
  const s = opts.scale ?? 1;
  if (s !== 1) g.scale.setScalar(s);
  return g;
}
