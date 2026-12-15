import { softBox } from './finish.ts';
/**
 * diver.ts — 潜水戴夫（侧面游泳，朝 -X）。与 character.ts 共用同一颗头与同一具
 * 深蓝侧面躯干：头部经 buildHeadGroup 后绕 Y 转 -PI/2，脸朝屏幕左；躯干带
 * lean 前倾，背侧（+X）挂亮黄氧气瓶。动画节点名与层级不变（armL/armR、
 * legL/legR、kneeL/kneeR、finL/finR、harpoon），四肢组的初始旋转保持为零，
 * 姿态烘进组内几何，poseAnim 只叠加 rotation.z 增量。
 */

import * as THREE from 'three';
import { mat, mesh, blob, fin, finFan, taperedTube, limbSegment } from './base.ts';
import {
  resolveProfile,
  buildHeadGroup,
  buildTorso,
  buildHand,
  darkenHex,
  lerp3,
} from './character.ts';

/**
 * 侧面潜水面镜（只给侧面潜泳用，挂在模型根上而非头部组内）。
 *
 * 为什么不复用 character.ts 的 buildDiveMask：那套黄框按正面朝向
 * （+Z 前面 + 左右两侧镜片）设计，头部组经 rotation.y=-PI/2 转到侧面后，
 * 框的「前面」朝 -X（侧前方），靠相机的一侧只剩框的侧腰，且框深被头壳
 * 吃掉（2026-12-11 侧视图实测：深蓝头壳上看不见大黄框）。
 *
 * 本套直接在模型根坐标里组装：头中心 headC 已知（与 buildHeadGroup 的
 * 放置点同坐标），相机侧为 +Z，脸朝 -X。
 *  - 主体：一层大号黄框薄板沿 X（前后，宽 0.34）—Y（高 0.15）—Z（厚 0.03）
 *    贴在相机侧脸颊外侧，中心对准头部近侧表面（headC + (-0.02, +0.03,
 *    +0.19*headD)），薄板正面（+Z）完整露给侧视图；左缘（-X）探出脸
 *    前侧约 0.19，读得出原作「头前一大块黄面镜」；内侧镜片（浅青半透明）
 *    再薄一层嵌在黄板外侧面居中偏前处，四周留黄边。
 *  - 侧框前缘：正面框体的一截薄板切向贴在脸前侧（-X），与主板在
 *    前上角咬合，近侧视图里呈框的厚度转折，避免整套面镜像一张
 *    贴纸平浮在脸上。
 *  - 灰带：taperedTube 弧自黄板上缘经头顶横跨到后脑（+X），末端
 *    收在后脑下侧；弧线点位按头面外侧走（包含发盖 6% 放大），
 *    带面略压在发盖外侧。
 * 尺寸用 headD/headH 归一（戴夫档案 headD=1、headH=1），其余倍率同
 * buildHeadGroup 口径；depth 坐标只在相机侧（+Z）成形，不与远侧对称复制。
 * 另注：躯干只有一套（buildTorso 一次），截图里深蓝大身子外沿的那圈
 * 黑边来自腰带环与胸前横带两道环箍，不是双层躯干壳，故不处理。
 */
function buildSideDiveMask(
  headC: THREE.Vector3,
  profile: any,
  mats: { frame: THREE.Material; lens: THREE.Material; strap: THREE.Material },
): THREE.Group {
  const g = new THREE.Group();
  const hd = profile.headD, hh = profile.headH;
  const frameM = mats.frame, lensM = mats.lens, strapM = mats.strap;

  /* 黄框薄板：贴相机侧脸颊外侧。头近侧表面在眼高处约 0.19*hd，
   * 板心 Z 取 0.205*hd（厚 0.03 → 背面 0.19 刚压住表面，不留浮空缝）。
   * X 中心 headC.x-0.02、宽 0.34：左缘探出脸前侧，右缘止于耳前，
   * 近侧视图里整块黄板框面完整可读。 */
  const panelC = new THREE.Vector3(headC.x - 0.02, headC.y + 0.03 * hh, headC.z + 0.205 * hd);
  const panel = softBox(.34,.167*hh,.052,frameM,panelC.x,panelC.y,panelC.z,.025);
  panel.rotation.z = 0.03; // 沿脸侧微倾，前缘略高后缘略低，贴头部倾斜面
  g.add(panel);

  /* 内嵌镜片：再薄一层（厚 0.012）压在黄板外侧面（+Z），居中偏前，
   * 四周留出黄框边。半透明浅青，与黄框在近侧视图里形成清晰层级。 */
  const lens=softBox(.263,.112*hh,.034,lensM,panelC.x-.015,panelC.y,panelC.z+.026);
  lens.rotation.z=panel.rotation.z;
  g.add(lens);
  const gleam=mat(0xeafffd,.24);
  for(const dx of [-.082,-.036]){
    const stripe=blob(.012,.049,.006,gleam,panelC.x+dx,panelC.y,panelC.z+.044);
    stripe.rotation.z=-.445;g.add(stripe);
  }
  /* 侧框前缘：切向薄板贴脸前侧（-X），从黄板前缘向面中央折回，
   * 与主板构成框的 L 形转折（前面片给 3/4 侧角、纯侧视给框厚读数）。 */
  const frontC = new THREE.Vector3(headC.x - 0.19 * hd, headC.y + 0.03 * hh, headC.z + 0.115 * hd);
  const front = mesh(new THREE.BoxGeometry(0.03, 0.15 * hh, 0.17 * hd), frameM, frontC.x, frontC.y, frontC.z);
  front.rotation.z = 0.03;
  g.add(front);
  const lensF = mesh(
    new THREE.BoxGeometry(0.012, 0.095 * hh, 0.12 * hd),
    lensM,
    frontC.x - 0.021, frontC.y, frontC.z + 0.01,
  );
  lensF.rotation.z = 0.03;
  g.add(lensF);

  /* 灰带：自黄板上缘经头顶横跨到后脑。弧线点位包含发盖放大，
   * 在 XY 平面（侧视平面）上从面镜上缘（前上侧）经头顶到后脑下侧；
   * Z 先随相机侧板心（0.205*hd）再收向头面，让带子贴在发盖外侧而不浮空。 */
  const strapPts: number[][] = [
    [panelC.x - 0.12, panelC.y + 0.07 * hh, panelC.z - 0.01],
    [headC.x - 0.1, headC.y + 0.19 * hh, headC.z + 0.16 * hd],
    [headC.x + 0.02, headC.y + 0.235 * hh, headC.z + 0.1 * hd],
    [headC.x + 0.16, headC.y + 0.16 * hh, headC.z + 0.09 * hd],
    [headC.x + 0.2, headC.y + 0.02 * hh, headC.z + 0.05 * hd],
  ];
  g.add(taperedTube(strapPts, (t) => 0.02 * hh * (0.85 + 0.3 * Math.sin(Math.PI * t)), strapM, 24, 8));

  return g;
}

/** 潜水员戴夫（侧面游泳）：头、躯干、氧气瓶、四肢分段，手臂可划水。 */
export function buildDiver(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();

  // 体型档案：以戴夫档案为基型，清单 skin/hair 优先，未给时回落档案色；其余 opts 可逐字段覆写。
  const profile = resolveProfile(p, opts, 'dave');

  // 配色：默认与原作清单对齐，构建器内不再出现与清单打架的默认色。
  // 远侧肢体统一压暗口径：skinFar=darken(skin,0.72)、suitFar=darken(suit,0.62)、finFar=darken(fin,0.6)。
  const suitHex = p.suit ?? 0x23405f;
  const skinHex = profile.skin;
  const darkHex = p.dark ?? 0x1d2b3a;
  const finHex = p.fin ?? 0xf7b733;
  const tankHex = p.tank ?? 0xf7b733;

  const skin = mat(skinHex, 0.6);
  const skinFar = mat(darkenHex(skinHex, 0.72), 0.65);
  const suit = mat(suitHex, 0.5);
  const suitFar = mat(darkenHex(suitHex, 0.62), 0.6);
  const suitDark = mat(darkenHex(suitHex, 0.68), 0.55);
  const dark = mat(darkHex, 0.6);
  const finM = mat(finHex, 0.5);
  const finFar = mat(darkenHex(finHex, 0.6), 0.55);
  const tankM = mat(tankHex, 0.35);

  // 躯干轴：所有沿轴摆放都从同一个 lean 常量推导，不再写死瓶轴或环轴。
  const LEAN = 0.45;
  const torsoAxis = new THREE.Vector3(-Math.sin(LEAN), Math.cos(LEAN), 0);
  const torsoFront = new THREE.Vector3(-Math.cos(LEAN), -Math.sin(LEAN), 0);
  const torsoC = new THREE.Vector3(0, 0, 0);
  const torsoR = profile.torsoR * profile.torsoW;
  const hipCenter = torsoC
    .clone()
    .addScaledVector(torsoAxis, -(profile.torsoLen / 2 + profile.torsoR * 0.7));

  const onTorso = (axial: number, frontOff = 0, z = 0) =>
    torsoC.clone().addScaledVector(torsoAxis, axial).addScaledVector(torsoFront, frontOff).setZ(z);

  // 侧面躯干（腹凸出在 -X 前缘）带 lean 前倾，顶部朝 -X。
  const torsoG = buildTorso(profile, suit, suit, 'side');
  torsoG.rotation.z = LEAN;
  torsoG.position.copy(torsoC);
  g.add(torsoG);

  // 腰带与胸带：沿截面圆周采样的贴面管线（不是整圈圆环）。
  // 整圈环只按截面椭圆缩放，肚腩在带子高度最大时前弧会被顶出衣面或在腰侧
  // 露出悬空边（2026-12-11 侧视截图实测）；改为逐点按该角度朝向份量推出
  // belly*band*facing^1.35（与 buildTorso 顶点变形同公式），带子随肚弧走。
  const bellyWidthD = profile.torsoLen * 0.62 + profile.torsoR * 0.7;
  const bellyBandD = (axial: number): number => {
    const dy = (axial + profile.bellyDrop) / bellyWidthD;
    return Math.exp(-dy * dy);
  };
  const ringOnTorso = (axial: number, radius: number, tube: number, material: THREE.Material) => {
    const ex = radius;
    const ez = radius * (profile.torsoD / Math.max(0.001, profile.torsoW));
    const band = profile.belly > 0.005 ? bellyBandD(axial) : 0;
    const pts: number[][] = [];
    const N = 20;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      const dirF = Math.sin(a); // +1 正前方
      const dirZ = Math.cos(a);
      const facing = Math.max(0, dirF);
      const push = profile.belly * band * Math.pow(facing, 1.35);
      const frontOff = dirF * ex + push * dirF;
      const c = onTorso(axial, frontOff, dirZ * ez);
      pts.push([c.x, c.y, c.z]);
    }
    pts.push(pts[0].slice());
    return taperedTube(pts, () => tube, material, 64, 8);
  };
  const beltAxial = -profile.torsoLen * 0.42;
  g.add(ringOnTorso(beltAxial, torsoR + 0.02, 0.03, dark));
  for (const dz of [-0.1, 0.1]) {
    const c = onTorso(beltAxial, torsoR + 0.07, dz);
    const wgt = mesh(new THREE.BoxGeometry(0.09, 0.13, 0.11), dark, c.x, c.y, c.z);
    wgt.rotation.z = LEAN;
    g.add(wgt);
  }
  // 胸前深色横带（唯一保留的服装线条）：沿轴套在胸上段。
  g.add(ringOnTorso(profile.torsoLen * 0.28, torsoR + 0.015, 0.024, suitDark));

  // 头：同一颗档案头，脸朝 +Z 经 rotation.y=-PI/2 转成朝 -X（屏幕左）。
  // 五官、双下巴与 goatee 随组 rotation.y 一并转正，头发用独立发色（profile.hair，
  // 缺省近黑），不再用潜水服深色充当头发。潜水面镜不在档案头内建（mask='none'）：
  // buildDiveMask 的黄框按正面朝向摆（前面盒 + 两侧镜片），被头部组转 -90° 后
  // 框的「前面」朝 -X、侧面朝相机的是框侧腰，且框心深只到约 0.18 被头壳
  // （眼位表面约 0.19*hd）吃掉大半（2026-12-11 侧视图实测黄框几乎不见）。
  // 故在头部组外按模型根坐标自建整套面镜（见下方 buildSideDiveMask），
  // 杜绝档案框与自建框两块错位并存。
  const head = buildHeadGroup(profile, {
    skinMat: skin,
    hairMat: mat(profile.hair, 0.75),
    mask: 'none',
  });
  head.rotation.y = -Math.PI / 2;
  head.position.set(-0.3, 0.4, 0);
  head.scale.setScalar(1.145);
  g.add(head);
  const mask=buildSideDiveMask(new THREE.Vector3(),profile,{
    frame: mat(0xf7c948, 0.45),
    lens: mat(0x31bcdf,.24,{metalness:.17}),
    strap:mat(0x4b738a,.7),
  });
  mask.position.copy(head.position);
  mask.scale.copy(head.scale);
  g.add(mask);

  // 颈柱衔接：躯干轴顶端向前偏移处接头组，柱体沿躯干轴贴住领口与头底。
  const neckTop = onTorso(profile.torsoLen / 2 + profile.torsoR * 0.55, 0.02, 0);
  const neckBot = onTorso(profile.torsoLen / 2 - profile.torsoR * 0.35, 0.01, 0);
  const neckMid = neckTop.clone().add(neckBot).multiplyScalar(0.5);
  const neck = mesh(
    new THREE.CylinderGeometry(profile.neckR * 0.85, profile.neckR, neckTop.distanceTo(neckBot), 14),
    skin,
    neckMid.x,
    neckMid.y,
    neckMid.z,
  );
  neck.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), torsoAxis);
  g.add(neck);

  // 氧气瓶：几何沿躯干轴放背侧（+X），阀朝头顶方向，只一道箍带，瓶顶小阀。
  const tankBackOff = torsoR + 0.1;
  const tankC = onTorso(0.05, -tankBackOff, 0);
  const tank = mesh(new THREE.CapsuleGeometry(0.11, 0.4, 6, 14), tankM, tankC.x, tankC.y, tankC.z);
  tank.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), torsoAxis);
  g.add(tank);
  const tankBand = mesh(new THREE.TorusGeometry(0.112, 0.024, 10, 24), dark);
  tankBand.position.copy(tankC.clone().addScaledVector(torsoAxis, 0.02));
  tankBand.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), torsoAxis);
  tankBand.scale.set(1, 1, 0.55);
  g.add(tankBand);
  const tankValve = mesh(new THREE.CylinderGeometry(0.032, 0.045, 0.09, 12), mat(0x8a93a3, 0.35));
  tankValve.position.copy(tankC.clone().addScaledVector(torsoAxis, 0.36));
  tankValve.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), torsoAxis);
  g.add(tankValve);
  const valveWheel = mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 20), mat(0x46536a, 0.35));
  valveWheel.position.copy(tankC.clone().addScaledVector(torsoAxis, 0.43));
  valveWheel.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), torsoAxis);
  g.add(valveWheel);

  // 腿：髋组烘「大腿向后下、膝弯、小腿后蹬、脚蹼朝后扑水」。
  // 四肢组初始旋转为零，姿态全部烘进组内几何；半径一律取 profile，全身深蓝到踝。
  const thighLen = 0.42 * profile.legScale;
  const calfLen = 0.38 * profile.legScale;
  for (const s of [-1, 1]) {
    const near = s > 0;
    const hip = new THREE.Group();
    hip.name = near ? 'legR' : 'legL';
    hip.position.set(hipCenter.x, hipCenter.y, s * profile.hipX);
    // 近侧腿后蹬更深、远侧腿略收，两腿错相位分层；大腿向后下（+X、-Y），小腿继续向后蹬（+X）。
    const thighDir = near
      ? new THREE.Vector3(0.55, -0.84, 0).normalize()
      : new THREE.Vector3(0.38, -0.93, 0).normalize();
    const kneePos = thighDir.clone().multiplyScalar(thighLen);
    const legM = near ? suit : suitFar;
    hip.add(limbSegment([0, 0, 0], [kneePos.x, kneePos.y, kneePos.z], profile.thighR, legM));

    const knee = new THREE.Group();
    knee.name = near ? 'kneeR' : 'kneeL';
    knee.position.copy(kneePos);
    knee.add(blob(profile.thighR * 0.9, profile.thighR * 0.9, profile.thighR * 0.9, legM));
    // 膝内小腿继续向后蹬：近侧更平、远侧略垂，两腿在 Z 分层不粘连。
    const shinDir = near
      ? new THREE.Vector3(0.92, -0.39, 0).normalize()
      : new THREE.Vector3(0.82, -0.57, 0).normalize();
    const anklePos = shinDir.clone().multiplyScalar(calfLen);
    knee.add(limbSegment([0, 0, 0], [anklePos.x, anklePos.y, anklePos.z], profile.calfR, legM));
    // 裤脚深色环：小腿上段一圈，标示深蓝裤管收口（全身画到踝，只露踝皮肤与脚蹼）。
    const cuffP = lerp3([0, 0, 0], [anklePos.x, anklePos.y, anklePos.z], 0.18);
    const legCuff = mesh(new THREE.TorusGeometry(profile.calfR + 0.012, 0.018, 8, 24), dark, cuffP[0], cuffP[1], cuffP[2]);
    legCuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), shinDir);
    legCuff.scale.set(1, 1, 0.7);
    knee.add(legCuff);

    const finG = new THREE.Group();
    finG.name = near ? 'finR' : 'finL';
    finG.position.copy(anklePos);
    // 踝球（皮肤）：深蓝画到踝，只露踝部皮肤；蹼组扣在踝后、扇面朝 +X（与游进方向相反）。
    finG.add(blob(profile.calfR * 0.85, profile.calfR * 0.85, profile.calfR * 0.85, near ? skin : skinFar));
    const finMaterial = near ? finM : finFar;
    const thisFin = finFan(0.46, 0.2, 0.05, finMaterial, 0.04, -0.02, 0, 0, 'round');
    finG.add(thisFin);
    finG.add(mesh(new THREE.BoxGeometry(0.36, 0.03, 0.028), mat(darkenHex(finHex, 0.78), 0.5), 0.22, -0.02, 0.032));
    finG.add(mesh(new THREE.BoxGeometry(0.13, 0.09, 0.1), dark, 0.05, 0, 0));
    knee.add(finG);
    hip.add(knee);
    g.add(hip);
  }

  // 手臂：近侧（armR，+Z）烘「前下持叉」，远侧（armL）向后下划水。
  // 肩点在躯干顶端两侧 z=±torsoR*0.85；全身深蓝到腕，袖口一条深色环，手用 buildHand（皮肤）。
  const shoulderAxial = profile.torsoLen * 0.42;
  for (const s of [-1, 1]) {
    const near = s > 0;
    const arm = new THREE.Group();
    arm.name = near ? 'armR' : 'armL';
    const sc = onTorso(shoulderAxial, torsoR * 0.1, s * torsoR * 0.85);
    arm.position.set(sc.x, sc.y, sc.z);
    const armSuit = near ? suit : suitFar;
    const handSkin = near ? skin : skinFar;
    let elbowPt: number[];
    let wristPt: number[];
    if (near) {
      // 近侧臂前下持叉：上臂向 -X 前下、肘微弯、手在身前下方握住鱼叉柄。
      elbowPt = [-0.24 * profile.armScale, -0.2 * profile.armScale, 0];
      wristPt = [-0.48 * profile.armScale, -0.34 * profile.armScale, 0];
    } else {
      // 远侧臂向后下划水：上臂向 +X 后下、前臂续向后下甩，整臂藏在躯干后下缘外侧露层。
      elbowPt = [0.2 * profile.armScale, -0.22 * profile.armScale, 0];
      wristPt = [0.34 * profile.armScale, -0.48 * profile.armScale, 0];
    }
    arm.add(limbSegment([0, 0, 0], elbowPt, profile.upperArmR, armSuit));
    arm.add(blob(profile.upperArmR * 0.9, profile.upperArmR * 0.9, profile.upperArmR * 0.9, armSuit, elbowPt[0], elbowPt[1], elbowPt[2]));
    arm.add(limbSegment(elbowPt, wristPt, profile.forearmR, armSuit));
    // 袖口深色环：腕上段一圈，标示深蓝袖管收口到腕。
    const cuffP = lerp3(elbowPt, wristPt, 0.82);
    const foreDir = new THREE.Vector3(wristPt[0] - elbowPt[0], wristPt[1] - elbowPt[1], wristPt[2] - elbowPt[2]).normalize();
    const cuff = mesh(new THREE.TorusGeometry(profile.forearmR + 0.01, 0.016, 8, 20), dark, cuffP[0], cuffP[1], cuffP[2]);
    cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), foreDir);
    cuff.scale.set(1, 1, 0.7);
    arm.add(cuff);
    const hand = buildHand(profile.forearmR * 1.05, handSkin);
    hand.position.set(wristPt[0], wristPt[1], wristPt[2]);
    arm.add(hand);
    g.add(arm);
  }

  // 鱼叉：挂近侧手 armR，以手为中心沿 -X 指向前方（叉尖朝左），杆长约 1.3。
  // 结构精简：深灰粗握把、细杆、前端三叉头（主尖锥+两倒刺 fin）、卷线轮小 torus 于握把下。
  const harpoon = new THREE.Group();
  harpoon.name = 'harpoon';
  harpoon.position.set(-0.48 * profile.armScale, -0.34 * profile.armScale, 0.02);
  const gunMetal = mat(0x5b6572, 0.35);
  const tipMetal = mat(0xdfe6ef, 0.28);
  // 细杆：从握把向前（-X）贯通到叉头根（全长含叉尖与枪托约 1.3）。
  const shaft = mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.7, 10), gunMetal, -0.5, 0, 0);
  shaft.rotation.z = Math.PI / 2;
  harpoon.add(shaft);
  // 深灰粗握把：手握段，沿杆轴横在掌上，后段接枪托。
  const grip = mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.34, 12), gunMetal, -0.05, 0, 0);
  grip.rotation.z = Math.PI / 2;
  harpoon.add(grip);
  // 枪托：握把后段一枚深灰扁盒收口。
  const stock = mesh(new THREE.BoxGeometry(0.2, 0.12, 0.055), gunMetal, 0.2, -0.02, 0);
  stock.rotation.z = -0.12;
  harpoon.add(stock);
  // 三叉头：主尖锥朝 -X + 两枚倒刺 fin 在尖后两侧。
  harpoon.add(fin(0.24, 0.09, 0.05, tipMetal, -0.97, 0, 0, -Math.PI / 2));
  for (const sy of [-1, 1]) {
    harpoon.add(fin(0.1, 0.04, 0.028, tipMetal, -0.88, sy * 0.05, 0, -Math.PI / 2 + sy * 0.55));
  }
  // 卷线轮：小 torus 垂在握把下。
  const reel = mesh(new THREE.TorusGeometry(0.055, 0.016, 8, 20), dark, -0.08, -0.09, 0);
  harpoon.add(reel);
  const nearArm = g.children.find((o) => o.name === 'armR');
  if (nearArm) nearArm.add(harpoon);
  return g;
}
