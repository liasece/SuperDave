/**
 * 养殖杂物堆独立模型（2026-12-11 组件拆分，用户点名）。
 *
 * 杂物堆原来与泵站、灯柱共同位于道具合集文件。拆分后杂物堆有自己的建造器、清单条目与预览尺寸，修改木箱、饲料袋、鱼食桶盖或纸签时不需要触碰其他道具。动画节点为 crateLid 与 crateTag。
 * 本文件只依赖 base.ts 原语，确定性造型，不使用 Math.random。正交侧视，
 * 相机在 +Z、正面朝相机，+X 向右、+Y 向上；建造器返回 THREE.Group，
 * 原点位于包围盒中心，初始姿态即 phase=0 基姿，增量由 scene.ts 注册。
 */
import * as THREE from 'three';
import { farmBeam } from '../finish.ts';
import { mat, mesh, blob, fin, taperedTube } from '../base.ts';

/* ---------- 本文件局部小工具（只服务养殖杂物堆，不导出） ---------- */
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

/* ================= 养殖杂物堆 ================= */
/**
 * 养殖杂物堆：整体宽约 1.7、高 1.6，原点包围盒中心（x±0.85、y±0.80）。
 * 两只木箱打底（板缝+十字条+钉点），箱上饲料袋（扁球+扎口+空白标签），右侧鱼食桶半开盖，袋口系绳挂纸签。
 * 配色键：p.wood、p.woodDark、p.sack（饲料袋）、p.label（标签/纸签）、
 *         p.bucketFood（鱼食桶）、p.lid（桶盖）、p.rope（扎绳/系绳）。
 * 动画节点：'crateLid'（原点在盖铰链边，绕 X 开合，基姿半开 rx=-0.62）、
 *           'crateTag'（原点在系绳端即袋口扎绳处，纸签同组绕 Z 轻摆）。
 */
export function buildFarmCrates(p: any = {}, opts: any = {}) {
  void opts;
  const g = new THREE.Group();
  const wood = mat(p.wood ?? 0xb0824f, 0.72);
  const wood2 = mat(p.crate2 ?? 0x9c7448, 0.72);
  const woodDark = mat(p.woodDark ?? 0x6e4f33, 0.75);
  const sackM = mat(p.sack ?? 0xd9bd8a, 0.8);
  const sackDarkM = mat(p.sackDark ?? 0xb89a68, 0.85);
  const labelM = mat(p.label ?? 0xf4eddb, 0.6);
  const bucketM = mat(p.bucketFood ?? 0x3f7f9e, 0.5);
  const bucketDarkM = mat(p.bucketDark ?? 0x2e6178, 0.55);
  const lidM = mat(p.lid ?? 0xf0a832, 0.5);
  const ropeM = mat(p.rope ?? 0xa8845c, 0.85);
  const nailM = mat(0x4a4238, 0.45);

  // 木箱一只：箱身+正面三道横板缝+边框竖横条+十字斜条+钉点，组原点在箱中心供整体微转 yaw 做摆放感
  const makeCrate = (cx: number, material: THREE.Material, ry: number) => {
    const c = new THREE.Group();
    c.position.set(cx, -0.46, 0);
    c.rotation.y = ry;
    c.add(mesh(new THREE.BoxGeometry(0.66, 0.68, 0.54), material, 0, 0, 0));
    // 正面横板：三块横板凸出箱面，缝间留暗线
    for (const py of [-0.205, 0, 0.205]) {
      box(c, 0.62, 0.19, 0.022, material, 0, py, 0.278);
    }
    for (const sy of [-0.102, 0.102]) {
      groove(c, 0.62, 0.02, woodDark, 0, sy, 0.29);
    }
    // 边框条：左右竖条+上下横条压住板缘，钉点点在框条交角处
    for (const sx of [-1, 1]) {
      box(c, 0.075, 0.68, 0.028, woodDark, sx * 0.285, 0, 0.285);
      box(c, 0.075, 0.68, 0.028, woodDark, sx * 0.285, 0, -0.285);
    }
    for (const sy of [-1, 1]) {
      box(c, 0.66, 0.075, 0.028, woodDark, 0, sy * 0.30, 0.285);
    }
    // 十字条：两根斜条在正面交叉成 X，长度收到框内不探出箱角
    for (const a of [0.80, -0.80]) {
      const bar = box(c, 0.60, 0.08, 0.02, woodDark, 0, 0, 0.30);
      bar.rotation.z = a;
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        nail(c, sx * 0.285, sy * 0.30, 0.302, nailM, 0.016);
      }
    }
    // 顶缘压条：箱口一道封边，侧面也走到后缘（顶视时收住箱口轮廓）
    box(c, 0.70, 0.05, 0.58, woodDark, 0, 0.355, 0);
    g.add(c);
    return c;
  };
  makeCrate(-0.47, wood, 0.04);
  makeCrate(0.19, wood2, -0.05);

  // 饲料袋：压扁球体坐进左箱顶面，腰间两圈缝线绳，袋口小锥扎口+绳结+两只耳朵尖，顶高约 y=0.78
  const sack = blob(0.32, 0.35, 0.26, sackM, -0.46, 0.22, 0.02);
  sack.name = 'feedSack';
  g.add(sack);
  for (const [sy2, sr] of [[0.10, 0.30], [0.38, 0.28]] as const) {
    const seam = mesh(new THREE.TorusGeometry(sr, 0.012, 8, 32), sackDarkM, -0.46, sy2, 0.02);
    seam.rotation.x = Math.PI / 2;
    seam.scale.set(1, 0.82, 1); // 顺袋身椭圆截面压扁（torus 躺平后竖轴即深度方向）
    g.add(seam);
  }
  g.add(mesh(new THREE.CylinderGeometry(0.075, 0.135, 0.20, 14), sackM, -0.46, 0.60, 0.02));
  hoopFlat(g, 0.105, 0.018, ropeM, -0.46, 0.535, 0.02);
  g.add(blob(0.09, 0.06, 0.09, sackDarkM, -0.46, 0.72, 0.02));
  for (const sx of [-1, 1]) {
    const ear = fin(0.10, 0.16, 0.045, sackDarkM, -0.46 + sx * 0.105, 0.655, 0.02, sx * -0.75);
    g.add(ear);
  }
  // 袋身正面空白标签：白卡压一道深色卡背边框，牌面不写任何字（与鱼食桶标签同口径留白）
  box(g, 0.29, 0.21, 0.014, sackDarkM, -0.46, 0.18, 0.262);
  const sackLabel = box(g, 0.265, 0.185, 0.016, labelM, -0.46, 0.18, 0.27);
  sackLabel.rotation.x = -0.06;
  // 袋口纸签组（名 crateTag）：原点在系绳端（袋口扎绳指右前处），系绳斜下前垂、纸签在绳下端同组轻摆
  const tagG = new THREE.Group();
  tagG.name = 'crateTag';
  tagG.position.set(-0.36, 0.54, 0.14);
  tagG.rotation.z = 0.08;
  tagG.add(blob(0.02, 0.02, 0.02, ropeM, 0, 0, 0));
  tagG.add(taperedTube([[0, 0, 0], [0.05, -0.08, 0.06], [0.08, -0.135, 0.09]], () => 0.008, ropeM, 10, 6));
  const tagPlate = box(tagG, 0.17, 0.115, 0.014, labelM, 0.09, -0.205, 0.10);
  tagPlate.rotation.z = -0.12;
  nail(tagG, 0.09, -0.165, 0.11, mat(0x8a7a5a, 0.5), 0.011); // 签上穿绳孔（暗点示意）
  groove(tagG, 0.10, 0.013, mat(0xb8ab8c, 0.6), 0.09, -0.20, 0.111);
  groove(tagG, 0.07, 0.013, mat(0xb8ab8c, 0.6), 0.085, -0.232, 0.111);
  g.add(tagG);
  // 箱顶余物（静态）：右箱顶一只量食勺（小筒+长柄斜搁）+ 袋旁一小团备用扎绳球，给杂物堆补密度
  const scoopX = 0.36;
  cylZ(g, 0.055, 0.048, 0.11, mat(0xc8ccd2, 0.35), scoopX, -0.045, 0.14, 16);
  const scoopHandle = box(g, 0.17, 0.024, 0.018, mat(0xc8ccd2, 0.35), scoopX + 0.13, -0.07, 0.14);
  scoopHandle.rotation.z = -0.22;
  for (const [px2, pz2] of [[-0.02, 0.15], [0.015, 0.125], [0.0, 0.17]] as const) {
    g.add(blob(0.018, 0.014, 0.018, mat(0x9a7a4a, 0.7), scoopX + px2, 0.008, pz2));
  }
  g.add(blob(0.052, 0.045, 0.052, ropeM, -0.06, -0.055, 0.16));
  const ropeWrap = mesh(new THREE.TorusGeometry(0.05, 0.01, 8, 18), ropeM, -0.06, -0.055, 0.16);
  ropeWrap.rotation.x = 0.5;
  g.add(ropeWrap);

  // 鱼食桶：右侧落地圆筒（深蓝塑料），腰环+竖棱+空白标，桶口食料深色面，盖在后缘铰链半开
  const fbX = 0.66, fbZ = 0.04;
  g.add(mesh(new THREE.CylinderGeometry(0.19, 0.155, 0.80, 26), bucketM, fbX, -0.40, fbZ));
  hoopFlat(g, 0.192, 0.02, bucketDarkM, fbX, -0.005, fbZ);
  hoopFlat(g, 0.181, 0.014, bucketDarkM, fbX, -0.26, fbZ);
  hoopFlat(g, 0.168, 0.014, bucketDarkM, fbX, -0.56, fbZ);
  for (const dx of [-0.12, -0.04, 0.04, 0.12]) {
    const rmid = 0.172;
    const rib = box(g, 0.02, 0.72, 0.012, bucketDarkM, fbX + dx, -0.42, fbZ + Math.sqrt(rmid * rmid - dx * dx) - 0.003);
    rib.rotation.x = 0.044; // 顺桶壁外张斜贴
  }
  const fbLabel = box(g, 0.20, 0.13, 0.014, labelM, fbX, -0.40, fbZ + 0.176);
  fbLabel.rotation.x = 0.044;
  g.add(mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.02, 24), mat(0x6b5230, 0.8), fbX, -0.012, fbZ)); // 食料面（盖掀开后露出的深褐料面）
  for (const [px2, pz2] of [[-0.07, 0.10], [0.02, 0.13], [0.08, 0.06]] as const) {
    g.add(blob(0.02, 0.013, 0.02, mat(0x8a6c42, 0.75), fbX + px2, 0.002, fbZ + pz2));
  }
  // 铰链（静态）：后缘一根横轴+两块铰页板，盖组原点就落在此轴上
  cylX(g, 0.02, 0.02, 0.22, mat(0x707b86, 0.35), fbX, 0.012, fbZ - 0.185, 12);
  for (const sx of [-1, 1]) {
    box(g, 0.05, 0.07, 0.014, mat(0x707b86, 0.35), fbX + sx * 0.07, -0.03, fbZ - 0.175);
  }
  // 盖组（名 crateLid）：原点在铰链边，盖盘几何向 +Z 偏到桶口中心，基姿 rx=-0.62 前缘抬起半开
  const lidG = new THREE.Group();
  lidG.name = 'crateLid';
  lidG.position.set(fbX, 0.012, fbZ - 0.185);
  lidG.rotation.x = -0.62;
  lidG.add(mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.035, 26), lidM, 0, 0.018, 0.185));
  hoopFlat(lidG, 0.195, 0.016, mat(p.lidRim ?? 0xd98f28, 0.5), 0, 0.01, 0.185);
  lidG.add(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.014, 24), mat(0xd8cdb4, 0.6), 0, -0.002, 0.185)); // 盖内衬面
  lidG.add(mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.05, 12), bucketDarkM, 0, 0.06, 0.185));
  lidG.add(blob(0.042, 0.028, 0.042, bucketDarkM, 0, 0.088, 0.185));
  g.add(lidG);
  return g;
}

