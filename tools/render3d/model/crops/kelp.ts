/**
 * crops/kelp.ts — 海带作物组件（独立形态设计，2026-12-11 组件拆分）。
 *
 * 形态目标：海带是单株大型褐藻——短柄 + 一片宽长带状叶，叶面波浪褶皱、
 * 梢端自然卷曲。旧 buildCrop 把海带画成 5 片等高 fin 小旗、每片挂 3 颗
 * 锯齿球，看不出任何海带特征。
 *
 * 本组件：一片主叶（宽 0.62、长 1.55，强波浪缘、大弯曲、浅扭转）+ 柄部
 * 两片小辅叶凑丛生感，根部接固着根，叶基加一颗气囊（浮力囊）收束柄与叶。
 * palette 键 leaf 为主叶色，缺省退回旧调色（render.ts 清单给定 0x5da65a）。
 */
import * as THREE from 'three';
import { mat, blob } from '../base.ts';
import { makeRng, frondBlade, holdfast, stipeTube } from './shared.ts';

export function buildKelp(p: any = {}): THREE.Group {
  const rng = makeRng(1103);
  const g = new THREE.Group();
  g.name = 'crop_kelp';
  const leaf = (p.leaf ?? 0x5da65a) as number;
  const ribColor = 0x2e6b34;

  g.add(holdfast(mat(0x51683c, 0.8), rng, 1));
  // 短柄：固着根上爬升后分叉，托起主叶
  g.add(stipeTube([[0, 0.04, 0], [0.02, 0.22, 0.01], [0.05, 0.38, 0.02]], 0.055, 0.035, mat(0x3e7c4f, 0.65)));

  // 主叶：塔尖位（中）——旧口径中叶最长，这里保留构图记忆但改宽带波浪叶
  const main = frondBlade({
    length: 1.55, width: 0.62, bend: 0.34, waveAmp: 0.07, waveFreq: 2.6,
    fold: 0.045, twist: 0.35, colorRoot: 0x3f8a4a, colorTip: leaf, ribColor,
    phase: 0.4,
  });
  main.name = 'leaf2';
  main.position.set(0.05, 0.36, 0.02);
  main.rotation.z = -0.08;
  g.add(main);

  // 两侧辅叶：丰满丛生，波浪相位与主叶错开
  const specs = [
    { name: 'leaf0', x: -0.04, z: -0.05, lean: 0.42, len: 1.12, wid: 0.44, phase: 2.1, bend: 0.3 },
    { name: 'leaf4', x: 0.13, z: -0.03, lean: -0.38, len: 1.05, wid: 0.4, phase: 4.0, bend: 0.38 },
  ];
  for (const s of specs) {
    const b = frondBlade({
      length: s.len, width: s.wid, bend: s.bend, waveAmp: 0.055, waveFreq: 2.3,
      fold: 0.04, twist: 0.25, colorRoot: 0x377a42, colorTip: leaf, ribColor, phase: s.phase,
    });
    b.name = s.name;
    b.position.set(s.x, 0.3, s.z);
    b.rotation.z = s.lean;
    g.add(b);
  }

  // 气囊：柄叶交接处一颗——海带靠气囊竖起叶片，水流中叶片绕囊摆动（leafN 动画已覆盖）
  g.add(blob(0.075, 0.11, 0.075, mat(0x7bc47f, 0.4), 0.05, 0.42, 0.03));
  return g;
}
