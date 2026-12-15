/**
 * walk.ts — 陆地行走戴夫（侧视直立、头朝左 -X），2026-12-11 按共享档案层重写。
 *
 * 装备行走就是把潜泳那套原样穿着直立走：深蓝潜水服到腕踝、黄面镜推到额头、
 * 黄氧气瓶在背上竖直、亮黄脚蹼平放着地、双手持鱼叉指向前方、腰带挂配重。
 * 相对旧版删掉大腿刀鞘、腕上电脑与胸前拉链细管；氧气瓶/箍带/阀门改由同一个
 * LEAN 派生的躯干轴计算（旧版瓶身倾角 0.1、瓶轴却写死 0.3，两套角度不一致）。
 * chef 换装（定制层，戴夫帮厨）：白厨师上衣、深色长裤、红小三角巾、黑软鞋，
 * 双手托带盖餐盘端在胸下，头上不戴高帽，露黑短发与山羊胡侧片。
 *
 * 骨架与 casual 版统一（地面 GROUND_Y=-0.92，两套同尺寸互换）：髋点
 * (0,-0.10,±0.12)；肩点在躯干顶部、z=±(torsoR*0.85)；躯干中心约 (0,0.16)、
 * lean 0.10 微前倾；头中心约 (-0.07,0.66)。按名驱动的节点为
 * armL/armR、legL/legR、kneeL/kneeR、ankleL/ankleR、walkTorso、head，
 * 这些组初始旋转保持为零：腿部几何已中性化，stand 与行走共用同一套
 * 直立腿，行走摆动全部由姿态层按名增量驱动；手臂的持握/托盘几何仍
 * 烘在组内。鱼叉组不命名、挂到 armR 组下，餐盘组名 tray 同样挂到
 * armR 组下，因为这样手臂摆动时手掌不会脱离握把与盘面。
 */
import * as THREE from 'three';
import { mat, mesh, blob, fin, finFan, taperedTube, limbSegment } from './base.ts';
import {
  buildHeadGroup, buildTorso, buildHand, darkenHex, resolveProfile,
} from './character.ts';

/** 统一地面线：行走与站立、装备与 chef 的鞋底/蹼底都落到这条线上。 */
const GROUND_Y = -0.92;
/** 躯干微前倾角：躯干、瓶、领口/腰带环、配重块全部由这一个常量派生轴向。 */
const LEAN = 0.10;
/** 远侧（-Z）袖/腿/蹼压暗系数：旧 walk 版缺这一层，远侧肢体与近侧粘成一片。 */
const FAR_DARKEN = 0.65;

/**
 * 陆地行走戴夫（侧身朝左 -X）。
 * opts.twoHand=false 时远侧臂垂到身后摆动、只用近侧手握叉；
 * opts.stance 不再分叉几何：stand 与行走共用同一套中性腿几何；
 * opts.gear='chef' 时整套潜水装备换成厨师服与餐盘。
 */
export function buildWalk(p: any = {}, opts: any = {}) {
  const chef = opts.gear === 'chef';
  const twoHand = opts.twoHand !== false;
  const g = new THREE.Group();

  /* ---------- 档案与配色 ----------
   * 体型/肤色/发色统一走共享档案层（缺省即戴夫档案色，与清单默认色一致）；
   * 清单条目是配色的事实来源，给了色键就优先用清单色。 */
  const palette: any = { ...(p || {}) };
  if (palette.skin == null && typeof opts.skin === 'number') palette.skin = opts.skin;
  if (palette.hair == null && typeof opts.hair === 'number') palette.hair = opts.hair;
  const profile = resolveProfile(palette, opts, 'dave');

  const darkHex = palette.dark ?? 0x1d2b3a;
  const suitHex = palette.suit ?? 0x23405f;          // 深蓝潜水服
  const tankHex = palette.tank ?? 0xf7b733;          // 黄氧气瓶
  const finHex = palette.fin ?? 0xf7b733;            // 亮黄脚蹼；chef 时此键即鞋色（旧清单约定）
  const clothHex = chef
    ? (palette.cloth ?? palette.suit ?? 0xf5f1e6)   // 白厨师上衣（清单 chef 条目 suit 即衣色）
    : suitHex;
  const pantsHex = palette.pants ?? (palette.dark != null ? palette.dark : 0x2e3440);
  const shoeHex = palette.fin ?? 0x2e3440;

  const skinM = mat(profile.skin, 0.6);
  const skinFarM = mat(darkenHex(profile.skin, FAR_DARKEN), 0.65);
  const clothM = mat(clothHex, chef ? 0.65 : 0.5);
  const darkM = mat(darkHex, 0.6);
  const tankM = mat(tankHex, 0.35);
  const finM = mat(finHex, 0.5);
  const finFarM = mat(darkenHex(finHex, FAR_DARKEN), 0.55); // 远侧蹼压暗一阶
  const metal = mat(0x8a93a3, 0.35);
  const steel = mat(0xdfe6ef, 0.25);

  /* ---------- 躯干轴（全场唯一倾角来源） ---------- */
  const torsoC = new THREE.Vector3(0, 0.16, 0);
  const torsoAxis = new THREE.Vector3(-Math.sin(LEAN), Math.cos(LEAN), 0);
  const frontDir = new THREE.Vector3(-Math.cos(LEAN), -Math.sin(LEAN), 0);
  const backDir = frontDir.clone().multiplyScalar(-1);
  const onTorso = (axial: number, front: number, z: number): [number, number, number] => {
    const v = torsoC.clone().addScaledVector(torsoAxis, axial).addScaledVector(frontDir, front);
    return [v.x, v.y, z];
  };
  // 躯干胶囊在某轴向高度处的截面半径（圆柱段为 torsoR，上下球冠段按球面收窄）
  const sectionR = (axial: number) => {
    const d = Math.max(0, Math.abs(axial) - profile.torsoLen / 2);
    return Math.sqrt(Math.max(0.002, profile.torsoR * profile.torsoR - d * d));
  };
  // 腹前凸出表面（与 character.ts buildTorso 的胶囊顶点变形同公式同参数）：
  // 竖向高斯中心在轴向 -bellyDrop、宽度 torsoLen*0.62+torsoR*0.7、朝向份量 facing^1.35；
  // front 表示沿 frontDir 的偏距（正面为正，背面为负）。
  const bellyWidth = profile.torsoLen * 0.62 + profile.torsoR * 0.7;
  const bellyBand = (axial: number): number => {
    const dy = (axial + profile.bellyDrop) / bellyWidth;
    return Math.exp(-dy * dy);
  };
  // 绕躯干轴的带子：整圈圆环只按截面椭圆缩放，肚腩在腰带高度最大时前弧会被
  // 凸出的肚子顶出衣面、或在腰侧露出悬空边（2026-12-11 侧视截图实测腰带穿模）。
  // 改为沿截面圆周采样贴面管线：每个点按该角度的朝向份量推出 belly*band*facing^1.35，
  // 带子随肚弧走，前弧压在衣面上，背弧绕到身后看不见。
  const ringOnTorso = (axial: number, tube: number, material: THREE.Material) => {
    const sr = sectionR(axial);
    const ex = sr * profile.torsoW;
    const ez = sr * profile.torsoD;
    const band = profile.belly > 0.005 ? bellyBand(axial) : 0;
    const pts: number[][] = [];
    const N = 20;
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2;
      const dirF = Math.sin(a); // +1 为正前方（frontDir 一侧），-1 为正后背
      const dirZ = Math.cos(a); // 侧向 Z
      const facing = Math.max(0, dirF);
      const push = profile.belly * band * Math.pow(facing, 1.35);
      const frontOff = dirF * ex + push * dirF;
      const c = onTorso(axial, frontOff, dirZ * ez);
      pts.push(c);
    }
    // taperedTube 用 CatmullRom 开环曲线，复制首点收尾成近似闭合环。
    pts.push(pts[0].slice());
    return taperedTube(pts, () => tube, material, 64, 8);
  };

  /* ---------- 躯干：档案胶囊 + 腹前凸出（侧面凸出朝 -X），整组按 LEAN 前倾 ---------- */
  const torso = buildTorso(profile,clothM,null,'side',chef?mat(pantsHex):undefined);
  torso.name = 'walkTorso'; // 契约节点名：姿态层按名驱动躯干
  torso.position.copy(torsoC);
  torso.rotation.z = LEAN;
  g.add(torso);

  // 肚子已在 buildTorso 的胶囊顶点变形内（单件无接缝），此处不再叠椭球覆盖。

  if (!chef) {
    g.add(ringOnTorso(0.36, 0.028, darkM)); // 连体服领口环：颈根一圈深色
    g.add(ringOnTorso(-0.22, 0.031, darkM)); // 腰带环（躯干下缘）
    // 配重块两枚贴腰带前侧 + 中央金属带扣：挂在腰带轴点上沿前向探出衣面
    for (const dz of [-0.095, 0.095]) {
      const c = onTorso(-0.22, sectionR(-0.22) * profile.torsoW - 0.02, dz);
      const wgt = mesh(new THREE.BoxGeometry(0.075, 0.115, 0.095), darkM, c[0], c[1], c[2]);
      wgt.rotation.z = LEAN;
      g.add(wgt);
    }
    const bc = onTorso(-0.22, sectionR(-0.22) * profile.torsoW + 0.008, 0);
    const buckle = mesh(new THREE.BoxGeometry(0.055, 0.09, 0.055), metal, bc[0], bc[1], bc[2]);
    buckle.rotation.z = LEAN;
    g.add(buckle);
  } else {
    g.add(ringOnTorso(0.36, 0.024, mat(darkenHex(clothHex, 0.85), 0.65))); // 厨师上衣领口
    g.add(ringOnTorso(-0.22, 0.026, mat(pantsHex, 0.65))); // 长裤腰头：罩在上衣下摆与腿之间
  }

  /* ---------- 头：档案头整体转到侧面（脸朝 -X），面镜/山羊胡/短发随转 ----------
   * 装备行走时黄框面镜推到额头（mask='up'）；chef 不戴任何帽子，露黑短发。 */
  const head = buildHeadGroup(profile, chef ? {} : {
    mask: 'up',
    maskFrameMat: finM,
    maskLensMat: mat(0xbfe6f2, 0.15, { transparent: true, opacity: 0.82 }),
    maskStrapMat: darkM,
  });
  head.name = 'head'; // 契约节点名：姿态层按名驱动头部
  head.position.set(-.101,.748,0);
  head.scale.set(1.24,1.18,1.199);
  head.rotation.y = -Math.PI/2+.245;
  g.add(head);

  /* ---------- 红小三角巾（chef）：颈前扁锥尖朝下 + 结一枚，贴在领口前缘 ---------- */
  if (chef) {
    const scarfM = mat(0xc23b2e, 0.6);
    const coneC = onTorso(0.32, sectionR(0.32) * profile.torsoW - 0.045, 0);
    const cone = mesh(new THREE.ConeGeometry(0.095, 0.2, 20), scarfM, coneC[0], coneC[1], coneC[2]);
    cone.rotation.z = Math.PI + LEAN; // 锥尖（局部 +Y）转到 -torsoAxis：尖沿躯干朝下
    cone.scale.set(1, 1, 0.38); // 压扁侧向厚度，侧面读作一片垂在胸前的三角
    g.add(cone);
    const knotC = onTorso(0.415, sectionR(0.415) * profile.torsoW - 0.01, 0);
    g.add(blob(0.05, 0.042, 0.052, scarfM, knotC[0], knotC[1], knotC[2]));
  }

  /* ---------- 氧气瓶（装备行走）：背侧（+X）沿躯干轴竖置 ----------
   * 瓶身、唯一一道箍带、瓶颈与阀轮全部由 torsoAxis（即 LEAN）沿轴算出，
   * 不再有旧版瓶轴写死 0.3 与瓶身倾角 0.1 两套角度。 */
  if (!chef) {
    const tankR = 0.105;
    const tankC = torsoC.clone()
      .addScaledVector(torsoAxis, 0.06)
      .addScaledVector(backDir, profile.torsoR * profile.torsoW + tankR - 0.075);
    const tank = mesh(new THREE.CapsuleGeometry(tankR, 0.34, 6, 16), tankM, tankC.x, tankC.y, tankC.z);
    tank.rotation.z = LEAN;
    g.add(tank);
    const axisQuat = (from: THREE.Vector3) => new THREE.Quaternion()
      .setFromUnitVectors(from, torsoAxis);
    // 箍带一道：绕瓶身一圈，跟瓶同轴
    const bandC = tankC.clone().addScaledVector(torsoAxis, 0.07);
    const band = mesh(new THREE.TorusGeometry(tankR + 0.006, 0.023, 10, 28), darkM, bandC.x, bandC.y, bandC.z);
    band.quaternion.copy(axisQuat(new THREE.Vector3(0, 0, 1)));
    g.add(band);
    // 瓶颈 + 阀轮在瓶顶端沿轴探出
    const neckC = tankC.clone().addScaledVector(torsoAxis, 0.31);
    const neck = mesh(new THREE.CylinderGeometry(0.03, 0.042, 0.09, 12), metal, neckC.x, neckC.y, neckC.z);
    neck.quaternion.copy(axisQuat(new THREE.Vector3(0, 1, 0)));
    g.add(neck);
    const valveC = tankC.clone().addScaledVector(torsoAxis, 0.39);
    const valveWheel = mesh(new THREE.TorusGeometry(0.052, 0.016, 8, 20),
      mat(darkenHex(darkHex, 1.4), 0.35), valveC.x, valveC.y, valveC.z);
    valveWheel.quaternion.copy(axisQuat(new THREE.Vector3(0, 0, 1)));
    g.add(valveWheel);
    for (const ang of [0, Math.PI / 2]) { // 阀轮十字辐条：把空圆环读成能拧的实体轮子
      const spoke = mesh(new THREE.BoxGeometry(0.09, 0.015, 0.015),
        mat(darkenHex(darkHex, 1.4), 0.35), valveC.x, valveC.y, valveC.z);
      spoke.quaternion.copy(valveWheel.quaternion);
      spoke.rotateZ(ang);
      g.add(spoke);
    }
    // 短气管：从阀门弯过肩侧接到胸前接口（面镜已推额，不垂到脸上）
    const valveTop = tankC.clone().addScaledVector(torsoAxis, 0.38);
    const chestPort = onTorso(0.16, sectionR(0.16) * profile.torsoW - 0.03, 0.17);
    g.add(taperedTube(
      [
        [valveTop.x - 0.02, valveTop.y, 0.05],
        [0.17, valveTop.y + 0.015, 0.13],
        [-0.04, 0.56, 0.2],
        [chestPort[0] + 0.08, chestPort[1] + 0.15, chestPort[2] + 0.02],
        [chestPort[0], chestPort[1], chestPort[2]],
      ],
      (t) => THREE.MathUtils.lerp(0.023, 0.016, t),
      mat(0xdfe6ef, 0.5), 32, 10,
    ));
    const nozzle = mesh(new THREE.BoxGeometry(0.045, 0.09, 0.045), metal,
      chestPort[0] - 0.01, chestPort[1] - 0.04, chestPort[2]);
    nozzle.rotation.z = LEAN;
    g.add(nozzle);
  }

  /* ---------- 腿：髋点 (0,-0.10,±0.12)，中性直立腿几何，步态由姿态层按名驱动 ----------
   * 契约层级：legX（髋点）→ kneeX（膝点）→ ankleX（踝点），三组初始旋转为零，
   * 姿态层只加增量，所以几何里不再烘任何劈叉步态：stand 与行走、装备与 chef
   * 共用同一套坐标。膝点相对髋 [0,-0.38,0]，踝点相对髋 [0,-0.72,0]；
   * 世界落点不变：HIP_Y(-0.10) + (-0.72) = -0.82 为踝高，鞋底/蹼底再向下
   * 0.10 到 soleRelY=-0.82（相对髋），正好落在 GROUND_Y=-0.92。 */
  const HIP_Y = -0.10;
  const soleRelY = GROUND_Y - HIP_Y; // -0.82：鞋底相对髋组的高度（换算基准，子件改相对踝时由此派生）
  const kneeRel: [number, number, number] = [0, -0.38, 0];
  const ankleRel: [number, number, number] = [0, -0.72, 0];
  for (const s of [-1, 1]) {
    const isNear = s > 0; // 近侧腿 legR（+Z 朝相机），远侧 legL；几何相同，只分材质深浅
    const hip = new THREE.Group();
    hip.name = s < 0 ? 'legL' : 'legR';
    hip.position.set(0, HIP_Y, s * 0.12);
    // 服装分色：装备行走潜水服到踝（近侧本色、远侧压暗）；chef 长裤到踝（裤色分近远两阶）
    const legHex = chef ? pantsHex : clothHex;
    const legNearM = mat(legHex, chef ? 0.65 : 0.5);
    const legFarM = mat(darkenHex(legHex, FAR_DARKEN), chef ? 0.7 : 0.55);
    const legM = isNear ? legNearM : legFarM;
    hip.add(limbSegment([0, 0, 0], kneeRel, profile.thighR, legM)); // 大腿节（髋内，髋点→膝点）
    hip.add(blob(profile.thighR * 0.92, profile.thighR * 0.92, profile.thighR * 0.92,
      legM, kneeRel[0], kneeRel[1], kneeRel[2])); // 膝关节咬合球（随髋组，位置即膝点）
    // 膝组：定位膝点，内放小腿节（膝点→踝点，腿长 -0.72-(-0.38)=-0.34）与踝球
    const kneeGroup = new THREE.Group();
    kneeGroup.name = s < 0 ? 'kneeL' : 'kneeR';
    kneeGroup.position.set(kneeRel[0], kneeRel[1], kneeRel[2]);
    kneeGroup.add(limbSegment([0, 0, 0], [0, -0.34, 0], profile.calfR, legM)); // 小腿节（衣裤到踝）
    kneeGroup.add(blob(profile.calfR * 0.9, profile.calfR * 0.9, profile.calfR * 0.9,
      legM, 0, -0.34, 0)); // 踝球（小腿末端）
    hip.add(kneeGroup);
    // 踝组：定位踝点（相对膝组 [0,-0.34,0]），鞋/蹼作为子件相对踝点摆放；
    // 姿态层转踝组时鞋蹼随之勾起，脚掌不再脱离小腿末端。
    const ankleGroup = new THREE.Group();
    ankleGroup.name = s < 0 ? 'ankleL' : 'ankleR';
    ankleGroup.position.set(0, -0.34, 0);

    if (chef) {
      // chef 软鞋：侧面轮廓挤出的扁平鞋身（平底）+ 鞋底薄片 + 后帮裹踝，圆鼓底不可。
      // 旧坐标（相对髋组）为 (ankleRel.x=0, soleRelY=-0.82)，改相对踝组：
      // x 仍 0，y = soleRelY - (-0.72) = -0.10，鞋底仍落到相对髋 -0.82。
      const shoeNearM = mat(shoeHex, 0.6);
      const shoeFarM = mat(darkenHex(shoeHex, FAR_DARKEN), 0.65);
      const shoeM = isNear ? shoeNearM : shoeFarM;
      const soleM = isNear
        ? mat(darkenHex(shoeHex, 0.72), 0.65)
        : mat(darkenHex(shoeHex, 0.48), 0.7);
      const shoeG = new THREE.Group();
      shoeG.position.set(0, soleRelY - ankleRel[1], 0); // = (0,-0.10,0)：相对踝点
      const outline = new THREE.Shape();
      outline.moveTo(0.13, 0.0);
      outline.lineTo(-0.185, 0.0);
      outline.quadraticCurveTo(-0.205, 0.008, -0.2, 0.045); // 鞋头前缘
      outline.quadraticCurveTo(-0.13, 0.07, -0.05, 0.075); // 鞋面
      outline.quadraticCurveTo(0.03, 0.08, 0.07, 0.095); // 鞋舌前坡
      outline.lineTo(0.125, 0.1); // 后帮上缘
      outline.quadraticCurveTo(0.135, 0.05, 0.13, 0.0);
      const shoeGeo = new THREE.ExtrudeGeometry(outline,
        { depth: 0.11, bevelEnabled: false, curveSegments: 10 });
      shoeGeo.translate(0, 0, -0.055);
      const shoe = mesh(shoeGeo, shoeM, 0.01, 0.02, 0);
      shoeG.add(shoe);
      shoeG.add(mesh(new THREE.BoxGeometry(0.345, 0.025, 0.12), soleM, -0.02, 0.0125, 0)); // 平鞋底
      shoeG.add(mesh(new THREE.BoxGeometry(0.11, 0.09, 0.105), shoeM, 0.075, 0.095, 0)); // 后帮裹踝
      ankleGroup.add(shoeG);
    } else {
      // 脚蹼：finFan 局部 +X 为蹼尖、XY 为扇面、Z 为厚度；用基变换把扇面放平到地面、
      // 蹼面朝上、厚度转竖直、蹼尖朝 -X。蹼根落在踝后、蹼尖向前探出。
      // 旧坐标（相对髋组）为 (ankleRel.x+0.03=0.03, soleRelY+finHalf)，改相对踝组：
      // x 仍 0.03，y = (soleRelY+finHalf) - (-0.72) = -0.10+finHalf。
      const finG = new THREE.Group();
      const finHalf = 0.045 / 2 + 0.045 * 0.3; // extrude 半厚 + bevel 半厚
      finG.position.set(0.03, soleRelY - ankleRel[1] + finHalf, 0); // = (0.03, -0.10+finHalf, 0)：相对踝点
      const finMesh = finFan(0.46, 0.17, 0.045, isNear ? finM : finFarM, 0, 0, 0, 0, 'round');
      const flatBasis = new THREE.Matrix4().makeBasis(
        new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0));
      finMesh.quaternion.setFromRotationMatrix(flatBasis);
      finG.add(finMesh);
      const ribM = isNear
        ? mat(darkenHex(finHex, 0.8), 0.45)
        : mat(darkenHex(finHex, 0.52), 0.5);
      finG.add(mesh(new THREE.BoxGeometry(0.34, 0.018, 0.032), ribM, -0.2, finHalf + 0.006, 0)); // 蹼面中央棱（朝上）
      finG.add(mesh(new THREE.BoxGeometry(0.16, 0.09, 0.12), darkM, 0.02, finHalf + 0.04, 0)); // 脚掌套
      ankleGroup.add(finG);
      // 踝环：沿小腿方向的一圈深色环，收在踝球上缘。已随小腿移到 kneeGroup 内，
      // 位置取小腿靠踝端 0.85 处即 (0,-0.29,0)，环轴沿小腿方向 (0,-1,0)。
      const calfDir = new THREE.Vector3(0, -1, 0);
      const ankleCuff = mesh(new THREE.TorusGeometry(profile.calfR + 0.004, 0.015, 8, 20),
        darkM, 0, -0.29, 0);
      ankleCuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), calfDir);
      ankleCuff.scale.set(1, 1, 0.75);
      kneeGroup.add(ankleCuff);
    }
    kneeGroup.add(ankleGroup);
    g.add(hip);
  }

  /* ---------- 手臂：肩点在躯干顶部 z=±(torsoR*0.85)，两节链烘持握/端盘姿 ----------
   * 装备行走：双手前伸在胸下同一高度共同握叉（近侧手握前段、远侧手扶后段，
   * 两手收敛到同一条鱼叉轴线上）。chef：上臂前下、肘弯近直角、前臂水平前伸
   * 双掌平托，盘面在两掌之上。袖子一律到腕（潜水服/厨师上衣），手为肤色。 */
  const shoulderBase = torsoC.clone().addScaledVector(torsoAxis, 0.36);
  const handPoses: Record<string, { elbow: [number, number, number]; hand: [number, number, number] }> = chef
    ? {
      1: { elbow: [-0.12, -0.26, -0.03], hand: [-0.44, -0.26, -0.08] }, // armR：前臂水平托盘前缘
      '-1': { elbow: [-0.10, -0.26, 0.12], hand: [-0.40, -0.26, 0.25] }, // armL：前臂水平托盘后缘
    }
    : {
      1: { elbow: [-0.24, -0.18, -0.02], hand: [-0.50, -0.26, -0.10] }, // armR：主握手（前段）
      '-1': twoHand
        ? { elbow: [-0.19, -0.22, 0.14], hand: [-0.34, -0.27, 0.29] } // armL：扶握后段、与主握手同高
        : { elbow: [0.20, -0.24, 0.02], hand: [0.28, -0.50, 0.03] }, // armL 单手模式：垂身后随步摆
    };
  const handWorld: Record<string, THREE.Vector3> = {};
  let armRGroup: THREE.Group | null = null; // 近侧臂组引用：鱼叉/餐盘挂它下面，手随臂摆不脱握
  for (const s of [-1, 1]) {
    const isNear = s > 0;
    const arm = new THREE.Group();
    arm.name = s < 0 ? 'armL' : 'armR';
    arm.position.set(shoulderBase.x, shoulderBase.y, s * profile.torsoR * 0.85);
    const pose = handPoses[String(s)];
    const sleeveM = isNear ? clothM : mat(darkenHex(clothHex, FAR_DARKEN), chef ? 0.7 : 0.55);
    const cuffM = isNear
      ? mat(darkenHex(clothHex, chef ? 0.82 : 0.7), 0.6)
      : mat(darkenHex(clothHex, 0.48), 0.65);
    arm.add(limbSegment([0, 0, 0], pose.elbow, profile.upperArmR, sleeveM)); // 上臂袖
    arm.add(blob(profile.upperArmR * 1.04, profile.upperArmR * 1.04, profile.upperArmR * 1.04,
      sleeveM, 0, 0, 0)); // 肩头咬合球：把肩点与躯干侧面接上
    arm.add(blob(profile.upperArmR * 0.9, profile.upperArmR * 0.9, profile.upperArmR * 0.9,
      sleeveM, pose.elbow[0], pose.elbow[1], pose.elbow[2])); // 肘球
    arm.add(limbSegment(pose.elbow, pose.hand, profile.forearmR,
      chef || !isNear ? sleeveM : sleeveM)); // 前臂袖（两套服装都长袖到腕）
    // 袖口环：前臂近腕处一圈收口环，沿前臂方向套住
    const foreDir = new THREE.Vector3(
      pose.hand[0] - pose.elbow[0], pose.hand[1] - pose.elbow[1], pose.hand[2] - pose.elbow[2]).normalize();
    const cuffPt = new THREE.Vector3(...pose.elbow).lerp(new THREE.Vector3(...pose.hand), 0.78);
    const cuff = mesh(new THREE.TorusGeometry(profile.forearmR + 0.006, 0.014, 8, 20),
      cuffM, cuffPt.x, cuffPt.y, cuffPt.z);
    cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), foreDir);
    cuff.scale.set(1, 1, 0.75);
    arm.add(cuff);
    // 手：装备行走时掌心朝轴握住握把；chef 端盘时翻平掌心朝上托盘
    const hand = buildHand(profile.forearmR * 1.05, isNear ? skinM : skinFarM);
    hand.position.set(pose.hand[0], pose.hand[1], pose.hand[2]);
    if (chef) hand.rotation.x = -Math.PI / 2;
    arm.add(hand);
    handWorld[String(s)] = new THREE.Vector3(
      arm.position.x + pose.hand[0], arm.position.y + pose.hand[1], arm.position.z + pose.hand[2]);
    if (s > 0) armRGroup = arm;
    g.add(arm);
  }

  /* ---------- 鱼叉（装备行走）：挂 armR 组下随近侧臂摆动，轴沿 -X 穿过双掌 ----------
   * 轴线高度/Z 仍按根坐标的双手世界位算（handWorld），因为换算基准就是 armR 原点；
   * harpoon.position 改相对 armR 原点：原根坐标 (0,axisY,axisZ) 减 armR.position，
   * 这样姿态层转 armR 时握把与主握手同摆，不再像挂根组时手脱离握把。
   * harpoon 组本身不命名：姿态层对无人名节点不处理，避免误驱动叉身子件。 */
  if (!chef) {
    const hr = handWorld['1'];
    const hl = handWorld['-1'];
    const axisY = hr.y;
    const axisZ = twoHand ? (hr.z + hl.z) / 2 : hr.z;
    const armRPos = (armRGroup as THREE.Group).position; // 换算基准：armR 在根组的原点
    const harpoon = new THREE.Group();
    harpoon.position.set(0 - armRPos.x, axisY - armRPos.y, axisZ - armRPos.z);
    const shaft = mesh(new THREE.CylinderGeometry(0.026, 0.026, 1.05, 10), metal, -0.82, 0, 0);
    shaft.rotation.z = Math.PI / 2; // 圆柱 Y 轴转到 X：柄轴沿 -X 前后贯通
    harpoon.add(shaft);
    const grip = mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.46, 10), darkM, -0.46, 0, 0);
    grip.rotation.z = Math.PI / 2;
    harpoon.add(grip);
    harpoon.add(fin(0.2, 0.06, 0.06, steel, -1.4, 0, 0, Math.PI / 2)); // 叉尖：锥尖朝 -X
    for (const dy of [-0.045, 0.045]) { // 倒刺：叉尖后方两枚朝后斜的小钩
      harpoon.add(fin(0.09, 0.03, 0.03, steel, -1.31, dy, 0, Math.PI / 2 + (dy > 0 ? -0.7 : 0.7)));
    }
    const reel = mesh(new THREE.TorusGeometry(0.055, 0.016, 8, 20), darkM, -0.44, -0.088, 0);
    harpoon.add(reel); // 卷线器轮：垂在握把下方的一圈小轮，正面圆环读得出
    harpoon.add(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.055, 8), metal, -0.44, -0.045, 0));
    (armRGroup as THREE.Group).add(harpoon); // 挂臂组而非根组：主握手摆动时握把同步跟摆
  }

  /* ---------- 餐盘（chef）：组名 tray 挂 armR 组下，盘心对准双掌中点 ----------
   * 扁圆盘 + 半球罩盖 + 顶钮，盘面水平、罩盖扣在盘面上缘。盘心仍按根坐标
   * 双掌中点算，再减去 armR 原点换成相对臂组坐标，随手端一起摆不脱掌。 */
  if (chef) {
    const armRPos = (armRGroup as THREE.Group).position; // 换算基准：armR 在根组的原点
    const trayG = new THREE.Group();
    trayG.name = 'tray';
    const mid = handWorld['1'].clone().add(handWorld['-1']).multiplyScalar(0.5);
    trayG.position.set(mid.x - 0.03 - armRPos.x, mid.y + 0.075 - armRPos.y, mid.z + 0.02 - armRPos.z);
    trayG.add(mesh(new THREE.CylinderGeometry(0.25, 0.2, 0.04, 28), steel, 0, 0, 0));
    const rim = mesh(new THREE.TorusGeometry(0.24, 0.02, 10, 36), steel, 0, 0.02, 0);
    rim.rotation.x = Math.PI / 2;
    trayG.add(rim);
    const domeCover = mesh(
      new THREE.SphereGeometry(0.215, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
      mat(0xdfe6ef, 0.25, { side: THREE.DoubleSide }), 0, 0.025, 0,
    );
    trayG.add(domeCover);
    trayG.add(mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.06, 12), mat(0x8d99ae, 0.35), 0, 0.26, 0));
    trayG.add(blob(0.048, 0.048, 0.048, mat(0x8d99ae, 0.35), 0, 0.305, 0));
    (armRGroup as THREE.Group).add(trayG); // 挂臂组而非根组：双掌摆动时盘心同步跟摆
  }
  return g;
}
