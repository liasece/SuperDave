/**
 * rocks.ts — 岩石与海底地物类程序化模型（像素风块面造型）。
 * 包含：岩簇 buildRockCluster、石拱 buildRockArch、大礁石 buildBoulder、
 * 沙丘 buildSandDune、海螺 buildConch、扇贝 buildScallop、海星 buildStarfish。
 * 约定：原点在底部中心贴地（y=0），上为 +Y，正面朝 +Z，名义尺寸约 1 单位。
 * 全部随机走确定性 LCG（opts.seed，缺省 7），禁止 Math.random。
 */
import * as THREE from 'three';
import { tintHeight } from './finish.ts';
import { mat, mesh, blob, taperedTube, latheMesh, stone } from './base.ts';

/* ---------- 确定性随机与岩块扰动 ---------- */

/** 线性同余发生器派生随机序列：让同 seed 的模型每次生成的形态完全一致。 */
function makeRnd(opts: any) {
  let s = ((opts?.seed ?? 7) >>> 0) || 7;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}



/** 块面岩石材质：flatShading 让每个面平整发光，棱角轮廓被强化。 */
function rockMat(color: any, rough = 0.9) {
  const m = mat(color, rough);
  m.flatShading = true;
  return m;
}

/**
 * 不规则岩块：礁石主模型专用口径，形制直接委托 base.ts 的 stone() 原语。
 * 历史口径是逐顶点哈希扰动，包络仍是圆的、远看就是皱圆球（2026-12-11
 * 用户指出「都是简单的圆」后改委托 stone() 的低频凸起加压平底做法）。
 * amp 沿旧口径换算：旧扰动幅值 0.24 对应 stone 的默认凸起强度 1。
 */
function rock(rx: number, ry: number, rz: number, material: THREE.Material, rnd: () => number, amp = 0.24, detail = 1) {
  return stone(rx, ry, rz, material, 0, 0, 0, {
    seed: Math.floor(rnd() * 1000000),
    amp: amp / 0.24,
    detail: detail ?? 1,
  });
}

/** 藤壶小白点：压扁的小圆丘贴在岩面上，只露半截当附着生物痕迹。 */
function barnacle(parent: THREE.Group, material: THREE.Material, x: number, y: number, z: number, r: number, tiltX = 0.3) {
  const b = blob(r, r * 0.45, r, material, x, y, z);
  b.rotation.x = tiltX;
  parent.add(b);
  return b;
}

/**
 * 藤壶贴面定位：stone() 每块形态都不同，写死的 y/z 必然在某些种子下浮空
 * 或埋进岩体，所以落点改由射线打在真实岩面上反推——顶部点位从上往下打、
 * 前侧点位从正前方打。打不到（点位落到岩块投影外）时退回写死的备用坐标，
 * 保证任何情况下都有藤壶而不是丢点。
 */
function barnacleOnTop(g: THREE.Group, targets: THREE.Object3D[], material: THREE.Material, x: number, z: number, r: number, tiltX: number, fallbackY: number) {
  g.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0));
  const hit = ray.intersectObjects(targets, false)[0];
  const y = hit ? hit.point.y - r * 0.15 : fallbackY;
  return barnacle(g, material, x, y, z, r, tiltX);
}

function barnacleOnFront(g: THREE.Group, targets: THREE.Object3D[], material: THREE.Material, x: number, y: number, r: number, tiltX: number, fallbackZ: number) {
  g.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1));
  const hit = ray.intersectObjects(targets, false)[0];
  const z = hit ? hit.point.z - r * 0.35 : fallbackZ;
  return barnacle(g, material, x, y, z, r, tiltX);
}

/** 底部对齐：组装后按世界包围盒把整组抬到 y=0 贴地，避免旋转后岩角下沉。 */
function groundGroup(g: THREE.Group) {
  g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g);
  if (!b.isEmpty() && b.min.y < 0) g.position.y -= b.min.y;
  return g;
}

/* ---------- 1. 岩簇：3~5 块岩块贴地簇生 ---------- */
/**
 * variant 0：浅海灰岩，表面点缀藤壶小白点；
 * variant 1：中海深灰岩柱坯，岩块纵向拉长得更高耸；
 * variant 2：深海玄武岩，六棱柱横竖拼簇近黑多棱（审计整改再补向内倾碎块、顶面藤壶与苔藓斑）。
 */
export function buildRockCluster(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const rnd = makeRnd(opts);
  const variant = opts?.variant ?? 0;

  if (variant === 2) {
    // 玄武岩柱簇：径向 6 段的六棱柱压扁拼在一起，柱体交替深浅两色拉开层次
    const bodyM = rockMat(p.body ?? 0x33333a);
    const darkM = rockMat(p.dark ?? 0x222229);
    const cols: [number, number, number, number][] = [
      // 半径, 高, x, z
      [0.20, 0.92, -0.10, -0.06],
      [0.17, 0.72, 0.16, 0.08],
      [0.15, 0.58, -0.32, 0.14],
      [0.16, 0.48, 0.34, -0.14],
      [0.12, 0.36, 0.05, 0.26],
      [0.13, 0.30, -0.22, -0.26],
    ];
    cols.forEach(([r, h, x, z], i) => {
      const c = latheMesh([[.001,0],[r,0],[r*.93,h*.57],[r*.91,h*.91],[r*.74,h],[.001,h]],
        mat(0xffffff,.86,{vertexColors:true,flatShading:true}),6);
      c.position.set(x,-.03,z);
      const top = (i%2 ? darkM : bodyM).color.clone().lerp(new THREE.Color(0x638cba),.64);
      tintHeight(c.geometry,0x231f46,top);
      c.rotation.set((rnd() - 0.5) * 0.1, rnd() * Math.PI, (rnd() - 0.5) * 0.1);
      c.scale.z = 0.82;
      g.add(c);
    });
    // 前缘一截倒伏的六棱柱段，作柱体崩落后横躺的碎段
    const stub = mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.44, 6), darkM, -0.08, 0.10, 0.34);
    stub.rotation.set(0, 0.4, Math.PI / 2);
    g.add(stub);
    // 审计整改：两根向内倾的六棱柱碎块错开主簇的近竖直方向，顶端朝簇心探、底端咬地
    const shardA = mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.5, 6), darkM, -0.38, 0.2, -0.16);
    shardA.rotation.set(0.18, 0.3, -0.42); // 顶向 +X/Z 簇心探
    g.add(shardA);
    const shardB = mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.42, 6), bodyM, 0.4, 0.16, 0.2);
    shardB.rotation.set(-0.2, 0.9, 0.38); // 顶向 -X/Z 簇心探，与碎块 A 方向相反错开
    g.add(shardB);
    // 顶面藤壶小锥：六枚浅灰白锥落在主柱朝上的顶面，落点按柱表顶高推算、底端略埋入柱体
    const barnM = mat(p.barnacle ?? 0xe6e2d8, 0.6);
    const barnSpots: [number, number, number, number][] = [
      // 柱下标, dx, dz, 锥底半径
      [0, -0.05, 0.02, 0.034],
      [0, 0.06, -0.03, 0.028],
      [1, 0.04, 0.03, 0.03],
      [1, -0.05, -0.02, 0.024],
      [2, 0.02, 0.04, 0.026],
      [3, -0.03, 0.02, 0.028],
    ];
    for (const [ci, dx, dz, br] of barnSpots) {
      const [, ch, cx, cz] = cols[ci];
      const bh = br * 1.6;
      g.add(mesh(new THREE.ConeGeometry(br, bh, 8), barnM, cx + dx, ch - 0.03 + bh / 2 - 0.012, cz + dz));
    }
    // 苔藓扁斑：三枚低饱和绿扁球半埋贴在柱身前侧岩面，只露一层色斑不鼓包
    const mossM = mat(p.moss ?? 0x318b84, 0.85);
    const mossSpots: [number, number, number, number, number, number][] = [
      // x, y, z, rx, ry, rz 前面半高
      [0.17, 0.45, 0.2, 0.08, 0.055, 0.02],
      [-0.09, 0.32, 0.09, 0.07, 0.05, 0.02],
      [-0.3, 0.3, 0.25, 0.065, 0.045, 0.018],
    ];
    mossSpots.forEach(([x, y, z, rx, ry, rz], i) => {
      const m = blob(rx, ry, rz, mossM, x, y, z);
      m.rotation.z = [0.3, -0.2, 0.15][i];
      g.add(m);
    });
    for(const [x,h,z] of [[.19,.16,.276],[-.32,.206,.248],[.135,.245,.265]]) {
      const crystal = mesh(new THREE.OctahedronGeometry(1),mat(0x43e3ea,.33,{emissive:0x22a1d5,emissiveIntensity:.32}),x,h*.65,z);
      crystal.scale.set(.05,h,.054);
      crystal.rotation.z = -x*1.35;
      g.add(crystal);
    }
    return groundGroup(g);
  }

  const tall = variant === 1;
  const bodyM = rockMat(p.body ?? (tall ? 0x66605c : 0x7d7466));
  const darkM = rockMat(p.dark ?? (tall ? 0x47413d : 0x55483a));
  // 簇生布局：主岩居中，大小岩左右前后咬合；variant 1 纵向拉长（ry 放大）成柱坯
  const layout: [number, number, number, number, number, boolean][] = tall
    ? [
        [0.24, 0.52, 0.23, -.02, .017, false],
        [0.20, 0.40, 0.20, -0.28, 0.04, false],
        [0.18, 0.33, 0.18, 0.30, -0.06, true],
        [0.16, 0.24, 0.16, -0.05, 0.22, true],
      ]
    : [
        [0.34, 0.30, 0.24, -0.02, 0.28, false],
        [0.26, 0.22, 0.17, -0.32, 0.24, false],
        [0.24, 0.20, 0.15, 0.34, -0.05, true],
        [0.18, 0.14, 0.10, 0.16, 0.24, true],
        [0.20, 0.17, 0.13, -0.18, -0.24, false],
      ];
  const placed: [number, number, number, number, number][] = [];
  const rockMeshes: THREE.Object3D[] = [];
  for (const [rx, ry, rz, x, z, isDark] of layout) {
    const m = rock(rx, ry, rz, isDark ? darkM : bodyM, rnd, 0.24);
    m.position.set(x, m.userData.halfLow * 0.86, z);
    g.add(m);
    rockMeshes.push(m);
    placed.push([rx, ry, rz, x, z]);
  }
  if (!tall) {
    // 藤壶白点只落在前侧与顶部可见岩面：落点高度由射线贴真实岩面反推（见 barnacleOnTop），
    // 末位为射线打空时的备用高度，随旧圆球口径一并保留仅作兜底。
    const accentM = mat(p.accent ?? 0xf2e3c6, 0.6);
    const spots: Array<[number, number, number, number, number]> = [
      [-0.30, 0.20, 0.045, 0.5, 0.30],
      [-0.16, 0.24, 0.036, 0.6, 0.38],
      [0.10, 0.16, 0.04, 0.45, 0.44],
      [0.28, 0.18, 0.034, 0.55, 0.28],
      [0.38, 0.10, 0.03, 0.7, 0.24],
      [-0.40, 0.16, 0.028, 0.6, 0.20],
    ];
    for (const [x, z, r, tilt, fallY] of spots) barnacleOnTop(g, rockMeshes, accentM, x, z, r, tilt, fallY);
  }
  return groundGroup(g);
}

/* ---------- 2. 石拱：双柱托梁，拱下留空洞 ---------- */
/**
 * 两根扰动棱岩柱纵长叠放，横梁长岩横贯柱顶；柱脚前后各补碎岩，
 * 拱洞净空约 0.28 宽、0.6 高，供潜水场景当地标让视线穿过。
 */
export function buildRockArch(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const rnd = makeRnd(opts);
  const bodyM = rockMat(p.body ?? 0x6e6252);
  const darkM = rockMat(p.dark ?? 0x4a4034);
  const accentM = mat(p.accent ?? 0xb9c49a, 0.7);

  for (const s of [-1, 1]) {
    // 柱身下段粗、上段略向拱心收，两块纵长岩叠出柱体
    const lower = rock(0.215, 0.35, 0.23, bodyM, rnd, 0.22);
    lower.position.set(s * 0.34, lower.userData.halfLow * 0.86, 0);
    g.add(lower);
    const upper = rock(0.20, 0.30, 0.20, bodyM, rnd, 0.22);
    upper.position.set(s * .31, .54, 0);
    upper.rotation.z = s * .32;
    g.add(upper);
    // 柱脚碎岩：前后各一，咬住柱根固定视觉重心
    const footF = rock(0.15, 0.10, 0.12, darkM, rnd, 0.3, 0);
    footF.position.set(s * 0.36, footF.userData.halfLow * 0.8, 0.20);
    g.add(footF);
    const footB = rock(0.13, 0.09, 0.11, darkM, rnd, 0.3, 0);
    footB.position.set(s * 0.33, footB.userData.halfLow * 0.8, -0.20);
    g.add(footB);
    // 柱身前侧两点苔藓色提示：贴面高度由前方射线反推，备用 z 仅作打空兜底
    barnacleOnFront(g, [lower], accentM, s * 0.33, 0.38, 0.032, 0.4, 0.19);
    barnacleOnFront(g, [upper], accentM, s * 0.30, 0.62, 0.026, 0.5, 0.17);
  }
  // 横梁：长形棱岩横放，两端搭在柱顶，梁下缘压进柱身上段咬合
  const beam = rock(0.55, 0.218, 0.22, bodyM, rnd, 0.18);
  beam.position.set(0, 0.78, 0);
  beam.rotation.set(0, 0.06, 0.02);
  g.add(beam);
  for(const side of [-1,1]){
    const ledge = rock(.18,.11,.16,darkM,rnd,.18);
    ledge.position.set(side*.43,.48,.043);
    g.add(ledge);
    for (let i=0;i<4;i++) {
      const leaf = blob(.035,.093,.04,mat(i%2 ? 0x4abd96 : 0x259385),side*(.42+i*.027),.626,.037);
      leaf.rotation.z = side*(.7-i*.38);
      g.add(leaf);
    }
  }
  barnacleOnTop(g, [beam], accentM, -0.18, 0.12, 0.03, 0.3, 0.90);
  barnacleOnTop(g, [beam], accentM, 0.22, 0.14, 0.026, 0.4, 0.88);
  return groundGroup(g);
}

/* ---------- 3. 大礁石：单块主岩带瘤 ---------- */
/** 主岩居中偏高，一侧附着小岩瘤，前缘再垫一块矮岩；顶部一道浅色藤壶圆丘列。 */
export function buildBoulder(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const rnd = makeRnd(opts);
  const bodyM = rockMat(p.body ?? 0x77685a);
  const darkM = rockMat(p.dark ?? 0x4f4237);
  const accentM = mat(p.accent ?? 0xf2e3c6, 0.6);

  const main = rock(0.46, 0.40, 0.36, bodyM, rnd, 0.20);
  main.position.set(-0.04, main.userData.halfLow * 0.88, 0);
  g.add(main);
  // 右侧岩瘤与主岩咬合，瘤面用深岩色区分体积转折
  const nodule = rock(0.20, 0.17, 0.18, darkM, rnd, 0.26);
  nodule.position.set(0.40, nodule.userData.halfLow * 0.82, 0.16);
  g.add(nodule);
  // 前左矮ledge岩，垫住底缘让单块礁石不单薄
  const ledge = rock(0.22, 0.12, 0.18, darkM, rnd, 0.28);
  ledge.position.set(-0.38, ledge.userData.halfLow * 0.8, 0.18);
  g.add(ledge);
  // 顶部藤壶列：沿主岩上缘由左至右四枚圆丘，高度由顶部射线贴真实岩面反推，
  // 末位为打空备用高度；瘤体前侧再补一枚点缀转折面（前方射线贴面）。
  const tops: [number, number, number, number][] = [
    [-0.26, 0.10, 0.60, 0.045],
    [-0.08, 0.14, 0.68, 0.041],
    [0.10, 0.12, 0.66, 0.037],
    [0.26, 0.08, 0.57, 0.033],
  ];
  tops.forEach(([x, z, fallY, r]) => barnacleOnTop(g, [main, nodule, ledge], accentM, x, z, r, 0.35, fallY));
  barnacleOnFront(g, [nodule, main], accentM, 0.46, 0.24, 0.03, 0.6, 0.28);
  return groundGroup(g);
}

/* ---------- 4. 沙丘：宽扁丘体带波纹脊 ---------- */
/**
 * Lathe 丘体压扁成长横向椭丘；表面 4 道波纹脊由细长管沿横向弧线排成，
 * 越靠丘顶的脊越短；边缘散布深色细砾石点。
 */
export function buildSandDune(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const rnd = makeRnd(opts);
  const sandM = mat(p.body ?? 0xd9c08a, 0.95);
  const rippleM = mat(p.accent ?? 0xe9d6a4, 0.95);
  const darkM = rockMat(p.dark ?? 0x8a7355, 0.95);

  // 闭合丘体轮廓：底心 → 外扩 → 丘面 → 顶心，压扁深度方向成横贯长丘
  const profile: [number, number][] = [
    [0.001, 0], [0.42, 0], [0.56, 0.03], [0.58, 0.09],
    [0.50, 0.17], [0.34, 0.24], [0.16, 0.275], [0.001, 0.285],
  ];
  const dune = latheMesh(profile, sandM, 36);
  dune.scale.set(1, 1, 0.62);
  g.add(dune);

  // 沿丘体母线反查高度，弧形砂纹的两端与中央都埋入表面。
  for (const z of [.245, .12, -.04, -.205]) {
    const path = Array.from({ length: 13 }, (_, i) => {
      const x = (i - 6) * .067 * (1 - Math.abs(z));
      const depth = z + .022 * Math.cos(x * 9);
      const radius = Math.hypot(x, depth / .62);
      let k = 4;
      while (k < profile.length - 1 && radius < profile[k][0]) k++;
      const [a, b] = profile[k - 1], [c, d] = profile[k];
      return [x, b + (d - b) * (radius - a) / (c - a), depth];
    });
    g.add(taperedTube(path, t => .002 + .012 * Math.sin(t * Math.PI), rippleM, 24, 6));
  }
  // 边缘砾石：沿椭圆丘脚随机（确定性）散布小扁岩，压住丘体与海底的交界
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    const rr = 0.88 + rnd() * 0.22;
    const r = 0.022 + rnd() * 0.022;
    const peb = rock(r, r * 0.55, r, darkM, rnd, 0.35, 0);
    peb.position.set(Math.cos(a) * 0.58 * rr, peb.userData.halfLow * 0.8, Math.sin(a) * 0.36 * rr);
    g.add(peb);
  }
  return groundGroup(g);
}

/* ---------- 5. 海螺：螺塔环 + 螺口与唇缘 ---------- */
/**
 * Lathe 纺锤体横卧作螺身：后端收成多层环状螺塔（accent 环箍），
 * 前端下方开出深色螺口盘，唇缘以椭圆环（torus 缩放）围出一圈浅色唇，
 * 螺肩顶部再钉 3 枚小尖瘤，整体下沉贴地。
 */
export function buildConch(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.rotation.set(-.11, -.336, -.25);
  tilt.position.y = .358;
  g.add(tilt);
  const lipM = mat(p.accent ?? 0xf39875, .44);
  const ivory = mat(0xffefce,.55);
  const shadow = new THREE.Color(p.dark ?? 0x8e5346).lerp(new THREE.Color(0x64264e), .7);
  const shell = mesh(tintHeight(new THREE.SphereGeometry(1,36,20),p.accent ?? 0xee9366,
    p.body ?? 0xffe9c1),mat(0xffffff,.49,{vertexColors:true}),.201,0,0);
  shell.scale.set(.343,.331,.339);
  tilt.add(shell);

  // 壳塔沿螺旋线变粗。末圈转向镜头，外唇翻到开口前面，内侧露出深色釉面。
  const core = latheMesh([[.004,-.6],[.055,-.526],[.121,-.389],[.194,-.204],[.27,.006],[.288,.18],[.001,.208]],lipM,28);
  core.rotation.z = -Math.PI/2;
  tilt.add(core);
  const coil: number[][] = [];
  for(let i=0;i<=112;i++){
    const t=i/112, a=t*Math.PI*8.81, r=.014+.215*t;
    coil.push([-.579+.783*t, r*Math.sin(a),r*Math.cos(a)]);
  }
  tilt.add(taperedTube(coil,t=>.023+t*.119,ivory,126,12));
  tilt.add(taperedTube(coil.map(([x,y,z])=>[x,y*1.54,z*1.54]),t=>.004+.013*t,lipM,139,8));
  for (let i=0;i<7;i++){
    const t=i/6, a=.23+2.89*t;
    const y=Math.sin(a), z=Math.cos(a);
    tilt.add(taperedTube([[.188,.273*y,.28*z],[.177,.329*y,.341*z],[.111,.394*y,.396*z]],
      v=>.057*(1-v**1.5)+.002,ivory,9,8));
  }
  const aperture=new THREE.Group();
  aperture.position.set(.348,-.014,.262);
  aperture.rotation.set(.078,.538,-.24);
  aperture.add(blob(.17,.262,.072,mat(shadow,.53)));
  aperture.add(blob(.088,.169,.024,mat(0x742d48),-.022,.016,.054));
  for(const [r,tube,z,m] of [[.194,.044,.009,ivory],[.159,.018,.044,lipM]] as const){
    const lip=mesh(new THREE.TorusGeometry(r,tube,9,34),m,0,0,z);
    lip.scale.set(.889,1.317,1);aperture.add(lip);
  }
  tilt.add(aperture);
  return groundGroup(g);
}

/* ---------- 6. 扇贝：双扇面对合张开 ---------- */
/**
 * 贝壳用同一张曲面生成放射纹路和扇形边缘，铰链保留在局部原点。
 */
function scallopValve(material: THREE.MeshStandardMaterial, ribM: THREE.MeshStandardMaterial) {
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const steps=54;
  for(let k=0;k<=9;k++) for(let j=0;j<=steps;j++){
    const t=k/9, a=2.35*(j/steps-.5), crest=.5-.5*Math.cos(Math.PI*j/3);
    const r=t*(.505+.043*crest);
    const z=.156*Math.sin(t*Math.PI*.94)*(1-.207*a*a)+.045*crest*t;
    vertices.push(Math.sin(a)*r,Math.cos(a)*r,z);
    const color = ribM.color.clone().lerp(material.color,.38+.49*crest).lerp(new THREE.Color(0xffefd6),t**3*.92);
    colors.push(color.r,color.g,color.b);
    if (k && j) {
      const p=k*(steps+1)+j;
      indices.push(p-steps-2,p-steps-1,p-1,p-1,p-steps-1,p);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return mesh(geo,mat(0xffffff,.43,{vertexColors:true,side:THREE.DoubleSide,flatShading:false}));
}

export function buildScallop(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  makeRnd(opts); // 保留 seed 接口一致性（本模型形态固定，不取随机）
  const shellM = mat(p.body ?? 0xe8a87c, 0.55);
  const innerM = mat(p.accent ?? 0xf5cfa8, 0.5);
  const ribM = mat(p.dark ?? 0xb96a44, 0.6);

  // 外层组压在铰链上并整体后仰，让扇贝卧放在沙面、铰链端朝前
  const base = new THREE.Group();
  base.position.set(0, 0.04, 0.20);
  base.rotation.x = -.91;
  g.add(base);

  // 两阀局部转角之差即张开角：前阀近直立、后阀后仰 25°
  const lower = scallopValve(shellM, ribM);
  lower.rotation.x = 0.70;
  lower.position.z = 0.015;
  base.add(lower);
  const upper = scallopValve(innerM, ribM);
  upper.rotation.x = .18;
  upper.rotation.y = Math.PI;
  upper.position.z = -0.015;
  base.add(upper);

  // 铰链块居中咬住两阀根部，两侧耳翼沿铰链轴向外张
  base.add(mesh(new THREE.BoxGeometry(0.16, 0.07, 0.09), ribM, 0, 0.01, 0));
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.BoxGeometry(0.13, 0.06, 0.08), shellM, s * 0.17, 0.02, 0);
    ear.rotation.z = -s * 0.25;
    base.add(ear);
  }
  return groundGroup(g);
}

/* ---------- 7. 海星：五臂圆润星形 ---------- */
/**
 * 五角星轮廓取臂尖双点钝化、臂间深谷，再用中点二次曲线平滑连成
 * 圆润五臂，Extrude 带边 bevel 成饱满肉感；臂背沿轴线排 3 枚
 * accent 小凸点，中心再补一枚，略倾躺贴沙面。
 */
export function buildStarfish(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  // 海星附在朝向相机的斜岩上，侧视时也能看全五条腕。
  g.rotation.set(1.04, 0.22, 0.16);
  makeRnd(opts); // 保留 seed 接口一致性（本模型形态固定，不取随机）
  const bodyM = mat(p.body ?? 0xe07b39, 0.65);
  const dotM = mat(p.accent ?? 0xf2e3c6, 0.6);
  const darkM = mat(p.dark ?? 0xc85a28, 0.65);

  // 星形采样点：每臂取谷点 + 臂尖左右两点（钝化尖端），共 15 点闭合
  const polar = (a: number, r: number) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  const raw: THREE.Vector2[] = [];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + i * ((Math.PI * 2) / 5);
    raw.push(polar(a - Math.PI / 5, 0.23));
    raw.push(polar(a - 0.12, 0.475));
    raw.push(polar(a + 0.12, 0.475));
  }
  // 中点平滑：以采样点为控制点、相邻中点为端点画二次曲线，臂与谷都圆润
  const mid = (i: number) => raw[i].clone().add(raw[(i + 1) % raw.length]).multiplyScalar(0.5);
  const shape = new THREE.Shape();
  const start = mid(raw.length - 1);
  shape.moveTo(start.x, start.y);
  for (let i = 0; i < raw.length; i++) {
    const m = mid(i);
    shape.quadraticCurveTo(raw[i].x, raw[i].y, m.x, m.y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.06, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.028, bevelSegments: 2, curveSegments: 10,
  });
  geo.translate(0, 0, -0.03);
  const star = mesh(geo, bodyM, 0, 0.05, 0);
  star.rotation.x = -Math.PI / 2; // 星面转平贴地，挤出厚度朝上
  g.add(star);

  // 背面凸点：中心一枚深色大点，每臂沿轴线 3 枚 accent 小点向尖收小
  const centerDot = blob(0.05, 0.028, 0.05, darkM, 0, 0.105, 0);
  g.add(centerDot);
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + i * ((Math.PI * 2) / 5);
    // 形状系极角映射到地面系：x=cos a，z=-sin a
    const dx = Math.cos(a);
    const dz = -Math.sin(a);
    const dists: [number, number][] = [[0.17, 0.034], [0.29, 0.027], [0.40, 0.02]];
    for (const [d, r] of dists) {
      g.add(blob(r, r * 0.55, r, dotM, dx * d, 0.102, dz * d));
    }
  }
  return groundGroup(g);
}
