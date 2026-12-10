/**
 * crops/kelp2.ts — 昆布作物组件（独立形态设计，2026-12-11 组件拆分）。
 *
 * 形态目标：昆布（kelp2）与海带同属褐藻但更厚实——叶面宽厚、波浪更密、
 * 整体更矮壮，靠厚叶身与海带区分。旧 buildCrop 把昆布与海带共用同一套
 * 「5 片 fin + 锯齿球」，只是数量从 5 改 3、颜色换浅，两种作物在画面上
 * 几乎不可分辨，玩家靠文字才知道种了什么。
 *
 * 本组件：三片厚叶（高波浪频率、宽剖面、深折脊、小扭转）从短粗柄上
 * 呈杯状张开，叶缘锯齿感来自高频波浪本身而非外挂小球；根部接固着根。
 * palette 键 leaf 为主叶色，缺省退回旧调色（render.ts 清单给定 0x7bc47f）。
 */
import * as THREE from 'three';
import { mat } from '../base.ts';
import { makeRng, frondBlade, holdfast, stipeTube } from './shared.ts';

export function buildKelp2(p: any = {}): THREE.Group {
  const rng = makeRng(2207);
  const g = new THREE.Group();
  g.name = 'crop_kelp2';
  const leaf = (p.leaf ?? 0x7bc47f) as number;
  const ribColor = 0x3d8a4a;

  g.add(holdfast(mat(0x5a7040, 0.8), rng, 1.05));
  // 短粗柄：昆布柄比海带粗短，托住宽厚叶身
  g.add(stipeTube([[0, 0.04, 0], [-0.01, 0.18, 0], [0, 0.3, 0.01]], 0.07, 0.05, mat(0x4a8a55, 0.65)));

  // 三片厚叶杯状张开：高频波浪 + 深折脊是昆布与海带主叶的核心区别
  const specs = [
    { name: 'leaf0', x: -0.1, z: -0.06, lean: 0.5, len: 0.95, phase: 1.0, bend: 0.22 },
    { name: 'leaf1', x: 0, z: 0.06, lean: -0.06, len: 1.18, phase: 2.7, bend: 0.16 },
    { name: 'leaf2', x: 0.11, z: -0.04, lean: -0.48, len: 0.9, phase: 4.4, bend: 0.26 },
  ];
  for (const s of specs) {
    const b = frondBlade({
      length: s.len, width: 0.56, bend: s.bend, waveAmp: 0.06, waveFreq: 3.8,
      fold: 0.07, twist: 0.18, colorRoot: 0x4a9a58, colorTip: leaf, ribColor,
      ribRadius: 0.032, phase: s.phase,
      // 宽厚剖面：根部即宽、梢端钝收，区别于海带的纺锤尖叶
      widthProfile: (t) => 0.35 + 0.65 * Math.sin(Math.PI * (0.12 + 0.7 * t)),
    });
    b.name = s.name;
    b.position.set(s.x, 0.28, s.z);
    b.rotation.z = s.lean;
    g.add(b);
  }
  return g;
}
