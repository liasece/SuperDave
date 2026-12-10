/**
 * props.ts — 道具与 UI 图标：寿司（buildSushi）与通用图标（buildIcon）。
 * 拆分自原聚合模块（2026-12-11），行为不变；细化改动直接在本文件进行。
 * 2026-12-11 全面审计整改（ui 部分）：fins 足形挤出加跟杯跟带、bubble 新月高光
 * 与泡簇、star/heart 加厚双层面板、oxygen 绑带与二级头（tank 不动）、枪族
 * 挤出枪托共用 helper、camera 拨轮镜头环、mini 深色内嵌屏。
 * 船体在 scene.ts，作物在 scene.ts。
 */
import * as THREE from 'three';
import { mat, mesh, blob, fin, finFan, latheMesh } from './base.ts';

/* ---------- 本地小原语（只在本文件内使用，不改 base.ts） ---------- */

/** 圆环：默认在 XY 面内（法线朝 +Z），rx/ry/rz 为欧拉角。 */
function tore(r, tube, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = mesh(new THREE.TorusGeometry(r, tube, 10, 28), material, x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

/** 圆柱：默认长轴沿 Y。 */
function cyl(rt, rb, h, material, x = 0, y = 0, z = 0, seg = 16) {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material, x, y, z);
}

/** 沿点列的细管（萝卜丝、绳纹、帆骨、叶柄等弯管示意）。 */
function tubeAlong(points, radius, material, seg = 20) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2] ?? 0)));
  return mesh(new THREE.TubeGeometry(curve, seg, radius, 8, false), material);
}

/** Shape 拉伸成薄片，z 向居中，替代方块主体。 */
function extrude(shape, depth, material, x = 0, y = 0, z = 0, bevel = 0.02) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 16,
  });
  geo.translate(0, 0, -depth / 2);
  return mesh(geo, material, x, y, z);
}

/** 部分弧环：弧段高光、跟带等只需一段圆环的场合（tore 是整环，补弧口径）。 */
function toreArc(r, tube, arc, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = mesh(new THREE.TorusGeometry(r, tube, 10, 28, arc), material, x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

/** 内缩同形面板：Shape 整体缩放成 k 倍后薄 extrude，贴在原形正面读出双层（star/heart 正面板）。 */
function insetPanel(shape, k, depth, material, x, y, z) {
  const pts = shape.getPoints(24);
  const inner = new THREE.Shape();
  pts.forEach((p, i) => {
    const px = p.x * k, py = p.y * k;
    if (i === 0) inner.moveTo(px, py); else inner.lineTo(px, py);
  });
  inner.closePath();
  return extrude(inner, depth, material, x, y, z, 0.012);
}

/**
 * 挤出枪托轮廓（rifle 托形的参数化版）：托背直、贴腮弧、托底板下沉。
 * len 为托长、h 为托高缩放，枪族按各自枪身比例调用，避免五把枪共用方块托。
 */
function stockProfile(len, h, material, x = 0, y = 0, z = 0) {
  const s = new THREE.Shape();
  s.moveTo(0, 0.1 * h);
  s.lineTo(len * 0.85, 0.14 * h);
  s.quadraticCurveTo(len * 0.98, 0.1 * h, len * 0.96, -0.06 * h);
  s.lineTo(len * 0.92, -0.28 * h);
  s.quadraticCurveTo(len * 0.66, -0.24 * h, len * 0.43, -0.16 * h);
  s.quadraticCurveTo(len * 0.13, -0.08 * h, 0, -0.02 * h);
  s.closePath();
  const m = extrude(s, 0.13, material, x, y, z, 0.02);
  m.rotation.z = 0.08;
  return m;
}

/** 把圆环法线（+Z）对齐到给定方向，用于套在斜轴（鱼叉杆、刀柄）上作缠圈。 */
function alignRing(m, dir) {
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dir[0], dir[1], dir[2] ?? 0).normalize());
  return m;
}

/**
 * 米团近侧米粒凸点：沿米团前上侧轮廓排 8 枚 Capsule 米粒，根部埋进米团只露半粒。
 * 轮廓半径按纺锤近似（中段饱满、两端收窄），朝向用确定性伪变化（i 的固定式），不用 Math.random。
 */
function addRiceGrains(parent, riceMat, seed = 0) {
  for (let i = 0; i < 8; i++) {
    const x = -0.42 + (i / 7) * 0.84;
    const r = 0.33 - 0.16 * Math.pow(Math.abs(x) / 0.58, 2.2);
    const ang = 0.75 + ((i * 37 + seed) % 5) * 0.09; // 自顶向前的极角（前上侧）
    const y = -0.02 + Math.cos(ang) * r * 0.95 * 0.92;
    const z = Math.sin(ang) * r * 0.72 * 0.92;
    const grain = mesh(new THREE.CapsuleGeometry(0.028, 0.075, 4, 10), riceMat, x, y, z);
    grain.rotation.set(0.5, ((i * 53 + seed) % 7) * 0.12, Math.PI / 2 + ((i * 29 + seed) % 7 - 3) * 0.07);
    parent.add(grain);
  }
}

/** 寿司（48×24 逻辑）：米团 + 鱼生片 / 卷，按 type 分化。 */
export function buildSushi(type: string, p: any = {}) {
  const g = new THREE.Group();
  const fishM = mat(p.fish ?? 0xe8836b, 0.45);
  // 米团：Lathe 连续纺锤（两端收尖、中段饱满）替代横置胶囊的等径直筒；
  // maki 只借同一截面半径，不再多叠一层圆柱。扁平化深度对齐侧视。
  const riceProfile = [
    [0.015, -0.58], [0.12, -0.55], [0.24, -0.48], [0.3, -0.35], [0.33, -0.15],
    [0.33, 0.08], [0.31, 0.3], [0.25, 0.46], [0.14, 0.55], [0.015, 0.59],
  ];
  const rice = mat(p.rice ?? 0xf7f3e8, 0.8);
  // 鱼生片：Extrude 泪滴轮廓（前尖后圆）带斜切顶面，薄厚 0.16，替代方块切面
  const sliceShape = new THREE.Shape();
  sliceShape.moveTo(-0.5, -0.02);
  sliceShape.quadraticCurveTo(-0.38, 0.18, -0.05, 0.2);
  sliceShape.quadraticCurveTo(0.34, 0.19, 0.48, 0.02);
  sliceShape.quadraticCurveTo(0.3, -0.13, -0.05, -0.14);
  sliceShape.quadraticCurveTo(-0.38, -0.13, -0.5, -0.02);
  const sliceGeo = new THREE.ExtrudeGeometry(sliceShape, {
    depth: 0.15, bevelEnabled: true, bevelSize: 0.045, bevelThickness: 0.04, bevelSegments: 2, curveSegments: 18,
  });
  sliceGeo.translate(0, 0, -0.075);
  if (type === 'nigiri') {
    const base = latheMesh(riceProfile, rice, 36);
    base.geometry.rotateZ(-Math.PI / 2); // 轴转到 X：轮廓首端（尖）朝左、饱满中段居中
    base.scale.set(1, 0.95, 0.72);
    base.position.set(0, -0.02, 0);
    g.add(base);
    // 米粒凸点：近侧一圈 8 枚 Capsule 米粒，根埋进米团
    addRiceGrains(g, rice, 3);
    // 鱼生片盖在米团顶上，底缘咬进米 0.06，前尖朝左微翘
    const top = mesh(sliceGeo, fishM, -0.04, 0.3, 0);
    top.rotation.z = 0.1;
    top.name = 'topSlice'; // poseAnim 按名让鱼片盖微颤
    g.add(top);
    // 鱼片尾端上翘一小片薄扇（根埋在片尾，扇尖朝上后翻）
    const tailFlap = finFan(0.26, 0.16, 0.035, fishM, 0.38, 0.34, 0, 0.85, 'round');
    g.add(tailFlap);
    // 脂纹：一道浅色窄带沿鱼片长轴斜走，压在片面前侧
    const fat = mesh(new THREE.BoxGeometry(0.62, 0.035, 0.19), mat(0xffe3d3, 0.4), -0.04, 0.315, 0.02);
    fat.rotation.z = 0.1;
    fat.rotation.y = 0.12;
    g.add(fat);
    // 第二道脂纹：靠后侧下压半步，与第一道平行为双纹示意
    const fat2 = mesh(new THREE.BoxGeometry(0.55, 0.028, 0.13), mat(0xffd9c4, 0.4), -0.02, 0.285, -0.1);
    fat2.rotation.z = 0.1;
    fat2.rotation.y = 0.12;
    g.add(fat2);
  } else if (type === 'maki') {
    /* 两颗卷并排：卷轴沿 Z（朝向观众）横放，切面（海苔环+米环+双色芯）
     * 直接对着相机，26° 展示俯视下盘面与切面同时可读；旧实现只做一颗
     * 竖筒，正面视角只能看到深色侧壁，完全认不出是海苔卷。颗数取舍按
     * 36px 按钮档真实绘制尺寸定：四颗一排每颗只剩约 8px 切面糊成一团，
     * 两颗切面每颗约 14px，在小档与气泡大档都读得出来（见 size_probe 对比）。
     * 每颗卷独立成组 makiRollN 供 poseAnim 逐颗错相位微摆（名规则见 scene.ts）。 */
    const noriM = mat(0x1f3a2a, 0.6);
    const noriStripeM = mat(0x12241a, 0.65);
    const creamM = mat(0xffe9a8, 0.55);
    const sesameM = mat(0xffffff, 0.5);
    const buildRoll = (idx: number) => {
      const roll = new THREE.Group();
      roll.name = 'makiRoll' + idx;
      // 海苔外筒：Cylinder 默认轴 Y，绕 X 转 90° 后轴沿 Z，长度 0.52 沿纵深
      const body = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.52, 24), noriM, 0, 0.05, 0);
      body.rotation.x = Math.PI / 2;
      roll.add(body);
      // 前后卷缘：海苔环（Torus 默认在 XY 面，法线 Z，与筒轴同向，无需再转）
      for (const rz of [0.27, -0.27]) {
        roll.add(mesh(new THREE.TorusGeometry(0.3, 0.045, 10, 28), noriM, 0, 0.05, rz));
      }
      // 米环与双色芯：同轴共用半径，芯略长于筒，露出切面
      const riceC = mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.55, 20), rice, 0, 0.05, 0);
      riceC.rotation.x = Math.PI / 2;
      roll.add(riceC);
      const core1 = mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.58, 14), fishM, -0.04, 0.08, 0);
      core1.rotation.x = Math.PI / 2;
      roll.add(core1);
      // 青色小芯与奶油小芯：同轴并排咬合
      const core2 = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.59, 12), mat(0x8bc34a, 0.55), 0.08, 0.0, 0);
      core2.rotation.x = Math.PI / 2;
      roll.add(core2);
      const core3 = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.59, 12), creamM, 0.02, 0.13, 0);
      core3.rotation.x = Math.PI / 2;
      roll.add(core3);
      // 海苔外壁竖纹：正面两道深色细条贴在筒壁前侧（z = 筒前缘外凸处）
      for (const sx of [-0.16, 0.16]) {
        const sz = Math.sqrt(Math.max(0.01, 0.34 * 0.34 - sx * sx));
        roll.add(mesh(new THREE.BoxGeometry(0.035, 0.42, 0.025), noriStripeM, sx, 0.05, sz - 0.005));
      }
      // 切面前表面芝麻点：4 枚小白扁球半埋在米环面上（朝向观众的切面）
      for (const a of [0.4, 1.7, 3.0, 4.4]) {
        roll.add(blob(0.035, 0.018, 0.025, sesameM, Math.cos(a) * 0.16, 0.05 + Math.sin(a) * 0.16, 0.295));
      }
      // 米粒凸点：切面两颗小 Capsule 米粒，示意切面米的蓬松
      for (const a of [0.7, 2.4]) {
        const grain = mesh(new THREE.CapsuleGeometry(0.032, 0.09, 4, 10), rice, Math.cos(a) * 0.15, 0.05 + Math.sin(a) * 0.15, 0.295);
        grain.rotation.set(a, 0.4, Math.PI / 2.3);
        roll.add(grain);
      }
      return roll;
    };
    // 两颗沿 X 并排：间距 0.52 让海苔外壁互相咬合，整体宽约 1.2
    for (let i = 0; i < 2; i++) {
      const one = buildRoll(i);
      one.position.set(-0.26 + i * 0.52, 0, 0);
      g.add(one);
    }
  } else if (type === 'sashimi') {
    // 盘面示意：底下一只浅色扁盘 + 盘沿环，鱼片阶梯叠放其上
    const plateM = mat(0xeef2f5, 0.35);
    g.add(cyl(0.66, 0.52, 0.07, plateM, 0, -0.03, 0, 32));
    g.add(tore(0.6, 0.035, plateM, 0, 0.01, 0, Math.PI / 2));
    g.add(cyl(0.5, 0.5, 0.02, mat(0xf7f3e8, 0.5), 0, 0.01, 0, 28));
    // 紫苏叶一片：绿色扇形垫在鱼片下，叶尖朝后、叶柄朝左前
    const shiso = finFan(0.55, 0.4, 0.03, mat(0x4e9a51, 0.6), -0.2, 0.05, 0.2, 0.25, 'round');
    shiso.rotation.x = -Math.PI / 2;
    g.add(shiso);
    // 萝卜丝：盘上前沿 3 根细弯管，白色半弧示意刨丝蓬松
    const radishM = mat(0xffffff, 0.6);
    for (let i = 0; i < 3; i++) {
      const z0 = 0.24 + i * 0.09;
      g.add(tubeAlong([[-0.34, 0.045, z0], [-0.12, 0.085, z0 + 0.05], [0.1, 0.05, z0 - 0.02]], 0.016, radishM, 12));
    }
    // 无米团：三片 Extrude 鱼生片阶梯叠放，根根带斜切面与脂纹
    const fatM = mat(0xffe3d3, 0.4);
    for (let i = 0; i < 3; i++) {
      const s = mesh(sliceGeo, fishM, -0.18 + i * 0.2, 0.14 + i * 0.13, (i - 1) * 0.13);
      s.rotation.set(0.06 * (i - 1), (i - 1) * 0.38, 0.1 + i * 0.05);
      s.name = 'slice' + i; // poseAnim 按名逐片错相位微摆
      g.add(s);
      const fat = mesh(new THREE.BoxGeometry(0.55, 0.03, 0.17), fatM, s.position.x - 0.02, s.position.y + 0.085, s.position.z + 0.03);
      fat.rotation.copy(s.rotation);
      g.add(fat);
    }
  } else { // deluxe: 握寿司 + 虾 + 鱼子
    const base = latheMesh(riceProfile, rice, 36);
    base.geometry.rotateZ(-Math.PI / 2);
    base.scale.set(1, 0.95, 0.72);
    base.position.set(0, -0.02, 0);
    g.add(base);
    // 米粒凸点：与 nigiri 同法，近侧一圈 8 枚（错位种子避免两型同图复读）
    addRiceGrains(g, rice, 11);
    const top = mesh(sliceGeo, fishM, -0.04, 0.3, 0);
    top.rotation.z = 0.1;
    top.name = 'topSlice'; // poseAnim 按名让鱼片盖微颤
    g.add(top);
    // 虾：Capsule 弯成 C 形横卧鱼片右前，虾尾 Extrude 小扇朝左上
    const shrimpM = mat(0xf2a65a, 0.4);
    const shrimp = new THREE.Group();
    shrimp.name = 'shrimp'; // poseAnim 按名让虾身轻摆
    shrimp.position.set(0.34, 0.46, 0.14);
    shrimp.rotation.z = -0.5;
    shrimp.add(mesh(new THREE.CapsuleGeometry(0.085, 0.3, 5, 12), shrimpM, 0.02, 0.05, 0));
    // 虾身节纹：两道细环箍在 Capsule 长轴上（环面与轴垂直）
    const shrimpRingM = mat(0xd97c3f, 0.45);
    shrimp.add(tore(0.09, 0.016, shrimpRingM, 0.02, -0.02, 0, Math.PI / 2));
    shrimp.add(tore(0.09, 0.016, shrimpRingM, 0.02, 0.13, 0, Math.PI / 2));
    const tailShape = new THREE.Shape();
    tailShape.moveTo(0, 0);
    tailShape.quadraticCurveTo(0.16, 0.1, 0.24, 0.02);
    tailShape.quadraticCurveTo(0.15, -0.07, 0, -0.03);
    tailShape.closePath();
    const tail = mesh(
      new THREE.ExtrudeGeometry(tailShape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }),
      shrimpM, -0.2, 0.12, -0.025,
    );
    tail.rotation.z = 0.7;
    shrimp.add(tail);
    g.add(shrimp);
    // 鱼子：三颗 Lathe 小圆球落在鱼片左前缘，粒面带高光小点
    const roeProfile = [[0.015, -0.09], [0.07, -0.07], [0.095, -0.02], [0.09, 0.03], [0.05, 0.075], [0.015, 0.09]];
    for (const [x, y, z, c] of [[-0.34, 0.44, -0.12, 0xe74c3c], [-0.2, 0.5, 0.06, 0xf39c12], [-0.27, 0.55, -0.02, 0xe85d75]]) {
      const roe = latheMesh(roeProfile, mat(c, 0.3), 20);
      roe.position.set(x, y, z);
      g.add(roe);
      g.add(blob(0.025, 0.025, 0.018, mat(0xffffff, 0.2), x - 0.03, y + 0.045, z + 0.07));
    }
  }
  return g;
}

function boxIcon(parent, w, h, d, material, x, y, z) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  parent.add(m);
  return m;
}

/** 通用图标基型：单体小道具（opt.kind 决定主体）。 */
export function buildIcon(kind: string, p: any = {}) {
  const g = new THREE.Group();
  const main = mat(p.main ?? 0x7fb3d5, 0.5);
  const acc = mat(p.acc ?? 0xf7b733, 0.45);
  const dark = mat(0x2a2f38, 0.6);
  switch (kind) {
    case 'tank': {
      const b = mesh(new THREE.CapsuleGeometry(0.32, 0.7, 6, 18), main, 0, 0, 0);
      g.add(b);
      g.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.22, 12), acc, 0, 0.72, 0));
      // 瓶阀星形轮：小环 + 三根辐条躺在阀顶，作可拧的轮廓
      const wheelM = mat(0xc0392b, 0.45);
      g.add(tore(0.11, 0.022, wheelM, 0, 0.86, 0, Math.PI / 2));
      for (let i = 0; i < 3; i++) {
        const spoke = mesh(new THREE.BoxGeometry(0.2, 0.025, 0.025), wheelM, 0, 0.86, 0);
        spoke.rotation.y = (i / 3) * Math.PI;
        g.add(spoke);
      }
      g.add(blob(0.045, 0.045, 0.045, dark, 0, 0.86, 0));
      // 瓶身一只量表：白色小圆盘贴正面 + 表针小条
      const gauge = cyl(0.09, 0.09, 0.03, mat(0xf7f3e8, 0.35), 0.12, 0.25, 0.28, 16);
      gauge.rotation.x = Math.PI / 2;
      g.add(gauge);
      const needle = mesh(new THREE.BoxGeometry(0.015, 0.07, 0.015), dark, 0.135, 0.27, 0.3);
      needle.rotation.z = -0.7;
      g.add(needle);
      // 底部平底环：让胶囊底站得住（环箍住下部球面）
      g.add(tore(0.24, 0.04, dark, 0, -0.58, 0, Math.PI / 2));
      break;
    }
    case 'oxygen': {
      const b = mesh(new THREE.CapsuleGeometry(0.3, 0.6, 6, 18), mat(0x4fc3f7, 0.3), 0, 0, 0);
      g.add(b);
      g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.2, 12), dark, 0, 0.62, 0));
      // 瓶阀星形轮（与气瓶同制，尺度略小贴合矮瓶）
      const wheelM2 = mat(0x7fb3d5, 0.45);
      g.add(tore(0.1, 0.02, wheelM2, 0, 0.76, 0, Math.PI / 2));
      for (let i = 0; i < 3; i++) {
        const spoke = mesh(new THREE.BoxGeometry(0.18, 0.022, 0.022), wheelM2, 0, 0.76, 0);
        spoke.rotation.y = (i / 3) * Math.PI + 0.4;
        g.add(spoke);
      }
      g.add(blob(0.04, 0.04, 0.04, dark, 0, 0.76, 0));
      // 量表小圆盘贴正面
      const gauge2 = cyl(0.08, 0.08, 0.03, mat(0xf7f3e8, 0.35), 0.1, 0.18, 0.26, 16);
      gauge2.rotation.x = Math.PI / 2;
      g.add(gauge2);
      // 底部平底环
      g.add(tore(0.21, 0.035, dark, 0, -0.52, 0, Math.PI / 2));
      // 与气瓶拉开：两道 acc 绑带环箍瓶身（避开正面量表 y≈0.18，上带抬到肩部直筒段顶）
      for (const by of [0.27, -0.24]) {
        g.add(tore(0.3, 0.025, acc, 0, by, 0, Math.PI / 2));
      }
      // 二级头：阀旁小方盒 + 横向短管伸出 + 管口 acc 小帽，与气瓶的 acc 阀筒形成两级头轮廓
      g.add(mesh(new THREE.BoxGeometry(0.15, 0.15, 0.14), dark, 0.17, 0.6, 0));
      const headPipe = cyl(0.035, 0.035, 0.2, mat(0xdfe6ef, 0.3), 0.32, 0.63, 0, 10);
      headPipe.rotation.z = Math.PI / 2;
      g.add(headPipe);
      g.add(blob(0.045, 0.045, 0.045, acc, 0.43, 0.63, 0));
      break;
    }
    case 'chest': {
      g.add(mesh(new THREE.BoxGeometry(1.1, 0.7, 0.8), main, 0, -0.1, 0));
      // 箱身分板：正面两道横向板缝深条，压出木板拼接感
      const seamM = mat(0x3a2a1c, 0.75);
      for (const sy of [-0.02, -0.28]) {
        g.add(mesh(new THREE.BoxGeometry(1.12, 0.045, 0.03), seamM, 0, sy, 0.4));
      }
      const lid = mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16, 1, false, 0, Math.PI), acc, 0, 0.25, 0);
      lid.rotation.z = Math.PI / 2; lid.rotation.y = Math.PI / 2;
      lid.name = 'lid'; // poseAnim 按名让箱盖一张一合
      g.add(lid);
      // 盖缘金属包边：前沿一条瘦长环条 + 两根竖向包带箍过箱身与盖前缘
      const bandM = mat(0x8d99ae, 0.35);
      g.add(mesh(new THREE.BoxGeometry(1.14, 0.06, 0.06), bandM, 0, 0.25, 0.4));
      for (const bx of [-0.38, 0.38]) {
        g.add(mesh(new THREE.BoxGeometry(0.09, 0.7, 0.04), bandM, bx, 0.02, 0.41));
      }
      g.add(mesh(new THREE.BoxGeometry(0.22, 0.3, 0.1), dark, 0, 0.05, 0.42));
      // 锁扣铆钉两点：锁板下缘左右各一颗小亮点
      const rivetM = mat(0xdfe6ef, 0.25);
      g.add(blob(0.03, 0.03, 0.025, rivetM, -0.06, -0.04, 0.48));
      g.add(blob(0.03, 0.03, 0.025, rivetM, 0.06, -0.04, 0.48));
      break;
    }
    case 'harpoon': {
      const shaft = mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 10), dark, 0, 0, 0);
      shaft.rotation.z = Math.PI / 2 - 0.5;
      g.add(shaft);
      g.add(fin(0.4, 0.16, 0.06, mat(0xdfe6ef, 0.3), -0.62, 0.38, 0, 2.4));
      // 叉头倒刺两枚：小锥朝握把向后斜刺，咬在叉头根部两侧
      const barbM = mat(0xdfe6ef, 0.3);
      g.add(fin(0.14, 0.2, 0.05, barbM, -0.38, 0.35, 0, -2.07));
      g.add(fin(0.14, 0.2, 0.05, barbM, -0.5, 0.13, 0, -2.07));
      g.add(blob(0.14, 0.14, 0.14, acc, 0.55, -0.35, 0));
      // 尾端线圈：两道瘦环沿杆轴套在握把前，环面垂直于杆身
      const shaftDir = [-0.877, 0.48, 0];
      for (const [cx, cy] of [[0.4, -0.22], [0.52, -0.28]]) {
        const coil = tore(0.085, 0.02, acc, cx, cy, 0);
        alignRing(coil, shaftDir);
        g.add(coil);
      }
      break;
    }
    case 'knife': {
      // 刀刃：Extrude 刀形轮廓（刀脊直、刃弧弯、尖头收锋），替代方块
      const steel = mat(0xdfe6ef, 0.25);
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(-0.48, 0.1);
      bladeShape.lineTo(0.34, 0.11);
      bladeShape.quadraticCurveTo(0.5, 0.08, 0.58, -0.02); // 尖头
      bladeShape.quadraticCurveTo(0.34, -0.16, -0.05, -0.15); // 刃弧
      bladeShape.quadraticCurveTo(-0.35, -0.13, -0.48, -0.06);
      bladeShape.closePath();
      const blade = extrude(bladeShape, 0.05, steel, 0.18, 0.28, 0, 0.012);
      blade.rotation.z = 0.5;
      g.add(blade);
      // 刃脊亮线：沿刀脊一道细钢条压在刃面，做出开刃层次
      const spine = mesh(new THREE.BoxGeometry(0.7, 0.03, 0.062), mat(0xffffff, 0.2), 0.12, 0.34, 0);
      spine.rotation.z = 0.5;
      g.add(spine);
      const grip = mesh(new THREE.CapsuleGeometry(0.09, 0.4, 5, 12), main, -0.32, -0.28, 0);
      grip.rotation.z = 0.5;
      g.add(grip);
      // 缠绳纹：两道环箍在握柄上，环面垂直于柄轴
      const gripDir = [-0.479, 0.878, 0];
      for (const [cx, cy] of [[-0.38, -0.17], [-0.27, -0.38]]) {
        const wrap = tore(0.095, 0.018, dark, cx, cy, 0);
        alignRing(wrap, gripDir);
        g.add(wrap);
      }
      // 刀镡小箍：刃根与柄头之间一截亮环桥接
      const bolster = cyl(0.075, 0.075, 0.24, acc, -0.36, 0.0, 0, 12);
      bolster.rotation.z = Math.PI / 2 - 0.5;
      g.add(bolster);
      break;
    }
    case 'camera': {
      g.add(mesh(new THREE.BoxGeometry(1.15, 0.8, 0.55), dark, 0, 0, 0));
      const lens = mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.35, 18), mat(0x9fd4e8, 0.15), -0.1, 0.05, 0.35);
      lens.rotation.x = Math.PI / 2;
      lens.name = 'lens'; // poseAnim 按名做对焦伸缩脉冲
      g.add(lens);
      // 镜头内芯深色圈，衬出镜面层次
      const lensCore = cyl(0.15, 0.15, 0.04, mat(0x14202c, 0.25), -0.1, 0.05, 0.52, 18);
      lensCore.rotation.x = Math.PI / 2;
      g.add(lensCore);
      // 镜头环 + acc 玻璃圆片：环箍镜筒前口，玻璃片盖住内芯前脸（glint 随之前移贴玻璃面）
      g.add(tore(0.27, 0.028, acc, -0.1, 0.05, 0.53));
      const lensGlass = cyl(0.205, 0.205, 0.018, acc, -0.1, 0.05, 0.545, 20);
      lensGlass.rotation.x = Math.PI / 2;
      g.add(lensGlass);
      // 镜面高光小方块：斜贴在镜前上部（压在玻璃圆片前脸）
      const glint = mesh(new THREE.BoxGeometry(0.1, 0.06, 0.02), mat(0xffffff, 0.15), -0.2, 0.18, 0.565);
      glint.rotation.z = 0.5;
      g.add(glint);
      g.add(mesh(new THREE.BoxGeometry(0.4, 0.18, 0.3), acc, 0.1, 0.5, 0));
      // 顶部快门按钮：机身右上角一颗小圆柱
      g.add(cyl(0.06, 0.07, 0.07, mat(0xe74c3c, 0.35), 0.42, 0.44, 0.08, 12));
      // 顶部圆盘拨轮：扁圆柱立在机顶左区 + 轮缘 4 枚凸点方块，对齐快门钮同一顶面
      g.add(cyl(0.1, 0.11, 0.06, mat(0x46505e, 0.45), -0.32, 0.43, 0, 16));
      for (let i = 0; i < 4; i++) {
        const da = (i / 4) * Math.PI * 2 + 0.4;
        const dot = mesh(new THREE.BoxGeometry(0.035, 0.045, 0.035), acc, -0.32 + Math.cos(da) * 0.105, 0.44, Math.sin(da) * 0.105);
        dot.rotation.y = -da;
        g.add(dot);
      }
      // 机身防滑纹：右侧握位两道竖条
      const gripStripeM = mat(0x46505e, 0.6);
      for (const sx of [0.38, 0.5]) {
        g.add(mesh(new THREE.BoxGeometry(0.05, 0.45, 0.03), gripStripeM, sx, -0.05, 0.28));
      }
      break;
    }
    case 'drone': {
      g.add(blob(0.42, 0.3, 0.42, main, 0, 0, 0));
      g.add(blob(0.16, 0.16, 0.16, mat(0x9fd4e8, 0.15), -0.3, -0.05, 0.3));
      const discM = mat(0xdfe6ef, 0.15, { transparent: true, opacity: 0.35 });
      let rotorSeq = 0;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        // 旋翼包进以桨毂为原点的组（名 rotorN）：毂、罩与两片十字桨叶同组，poseAnim 绕竖轴自转
        const rg = new THREE.Group();
        rg.name = 'rotor' + (rotorSeq++);
        rg.position.set(sx * 0.5, 0.32, sz * 0.5);
        g.add(rg);
        rg.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 18), dark, 0, 0, 0));
        for (const ba of [0, Math.PI / 2]) {
          const blade = mesh(new THREE.BoxGeometry(0.56, 0.015, 0.07), mat(0xdfe6ef, 0.3), 0, 0.035, 0);
          blade.rotation.y = ba;
          rg.add(blade);
        }
        // 半透明旋翼盘罩在桨毂上方，示意转动中的桨面
        rg.add(cyl(0.32, 0.32, 0.02, discM, 0, 0.05, 0, 24));
      }
      // 机身下挂灯小球：腹部正中一颗暖光球
      g.add(blob(0.08, 0.08, 0.08, mat(0xffe08a, 0.25), 0, -0.3, 0.12));
      // 脚架两根：斜腿 + 横脚条，从机腹两侧撑开
      for (const s of [-1, 1]) {
        const leg = cyl(0.028, 0.028, 0.4, dark, s * 0.28, -0.42, 0, 10);
        leg.rotation.z = s * -0.25;
        g.add(leg);
        g.add(mesh(new THREE.BoxGeometry(0.18, 0.03, 0.08), dark, s * 0.33, -0.62, 0));
      }
      break;
    }
    case 'fins': {
      // 蹼面轮廓：脚跟窄（x≈0.05 处半宽 0.075）、前掌宽（x≈0.55 处半宽 0.16）、圆头收束，
      // 上下两边关于长轴对称、平面内画好再转到水平面挤出；跟杯、跟带另贴在跟部。
      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(0.05, -0.075);
      bladeShape.lineTo(0.35, -0.145);
      bladeShape.quadraticCurveTo(0.72, -0.16, 0.85, -0.06);
      bladeShape.quadraticCurveTo(0.87, 0, 0.85, 0.06);
      bladeShape.quadraticCurveTo(0.72, 0.16, 0.35, 0.145);
      bladeShape.lineTo(0.05, 0.075);
      bladeShape.quadraticCurveTo(-0.01, 0, 0.05, -0.075);
      for (const s of [-1, 1]) {
        // 每只脚蹼包进以脚跟为原点的组（名 finL/finR，与潜水员脚蹼同口径）：蹼面、脚套、棱条同摆
        const fg = new THREE.Group();
        fg.name = s < 0 ? 'finL' : 'finR';
        fg.position.set(-0.45, 0.05, s * 0.22);
        g.add(fg);
        // 蹼面：足形平面轮廓水平挤出（depth 沿 Y），整体沿长轴下倾打开，与原方块蹼的倾角一致
        const f = extrude(bladeShape, 0.07, acc, 0.05, 0, 0, 0.02);
        f.rotation.set(Math.PI / 2, 0, 0);
        const bladeGroup = new THREE.Group();
        bladeGroup.position.set(0, -0.05, 0);
        bladeGroup.rotation.order = 'YXZ';
        bladeGroup.rotation.set(0, s * 0.15, -0.18);
        bladeGroup.add(f);
        fg.add(bladeGroup);
        fg.add(blob(0.18, 0.14, 0.16, dark, 0, 0, 0));
        // 脚套开口：深色椭圆内陷面 + 椭圆翻口环，贴在脚套顶面
        fg.add(blob(0.13, 0.045, 0.1, mat(0x10131a, 0.7), 0, 0.12, 0));
        const mouth = tore(0.12, 0.018, mat(0x46505e, 0.6), 0, 0.12, 0, Math.PI / 2);
        mouth.scale.set(1.15, 0.8, 1);
        fg.add(mouth);
        // 蹼面肋棱三道：细长盒顺蹼长向压在蹼面上缘（acc 色），与蹼面同组同倾才不悬空；
        // 外侧两道缩短前移，避开跟部收窄段的边缘
        const ribM2 = acc;
        for (const [dz, dx, len] of [[-0.09, 0.5, 0.5], [0.0, 0.47, 0.58], [0.09, 0.5, 0.5]]) {
          const rib = mesh(new THREE.BoxGeometry(len, 0.025, 0.038), ribM2, dx, 0.058, dz);
          bladeGroup.add(rib);
        }
        // 后跟杯：半圆柱壳贴在跟部后缘（绕 Y 转 π/2 使弧面朝后包住脚跟），高度 0.12
        const cup = mesh(
          new THREE.CylinderGeometry(0.17, 0.17, 0.12, 18, 1, true, Math.PI * 0.55, Math.PI * 0.9),
          mat(0x46505e, 0.55, { side: THREE.DoubleSide }), -0.03, 0.02, 0,
        );
        cup.rotation.y = Math.PI / 2;
        fg.add(cup);
        // 跟带：半弧 Torus 横跨跟部上方（管径 0.035），弧口朝下扣住脚套，两端咬进脚套侧面
        const strap = toreArc(0.17, 0.035, Math.PI, dark, -0.01, 0.03, 0, 0, Math.PI / 2, 0);
        fg.add(strap);
      }
      break;
    }
    case 'light': {
      const head = mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.5, 16), acc, -0.2, 0.2, 0);
      head.rotation.z = Math.PI / 2 - 0.4;
      head.name = 'lampHead'; // poseAnim 按名让灯头轻摆（摆幅小，反光碗不脱位）
      g.add(head);
      g.add(mesh(new THREE.CapsuleGeometry(0.1, 0.4, 5, 12), dark, 0.35, -0.25, 0));
      // 灯头反光碗内圈：浅色锥环 + 灯泡小球，扣在灯头前端
      const headDir = [-0.921, 0.391, 0];
      const bowl = tore(0.18, 0.032, mat(0xf7f3e8, 0.3), -0.44, 0.3, 0);
      alignRing(bowl, headDir);
      g.add(bowl);
      const bulb = blob(0.1, 0.1, 0.05, mat(0xfff2b8, 0.2), -0.42, 0.29, 0);
      alignRing(bulb, headDir);
      g.add(bulb);
      // 开关小拨钮：手柄上部前侧一颗小方钮
      const sw = mesh(new THREE.BoxGeometry(0.12, 0.05, 0.06), acc, 0.3, -0.06, 0.1);
      sw.rotation.z = 0.4;
      g.add(sw);
      break;
    }
    case 'star': {
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.28 : 0.62;
        const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
      }
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04 });
      g.add(mesh(geo, mat(0xf7b733, 0.35), 0, 0, -0.15));
      // 正面内缩 12% 的浅色面板（同形缩小版薄 extrude），侧面读出双层
      g.add(insetPanel(shape, 0.88, 0.06, mat(0xffd98a, 0.3), 0, 0, 0.15));
      // 表面高光小扁球贴在左上臂前脸
      const hl = blob(0.09, 0.045, 0.025, mat(0xffffff, 0.2, { transparent: true, opacity: 0.85 }), -0.16, 0.28, 0.21);
      hl.rotation.z = 0.6;
      g.add(hl);
      break;
    }
    case 'heart': {
      const s = new THREE.Shape();
      s.moveTo(0, -0.55);
      s.bezierCurveTo(-0.75, 0.05, -0.5, 0.6, 0, 0.3);
      s.bezierCurveTo(0.5, 0.6, 0.75, 0.05, 0, -0.55);
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05 });
      g.add(mesh(geo, mat(0xe85d75, 0.45), 0, 0, -0.15));
      // 正面内缩 12% 的浅色面板（同形缩小版薄 extrude），侧面读出双层
      g.add(insetPanel(s, 0.88, 0.06, mat(0xf7a8b8, 0.35), 0, 0, 0.15));
      // 表面高光小扁球贴在左上叶前脸（压在浅色面板前脸）
      const hl2 = blob(0.1, 0.05, 0.025, mat(0xffffff, 0.2, { transparent: true, opacity: 0.85 }), -0.22, 0.2, 0.2);
      hl2.rotation.z = -0.5;
      g.add(hl2);
      break;
    }
    case 'money': {
      // 金币正面朝向镜头：圆柱转轴到 Z，币面拼 ¥ 纹；后币错开并加高、前币压低下
      const coinM = mat(0xf7d154, 0.3);
      const coinDarkM = mat(0x9a6a12, 0.4);
      const centers = [[-0.22, 0.16, -0.06], [0.1, -0.12, 0.14]]; // [后币, 前币]
      for (const [cx, cy, cz] of centers) {
        const coin = cyl(0.42, 0.42, 0.14, coinM, cx, cy, cz, 28);
        coin.rotation.x = Math.PI / 2;
        g.add(coin);
        // 齿边：一圈瘦 torus 箍住币缘 + 12 枚小方块齿绕缘排布
        g.add(tore(0.42, 0.028, coinM, cx, cy, cz));
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const tooth = mesh(new THREE.BoxGeometry(0.07, 0.07, 0.13), coinM, cx + Math.cos(a) * 0.44, cy + Math.sin(a) * 0.44, cz);
          tooth.rotation.z = a;
          g.add(tooth);
        }
        // 币面内圈环纹
        g.add(tore(0.3, 0.02, coinDarkM, cx, cy, cz + 0.075));
      }
      // ¥ 纹（小方块条拼字）压在前币面上：竖干 + 两横 + 顶部斜臂
      const fz = 0.14 + 0.08;
      g.add(mesh(new THREE.BoxGeometry(0.05, 0.3, 0.025), coinDarkM, 0.1, -0.12, fz));
      g.add(mesh(new THREE.BoxGeometry(0.24, 0.045, 0.025), coinDarkM, 0.1, -0.07, fz));
      g.add(mesh(new THREE.BoxGeometry(0.24, 0.045, 0.025), coinDarkM, 0.1, -0.17, fz));
      for (const s of [-1, 1]) {
        const arm = mesh(new THREE.BoxGeometry(0.05, 0.18, 0.025), coinDarkM, 0.1 + s * 0.08, 0.02, fz);
        arm.rotation.z = s * -0.6;
        g.add(arm);
      }
      break;
    }
    case 'book': {
      g.add(mesh(new THREE.BoxGeometry(0.8, 1.05, 0.18), main, -0.07, 0, 0));
      const pages = mesh(new THREE.BoxGeometry(0.85, 1.1, 0.08), mat(0xf7f3e8, 0.8), 0.1, 0, 0.04);
      pages.name = 'pages'; // poseAnim 按名让书页块翻动
      g.add(pages);
      // 书脊竖纹两道：封面左侧近脊处两条竖深条
      const spineM = mat(0x2f4a63, 0.6);
      for (const sx of [-0.4, -0.32]) {
        g.add(mesh(new THREE.BoxGeometry(0.04, 0.8, 0.03), spineM, sx, 0, 0.095));
      }
      // 封面标题牌：浅色小方块 + 两道字线示意
      g.add(mesh(new THREE.BoxGeometry(0.42, 0.22, 0.03), mat(0xf7f3e8, 0.6), -0.05, 0.3, 0.1));
      g.add(mesh(new THREE.BoxGeometry(0.3, 0.04, 0.02), main, -0.05, 0.33, 0.12));
      g.add(mesh(new THREE.BoxGeometry(0.22, 0.04, 0.02), main, -0.05, 0.25, 0.12));
      // 页缘横线一道：页块下缘一道灰线示意页层
      g.add(mesh(new THREE.BoxGeometry(0.6, 0.03, 0.02), mat(0xb9c2cc, 0.7), 0.18, -0.38, 0.09));
      // 书签红带：从书底垂出一截
      g.add(mesh(new THREE.BoxGeometry(0.09, 0.3, 0.02), mat(0xe85d75, 0.5), 0.3, -0.62, 0.02));
      break;
    }
    case 'key': {
      const bow = mesh(new THREE.TorusGeometry(0.3, 0.1, 12, 24), acc, -0.35, 0.1, 0);
      g.add(bow);
      const shaft = mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.8, 12), acc, 0.25, 0.1, 0);
      shaft.rotation.z = Math.PI / 2;
      g.add(shaft);
      // 钥匙齿两枚：末端大齿 + 中段小齿
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.25, 0.08), acc, 0.55, -0.02, 0));
      g.add(mesh(new THREE.BoxGeometry(0.1, 0.18, 0.08), acc, 0.38, 0.01, 0));
      // 环口圈环装饰：弓环与杆交界一圈箍环 + 弓内一圈小环纹
      g.add(tore(0.12, 0.03, acc, -0.06, 0.1, 0, 0, Math.PI / 2));
      g.add(tore(0.19, 0.025, acc, -0.35, 0.1, 0.06));
      break;
    }
    case 'bubble': {
      g.add(blob(0.4, 0.4, 0.4, mat(0xbfe6f7, 0.1, { transparent: true, opacity: 0.55 }), 0, 0.1, 0));
      g.add(blob(0.22, 0.22, 0.22, mat(0xbfe6f7, 0.1, { transparent: true, opacity: 0.5 }), 0.4, -0.25, 0));
      // 主泡高光弯月：白色小扁球斜贴在左上前脸
      const crescent = blob(0.12, 0.05, 0.03, mat(0xffffff, 0.15, { transparent: true, opacity: 0.9 }), -0.14, 0.28, 0.32);
      crescent.rotation.z = 0.6;
      g.add(crescent);
      // 大球新月高光：弧段 Torus 贴在左上内表面（绕大球心成弧，弧段朝左上张口）
      const moonHi = toreArc(0.24, 0.022, Math.PI * 0.55, mat(0xffffff, 0.15, { transparent: true, opacity: 0.75 }), -0.06, 0.18, 0.3, 0, 0, 0.9);
      g.add(moonHi);
      // 拉长高光扁球：沿圆弧斜向拉长的一颗扁球，补膨胀面长光带（与弯月小扁球错开高度）
      const longHi = blob(0.16, 0.04, 0.025, mat(0xffffff, 0.15, { transparent: true, opacity: 0.7 }), 0.12, 0.24, 0.3);
      longHi.rotation.z = 0.55;
      g.add(longHi);
      // 边缘高光环：贴大球前脸轮廓的细环（白色 0.35），随主泡 bob 一起动（根级动画不动内部件）
      g.add(tore(0.38, 0.012, mat(0xffffff, 0.2, { transparent: true, opacity: 0.35 }), 0, 0.1, 0.12));
      // 小泡高光点：上缘一颗小白点
      g.add(blob(0.05, 0.04, 0.025, mat(0xffffff, 0.15, { transparent: true, opacity: 0.9 }), 0.32, -0.12, 0.17));
      // 底部三枚小泡簇：沿大球下缘斜排，透明口径与大小泡一致，簇心压进大球底面咬合
      const clusterM = mat(0xbfe6f7, 0.1, { transparent: true, opacity: 0.5 });
      for (const [cx, cy, cr] of [[-0.2, -0.22, 0.09], [-0.06, -0.3, 0.07], [0.1, -0.24, 0.08]]) {
        g.add(blob(cr, cr, cr, clusterM, cx, cy, 0.08));
      }
      break;
    }
    case 'mini': {
      g.add(mesh(new THREE.BoxGeometry(1.0, 0.75, 0.6), dark, 0, 0, 0));
      const screenMesh = mesh(new THREE.BoxGeometry(0.8, 0.55, 0.06), mat(0x14202c, 0.2), 0, 0.05, 0.32);
      screenMesh.name = 'screen'; // poseAnim 按名让遥控屏面微脉冲（深色内嵌片，亮条压在其前脸）
      g.add(screenMesh);
      // 屏幕数据亮条两道：长绿条 + 短橙条模仿仪表读数（深色内嵌片前脸 z=0.36 同层）
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 0.02), mat(0x7bc47f, 0.3), -0.08, 0.18, 0.36));
      g.add(mesh(new THREE.BoxGeometry(0.35, 0.08, 0.02), acc, -0.15, 0.02, 0.36));
      // 天线：细杆斜出机顶 + 顶端小球
      const ant = cyl(0.022, 0.022, 0.35, mat(0xdfe6ef, 0.3), 0.38, 0.56, 0, 8);
      ant.rotation.z = -0.25;
      g.add(ant);
      // 天线顶端 kontrast 小球（acc 色），与银杆形成明暗对比点
      g.add(blob(0.06, 0.06, 0.06, acc, 0.42, 0.73, 0));
      g.add(blob(0.09, 0.09, 0.09, acc, -0.25, -0.42, 0.1));
      g.add(blob(0.09, 0.09, 0.09, mat(0xe85d75, 0.4), 0.05, -0.42, 0.1));
      g.add(blob(0.09, 0.09, 0.09, mat(0x7bc47f, 0.4), 0.35, -0.42, 0.1));
      break;
    }
    case 'shop': {
      g.add(mesh(new THREE.BoxGeometry(1.1, 0.8, 0.7), main, 0, -0.15, 0));
      const roof = mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.2, 3, 1), acc, 0, 0.4, 0);
      roof.rotation.z = Math.PI / 2; roof.rotation.x = Math.PI / 2;
      g.add(roof);
      // 遮阳篷红白条纹：前檐一排交替方块棚条斜向盖出
      const stripeRed = mat(0xd94f4f, 0.55);
      const stripeWhite = mat(0xf7f3e8, 0.55);
      for (let i = 0; i < 6; i++) {
        const strip = mesh(new THREE.BoxGeometry(0.19, 0.05, 0.42), i % 2 ? stripeWhite : stripeRed, -0.46 + i * 0.185, 0.52, 0.42);
        strip.rotation.x = 0.45;
        g.add(strip);
      }
      // 招牌小板挂在棚下：两根吊绳 + 一块木牌
      for (const cx of [-0.18, 0.18]) {
        g.add(cyl(0.015, 0.015, 0.16, dark, cx, 0.38, 0.42, 8));
      }
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.2, 0.04), mat(0x8a5a3c, 0.7), 0, 0.2, 0.42));
      g.add(mesh(new THREE.BoxGeometry(0.36, 0.06, 0.02), mat(0xf7f3e8, 0.6), 0, 0.2, 0.45));
      break;
    }
    case 'restaurant': {
      g.add(mesh(new THREE.CylinderGeometry(0.5, 0.42, 0.12, 24), mat(0xf7f3e8, 0.6), 0, -0.2, 0));
      // 罩下餐盘凸沿：盘缘一圈环凸起
      g.add(tore(0.5, 0.04, mat(0xf7f3e8, 0.6), 0, -0.16, 0, Math.PI / 2));
      // 餐罩：半球 dome（球截上半）扣在盘上，双面材质避免仰视穿帮
      const dome = mesh(
        new THREE.SphereGeometry(0.42, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2),
        mat(0xdfe6ef, 0.25, { side: THREE.DoubleSide }), 0, -0.14, 0,
      );
      dome.name = 'dome'; // poseAnim 按名让餐罩盖微掀
      g.add(dome);
      // 顶钮：短柄 + 金球，罩下再压一道底环示意罩口
      g.add(cyl(0.035, 0.045, 0.08, mat(0x8d99ae, 0.35), 0, 0.31, 0, 12));
      g.add(blob(0.09, 0.09, 0.09, acc, 0, 0.4, 0));
      g.add(tore(0.42, 0.025, mat(0x8d99ae, 0.35), 0, -0.14, 0, Math.PI / 2));
      break;
    }
    case 'boatIcon': {
      g.add(blob(0.75, 0.3, 0.4, main, 0, -0.25, 0));
      // 舷边条：船体前舷沿一条木条 + 两根短柱撑起，作出舷缘层次
      const railM = mat(0x8a5a3c, 0.7);
      const railF = mesh(new THREE.BoxGeometry(1.25, 0.06, 0.05), railM, 0, -0.05, 0.33);
      railF.rotation.z = 0.03;
      g.add(railF);
      const railB = mesh(new THREE.BoxGeometry(1.25, 0.06, 0.05), railM, 0, -0.05, -0.33);
      railB.rotation.z = 0.03;
      g.add(railB);
      for (const px of [-0.4, 0, 0.4]) {
        g.add(cyl(0.02, 0.02, 0.12, railM, px, -0.05, 0.33, 8));
      }
      g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.95, 10), railM, -0.15, 0.3, 0));
      // 三角帆面：Extrude 三角轮廓立在桅后，下角收向船尾
      const sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0);
      sailShape.lineTo(0.52, -0.02);
      sailShape.lineTo(0.04, 0.58);
      sailShape.closePath();
      const sailMesh = extrude(sailShape, 0.04, mat(0xf7f3e8, 0.7), -0.14, 0.22, 0, 0.01);
      sailMesh.name = 'sail'; // poseAnim 按名让船帆鼓动
      g.add(sailMesh);
      // 帆骨细杆：底横桁一根 + 沿斜边一根，外加桅顶小旗示意
      const boom = cyl(0.025, 0.025, 0.55, railM, 0.12, 0.24, 0, 8);
      boom.rotation.z = Math.PI / 2;
      g.add(boom);
      g.add(tubeAlong([[-0.1, 0.78, 0.03], [0.14, 0.5, 0.03], [0.38, 0.22, 0.03]], 0.018, railM, 12));
      g.add(fin(0.16, 0.09, 0.03, mat(0xe85d75, 0.5), -0.08, 0.82, 0, -0.3));
      break;
    }
    case 'sub': {
      // 历史潜艇图标（无运行时引用，仅补齐资源迁移）：艇身 + 指挥塔 + 螺旋桨 + 尾翼
      g.add(blob(0.85, 0.3, 0.34, mat(0x3d6a8a, 0.45), 0, 0, 0));
      boxIcon(g, 0.42, 0.28, 0.3, mat(0x2a4a66, 0.5), -0.08, 0.34, 0);
      g.add(mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.5, 8), mat(0x22303f, 0.5), -0.08, 0.68, 0));
      g.add(finFan(0.42, 0.34, 0.06, mat(0x2a4a66, 0.5), 0.82, 0.12, 0, 0.5, 'round'));
      g.add(finFan(0.42, 0.3, 0.06, mat(0x7fb3d5, 0.45), 0.95, -0.05, 0, Math.PI - 0.4, 'round'));
      // 舷窗三枚小圆窗：浅色盘 + 深色圈边，贴在艇身正面
      for (let i = 0; i < 3; i++) {
        const wx = -0.45 + i * 0.3;
        const win = cyl(0.07, 0.07, 0.03, mat(0xbfe8ff, 0.25), wx, 0.02, 0.31, 16);
        win.rotation.x = Math.PI / 2;
        g.add(win);
        g.add(tore(0.07, 0.015, mat(0x22303f, 0.5), wx, 0.02, 0.325));
      }
      // 指挥塔窗一道：塔前一条亮窗带
      g.add(mesh(new THREE.BoxGeometry(0.3, 0.07, 0.03), mat(0xbfe8ff, 0.25), -0.08, 0.38, 0.16));
      // 尾桨三叶：桨毂在艇尾，三片小扇绕轴排布（在 YZ 面内）
      const prop = new THREE.Group();
      prop.name = 'prop'; // poseAnim 按名让尾桨绕艇轴自转
      prop.position.set(0.98, 0, 0);
      const hub = cyl(0.05, 0.05, 0.12, mat(0x22303f, 0.5), 0, 0, 0, 10);
      hub.rotation.z = Math.PI / 2;
      prop.add(hub);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const bladeP = mesh(new THREE.BoxGeometry(0.03, 0.24, 0.09), mat(0xdfe6ef, 0.35), 0, Math.cos(a) * 0.14, Math.sin(a) * 0.14);
        bladeP.rotation.x = -a;
        prop.add(bladeP);
      }
      g.add(prop);
      break;
    }
    case 'crop': {
      g.add(mesh(new THREE.CylinderGeometry(0.45, 0.35, 0.3, 16), mat(0x8a5a3c, 0.8), 0, -0.3, 0));
      // 盆口唇沿一圈 + 土面深色圆盘
      g.add(tore(0.45, 0.045, mat(0x74452e, 0.8), 0, -0.15, 0, Math.PI / 2));
      g.add(cyl(0.4, 0.4, 0.04, mat(0x3a2a1c, 0.9), 0, -0.14, 0, 20));
      const leafM = mat(p.leaf ?? 0x5da65a, 0.6);
      const stemM = mat(0x3e7a3c, 0.65);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        // 叶柄：自土心向外上弯的细管，接到扇叶根部
        g.add(tubeAlong([[0, -0.12, 0], [ca * 0.14, 0.04, sa * 0.14], [ca * 0.28, 0.16, sa * 0.28]], 0.018, stemM, 10));
        // 扇叶（finFan 圆扇）带柄外张：叶根在柄尖，扇面朝外上翻
        const leaf = finFan(0.42, 0.24, 0.05, leafM, ca * 0.16, 0.08, sa * 0.16, 0.55, 'round');
        leaf.rotation.y = -a;
        leaf.name = 'leaf' + i; // 与作物同口径：poseAnim 按名逐叶摇摆
        g.add(leaf);
      }
      break;
    }
    case 'material': {
      g.add(blob(0.34, 0.3, 0.3, main, -0.15, 0.05, 0));
      g.add(blob(0.24, 0.22, 0.22, acc, 0.3, -0.15, 0.1));
      g.add(blob(0.18, 0.16, 0.16, mat(0xdfe6ef, 0.4), 0.05, 0.35, -0.1));
      // 八面体晶体：平 shading 出刻面高光感，配一颗小亮点示意反光面
      const crystal = mesh(new THREE.OctahedronGeometry(0.2, 0), mat(0x8fd8ef, 0.15, { flatShading: true }), 0.32, 0.32, -0.08);
      crystal.name = 'gem'; // poseAnim 按名让晶体整圈自转闪刻面
      crystal.scale.set(0.8, 1.35, 0.8);
      crystal.rotation.set(0.15, 0.4, 0.3);
      g.add(crystal);
      g.add(blob(0.04, 0.04, 0.02, mat(0xffffff, 0.15), 0.26, 0.42, 0.06));
      break;
    }
    case 'amulet': {
      const cord = mesh(new THREE.TorusGeometry(0.42, 0.05, 10, 28), mat(0x8a5a3c, 0.7), 0, 0.15, 0);
      g.add(cord);
      g.add(blob(0.24, 0.3, 0.16, main, 0, -0.25, 0));
      g.add(blob(0.08, 0.08, 0.08, acc, 0, -0.25, 0.16));
      // 绳结两道交叉细管：吊坠顶前交叉压成结花
      const knotM = mat(0x5d3d26, 0.75);
      for (const rz of [0.7, -0.7]) {
        const knotBar = cyl(0.022, 0.022, 0.24, knotM, 0, -0.02, 0.14, 8);
        knotBar.rotation.z = rz;
        g.add(knotBar);
      }
      // 铃铛下垂珠一颗：短绳 + 小珠垂在坠身下方
      g.add(cyl(0.02, 0.02, 0.14, knotM, 0, -0.58, 0, 8));
      g.add(blob(0.085, 0.085, 0.085, acc, 0, -0.7, 0));
      break;
    }
    case 'timer': {
      const face = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 28), mat(0xf7f3e8, 0.5), 0, 0, 0);
      face.rotation.x = Math.PI / 2;
      g.add(face);
      const rim = mesh(new THREE.TorusGeometry(0.5, 0.07, 12, 28), main, 0, 0, 0.08);
      g.add(rim);
      // 表盘刻度 4 枚小方块：上下左右贴在面内缘
      const tickM = mat(0x2a2f38, 0.5);
      for (const [tx, ty, rz] of [[0, 0.35, 0], [0, -0.35, 0], [-0.35, 0, Math.PI / 2], [0.35, 0, Math.PI / 2]]) {
        const tick = mesh(new THREE.BoxGeometry(0.05, 0.12, 0.02), tickM, tx, ty, 0.1);
        tick.rotation.z = rz;
        g.add(tick);
      }
      // 长针一根（保留原斜指）+ 短针一根 + 中心轴帽；长针命名 hand 供 poseAnim 摆动扫表
      const hand = fin(0.3, 0.06, 0.05, dark, 0.12, 0.12, 0.12, 0.8);
      hand.name = 'hand';
      g.add(hand);
      g.add(fin(0.18, 0.05, 0.04, mat(0xe85d75, 0.45), -0.08, -0.08, 0.12, 2.4));
      g.add(blob(0.05, 0.05, 0.04, dark, 0, 0, 0.13));
      // 顶部表冠：连接柄 + 齿圈（小方块齿绕圆柱一周）
      g.add(cyl(0.045, 0.045, 0.12, main, 0, 0.56, 0, 10));
      const crownM = mat(0xf7b733, 0.4);
      g.add(cyl(0.1, 0.1, 0.09, crownM, 0, 0.64, 0, 16));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const tooth = mesh(new THREE.BoxGeometry(0.04, 0.09, 0.04), crownM, Math.cos(a) * 0.115, 0.64, Math.sin(a) * 0.115);
        tooth.rotation.y = -a;
        g.add(tooth);
      }
      break;
    }
    case 'boss': {
      g.add(blob(0.5, 0.34, 0.3, main, 0, 0, 0));
      g.add(fin(0.35, 0.2, 0.08, acc, 0.05, 0.42, 0, 0.3));
      // 背鳍齿三枚：沿背线小锥斜刺，衬出锯齿轮廓
      for (const [fx, fy, frz] of [[-0.28, 0.3, -0.35], [-0.08, 0.38, -0.1], [0.18, 0.36, 0.25]]) {
        g.add(fin(0.13, 0.16, 0.05, acc, fx, fy, 0, frz));
      }
      // 尾鳍：叉尾扇立在后端，补全鱼 silhouette
      g.add(finFan(0.42, 0.5, 0.06, acc, 0.42, 0, 0, 0, 'fork'));
      const bossEyeMesh = blob(0.09, 0.09, 0.09, mat(0xe74c3c, 0.3), -0.35, 0.08, 0.3);
      bossEyeMesh.name = 'bossEye'; // poseAnim 按名让怒目脉冲
      g.add(bossEyeMesh);
      // 怒眉斜条：眼上一道下压斜眉
      const brow = mesh(new THREE.BoxGeometry(0.22, 0.05, 0.03), dark, -0.35, 0.22, 0.26);
      brow.rotation.z = -0.45;
      g.add(brow);
      // 嘴角獠牙两枚小锥：自下颌向上外露的白牙尖
      const fangM = mat(0xf7f3e8, 0.4);
      g.add(fin(0.07, 0.14, 0.04, fangM, -0.44, -0.14, 0.16, Math.PI + 0.2));
      g.add(fin(0.06, 0.11, 0.04, fangM, -0.36, -0.17, 0.18, Math.PI - 0.15));
      break;
    }
    case 'debt': {
      const sheet = mesh(new THREE.BoxGeometry(0.7, 0.95, 0.06), mat(0xf7f3e8, 0.8), 0, 0, 0);
      g.add(sheet);
      // 纸面折角：右上一只三角折面盖住纸角
      const foldShape = new THREE.Shape();
      foldShape.moveTo(0.17, 0.475);
      foldShape.lineTo(0.35, 0.475);
      foldShape.lineTo(0.35, 0.29);
      foldShape.closePath();
      g.add(extrude(foldShape, 0.015, mat(0xead9b8, 0.8), 0, 0, 0.045, 0.005));
      // 纸面横线三道（红标题 + 两道正文），下再压一道下划线细化收尾
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 0.08), mat(0xe85d75, 0.5), 0, 0.25, 0.03));
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 0.08), dark, 0, 0.05, 0.03));
      g.add(mesh(new THREE.BoxGeometry(0.5, 0.08, 0.08), dark, 0, -0.15, 0.03));
      g.add(mesh(new THREE.BoxGeometry(0.54, 0.035, 0.02), mat(0xe85d75, 0.5), 0, -0.27, 0.07));
      // 朱印圆章：红色扁圆柱贴纸面下角 + 白色印文小方
      const seal = cyl(0.11, 0.11, 0.03, mat(0xd94f4f, 0.45), 0.19, -0.33, 0.05, 20);
      seal.rotation.x = Math.PI / 2;
      g.add(seal);
      const sealGlyph = mesh(new THREE.BoxGeometry(0.09, 0.09, 0.015), mat(0xf7f3e8, 0.5), 0.19, -0.33, 0.075);
      sealGlyph.rotation.z = 0.4;
      g.add(sealGlyph);
      break;
    }
    case 'rocket': {
      // 复古火箭：竖直胶囊箭体（珊瑚红主色走 p.main）+ 锥形鼻尖 + 正面圆舷窗 + 三片尾鳍 + 底部焰锥，
      // 与 sub/boatIcon 同为竖/横双轴图标里的竖轴款；舷窗与尾鳍用 acc 白读出层次，尾焰即火焰基座。
      const body = mesh(new THREE.CapsuleGeometry(0.3, 0.75, 6, 20), main, 0, 0.05, 0);
      g.add(body);
      // 鼻尖：上半截锥体收顶（锥底半径压进箭体上球面，不另贴小球）
      const nose = mesh(new THREE.ConeGeometry(0.29, 0.5, 20), main, 0, 0.72, 0);
      g.add(nose);
      // 鼻尖下箍环：箭体与锥交界一圈 acc 环，顺势盖住拼接缝
      g.add(tore(0.3, 0.035, acc, 0, 0.48, 0, Math.PI / 2));
      // 圆舷窗：正面浅蓝圆窗盘 + acc 圈边 + 玻璃高光小点（与 sub 舷窗同制）
      const winDisc = cyl(0.13, 0.13, 0.04, mat(0x9fd4e8, 0.15), 0, 0.25, 0.27, 20);
      winDisc.rotation.x = Math.PI / 2;
      g.add(winDisc);
      g.add(tore(0.13, 0.028, acc, 0, 0.25, 0.29));
      g.add(blob(0.035, 0.035, 0.02, mat(0xffffff, 0.15), -0.04, 0.3, 0.31));
      // 腰带环：箭体中段一道 acc 窄环，隔开舷窗区与尾鳍区
      g.add(tore(0.305, 0.03, acc, 0, -0.05, 0, Math.PI / 2));
      // 三片尾鳍：绕箭轴 120° 排布的圆扇（finFan 旋到竖直面外张），根咬进箭体下缘
      for (let i = 0; i < 3; i++) {
        const finGroup = new THREE.Group();
        finGroup.rotation.y = (i / 3) * Math.PI * 2;
        const oneFin = finFan(0.42, 0.3, 0.05, acc, 0, 0, 0, -Math.PI / 2, 'round');
        oneFin.position.set(0.3, -0.35, 0);
        finGroup.add(oneFin);
        g.add(finGroup);
      }
      // 尾焰基座：焰锥（尖朝下）+ 内焰小锥 + 两侧火星小球，扣在箭尾喷口下方
      g.add(cyl(0.11, 0.14, 0.08, dark, 0, -0.52, 0, 16));
      const flameOuter = mesh(new THREE.ConeGeometry(0.2, 0.45, 16), mat(0xf28c28, 0.45), 0, -0.75, 0);
      flameOuter.rotation.x = Math.PI;
      g.add(flameOuter);
      const flameInner = mesh(new THREE.ConeGeometry(0.11, 0.28, 14), mat(0xffe08a, 0.4), 0, -0.68, 0);
      flameInner.rotation.x = Math.PI;
      g.add(flameInner);
      for (const [sx, sy] of [[-0.22, -0.85], [0.18, -0.92], [0.05, -0.8]]) {
        g.add(blob(0.045, 0.045, 0.045, mat(0xf2a65a, 0.4), sx, sy, 0.05));
      }
      break;
    }
    default: {
      // gun families & others:枪身 + 枪管 + 弹匣，按 p.variant 分化；未知 variant 回落 rifle 形态
      const known = ['rifle', 'shotgun', 'sniper', 'netgun', 'sleepdart', 'grenade'];
      const v = known.includes(p.variant) ? p.variant : 'rifle';
      const barrelLen = v === 'sniper' ? 1.3 : v === 'shotgun' ? 0.95 : v === 'grenade' ? 0.8 : 1.05;
      const bodyM2 = mat(p.main ?? 0x3d4a5c, 0.45);
      const woodM = mat(0x6b4a2f, 0.7);
      // 枪托共用挤出轮廓（rifle 托形抽成 stockProfile）：五把非 rifle 枪按各自枪身比例调用，
      // sniper 的托面再加长并抬高 cheek rest 一档；各枪专属附件与扳机护圈共用件不动。
      {
        const stockLen = v === 'sniper' ? 0.72 : v === 'shotgun' ? 0.58 : v === 'grenade' ? 0.5 : 0.55;
        const stockH = v === 'sniper' ? 1.25 : v === 'shotgun' ? 1.05 : 1.0;
        const stockX = v === 'rifle' ? 0.16 : v === 'sniper' ? 0.1 : 0.2;
        const stockMesh = stockProfile(stockLen, stockH, woodM, stockX, -0.1, 0);
        g.add(stockMesh);
        if (v === 'sniper') {
          // cheek rest 一档：在托背靠尾段加高一块贴腮板（薄盒压在托顶后段）
          const cheek = mesh(new THREE.BoxGeometry(0.34, 0.07, 0.15), woodM, stockX + stockLen * 0.62, 0.09, 0);
          cheek.rotation.z = 0.08;
          g.add(cheek);
        }
      }
      g.add(mesh(new THREE.BoxGeometry(barrelLen, 0.16, 0.13), bodyM2, -0.1, 0.12, 0));
      const barrel = mesh(new THREE.CylinderGeometry(0.05, 0.05, barrelLen * 0.7, 10), dark, -0.55, 0.16, 0);
      barrel.rotation.z = Math.PI / 2;
      g.add(barrel);
      if (v === 'rifle') {
        // 步枪散热孔环：枪管中段两道箍环 + 前准星小块
        for (const hx of [-0.78, -0.66]) {
          g.add(tore(0.062, 0.018, acc, hx, 0.16, 0, 0, Math.PI / 2));
        }
        g.add(mesh(new THREE.BoxGeometry(0.04, 0.09, 0.04), dark, -0.85, 0.24, 0));
      }
      if (v === 'shotgun') {
        // 双管：上下并列第二根管 + 管下泵木横筒（木色横筒 + 两道泵环纹）
        const barrel2 = mesh(new THREE.CylinderGeometry(0.055, 0.055, barrelLen * 0.7, 10), dark, -0.55, 0.04, 0);
        barrel2.rotation.z = Math.PI / 2;
        g.add(barrel2);
        const pump = cyl(0.085, 0.085, 0.36, woodM, -0.42, -0.05, 0, 14);
        pump.rotation.z = Math.PI / 2;
        g.add(pump);
        for (const px of [-0.53, -0.33]) {
          g.add(tore(0.088, 0.015, dark, px, -0.05, 0, 0, Math.PI / 2));
        }
      }
      if (v === 'grenade') {
        // 短粗管罩在枪口：大口径短筒 + 枪管上托一枚圆手雷示意弹
        const fatPipe = cyl(0.09, 0.09, 0.55, bodyM2, -0.58, 0.16, 0, 14);
        fatPipe.rotation.z = Math.PI / 2;
        g.add(fatPipe);
        const grenadeOrbMesh = blob(0.16, 0.16, 0.16, mat(0x5da65a, 0.5), -0.55, 0.32, 0);
        grenadeOrbMesh.name = 'grenadeOrb'; // poseAnim 按名让榴弹头脉冲
        g.add(grenadeOrbMesh);
        // 弹仓鼓：横置大圆筒（轴朝镜头）挂在枪身下前，配前圈与轴帽
        const drum = cyl(0.21, 0.21, 0.18, mat(0x5da65a, 0.5), -0.28, -0.04, 0, 20);
        drum.rotation.x = Math.PI / 2;
        g.add(drum);
        g.add(tore(0.21, 0.028, dark, -0.28, -0.04, 0.09));
        g.add(blob(0.06, 0.06, 0.04, dark, -0.28, -0.04, 0.1));
      }
      if (v === 'netgun') {
        // 前端网筒：大口径短筒 + 筒口环，网包浅色球自筒口半露（带两道网纹环）
        const netTube = cyl(0.15, 0.17, 0.32, acc, -0.7, 0.16, 0, 16);
        netTube.rotation.z = Math.PI / 2;
        g.add(netTube);
        g.add(tore(0.16, 0.03, dark, -0.86, 0.16, 0, 0, Math.PI / 2));
        g.add(blob(0.14, 0.14, 0.14, mat(0xf7f3e8, 0.7), -0.78, 0.16, 0));
        g.add(tore(0.13, 0.012, mat(0xb9c2cc, 0.6), -0.85, 0.16, 0, 0, Math.PI / 2));
        g.add(tore(0.1, 0.012, mat(0xb9c2cc, 0.6), -0.9, 0.16, 0, 0, Math.PI / 2));
      }
      if (v === 'sleepdart') {
        // 细管：细长针管压在枪管轴线上 + 针尖小锥；尾翼小扇在管根两侧；装填仓短筒在管下
        const dartTube = cyl(0.032, 0.032, 0.85, mat(0xdfe6ef, 0.3), -0.5, 0.16, 0, 10);
        dartTube.rotation.z = Math.PI / 2;
        g.add(dartTube);
        g.add(fin(0.06, 0.12, 0.06, dark, -0.95, 0.16, 0, Math.PI / 2));
        g.add(fin(0.12, 0.09, 0.03, mat(0xf7f3e8, 0.6), -0.12, 0.25, 0, 0.3));
        g.add(fin(0.12, 0.09, 0.03, mat(0xf7f3e8, 0.6), -0.12, 0.07, 0, Math.PI - 0.3));
        const loader = cyl(0.07, 0.07, 0.3, acc, -0.3, -0.01, 0, 12);
        loader.rotation.z = Math.PI / 2;
        g.add(loader);
      }
      if (v === 'sniper') {
        const scope = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 10), dark, -0.05, 0.32, 0);
        scope.rotation.z = Math.PI / 2;
        g.add(scope);
        // 瞄准镜座两支 + 两端环圈，镜体架高在枪身上
        for (const mx of [-0.18, 0.08]) {
          g.add(mesh(new THREE.BoxGeometry(0.05, 0.14, 0.05), dark, mx, 0.24, 0));
        }
        for (const ex of [-0.25, 0.15]) {
          g.add(tore(0.058, 0.018, acc, ex, 0.32, 0, 0, Math.PI / 2));
        }
        // 两脚架：细杆叉向枪口下方撑开 + 脚掌小条
        for (const [lx, lrz, lz] of [[-0.8, -0.45, 0.05], [-0.6, 0.45, -0.05]]) {
          const legS = cyl(0.018, 0.018, 0.38, dark, lx, -0.08, lz, 8);
          legS.rotation.z = lrz;
          g.add(legS);
        }
        g.add(mesh(new THREE.BoxGeometry(0.14, 0.03, 0.05), dark, -0.88, -0.26, 0.05));
        g.add(mesh(new THREE.BoxGeometry(0.14, 0.03, 0.05), dark, -0.52, -0.26, -0.05));
      }
      // 扳机护圈（全枪族共用）：瘦 torus 半环垂在机匣下 + 扳机小片
      const guard = mesh(new THREE.TorusGeometry(0.1, 0.018, 8, 20, Math.PI), dark, 0.26, -0.13, 0);
      guard.rotation.z = Math.PI;
      g.add(guard);
      g.add(mesh(new THREE.BoxGeometry(0.035, 0.1, 0.035), dark, 0.26, -0.16, 0));
      // 弹匣：rifle 两段弯折成弧（弹匣弧度），其余单盒微倾作握把角
      if (v === 'rifle') {
        const mag1 = mesh(new THREE.BoxGeometry(0.16, 0.26, 0.11), bodyM2, -0.02, -0.22, 0);
        mag1.rotation.z = 0.22;
        g.add(mag1);
        const mag2 = mesh(new THREE.BoxGeometry(0.15, 0.22, 0.11), bodyM2, 0.05, -0.42, 0);
        mag2.rotation.z = 0.5;
        g.add(mag2);
      } else {
        const mag = mesh(new THREE.BoxGeometry(0.18, 0.3, 0.12), bodyM2, 0.08, -0.22, 0);
        mag.rotation.z = v === 'shotgun' ? 0.18 : 0.32;
        g.add(mag);
      }
      break;
    }
  }
  return g;
}
