/**
 * crops/seagrape.ts — 海葡萄作物组件（独立形态设计，2026-12-11 组件拆分）。
 *
 * 形态目标：海葡萄（海藻植物 Caulerpa）靠横走的匍匐茎与直立枝支撑：
 * 一串串小圆气囊泡顺枝排布，像一串绿葡萄。旧 buildCrop 把海葡萄画成
 * 9 片 fin 小旗再在前面贴 12 颗球，叶片正面整片盖住果串，葡萄串根本
 * 读不出来。
 *
 * 本组件：匍匐茎沿基底横爬 → 三根直立枝托三串气囊泡果串（前/中/后
 * 错层），枝间零星小叶点缀。果串整体包进 berries 组（poseAnim 脉冲），
 * 每串从枝梢垂下、粒径向下渐小。palette 键 leaf 为叶色，缺省退回旧调色。
 */
import * as THREE from 'three';
import { mat, blob } from '../base.ts';
import { makeRng, frondBlade, holdfast, stipeTube } from './shared.ts';

export function buildSeagrape(p: any = {}): THREE.Group {
  const rng = makeRng(3313);
  const g = new THREE.Group();
  g.name = 'crop_seagrape';
  const leaf = (p.leaf ?? 0x8fd18a) as number;
  const stalkM = mat(0x3e7c4f, 0.65);
  const grapeM = mat(0x8fd18a, 0.35);
  const grapeHi = mat(0xbff7b0, 0.25);

  g.add(holdfast(mat(0x51683c, 0.8), rng, 0.9));

  // 三根直立枝（高低不一，错落），梢端各垂一串气囊泡
  const branches = [
    { x: -0.3, z: -0.05, h: 0.95, tilt: 0.16, n: 7 },
    { x: 0.02, z: 0.1, h: 1.22, tilt: -0.06, n: 9 },
    { x: 0.32, z: -0.08, h: 0.85, tilt: -0.2, n: 6 },
  ];
  for (let bi = 0; bi < branches.length; bi++) {
    const br = branches[bi];
    const topX = br.x + Math.sin(br.tilt) * br.h * 0.4;
    g.add(stipeTube(
      [[br.x * 0.4, 0.05, br.z * 0.5], [br.x, br.h * 0.55, br.z], [topX, br.h, br.z + 0.04]],
      0.03, 0.018, stalkM,
    ));
    // 果串：从近梢垂下，粒径由上至下渐小、前后两列错位
    const berries = new THREE.Group();
    berries.name = `berries${bi}`;
    const lean = br.tilt;
    for (let i = 0; i < br.n; i++) {
      const t = i / Math.max(1, br.n - 1);
      const r = 0.095 * (1 - t * 0.35);
      const by = br.h - 0.16 - t * 0.62 + Math.sin(lean) * t * 0.1;
      const bx = topX + Math.sin(lean + (i % 2 ? 0.22 : -0.15)) * (0.1 + t * 0.14);
      const bz = br.z + 0.1 + (i % 2 ? 0.05 : -0.03);
      berries.add(blob(r, r * 1.08, r, grapeM, bx, by, bz));
      berries.add(blob(r * 0.3, r * 0.3, r * 0.2, grapeHi, bx - r * 0.35, by + r * 0.45, bz + r * 0.6));
    }
    g.add(berries);
    // 卷须：枝梢一根小旋管，气囊串的挂点细节
    g.add(stipeTube(
      [[topX, br.h, br.z + 0.04], [topX + 0.17, br.h + 0.1, br.z + 0.06], [topX + 0.13, br.h + 0.2, br.z + 0.05], [topX + 0.02, br.h + 0.22, br.z + 0.04]],
      0.02, 0.008, stalkM,
    ));
  }

  // 零星小叶：匍匐茎上点缀，不抢果串主视觉（放枝后层）
  const smallSpecs = [
    { name: 'leaf0', x: -0.18, z: -0.12, lean: 0.55, len: 0.5 },
    { name: 'leaf1', x: 0.2, z: -0.14, lean: -0.55, len: 0.45 },
  ];
  for (const s of smallSpecs) {
    const b = frondBlade({
      length: s.len, width: 0.22, bend: 0.3, waveAmp: 0.03, waveFreq: 2,
      fold: 0.03, twist: 0.2, colorRoot: 0x5da65a, colorTip: leaf, ribColor: 0x3e7c4f, phase: s.x * 8,
    });
    b.name = s.name;
    b.position.set(s.x, 0.1, s.z);
    b.rotation.z = s.lean;
    g.add(b);
  }
  void stalkM;
  return g;
}
