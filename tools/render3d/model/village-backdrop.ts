/**
 * village-backdrop.ts — 鲛人村三件套：远景洞窟背景（buildVillageBackdrop）、
 * 横向地面条带（buildVillageGround）、散布道具（buildVillageProp）。
 *
 * 建模契约（与 base.ts / scene.ts 同口径）：
 * - 组件模型原点在地面中心、+Y 向上、正面朝 +Z；backdrop 例外，坐标系与
 *   buildScene 固定取景全屏场景一致（x∈[-4.8,4.8]、y∈[-2.7,2.7]，图层按 z 由远到近）。
 * - 随机数全部由 opts.seed 派生的 LCG 序列给出，不用 Math.random，保证同一 seed 构图可复现。
 * - 动画节点只许用这些名字（主代理在 poseAnim 补对应规则后驱动）：
 *   beams（光束组）、particles（浮游组）、kelp0…（海草组，组原点在根部）、
 *   vGlow0…（辉光组/辉光球脉冲）、vPearl（珍珠本体脉冲缩放）。其余节点一律不命名。
 */
import * as THREE from 'three';
import { mat, mesh, blob, stone, fin, finFan, taperedTube, latheMesh, limbSegment } from './base.ts';

/* ---------- 确定性随机与共用小件 ---------- */

/** 由 seed 派生 LCG 序列（与 scene.ts 的 rnd 同式：1664525/1013904223）。 */
function makeRng(seedInput: any, fallback: number) {
  let state = (Math.floor(Number(seedInput) || fallback) >>> 0) || fallback;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * 海草整丛（本地形态，原点在根部）：根球 + 三片长叶 fin 向外扇开，
 * 每片叶面沿叶向加一根变径中肋管、顺叶向微弯（参照 scene.ts 旧 kelp 小函数
 * 「三片 fin + 中肋管」写法）。返回的组由调用方命名 kelpN 并摆位。
 */
function kelpClump(rnd: () => number, leafMat: THREE.Material, ribMat: THREE.Material, height = 0.9) {
  const g = new THREE.Group();
  const rootR = height * 0.17;
  g.add(blob(rootR, rootR * 0.55, rootR * 0.8, ribMat, 0, rootR * 0.32, 0));
  const leans = [-0.52, -0.06, 0.47];
  const lenF = [0.84, 1.0, 0.9];
  for (let i = 0; i < 3; i++) {
    const lean = leans[i] + (rnd() - 0.5) * 0.12;
    const len = height * lenF[i] * (0.92 + rnd() * 0.16);
    const dirX = Math.sin(lean), dirY = Math.cos(lean);
    const cz = (i - 1) * height * 0.045;
    const cx = dirX * len * 0.36, cy = dirY * len * 0.36 + rootR * 0.45;
    const leaf = fin(height * 0.2, len, height * 0.045, leafMat, cx, cy, cz, -lean);
    g.add(leaf);
    // 中肋管：自根部沿叶向铺到叶梢，perp 方向的 bend 让肋顺叶面微弯、梢端再收一截
    const bend = height * 0.055;
    const perpX = dirY, perpY = -dirX;
    const baseX = dirX * rootR * 0.4, baseY = rootR * 0.5;
    const midX = baseX + dirX * len * 0.48 + perpX * bend;
    const midY = baseY + dirY * len * 0.48 + perpY * bend;
    const tipX = cx + dirX * len * 0.44 + perpX * bend * 1.7;
    const tipY = cy + dirY * len * 0.44 + perpY * bend * 1.7;
    g.add(taperedTube(
      [[baseX, baseY, cz + height * 0.03], [midX, midY, cz + height * 0.035], [tipX, tipY, cz + height * 0.03]],
      (t) => height * (0.03 - t * 0.021), ribMat, 10, 6,
    ));
  }
  return g;
}

/** 鹿角分枝珊瑚（scene.ts antlerCoral 同式）：变径管主干到顶节点两叉，梢端球收口，叉中段带短侧芽。 */
function antlerCoral(parent: THREE.Object3D, x: number, y: number, z: number, s: number, material: THREE.Material, lean = 0) {
  const dirOf = (a: number) => [Math.sin(a), Math.cos(a)] as const;
  const [tx, ty] = dirOf(lean);
  const nx = x + tx * s * 0.55, ny = y + ty * s * 0.55;
  parent.add(taperedTube(
    [[x, y, z], [x + tx * s * 0.28, y + ty * s * 0.28, z], [nx, ny, z]],
    (t) => s * (0.16 - t * 0.07), material, 8, 8,
  ));
  for (const side of [-1, 1]) {
    const a = lean + side * 0.5;
    const [fx, fy] = dirOf(a);
    const mx = nx + fx * s * 0.38, my = ny + fy * s * 0.38;
    const ex = nx + fx * s * 0.78, ey = ny + fy * s * 0.78;
    parent.add(taperedTube(
      [[nx, ny, z], [mx, my, z], [ex, ey, z + s * 0.05]],
      (t) => s * (0.1 - t * 0.07), material, 8, 8,
    ));
    const [bx, by] = dirOf(a + side * 0.55);
    parent.add(taperedTube(
      [[mx, my, z], [mx + bx * s * 0.3, my + by * s * 0.3, z + s * 0.04]],
      (t) => s * (0.05 - t * 0.03), material, 6, 6,
    ));
    parent.add(blob(s * 0.1, s * 0.1, s * 0.08, material, ex, ey, z + s * 0.05));
  }
  parent.add(blob(s * 0.12, s * 0.12, s * 0.09, material, nx, ny, z));
}

/** 发光晶簇（组原点在簇根）：基岩小团 + 细长八面体向外微倾簇立，部分晶面带 emissive 自发光。 */
function crystalCluster(rnd: () => number, crystalMat: THREE.Material, rockMat: THREE.Material, s = 1) {
  const g = new THREE.Group();
  g.add(stone(0.16 * s, 0.07 * s, 0.12 * s, rockMat, 0, 0.02 * s, 0));
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.5;
    const tilt = 0.18 + rnd() * 0.35;
    const h = (0.14 + rnd() * 0.18) * s;
    const cry = mesh(new THREE.OctahedronGeometry(0.055 * s), crystalMat,
      Math.cos(a) * 0.09 * s, h * 0.55, Math.sin(a) * 0.09 * s);
    cry.scale.set(0.62, h / 0.055 * 0.55, 0.62);
    cry.rotation.set(Math.sin(a) * tilt, rnd() * Math.PI, -Math.cos(a) * tilt);
    g.add(cry);
  }
  const core = mesh(new THREE.OctahedronGeometry(0.07 * s), crystalMat, 0, 0.16 * s, 0);
  core.scale.set(0.7, 2.1, 0.7);
  core.rotation.z = (rnd() - 0.5) * 0.3;
  g.add(core);
  return g;
}

/* ---------- 1. 远景背景：海底洞窟里的鲛人村 ---------- */

/**
 * 固定取景全屏背景（x∈[-4.8,4.8]、y∈[-2.7,2.7]）：四层构图
 * 「洞顶钟乳 — 两侧岩框 — 远屋脊剪影带 — 中央留空」。
 * 中央区（|x|<3.2 且 -1.2<y<1.6）除光束、浮游点与远屋脊外不放任何实体。
 */
export function buildVillageBackdrop(p: any = {}, opts: any = {}) {
  const rnd = makeRng(opts.seed, 11);
  const g = new THREE.Group();
  const wallFar = p.wallFar ?? 0x2b6572;   // 最远层：亮 teal，示意洞深处透光
  const wallMid = p.wallMid ?? 0x1d4d5f;
  const wallDeep = p.wallDeep ?? 0x14384a;
  const rockDark = mat(p.rockDark ?? 0x1b2f38, 0.95);
  const rockDark2 = mat(p.rockDark2 ?? 0x223a42, 0.95);

  // 三层水色洞壁面：最远层整幅平面打底（亮），中/近两层用上缘波浪轮廓的挤出墙面
  // 叠在前方，波浪边避免三层之间出现笔直分界线。整体压得比前景建筑暗一阶。
  const farPlane = mesh(new THREE.PlaneGeometry(10, 5.6), mat(wallFar, 0.95), 0, 0, -3.4);
  g.add(farPlane);
  // 洞深透光晕：最远层中央偏上的一团淡光（半透明），作中间亮口的来源，压在钟乳之后
  const glowMat = mat(0x9fd8dd, 0.4, { transparent: true, opacity: 0.32, emissive: 0x5fb6c4, emissiveIntensity: 0.5 });
  g.add(blob(1.7, 1.0, 0.06, glowMat, -0.5, 1.55, -3.32));
  const wallBand = (centerY: number, amp: number, color: number, z: number) => {
    const ph1 = rnd() * 6.28, ph2 = rnd() * 6.28;
    const topY = (x: number) => centerY + amp * Math.sin(x * 1.25 + ph1) + amp * 0.45 * Math.sin(x * 3.1 + ph2);
    const shape = new THREE.Shape();
    shape.moveTo(-5, -2.8);
    for (let x = -5; x <= 5.001; x += 0.25) shape.lineTo(x, topY(x));
    shape.lineTo(5, -2.8);
    shape.closePath();
    const m = mesh(
      new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false, curveSegments: 6 }),
      mat(color, 0.95), 0, 0, z,
    );
    g.add(m);
    return m;
  };
  wallBand(0.72, 0.3, wallMid, -3.26);
  wallBand(-1.25, 0.22, wallDeep, -3.08);

  // 洞顶钟乳石群：沿顶部一排倒锥（ConeGeometry 倒置，尖朝下），左右更密更长，
  // 中间留亮口只留短锥；后排一线矮锥错开半步、颜色浅一阶示意洞深。
  const stalactiteRow = (z: number, material: THREE.Material, lenScale: number, xOff: number) => {
    for (let x = -4.9 + xOff; x <= 4.9; x += 0.34) {
      const ax = Math.abs(x);
      const centerGap = ax < 1.5;
      if (centerGap && rnd() > 0.22) continue;              // 中央亮口：钟乳稀疏且短
      if (!centerGap && rnd() > 0.92) continue;             // 两侧偶留小缺口，避免一排齐头
      const len = (centerGap ? 0.35 + rnd() * 0.3 : 0.75 + rnd() * 0.65) * lenScale;
      const r = len * (0.16 + rnd() * 0.05);
      const cone = mesh(new THREE.ConeGeometry(r, len, 9), material,
        x + (rnd() - 0.5) * 0.08, 2.78 - len / 2, z + (rnd() - 0.5) * 0.06);
      cone.rotation.z = Math.PI + (rnd() - 0.5) * 0.1;      // 倒置：锥尖朝下
      g.add(cone);
    }
  };
  stalactiteRow(-3.0, mat(0x24404a, 0.95), 0.8, 0.17);
  stalactiteRow(-2.78, rockDark, 1.05, 0);
  // 顶部岩檐：两侧棱面岩块连排锚住钟乳根部，中间留口不排
  for (let x = -4.8; x <= 4.8; x += 0.55) {
    if (Math.abs(x) < 1.7) continue;
    g.add(stone(0.34 + rnd() * 0.14, 0.2 + rnd() * 0.08, 0.2, rockDark2,
      x + (rnd() - 0.5) * 0.12, 2.62 + rnd() * 0.08, -2.82));
  }

  // 光束组 beams：4 道倾斜半透明光柱自顶部洞缝斜射（盒，opacity 0.16–0.22），
  // 倾角与 scene.ts 浅海光束同向（顶部偏左、向下偏右），组名供 poseAnim 整组游移。
  const beams = new THREE.Group();
  beams.name = 'beams';
  g.add(beams);
  const beamMat0 = mat(0xbfeef7, 0.2, { transparent: true, opacity: 0.2 });
  const beamXs = [-2.35, -0.85, 0.75, 2.35];
  const beamWs = [0.55, 0.88, 0.66, 0.48];
  const beamOp = [0.22, 0.16, 0.19, 0.17];
  for (let i = 0; i < 4; i++) {
    const bm = beamMat0.clone() as THREE.MeshStandardMaterial;
    bm.opacity = beamOp[i];
    const beam = mesh(new THREE.BoxGeometry(beamWs[i] * (0.9 + rnd() * 0.2), 4.8, 0.05), bm,
      beamXs[i] + (rnd() - 0.5) * 0.2, 0.95, -2.55);
    beam.rotation.z = 0.3;
    beams.add(beam);
  }

  // 左右两侧洞壁岩柱（z≈-1.6）：大棱岩竖叠成柱 + 内侧探出岩钮，形成画框；
  // 内缘控制在 |x|≈3.4 以外，不侵入中央留空区。
  for (const side of [-1, 1]) {
    const ys = [-1.95, -0.75, 0.45, 1.65];
    for (let i = 0; i < ys.length; i++) {
      const r = stone(0.72 + rnd() * 0.12, 0.82 + rnd() * 0.15, 0.55,
        i % 2 ? rockDark : rockDark2,
        side * (4.32 + (rnd() - 0.5) * 0.12), ys[i], -1.6 + (rnd() - 0.5) * 0.15);
      r.rotation.z = (rnd() - 0.5) * 0.35;
      g.add(r);
    }
    for (const ky of [0.15, -1.25]) {
      const knob = stone(0.42, 0.5, 0.42, rockDark, side * 3.88, ky + (rnd() - 0.5) * 0.15, -1.62);
      knob.rotation.z = (rnd() - 0.5) * 0.5;
      g.add(knob);
    }
  }

  // 中远景屋脊剪影带（z≈-2.2）：一排深色简化屋形（盒身 + 三角顶挤出），
  // 屋顶一线压到 y≈-0.9，暗示村落纵深但不抢前景；脚下岩台带遮住屋身下沿。
  const houseM1 = mat(0x132631, 0.9);
  const houseM2 = mat(0x193140, 0.9);
  const roofM = mat(0x0c1c26, 0.9);
  const winM = mat(0xd9b98a, 0.4, { emissive: 0xa8793a, emissiveIntensity: 0.45 });
  const ledgeM = mat(0x14262f, 0.95);
  for (let x = -4.1; x <= 4.1; x += 0.52) {
    g.add(stone(0.36 + rnd() * 0.14, 0.17 + rnd() * 0.05, 0.16, ledgeM,
      x + (rnd() - 0.5) * 0.1, -1.62 + (rnd() - 0.5) * 0.08, -2.28));
  }
  const houseXs = [-3.3, -2.2, -1.1, 0, 1.1, 2.2, 3.3];
  for (let i = 0; i < houseXs.length; i++) {
    const hx = houseXs[i] + (rnd() - 0.5) * 0.16;
    const w = 0.78 + rnd() * 0.18;
    const bodyH = 0.46 + rnd() * 0.16;
    const baseY = -1.78;
    const body = mesh(new THREE.BoxGeometry(w, bodyH, 0.3), i % 2 ? houseM1 : houseM2,
      hx, baseY + bodyH / 2, -2.2);
    g.add(body);
    const roofH = 0.24 + rnd() * 0.08;
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-w / 2 - 0.08, 0);
    roofShape.lineTo(w / 2 + 0.08, 0);
    roofShape.lineTo(0, roofH);
    roofShape.closePath();
    g.add(mesh(
      new THREE.ExtrudeGeometry(roofShape, { depth: 0.38, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }),
      roofM, hx, baseY + bodyH - 0.02, -2.39,
    ));
    // 极少数屋身亮一扇小窗（暗金、低亮度），不抢前景建筑，只提示「有人住」
    if (rnd() > 0.45) {
      g.add(mesh(new THREE.BoxGeometry(0.09, 0.12, 0.02), winM,
        hx + (rnd() - 0.5) * w * 0.45, baseY + bodyH * (0.35 + rnd() * 0.3), -2.04));
    }
  }

  // 壁面发光晶簇 3 处（组名 vGlow0…，供辉光脉冲）：全部贴在两侧岩壁/低岩台上，
  // 坐标避开中央留空区（|x|>3.2 或 y<-1.2）。
  const crystalMat = mat(p.crystal ?? 0x9fe8f2, 0.25, { emissive: 0x4fc4d4, emissiveIntensity: 0.85 });
  const crystalSpots: Array<[number, number, number, number]> = [
    [-3.58, 0.5, -2.0, 1.0],
    [3.52, 1.0, -2.1, 1.15],
    [3.3, -1.42, -1.95, 0.85],
  ];
  for (let i = 0; i < crystalSpots.length; i++) {
    const [cx, cy, cz, cs] = crystalSpots[i];
    const cl = crystalCluster(rnd, crystalMat, rockDark, cs);
    cl.name = 'vGlow' + i;
    cl.position.set(cx, cy, cz);
    g.add(cl);
  }

  // 浮游组 particles：约 50 颗小亮点散布中层，部分带 emissive，整组供 poseAnim 漂浮。
  const particles = new THREE.Group();
  particles.name = 'particles';
  g.add(particles);
  const dotM = mat(0xd8f4ff, 0.3);
  const dotGlowM = mat(0xaee8f2, 0.2, { emissive: 0x63c8d8, emissiveIntensity: 0.8 });
  for (let i = 0; i < 50; i++) {
    const s = 0.016 + rnd() * 0.03;
    particles.add(blob(s, s, s * 0.7, rnd() > 0.65 ? dotGlowM : dotM,
      -4.6 + rnd() * 9.2, -2.3 + rnd() * 4.6, -2.35 + rnd() * 1.5));
  }

  // 底部中央暗色岩台带：承接前景地面模型（y≈-2.4 以下由地面条带遮盖），
  // 顶缘用棱面岩块打断直线，颜色取地面暗部一侧的青灰。
  const ledgeBandM = mat(p.ledge ?? 0x33413a, 0.95);
  g.add(mesh(new THREE.BoxGeometry(10, 0.78, 0.7), ledgeBandM, 0, -2.42, -1.78));
  const ledgeTopM = mat(0x3f5247, 0.95);
  for (let x = -4.7; x <= 4.7; x += 0.55) {
    g.add(stone(0.4 + rnd() * 0.16, 0.16 + rnd() * 0.06, 0.3, ledgeTopM,
      x + (rnd() - 0.5) * 0.14, -2.06 + (rnd() - 0.5) * 0.05, -1.78));
  }

  // 底部两侧远景海草组 kelp0..kelp3：深绿，站在岩台顶（y≈-2.05）沿左右收边，
  // 叶梢最高不越过 y≈-1.15，避免探入中央留空区下沿。
  const kelpBackdropM = mat(p.kelp ?? 0x20573c, 0.75);
  const kelpRibM = mat(0x163d29, 0.8);
  const kelpSpots: Array<[number, number, number, number]> = [
    [-3.95, -2.08, -1.82, 0.8],
    [-3.2, -2.1, -1.98, 0.62],
    [3.2, -2.1, -1.98, 0.66],
    [3.95, -2.08, -1.82, 0.84],
  ];
  for (let i = 0; i < kelpSpots.length; i++) {
    const [kx, ky, kz, kh] = kelpSpots[i];
    const clump = kelpClump(rnd, kelpBackdropM, kelpRibM, kh);
    clump.name = 'kelp' + i;
    clump.position.set(kx, ky, kz);
    g.add(clump);
  }
  return g;
}

/* ---------- 2. 横向长条地面 ---------- */

/**
 * 地面条带（原点在条带中心，x∈[-4.4,4.4]、y∈[-0.75,0.75]、深约 0.9）：
 * Extrude 波浪顶缘主沙体 + 正面三层带（上层浅沙 / 中层石板路 / 下层压暗沙）；
 * 石板路约 14 块横贯全带压住视觉中心；南北（前后）深色压边收口。
 */
export function buildVillageGround(p: any = {}, opts: any = {}) {
  const rnd = makeRng(opts.seed, 23);
  const g = new THREE.Group();
  const sandLight = mat(p.sandLight ?? 0xdcc08c, 0.9);
  const sandMid = mat(p.sandMid ?? 0x9a8663, 0.9);
  const sandDark = mat(p.sandDark ?? 0x66573f, 0.95);
  const trimM = mat(0x3d362a, 0.95);
  const ph1 = rnd() * 6.28, ph2 = rnd() * 6.28;
  // 顶边波浪线（主沙体与上层浅沙带共用同一相位，只是浅沙带下沉一截）
  const topY = (x: number) => 0.4 + 0.08 * Math.sin(x * 1.6 + ph1) + 0.035 * Math.sin(x * 4.1 + ph2);
  const wobbleY = (base: number, amp: number, freq: number, ph: number) => (x: number) =>
    base + amp * Math.sin(x * freq + ph);

  // 主沙体：Shape 顶边正弦起伏、底边平直，挤出深度 0.88 成条带厚，前脸在 z≈0.44
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-4.4, -0.75);
  bodyShape.lineTo(-4.4, topY(-4.4));
  for (let x = -4.4; x <= 4.4; x += 0.2) bodyShape.lineTo(x, topY(x));
  bodyShape.lineTo(4.4, -0.75);
  bodyShape.closePath();
  g.add(mesh(
    new THREE.ExtrudeGeometry(bodyShape, { depth: 0.88, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 8 }),
    sandMid, 0, 0, -0.44,
  ));

  // 正面带状层（贴在前脸的薄挤出片）：上层浅沙带顶边随主沙体波浪、下边微浪；
  // 下层压暗沙带顶边微浪。两带之间留出主沙体中层作石板路的底。
  const frontBand = (topFn: (x: number) => number, botFn: (x: number) => number, material: THREE.Material) => {
    const s = new THREE.Shape();
    s.moveTo(-4.4, botFn(-4.4));
    s.lineTo(-4.4, topFn(-4.4));
    for (let x = -4.4; x <= 4.4; x += 0.22) s.lineTo(x, topFn(x));
    s.lineTo(4.4, botFn(4.4));
    for (let x = 4.4; x >= -4.4; x -= 0.22) s.lineTo(x, botFn(x));
    s.closePath();
    const m = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: false, curveSegments: 6 }), material, 0, 0, 0.44);
    g.add(m);
    return m;
  };
  frontBand((x) => topY(x) - 0.05, wobbleY(0.17, 0.03, 2.2, ph1 + 1.3), sandLight);
  frontBand(wobbleY(-0.37, 0.03, 2.6, ph2 + 0.6), () => -0.75, sandDark);

  // 中层石板路：14 块扁圆石板沿中央横贯（圆柱压扁、面朝相机），
  // 间距/竖位/转角由 seed 确定性抖动，板面一条倒角条压出板面纹理。
  const stoneM1 = mat(p.stone ?? 0x7d8b84, 0.8);
  const stoneM2 = mat(0x6d7d78, 0.85);
  const bevelM = mat(0x93a39b, 0.7);
  const slabGeo = new THREE.CylinderGeometry(0.26, 0.285, 0.07, 20);
  slabGeo.rotateX(Math.PI / 2); // 圆面朝 +Z；下方 scale 的 y 分量压世界高度成椭圆板形（几何已烘转，轴向即世界轴向）
  const pathY = -0.05;
  for (let i = 0; i < 14; i++) {
    const sx = -4.02 + i * 0.618 + (rnd() - 0.5) * 0.07;
    const sy = pathY + (rnd() - 0.5) * 0.05;
    const slabG = new THREE.Group();
    slabG.position.set(sx, sy, 0.5);
    slabG.rotation.z = (rnd() - 0.5) * 0.22;
    const slab = mesh(slabGeo, rnd() > 0.5 ? stoneM1 : stoneM2, 0, 0, 0);
    slab.scale.set(1.08 + rnd() * 0.16, 0.7, 1);
    slabG.add(slab);
    const bevel = mesh(new THREE.BoxGeometry(0.34, 0.065, 0.025), bevelM, 0, 0.07, 0.045);
    bevel.rotation.z = (rnd() - 0.5) * 0.15;
    slabG.add(bevel);
    g.add(slabG);
  }

  // 散布贝壳/小石粒约 40 颗：棱面小石粒贴前脸，避开石板路带（竖位落进路带就上移）
  const shellCols = [0xf2e3c6, 0xe8c8b0, 0x9aa08e];
  for (let i = 0; i < 40; i++) {
    let gx = -4.25 + rnd() * 8.5;
    let gy = -0.68 + rnd() * 1.12;
    if (Math.abs(gy - pathY) < 0.17) gy += gy > pathY ? 0.24 : -0.24;
    gy = Math.max(-0.7, Math.min(0.5, gy));
    const gs = 0.03 + rnd() * 0.035;
    const gm = rnd() > 0.55
      ? mat(shellCols[Math.floor(rnd() * 3)], 0.55)
      : (rnd() > 0.5 ? stoneM2 : sandDark);
    const peb = stone(gs, gs * 0.6, gs * 0.35, gm, gx, gy, 0.5);
    peb.rotation.z = rnd() * 3.14;
    g.add(peb);
  }

  // 3 处潮池：扁椭圆盘贴前脸，深色池沿环 + rough 0.15 亮蓝水面 + 一点高光
  const poolRimM = mat(0x4a4a3c, 0.9);
  const poolWaterM = mat(p.pool ?? 0x3f9ec9, 0.15);
  const poolHiM = mat(0xbfeef7, 0.15, { transparent: true, opacity: 0.75 });
  const poolSpots: Array<[number, number, number]> = [
    [-3.0, 0.3, 1.0],
    [1.85, 0.33, 0.85],
    [-0.95, -0.45, 1.1],
  ];
  for (const [px, py, ps] of poolSpots) {
    const rimGeo = new THREE.CylinderGeometry(0.3 * ps, 0.3 * ps, 0.04, 24);
    rimGeo.rotateX(Math.PI / 2);
    const rim = mesh(rimGeo, poolRimM, px, py, 0.5);
    rim.scale.set(1.3, 0.62, 1);
    g.add(rim);
    const waterGeo = new THREE.CylinderGeometry(0.24 * ps, 0.24 * ps, 0.03, 24);
    waterGeo.rotateX(Math.PI / 2);
    const water = mesh(waterGeo, poolWaterM, px, py, 0.525);
    water.scale.set(1.3, 0.62, 1);
    g.add(water);
    g.add(blob(0.09 * ps, 0.025 * ps, 0.012, poolHiM, px - 0.1 * ps, py + 0.045 * ps, 0.55));
  }

  // 上缘稀疏点缀：2 处小珊瑚枝 + 3 丛小海草只探出顶边一线（根沉到顶边之下）
  const coralM = mat(0xe8836b, 0.65);
  for (const cx of [-1.85, 1.35]) {
    antlerCoral(g, cx, topY(cx) - 0.06, 0.18, 0.2, coralM, (rnd() - 0.5) * 0.3);
  }
  const gKelpM = mat(0x2a7a5c, 0.7);
  const gKelpRibM = mat(0x1d5c42, 0.75);
  const gKelpXs = [-3.45, -0.55, 2.85];
  for (let i = 0; i < gKelpXs.length; i++) {
    const kx = gKelpXs[i];
    const clump = kelpClump(rnd, gKelpM, gKelpRibM, 0.3);
    clump.name = 'kelp' + i;
    clump.position.set(kx, topY(kx) - 0.11, 0.05);
    g.add(clump);
  }

  // 南北（前后）深色压边 + 两端端盖：遮住条带底边与两侧直边，和背景衔接不露直茬
  g.add(mesh(new THREE.BoxGeometry(8.84, 0.1, 0.05), trimM, 0, -0.71, 0.5));
  g.add(mesh(new THREE.BoxGeometry(8.84, 0.1, 0.05), trimM, 0, -0.71, -0.5));
  for (const sx of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.09, 1.52, 0.96), trimM, sx * 4.4, 0, 0));
  }
  return g;
}

/* ---------- 3. 散布道具 ---------- */

/**
 * 道具派发（kind ∈ coral/kelp/barrel/crates/clam/rocks，未知 kind 退回 rocks 保证不空白）。
 * 原点在地面中心、底部贴 y=0、正面朝 +Z；每个道具含基座/主体/点缀三层。
 */
export function buildVillageProp(kind: string, p: any = {}, opts: any = {}) {
  const seedBase: Record<string, number> = { coral: 37, kelp: 41, barrel: 43, crates: 47, clam: 53, rocks: 59 };
  const rnd = makeRng(opts.seed, seedBase[kind] ?? 59);
  const g = new THREE.Group();
  const rockM = mat(p.rock ?? 0x5d6d66, 0.9);
  const rockM2 = mat(0x4d5d57, 0.95);

  if (kind === 'kelp') {
    // 整丛包进 kelp0 组（组原点在根部）：根球 + 三叶扇开 + 叶面中肋，见 kelpClump。
    const leafM = mat(p.kelp ?? 0x2f8560, 0.65);
    const ribM = mat(0x1f6b48, 0.7);
    const clump = kelpClump(rnd, leafM, ribM, 0.95);
    clump.name = 'kelp0';
    g.add(clump);
    // 点缀：根侧两颗小贝壳粒
    g.add(blob(0.055, 0.035, 0.03, mat(0xf2e3c6, 0.5), 0.17, 0.03, 0.1));
    g.add(blob(0.04, 0.026, 0.024, mat(0xe8c8b0, 0.5), -0.15, 0.024, 0.12));
    return g;
  }

  if (kind === 'coral') {
    // 基座：礁石基三团叠成小丘；主体两种珊瑚形并置：粉鹿角分枝（左）+ 橙扇珊瑚 finFan（右）
    g.add(stone(0.34, 0.15, 0.26, rockM, -0.08, 0.08, 0));
    g.add(stone(0.24, 0.11, 0.2, rockM2, 0.22, 0.06, 0.1));
    g.add(stone(0.18, 0.09, 0.16, rockM, 0.3, 0.13, -0.08));
    const antlerM = mat(p.antler ?? 0xe87a9a, 0.6);
    antlerCoral(g, -0.16, 0.12, 0.02, 0.5, antlerM, -0.14);
    // 扇珊瑚：finFan 原生朝 +X，用 rz≈80° 立起、微微外倾；根部三根 limbSegment 支撑节
    const fanM = mat(p.fan ?? 0xf2a65a, 0.65);
    const fanX = 0.18, fanY = 0.16;
    for (const [tx2] of [[0.06], [0.18], [0.3]] as Array<[number]>) {
      g.add(limbSegment([fanX - 0.1, 0.08, 0.02], [tx2, fanY + 0.1, 0.06], 0.02, fanM));
    }
    const fan = finFan(0.34, 0.44, 0.035, fanM, fanX, fanY, 0.05, Math.PI / 2 - 0.22, 'round');
    g.add(fan);
    // 点缀：基座前缘两粒小螺壳与一枝短芽
    g.add(blob(0.05, 0.032, 0.028, mat(0xf2e3c6, 0.5), -0.32, 0.04, 0.16));
    antlerCoral(g, 0.3, 0.15, 0.14, 0.16, mat(0xd96a8a, 0.6), 0.4);
    return g;
  }

  if (kind === 'barrel') {
    // lathe 木桶身（中段饱满）+ 两道深色箍环 + 桶盖盘 + 提绳半环；竖条示意板缝
    const woodM = mat(p.wood ?? 0x9a6b40, 0.72);
    const woodDarkM = mat(0x7a522e, 0.78);
    const hoopM = mat(p.hoop ?? 0x3c332a, 0.55);
    const body = latheMesh(
      [[0.02, 0.0], [0.2, 0.0], [0.255, 0.09], [0.285, 0.27], [0.27, 0.46], [0.225, 0.6], [0.21, 0.66]],
      woodM, 28,
    );
    g.add(body);
    for (const [hy, hr] of [[0.15, 0.27], [0.5, 0.262]] as Array<[number, number]>) {
      const hoop = mesh(new THREE.TorusGeometry(hr, 0.021, 8, 32), hoopM, 0, hy, 0);
      hoop.rotation.x = Math.PI / 2;
      g.add(hoop);
    }
    // 板缝：前半周 4 条细管沿桶身饱满弧面贴走（点列半径跟 lathe 外轮廓，梢端缩进上下箍环）
    for (const a of [-1.0, -0.35, 0.35, 1.0]) {
      const sa = Math.sin(a), ca = Math.cos(a);
      g.add(taperedTube(
        [[sa * 0.27, 0.18, ca * 0.27], [sa * 0.288, 0.33, ca * 0.288], [sa * 0.26, 0.48, ca * 0.26]],
        () => 0.008, woodDarkM, 10, 6,
      ));
    }
    // 桶盖盘：顶面盖板 + 中心浅圈
    g.add(mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.035, 24), mat(0xb08355, 0.7), 0, 0.665, 0));
    g.add(mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 18), woodDarkM, 0, 0.685, 0));
    // 提绳半环：竖立在盖面直径上（Torus 半圆朝上），两端木栓收口
    const ropeM = mat(0xa8845c, 0.85);
    const handle = mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 24, Math.PI), ropeM, 0, 0.68, 0);
    g.add(handle);
    for (const sx of [-1, 1]) {
      const peg = mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.05, 8), woodDarkM, sx * 0.1, 0.665, 0);
      g.add(peg);
    }
    return g;
  }

  if (kind === 'crates') {
    // 三只木箱错位叠置：大箱打底、两小箱一上叠一旁放，朝向微转；每箱正面十字条 + 四角钉点
    const stripM = mat(0x8a5f36, 0.75);
    const nailM = mat(0x3c332a, 0.5);
    const makeCrate = (w: number, h: number, d: number, woodM: THREE.Material) => {
      const c = new THREE.Group();
      c.add(mesh(new THREE.BoxGeometry(w, h, d), woodM, 0, 0, 0));
      for (const a of [Math.PI / 4, -Math.PI / 4]) {
        const bar = mesh(new THREE.BoxGeometry(w * 1.28, h * 0.17, 0.022), stripM, 0, 0, d / 2 + 0.012);
        bar.rotation.z = a;
        c.add(bar);
      }
      // 边框条：正面四边压一条框线，和十字条一起收成箱面
      const fz = d / 2 + 0.01;
      c.add(mesh(new THREE.BoxGeometry(w * 0.96, h * 0.1, 0.018), stripM, 0, h * 0.47, fz));
      c.add(mesh(new THREE.BoxGeometry(w * 0.96, h * 0.1, 0.018), stripM, 0, -h * 0.47, fz));
      for (const nx of [-1, 1]) for (const ny of [-1, 1]) {
        c.add(blob(0.022, 0.022, 0.014, nailM, nx * w * 0.42, ny * h * 0.42, d / 2 + 0.026));
      }
      return c;
    };
    const big = makeCrate(0.54, 0.48, 0.46, mat(p.wood ?? 0xb08355, 0.72));
    big.position.set(-0.14, 0.24, -0.04);
    big.rotation.y = 0.1;
    g.add(big);
    const topSmall = makeCrate(0.34, 0.3, 0.32, mat(0xa1764a, 0.72));
    topSmall.position.set(-0.2, 0.63, -0.02);
    topSmall.rotation.y = 0.38;
    g.add(topSmall);
    const sideSmall = makeCrate(0.32, 0.3, 0.3, mat(0x8f6a42, 0.72));
    sideSmall.position.set(0.3, 0.15, 0.1);
    sideSmall.rotation.y = -0.28;
    g.add(sideSmall);
    // 点缀：箱前地面一小卷绳圈
    const coil = mesh(new THREE.TorusGeometry(0.09, 0.028, 8, 24), mat(0xa8845c, 0.85), 0.18, 0.03, 0.3);
    coil.rotation.x = Math.PI / 2;
    g.add(coil);
    return g;
  }

  if (kind === 'clam') {
    // 开合蚌：下壳 lathe 半碗 + 上壳同形翻扣在铰链组内张开约 35°；
    // 壳面放射棱细管沿壳面铺设；内衬柔粉面；珍珠 vPearl + 辉光 vGlow0。
    const shellM = mat(p.shell ?? 0xb8c4c0, 0.5);
    const shellRibM = mat(0x8fa39c, 0.55);
    const shellProfile: Array<[number, number]> = [
      [0.02, 0.03], [0.2, 0.05], [0.34, 0.14], [0.4, 0.26],
      [0.365, 0.27], [0.26, 0.165], [0.1, 0.105],
    ];
    const lower = latheMesh(shellProfile, shellM, 36);
    lower.scale.set(1, 1, 0.82);
    g.add(lower);
    // 下壳放射棱：自碗底中心沿碗面弧线向外铺到缘口（前半周 5 条）
    for (const a of [-1.0, -0.5, 0, 0.5, 1.0]) {
      const ex = Math.sin(a) * 0.37, ez = Math.cos(a) * 0.3;
      g.add(taperedTube(
        [[0, 0.045, 0.02], [ex * 0.55, 0.09, ez * 0.55 + 0.01], [ex, 0.235, ez]],
        (t) => 0.02 - t * 0.011, shellRibM, 10, 6,
      ));
    }
    // 内衬柔粉面：碗内一枚浅盘，珍珠坐其上
    const linerM = mat(0xf2b8c6, 0.45);
    const liner = blob(0.29, 0.055, 0.23, linerM, 0, 0.155, 0.01);
    g.add(liner);
    // 上壳：同形 lathe 翻转（rotation.x=π 使碗口朝下、穹起）放进铰链组，
    // 组原点在后缘铰链线上，绕 X 负向转 35° 把前缘抬起张开。
    const hinge = new THREE.Group();
    hinge.position.set(0, 0.26, -0.31);
    hinge.rotation.x = -0.62;
    g.add(hinge);
    const upper = latheMesh(shellProfile, shellM, 36);
    upper.rotation.x = Math.PI;
    upper.scale.set(1, 1, 0.82);
    upper.position.set(0, 0.27, 0.3);
    hinge.add(upper);
    for (const a of [-1.0, -0.5, 0, 0.5, 1.0]) {
      hinge.add(taperedTube(
        [[0, 0.225, 0.3], [Math.sin(a) * 0.2, 0.185, 0.3 + Math.cos(a) * 0.16], [Math.sin(a) * 0.37, 0.02, 0.3 + Math.cos(a) * 0.29]],
        (t) => 0.02 - t * 0.011, shellRibM, 10, 6,
      ));
    }
    // 铰链瘤：后缘两颗短柱节
    for (const sx of [-0.16, 0.16]) {
      const knuckle = mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.11, 10), shellRibM, sx, 0.26, -0.31);
      knuckle.rotation.z = Math.PI / 2;
      g.add(knuckle);
    }
    // 珍珠本体（vPearl）+ 辉光球（vGlow0）：同心放置，分别供脉冲缩放
    const pearl = blob(0.11, 0.11, 0.11,
      mat(p.pearl ?? 0xf7f1e3, 0.22, { emissive: 0xffe9c9, emissiveIntensity: 0.35 }), 0, 0.24, 0.06);
    pearl.name = 'vPearl';
    g.add(pearl);
    const halo = blob(0.19, 0.19, 0.19,
      mat(0xffe9c9, 0.15, { transparent: true, opacity: 0.22, emissive: 0xffdfae, emissiveIntensity: 0.6 }), 0, 0.24, 0.06);
    halo.name = 'vGlow0';
    g.add(halo);
    // 点缀：蚌前两粒小砾
    g.add(stone(0.045, 0.028, 0.026, rockM2, -0.3, 0.025, 0.22));
    g.add(blob(0.035, 0.022, 0.02, mat(0xf2e3c6, 0.5), 0.28, 0.02, 0.26));
    return g;
  }

  // rocks（默认回退）：三块棱面礁石 stone 错落一组 + 碎石粒 + 一枝小珊瑚芽点缀
  const r1 = stone(0.34, 0.22, 0.28, rockM, -0.28, 0.17, 0);
  r1.rotation.z = 0.12;
  g.add(r1);
  const r2 = stone(0.26, 0.17, 0.22, rockM2, 0.3, 0.12, 0.1);
  r2.rotation.z = -0.18;
  g.add(r2);
  const r3 = stone(0.19, 0.14, 0.17, rockM, 0.02, 0.34, -0.1);
  r3.rotation.z = 0.3;
  g.add(r3);
  for (let i = 0; i < 10; i++) {
    const gx = -0.5 + rnd() * 1.05;
    const gs = 0.025 + rnd() * 0.03;
    g.add(stone(gs, gs * 0.65, gs * 0.7, rnd() > 0.5 ? rockM2 : mat(0xf2e3c6, 0.6),
      gx, gs * 0.5, 0.12 + rnd() * 0.18));
  }
  // 小珊瑚芽：在中石顶上斜探一枝两叉粉芽
  antlerCoral(g, 0.3, 0.24, 0.16, 0.24, mat(0xe8836b, 0.6), 0.35);
  g.add(blob(0.07, 0.045, 0.04, mat(0x7bc47f, 0.7), -0.34, 0.06, 0.2));
  return g;
}
