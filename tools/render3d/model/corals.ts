/**
 * corals.ts — 珊瑚与海葵类程序化模型（7 个建造器，独立成组）。
 *
 * 通用约定：原点在底部中心贴地（y=0），向上 +Y 生长，正面朝 +Z，
 * 名义尺寸约 1 单位；palette 键 body/tip/accent/inner（主理人清单传色，
 * 各建造器带原作色系缺省值）；确定性由 opts.seed 派生 LCG（缺省 7）。
 * 可动子组按 poseAnim 规约命名且原点落在支点：sway0（整株）、fan0（扇面，
 * 基部支点）、polyp（脑珊瑚沟纹，根心支点）、tentacle0（海葵触手冠，盘面
 * 支点）、glow0（发光梢端，根心收纳）。珊瑚多为硬质分枝，仅海绵整簇、
 * 海扇扇面、海葵触手与发光点需要动，命名只落在真正可动的物种上。
 */
import * as THREE from 'three';
import { mat, mesh, blob, stone, taperedTube, latheMesh } from './base.ts';

type V3 = [number, number, number];

/** 确定性随机：缺省 seed=7，与全仓模型同口径，禁止 Math.random。 */
function seededRnd(opts: any) {
  let s = (((opts || {}).seed) >>> 0) || 7;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** 由倾角（离竖直）与方位角生成的单位方向，方位 0 朝 +X。 */
function dirVec(tilt: number, az: number): V3 {
  return [Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az)];
}
function addScaled(p: V3, d: V3, s: number): V3 {
  return [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];
}
/** 三点变径管：起、中、梢，半径由 r0 线性收至 r1。 */
function addTube(parent: THREE.Group, pts: V3[], r0: number, r1: number, material: any, tub = 14, rad = 10) {
  const m = taperedTube(pts as any, (t: number) => r0 + (r1 - r0) * t, material, tub, rad);
  parent.add(m);
  return m;
}

/* ---------- 1. 鹿角珊瑚：三簇主干三级分枝，梢端浅色球收口 ---------- */
export function buildStaghornCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'staghorn_coral';
  const bodyM = mat(p.body ?? 0xe8836b, 0.6);
  const tipM = mat(p.tip ?? 0xf7d9b0, 0.5);
  const baseM = mat(p.accent ?? 0x8a7a68, 0.9);

  // 砾石底盘：棱面砾石压地，附几粒小石点出礁石附着感（灰褐由 accent 给）
  g.add(stone(0.40, 0.09, 0.32, baseM, 0, 0.045, 0));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.15 + 0.5;
    g.add(stone(0.09, 0.045, 0.07, baseM, Math.cos(a) * 0.30, 0.03, Math.sin(a) * 0.24));
  }

  // 三簇主干错落：中簇略高，两侧簇方位朝外展开；每簇主干→两叉→侧芽三级
  const stalks = [
    { x: -0.22, z: -0.03, az: Math.PI, sc: 0.95 },
    { x: 0, z: 0.09, az: 0.9, sc: 1.12 },
    { x: 0.22, z: -0.03, az: 0, sc: 0.9 },
  ];
  for (const st of stalks) {
    const base: V3 = [st.x, 0.06, st.z];
    const len0 = 0.38 * st.sc * (0.92 + rnd() * 0.16);
    const d0 = dirVec(0.22 + rnd() * 0.12, st.az + (rnd() - 0.5) * 0.3);
    const node0 = addScaled(base, d0, len0);
    addTube(g, [base, addScaled(base, d0, len0 * 0.52), node0], 0.058 * st.sc, 0.046 * st.sc, bodyM);
    g.add(blob(0.062 * st.sc, 0.062 * st.sc, 0.058 * st.sc, bodyM, node0[0], node0[1], node0[2]));
    for (const side of [-1, 1]) {
      const tilt1 = 0.55 + rnd() * 0.2;
      const az1 = st.az + side * (0.45 + rnd() * 0.25);
      const d1 = dirVec(tilt1, az1);
      const len1 = 0.30 * st.sc * (0.9 + rnd() * 0.2);
      const mid1 = addScaled(node0, d1, len1 * 0.52);
      const end1 = addScaled(node0, d1, len1);
      addTube(g, [node0, mid1, end1], 0.042 * st.sc, 0.026 * st.sc, bodyM, 12);
      // 侧芽自分叉中段探出，鹿角的密感来自这一级短叉而非主干数量
      const dB = dirVec(tilt1 + 0.45 + rnd() * 0.2, az1 + side * 0.35);
      const lenB = 0.17 * st.sc * (0.85 + rnd() * 0.3);
      const endB = addScaled(mid1, dB, lenB);
      addTube(g, [mid1, addScaled(mid1, dB, lenB * 0.5), endB], 0.024 * st.sc, 0.014 * st.sc, bodyM, 8, 8);
      g.add(blob(0.032 * st.sc, 0.034 * st.sc, 0.032 * st.sc, tipM, endB[0], endB[1], endB[2]));
      g.add(blob(0.046 * st.sc, 0.05 * st.sc, 0.044 * st.sc, tipM, end1[0], end1[1], end1[2]));
    }
  }
  return g;
}

/* ---------- 2. 脑珊瑚：扁半球本体 + 蜿蜒沟纹沟脊，沟纹组 polyp ---------- */
export function buildBrainCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'brain_coral';
  const bodyM = mat(p.body ?? 0xc2a15c, 0.65);
  const grooveM = mat(p.accent ?? 0x6e5636, 0.7);

  // 扁半球：lathe 轮廓自底心出至肩部再收至顶心，只露上半成丘状
  const prof: [number, number][] = [
    [0.001, 0], [0.38, 0], [0.50, 0.04], [0.52, 0.12], [0.48, 0.26],
    [0.40, 0.38], [0.28, 0.47], [0.14, 0.52], [0.001, 0.54],
  ];
  g.add(latheMesh(prof, bodyM, 48));
  // 顶部表面高度反查（与轮廓同源），沟纹路径贴面半嵌，读作沟脊而非浮管
  const topProf: [number, number][] = [[0, 0.54], [0.14, 0.52], [0.28, 0.47], [0.40, 0.38], [0.48, 0.26], [0.52, 0.12]];
  const domeY = (r: number) => {
    const rr = Math.min(0.52, Math.max(0, r));
    for (let i = 1; i < topProf.length; i++) {
      if (rr <= topProf[i][0]) {
        const [r0, y0] = topProf[i - 1], [r1, y1] = topProf[i];
        return y0 + (y1 - y0) * ((rr - r0) / Math.max(0.001, r1 - r0));
      }
    }
    return 0.12;
  };
  const onDome = (x: number, z: number): V3 => [x, domeY(Math.hypot(x, z)) + 0.002, z];

  const polyp = new THREE.Group();
  polyp.name = 'polyp';
  g.add(polyp);

  // 四条近平行蜿蜒沟带横越丘顶（方向逐条微转、相位错开），每条再分短支脉
  for (let k = 0; k < 4; k++) {
    const A = 0.5 + k * 0.18;
    const cosA = Math.cos(A), sinA = Math.sin(A);
    const vOff = -0.27 + k * 0.18;
    const uMax = Math.sqrt(Math.max(0.01, 0.52 * 0.52 - vOff * vOff)) * 0.9;
    const pts: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const u = -uMax + (2 * uMax) * (i / 8);
      const v = vOff + 0.055 * Math.sin(u * 9 + k * 1.7) + 0.02 * Math.sin(u * 17 + k);
      pts.push(onDome(u * cosA - v * sinA, u * sinA + v * cosA));
    }
    polyp.add(taperedTube(pts as any,
      (t: number) => 0.034 * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, t)))),
      grooveM, 36, 10));
    // 支脉自沟身向侧面短探三根，脑珊瑚的迷宫感靠支脉互咬而非单线条
    for (const idx of [2, 4, 6]) {
      const side = idx === 4 ? -1 : 1;
      const len = 0.15 + rnd() * 0.05;
      const perp: V3 = [-sinA, 0, cosA];
      const along: V3 = [cosA, 0, sinA];
      const p0 = pts[idx];
      const p1 = onDome(p0[0] + perp[0] * side * len * 0.5 + along[0] * 0.03, p0[2] + perp[2] * side * len * 0.5 + along[2] * 0.03);
      const p2 = onDome(p0[0] + perp[0] * side * len + along[0] * 0.06, p0[2] + perp[2] * side * len + along[2] * 0.06);
      addTube(polyp, [p0, p1, p2], 0.022, 0.008, grooveM, 10, 8);
    }
  }
  return g;
}

/* ---------- 3. 桌珊瑚：短粗干 + 宽大薄盘 + rim 环 + 盘底放射肋 ---------- */
export function buildTableCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'table_coral';
  const bodyM = mat(p.body ?? 0xd98a5f, 0.6);
  const tipM = mat(p.tip ?? 0xf7d9b0, 0.5);
  const accentM = mat(p.accent ?? 0xa35f3f, 0.65);

  // 短粗主干承托盘心，干径近盘面三角受力位，整体重心压低
  const trunkM = latheMesh([
    [0.001, 0], [0.21, 0], [0.185, 0.10], [0.155, 0.28], [0.17, 0.44], [0.21, 0.52], [0.001, 0.54],
  ], bodyM, 36);
  g.add(trunkM);

  // 桌面盘：轮廓自盘底心沿下表面出至缘口再回折上表面，顶微凸、缘向下薄收
  const disc = latheMesh([
    [0.001, 0.52], [0.18, 0.53], [0.34, 0.55], [0.48, 0.57], [0.58, 0.60], [0.60, 0.63],
    [0.56, 0.67], [0.40, 0.70], [0.20, 0.71], [0.001, 0.72],
  ], bodyM, 56);
  g.add(disc);

  // rim 环压扁贴住上表面边缘，是桌珊瑚从侧面也能认出的浅色描边
  const rim = mesh(new THREE.TorusGeometry(0.515, 0.034, 12, 56), tipM, 0, 0.672, 0);
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(1, 1, 0.55);
  g.add(rim);

  // 盘底放射肋：细管自干顶向缘口斜下，背面结构在侧下视角才显形
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const cx = Math.cos(a), sz = Math.sin(a);
    addTube(g, [
      [cx * 0.08, 0.53, sz * 0.08],
      [cx * 0.30, 0.548, sz * 0.30],
      [cx * 0.50, 0.588, sz * 0.50],
    ], 0.02, 0.012, accentM, 10, 8);
  }

  // 盘面疹粒环：小扁球散布上表面，近看是珊瑚虫口、远看是盘面肌理
  const topProf: [number, number][] = [[0, 0.72], [0.20, 0.71], [0.40, 0.70], [0.56, 0.67]];
  const topY = (r: number) => {
    for (let i = 1; i < topProf.length; i++) {
      if (r <= topProf[i][0]) {
        const [r0, y0] = topProf[i - 1], [r1, y1] = topProf[i];
        return y0 + (y1 - y0) * ((r - r0) / Math.max(0.001, r1 - r0));
      }
    }
    return 0.67;
  };
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rnd() * 0.3;
    const r = 0.30 + rnd() * 0.18;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    g.add(blob(0.028, 0.016, 0.028, i % 3 === 0 ? tipM : accentM, x, topY(r) + 0.006, z));
  }
  return g;
}

/* ---------- 4. 海扇：窄基宽顶的挤出扇面 + 放射肋网纹，整扇 fan0 ---------- */
export function buildFanCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'fan_coral';
  const fanM = mat(p.body ?? 0xc95f7a, 0.65, { side: THREE.DoubleSide });
  const ribM = mat(p.accent ?? 0xe88aa0, 0.6);
  const baseM = mat(p.tip ?? 0x8a7a68, 0.9);

  // 岩基：扁石压地垫住扇柄，扇体质量感落在基座而非扇面根部
  g.add(stone(0.19, 0.08, 0.14, baseM, 0, 0.04, 0));
  g.add(stone(0.07, 0.04, 0.05, baseM, -0.17, 0.025, 0.08));
  g.add(stone(0.06, 0.035, 0.05, baseM, 0.16, 0.02, -0.07));
  g.add(blob(0.10, 0.09, 0.09, fanM, 0, 0.08, 0));

  // 扇形轮廓：柄窄、两侧外扩、顶缘四段波浪；挤出 0.03 成薄片
  const fanHalfW = (y: number) => 0.05 + 0.44 * Math.pow(Math.min(1, Math.max(0, y) / 0.88), 0.85);
  const shape = new THREE.Shape();
  shape.moveTo(-0.055, 0);
  shape.quadraticCurveTo(-0.22, 0.35, -0.48, 0.62);
  shape.quadraticCurveTo(-0.50, 0.72, -0.50, 0.80);
  shape.quadraticCurveTo(-0.35, 0.88, -0.18, 0.84);
  shape.quadraticCurveTo(-0.09, 0.93, 0, 0.89);
  shape.quadraticCurveTo(0.09, 0.92, 0.18, 0.84);
  shape.quadraticCurveTo(0.35, 0.88, 0.50, 0.80);
  shape.quadraticCurveTo(0.28, 0.40, 0.055, 0);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.03, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.005, bevelSegments: 1, curveSegments: 18,
  });
  geo.translate(0, 0, -0.015);

  // fan0 支点在柄根（岩基顶），扇面与其肋网同组摆动，基座本身不晃
  const fan0 = new THREE.Group();
  fan0.name = 'fan0';
  fan0.position.set(0, 0.09, 0);
  g.add(fan0);
  fan0.add(mesh(geo, fanM));

  // 放射肋：正面五根、背面试错位四根两层交错，肋梢收在顶缘内侧
  const ribLayer = (ss: number[], yTops: number[], z: number) => {
    ss.forEach((s, i) => {
      const yTop = yTops[i];
      const ex = s * fanHalfW(yTop) * 0.95;
      const start: V3 = [s * 0.02, 0.03, z];
      const mid: V3 = [ex * 0.52, yTop * 0.52, z];
      const end: V3 = [ex, yTop, z];
      addTube(fan0, [start, mid, end], 0.015, 0.008, ribM, 14, 8);
    });
  };
  ribLayer([-0.92, -0.46, 0, 0.46, 0.92], [0.70, 0.79, 0.83, 0.79, 0.70], 0.030);
  ribLayer([-0.68, -0.24, 0.24, 0.68], [0.76, 0.82, 0.82, 0.76], -0.030);

  // 同心弧：三道弧线按扇宽缩放横贯，随高度外扩，截断放射肋成网眼
  for (const y0 of [0.28, 0.48, 0.68]) {
    const pts: V3[] = [];
    for (let i = 0; i <= 8; i++) {
      const s = -1 + (i / 4);
      pts.push([s * fanHalfW(y0) * 0.92, y0 - 0.045 * s * s + (rnd() - 0.5) * 0.004, 0.030]);
    }
    fan0.add(taperedTube(pts as any,
      (t: number) => 0.013 * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, t)))),
      ribM, 28, 8));
  }
  return g;
}

/* ---------- 5. 管海绵：五根 lathe 竖管错落，口缘环 + 深色内盘，整簇 sway0 ---------- */
export function buildTubeSponge(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'tube_sponge';
  const bodyM = mat(p.body ?? 0xe0a83c, 0.7, { side: THREE.DoubleSide });
  const innerM = mat(p.inner ?? 0x5a3a1a, 0.85);
  const rimM = mat(p.tip ?? 0xf7d9b0, 0.55);
  const baseM = mat(p.accent ?? 0xb97f2a, 0.85);

  // 整簇同组摇摆：管束根心即支点，管子只绕基部小幅倾摆
  const sway0 = new THREE.Group();
  sway0.name = 'sway0';
  g.add(sway0);
  sway0.add(stone(0.46, 0.07, 0.36, baseM, 0, 0.035, 0));

  // 单管轮廓：外壁上行、越口缘、贴内壁下行至内底心，一件 lathe 成壶嘴管
  const tubeProf = (h: number, r: number): [number, number][] => [
    [0.001, 0], [r * 0.92, 0], [r, h * 0.06], [r * 0.96, h * 0.45], [r * 0.88, h * 0.8],
    [r * 0.92, h * 0.96], [r * 0.86, h], [r * 0.68, h * 0.98], [r * 0.60, h * 0.75],
    [r * 0.58, h * 0.45], [r * 0.40, h * 0.30], [0.001, h * 0.28],
  ];
  const tubes = [
    { x: 0, z: 0, h: 0.92, r: 0.17, rz: 0.02 },
    { x: -0.29, z: -0.06, h: 0.68, r: 0.13, rz: 0.09 },
    { x: 0.28, z: -0.04, h: 0.78, r: 0.14, rz: -0.07 },
    { x: 0.15, z: 0.17, h: 0.50, r: 0.11, rz: -0.05 },
    { x: -0.13, z: -0.19, h: 0.56, r: 0.11, rz: 0.06 },
  ];
  for (const t of tubes) {
    const tg = new THREE.Group();
    tg.position.set(t.x, 0.03, t.z);
    tg.rotation.set((rnd() - 0.5) * 0.08, 0, t.rz + (rnd() - 0.5) * 0.04);
    tg.add(latheMesh(tubeProf(t.h, t.r), bodyM, 36));
    // 管口内盘：沉在内腔中段的深色圆面，俯看时给出管深而不是见底反光
    tg.add(mesh(new THREE.CylinderGeometry(t.r * 0.55, t.r * 0.55, 0.015, 20), innerM, 0, t.h * 0.38, 0));
    const rim = mesh(new THREE.TorusGeometry(t.r * 0.82, 0.02, 10, 32), rimM, 0, t.h * 0.99, 0);
    rim.rotation.x = Math.PI / 2;
    tg.add(rim);
    sway0.add(tg);
  }
  return g;
}

/* ---------- 6. 深海发光珊瑚：贴地密枝 + 发光梢端收进 glow0 ---------- */
export function buildGlowCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'glow_coral';
  const bodyM = mat(p.body ?? 0x46357e, 0.55);
  const baseM = mat(p.accent ?? 0x2c2058, 0.85);
  const glowC = p.tip ?? 0x7ef0e0;
  const glowM = mat(glowC, 0.3, { emissive: glowC, emissiveIntensity: 1.6 });

  // 暗色岩丘垫底：深海珊瑚贴地生长，丘体压低让发光点成为视觉重心
  g.add(stone(0.38, 0.11, 0.32, baseM, 0, 0.055, 0));
  g.add(stone(0.10, 0.05, 0.08, baseM, -0.30, 0.03, 0.14));
  g.add(stone(0.08, 0.045, 0.07, baseM, 0.28, 0.025, -0.12));

  // 发光件全数收进 glow0（根心支点），后续可只脉动发光点而不动枝体
  const glow0 = new THREE.Group();
  glow0.name = 'glow0';
  g.add(glow0);

  // 五簇短枝围拢：中心一簇略挺、四周向外摊，比鹿角短而密、贴地展开
  const stalks: { x: number; z: number; az: number; sc: number }[] = [
    { x: 0, z: 0.02, az: 0.7, sc: 1.1 },
  ];
  for (let i = 0; i < 4; i++) {
    const a = 0.4 + i * (Math.PI / 2) + 0.35;
    stalks.push({ x: Math.cos(a) * 0.16, z: Math.sin(a) * 0.16, az: a, sc: 0.9 + rnd() * 0.15 });
  }
  for (const st of stalks) {
    const base: V3 = [st.x, 0.08, st.z];
    const len0 = 0.34 * st.sc * (0.9 + rnd() * 0.2);
    const d0 = dirVec(0.34 + rnd() * 0.15, st.az + (rnd() - 0.5) * 0.3);
    const node0 = addScaled(base, d0, len0);
    addTube(g, [base, addScaled(base, d0, len0 * 0.52), node0], 0.052 * st.sc, 0.042 * st.sc, bodyM, 12);
    g.add(blob(0.052 * st.sc, 0.052 * st.sc, 0.05 * st.sc, bodyM, node0[0], node0[1], node0[2]));
    for (const side of [-1, 1]) {
      const tilt1 = 0.62 + rnd() * 0.25;
      const az1 = st.az + side * (0.55 + rnd() * 0.25);
      const d1 = dirVec(tilt1, az1);
      const len1 = 0.26 * st.sc * (0.9 + rnd() * 0.2);
      const mid1 = addScaled(node0, d1, len1 * 0.5);
      const end1 = addScaled(node0, d1, len1);
      addTube(g, [node0, mid1, end1], 0.036 * st.sc, 0.022 * st.sc, bodyM, 10);
      glow0.add(blob(0.045, 0.048, 0.045, glowM, end1[0], end1[1], end1[2]));
      glow0.add(blob(0.028, 0.03, 0.028, glowM, mid1[0], mid1[1], mid1[2]));
    }
  }
  return g;
}

/* ---------- 7. 海葵：圆柱基座 + 盘面 + 向外弯垂触手冠 tentacle0 ---------- */
export function buildAnemone(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'anemone';
  const bodyM = mat(p.body ?? 0xd96a8a, 0.6);
  const accentM = mat(p.accent ?? 0xb84a6e, 0.6);
  const tipM = mat(p.tip ?? 0xf7d9b0, 0.5);
  const innerM = mat(p.inner ?? 0x7a2e4a, 0.7);

  // 圆柱基座：lathe 直筒略收至盘沿，足盘扁环外扩贴地，柱身给触手冠立足
  g.add(latheMesh([
    [0.001, 0], [0.34, 0], [0.36, 0.08], [0.32, 0.22], [0.30, 0.30], [0.34, 0.34], [0.001, 0.36],
  ], bodyM, 40));
  g.add(stone(0.38, 0.05, 0.38, accentM, 0, 0.025, 0));
  // 盘面与中心口：盘面浅盖柱顶，深色口居中，触手自盘面外圈生出
  g.add(mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.05, 32), accentM, 0, 0.35, 0));
  g.add(blob(0.09, 0.028, 0.09, innerM, 0, 0.375, 0));

  // 触手冠：支点落盘面中心，外圈八根向外弯垂、内圈五根较直上探
  const crown = new THREE.Group();
  crown.name = 'tentacle0';
  crown.position.set(0, 0.36, 0);
  g.add(crown);
  const tentacle = (az: number, ringR: number, len: number, droop: boolean) => {
    const radial: V3 = [Math.cos(az), 0, Math.sin(az)];
    const start: V3 = [radial[0] * ringR, 0.015, radial[2] * ringR];
    const mid: V3 = droop
      ? [start[0] + radial[0] * len * 0.30, 0.015 + len * 0.55, start[2] + radial[2] * len * 0.30]
      : [start[0] + radial[0] * len * 0.12, 0.015 + len * 0.55, start[2] + radial[2] * len * 0.12];
    const tip: V3 = droop
      ? [start[0] + radial[0] * len * 0.88, 0.015 + len * 0.40, start[2] + radial[2] * len * 0.88]
      : [start[0] + radial[0] * len * 0.28, 0.015 + len * 0.85, start[2] + radial[2] * len * 0.28];
    addTube(crown, [start, mid, tip], 0.04, 0.022, accentM, 12, 8);
    crown.add(blob(0.042, 0.046, 0.042, tipM, tip[0], tip[1], tip[2]));
  };
  for (let i = 0; i < 8; i++) {
    tentacle((i / 8) * Math.PI * 2 + rnd() * 0.2, 0.24, 0.34 + rnd() * 0.08, true);
  }
  for (let i = 0; i < 5; i++) {
    tentacle((i / 5) * Math.PI * 2 + 0.4 + rnd() * 0.2, 0.10, 0.30 + rnd() * 0.06, false);
  }
  return g;
}
