import * as THREE from 'three';
import { FARM_TILE_W, mesh } from '../base.ts';
import { horizon } from '../finish.ts';

/** 草带顶缘位于 2.225，路肩位于 0.805 和 1.895。全景与独立模型共用这三条定位线。 */
export function buildFarmGround(p: any = {}, opts: any = {}) {
  const kelp = opts.mode === 'kelp';
  let state = Math.max(1, Math.floor(opts.seed || 7)) >>> 0 || 7;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const root = new THREE.Group();
  root.name = 'farmGround';
  const grass = horizon(
    FARM_TILE_W,
    [
      [0, kelp ? 0x446747 : 0x386950],
      [0.51, kelp ? 0x92a745 : 0x84af53],
      [0.79, kelp ? 0xc9c45e : 0xb6cc6b],
      [0.805, 0x96b05b],
      [1.91, p.grass ?? (kelp ? 0xa4bf60 : 0x80b76c)],
      [2.225, kelp ? 0x85a657 : 0x579365],
    ],
    -2.55,
  );
  const sand = horizon(
    FARM_TILE_W,
    [
      [0.805, 0x996e48],
      [0.848, 0xc4905b],
      [0.88, 0xe3b273],
      [1.32, p.road ?? 0xf2ce8c],
      [1.81, 0xdba874],
      [1.86, 0xffdf9d],
      [1.895, 0xf7d18e],
    ],
    -2.4,
  );
  grass.name = sand.name = 'farm-band';
  root.add(grass, sand);
  // 细沙和卵石留在路内，沿横轴压扁来保持俯视的透视关系。
  const flecks = [0xd4a468, 0xffde9f, 0xf5c685].map(
    (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false }),
  );
  const pebble = new THREE.CircleGeometry(1, 8);
  for (let i = 0; i < 48; i++) {
    const m = mesh(pebble, flecks[i % 3], (rnd() - 0.5) * (FARM_TILE_W - 0.26), 0.91 + 0.86 * rnd(), -2.32);
    m.scale.set(0.025 + 0.091 * rnd(), 0.007 + 0.012 * rnd(), 1);
    root.add(m);
  }
  return root;
}
