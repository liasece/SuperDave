import * as THREE from 'three';
import { FARM_TILE_W, mat, mesh } from '../base.ts';
import { softBox } from '../finish.ts';

/** 两端各留半格，镜头跨过两段的交界时，木桩间距保持不变。 */
export function buildFarmFence(p: any = {}, opts: any = {}) {
  const seed = Math.max(1, Math.floor(opts.seed || 7));
  let state = seed >>> 0 || 7;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const fenceM = mat((p.wood ?? 0xb97345) as number, 0.8);
  const fenceDarkM = mat((p.woodDark ?? 0x8f4d34) as number, 0.85);
  const root = new THREE.Group();
  root.name = 'farmFence';
  const cap = mat(0xffc67a);
  const pegs = mat(0x573941);
  const peg = new THREE.CylinderGeometry(0.011, 0.011, 0.012, 8);
  // 木桩的高度差只在局部缩放中表达。导出时整道栅栏共用一份桩身和一份顶盖网格。
  const postModel = softBox(0.063, 0.3, 0.075, fenceM, 0, 0, -2.78, 0.012);
  const capModel = softBox(0.083, 0.036, 0.089, cap, 0, 0, -2.78, 0.009);
  const count = 30;
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count - 0.5) * FARM_TILE_W;
    const h = 0.3 + (rnd() - 0.5) * 0.03;
    const post = postModel.clone();
    post.material = rnd() > 0.5 ? fenceM : fenceDarkM;
    post.scale.y = h / 0.3;
    post.position.set(x, h / 2, -2.78);
    post.rotation.z = (rnd() - 0.5) * 0.03;
    const top = capModel.clone();
    top.position.set(x, h - 0.014, -2.78);
    root.add(post, top);
    const pin = mesh(peg, pegs, x, 0.215, -2.692);
    pin.rotation.x = Math.PI / 2;
    root.add(pin);
  }
  const rail = (y: number, m: THREE.Material) => {
    const r = mesh(new THREE.BoxGeometry(FARM_TILE_W, 0.05, 0.05), m, 0, y, -2.72);
    root.add(r);
  };
  rail(0.215, fenceM);
  rail(0.09, fenceDarkM);
  return root;
}
