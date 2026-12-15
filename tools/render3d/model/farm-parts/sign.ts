/**
 * farm-parts/sign.ts — 入口木牌独立模型（2026-12-11 组件拆分，用户点名）。
 *
 * 木牌原来和泵站、杂物堆、灯柱共同位于道具合集文件。拆分后，木牌有自己
 * 的建造器、清单条目和预览尺寸，修改牌面、木檐或挂鱼时不需要触碰其他道具。
 * 本文件只依赖 base.ts 原语，确定性造型，不使用 Math.random。
 *
 * 坐标口径：整体宽 1.9、高 2.0，原点是包围盒中心，x 约 -0.95..0.95，
 * y 约 -1.0..1.0。牌面中心（模型坐标 (0, 0.48)、牌面 1.7×0.62）由本文件的
 * SIGN_BOARD_ANCHOR 导出，随模型规格进入 src/model-specs.json；运行时取景
 * 会在包围盒四周留 1.12 倍边距，所以场景层必须经渲染层换算到画布像素，
 * 不能把模型坐标分数直接乘画布尺寸。文字仍由 farm.ts 叠加“养鱼场”或
 * “海藻田”，因为模式文字不能烘焙进 GLB。
 * 配色键包括 wood、woodDark、board、fish、boardStripe、rope、stone 和
 * stoneLight。动画节点 signFish 的原点在牌面下缘挂绳上端，绳和鱼同组绕该
 * 点轻摆，增量由 scene.ts 的 partDelta 注册。
 */
import * as THREE from 'three';
import { farmBeam } from '../finish.ts';
import { mat, mesh, blob, stone } from '../base.ts';

/* ---------- 本文件局部小工具（只服务木牌组件，不导出） ---------- */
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

/* ================= 入口木牌 ================= */

/** 牌面锚点（模型坐标）：牌面中心 x=0、y=0.48，牌面宽 1.7、高 0.62。
 *  这是文字叠加的唯一来源。它会随渲染清单条目写进模型规格
 *  （src/model-specs.json 的 anchors.signBoard），再由运行时渲染层按实际
 *  取景换算到画布像素；场景层不再手写任何分数坐标。 */
export const SIGN_BOARD_ANCHOR = { x: 0, y: 0.48, w: 1.7, h: 0.62 };

/**
 * 入口木牌：整体宽 1.9、高 2.0，原点包围盒中心（x±0.95、y±1.0）。
 * 牌面中心为 SIGN_BOARD_ANCHOR 的 (x, y)，供 2D 叠字经渲染层换算定位。
 * 配色键：p.wood（主柱/檐）、p.woodDark（压边/钉）、p.board（浅木牌面）、p.fish（小鱼牌漆色）、p.rope、p.stone。
 * 动画节点：'signFish'（原点在挂绳上端，牌面下缘挂点；绳+鱼同组）。
 */
export function buildFarmSign(p: any = {}, opts: any = {}) {
  void opts; // 预留参数，本组件暂不消费
  const g = new THREE.Group();
  const wood = mat(p.wood ?? 0x8a6544, 0.72);
  const woodDark = mat(p.woodDark ?? 0x803732, 0.72);
  const boardM = mat(p.board ?? 0xe8cf9e, 0.68);
  const fishM = mat(p.fish ?? 0x4f9a94, 0.6);
  const creamM = mat(p.boardStripe ?? 0xf7ecd2, 0.6);
  const ropeM = mat(p.rope ?? 0xa8845c, 0.85);
  const stoneM = mat(p.stone ?? 0x8d9299, 0.85);
  const nailM = mat(0x3c4652, 0.4);

  // 主柱：一根竖立木柱从地面升到牌顶（牌顶一段被木檐罩住），柱身在牌面背后（z=-0.10）。
  const post = box(g, 0.22, 1.9, 0.16, wood, 0, -0.05, -0.10);
  post.name = 'signPost';
  // 柱身正面木纹：只排在牌面下缘以下的露头段，两条短竖划错开，不越界到牌面文字区
  for (const [gx, gy, gl] of [[-0.05, -0.52, 0.3], [0.045, -0.72, 0.22], [-0.03, -0.24, 0.18]] as const) {
    groove(g, 0.016, gl, woodDark, gx, gy, -0.015);
  }
  // 牌下斜撑：两根短撑木从柱身斜抵牌面下缘两侧，撑住大牌面（板缝式三角受力，农场木牌常见做法）
  for (const sx of [-1, 1]) {
    const brace = box(g, 0.09, 0.66, 0.09, wood, sx * 0.30, 0.0, -0.07);
    brace.rotation.z = sx * -0.72;
  }
  // 牌面：浅木大板（宽 1.7、高 0.62），正面朝 +Z，中心取 SIGN_BOARD_ANCHOR——
  // 中央留白给后续 2D 叠字，不画任何字形划线；锚点常量与这里的几何同源，
  // 改牌高或牌位时只改锚点一处，文字落点会自动跟随。
  const boardY = SIGN_BOARD_ANCHOR.y;
  box(g, SIGN_BOARD_ANCHOR.w, SIGN_BOARD_ANCHOR.h, 0.07, boardM, SIGN_BOARD_ANCHOR.x, boardY, 0);
  // 牌面左右收边条：两根深木竖条压住板面左右缘，把留白框出来，钉点落在竖条上下端
  for (const sx of [-1, 1]) {
    box(g, 0.1, 0.62, 0.025, woodDark, sx * 0.74, boardY, 0.045);
    nail(g, sx * 0.74, boardY + 0.23, 0.06, nailM, 0.018);
    nail(g, sx * 0.74, boardY - 0.23, 0.06, nailM, 0.018);
  }
  // 牌面四角钉点：落在四个角内侧的空白边角区，不进中央文字区
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      nail(g, sx * 0.80, boardY + sy * 0.26, 0.04, nailM, 0.015);
    }
  }
  // 木纹短划：只排在留白区左右外侧与上下边沿，中央横贯文字带保持干净
  for (const [gx, gy, gl, rz] of [
    [-0.60, 0.20, 0.11, 0.06], [-0.58, -0.19, 0.09, -0.05], [0.60, 0.18, 0.10, -0.04],
    [0.58, -0.20, 0.12, 0.05], [-0.62, -0.02, 0.07, 0.1], [0.62, 0.01, 0.07, -0.08],
  ] as const) {
    groove(g, gl, 0.014, mat(0xc9a875, 0.7), gx, boardY + gy, 0.037, rz);
  }
  // 板顶小三角木檐：等腰三角棱罩住牌面上缘，前坡压一条深色滴水边，脊顶一道圆木脊条
  const eaveShape = new THREE.Shape();
  eaveShape.moveTo(-0.93, 0);
  eaveShape.lineTo(0.93, 0);
  eaveShape.lineTo(0, 0.20);
  eaveShape.closePath();
  const eave = mesh(
    new THREE.ExtrudeGeometry(eaveShape, { depth: 0.34, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.015, bevelSegments: 1 }),
    wood, 0, 0.77, -0.19,
  );
  g.add(eave);
  for (const sx of [-1, 1]) {
    const drip = box(g, 1.0, 0.045, 0.03, woodDark, sx * 0.47, 0.875, 0.165);
    drip.rotation.z = sx * -0.215; // atan(0.20/0.93)：贴着三角檐前坡走
  }
  const ridge = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.44, 10), woodDark, 0, 0.965, -0.02);
  ridge.rotation.x = Math.PI / 2;
  g.add(ridge);
  // 柱脚两块石头：压住柱根，大小错开，前面再补一颗小卵石
  g.add(stone(0.20, 0.09, 0.15, stoneM, -0.19, -0.93, 0.05));
  g.add(stone(0.15, 0.075, 0.12, stoneM, 0.18, -0.94, 0.08));
  g.add(stone(0.07, 0.045, 0.06, mat(p.stoneLight ?? 0xa8adb3, 0.85), 0.02, -0.965, 0.14));

  // 牌下小鱼木牌组（名 signFish）：原点在挂绳上端（牌面下缘的挂点，组内几何全在原点下方，绕原点摆如悬挂物）
  const fishG = new THREE.Group();
  fishG.name = 'signFish';
  fishG.position.set(0.42, 0.17, 0.13);
  // 挂绳：从挂点垂下短绳，绳结小球收口，鱼背挂环居中咬住绳下端
  fishG.add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.18, 8), ropeM, 0, -0.09, 0));
  fishG.add(blob(0.022, 0.028, 0.022, ropeM, 0, -0.19, 0));
  fishG.add(mesh(new THREE.TorusGeometry(0.026, 0.009, 8, 16), nailM, 0, -0.225, 0));
  // 鱼形木牌：Extrude 侧影（尖鼻朝左、身椭圆、尾叉在右，背缘带小背鳍凸起），正面三道奶油色竖纹+眼点+鳃弧
  const fs = new THREE.Shape();
  fs.moveTo(-0.27, 0);
  fs.quadraticCurveTo(-0.16, 0.115, 0.0, 0.125); // 鼻尖至背缘前段
  fs.quadraticCurveTo(0.03, 0.165, 0.10, 0.125); // 背鳍小凸起
  fs.quadraticCurveTo(0.16, 0.09, 0.19, 0.065); // 后背收至尾柄
  fs.lineTo(0.295, 0.13); // 叉尾上尖
  fs.quadraticCurveTo(0.235, 0.02, 0.205, 0); // 尾叉凹口
  fs.quadraticCurveTo(0.235, -0.02, 0.295, -0.13); // 叉尾下尖
  fs.lineTo(0.19, -0.065); // 下尾柄
  fs.quadraticCurveTo(0.08, -0.125, -0.08, -0.11); // 腹缘
  fs.quadraticCurveTo(-0.20, -0.09, -0.27, 0); // 收回鼻尖
  const fishBody = mesh(
    new THREE.ExtrudeGeometry(fs, { depth: 0.045, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 16 }),
    fishM, 0, -0.37, -0.022,
  );
  fishG.add(fishBody);
  // 鱼身正面竖纹：两道奶油短条压在体侧后半（避开眼与鳃），贴在鱼板正面（z 前表面外）
  for (const [vx, vh] of [[0.03, 0.19], [0.12, 0.15]] as const) {
    groove(fishG, 0.028, vh, creamM, vx, -0.37, 0.035);
  }
  // 眼点与鳃弧：鼻侧一颗深色圆眼（小圆柱头朝 +Z），鳃盖一道斜短条示意鳃缝
  cylZ(fishG, 0.018, 0.018, 0.016, mat(0x24333d, 0.4), -0.175, -0.335, 0.032, 12);
  const gill = groove(fishG, 0.016, 0.15, mat(0x2e6b66, 0.6), -0.085, -0.375, 0.035);
  gill.rotation.z = 0.25;
  g.add(fishG);
  return g;
}
