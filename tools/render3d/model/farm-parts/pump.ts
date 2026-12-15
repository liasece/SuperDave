/**
 * 过滤泵站独立模型（2026-12-11 组件拆分，用户点名）。
 *
 * 泵站原来与杂物堆、灯柱共同位于道具合集文件。拆分后泵站有自己的建造器、清单条目与预览尺寸，修改阀门轮、表针或水桶时不需要触碰其他道具。动画节点为 pumpWheel、pumpGauge 与 pumpBucketWater。
 * 本文件只依赖 base.ts 原语，确定性造型，不使用 Math.random。正交侧视，
 * 相机在 +Z、正面朝相机，+X 向右、+Y 向上；建造器返回 THREE.Group，
 * 原点位于包围盒中心，初始姿态即 phase=0 基姿，增量由 scene.ts 注册。
 */
import * as THREE from 'three';
import { farmBeam } from '../finish.ts';
import { mat, mesh, blob, taperedTube, limbSegment } from '../base.ts';

/* ---------- 本文件局部小工具（只服务独立过滤泵站，不导出） ---------- */
/** 往 parent 加一个盒体并可选绕 Z 倾斜，返回该 mesh。 */
function box(parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, rz = 0) {
  const m = farmBeam(w, h, d, material, x, y, z);
  m.rotation.z = rz;
  parent.add(m);
  return m;
}
/** 圆柱轴向沿 X（电机筒、铰链轴等横向件）。 */
function cylX(parent: THREE.Object3D, r1: number, r2: number, len: number, material: THREE.Material, x: number, y: number, z: number, seg = 18) {
  const m = mesh(new THREE.CylinderGeometry(r1, r2, len, seg), material, x, y, z);
  m.rotation.z = Math.PI / 2;
  parent.add(m);
  return m;
}
/** 圆柱轴向沿 Z（朝相机的泵头、表盘、轮毂等）。 */
function cylZ(parent: THREE.Object3D, r1: number, r2: number, len: number, material: THREE.Material, x: number, y: number, z: number, seg = 24) {
  const m = mesh(new THREE.CylinderGeometry(r1, r2, len, seg), material, x, y, z);
  m.rotation.x = Math.PI / 2;
  parent.add(m);
  return m;
}
/** 水平躺平的圆环（箍在竖筒身上，环面水平）。 */
function hoopFlat(parent: THREE.Object3D, r: number, tube: number, material: THREE.Material, x: number, y: number, z: number) {
  const m = mesh(new THREE.TorusGeometry(r, tube, 10, 32), material, x, y, z);
  m.rotation.x = Math.PI / 2;
  parent.add(m);
  return m;
}
/** 正面钉点/铆点：压扁小球贴在 +Z 面上。 */
function nail(parent: THREE.Object3D, x: number, y: number, z: number, material: THREE.Material, r = 0.016) {
  const m = blob(r, r, r * 0.55, material, x, y, z);
  parent.add(m);
  return m;
}
/** 阴影凹槽短板条：贴正面的一条深色细线（板缝、散热口、木纹短划共用）。 */
function groove(parent: THREE.Object3D, w: number, h: number, material: THREE.Material, x: number, y: number, z: number, rz = 0) {
  return box(parent, w, h, 0.012, material, x, y, z, rz);
}

/* ================= 独立过滤泵站 ================= */
/**
 * 过滤泵站：整体宽约 1.4、高 1.5，原点包围盒中心（x±0.70、y±0.75）。
 * 栈板底座托着方箱泵体，箱面圆柱泵头、顶部水平电机筒、两根弯管探口，右侧地面一只带水面桶。
 * 配色键：p.wood、p.woodDark、p.pumpBody（泵箱）、p.motor（电机）、p.pipe（管路）、
 *         p.metal（法兰/阀体）、p.red（阀门轮）、p.bucket（水桶）、p.water（桶内水面）。
 * 动画节点：'pumpWheel'（原点在轮中心，绕 Z 转）、'pumpGauge'（原点在表盘中心，只含表针子组绕 Z 摆）、
 *           'pumpBucketWater'（原点在水面中心，水面盘+涟漪缩放脉冲）。
 */
export function buildFarmPump(p: any = {}, opts: any = {}) {
  void opts;
  const g = new THREE.Group();
  const wood = mat(p.wood ?? 0xa87d54, 0.72);
  const woodDark = mat(p.woodDark ?? 0x6e4f33, 0.72);
  const bodyM = mat(p.pumpBody ?? 0x5d8aa8, 0.5);
  const bodyDarkM = mat(p.pumpBodyDark ?? 0x40657d, 0.55);
  const motorM = mat(p.motor ?? 0x3e7d86, 0.45);
  const pipeM = mat(p.pipe ?? 0x9db4bd, 0.35);
  const metalM = mat(p.metal ?? 0x707b86, 0.35);
  const darkM = mat(0x2c343c, 0.5);
  const redM = mat(p.red ?? 0xc73e33, 0.45);
  const bucketM = mat(p.bucket ?? 0x7fb069, 0.55);
  const waterM = mat(p.water ?? 0x6fc3df, 0.25);
  const nailM = mat(0xd8dee4, 0.3);

  // 栈板底座：三根枕木脚 + 三块垫块 + 顶面铺板，底面正好落在 y=-0.75
  for (const sz of [-0.21, 0, 0.21]) {
    box(g, 1.0, 0.07, 0.1, woodDark, -0.2, -0.715, sz);
  }
  for (const bx of [-0.58, -0.2, 0.18]) {
    box(g, 0.12, 0.08, 0.52, wood, bx, -0.64, 0);
  }
  box(g, 1.0, 0.06, 0.6, wood, -0.2, -0.57, 0);
  // 铺板正面分缝：四道竖向暗缝把前缘切成四块板，示意拼板
  grooveSeams: {
    for (const gx of [-0.45, -0.2, 0.05]) {
      groove(g, 0.016, 0.055, woodDark, gx, -0.57, 0.302);
    }
  }
  // 泵箱体：方箱坐在栈板上（底 y=-0.53、顶 y=0.09），正面嵌一块深色面板，面板上散热口+铭牌+四角螺丝
  const boxX = -0.28, boxY = -0.22;
  box(g, 0.64, 0.62, 0.52, bodyM, boxX, boxY, -0.02);
  box(g, 0.66, 0.05, 0.54, bodyDarkM, boxX, boxY + 0.335, -0.02); // 箱顶盖缘压条（略宽于箱身，收住顶口）
  box(g, 0.52, 0.48, 0.025, bodyDarkM, boxX - 0.04, boxY - 0.02, 0.245);
  for (const vy of [-0.16, -0.095, -0.03]) {
    groove(g, 0.2, 0.026, darkM, boxX - 0.16, boxY + vy, 0.26);
  }
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      nail(g, boxX - 0.04 + sx * 0.22, boxY - 0.02 + sy * 0.20, 0.26, nailM, 0.014);
    }
  }
  // 铭牌：面板右上空白小牌，牌面两道浅灰短划示意铭文行（不挡阀门轮，压在轮与散热口之间的空位）
  box(g, 0.17, 0.105, 0.014, mat(0xf2ede0, 0.45), boxX + 0.14, boxY + 0.12, 0.262);
  groove(g, 0.11, 0.014, mat(0x8a93a0, 0.5), boxX + 0.14, boxY + 0.145, 0.271);
  groove(g, 0.08, 0.014, mat(0x8a93a0, 0.5), boxX + 0.14, boxY + 0.108, 0.271);
  // 排水嘴：泵头下方一截垂管，管口朝下带小锥口（过滤泵排污口的常见形）
  g.add(limbSegment([-0.44, -0.24, 0.28], [-0.44, -0.42, 0.30], 0.018, pipeM));
  g.add(mesh(new THREE.CylinderGeometry(0.014, 0.028, 0.05, 12), metalM, -0.44, -0.45, 0.305));

  // 圆柱泵头：箱面左上圆筒盘（轴朝 +Z），外圈压环+中心轴帽，六颗螺栓沿圆周锁盘
  cylZ(g, 0.17, 0.17, 0.12, bodyDarkM, -0.44, -0.08, 0.28);
  g.add(mesh(new THREE.TorusGeometry(0.155, 0.02, 10, 28), metalM, -0.44, -0.08, 0.345));
  cylZ(g, 0.06, 0.06, 0.07, metalM, -0.44, -0.08, 0.36);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    nail(g, -0.44 + Math.cos(a) * 0.13, -0.08 + Math.sin(a) * 0.13, 0.35, nailM, 0.015);
  }
  // 进水弯管：自箱顶左侧上探再微折，taperedTube 变径弯管，管口朝上用法兰盘+暗口收尾
  const intake = taperedTube(
    [[-0.50, 0.02, 0.16], [-0.55, 0.26, 0.16], [-0.55, 0.48, 0.16], [-0.50, 0.65, 0.16]],
    (t) => 0.052 + t * 0.012,
    pipeM, 24, 12,
  );
  g.add(intake);
  box(g, 0.05, 0.16, 0.05, metalM, -0.54, 0.14, 0.16); // 管夹支座：把进水管锁回箱顶左缘
  g.add(mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 20), metalM, -0.49, 0.69, 0.16));
  hoopFlat(g, 0.07, 0.014, darkM, -0.49, 0.712, 0.16);
  g.add(mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.012, 16), darkM, -0.49, 0.708, 0.16));
  // 水平电机：圆筒横躺在箱顶右侧，筒身四道散热环箍，右端收锥形端盖，顶部接线盒+电缆下行入箱
  cylX(g, 0.125, 0.125, 0.52, motorM, -0.05, 0.22, -0.04);
  for (const fx of [-0.24, -0.14, -0.04, 0.06, 0.16]) {
    cylX(g, 0.145, 0.145, 0.026, bodyDarkM, fx, 0.22, -0.04);
  }
  cylX(g, 0.09, 0.115, 0.09, bodyDarkM, 0.25, 0.22, -0.04);
  cylX(g, 0.105, 0.105, 0.07, bodyDarkM, -0.34, 0.22, -0.04);
  box(g, 0.17, 0.075, 0.13, darkM, -0.02, 0.365, -0.04);
  g.add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.05, 10), metalM, -0.02, 0.41, -0.04));
  const cable = taperedTube(
    [[-0.02, 0.42, -0.08], [-0.28, 0.24, -0.22], [-0.44, -0.18, -0.26], [-0.40, -0.50, -0.12]],
    () => 0.016,
    darkM, 20, 8,
  );
  g.add(cable);
  // 出水弯管：自箱体右侧面出管，折向右上再竖起，口部小法兰朝上（与进水管一粗一细、一高一矮分开）
  const outlet = taperedTube(
    [[0.04, -0.30, 0.10], [0.20, -0.28, 0.10], [0.27, -0.12, 0.10], [0.27, 0.07, 0.10]],
    (t) => 0.046 - t * 0.006,
    pipeM, 20, 12,
  );
  g.add(outlet);
  g.add(blob(0.052, 0.06, 0.052, metalM, 0.20, -0.28, 0.10));
  hoopFlat(g, 0.058, 0.013, metalM, 0.27, 0.115, 0.10);
  g.add(mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.03, 18), metalM, 0.27, 0.10, 0.10));
  g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 14), darkM, 0.27, 0.118, 0.10));

  // 阀门轮组（名 pumpWheel）：原点在轮中心，含轮圈、两根十字辐条（四辐）、轴帽与一根把手柄
  box(g, 0.11, 0.11, 0.06, metalM, -0.02, -0.40, 0.26); // 阀体座（静态件留在组外，轮组只转轮子本身）
  cylZ(g, 0.035, 0.045, 0.1, darkM, -0.02, -0.40, 0.30, 14);
  const wheelG = new THREE.Group();
  wheelG.name = 'pumpWheel';
  wheelG.position.set(-0.02, -0.40, 0.39);
  wheelG.add(mesh(new THREE.TorusGeometry(0.125, 0.02, 10, 28), redM, 0, 0, 0));
  for (const ra of [0.35, 0.35 + Math.PI / 2]) {
    const spoke = box(wheelG, 0.235, 0.024, 0.024, redM, 0, 0, 0);
    spoke.rotation.z = ra;
  }
  cylZ(wheelG, 0.034, 0.034, 0.055, darkM, 0, 0, 0, 14);
  // 把手柄：立在轮圈一点上朝 +Z 探出，柄端圆头把手（拧阀门时手捏处）
  const ha = 0.7;
  cylZ(wheelG, 0.015, 0.015, 0.085, darkM, Math.cos(ha) * 0.125, Math.sin(ha) * 0.125, 0.045, 10);
  wheelG.add(blob(0.022, 0.022, 0.03, darkM, Math.cos(ha) * 0.125, Math.sin(ha) * 0.125, 0.09));
  g.add(wheelG);

  // 压强表：表盘+边框+刻度是静态件，表针单独包进 pumpGauge 组（原点在盘心），只摆针不转盘
  g.add(limbSegment([0.08, 0.08, 0.16], [0.15, 0.27, 0.22], 0.016, metalM));
  const gaugeX = 0.16, gaugeY = 0.34;
  cylZ(g, 0.105, 0.105, 0.03, mat(0xf7f3e8, 0.35), gaugeX, gaugeY, 0.24);
  g.add(mesh(new THREE.TorusGeometry(0.105, 0.018, 10, 28), metalM, gaugeX, gaugeY, 0.255));
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + (i / 4 - 0.5) * 1.9;
    const tick = groove(g, 0.012, 0.026, darkM, gaugeX + Math.cos(a) * 0.078, gaugeY + Math.sin(a) * 0.078, 0.258);
    tick.rotation.z = a - Math.PI / 2;
  }
  const redArc = mesh(new THREE.TorusGeometry(0.08, 0.011, 8, 20, 0.85), redM, gaugeX, gaugeY, 0.258);
  redArc.rotation.z = Math.PI / 2 - 0.95 + 1.55; // 红区弧压在刻度右上段
  g.add(redArc);
  const needleG = new THREE.Group();
  needleG.name = 'pumpGauge';
  needleG.position.set(gaugeX, gaugeY, 0.27);
  needleG.rotation.z = -0.55; // 基姿针尖指向右上（约 0.7 压力位），phase=0 时增量为 0 即停在此位
  box(needleG, 0.015, 0.088, 0.012, darkM, 0, 0.035, 0);
  box(needleG, 0.02, 0.028, 0.012, darkM, 0, -0.022, 0); // 配重短尾
  cylZ(needleG, 0.02, 0.02, 0.03, redM, 0, 0, 0.004, 12);
  g.add(needleG);

  // 旁置水桶：地面右侧圆筒（上宽下窄）+双箍+提手弧，桶内水面单独成组（名 pumpBucketWater，原点在水面中心）
  const bkX = 0.50, bkZ = 0.10;
  g.add(mesh(new THREE.CylinderGeometry(0.175, 0.135, 0.36, 24), bucketM, bkX, -0.57, bkZ));
  hoopFlat(g, 0.175, 0.016, darkM, bkX, -0.395, bkZ);
  hoopFlat(g, 0.162, 0.012, bodyDarkM, bkX, -0.50, bkZ);
  hoopFlat(g, 0.146, 0.012, bodyDarkM, bkX, -0.65, bkZ);
  for (const rx2 of [-0.08, 0, 0.08]) {
    const rib = box(g, 0.02, 0.30, 0.014, mat(p.bucketRib ?? 0x679a52, 0.55), bkX + rx2, -0.57, bkZ + Math.sqrt(0.155 * 0.155 - rx2 * rx2) - 0.004);
    rib.rotation.x = 0.11; // 跟着桶壁内收斜贴
  }
  const handle = mesh(new THREE.TorusGeometry(0.165, 0.014, 8, 24, Math.PI), darkM, bkX, -0.40, bkZ);
  handle.rotation.z = -0.16;
  handle.rotation.y = 0.12;
  g.add(handle);
  box(g, 0.16, 0.09, 0.012, mat(0xf2ede0, 0.5), bkX, -0.55, bkZ + 0.158); // 桶身空白标签（无字，留白）
  const waterG = new THREE.Group();
  waterG.name = 'pumpBucketWater';
  waterG.position.set(bkX, -0.44, bkZ);
  waterG.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.018, 24), waterM, 0, 0, 0));
  hoopFlat(waterG, 0.085, 0.008, mat(0xbfe6f5, 0.3), 0, 0.012, 0);
  hoopFlat(waterG, 0.045, 0.007, mat(0xbfe6f5, 0.3), 0.01, 0.013, 0.005);
  waterG.add(blob(0.05, 0.007, 0.02, mat(0xeaf7fd, 0.25), -0.055, 0.013, 0.035));
  g.add(waterG);
  return g;
}

