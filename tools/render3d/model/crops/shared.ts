/**
 * crops/shared.ts — 海藻场作物组件共享基底（2026-12-11 组件拆分）。
 *
 * 原 buildCrop 把四种作物全塞在 scene.ts 的一个函数里：叶片只是 fin() 的
 * 扁锥（两片相对的三角面拼叶子），没有弯曲、没有波浪边、没有中肋，根部
 * 直接是叶尖朝下插进土里，看起来像一排小旗子。场景里的海草簇 kelp() 同理，
 * 只有三片 fin 加一根中肋管。
 *
 * 本文件把「植物该有的四件套」收敛成单一原语源，四个作物组件与海草簇
 * 只调用这里的原语并做形态组合，不再各自发明叶片算法：
 * - makeRng(seed)：确定性伪随机，同一 seed 逐次建模产出逐字节一致，
 *   保证 GLB 重生成稳定、离线预览可复现；
 * - frondBlade(...)：参数化弯曲叶片曲面——纺锤剖面定宽窄、二次弯曲定形、
 *   叶缘波浪、纵向折脊、沿长轴扭转、根梢顶点色渐变、中肋变径细管贴面；
 * - holdfast(...)：固着根（根瘤 + 放射抓根细管），所有水生植物共用，
 *   不再让叶片直插基底；
 * - stipeTube(...)：沿三点路径变径的柄/茎。
 *
 * 坐标口径：+Y 向上生长，根部落在 y=0，固着点为原点；叶片初始沿 +Y，
 * 弯曲朝 +X（顺流向），叶面朝 +Z。动画节点名约定见各组件文件头注释
 * （leafN 交 poseAnim 的 partDelta 错相位摇摆）。
 */
import * as THREE from 'three';
import { mat, blob, taperedTube } from '../base.ts';

/** 确定性伪随机（mulberry32）：种子相同则序列逐字节相同，禁用 Math.random 建模。 */
export function makeRng(seed: number) {
  let a = (Math.floor(Math.abs(seed)) || 7) >>> 0;
  if (!a) a = 7;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FrondOptions {
  length: number;
  width: number;
  /** 梢端侧弯量（相对叶长的比例，正 = 向 +X）。 */
  bend?: number;
  /** 叶缘波浪振幅（绝对值，约 0.03–0.06）。 */
  waveAmp?: number;
  /** 沿叶长方向的波浪次数。 */
  waveFreq?: number;
  /** 纵向折脊深度（中肋向叶面正面隆起）。 */
  fold?: number;
  /** 沿长轴总扭转（弧度），让叶面在光下有翻转层次。 */
  twist?: number;
  colorRoot: number;
  colorTip: number;
  ribColor: number;
  ribRadius?: number;
  /** 波浪相位偏移（错开每片叶子的浪形，避免整株同相）。 */
  phase?: number;
  /** 自定义宽度剖面（默认根窄中宽梢尖的纺锤形）。 */
  widthProfile?: (t: number) => number;
}

const DEFAULT_PROFILE = (t: number) => Math.sin(Math.PI * (0.03 + 0.97 * Math.pow(t, 0.85)));

/** 叶片中轴线点：弯曲为二次侧推，长度随弯曲略收（弧长近似守恒）。 */
function spinePoint(t: number, length: number, bend: number): [number, number] {
  const x = bend * length * t * t;
  const y = length * t * (1 - 0.16 * Math.abs(bend) * t);
  return [x, y];
}

/**
 * 弯曲叶片：参数化网格（长 18 段 × 宽 10 段）+ 中肋变径管。
 * 返回以叶基为原点、初始沿 +Y 的 Group；调用方用 rotation.z 给整叶倾角。
 * 顶点色由根色插值到梢色并在叶缘压暗，材质双面避免背面镂空。
 */
export function frondBlade(o: FrondOptions): THREE.Group {
  const bend = o.bend ?? 0.25;
  const waveAmp = o.waveAmp ?? 0.045;
  const waveFreq = o.waveFreq ?? 2.2;
  const fold = o.fold ?? 0.035;
  const twist = o.twist ?? 0;
  const phase = o.phase ?? 0;
  const ribRadius = o.ribRadius ?? Math.max(0.012, o.width * 0.045);
  const profile = o.widthProfile || DEFAULT_PROFILE;
  const SEG_L = 18, SEG_W = 10;
  const cRoot = new THREE.Color(o.colorRoot);
  const cTip = new THREE.Color(o.colorTip);
  const cTmp = new THREE.Color();
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= SEG_L; i++) {
    const t = i / SEG_L;
    const [cx, cy] = spinePoint(t, o.length, bend);
    const halfW = (o.width / 2) * Math.max(0.02, profile(t));
    const tw = twist * t;
    const cosT = Math.cos(tw), sinT = Math.sin(tw);
    for (let j = 0; j <= SEG_W; j++) {
      const u = (j / SEG_W) * 2 - 1; // -1 左缘 → +1 右缘
      const edge = Math.pow(Math.abs(u), 1.5);
      // 叶缘波浪：双频正弦，越靠近叶缘振幅越大，根部收敛不翻卷
      const wv = waveAmp * Math.sin(t * waveFreq * Math.PI * 2 + u * 1.15 + phase) * edge * (0.25 + 0.75 * t);
      // 纵向折脊：中心隆起、叶缘微垂，剖面呈浅 V
      const ridge = fold * (1 - Math.abs(u)) * (0.4 + 0.6 * t) - fold * 0.35 * edge;
      const lx = u * halfW;
      const lz = ridge + wv;
      // 沿长轴扭转横向截面
      const px = cx + lx * cosT - lz * sinT;
      const pz = lx * sinT + lz * cosT;
      positions.push(px, cy, pz);
      const shade = 1 - 0.28 * Math.abs(u) - 0.08 * t;
      cTmp.copy(cRoot).lerp(cTip, t).multiplyScalar(shade);
      colors.push(cTmp.r, cTmp.g, cTmp.b);
    }
  }
  for (let i = 0; i < SEG_L; i++) {
    for (let j = 0; j < SEG_W; j++) {
      const a = i * (SEG_W + 1) + j;
      const b = a + SEG_W + 1;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const leafMaterial = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.58, metalness: 0.04, side: THREE.DoubleSide,
  });
  const blade = new THREE.Mesh(geo, leafMaterial);
  const g = new THREE.Group();
  g.add(blade);
  // 中肋：贴叶面正面（z 略前）的变径细管，与叶面同弯同长
  const ribPts: Array<[number, number, number]> = [];
  for (let k = 0; k <= 4; k++) {
    const t = k / 4;
    const [x, y] = spinePoint(t, o.length, bend);
    ribPts.push([x, y, fold * (0.4 + 0.6 * t) + 0.01]);
  }
  g.add(taperedTube(ribPts, (t) => Math.max(0.005, ribRadius * (1 - t * 0.65)), mat(o.ribColor, 0.6), 16, 6));
  return g;
}

/** 固着根：根瘤扁球 + 放射状抓根细管（根→外下，末梢收细）。scale 为整体缩放。 */
export function holdfast(material: THREE.Material, rng: () => number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.add(blob(0.16 * scale, 0.085 * scale, 0.14 * scale, material, 0, 0.03 * scale, 0));
  const n = 6 + Math.floor(rng() * 2);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rng() * 0.7;
    const len = (0.24 + rng() * 0.18) * scale;
    const ex = Math.cos(a) * len, ez = Math.sin(a) * len * 0.72;
    g.add(taperedTube(
      [[0, 0.035 * scale, 0], [ex * 0.55, -0.01 * scale, ez * 0.55], [ex, -0.04 * scale, ez]],
      (t) => Math.max(0.008, 0.03 * scale * (1 - t * 0.7)),
      material, 8, 6,
    ));
  }
  return g;
}

/** 沿三点路径变径的柄/茎（根粗 r0 → 梢细 r1）。 */
export function stipeTube(
  points: Array<[number, number, number]>,
  r0: number,
  r1: number,
  material: THREE.Material,
): THREE.Mesh {
  return taperedTube(points, (t) => r0 + (r1 - r0) * t, material, 20, 8);
}
