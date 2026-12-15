import * as THREE from 'three';
import { FARM_TILE_W, mesh } from '../base.ts';
import { tintHeight } from '../finish.ts';

/** 同一段山脊同时用于横移视差和整幅农场背景。左右端点的高度和斜率都要连续。 */
export function buildFarmHills(_p: any = {}, opts: any = {}) {
  const phase = (Math.max(1, Math.floor(opts.seed || 7)) % 100) * 0.37;
  const dusk = opts.mode === 'kelp';
  const root = new THREE.Group();
  root.name = 'farmHills';
  const haze = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  function ridge(layer: number, height: number, foot: number, crest: number) {
    const shape = new THREE.Shape();
    shape.moveTo(-FARM_TILE_W / 2, 0);
    const p = phase + layer * 1.73;
    for (let i = 0; i <= 160; i++) {
      const t = i / 160;
      const a = Math.PI * 2 * t;
      const y = height + 0.061 * Math.sin(3 * a + p) + 0.032 * Math.sin(7 * a - p) + 0.019 * Math.cos(11 * a + 2 * p);
      const trees = layer === 2 ? 0.022 * Math.abs(Math.sin(21 * a + p)) : 0;
      shape.lineTo((t - 0.5) * FARM_TILE_W, y + trees);
    }
    shape.lineTo(FARM_TILE_W / 2, 0);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false });
    root.add(mesh(tintHeight(geo, foot, crest), haze, 0, 0, -3.18 + layer * 0.08));
  }
  ridge(0, 0.816, 0xffefc5, dusk ? 0xcbadbd : 0x98c9ce);
  ridge(1, 0.651, dusk ? 0xffcc95 : 0xffefbe, dusk ? 0x9483a9 : 0x63aeaf);
  ridge(2, 0.454, dusk ? 0xeeb489 : 0xa2ddad, dusk ? 0x606a87 : 0x3f9289);
  return root;
}
