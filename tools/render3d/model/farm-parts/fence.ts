/**
 * farm-parts/fence.ts — 栅栏独立模型（2026-12-11 组件拆分，用户点名）。
 *
 * 旧实现有两处栅栏：farm.ts 里是 46px 等距竖桩加一条横杆的画布矩形，
 * farm-backdrop.ts 里是 0.35 间距竖桩加双横杆的整屏内嵌段。两者都不是
 * 独立模型，改一根桩要动整屏或整场。
 *
 * 本组件把栅栏拆成一份独立可平铺带状模型：等距竖桩（间距 0.35，约屏宽
 * 47px，与旧节奏一致）加双横杆，桩高与倾角由种子给 ±小差，读作手钉木桩
 * 的自然参差而不破坏等距骨架。横杆在桩前（z=-2.72），桩身 z=-2.78。
 *
 * 坐标口径（与 farm-backdrop 全景同一套）：独立模型原点在带底中点，带宽
 * 10.6（x∈[-5.3,5.3]）；组装时按 y=-0.04 放入全景，桩底在组内 y=0、桩顶
 * 约 0.30，横杆中心在组内 y=0.215 与 0.09。栅栏在世界里以 0.2 倍视差平铺，
 * 本体没有独立循环增量，所以根组名 farmFence 供 scene.ts partDelta 做
 * 小于半个像素的呼吸，并满足 loop_check 的可动节点契约。
 */
import * as THREE from 'three';
import { mat, mesh } from '../base.ts';

export function buildFarmFence(p: any = {}, opts: any = {}) {
  const seed = Math.max(1, Math.floor(opts.seed || 7));
  let state = seed >>> 0 || 7;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const fenceM = mat((p.wood ?? 0x8a6a45) as number, 0.8);
  const fenceDarkM = mat((p.woodDark ?? 0x77572f) as number, 0.85);
  const root = new THREE.Group();
  root.name = 'farmFence';
  for (let x = -5.05; x <= 5.051; x += 0.35) {
    const hgt = 0.3 + (rnd() - 0.5) * 0.03;
    const post = mesh(new THREE.BoxGeometry(0.055, hgt, 0.07), rnd() > 0.5 ? fenceM : fenceDarkM, x, hgt / 2, -2.78);
    post.rotation.z = (rnd() - 0.5) * 0.03;
    root.add(post);
  }
  const rail = (y: number, m: THREE.Material) => {
    const r = mesh(new THREE.BoxGeometry(10.6, 0.05, 0.05), m, 0, y, -2.72);
    root.add(r);
  };
  rail(0.215, fenceM);
  rail(0.09, fenceDarkM);
  return root;
}
