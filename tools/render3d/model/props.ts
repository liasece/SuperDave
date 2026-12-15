/**
 * props.ts — 道具与 UI 图标：寿司（buildSushi）与通用图标（buildIcon）。
 * 拆分自原聚合模块（2026-12-11），行为不变；细化改动直接在本文件进行。
 * 2026-12-11 全面审计整改（ui 部分）：fins 足形挤出加跟杯跟带、bubble 新月高光
 * 与泡簇、star/heart 加厚双层面板、oxygen 绑带与二级头（tank 不动）、枪族
 * 挤出枪托共用 helper、camera 拨轮镜头环、mini 深色内嵌屏。
 * 船体在 scene.ts，作物在 scene.ts。
 */
import * as THREE from 'three';
import { mat, mesh, blob, fin, finFan } from './base.ts';
import { softBox, tintHeight } from './finish.ts';
export { buildSushi } from './sushi.ts';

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
  const dark = mat(0x283653, .6);
  const ivory = mat(0xfff4d4, .45);
  const lagoon = mat(0x29b7af, .4);
  const cherry = mat(0xff635a, .42);
  switch (kind) {
    case 'tank': {
      g.rotation.set(.12, -.18, -.14);
      const b = mesh(tintHeight(new THREE.CapsuleGeometry(.32, .7, 6, 18), 0x2267a6, 0x84ede0),
        mat(0xffffff, .35, { vertexColors: true }));
      for (const y of [-.39, .41]) g.add(tore(.314, .022, ivory, 0, y, 0, Math.PI / 2));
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
      const gauge = cyl(0.09, 0.09, 0.03, mat(0xf7f3e8, 0.35), 0.08, 0.25, 0.315, 16);
      gauge.rotation.x = Math.PI / 2;
      g.add(gauge,tore(.096,.014,dark,.08,.25,.327));
      const needle = mesh(new THREE.BoxGeometry(0.015, 0.07, 0.015), dark, 0.095, 0.27, 0.34);
      needle.rotation.z = -0.7;
      g.add(needle);
      // 底部平底环：让胶囊底站得住（环箍住下部球面）
      g.add(tore(0.24, 0.04, dark, 0, -0.58, 0, Math.PI / 2));
      break;
    }
    case 'oxygen': {
      g.rotation.set(.13, .2, .12);
      const b = mesh(tintHeight(new THREE.CapsuleGeometry(.3, .6, 6, 18), 0x2485c9, 0x82f3ff),
        mat(0xffffff, .32, { vertexColors: true }));
      for (const [x,y,r] of [[-.075,-.066,.069], [.061,.034,.044], [-.058,.132,.028]]) {
        g.add(tore(r, .012, ivory, x, y, .295));
      }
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
      g.rotation.set(.16, -.28, 0);
      const wood = mat(0xb44c35, .6), edge = mat(0xffb62e, .36);
      g.add(softBox(1.12, .59, .76, wood, 0, -.09, 0, .075));
      for (const y of [-.235, -.027]) g.add(softBox(1.04, .025, .026, dark, 0, y, .375));
      // 箱盖绕背面铰链转动。弧顶和两条铜箍共用截面，避免开合时穿出木板。
      const lid = new THREE.Group();
      lid.name = 'lid';
      lid.position.set(0, .2, -.38);
      const arch = (width: number, x: number, r: number, material: THREE.Material) => {
        const s = new THREE.Shape();
        s.absellipse(0, 0, r, r * .83, 0, Math.PI, false, 0);
        s.closePath();
        const cap = mesh(new THREE.ExtrudeGeometry(s, {depth: width, bevelSize: .012, bevelThickness: .012,
          bevelSegments: 2, curveSegments: 12}), material, x - width / 2, 0, .38);
        cap.rotation.y = Math.PI / 2;
        lid.add(cap);
      };
      arch(1.08, 0, .375, wood);
      lid.add(softBox(1.14, .057, .81, edge, 0, .012, .38));
      g.add(lid);
      for (const x of [-.408, .408]) {
        arch(.091, x, .395, edge);
        g.add(softBox(.116, .61, .805, edge, x, -.097, 0));
        for (const y of [-.28, .095]) g.add(blob(.026, .026, .011, ivory, x, y, .405));
      }
      g.add(softBox(1.14, .079, .8, edge, 0, -.38, 0));
      g.add(softBox(.232, .247, .125, acc, 0, .081, .437, .056));
      g.add(blob(.049, .05, .02, dark, 0, .115, .506));
      g.add(softBox(.058, .084, .029, dark, 0, .057, .506));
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
      g.rotation.set(.14, -.23, .055);
      g.add(softBox(1.15, .8, .55, lagoon, 0, 0, 0, .119));
      g.add(softBox(1.183, .21, .585, ivory, 0, .287, 0, .068));
      g.add(softBox(.24, .58, .22, dark, .43, -.048, .224, .078));
      const lens = new THREE.Group();
      lens.position.set(-.1, .01, .291);
      lens.name = 'lens';
      const barrel = cyl(.312, .335, .221, dark, 0, 0, .045, 28);
      barrel.rotation.x = Math.PI / 2;
      lens.add(barrel, tore(.263, .027, acc, 0, 0, .151), tore(.194, .015, main, 0, 0, .159));
      lens.add(blob(.188, .188, .052, mat(0x2162a1, .16), 0, 0, .156));
      lens.add(blob(.109, .109, .026, dark, 0, 0, .191));
      lens.add(blob(.056, .045, .016, ivory, -.078, .072, .214));
      lens.add(blob(.025, .025, .01, ivory, .069, -.051, .214));
      g.add(lens);
      g.add(softBox(.36, .164, .291, dark, -.035, .45, 0));
      g.add(softBox(.21, .082, .035, main, -.035, .452, .145));
      g.add(blob(.04, .04, .02, cherry, -.453, .282, .291));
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
        g.add(mesh(new THREE.BoxGeometry(0.03, 0.34, 0.03), gripStripeM, sx, -0.05, 0.33));
      }
      break;
    }
    case 'drone': {
      g.rotation.set(.37, -.22, .03);
      g.add(blob(0.42, 0.3, 0.42, main, 0, 0, 0));
      g.add(blob(0.16, 0.16, 0.16, mat(0x9fd4e8, 0.15), -0.3, -0.05, 0.3));
      const discM = mat(0xdfe6ef, 0.15, { transparent: true, opacity: 0.35 });
      let rotorSeq = 0;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        // 旋翼包进以桨毂为原点的组（名 rotorN）：毂、罩与两片十字桨叶同组，poseAnim 绕竖轴自转
        const rg = new THREE.Group();
        rg.name = 'rotor' + (rotorSeq++);
        rg.position.set(sx * 0.5, 0.32, sz * 0.5);
        g.add(tubeAlong([[sx*.17, .12, sz*.17], [sx*.36, .19, sz*.36], [sx*.5, .32, sz*.5]], .038, lagoon, 8));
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
      g.rotation.set(.75, .16, -.33);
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
        bladeGroup.rotation.set(0, -s * 0.15, -0.18);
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
        const ribM2 = ivory;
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
      // 原点在灯颈，灯头摆动时整圈反光碗与玻璃一同转动。
      g.rotation.set(0, .49, -.61);
      const grip = cyl(.139, .139, .81, dark, .31, 0, 0);
      grip.rotation.z = Math.PI / 2;
      g.add(grip);
      for (const x of [.11, .51, .58, .65]) g.add(tore(.14, .023, x === .11 ? acc : lagoon, x, 0, 0, 0, Math.PI / 2));
      g.add(softBox(.164, .067, .096, cherry, .246, .14, 0));
      const head = new THREE.Group();
      head.name = 'lampHead';
      const shell = cyl(.293, .158, .509, acc, -.236, 0, 0, 26);
      shell.rotation.z = Math.PI / 2;
      head.add(shell, tore(.284, .038, dark, -.49, 0, 0, 0, Math.PI / 2));
      head.add(blob(.05, .256, .256, ivory, -.505, 0, 0));
      g.add(head);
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
      g.rotation.set(.24, -.36, -.12);
      const cover = mat(0x197681, .51);
      g.add(softBox(.89, 1.09, .225, ivory));
      g.add(softBox(.947, 1.15, .064, cover, 0, 0, -.13));
      g.add(softBox(.162, 1.16, .35, cover, -.397, 0, 0, .062));
      const pages = new THREE.Group();
      pages.name = 'pages';
      pages.position.set(-.385, 0, .14);
      pages.add(softBox(.889, 1.15, .064, lagoon, .418, 0, 0));
      pages.add(tore(.215, .022, acc, .445, .054, .048));
      pages.add(blob(.12, .077, .017, ivory, .43, .06, .051));
      pages.add(finFan(.103, .106, .02, ivory, .51, .06, .055));
      for (const y of [-.303, -.386]) pages.add(softBox(y < -.31 ? .264 : .38, .028, .022, ivory, .448, y, .052));
      g.add(pages);
      for (const y of [-.38, .38]) g.add(softBox(.173, .05, .367, acc, -.397, y, 0));
      g.add(softBox(.116, .287, .025, cherry, .264, -.562, 0));
      break;
    }
    case 'key': {
      g.rotation.set(.1,.14,-.47);
      for (const i of [-1,1]) g.add(tore(.072,.018,ivory,.049+i*.039,.099,0,0,Math.PI/2));
      g.add(blob(.102,.103,.063,lagoon,-.074,.104,.032));
      g.add(blob(.028,.028,.015,ivory,-.094,.141,.091));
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
      g.add(blob(0.4, 0.4, 0.4, mat(0x57b6fa, .16, { transparent:true,opacity:.57,depthWrite:false }), 0, 0.1, 0));
      g.add(blob(0.22, 0.22, 0.22, mat(0x43cfe1, .18, { transparent:true,opacity:.58,depthWrite:false }), 0.4, -0.25, 0));
      // 主泡高光弯月：白色小扁球斜贴在左上前脸
      const crescent = blob(0.12, 0.05, 0.03, mat(0xffffff, 0.15, { transparent: true, opacity: 0.9 }), -0.14, 0.28, 0.32);
      crescent.rotation.z = 0.6;
      g.add(crescent);
      // 大球新月高光：弧段 Torus 贴在左上内表面（绕大球心成弧，弧段朝左上张口）
      const moonHi = toreArc(0.24, 0.022, Math.PI * 0.55, mat(0xffffff, 0.15, { transparent: true, opacity: 0.75 }), -0.06, 0.18, 0.3, 0, 0, 0.9);
      g.add(moonHi, toreArc(.372,.027,1.77,mat(0x4aa8ea,.34),0,.1,.143,0,0,3.52));
      g.add(toreArc(.376,.014,1.24,mat(0xfba4ec,.28),0,.1,.14,0,0,4.52));
      // 拉长高光扁球：沿圆弧斜向拉长的一颗扁球，补膨胀面长光带（与弯月小扁球错开高度）
      const longHi = blob(0.16, 0.04, 0.025, mat(0xffffff, 0.15, { transparent: true, opacity: 0.7 }), 0.12, 0.24, 0.3);
      longHi.rotation.z = 0.55;
      g.add(longHi);
      // 边缘高光环：贴大球前脸轮廓的细环（白色 0.35），随主泡 bob 一起动（根级动画不动内部件）
      g.add(tore(0.38, 0.012, mat(0xffffff, 0.2, { transparent: true, opacity: 0.35 }), 0, 0.1, 0.12));
      // 小泡高光点：上缘一颗小白点
      g.add(blob(0.05, 0.04, 0.025, mat(0xffffff, 0.15, { transparent: true, opacity: 0.9 }), 0.32, -0.12, 0.17));
      // 底部三枚小泡簇：沿大球下缘斜排，透明口径与大小泡一致，簇心压进大球底面咬合
      const clusterM = mat(0x43cfe1, .18, { transparent:true,opacity:.58,depthWrite:false });
      for (const [cx, cy, cr] of [[-0.2, -0.22, 0.09], [-0.06, -0.3, 0.07], [0.1, -0.24, 0.08]]) {
        g.add(blob(cr, cr, cr, clusterM, cx, cy, 0.08));
      }
      break;
    }
    case 'mini': {
      g.rotation.set(.14, .24, -.075);
      g.add(softBox(1, .9, .6, lagoon, 0, -.051, 0, .1));
      const screenMesh = softBox(.82, .55, .08, mat(0x142e4c, .26), 0, .05, .312);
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
      g.add(blob(.071, .071, .04, acc, -.272, -.35, .307));
      g.add(blob(0.09, 0.09, 0.09, mat(0xe85d75, 0.4), 0, -.35, .307));
      g.add(blob(0.09, 0.09, 0.09, mat(0x7bc47f, 0.4), .272, -.35, .307));
      break;
    }
    case 'shop': {
      g.rotation.set(.15, -.26, 0);
      g.add(softBox(1.08, .9, .74, ivory, 0, -.042, 0, .07));
      g.add(softBox(1.164, .104, .85, lagoon, 0, -.497, 0));
      g.add(softBox(.323, .628, .096, dark, .24, -.14, .386));
      g.add(softBox(.242, .464, .067, lagoon, .24, -.164, .424));
      g.add(blob(.036, .036, .036, acc, .313, -.18, .46));
      g.add(softBox(.444, .344, .066, dark, -.242, -.081, .39));
      for (const x of [-.333, -.149]) g.add(softBox(.151, .264, .035, main, x, -.081, .425));
      g.add(softBox(.52, .057, .173, lagoon, -.24, -.275, .398));
      for (let i = -3; i <= 3; i++) {
        const paint = i % 2 ? cherry : ivory;
        const panel = softBox(.181, .102, 1.05, paint, i * .178, .449, .082);
        panel.rotation.x = .29;
        g.add(panel, blob(.09, .121, .048, paint, i * .178, .296, .574));
      }
      break;
    }
    case 'restaurant': {
      g.rotation.set(.25, -.14, 0);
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
      const hull = new THREE.Shape();
      hull.moveTo(-.76, -.024);
      hull.quadraticCurveTo(-.65,-.48,-.39,-.49);
      hull.lineTo(.35,-.49);
      hull.quadraticCurveTo(.6,-.45,.79,-.024);
      hull.closePath();
      const railM = mat(0x844137,.61);
      g.add(extrude(hull,.39,mat(0xec6342),0,0,0,.048));
      g.add(softBox(1.66,.088,.56,railM,0,.026,0),softBox(1.56,.086,.514,acc,0,-.055,0));
      for (const x of [-.39,0,.39]) {
        g.add(tore(.101,.023,mat(0xffc557),x,-.245,.25));
        g.add(blob(.092,.092,.022,mat(0x164968),x,-.245,.246));
      }
      g.add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.95, 10), railM, -0.15, 0.3, 0));
      // 三角帆面：Extrude 三角轮廓立在桅后，下角收向船尾
      const sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0);
      sailShape.quadraticCurveTo(.306,.029,.52,-.02);
      sailShape.quadraticCurveTo(.186,.263,.04,.58);
      sailShape.closePath();
      const sailMesh = extrude(sailShape, 0.04, mat(0xf7f3e8, 0.7), -0.14, 0.22, 0, 0.01);
      sailMesh.name = 'sail'; // poseAnim 按名让船帆鼓动
      const sailBand = new THREE.Shape();
      sailBand.moveTo(.018,.067); sailBand.lineTo(.37,.053); sailBand.lineTo(.278,.137); sailBand.lineTo(.021,.14);
      sailMesh.add(extrude(sailBand,.016,lagoon,0,0,.045,.003));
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
      g.rotation.set(.15,-.29, .106);
      g.add(blob(.85,.347,.36,mat(0xf79035,.45)));
      g.add(blob(.674,.124,.29,ivory,-.016,-.188,.002));
      g.add(softBox(.269,.097,.121,lagoon,-.159,.912,0));
      g.add(blob(.057,.069,.069,ivory,-.29,.91,0));
      boxIcon(g, 0.42, 0.28, 0.3, mat(0x2a4a66, 0.5), -0.08, 0.34, 0);
      g.add(mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.5, 8), mat(0x22303f, 0.5), -0.08, 0.68, 0));
      g.add(blob(.174,.091,.126,lagoon,.798,0,0));
      const fin = blob(.193,.065,.07,cherry,.73,.154,.01);
      fin.rotation.z=.76;
      g.add(fin);

      // 舷窗三枚小圆窗：浅色盘 + 深色圈边，贴在艇身正面
      for (let i = 0; i < 3; i++) {
        const wx = -.412 + i * .345;
        const z = .361*Math.sqrt(1-(wx/.85)**2);
        const win = cyl(.092,.094,.052,mat(0x26649b,.28),wx,.02,z,18);
        g.add(blob(.025,.021,.015,ivory,wx-.04,.056,z+.034));
        win.rotation.x = Math.PI / 2;
        g.add(win);
        g.add(tore(.096,.023,dark,wx,.02,z+.021));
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
      g.rotation.x=.23;
      g.add(mesh(tintHeight(new THREE.CylinderGeometry(.45,.35,.3,24),0xc44635,0xffb260),mat(0xffffff,.52,{vertexColors:true}),0,-.3,0));
      g.add(tore(.387,.016,ivory,0,-.349,0,Math.PI/2));
      // 盆口唇沿一圈 + 土面深色圆盘
      g.add(tore(0.45, 0.045, mat(0xe65b43, .69), 0, -0.15, 0, Math.PI / 2));
      g.add(cyl(0.4, 0.4, 0.04, mat(0x3a2a1c, 0.9), 0, -0.14, 0, 20));
      const leafM = mat(p.leaf ?? 0x53ab52, .58);
      g.add(tubeAlong([[0,-.12,0],[.028,.153,.011],[0,.394,0]],.017,mat(0x3b9160)));
      for(let i=0;i<5;i++) {
        const a=i*Math.PI*.4;
        const petal = blob(.064,.091,.042,cherry,-Math.sin(a)*.087,.393+Math.cos(a)*.087,.027);
        petal.rotation.z = a;
        g.add(petal);
      }
      g.add(blob(.066,.065,.038,acc,0,.393,.073));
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
      g.rotation.set(.09, -.12, -.04);
      const ore = mesh(tintHeight(new THREE.DodecahedronGeometry(.346,0),0x194969,0x11e3cd),mat(0xffffff,.4,{vertexColors:true}),-.15,.05,0);
      ore.rotation.z=.27;
      g.add(ore);
      g.add(mesh(new THREE.DodecahedronGeometry(.246, 0), acc, .246, -.15, .16));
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
      g.add(blob(.268, .339, .151, acc, 0,-.25,-.016));
      const cord = mesh(new THREE.TorusGeometry(0.42, 0.05, 10, 28), mat(0x8a5a3c, 0.7), 0, 0.15, 0);
      g.add(cord);
      g.add(blob(0.24, 0.3, 0.16, main, 0, -0.25, 0));
      g.add(blob(0.08, 0.08, 0.08, acc, 0, -0.25, 0.16));
      // 绳结两道交叉细管：吊坠顶前交叉压成结花
      g.add(tore(.158,.018,ivory,0,-.25,.119));
      for(let j=0;j<8;j++) {
        const a=j*Math.PI/4;
        g.add(blob(.022,.022,.023,lagoon,Math.sin(a)*.168,-.25+.184*Math.cos(a),.134));
      }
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
      const hand = new THREE.Group();
      hand.rotation.z = -.76;
      hand.add(fin(.065, .345, .026, dark, 0, .164, .12));
      hand.name = 'hand';
      g.add(hand);
      g.add(fin(.054, .234, .033, cherry, -.082, -.082, .12, 2.36));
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
      const core = mesh(tintHeight(new THREE.SphereGeometry(1, 24, 14), 0x72efe4, 0x453584),
        mat(0xffffff, .39, { vertexColors: true }));
      core.scale.set(.50, .34, .30);
      g.add(core);
      for (const side of [-1,1]) {
        const ear = blob(.16,.066,.025,acc,.117,-.086,side*.289);
        ear.rotation.z=-.34;
        g.add(ear);
        for(let i=0;i<3;i++) g.add(blob(.024,.024,.015,ivory,.053+.082*i,.148-.024*i,side*.266));
      }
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
      g.add(blob(.041,.046,.026,dark,-.375,.087,.375), blob(.021,.02,.012,ivory,-.384,.105,.399));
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
      g.rotation.z = .14;
      const sheet = softBox(.71, .96, .066, ivory);
      g.add(softBox(.733, .97, .064, lagoon, -.057, -.033, -.056));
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
