/**
 * farm-parts/ground.ts — 路面与草坪独立模型（2026-12-11 组件拆分，用户点名）。
 *
 * 旧实现有两处地面：一处是 farm.ts 里按世界宽铺的纯色矩形加周期条纹
 * （#6d8a52 草地 + #9a8a68 土路 + 两组周期短划），另一处是
 * farm-backdrop.ts 里整屏条带式色带加稀疏横划。两者都不是独立模型：
 * 前者没有模型文件、纹理靠两组固定周期矩形读节奏；后者与天空/树挤在
 * 同一个整屏建造器里，改路面要动整屏。
 *
 * 本组件把草坪与土路拆成一份独立带状模型：草带三级（顶缘接边、主草、深草），
 * 土路四级（上沿带、中央亮冠、下沿带、路肩亮线与下沿阴影线），再撒稀疏
 * 横向短划（长边一律水平，种子决定位置与长短）。横向细节只限横向，
 * 绝不加纵向标记物——固定镜头里纵向物会像被冻住，这是旧实现的教训。
 *
 * 坐标口径（与 farm-backdrop 全景同一套）：独立模型原点在带底中点，带宽
 * 10.6；组装时按 y=-3.05 放入全景，使草带顶缘回到全景 y=-0.825。组内草带
 * 从 y=0.55（深草下沿）起画到 2.225（草带顶缘），路面整带在组内
 * y=0.805..1.895，对应屏幕 514..659。模式差异只在草带三级绿色（kelp 模式
 * 往绿推），其余共用。路面是世界锚定的横贯带，本体没有独立循环增量，
 * 所以根组名 farmGround 供 scene.ts partDelta 做小于半个像素的呼吸，并
 * 满足 loop_check 的可动节点契约；世界绘制时用循环相位 0，位置不会漂。
 */
import * as THREE from 'three';
import { mat, mesh } from '../base.ts';

export function buildFarmGround(p: any = {}, opts: any = {}) {
  const kelpMode = opts.mode === 'kelp';
  const seed = Math.max(1, Math.floor(opts.seed || 7));
  let state = seed >>> 0 || 7;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const PAL = {
    grass: (p.grass ?? (kelpMode ? 0x61924c : 0x6d8a52)) as number,
    grassTop: kelpMode ? 0x557f42 : 0x607a48,
    grassBottom: kelpMode ? 0x4a7038 : 0x536c3e,
    road: (p.road ?? 0x9a8a68) as number,
    roadTopStrip: 0xa6916c,
    roadCrown: 0xb09a72,
    roadLow: 0x8d7a5c,
    roadEdge: 0x7d6a4e,
    shoulder: 0xc4ad82,
  };
  const basic = (color: number) => new THREE.MeshBasicMaterial({ color });
  const root = new THREE.Group();
  root.name = 'farmGround';
  const flatBand = (w: number, h: number, color: number, x: number, y: number, z: number) => {
    const m = mesh(new THREE.PlaneGeometry(w, h), basic(color), x, y, z);
    m.name = 'farm-band';
    root.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number) => {
    const m = mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
    root.add(m);
    return m;
  };
  flatBand(10.6, 2.19, PAL.grass, 0, 1.13, -2.55);
  flatBand(10.6, 0.09, PAL.grassTop, 0, 2.18, -2.52);
  flatBand(10.6, 0.55, PAL.grassBottom, 0, 0.275, -2.5);
  flatBand(10.6, 1.09, PAL.road, 0, 1.35, -2.4);
  flatBand(10.6, 0.34, PAL.roadTopStrip, 0, 1.725, -2.37);
  flatBand(10.6, 0.3, PAL.roadCrown, 0, 1.35, -2.36);
  flatBand(10.6, 0.24, PAL.roadLow, 0, 0.925, -2.35);
  flatBand(10.6, 0.055, PAL.shoulder, 0, 1.8675, -2.34);
  flatBand(10.6, 0.045, PAL.roadEdge, 0, 0.8275, -2.34);
  const dashMs = [mat(0x8a795a, 0.9), mat(0xae9a74, 0.9)];
  const dashLanes = [1.59, 1.31, 1.03];
  for (let i = 0; i < 24; i++) {
    const lane = dashLanes[i % 3];
    const dx = -4.9 + rnd() * 9.8;
    const dy = lane + (rnd() - 0.5) * 0.06;
    const dw = 0.16 + rnd() * 0.24;
    box(dw, 0.02, 0.02, dashMs[i % 2], dx, dy, -2.32);
  }
  return root;
}
