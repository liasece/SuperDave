/**
 * farm-parts/bed.ts — 养鱼场海藻土床组件：木框育苗床 + 土面垄脊 + 前置灌溉水槽 + 空白名牌板。
 * 正交侧视（相机在 +Z、正面朝相机），+X 右、+Y 上，原点在整体包围盒中心；
 * 包围盒宽 2.6 × 高 1.9（x∈[-1.3,1.3]、y∈[-0.95,0.95]，含名牌板立柱与板顶），
 * 游戏内按约 260×190px 显示。本文件只造“床”不种作物：作物由 farm.ts 以 2D
 * 精灵叠在土面基点线上（分数坐标见下）。
 *
 * 动画节点（组已建好，poseAnim 增量由集成方注册；约定增量在 phase=0 时为 0，
 * 只用相对基姿的摆动/缩放/平移，组原点放在转动中心）：
 *  - bedWater：灌溉水槽，组原点在槽体中心 (-0.02,-0.63,0.47)；水面长条、高光条与
 *    嘴下涟漪圈是其子件，可整体做小幅平移呼吸（水面闪烁）。
 *  - bedGate：左端水门板，组原点在门板左铰链竖轴 (-1.15,-0.625,0.6175)，绕 Y 轴摆；
 *    建议单侧 pulse 向相机开（ry 为负），幅度别超过约 0.45 rad 以免扫到门框立柱。
 *  - bedDrip：竹管弯嘴下滴水点，组原点在嘴下 (0.86,-0.20,0.47)；小泪滴球做脉冲缩放。
 *  - bedWeed0 / bedWeed1：床脚左右野草，组原点在根部 (-1.22,-0.92,0.52) /
 *    (1.22,-0.92,0.52)，绕 Z 轻摆（两簇错相）。
 *
 * 叠字锚点（模型坐标，唯一来源 BED_NAMEPLATE_ANCHOR 与 BED_SOIL_ANCHOR，
 * 随规格 anchors.bedNameplate / bedSoil 进入运行时；运行时取景带 1.12 倍
 * 边距，场景层必须经渲染层换算到画布像素，不能把模型坐标分数直接乘
 * 画布尺寸）：
 *  - 名牌板（1.30×0.30）中心 (0, 0.80)；板面空白留给 2D 叠字。
 *  - 土面作物基点线 y=0.30；土带横跨 x∈[-1.16, 1.16]，三垄中心 x=-0.72/0/0.72。
 *
 * palette（p 可覆盖，缺省为合理色）：wood / woodDark / soil / water。
 * opts.seed 为确定性散布种子（默认 7），所有散布走盆内 LCG，不用 Math.random。
 */
import * as THREE from 'three';
import { farmBeam } from '../finish.ts';
import { mat, mesh, blob, stone, fin, taperedTube } from '../base.ts';

/** 叠字锚点（模型坐标）：名牌板中心与尺寸、土面作物基点线 y。
 *  几何建造与运行时叠字共用这一份常量：改牌位或基线时只改这里，
 *  清单条目会把锚点写入模型规格，场景层只消费换算后的画布坐标。 */
export const BED_NAMEPLATE_ANCHOR = { x: 0, y: 0.8, w: 1.3, h: 0.3 };
export const BED_SOIL_ANCHOR = { y: 0.3 };

export function buildFarmBed(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  // 与 buildScene 同款确定性 LCG：木纹/钉位/土面碎粒的散布只依赖种子，保证重烘焙一致
  let state = (Math.max(1, Math.floor(opts.seed || 7)) >>> 0) || 7;
  const rnd = (): number => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };

  /* ---------- 材质 ---------- */
  const woodM = mat(p.wood ?? 0xcd8851, 0.72); // 床板、脚梁
  const woodDarkM = mat(p.woodDark ?? 0x834539, 0.78); // 角柱、水槽、门框等深色木件
  const soilM = mat(p.soil ?? 0x5d4330, 0.95); // 土层与垄脊
  const soilDarkM = mat(new THREE.Color(p.soil ?? 0x5d4330).multiplyScalar(0.72), 0.95); // 土面碎粒、草根土团
  const grainM = mat(new THREE.Color(p.woodDark ?? 0x834539).multiplyScalar(0.82), 0.85); // 板面木纹短划
  const gapM = mat(0x2f2117, 0.95); // 板缝与接触阴影细条
  const waterM = mat(p.water ?? 0x30bebb, 0.22, { transparent: true, opacity: 0.88 }); // 槽内水体正面带
  const waterTopM = mat(new THREE.Color(p.water ?? 0x30bebb).lerp(new THREE.Color(0xffffff), 0.35), 0.18, { transparent: true, opacity: 0.92 }); // 水面高光与涟漪
  const nailM = mat(0x4a5058, 0.4, { metalness: 0.6 }); // 钉点、铰链条
  const stoneM = mat(0x9aa0a4, 0.85); // 脚边圆石与土面小石
  const stoneDarkM = mat(0x7d848a, 0.85);
  const shellM = mat(0xf3e6c8, 0.5); // 土面贝壳
  const shellDarkM = mat(0xd9c49a, 0.55);
  const bambooM = mat(0xebbc5d, 0.6); // 竹管弯嘴
  const bambooDarkM = mat(0x97855a, 0.65); // 竹节箍
  const leafM = mat(0x5da65a, 0.6); // 野草亮叶（与 buildCrop 默认叶色同口径）
  const weedDarkM = mat(0x3e7c4f, 0.65); // 野草暗叶
  const boardM = mat(0xe9d3a4, 0.7); // 名牌浅木板
  const panelM = mat(0xf7eeda, 0.75); // 名牌空白面板（留给 2D 叠字）

  const B = (parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, rz = 0) => {
    const m = farmBeam(w, h, d, material, x, y, z);
    m.rotation.z = rz;
    parent.add(m);
    return m;
  };
  const nailGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.014, 10);
  const nail = (x: number, y: number, z: number) => {
    const m = mesh(nailGeo, nailM, x, y, z);
    m.rotation.x = Math.PI / 2; // 圆柱轴转到 Z，钉头朝相机
    g.add(m);
    return m;
  };

  /* ---------- 床体框架：脚梁 + 四角柱 + 三条横板 ---------- */
  // 底部两条横脚梁（前、后各一）微微离地：梁底 y=-0.90，地面线由脚边圆石的底 y=-0.95 定，
  // 留 0.05 单位（屏上约 5px）的悬空缝；梁长 2.6 正好撑满包围盒宽（x=±1.3）
  for (const sz of [0.24, -0.24]) B(g, 2.6, 0.12, 0.14, woodDarkM, 0, -0.84, sz);
  nail(-1.22, -0.84, 0.315); nail(1.22, -0.84, 0.315); // 前脚梁两端钉点
  // 四角短柱：前两根在正前方（z=+0.28）深色木、压过板面 0.03，是正面最醒目的两根；
  // 柱顶盖板 y=0.43 只到土面两侧的角上，不挡中央土面
  for (const sx of [-1.16, 1.16]) {
    for (const sz of [0.28, -0.28]) {
      B(g, 0.16, 1.22, 0.16, woodDarkM, sx, -0.23, sz);
      B(g, 0.2, 0.05, 0.2, woodM, sx, 0.405, sz);
    }
  }
  nail(-1.16, 0.12, 0.365); nail(-1.16, -0.5, 0.365); nail(1.16, 0.12, 0.365); nail(1.16, -0.5, 0.365); // 前柱钉点
  // 两侧端板：只在侧面补全床体，正面看不到、但斜看时床帮是闭合的
  for (const sx of [-1.13, 1.13]) B(g, 0.07, 0.92, 0.48, woodM, sx, -0.34, 0);
  // 后板三条与正面同高（背面补全用，正面被床体挡住）
  for (const cy of [-0.02, -0.34, -0.66]) B(g, 2.32, 0.28, 0.08, woodM, 0, cy, -0.29);
  // 正面三条横向木板：板高 0.28、缝 0.04，板底 -0.80、板顶 0.12（顶板上沿接土带）
  const plankCenters = [-0.02, -0.34, -0.66];
  for (const cy of plankCenters) {
    B(g, 2.32, 0.28, 0.08, woodM, 0, cy, 0.29);
    // 板面木纹短划：每板 5 道确定性散布的深色短条，另有一颗木结圆点收口
    for (let i = 0; i < 5; i++) {
      const gx = -0.9 + i * 0.45 + (rnd() - 0.5) * 0.16;
      const gy = cy + (rnd() - 0.5) * 0.15;
      B(g, 0.14 + rnd() * 0.1, 0.02, 0.012, grainM, gx, gy, 0.334, (rnd() - 0.5) * 0.06);
    }
    const knot = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 10), grainM, -0.55 + rnd() * 1.1, cy + (rnd() - 0.5) * 0.12, 0.333);
    knot.rotation.x = Math.PI / 2;
    g.add(knot);
    nail(-1.0, cy, 0.334); nail(1.0, cy, 0.334); // 板端钉点（靠角柱内侧）
  }
  // 板缝深色细条：两条板间缝 + 土带与顶板交界的压痕条，均贴在正面板面（z=0.33）上微微外伸
  for (const gy of [-0.18, -0.5]) B(g, 2.32, 0.045, 0.02, gapM, 0, gy, 0.332);
  B(g, 2.32, 0.03, 0.02, gapM, 0, 0.115, 0.331);

  /* ---------- 土面：深褐土带 + 三垄 + 碎粒/小石/贝壳 ---------- */
  // 土层正面带 y∈[0.12,0.30]：箱深 0.64、前面 z=0.32，比木板面（0.33）略退 0.01，
  // 读作木框里填满的土，而不是贴在框外的一层皮。土面线（箱顶 y=0.30）就是作物基点线。
  const SOIL_TOP = BED_SOIL_ANCHOR.y;
  B(g, 2.32, 0.18, 0.64, soilM, 0, 0.21, 0);
  // 土带正面碎粒：12 颗扁球半嵌在带面（z=0.322），颜色深浅交替，示意翻松的土面
  for (let i = 0; i < 12; i++) {
    const px = -0.98 + i * 0.178 + (rnd() - 0.5) * 0.07;
    const py = 0.16 + rnd() * 0.09;
    g.add(stone(0.02 + rnd() * 0.018, 0.014 + rnd() * 0.01, 0.012, i % 3 === 2 ? stoneDarkM : soilDarkM, px, py, 0.322));
  }
  // 三条垄脊：x=-0.72/0/+0.72 三列纵排（沿 Z），每列 4 颗低扁球半埋进土面线（中心 y=0.30、顶 0.35），
  // 正面只看得见最前一颗隆起的垄头；尺寸用 rnd 确定性微变，不用 Math.random
  for (const rxC of [-0.72, 0, 0.72]) {
    for (let j = 0; j < 4; j++) {
      const rzC = -0.21 + j * 0.14;
      g.add(blob(0.155 + rnd() * 0.02, 0.05, 0.1, soilM, rxC + (rnd() - 0.5) * 0.015, SOIL_TOP, rzC));
    }
  }
  // 土面小石：落在垄间空隙（x=±0.36 一带与两端），半埋在土面线上
  const soilStones: Array<[number, number, number, number]> = [[-0.36, -0.1, 0.028, 0], [0.38, 0.12, 0.024, 1], [-0.97, 0.16, 0.026, 1], [0.97, -0.14, 0.022, 0]];
  for (const [sxC, szC, sr, alt] of soilStones) {
    g.add(stone(sr, sr * 0.7, sr * 0.85, alt ? stoneM : stoneDarkM, sxC, SOIL_TOP + 0.002, szC));
  }
  // 土面贝壳三颗：扁球底 + 小一道脊，落在垄间，颜色比土面亮很多，好在深色土上读出来
  for (const [sxC, szC] of [[-0.52, 0.2], [0.3, 0.22], [0.82, 0.1]] as Array<[number, number]>) {
    g.add(blob(0.045, 0.018, 0.032, shellM, sxC, SOIL_TOP + 0.002, szC));
    g.add(blob(0.02, 0.01, 0.014, shellDarkM, sxC, SOIL_TOP + 0.016, szC));
  }

  /* ---------- 灌溉水槽：槽体 + bedWater + 水门 + 竹管弯嘴 ---------- */
  // 槽体挂在床前下沿（正面压住最下一条板的上半区）：底板 y∈[-0.73,-0.67]、前壁 y∈[-0.73,-0.60]，
  // 水面带 y∈[-0.595,-0.54] 露在前壁上沿之上，正面看是一条蓝灰长条（ elevation 式读法，与土带一致）
  B(g, 2.3, 0.06, 0.26, woodDarkM, -0.02, -0.7, 0.47); // 槽底板 x∈[-1.17,1.13]
  B(g, 2.3, 0.13, 0.07, woodDarkM, -0.02, -0.665, 0.565); // 前壁
  B(g, 0.06, 0.2, 0.26, woodDarkM, -1.14, -0.63, 0.47); // 左端封板（水门框的右界在门板处）
  B(g, 0.06, 0.2, 0.26, woodDarkM, 1.1, -0.63, 0.47); // 右端封板
  for (const sx of [-0.8, 0.8]) B(g, 0.1, 0.05, 0.26, woodDarkM, sx, -0.755, 0.44); // 槽下托板，顶面接槽底板底
  // bedWater 组：原点在槽体中心 (-0.02,-0.63,0.47)，水面子件用相对坐标随组整体呼吸
  const waterG = new THREE.Group();
  waterG.name = 'bedWater';
  waterG.position.set(-0.02, -0.63, 0.47);
  g.add(waterG);
  const waterBody = mesh(new THREE.BoxGeometry(2.14, 0.055, 0.23), waterM, 0.01, 0.0625, 0.005);
  waterG.add(waterBody); // 世界 x∈[-1.08,1.06]、y∈[-0.595,-0.54]、z∈[0.36,0.59]
  waterG.add(mesh(new THREE.BoxGeometry(2.14, 0.012, 0.23), waterTopM, 0.01, 0.096, 0.005)); // 水面高光薄层（顶 y=-0.528）
  for (let i = 0; i < 5; i++) {
    // 水面正面高光短划：5 道确定性散布的亮条贴在水带前脸（世界 z≈0.595）
    const gx = -0.85 + i * 0.42 + (rnd() - 0.5) * 0.12;
    waterG.add(mesh(new THREE.BoxGeometry(0.07 + rnd() * 0.05, 0.014, 0.01), waterTopM, gx, 0.05 + (rnd() - 0.5) * 0.012, 0.125));
  }
  // 嘴下两圈涟漪：落在滴水点 x=0.86 的正下方水面上（组相对坐标 x=0.88）
  for (const [rr, tube] of [[0.04, 0.009], [0.065, 0.006]] as Array<[number, number]>) {
    const ring = mesh(new THREE.TorusGeometry(rr, tube, 8, 24), waterTopM, 0.88, 0.1, 0);
    ring.rotation.x = Math.PI / 2; // 圆环放平到水面
    waterG.add(ring);
  }
  // 左端水门：门框两根立柱钉在前壁面上，夹住门板；门板是 bedGate 唯一子件群
  B(g, 0.05, 0.22, 0.035, woodDarkM, -1.185, -0.62, 0.6175);
  B(g, 0.05, 0.22, 0.035, woodDarkM, -0.815, -0.62, 0.6175);
  // bedGate 组：原点在门板左铰链竖轴 (-1.15,-0.625,0.6175)，门板相对坐标 x∈[0,0.28] 向右伸，绕 Y 摆
  const gateG = new THREE.Group();
  gateG.name = 'bedGate';
  gateG.position.set(-1.15, -0.625, 0.6175);
  g.add(gateG);
  B(gateG, 0.28, 0.19, 0.025, woodM, 0.14, 0, 0); // 水门板（世界 x∈[-1.15,-0.87]、y∈[-0.72,-0.53]）
  B(gateG, 0.24, 0.035, 0.012, woodDarkM, 0.14, 0.055, 0.018); // 门面上下两道横档
  B(gateG, 0.24, 0.035, 0.012, woodDarkM, 0.14, -0.055, 0.018);
  B(gateG, 0.06, 0.028, 0.01, nailM, 0.025, 0.06, 0.016); // 铰链条（靠铰链边）
  B(gateG, 0.06, 0.028, 0.01, nailM, 0.025, -0.06, 0.016);
  B(gateG, 0.03, 0.03, 0.04, woodDarkM, 0.175, 0, 0.03); // 把手支脚两只
  B(gateG, 0.03, 0.03, 0.04, woodDarkM, 0.235, 0, 0.03);
  const grip = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.11, 10), woodDarkM, 0.205, 0, 0.052);
  grip.rotation.z = Math.PI / 2; // 把手横杆沿门板左右向
  gateG.add(grip);
  // 右端竹管弯嘴：立管自脚梁右端（半埋进脚梁当锚口）升起，顶部向左弯、嘴口朝下对准水槽 x=0.86
  const bambooPts: Array<[number, number, number]> = [
    [1.22, -0.88, 0.3], [1.21, -0.45, 0.42], [1.18, -0.05, 0.47], [1.1, 0.2, 0.47],
    [0.95, 0.26, 0.47], [0.87, 0.17, 0.47], [0.855, 0.03, 0.47], [0.86, -0.12, 0.47],
  ];
  g.add(taperedTube(bambooPts, (t: number) => 0.055 - 0.019 * t, bambooM, 64, 12));
  const collar1 = mesh(new THREE.TorusGeometry(0.057, 0.013, 8, 20), bambooDarkM, 1.185, -0.18, 0.47);
  collar1.rotation.x = Math.PI / 2; // 立管竖段的一道竹节箍
  g.add(collar1);
  const collar2 = mesh(new THREE.TorusGeometry(0.045, 0.011, 8, 20), bambooDarkM, 0.856, -0.05, 0.47);
  collar2.rotation.x = Math.PI / 2; // 嘴口上一道竹节箍
  g.add(collar2);
  const mouthRim = mesh(new THREE.TorusGeometry(0.034, 0.009, 8, 20), bambooDarkM, 0.86, -0.115, 0.47);
  mouthRim.rotation.x = Math.PI / 2;
  g.add(mouthRim);
  B(g, 0.05, 0.05, 0.14, woodDarkM, 1.18, -0.08, 0.41); // 立管绑带：从床面伸到竹管，把管拉在右前柱上
  nail(1.18, -0.08, 0.485);
  // bedDrip 组：原点在嘴下滴水点 (0.86,-0.20,0.47)，泪滴球 + 上尖小锥，整体脉冲缩放
  const dripG = new THREE.Group();
  dripG.name = 'bedDrip';
  dripG.position.set(0.86, -0.2, 0.47);
  g.add(dripG);
  dripG.add(blob(0.02, 0.032, 0.02, waterTopM, 0, -0.035, 0));
  dripG.add(mesh(new THREE.ConeGeometry(0.015, 0.035, 12), waterTopM, 0, 0.002, 0)); // 泪滴上尖（锥尖朝上）
  dripG.add(blob(0.011, 0.014, 0.011, waterM, 0, -0.115, 0)); // 将落未落的小滴

  /* ---------- 名牌：床后双立柱 + 空白浅木板 ---------- */
  // 立柱在床后（z=-0.45）x=±0.52，从土带后方升起：下段被床体挡住，只在土面线与板底之间的
  // 缝隙里露出 0.35 高，两根都靠边、不挡土面中央；柱顶藏进板后（柱顶 0.93 < 板顶 0.95）
  for (const sx of [-0.52, 0.52]) B(g, 0.07, 0.78, 0.07, woodDarkM, sx, 0.54, -0.45);
  // 名牌板：宽 1.3、高 0.3、厚 0.06，中心 (0,0.80,-0.38)，板顶 y=0.95 正好是包围盒上沿；
  // 面板是空白浅色层（z 前脸 -0.335），深色边框四条把面板围在中间，中心不加任何划痕
  B(g, BED_NAMEPLATE_ANCHOR.w, BED_NAMEPLATE_ANCHOR.h, 0.06, boardM, BED_NAMEPLATE_ANCHOR.x, SIGN_BOARD_Y, -0.38);
  B(g, 1.16, 0.2, 0.015, panelM, BED_NAMEPLATE_ANCHOR.x, SIGN_BOARD_Y, -0.3425);
  B(g, 1.32, 0.045, 0.03, woodDarkM, 0, SIGN_BOARD_Y + 0.1275, -0.335); // 上框条（顶边与板顶齐平 0.95）
  B(g, 1.32, 0.045, 0.03, woodDarkM, 0, SIGN_BOARD_Y - 0.1275, -0.335); // 下框条
  B(g, 0.045, 0.3, 0.03, woodDarkM, -0.6375, SIGN_BOARD_Y, -0.335); // 左框条
  B(g, 0.045, 0.3, 0.03, woodDarkM, 0.6375, SIGN_BOARD_Y, -0.335); // 右框条
  for (const sx of [-0.52, 0.52]) {
    // 板底框条上的固定钉落在立柱正上方，不进面板文字区
    const bolt = mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.014, 10), nailM, sx, SIGN_BOARD_Y - 0.1275, -0.318);
    bolt.rotation.x = Math.PI / 2;
    g.add(bolt);
  }

  /* ---------- 角落野草与脚边圆石 ---------- */
  // 野草沿用 buildScene 海草簇的 fin 扇形读法：5 片叶自根部向外扇开、叶长确定性递变；
  // 两簇整体向床中央倾（sx 把扇形偏向内侧），叶梢不冲出包围盒侧边（|x|≤1.3）
  const weed = (name: string, rootX: number, sx: number) => {
    const wg = new THREE.Group();
    wg.name = name;
    wg.position.set(rootX, -0.92, 0.52); // 组原点在根部，绕根摆动
    g.add(wg);
    wg.add(blob(0.06, 0.035, 0.05, soilDarkM, 0, 0.012, 0)); // 根部土团
    const fans = [-0.32, -0.16, 0, 0.16, 0.32];
    fans.forEach((off, i) => {
      const len = 0.24 + ((i * 37) % 10) / 10 * 0.09; // 0.24–0.32 确定性叶长
      const ang = Math.PI / 2 + off + sx * 0.24; // sx=-1（左簇）时向中央正倾
      const dx = Math.cos(ang), dy = Math.sin(ang);
      wg.add(fin(len, 0.075, 0.028, i % 2 ? weedDarkM : leafM, dx * len * 0.5, dy * len * 0.5, ((i * 53) % 10) / 10 * 0.04 - 0.02, ang));
    });
    // 两片矮侧芽垫在主叶根部两侧，让簇脚不露空
    for (const side of [-1, 1]) {
      const ang = Math.PI / 2 + side * 0.55 + sx * 0.24;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      wg.add(fin(0.15, 0.05, 0.024, side < 0 ? leafM : weedDarkM, dx * 0.075, dy * 0.075, 0.015 * side, ang));
    }
    return wg;
  };
  weed('bedWeed0', -1.22, -1);
  weed('bedWeed1', 1.22, 1);
  // 脚边圆石每侧两颗：中心高按各自 ry 反推、底边齐落 y=-0.95（包围盒下沿），
  // 与微微离地的脚梁（底 -0.90）拉开 5px 高差，地面感靠石与草根、不是靠梁
  g.add(stone(0.09, 0.07, 0.08, stoneM, -1.16, -0.88, 0.34));
  g.add(stone(0.06, 0.045, 0.05, stoneDarkM, -0.96, -0.905, 0.46));
  g.add(stone(0.085, 0.055, 0.075, stoneDarkM, 1.14, -0.895, 0.36));
  g.add(stone(0.055, 0.04, 0.045, stoneM, 0.96, -0.91, 0.48));
  return g;
}

const SIGN_BOARD_Y = BED_NAMEPLATE_ANCHOR.y; // 名牌板中心高由锚点常量给出，板顶 0.95＝包围盒上沿
