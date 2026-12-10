/**
 * algae.ts — 藻类与深海管虫类程序化模型（独立建造器，聚合注册由主理人统一做）。
 *
 * 形态路线：叶片不用单片硬板，去 crops 那套参数化网格，改用共享原语
 * 拼装——海带叶用 finFan 圆扇与多段 fin 锥叶交替并绕纵轴轻扭，海草细叶
 * 用细长分节锥叶加中肋，宽叶海藻用带波浪轮廓的挤出叶在顶点层弯曲扭转。
 * 五个建造器签名均为 buildX(p, opts) → Group；原点在根部底部中心贴地
 * y=0，向上 +Y，正面朝 +Z。整株摇摆组命名 sway0（原点在根部），深海
 * 发光球组命名 glow0（原点在发光球簇中心，便于主理人按名脉冲缩放）。
 * 随机数只走 opts.seed（缺省 7）派生的 LCG，禁用 Math.random。
 */
import * as THREE from 'three';
import { mat, mesh, blob, stone, fin, taperedTube, latheMesh, finFan } from './base.ts';

/* ---------- 本地小工具 ---------- */

/** 确定性 LCG：同种子每次建模一致，保证渲染与 GLB 烘焙可复现。 */
function makeRng(seed: any) {
  let s = (Math.floor(Math.abs(Number(seed) || 0)) || 7) >>> 0;
  if (!s) s = 7;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 色值乘系数：中肋、叶背等同色系深浅都由主色派生，避免另定色板违和。 */
function shade(color: any, f: number) {
  const c = new THREE.Color(color);
  c.multiplyScalar(f);
  return c;
}

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const qAxis = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);

/** 叶轴线采样：从基部沿 +Y 爬升，角度随 t 缓增向 +X 弯，步长恒定（弧长近似叶长）。 */
function spineSamples(len: number, bend: number, n = 24) {
  const pts: any[] = [{ t: 0, x: 0, y: 0 }];
  let x = 0, y = 0;
  for (let i = 1; i <= n; i++) {
    const tm = (i - 0.5) / n;
    const a = bend * Math.pow(tm, 1.35);
    const ds = len / n;
    x += Math.sin(a) * ds;
    y += Math.cos(a) * ds;
    pts.push({ t: i / n, x, y });
  }
  return pts;
}

function spineAt(pts: any[], t: number) {
  const ft = THREE.MathUtils.clamp(t, 0, 1) * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(ft));
  const f = ft - i;
  return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * f, y: pts[i].y + (pts[i + 1].y - pts[i].y) * f };
}

/**
 * 叶面局部系：L 沿叶长（向 +X 弯 a 角）、W 沿叶宽、N 为叶面法向；
 * twist 绕 L 逐节累加，法向随之倾斜——中肋与侧脉都借这组轴贴面走。
 */
function leafFrame(t: number, bend: number, twist: number) {
  const a = bend * Math.pow(t, 1.35);
  const tw = twist * t;
  const ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(tw), st = Math.sin(tw);
  return {
    a, tw,
    L: new THREE.Vector3(sa, ca, 0),
    W: new THREE.Vector3(ct * ca, -ct * sa, -st),
    N: new THREE.Vector3(st * ca, -st * sa, ct),
  };
}

/** 整株摇摆组：原点落在根部支点，主理人补 sway0 旋转规则即可绕根摆。 */
function makeSway(parent: THREE.Group) {
  const s = new THREE.Group();
  s.name = 'sway0';
  parent.add(s);
  return s;
}

/** 把以基部为原点、沿 +Y 的叶子挂到方位 az、倾角 lean 处（先倾后绕 Y 转方位）。 */
function placeLeaf(parent: THREE.Group, leaf: THREE.Group, pos: any[], az: number, lean: number) {
  const holder = new THREE.Group();
  holder.position.set(pos[0], pos[1], pos[2]);
  holder.quaternion.setFromAxisAngle(Y_AXIS, az).multiply(qAxis(Z_AXIS, -lean));
  holder.add(leaf);
  parent.add(holder);
  return holder;
}

/**
 * 分节锥叶：5 节扁锥顺弯曲轴线逐节叠排，宽度按纺锤剖面并叠正弦调制成波浪
 * 叶缘，节心 Z 错位成波浪面，整叶绕长轴渐进扭转；中肋沿轴线贴正面走，
 * 可选侧脉自肋向叶缘斜伸。局部 +Y 为叶轴、弯向 +X、叶面朝 +Z。
 */
function segmentedLeaf(o: any): THREE.Group {
  const len = o.len, width = o.width;
  const thick = o.thick ?? 0.03;
  const bend = o.bend ?? 0.4;
  const twist = o.twist ?? 0;
  const segN = o.segN ?? 5;
  const waveZ = o.waveZ ?? 0.02;
  const waveFreq = o.waveFreq ?? 1.6;
  const waveWidth = o.waveWidth ?? 0.18;
  const phase = o.phase ?? 0;
  const ribMat = o.ribMaterial ?? o.material;
  const samples = spineSamples(len, bend, 24);
  const profile = (t: number) => Math.max(0.1, Math.sin(Math.PI * (0.05 + 0.95 * Math.pow(t, 0.85))));
  const zWaveAt = (t: number) => waveZ * Math.sin(phase + t * waveFreq * Math.PI * 2) * (0.25 + 0.75 * t);
  const g = new THREE.Group();

  for (let i = 0; i < segN; i++) {
    const tm = (i + 0.5) / segN;
    const c = spineAt(samples, tm);
    const fr = leafFrame(tm, bend, twist);
    const wob = 1 + waveWidth * Math.sin(phase * 1.7 + tm * waveFreq * 2 * Math.PI + 0.9);
    const wSeg = Math.max(width * 0.12, width * profile(tm) * wob);
    const f = fin(wSeg, (len / segN) * 1.55, thick * (0.5 + 0.65 * profile(tm)), o.material, c.x, c.y, zWaveAt(tm), -fr.a);
    // 先绕自身长轴扭、再顺轴线弯：rotation.z 由 fin 给定，补上四元数复合扭转
    f.quaternion.copy(qAxis(Z_AXIS, -fr.a).multiply(qAxis(Y_AXIS, fr.tw)));
    g.add(f);
  }

  const ribPointAt = (t: number, offScale = 1) => {
    const p = spineAt(samples, t);
    const fr = leafFrame(t, bend, twist);
    const off = Math.max(0.006, thick * 0.48 * profile(t)) * offScale;
    return [p.x + fr.N.x * off, p.y + fr.N.y * off, zWaveAt(t) + fr.N.z * off];
  };
  const ribPts: any[] = [];
  for (let k = 0; k <= 4; k++) ribPts.push(ribPointAt(k / 4));
  const ribR = o.ribRadius ?? Math.max(0.007, width * 0.05);
  g.add(taperedTube(ribPts, (t: number) => Math.max(0.004, ribR * (1 - 0.55 * t)), ribMat, 20, 6));

  // 侧脉：自中肋向两侧叶缘斜伸并向叶梢偏，末点停在缘内七成处避免穿出叶缘
  const veinTs = [0.3, 0.5, 0.7].slice(0, o.veins ?? 0);
  for (const t of veinTs) {
    const fr = leafFrame(t, bend, twist);
    const start = ribPointAt(t, 0.85);
    const spEnd = spineAt(samples, Math.min(1, t + 0.11));
    const half = width * 0.5 * profile(t) * 0.7;
    const offEnd = Math.max(0.005, thick * 0.36 * profile(t));
    for (const side of [-1, 1]) {
      const end = [
        spEnd.x + fr.W.x * side * half + fr.N.x * offEnd,
        spEnd.y + fr.W.y * side * half + fr.N.y * offEnd,
        zWaveAt(t) + fr.W.z * side * half + fr.N.z * offEnd,
      ];
      const mid = [
        (start[0] + end[0]) / 2 + fr.N.x * 0.006,
        (start[1] + end[1]) / 2 + fr.N.y * 0.006,
        (start[2] + end[2]) / 2 + fr.N.z * 0.006,
      ];
      g.add(taperedTube([start, mid, end], (tt: number) => Math.max(0.003, (o.veinRadius ?? 0.008) * (1 - tt * 0.45)), o.veinMaterial ?? ribMat, 8, 5));
    }
  }
  return g;
}

/**
 * 扇形叶（finFan round 两段铰接）：近段直立、远段在关节处折弯并加大扭转，
 * 折痕即叶片弯曲的转折，远比整片平放的硬板像活叶。finFan 轮廓总宽约
 * 为参数 h 的 0.55 倍，故 h 按目标宽反推。
 */
function finFanLeaf(o: any): THREE.Group {
  const len = o.len, width = o.width;
  const thick = o.thick ?? 0.03;
  const bend = o.bend ?? 0.5;
  const twist = o.twist ?? 0;
  const g = new THREE.Group();
  const lp = len * 0.58, ld = len * 0.52;
  const hParam = (w: number) => w / 0.55;

  const m1 = finFan(lp, hParam(width), thick, o.material, 0, 0, 0, 0, 'round');
  const q1 = qAxis(Z_AXIS, Math.PI / 2).multiply(qAxis(X_AXIS, twist * 0.35));
  m1.quaternion.copy(q1);
  g.add(m1);

  const joint = new THREE.Vector3(0, lp * 0.94, 0);
  const m2 = finFan(ld, hParam(width * 0.84), thick * 0.92, o.material, joint.x, joint.y, joint.z, 0, 'round');
  const q2 = qAxis(Z_AXIS, Math.PI / 2 - bend).multiply(qAxis(X_AXIS, twist));
  m2.quaternion.copy(q2);
  g.add(m2);

  const n1 = new THREE.Vector3(0, 0, 1).applyQuaternion(q1);
  const n2 = new THREE.Vector3(0, 0, 1).applyQuaternion(q2);
  const w2 = new THREE.Vector3(0, 1, 0).applyQuaternion(q2);
  const d2 = new THREE.Vector3(1, 0, 0).applyQuaternion(q2);
  const off = thick * 0.62;
  const ribVecs = [
    n1.clone().multiplyScalar(off * 0.7),
    joint.clone().multiplyScalar(0.5).addScaledVector(n1, off),
    joint.clone().addScaledVector(n1, off * 0.9),
    joint.clone().addScaledVector(d2, ld * 0.45).addScaledVector(n2, off),
    joint.clone().addScaledVector(d2, ld * 0.92).addScaledVector(n2, off * 0.55),
  ];
  const ribR = o.ribRadius ?? Math.max(0.007, width * 0.05);
  g.add(taperedTube(ribVecs.map((v: THREE.Vector3) => v.toArray()), (t: number) => Math.max(0.004, ribR * (1 - 0.55 * t)), o.ribMaterial ?? o.material, 20, 6));

  if (o.veins) {
    const start = joint.clone().addScaledVector(d2, ld * 0.36).addScaledVector(n2, off * 0.9);
    for (const side of [-1, 1]) {
      const end = start.clone().addScaledVector(w2, side * width * 0.3).addScaledVector(d2, ld * 0.18);
      const mid = start.clone().addScaledVector(w2, side * width * 0.16).addScaledVector(d2, ld * 0.08).addScaledVector(n2, 0.004);
      g.add(taperedTube([start.toArray(), mid.toArray(), end.toArray()], (t: number) => Math.max(0.003, (o.veinRadius ?? 0.008) * (1 - t * 0.45)), o.veinMaterial ?? o.ribMaterial ?? o.material, 8, 5));
    }
  }
  return g;
}

/**
 * 宽叶海藻叶：Extrude 波浪轮廓定叶缘（两侧正弦调制不同相，缘呈波浪），
 * 顶点层再按同一叶轴线弯曲、沿长轴扭转并给叶缘加 Z 波与中肋隆起，
 * 法向同步旋转以保留平滑光照。局部 +Y 为叶轴、弯向 +X、正面朝 +Z。
 */
function wavyBroadLeaf(o: any): THREE.Group {
  const len = o.len, width = o.width;
  const thick = o.thick ?? 0.035;
  const bend = o.bend ?? 0.55;
  const twist = o.twist ?? 0.4;
  const waveAmp = o.waveAmp ?? 0.03;
  const waveFreq = o.waveFreq ?? 1.8;
  const phase = o.phase ?? 0;
  const fold = o.fold ?? 0.02;
  const samples = spineSamples(len, bend, 24);

  const halfAt = (t: number, side: number) => {
    const prof = Math.pow(Math.max(0, Math.sin(Math.PI * (0.04 + 0.92 * Math.pow(t, 0.9)))), 0.75);
    const wav = 1 + 0.17 * Math.sin(phase + (side > 0 ? 0 : 1.3) + t * waveFreq * 2 * Math.PI);
    return Math.max(0.006, (width / 2) * prof * wav);
  };

  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  const NS = 14;
  for (let i = 1; i <= NS; i++) shape.lineTo(halfAt(i / NS, 1), (i / NS) * len);
  shape.lineTo(0, len);
  for (let i = NS - 1; i >= 1; i--) shape.lineTo(-halfAt(i / NS, -1), (i / NS) * len);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick, bevelEnabled: true,
    bevelSize: thick * 0.45, bevelThickness: thick * 0.3, bevelSegments: 1, steps: 1,
  });
  geo.translate(0, 0, -thick / 2);

  const deformFull = (x: number, y: number, z: number) => {
    const t = THREE.MathUtils.clamp(y / len, 0, 1);
    const sp = spineAt(samples, t);
    const fr = leafFrame(t, bend, twist);
    const edge = Math.min(1, Math.abs(x) / Math.max(width * 0.5, 0.01));
    const wave = waveAmp * Math.sin(phase * 2.3 + t * waveFreq * 2 * Math.PI + (x >= 0 ? 0 : 1.15)) * (0.2 + 0.8 * edge) * (0.25 + 0.75 * t);
    const ridge = fold * (1 - edge) * (0.3 + 0.7 * t);
    const pos = new THREE.Vector3(sp.x, sp.y, 0).addScaledVector(fr.W, x).addScaledVector(fr.N, z + wave + ridge);
    return { pos, fr };
  };

  const posAttr: any = geo.attributes.position;
  const norAttr: any = geo.attributes.normal;
  const nv = new THREE.Vector3();
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
    const { pos, fr } = deformFull(x, y, z);
    posAttr.setXYZ(i, pos.x, pos.y, pos.z);
    if (norAttr) {
      nv.set(norAttr.getX(i), norAttr.getY(i), norAttr.getZ(i));
      nv.applyQuaternion(qAxis(Z_AXIS, -fr.a).multiply(qAxis(Y_AXIS, fr.tw)));
      norAttr.setXYZ(i, nv.x, nv.y, nv.z);
    }
  }
  posAttr.needsUpdate = true;
  if (norAttr) norAttr.needsUpdate = true;

  const g = new THREE.Group();
  g.add(mesh(geo, o.material));

  // 中肋与侧脉同走变形后的叶面（输入 z 取在叶面之上，管径一半嵌进叶面、一半探出）
  const ribPts: any[] = [];
  for (let k = 0; k <= 4; k++) ribPts.push(deformFull(0, (k / 4) * len, thick).pos.toArray());
  const ribR = o.ribRadius ?? Math.max(0.008, width * 0.035);
  g.add(taperedTube(ribPts, (t: number) => Math.max(0.004, ribR * (1 - 0.55 * t)), o.ribMaterial ?? o.material, 20, 6));
  for (const t of [0.3, 0.52, 0.72].slice(0, o.veins ?? 3)) {
    for (const side of [-1, 1]) {
      const start = deformFull(0, t * len, thick * 0.95).pos;
      const mid = deformFull(side * halfAt(t, side) * 0.42, Math.min(1, t + 0.055) * len, thick * 0.95).pos;
      const end = deformFull(side * halfAt(t, side) * 0.76, Math.min(1, t + 0.11) * len, thick * 0.9).pos;
      g.add(taperedTube([start.toArray(), mid.toArray(), end.toArray()], (tt: number) => Math.max(0.003, (o.veinRadius ?? 0.009) * (1 - tt * 0.45)), o.veinMaterial ?? o.ribMaterial ?? o.material, 8, 5));
    }
  }
  return g;
}

/* ---------- 1. 高海带 ---------- */

/**
 * 高海带：中央主茎自根微弯爬升约 1.6，沿茎按黄金角螺旋交错生 6 片宽叶
 * （finFan 扇叶与分节锥叶交替，朝外展开并绕轴轻扭），茎中上部侧挂
 * 4 颗气囊小球借短柄悬着，根部一团盘结短管作 holdfast。整株进 sway0。
 */
export function buildKelp(p: any = {}, opts: any = {}): THREE.Group {
  const rng = makeRng(opts.seed ?? 7);
  const root = new THREE.Group();
  const sway = makeSway(root);

  const bodyM = mat(p.body ?? 0x3e9a6a, 0.58);
  const darkM = mat(p.dark ?? 0x2a6b45, 0.62);
  const accentM = mat(p.accent ?? 0x9db45c, 0.45);
  const ribM = mat(shade(p.dark ?? 0x2a6b45, 0.72), 0.6);
  const stemM = mat(shade(p.body ?? 0x3e9a6a, 0.78), 0.6);

  // 固着根：中心瘤压在茎基，再放 6 根短管向外盘结抓地
  sway.add(stone(0.17, 0.075, 0.15, darkM, 0, 0.075, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng() * 0.7;
    const r1 = 0.17 + rng() * 0.13;
    const cx = Math.cos(a), cz = Math.sin(a) * 0.82;
    sway.add(taperedTube(
      [[cx * r1 * 0.12, 0.08, cz * r1 * 0.12], [cx * r1 * 0.55, 0.035, cz * r1 * 0.55], [cx * r1, 0.02, cz * r1]],
      (t: number) => 0.03 * (1 - t * 0.65) + 0.004, darkM, 10, 6,
    ));
  }

  // 主茎：根粗梢细的变径管，S 形微弯到约 1.6 高
  const H = opts.height ?? 1.6;
  const stemPts = [[0, 0.05, 0], [0.05, H * 0.28, 0.015], [0.01, H * 0.55, -0.01], [-0.04, H * 0.8, 0.01], [0.02, H, 0]];
  sway.add(taperedTube(stemPts, (t: number) => 0.011 + 0.028 * (1 - t), stemM, 48, 10));
  const stemCurve = new THREE.CatmullRomCurve3(stemPts.map((q: any) => new THREE.Vector3(q[0], q[1], q[2])));

  // 沿茎螺旋生叶：下叶大而外张、上叶小而直立，扇叶与锥叶交替取材
  const leafCount = 6;
  for (let i = 0; i < leafCount; i++) {
    const tt = 0.16 + (i / (leafCount - 1)) * 0.76;
    const at = stemCurve.getPoint(tt);
    const az = i * 2.399 + (rng() - 0.5) * 0.4;
    const lean = 0.9 - tt * 0.55 + (rng() - 0.5) * 0.12;
    const len = 0.82 - tt * 0.28 + (rng() - 0.5) * 0.08;
    const wid = 0.36 - tt * 0.1;
    const bend = 0.45 + rng() * 0.25;
    const twist = (i % 2 ? -1 : 1) * (0.25 + rng() * 0.35);
    const common = {
      len, width: wid, thick: 0.032, bend, twist,
      material: i % 2 ? darkM : bodyM, ribMaterial: ribM, veinMaterial: ribM,
      phase: i * 1.37,
    };
    const leaf = i % 2 === 0
      ? finFanLeaf({ ...common, veins: 1, veinRadius: 0.007 })
      : segmentedLeaf({ ...common, segN: 5, waveZ: 0.028, waveFreq: 1.6, veins: 2, veinRadius: 0.007 });
    placeLeaf(sway, leaf, [at.x, at.y, at.z], az, lean);
  }

  // 气囊：茎中上部错开叶位侧挂，短柄把小球吊在叶下
  const bladderTs = [0.42, 0.58, 0.74, 0.88];
  for (let i = 0; i < bladderTs.length; i++) {
    const at = stemCurve.getPoint(bladderTs[i]);
    const az = i * 2.7 + 0.8;
    const out = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
    const ballPos = at.clone().addScaledVector(out, 0.1); ballPos.y -= 0.055;
    const mid = at.clone().addScaledVector(out, 0.055); mid.y -= 0.015;
    const top = ballPos.clone(); top.y += 0.05;
    sway.add(taperedTube([at.toArray(), mid.toArray(), top.toArray()], (t: number) => 0.012 * (1 - t * 0.3) + 0.002, stemM, 10, 6));
    sway.add(blob(0.045, 0.065, 0.045, accentM, ballPos.x, ballPos.y, ballPos.z));
  }
  return root;
}

/* ---------- 2. 矮海草丛 ---------- */

/**
 * 矮海草丛：根部一小团扁瘤，8 片细长分节叶分两层自根扇开——内层 3 片
 * 近直立托高、外层 5 片向外倾倒，高约 0.5。整丛进 sway0。
 */
export function buildSeagrass(p: any = {}, opts: any = {}): THREE.Group {
  const rng = makeRng(opts.seed ?? 7);
  const root = new THREE.Group();
  const sway = makeSway(root);

  const bodyM = mat(p.body ?? 0x3e9a6a, 0.58);
  const darkM = mat(p.dark ?? 0x2a6b45, 0.62);
  const ribM = mat(shade(p.dark ?? 0x2a6b45, 0.7), 0.6);

  // 根瘤：棱面石基压低贴地，再缀三颗小根瘤示意匍匐茎节
  sway.add(stone(0.2, 0.055, 0.16, darkM, 0, 0.055, 0));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + rng() * 0.6;
    sway.add(stone(0.055, 0.028, 0.045, darkM, Math.cos(a) * 0.16, 0.028, Math.sin(a) * 0.12));
  }

  for (let i = 0; i < 8; i++) {
    const upright = i % 3 === 0;
    const az = (i / 8) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const len = upright ? 0.5 + rng() * 0.06 : 0.4 + rng() * 0.08;
    const lean = upright ? 0.18 + rng() * 0.18 : 0.55 + rng() * 0.3;
    const rB = upright ? 0.03 : 0.07;
    const leaf = segmentedLeaf({
      len, width: 0.052 + rng() * 0.018, thick: 0.013, segN: 4,
      bend: 0.3 + lean * 0.35 + rng() * 0.15, twist: (rng() - 0.5) * 1.1,
      waveZ: 0.014, waveFreq: 1.7, phase: i * 1.61,
      material: i % 2 ? darkM : bodyM, ribMaterial: ribM, ribRadius: 0.0055, veins: 0,
    });
    placeLeaf(sway, leaf, [Math.cos(az) * rB, 0.045, -Math.sin(az) * rB], az, lean);
  }
  return root;
}

/* ---------- 3. 宽叶海藻 ---------- */

/**
 * 宽叶海藻：3 片宽大波浪叶自根部如裙摆展开（左右两片向外摊、后片居中
 * 托高），叶缘波浪由挤出轮廓的正弦调制实现、叶面再做顶点弯扭，叶面
 * 占画面大半，双色交替。短柄接根，整株进 sway0。
 */
export function buildBroadLeaf(p: any = {}, opts: any = {}): THREE.Group {
  const rng = makeRng(opts.seed ?? 7);
  const root = new THREE.Group();
  const sway = makeSway(root);

  const bodyM = mat(p.body ?? 0x3e9a6a, 0.58);
  const darkM = mat(p.dark ?? 0x2a6b45, 0.62);
  const ribM = mat(shade(p.dark ?? 0x2a6b45, 0.72), 0.6);

  sway.add(stone(0.24, 0.065, 0.19, darkM, 0, 0.065, 0));

  // az 按“局部 +X 转方位后的水平向”为 (cos az, 0, -sin az) 取：负角朝正面
  const specs = [
    { az: -2.2, lean: 0.75, len: 0.88, width: 0.58, bend: 0.62, twist: 0.45, material: bodyM },
    { az: -0.95, lean: 0.72, len: 0.86, width: 0.56, bend: 0.7, twist: -0.55, material: bodyM },
    { az: Math.PI / 2, lean: 0.42, len: 0.95, width: 0.6, bend: 0.5, twist: -0.4, material: darkM },
  ];
  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const dir = new THREE.Vector3(Math.cos(s.az), 0, -Math.sin(s.az));
    const basePos = dir.clone().multiplyScalar(0.05); basePos.y = 0.08;
    // 短柄：根瘤向外上爬一小截接入叶基，粗细收分明
    const mid = dir.clone().multiplyScalar(0.03); mid.y = 0.1;
    sway.add(taperedTube([[0, 0.06, 0], mid.toArray(), basePos.toArray()], (t: number) => 0.022 * (1 - t * 0.4) + 0.003, darkM, 10, 8));
    const leaf = wavyBroadLeaf({
      len: s.len + (rng() - 0.5) * 0.05, width: s.width, thick: 0.034,
      bend: s.bend, twist: s.twist, waveAmp: 0.03, waveFreq: 1.8,
      fold: 0.022, phase: i * 1.9 + rng() * 0.5,
      material: s.material, ribMaterial: ribM, veinMaterial: ribM,
    });
    placeLeaf(sway, leaf, basePos.toArray(), s.az, s.lean);
  }
  return root;
}

/* ---------- 4. 深海管虫簇 ---------- */

/**
 * 深海管虫簇：7 根乳白竖管高低错落（Lathe 轮廓下粗上收、口缘微翻并带两道
 * 环节），每根管口立一簇红色羽冠——细管束向外放射如小刷子、梢端带小球，
 * 中央另有一根直立羽管收顶。底部深色岩痂基盘不摆，管身与羽冠同进以根为
 * 支点的 sway0，轻摆时冠不脱管口。
 */
export function buildTubeWorms(p: any = {}, opts: any = {}): THREE.Group {
  const rng = makeRng(opts.seed ?? 7);
  const root = new THREE.Group();
  const sway = makeSway(root);

  const tubeM = mat(0xf2ede2, 0.55);
  const ringM = mat(0xd8d2c2, 0.65);
  const rockM = mat(p.dark ?? 0x3a3f3a, 0.9);
  const crownM = mat(p.accent ?? 0xc23b2e, 0.5);
  const crownTipM = mat(shade(p.accent ?? 0xd84a38, 1.3), 0.45);
  const crownDarkM = mat(shade(p.accent ?? 0xc23b2e, 0.72), 0.55);

  // 岩痂基盘：主痂一团压平，侧边缀四小痂，全部贴地不进摆动组
  root.add(stone(0.42, 0.075, 0.34, rockM, 0, 0.075, 0));
  const crustOffsets = [[-0.3, 0.1], [0.32, -0.06], [0.1, 0.24], [-0.14, -0.22]];
  for (const [ox, oz] of crustOffsets) {
    const rx = 0.13 + rng() * 0.05;
    root.add(stone(rx, 0.05, rx * 0.8, rockM, ox, 0.05, oz));
  }

  const spots = [
    { x: 0, z: 0, h: 0.82 },
    { x: -0.22, z: 0.1, h: 0.62 },
    { x: 0.2, z: -0.08, h: 0.7 },
    { x: -0.14, z: -0.16, h: 0.48 },
    { x: 0.24, z: 0.14, h: 0.52 },
    { x: -0.06, z: 0.2, h: 0.58 },
    { x: 0.08, z: -0.22, h: 0.42 },
  ];
  for (const spot of spots) {
    const worm = new THREE.Group();
    worm.position.set(spot.x, 0.04, spot.z);
    worm.rotation.z = (rng() - 0.5) * 0.16;
    worm.rotation.x = (rng() - 0.5) * 0.16;
    sway.add(worm);

    const h = spot.h * (0.92 + rng() * 0.16);
    const rB = 0.05 + h * 0.028;
    // 管体：Lathe 下粗上收、近口处微张翻口，口洞由羽冠茎盖住
    const prof = [
      [0.85, 0], [1.0, 0.02], [1.06, 0.12], [0.99, 0.35], [0.91, 0.6],
      [0.83, 0.82], [0.87, 0.94], [1.0, 0.99], [1.12, 1.0],
    ].map(([r, y]: any) => [r * rB, y * h]);
    worm.add(latheMesh(prof, tubeM, 20));
    // 节环：两道托亮环箍在管身上段/中段，半径按轮廓同比例收
    for (const f of [0.32, 0.62]) {
      const rr = rB * (f < 0.5 ? 1.0 : 0.92);
      const ring = mesh(new THREE.TorusGeometry(rr, 0.008, 8, 24), ringM, 0, h * f, 0);
      ring.rotation.x = Math.PI / 2;
      worm.add(ring);
    }

    // 羽冠：短茎自口中立起，细管束向外放射、梢带小球，中央直立一根收顶
    const crown = new THREE.Group();
    crown.position.set(0, h, 0);
    worm.add(crown);
    crown.add(taperedTube([[0, -0.035, 0], [0, 0.04, 0], [0, 0.085, 0]], () => 0.014, crownDarkM, 8, 6));
    const filN = 6 + Math.floor(rng() * 2);
    const filLen = rB * (2.1 + rng() * 0.5);
    for (let j = 0; j < filN; j++) {
      const az = (j / filN) * Math.PI * 2 + rng() * 0.4;
      const tilt = 0.5 + rng() * 0.4;
      const dx = Math.cos(az), dz = Math.sin(az);
      const start = [0, 0.07, 0];
      const mid = [dx * Math.sin(tilt) * filLen * 0.5, 0.07 + Math.cos(tilt) * filLen * 0.5, dz * Math.sin(tilt) * filLen * 0.5];
      const end = [dx * Math.sin(tilt) * filLen, 0.07 + Math.cos(tilt) * filLen * 0.85, dz * Math.sin(tilt) * filLen];
      crown.add(taperedTube([start, mid, end], (t: number) => 0.0095 * (1 - t * 0.6) + 0.002, crownM, 10, 5));
      crown.add(blob(0.016, 0.016, 0.016, crownTipM, end[0], end[1], end[2]));
    }
    crown.add(taperedTube([[0, 0.07, 0], [0.005, 0.13, 0.002], [0, 0.185, 0]], (t: number) => 0.008 * (1 - t * 0.5) + 0.002, crownM, 8, 5));
    crown.add(blob(0.019, 0.019, 0.019, crownTipM, 0, 0.185, 0));
  }
  return root;
}

/* ---------- 5. 深海发光藻 ---------- */

/**
 * 深海发光藻：低矮簇生——7 根短茎顶端各一颗发光球（实心芯 emissive 加
 * 半透明光晕大球），少数茎中段再缀一颗小芽球；发光球全收 glow0 组
 * （组原点在球簇中心，脉冲时球位漂移最小）。茎基一圈暗色小叶座收口。
 * 整株进 sway0 发光组在其内嵌套，两条动画规则可叠加。
 */
export function buildGlowAlgae(p: any = {}, opts: any = {}): THREE.Group {
  const rng = makeRng(opts.seed ?? 7);
  const root = new THREE.Group();
  const sway = makeSway(root);

  const glowCol = p.glow ?? 0x7fe8ff;
  const bodyM = mat(p.body ?? 0x2a7a6a, 0.6);
  const darkM = mat(p.dark ?? 0x1d4a42, 0.7);
  const stemM = mat(shade(p.dark ?? 0x1d4a42, 0.85), 0.6);
  const coreM = mat(glowCol, 0.25, { emissive: new THREE.Color(glowCol), emissiveIntensity: 1.6 });
  const haloM = mat(glowCol, 0.35, {
    emissive: new THREE.Color(glowCol), emissiveIntensity: 0.7,
    transparent: true, opacity: 0.26, depthWrite: false,
  });

  // 叶座基盘 + 一圈向外摊开的暗色小叶（分节锥叶短而弯，梢端下探）
  sway.add(stone(0.27, 0.05, 0.22, darkM, 0, 0.05, 0));
  for (let i = 0; i < 7; i++) {
    const az = (i / 7) * Math.PI * 2 + (rng() - 0.5) * 0.3;
    const leaf = segmentedLeaf({
      len: 0.22 + rng() * 0.07, width: 0.075, thick: 0.018, segN: 3,
      bend: 0.85 + rng() * 0.2, twist: (rng() - 0.5) * 0.9,
      waveZ: 0.012, waveFreq: 1.4, phase: i * 1.53,
      material: i % 2 ? bodyM : darkM, ribMaterial: darkM, ribRadius: 0.006, veins: 0,
    });
    placeLeaf(sway, leaf, [Math.cos(az) * 0.06, 0.04, -Math.sin(az) * 0.06], az, 0.95 + rng() * 0.2);
  }

  // 发光组原点取球簇中心高度，球体坐标相对组原点存放
  const glow = new THREE.Group();
  glow.name = 'glow0';
  const GLOW_Y = 0.38;
  glow.position.set(0, GLOW_Y, 0);
  sway.add(glow);

  const spots = [
    { x: 0, z: 0, h: 0.52, r: 0.054 },
    { x: -0.15, z: 0.06, h: 0.38, r: 0.047 },
    { x: 0.14, z: 0.08, h: 0.42, r: 0.05 },
    { x: -0.11, z: -0.12, h: 0.33, r: 0.043 },
    { x: 0.12, z: -0.11, h: 0.36, r: 0.045 },
    { x: 0.02, z: 0.16, h: 0.3, r: 0.04 },
    { x: -0.03, z: -0.18, h: 0.28, r: 0.038 },
  ];
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const leanX = (rng() - 0.5) * 0.07;
    const leanZ = (rng() - 0.5) * 0.07;
    const tip = [s.x + leanX, s.h, s.z + leanZ];
    const mid = [s.x + leanX * 0.35, s.h * 0.55, s.z + leanZ * 0.35];
    sway.add(taperedTube([[s.x, 0.05, s.z], mid, tip], (t: number) => 0.017 * (1 - t * 0.5) + 0.002, stemM, 20, 8));

    // 发光球：芯球实心自发光，外罩一层半透光晕（半径约芯的 2.1 倍）
    glow.add(blob(s.r, s.r * 0.92, s.r, coreM, tip[0], tip[1] - GLOW_Y, tip[2]));
    glow.add(blob(s.r * 2.1, s.r * 2.0, s.r * 2.1, haloM, tip[0], tip[1] - GLOW_Y, tip[2]));
    // 茎中芽：隔根一颗小发光芽点缀在茎侧，光晕只给芯不给芽避免糊成一团
    if (i % 2 === 0) {
      glow.add(blob(0.017, 0.017, 0.017, coreM, mid[0] + 0.022, mid[1] - GLOW_Y, mid[2] + 0.01));
    }
  }
  return root;
}
