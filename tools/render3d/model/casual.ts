/**
 * casual.ts — 日常便装戴夫（侧视散步、面朝左 -X），按原作日常装重做（2026-12-11）：
 * 浅蓝绿开襟短袖衬衫（领口敞开露一小块胸口皮肤）、深藏青短裤（裤管到膝上），
 * 下半小腿裸露、深棕平底两带凉鞋露脚趾，宽边麦秆帽、山羊胡，远侧左腕一块黑表。
 * 旧版的太阳镜、纸袋（鱼/瓶/塞）、胸袋、袖口罗纹、草绿长裤与白色运动鞋全部删除，
 * 因为它们在原作日常装里没有依据，且旧 opts.bag / opts.sunglasses 开关随之取消。
 * 骨架与 walk.ts 统一：地面 GROUND_Y=-0.92，髋点 (0,-0.10,±0.12)，肩点 z=±torsoR*0.85，
 * 躯干 lean 0.06、中心 (0,0.14)，头中心 (-0.06,0.64)，帽顶由麦秆帽决定。
 * 按名驱动的节点为 armL/armR、legL/legR、kneeL/kneeR、ankleL/ankleR、
 * walkTorso、head（近侧 +Z 为 R），这些组初始旋转保持为零：腿与手臂
 * 几何已中性化，stand 与行走共用同一套直立腿、中性垂臂，行走摆动
 * 与摆臂全部由姿态层按名增量驱动，不再把步态烘进组内几何。
 */
import * as THREE from 'three';
import { mat, mesh, blob, fin, taperedTube, limbSegment } from './base.ts';
import { buildHand, buildHeadGroup, buildTorso, darkenHex, lerp3, resolveProfile } from './character.ts';

/**
 * 低冠宽檐麦秆帽（日常戴夫专用，挂到头部组上、与头组同原点）。
 *
 * 为什么不复用 character.ts 的 buildStrawHat：那套帽冠是直筒高冠
 * （CylinderGeometry(0.165, 0.19, 高 0.11)）加厚檐圆盘，实测像一只
 * 灰瓦罐扣在头顶（2026-12-11 截图），冠太高太直、檐太厚。本套按原作改走：
 *  - 帽冠低矮：Lathe 剖面自帽檐面（r 0.185）直筒收到 r 0.17，再以弧顶
 *    收成圆角穹顶，总高仅约 0.085*hh，比旧冠低约四分之一且顶圆角，
 *    不再是罐形；
 *  - 帽檐薄而微下翻：Lathe 两点翻边（r 0.30 平 → r 0.315 略下倾
 *    -0.012*hh），整檐厚 0.012*hh，半径 0.315*hw（宽檐读数），
 *    外缘略下垂，不再是厚盘；
 *  - 帽带保持：环面压在冠脚（r 0.188*hw）一圈，灰褐色，与旧帽同色。
 * 帽组原点与头组原点重合（头中心），Y 与 buildHeadGroup 内 straw
 * 帽同高（檐面 0.135*hh），与 hairStyle='short' 发盖同挂：
 * 冠脚半径 0.185*hw 压进发盖外侧（发盖放大 1.055 倍后冠脚段约
 * 0.206*hw），配合帽带环面（0.188+0.016）把发盖边缘收在帽下。
 */
function buildWideBrimHat(profile: any, hatM: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const hw = profile.headW, hh = profile.headH, hd = profile.headD;
  const brimY = 0.135 * hh;
  const rimDrop = 0.012 * hh;

  /* 帽檐：Lathe 薄片（单面外翻边）。剖面自内（冠脚 r 0.185）平展到
   * r 0.30，再两点下翻到 r 0.315、垂 -0.012*hh；材质给 DoubleSide，
   * 侧视下翻边读得出檐的厚度与下倾，避免旧厚盘的罐沿读数。 */
  const brimM = hatM.clone();
  (brimM as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const brim = mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.185 * hw, brimY),
    new THREE.Vector2(0.30 * hw, brimY),
    new THREE.Vector2(0.315 * hw, brimY - rimDrop),
  ], 40), brimM);
  brim.scale.set(1, 1, hd / Math.max(hw, 1e-6)); // 前后（局部 Z）按 headD 收放，与冠脚截面成椭圆
  g.add(brim);

  /* 帽冠：Lathe 低矮圆筒 + 弧顶。直筒段 r 0.185→0.17、高约 0.045*hh，
   * 弧顶三段收成圆角穹顶；总高约 0.085*hh，压在发盖上沿、檐面
   * 之上留一截短冠，不再是瓦罐直壁。 */
  const crownY = brimY;
  const crown = mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.185 * hw, crownY),
    new THREE.Vector2(0.18 * hw, crownY + 0.03 * hh),
    new THREE.Vector2(0.17 * hw, crownY + 0.055 * hh),
    new THREE.Vector2(0.135 * hw, crownY + 0.075 * hh),
    new THREE.Vector2(0.08 * hw, crownY + 0.088 * hh),
    new THREE.Vector2(0.012 * hw, crownY + 0.092 * hh),
  ], 40), hatM);
  crown.scale.set(1, 1, hd / Math.max(hw, 1e-6));
  g.add(crown);

  /* 帽带：冠脚一圈灰褐环面（与旧 buildStrawHat 同位置同色）。 */
  const band = mesh(new THREE.TorusGeometry(0.188 * hw, 0.016 * hh, 8, 36),
    mat(0x6b5a48, 0.8), 0, brimY + 0.012 * hh, 0);
  band.rotation.x = Math.PI / 2;
  g.add(band);

  return g;
}

/** 环面套在 ab 方向上（袖口环、裤脚环、腕表带共用）：环面法线对齐肢体走向才贴得住。 */
function ringOnSegment(a: number[], b: number[], at: number[], radius: number, tube: number, material: THREE.Material) {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
  const r = mesh(new THREE.TorusGeometry(radius, tube, 10, 28), material);
  r.position.set(at[0], at[1], at[2]);
  r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  return r;
}

export function buildCasualWalk(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const profile = resolveProfile(p, opts, 'dave');

  const skinHex = profile.skin;
  const hairHex = profile.hair;
  const shirtHex = p.shirt ?? 0x9fbfc4; // 浅蓝绿开襟短袖，原作日常装主色
  const pantsHex = p.pants ?? 0x243447; // 深藏青短裤
  const shoeHex = p.shoe ?? 0x5c4030;   // 深棕凉鞋
  const hatHex = p.hat ?? 0xc8bfa8;     // 麦秆帽帽面（帽带灰褐色由 buildStrawHat 给定）

  const skin = mat(skinHex, 0.6);
  const skinFar = mat(darkenHex(skinHex, 0.72), 0.65);   // 远侧肢体压暗一阶
  const shirt = mat(shirtHex, 0.75);
  const shirtFar = mat(darkenHex(shirtHex, 0.62), 0.8);   // 远侧袖与躯干远侧面压暗
  const shirtCuffNear = mat(darkenHex(shirtHex, 0.74), 0.75); // 袖口环：比衬衫深一阶
  const shirtCuffFar = mat(darkenHex(shirtHex, 0.62 * 0.74), 0.8);
  const lapelNear = mat(darkenHex(shirtHex, 0.8), 0.75);
  const lapelFar = mat(darkenHex(shirtHex, 0.5), 0.8);
  const pants = mat(pantsHex, 0.8);
  const pantsFar = mat(darkenHex(pantsHex, 0.62), 0.85);
  const pantsHemNear = mat(darkenHex(pantsHex, 0.78), 0.8); // 裤脚环：比短裤深一阶
  const pantsHemFar = mat(darkenHex(pantsHex, 0.62 * 0.78), 0.85);
  const beltM = mat(0x5a3d27, 0.65);
  const metal = mat(0xb9c4d4, 0.35);
  const watchM = mat(0x1d1d20, 0.45);

  /* ---------- 躯干坐标工具：中心 (0,0.14)、微前倾 lean 0.06，宽边帽骨架与 walk.ts 同口径 ---------- */
  const LEAN = 0.06;
  const TORSO_C = new THREE.Vector3(0, 0.14, 0);
  const torsoAxis = new THREE.Vector3(-Math.sin(LEAN), Math.cos(LEAN), 0);
  const frontDir = new THREE.Vector3(-Math.cos(LEAN), -Math.sin(LEAN), 0);
  const torsoPoint = (axial: number, front: number, z = 0): number[] => [
    TORSO_C.x + torsoAxis.x * axial + frontDir.x * front,
    TORSO_C.y + torsoAxis.y * axial + frontDir.y * front,
    z,
  ];

  /* ---------- 衬衫躯干：同一色胶囊加腹前凸出，沿用档案 belly 且不收腰，宽松开襟衬衫的松垮感由此而来 ---------- */
  const torsoG = buildTorso(profile, shirt, shirt, 'side');
  torsoG.name = 'walkTorso'; // 契约节点名：姿态层按名驱动躯干
  torsoG.position.copy(TORSO_C);
  torsoG.rotation.z = LEAN;
  g.add(torsoG);

  /* 领口 V：皮肤扁三角贴在 -X 前缘，自领口向下探 0.16。
   * 胶囊上端是半球帽，越往上表面越向内收，所以三角轴线比躯干轴多倾约 0.21 弧度，
   * 让尖端与基底都切进衬衫前表面、只露被切出的那一小块皮肤，不会整片浮在胸前。 */
  const vCenter = torsoPoint(0.28, 0.278, 0);
  g.add(fin(0.045, 0.17, 0.14, skin, vCenter[0], vCenter[1], vCenter[2], Math.PI - 0.21));
  /* 两片翻领：贴 V 口两侧的小扁盒，绕 X 向外翻、绕 Z 沿 V 边斜垂，近侧一片在侧视里最显眼。 */
  for (const s of [-1, 1]) {
    const at = torsoPoint(0.31, 0.265, s * 0.075);
    const lapel = mesh(new THREE.BoxGeometry(0.04, 0.14, 0.055), s > 0 ? lapelNear : lapelFar, at[0], at[1], at[2]);
    lapel.rotation.set(s * 0.35, 0, LEAN - 0.2);
    g.add(lapel);
  }

  /* ---------- 短裤腰块与腰带：腰块下探到衬衫胶囊下缘之外才露得出裤腰，腰带环压在宽窄相接处 ---------- */
  const waistAt = torsoPoint(-0.38, 0.01, 0);
  const waist = blob(0.24, 0.18, 0.19, pants, waistAt[0], waistAt[1], waistAt[2]);
  waist.rotation.z = LEAN;
  g.add(waist);
  // 腰带：沿截面圆周采样的贴面管线（不是整圈圆环）。整圈环只按截面缩放后整体
  // 前移，肚腩在腰带高度最大时前弧会被顶出衣面、后弧陷进背里（2026-12-11
  // 侧视截图实测腰带穿模）。改为逐点按朝向份量推出 belly*band*facing^1.35
  //（与 buildTorso 顶点变形同公式），带子随肚弧走。
  const beltAxialC = -0.26;
  const bellyWidthC = profile.torsoLen * 0.62 + profile.torsoR * 0.7;
  const bellyBandC = (() => {
    const dy = (beltAxialC + profile.bellyDrop) / bellyWidthC;
    return Math.exp(-dy * dy);
  })();
  const beltPts: number[][] = [];
  {
    const ex = profile.torsoR * 0.99 * profile.torsoW;
    const ez = profile.torsoR * 0.99 * profile.torsoD;
    const band = profile.belly > 0.005 ? bellyBandC : 0;
    const N = 20;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      const dirF = Math.sin(a);
      const dirZ = Math.cos(a);
      const facing = Math.max(0, dirF);
      const push = profile.belly * band * Math.pow(facing, 1.35);
      beltPts.push(torsoPoint(beltAxialC, dirF * ex + push * dirF, dirZ * ez));
    }
    beltPts.push(beltPts[0].slice());
  }
  g.add(taperedTube(beltPts, () => 0.032, beltM, 64, 10));
  const beltSurfaceAtZ0 = profile.torsoR * 0.99 * profile.torsoW
    + (profile.belly > 0.005 ? profile.belly * bellyBandC : 0);
  const buckleAt = torsoPoint(-0.26, beltSurfaceAtZ0 + 0.01, 0);
  const buckle = mesh(new THREE.BoxGeometry(0.03, 0.075, 0.095), metal, buckleAt[0], buckleAt[1], buckleAt[2]);
  buckle.rotation.z = LEAN;
  g.add(buckle);

  /* ---------- 头：共用头部构建，侧面绕 Y 转 -90° 使脸朝 -X；宽边麦秆帽自制（见下方 buildWideBrimHat）。
   * 不走 character.ts 的 buildStrawHat：那套帽冠为直筒高冠（Cylinder 高 0.11）
   * 加厚檐盘，实测像灰瓦罐扣在头顶（2026-12-11 截图）。故以 hat='none' 建头
   * （发盖随之出现，与主控修好的发际线截断同口径），再把低冠宽檐薄边帽组
   * 挂到头组上（同原点、随头组一起转 -90°），位置与头壳完全对齐。 ---------- */
  const headG = buildHeadGroup(profile, {
    hat: 'none',
    skinMat: skin,
    hairMat: mat(hairHex, 0.75),
  });
  headG.name = 'head'; // 契约节点名：姿态层按名驱动头部
  headG.rotation.y = -Math.PI / 2;
  headG.position.set(-0.06, 0.64, 0);
  headG.add(buildWideBrimHat(profile, mat(hatHex, 0.85)));
  g.add(headG);

  /* ---------- 腿：髋组 (0,-0.10,±0.12) → kneeL/kneeR（膝点）→ ankleL/ankleR（踝点）。
   * 中性直立腿几何：stand 与行走共用同一套坐标，不再按 near/stand 分叉步态，
   * far/near 只保留材质深浅差异，行走摆动全部由姿态层按名驱动。
   * 膝点相对髋 [0,-0.38,0]，踝点相对髋 [0,-0.68,0]；短裤只盖大腿到膝上
   * （82% 处收口加深一阶环），其余大腿末端、小腿与脚全部是皮肤。
   * 落点不变：髋 y=-0.10 + 踝相对 -0.68 = -0.78，再向下 0.14 （凉鞋底边距踝）
   * 正好踩到 GROUND_Y=-0.92。 ---------- */
  const GROUND_Y = -0.92;
  for (const s of [-1, 1]) {
    const hip = new THREE.Group();
    hip.name = s < 0 ? 'legL' : 'legR';
    hip.position.set(0, -0.1, s * 0.12);
    const near = s > 0;
    const pantsM = near ? pants : pantsFar;
    const hemM = near ? pantsHemNear : pantsHemFar;
    const legSkinM = near ? skin : skinFar;
    const kneeRel: number[] = [0, -0.38, 0]; // 膝点相对髋；踝点相对髋为 [0,-0.68,0]（下方膝组/踝组定位即由此派生，不再单声明）
    const pantsEnd = lerp3([0, 0, 0], kneeRel, 0.82); // 裤脚收口点：膝点再上方一截，读作短裤而非长裤卷边（按新中性膝点算）
    hip.add(limbSegment([0, 0, 0], pantsEnd, profile.thighR + 0.012, pantsM)); // 短裤大腿：比裸腿粗一圈的裤管
    hip.add(ringOnSegment([0, 0, 0], kneeRel, pantsEnd, profile.thighR + 0.014, 0.014, hemM)); // 裤脚环
    hip.add(limbSegment(pantsEnd, kneeRel, profile.thighR * 0.88, legSkinM)); // 露出的大腿末端
    hip.add(blob(0.085, 0.085, 0.085, legSkinM, kneeRel[0], kneeRel[1], kneeRel[2])); // 膝球（随髋组，位置即膝点）
    // 膝组：定位膝点，放小腿段（膝点→踝点，腿长 -0.68-(-0.38)=-0.30）与踝球，再挂踝组。
    const kneeGroup = new THREE.Group();
    kneeGroup.name = s < 0 ? 'kneeL' : 'kneeR';
    kneeGroup.position.set(kneeRel[0], kneeRel[1], kneeRel[2]);
    kneeGroup.add(limbSegment([0, 0, 0], [0, -0.30, 0], profile.calfR, legSkinM)); // 裸小腿
    kneeGroup.add(blob(0.06, 0.06, 0.06, legSkinM, 0, -0.30, 0)); // 踝球（小腿末端）
    hip.add(kneeGroup);

    /* 凉鞋（踝为跟、脚趾朝 -X）：深棕平底扁盒压在最下（底边距踝 -0.14 即地面线），
     * 皮肤脚掌扁椭球坐在底上并露出鞋头一截，两根横带管弧跨脚面，远侧整组压暗一阶。
     * 原 footG 挂在髋组定位 ankleRel，现直接改名 ankleGroup 定位踝点
     * [0,-0.30,0]（相对 kneeGroup）、子件相对踝的坐标原样不动，避免多套一层。 */
    const shoeM = near ? mat(shoeHex, 0.65) : mat(darkenHex(shoeHex, 0.72), 0.7);
    const soleM = near ? mat(darkenHex(shoeHex, 0.82), 0.7) : mat(darkenHex(shoeHex, 0.62 * 0.82), 0.75);
    const ankleGroup = new THREE.Group();
    ankleGroup.name = s < 0 ? 'ankleL' : 'ankleR';
    ankleGroup.position.set(0, -0.30, 0);
    ankleGroup.add(mesh(new THREE.BoxGeometry(0.3, 0.028, 0.115), soleM, -0.07, -0.126, 0)); // 平底：底边 -0.14 对齐 GROUND_Y
    ankleGroup.add(blob(0.145, 0.032, 0.052, legSkinM, -0.065, -0.088, 0)); // 皮肤脚掌：趾端朝 -X 露在鞋头前
    ankleGroup.add(blob(0.055, 0.06, 0.05, legSkinM, 0.01, -0.02, 0)); // 脚跟：踝与脚掌之间的连接块
    for (const strapX of [-0.135, -0.035]) { // 两根横带：弧线从一侧脚面跨到另一侧，弧顶在脚背上方
      const lift = strapX < -0.1 ? -0.045 : -0.03;
      const baseY = strapX < -0.1 ? -0.075 : -0.065;
      ankleGroup.add(taperedTube(
        [[strapX, baseY, -0.058], [strapX - 0.01, lift, 0], [strapX, baseY, 0.058]],
        () => 0.016, shoeM, 16, 8,
      ));
    }
    kneeGroup.add(ankleGroup);
    g.add(hip);
  }

  /* ---------- 手臂：肩组 (轴向 0.32、z=±torsoR*0.85) 内两节链，行走与 stand 都用中性垂臂 ----------
   * 短袖盖上臂上半、袖口深一阶环，其余上臂下半、前臂与 buildHand 全部是皮肤；
   * 摆臂由姿态层按名增量驱动，不再把前后摆烘进几何。远侧（左）腕加黑表带环与小表盘，朝 -X 露出前缘。 ---------- */
  const shoulderBase = torsoPoint(0.32, 0, 0);
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.name = s < 0 ? 'armL' : 'armR';
    arm.position.set(shoulderBase[0], shoulderBase[1], s * profile.torsoR * 0.85);
    const near = s > 0;
    const armSkinM = near ? skin : skinFar;
    const sleeveM = near ? shirt : shirtFar;
    const cuffM = near ? shirtCuffNear : shirtCuffFar;
    // 中性垂臂：沿用原 stand 坐标，不再按 near 区分前摆/后摆烘焙坐标。
    const elbow: number[] = [-0.01, -0.28, s * 0.015];
    const hand: number[] = [-0.03, -0.52, s * 0.03];
    const sleeveEnd = lerp3([0, 0, 0], elbow, 0.52);
    arm.add(limbSegment([0, 0, 0], sleeveEnd, profile.upperArmR + 0.018, sleeveM)); // 短袖筒（衬衫色略宽于上臂）
    arm.add(ringOnSegment([0, 0, 0], elbow, sleeveEnd, profile.upperArmR + 0.02, 0.016, cuffM)); // 袖口环
    arm.add(limbSegment(sleeveEnd, elbow, profile.upperArmR - 0.005, armSkinM)); // 露出的上臂下半
    arm.add(blob(0.072, 0.072, 0.072, armSkinM, elbow[0], elbow[1], elbow[2])); // 肘球
    arm.add(limbSegment(elbow, hand, profile.forearmR, armSkinM)); // 前臂（皮肤）
    const handG = buildHand(profile.forearmR, armSkinM);
    handG.position.set(hand[0], hand[1], hand[2]);
    // 手掌长轴沿前臂方向续出：绕 Z 转到 elbow→hand 的朝向，掌心不再横躺成一颗圆球。
    handG.rotation.z = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]);
    arm.add(handG);
    if (!near) { // 左腕黑表：远侧前臂腕端一圈表带 + 朝 -X 露出前缘的小表盘盒（截图为据）
      const wrist = lerp3(elbow, hand, 0.8);
      arm.add(ringOnSegment(elbow, hand, wrist, profile.forearmR + 0.006, 0.015, watchM));
      arm.add(mesh(new THREE.BoxGeometry(0.028, 0.06, 0.052), watchM, wrist[0] - 0.068, wrist[1] + 0.005, wrist[2]));
      arm.add(mesh(new THREE.BoxGeometry(0.008, 0.038, 0.032), mat(0xd8d8d0, 0.4), wrist[0] - 0.084, wrist[1] + 0.005, wrist[2]));
    }
    g.add(arm);
  }

  return g;
}
