import * as THREE from 'three';
import { mat, mesh, blob, taperedTube } from './base.ts';

/** 横向相邻的瓦片共用同一条坡线。正交视图中只用瓦当的弧线和阴影交代厚度。 */
export function tiles(
  parent: THREE.Group,
  bottom: number,
  top: number,
  y: number,
  h: number,
  z: number,
  rear: number,
  tone: THREE.Material,
  rows = 2,
) {
  if (!(tone instanceof THREE.MeshStandardMaterial)) return;
  const pos: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const base = tone.color;
  const c = new THREE.Color(),
    dark = new THREE.Color(0x232755);
  for (let row = 0; row < rows; row++) {
    const n = Math.max(5, Math.round(THREE.MathUtils.lerp(bottom, top, row / rows) / 0.179));
    for (let col = 0; col < n; col++) {
      const brightness = 0.78 + 0.111 * Math.sin(col * 1.52 + row * 4.39);
      for (let k = 0; k <= 3; k++) {
        const u = [0, 0.03, 0.22, 1][k],
          f = (row + u) / rows;
        const w = THREE.MathUtils.lerp(bottom, top, f);
        for (let i = 0; i <= 6; i++) {
          const v = i / 6;
          const crest = Math.sin(v * Math.PI),
            tip = 0.024 * crest * (1 - u);
          const x = ((col + v) / n - 0.5) * w;
          const height = y + f * h - tip + (k === 0 ? -0.021 : 0.003);
          const depth = THREE.MathUtils.lerp(z, rear, f) + 0.016 + 0.023 * (1 - u) + 0.013 * crest;
          c.copy(base)
            .lerp(dark, [0.46, 0.06, 0.095, 0.29][k])
            .multiplyScalar(brightness * (0.84 + 0.31 * crest));
          pos.push(x, height, depth);
          colors.push(c.r, c.g, c.b);
          const p = pos.length / 3 - 1;
          if (k && i) indices.push(p - 8, p - 7, p, p - 8, p, p - 1);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const roof = mesh(geo, mat(0xffffff, 0.81, { flatShading: false, vertexColors: true, side: THREE.DoubleSide }));
  parent.add(roof);
  const back = roof.clone();
  back.rotation.y = Math.PI;
  parent.add(back);
}

/** 门前的文字由场景绘制。屋脊的小雕饰从远处提供第二个辨认店铺的线索。 */
export function crestAt(parent: THREE.Group, variant: string, y: number, z: number) {
  const crest = new THREE.Group();
  crest.position.set(0, y, z);
  parent.add(crest);
  const gold = mat(0xffb148, 0.34),
    white = mat(0xfff5da, 0.54),
    ink = mat(0x224364),
    coral = mat(0xf95443),
    sea = mat(0x188b9e);
  if (variant === 'farm' || variant === 'dock') {
    const fill = variant === 'farm' ? coral : sea;
    crest.add(blob(0.171, 0.101, 0.054, white), blob(0.152, 0.082, 0.055, fill, 0, 0, 0.009));
    for (const s of [-1, 1]) {
      const lobe = blob(0.096, 0.043, 0.025, gold, 0.166, 0.031 * s, 0.021);
      lobe.rotation.z = 0.51 * s;
      crest.add(lobe);
    }
    crest.add(blob(0.022, 0.025, 0.012, ink, -0.084, 0.013, 0.061));
    if (variant === 'dock') {
      const ring = mesh(new THREE.TorusGeometry(0.15, 0.026, 8, 32), gold);
      crest.add(ring);
    }
  } else if (variant === 'landfarm' || variant === 'material') {
    const green = mat(0x3a9954);
    for (const s of [-1, 1]) {
      const leaf = blob(0.121, 0.051, 0.031, green, 0.086 * s, 0.054);
      leaf.rotation.z = s * 0.51;
      crest.add(leaf);
    }
    crest.add(blob(0.095, 0.082, 0.052, gold, 0, -0.031, 0.061));
  } else if (variant === 'shop') {
    crest.add(blob(0.194, 0.105, 0.05, gold));
    for (const s of [-1, 1]) {
      crest.add(
        blob(0.075, 0.068, 0.032, ink, s * 0.08, 0.002, 0.041),
        blob(0.046, 0.041, 0.026, sea, s * 0.08, 0, 0.061),
      );
      crest.add(blob(0.021, 0.016, 0.008, white, s * 0.08 - 0.016, 0.019, 0.084));
    }
  } else if (variant === 'restaurant') {
    crest.add(blob(0.164, 0.076, 0.061, white, 0, -0.04), blob(0.205, 0.071, 0.074, coral, 0, 0.029));
    for (const x of [-0.087, 0, 0.087])
      crest.add(
        taperedTube(
          [
            [x - 0.021, 0.066, 0.049],
            [x, 0.029, 0.076],
            [x + 0.013, -0.014, 0.05],
          ],
          () => 0.012,
          white,
          8,
          6,
        ),
      );
  } else if (variant === 'village') {
    for (let i = -2; i <= 2; i++) {
      const lobe = blob(0.053, 0.119, 0.035, i % 2 ? gold : white, 0.051 * i, 0);
      lobe.rotation.z = -i * 0.362;
      crest.add(lobe);
    }
    crest.add(blob(0.052, 0.05, 0.05, sea, 0, -0.071, 0.045));
  } else if (variant === 'workshop' || variant === 'board' || variant === 'amulet') {
    const fill = variant === 'amulet' ? sea : variant === 'workshop' ? coral : gold;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      crest.add(blob(0.062, 0.062, 0.032, fill, 0.09 * Math.sin(a), 0.09 * Math.cos(a)));
    }
    crest.add(blob(0.074, 0.072, 0.051, white));
  }
}
