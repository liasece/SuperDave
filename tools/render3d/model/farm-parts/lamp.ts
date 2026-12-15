/**
 * 田间灯柱独立模型（2026-12-11 组件拆分，用户点名）。
 *
 * 灯柱原来与泵站、杂物堆共同位于道具合集文件。拆分后灯柱有自己的建造器、清单条目与预览尺寸，修改柱身、横臂、灯笼或灯芯时不需要触碰其他道具。动画节点为 lampLantern 与 lampGlow。
 * 本文件只依赖 base.ts 原语，确定性造型，不使用 Math.random。正交侧视，
 * 相机在 +Z、正面朝相机，+X 向右、+Y 向上；建造器返回 THREE.Group，
 * 原点位于包围盒中心，初始姿态即 phase=0 基姿，增量由 scene.ts 注册。
 */
import * as THREE from 'three';
import { farmBeam } from '../finish.ts';
import { mat, mesh, blob, stone, fin, limbSegment } from '../base.ts';

/* ---------- 本文件局部小工具（只服务田间灯柱，不导出） ---------- */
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

/* ================= 田间灯柱 ================= */
/**
 * 田间灯柱：整体宽约 0.9、高 2.2，原点包围盒中心（x±0.45、y±1.10），底边 y=-1.10 即地面落点，
 * 底为地面点指的是包围盒底边落在地面而不是柱子另有悬空底座。
 * 锥形木柱+顶横臂+臂端灯笼，柱身钉一面空白小牌，脚边石块与草叶。
 * 配色键：p.wood、p.woodDark、p.metal（灯架/钩）、p.stone、p.grass（草叶）、p.glow（发光核心，可选）、p.tassel（灯下穗子）。
 * 动画节点：'lampLantern'（原点在挂点即臂端钩下，整灯绕该点轻摆 rz）、
 *           'lampGlow'（lampLantern 内子组，原点在发光核心中心，做脉冲缩放）。
 */
export function buildFarmLamp(p: any = {}, opts: any = {}) {
  void opts;
  const g = new THREE.Group();
  const wood = mat(p.wood ?? 0x8a6544, 0.72);
  const woodDark = mat(p.woodDark ?? 0x5d3f28, 0.72);
  const metalM = mat(p.metal ?? 0x454e59, 0.45);
  const stoneM = mat(p.stone ?? 0x8d9299, 0.85);
  const grassM = mat(p.grass ?? 0x5d9c52, 0.7);
  const panelM = mat(p.lampPanel ?? 0xffd98a, 0.5, { emissive: 0xff9d2e, emissiveIntensity: 0.5, transparent: true, opacity: 0.94 });
  const glowCoreM = mat(p.glow ?? 0xffca66, 0.35, { emissive: 0xffa63d, emissiveIntensity: 1.7 });
  const haloM = mat(0xffb84d, 0.4, { emissive: 0xff9d2e, emissiveIntensity: 0.7, transparent: true, opacity: 0.30, depthWrite: false });
  const tasselM = mat(p.tassel ?? 0xc0392b, 0.6);
  const postX = -0.22;

  // 锥形木柱：上细下粗从地面升到顶（底 y=-1.05 埋进脚石），顶端小锥盖+圆头收口
  g.add(mesh(new THREE.CylinderGeometry(0.042, 0.08, 2.0, 12), wood, postX, -0.05, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.012, 0.068, 0.11, 10), woodDark, postX, 1.0, 0));
  g.add(blob(0.032, 0.032, 0.032, woodDark, postX, 1.075, 0));
  // 柱身木纹短划：顺柱面两列错位短划（正面 z 随柱径在该高度的半径走）
  for (const [gy, gl, gx] of [[-0.55, 0.22, -0.025], [0.45, 0.18, 0.022], [-0.05, 0.14, 0.028]] as const) {
    const rr = 0.08 - ((gy + 1.05) / 2.0) * 0.038;
    groove(g, 0.013, gl, woodDark, postX + gx, gy, rr - 0.004);
  }
  // 顶横臂：自柱顶向右伸出短臂（左端留一截配重头），臂下斜撑回柱身，臂端下垂小钩挂灯
  cylX(g, 0.032, 0.032, 0.64, woodDark, -0.02, 0.92, 0, 12);
  g.add(blob(0.045, 0.045, 0.045, woodDark, -0.33, 0.92, 0));
  g.add(blob(0.04, 0.04, 0.04, woodDark, 0.305, 0.92, 0));
  g.add(limbSegment([postX, 0.52, -0.01], [0.10, 0.885, -0.01], 0.022, wood));
  g.add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.07, 8), metalM, 0.26, 0.885, 0));
  g.add(mesh(new THREE.TorusGeometry(0.027, 0.009, 8, 16), metalM, 0.26, 0.84, 0));
  // 撑脚斜木：从柱身中下段斜抵地面左侧远点（定包围盒左界 x=-0.45），脚下压一颗小石
  g.add(limbSegment([postX, -0.28, -0.03], [-0.44, -1.04, -0.03], 0.027, woodDark));
  g.add(stone(0.09, 0.055, 0.08, stoneM, -0.43, -1.055, -0.02));

  // 灯笼组（名 lampLantern）：原点在挂点（臂端钩下 y=0.86），提链/提环/灯体/穗子全在组内下方，整组绕挂点轻摆
  const lantG = new THREE.Group();
  lantG.name = 'lampLantern';
  lantG.position.set(0.26, 0.86, 0);
  lantG.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 8), metalM, 0, -0.045, 0));
  lantG.add(mesh(new THREE.TorusGeometry(0.032, 0.009, 8, 16), metalM, 0, -0.115, 0));
  lantG.add(blob(0.018, 0.018, 0.018, metalM, 0, -0.15, 0));
  // 灯顶盖：上小下宽的锥筒盖+盖缘圈，盖下框口（灯体上框）
  lantG.add(mesh(new THREE.CylinderGeometry(0.045, 0.11, 0.09, 16), metalM, 0, -0.20, 0));
  hoopFlat(lantG, 0.11, 0.013, metalM, 0, -0.242, 0);
  box(lantG, 0.20, 0.03, 0.20, metalM, 0, -0.255, 0);
  // 发光罩面板：前后左右四面暖黄半透板，边框立柱压住四角，前板再加一根中梃竖条分格
  box(lantG, 0.155, 0.27, 0.012, panelM, 0, -0.40, 0.094);
  box(lantG, 0.155, 0.27, 0.012, panelM, 0, -0.40, -0.094);
  box(lantG, 0.012, 0.27, 0.155, panelM, 0.094, -0.40, 0);
  box(lantG, 0.012, 0.27, 0.155, panelM, -0.094, -0.40, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      box(lantG, 0.022, 0.30, 0.022, metalM, sx * 0.088, -0.40, sz * 0.088);
    }
  }
  box(lantG, 0.016, 0.27, 0.014, metalM, 0, -0.40, 0.098);
  box(lantG, 0.20, 0.03, 0.20, metalM, 0, -0.545, 0); // 灯底框
  lantG.add(mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.05, 10), metalM, 0, -0.50, 0)); // 灯芯座（静态留在灯组内，脉冲核心不含它）
  // 发光核心子组（名 lampGlow）：原点在核心中心，内芯筒+焰形亮核+外晕三层同组做脉冲缩放
  const glowG = new THREE.Group();
  glowG.name = 'lampGlow';
  glowG.position.set(0, -0.40, 0);
  glowG.add(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 14), glowCoreM, 0, 0, 0));
  glowG.add(blob(0.034, 0.062, 0.034, mat(0xffe6a8, 0.3, { emissive: 0xffc266, emissiveIntensity: 2.2 }), 0, 0.028, 0));
  const halo = blob(0.105, 0.14, 0.105, haloM, 0, 0, 0);
  glowG.add(halo);
  lantG.add(glowG);
  // 灯底盖+穗子：下收锥盖，红穗垂在盖下一截（穗尖带收口小锥）
  lantG.add(mesh(new THREE.CylinderGeometry(0.09, 0.04, 0.07, 14), metalM, 0, -0.595, 0));
  lantG.add(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.07, 8), tasselM, 0, -0.665, 0));
  lantG.add(mesh(new THREE.CylinderGeometry(0.008, 0.034, 0.09, 12), tasselM, 0, -0.74, 0));
  g.add(lantG);

  // 柱身小钉牌：空白浅木板钉在柱前腰高处，四角钉点，板面留白不写字（栏杆/分区牌的挂位）
  box(g, 0.17, 0.23, 0.012, woodDark, postX, 0.16, 0.05);
  box(g, 0.15, 0.21, 0.018, mat(p.lampPlate ?? 0xe8cf9e, 0.68), postX, 0.16, 0.06);
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      nail(g, postX + sx * 0.058, 0.16 + sy * 0.082, 0.071, mat(0x3c4652, 0.4), 0.011);
    }
  }
  // 脚边石块：柱根主石压住柱脚，旁侧大石+小卵石错落，底边共同落在地面 y=-1.10
  g.add(stone(0.20, 0.09, 0.16, stoneM, postX, -1.01, 0.03));
  g.add(stone(0.13, 0.07, 0.11, mat(p.stoneLight ?? 0xa8adb3, 0.85), 0.03, -1.03, 0.10));
  g.add(stone(0.06, 0.04, 0.055, stoneM, -0.05, -1.06, 0.16));
  g.add(stone(0.15, 0.06, 0.12, stoneM, -0.38, -1.04, 0.08));
  // 草叶：三丛确定性排布的尖叶（根部在地面、叶尖朝上微倾），丛根错开不遮挡钉牌与灯影区
  const grassClumps: Array<[number, number, number, Array<[number, number, number]>]> = [
    // [根 x, 根 z, 丛高比, [倾角 rz, 叶高, 叶宽]...]
    [0.12, 0.10, 1, [[0.32, 0.30, 0.07], [0.08, 0.38, 0.08], [-0.18, 0.33, 0.07], [-0.42, 0.26, 0.06]]],
    [-0.42, 0.04, 1, [[0.25, 0.28, 0.07], [-0.05, 0.34, 0.075], [-0.3, 0.24, 0.06]]],
    [0.34, 0.06, 1, [[0.15, 0.27, 0.065], [-0.12, 0.32, 0.07], [-0.35, 0.22, 0.055]]],
  ];
  for (const [cx2, cz2, , blades] of grassClumps) {
    for (const [rz, bh, bw] of blades) {
      const dx = -Math.sin(rz), dy = Math.cos(rz);
      const blade = fin(bw, bh, 0.026, grassM, cx2 + dx * bh * 0.5, -1.10 + dy * bh * 0.5, cz2, rz);
      g.add(blade);
    }
  }
  return g;
}
