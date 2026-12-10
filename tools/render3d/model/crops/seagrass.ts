/**
 * crops/seagrass.ts — 场景海草簇组件（独立形态设计，2026-12-11 组件拆分）。
 *
 * 旧 scene.ts 的 kelp() 用三片 fin() 扁锥（每片一片）扇开再各加一根
 * 中肋管，海草看起来像三张小旗。潜水背景里海草成片出现，这个粗糙度
 * 被整屏场景放大。
 *
 * 本组件把海草簇拆成独立可调单元：五至七片弯曲叶片（frondBlade）
 * 以不同倾角/扭转/相位扇开_root，根部一团固着瘤；组名 kelpN 与旧名
 * 规一致（poseAnim 按名整簇摇曳相位晚到），调用方只换内部构造。
 * buildScene 的 kelp 闭包改为调用 buildSeagrassClump，种子散布口径
 * 不变（签名透传 rnd 序列，保证背景构图逐格不变）。
 */
import * as THREE from 'three';
import { blob } from '../base.ts';
import { frondBlade } from './shared.ts';

export function buildSeagrassClump(
  material: THREE.Material,
  opts: { scale?: number; rnd?: () => number; seq?: number } = {},
): THREE.Group {
  const s = opts.scale ?? 0.3;
  const rnd = opts.rnd || (() => 0.5);
  const lean = (rnd() - 0.5) * 0.35;
  const g = new THREE.Group();
  g.name = 'kelp' + (opts.seq ?? 0);
  const color = (material as THREE.MeshStandardMaterial).color?.getHex() ?? 0x2a7a5c;
  const rootColor = new THREE.Color(color).multiplyScalar(0.62).getHex();
  const tipColor = new THREE.Color(color).multiplyScalar(1.18).getHex();
  g.add(blob(s * 0.34, s * 0.16, s * 0.2, material, 0, s * 0.04, 0));
  const blades = 5;
  for (let i = 0; i < blades; i++) {
    const f = i / (blades - 1) - 0.5; // -0.5 .. +0.5 扇开
    const b = frondBlade({
      length: s * (1.7 - Math.abs(f) * 0.5) * (0.85 + rnd() * 0.3),
      width: s * 0.55,
      bend: 0.18 + Math.abs(f) * 0.3,
      waveAmp: s * 0.1,
      waveFreq: 2.0,
      fold: s * 0.09,
      twist: f * 0.9,
      colorRoot: rootColor,
      colorTip: tipColor,
      ribColor: new THREE.Color(color).multiplyScalar(0.8).getHex(),
      phase: i * 1.37 + lean * 6,
    });
    b.position.set(f * s * 0.3, s * 0.05, (rnd() - 0.5) * s * 0.25);
    b.rotation.z = lean + f * 0.75;
    g.add(b);
  }
  return g;
}
