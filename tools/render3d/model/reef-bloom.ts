import * as THREE from 'three';

type Palette = { stem: string; branch: string; tip: string };
type Ring = { at: THREE.Vector3; width: number; thickness: number; color: THREE.Color };

// 在中心线两侧生成连续的截面。枝条、叶面、盘体共用一个顶点色网格，
// 近景的亮边跟随曲面变化，投到几十像素的小图上仍能分清前后层。
function garden() {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  function join(rings: Ring[], sides = 7, platePhase?: number) {
    const along = new THREE.Vector3(),
      side = new THREE.Vector3(),
      front = new THREE.Vector3();
    const n = new THREE.Vector3(),
      point = new THREE.Vector3();
    for (const [k, { at, width, thickness, color }] of rings.entries()) {
      const first = positions.length / 3;
      along.subVectors((rings[k + 1] ?? rings[k]).at, (rings[k - 1] ?? rings[k]).at).normalize();
      if (platePhase === undefined) {
        side.set(along.y, -along.x, 0).normalize();
        front.crossVectors(side, along);
      } else {
        side.set(1, 0, 0);
        front.set(0, 0, 1);
      }
      for (let j = 0; j < sides; j++) {
        const a = (j * Math.PI * 2) / sides;
        const u = Math.cos(a),
          v = Math.sin(a);
        n.copy(side).multiplyScalar(u).addScaledVector(front, v);
        let light = 0.78 + n.z * 0.27 + n.y * 0.24 - n.x * 0.2;
        if (platePhase !== undefined) {
          const r = width * (1 + 0.105 * Math.sin(5 * a + platePhase) + 0.039 * Math.sin(9 * a - platePhase));
          point.copy(at).addScaledVector(n, r);
          point.y += r * (-v * 0.24 + 0.083 * Math.cos(a * 5 + platePhase) + 0.037 * Math.sin(a * 8));
          light = 0.91 + 0.13 * Math.cos(a * 5 + platePhase) + 0.06 * Math.sin(16 * a);
        } else {
          point
            .copy(at)
            .addScaledVector(side, u * width)
            .addScaledVector(front, v * thickness);
        }
        positions.push(point.x, point.y, point.z);
        colors.push(color.r * light, color.g * light, color.b * light);
        if (k) {
          const p = first + j,
            q = first + ((j + 1) % sides);
          indices.push(p - sides, p, q, q, q - sides, p - sides);
        }
      }
    }
  }
  function finish() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const group = new THREE.Group();
    group.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }),
      ),
    );
    return group;
  }
  return { join, finish };
}

function ring(at: THREE.Vector3, width: number, color: THREE.Color, thickness = width): Ring {
  return { at, width, thickness, color };
}

export function buildReefBloom(p: Palette, opts: { variant?: number } = {}) {
  const variant = opts.variant ?? 0;
  let seed = 938 + variant * 74;
  const rnd = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const { join, finish } = garden();
  const stem = new THREE.Color(p.stem),
    branch = new THREE.Color(p.branch),
    tip = new THREE.Color(p.tip);
  const bud = tip.clone().lerp(branch, 0.34);

  function branchlet(root: THREE.Vector3, theta: number, len: number, r: number, depth: number) {
    const curl = theta * 0.57 + (rnd() - 0.5) * 0.54;
    const axis = new THREE.Vector3(Math.sin(curl), Math.cos(curl), rnd() * 0.44 - 0.22);
    const mid = root.clone().addScaledVector(new THREE.Vector3(Math.sin(theta), Math.cos(theta), axis.z), len * 0.53);
    const end = mid.clone().addScaledVector(axis, len * 0.51);
    const startColor = depth === 3 ? stem : branch;
    const rings = [ring(root, r, startColor), ring(mid, r * 0.86, branch), ring(end, r * 0.73, depth ? branch : bud)];
    if (!depth) {
      const radius = r * (variant === 3 ? 2 : 1.43);
      rings.push(
        ring(end.clone().addScaledVector(axis, radius), radius, bud),
        ring(end.clone().addScaledVector(axis, radius * 1.88), radius * 0.62, tip),
        ring(end.clone().addScaledVector(axis, radius * 2.12), 0.001, tip),
      );
    }
    join(rings);
    if (!depth) return;
    const spread = (0.35 + 0.36 * rnd()) * (variant === 1 ? 1.35 : 1);
    branchlet(end, curl + spread, len * (0.61 + 0.29 * rnd()), r * 0.74, depth - 1);
    branchlet(rnd() > 0.69 ? mid : end, curl - spread, len * (0.58 + 0.36 * rnd()), r * 0.78, depth - 1);
  }
  const count = variant === 2 ? 13 : variant === 1 ? 9 : 7;
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1) - 0.5;
    const root = new THREE.Vector3(u * 0.36, 0.006, rnd() * 0.21 - 0.105);
    const h = (1 - Math.abs(u) * 0.55) * (0.74 + rnd() * 0.4);
    if (variant === 2) {
      const curve = rnd() * 0.085 + 0.046;
      const width = 0.048 + rnd() * 0.037,
        depth = 0.4 * (rnd() - 0.5);
      const rings: Ring[] = [];
      for (let j = 0; j <= 12; j++) {
        const t = j / 12;
        const at = root
          .clone()
          .add(
            new THREE.Vector3(
              u * 0.93 * t + curve * Math.sin(t * 6.2 + i * 0.21) * t,
              t * h,
              t * depth + 0.048 * Math.sin(t * 5),
            ),
          );
        const w = 0.002 + width * Math.pow(Math.sin(Math.PI * t), 0.64) * (1 + 0.19 * Math.sin(14 * t + i));
        const shade = t < 0.6 ? stem.clone().lerp(branch, t / 0.6) : branch.clone().lerp(tip, ((t - 0.6) / 0.4) ** 2);
        rings.push(ring(at, w, shade, w * 0.27));
      }
      join(rings, 8);
    } else {
      branchlet(
        root,
        u * (variant === 1 ? 2.97 : 2.42) + rnd() * 0.2 - 0.1,
        h * 0.32,
        variant === 0 ? 0.049 : variant === 1 ? 0.029 : 0.037,
        3,
      );
    }
  }
  return finish();
}

export function buildReefPlates(p: Palette, opts: { variant?: number } = {}) {
  const { join, finish } = garden();
  const phase = (opts.variant ?? 0) * 7;
  const stem = new THREE.Color(p.stem),
    body = new THREE.Color(p.branch),
    tip = new THREE.Color(p.tip);
  const lip = tip.clone().lerp(body, 0.42),
    core = stem.clone().lerp(body, 0.36);
  const stalk: Ring[] = [];
  for (let j = 0; j < 6; j++) {
    const y = -0.78 + j * 0.29;
    const root = new THREE.Vector3(0.095 * Math.sin(phase + j * 0.69), y - 0.078, -0.13);
    const center = new THREE.Vector3((j % 2 ? -1 : 1) * (0.29 + 0.13 * Math.sin(j + phase)), y, 0.13 * Math.cos(j * 2));
    const radius = 0.66 + 0.21 * Math.cos(j * 1.73 + phase);
    stalk.push(ring(root, 0.16 - 0.014 * j, core));
    join([ring(root, 0.095, stem), ring(center, 0.069, body)]);
    const section: [number, number, THREE.Color][] = [
      [0.001, -0.116, stem],
      [0.65, -0.052, core],
      [0.94, 0.038, body],
      [1, 0.09, tip],
      [0.982, 0.12, tip],
      [0.9, 0.086, lip],
      [0.83, 0.046, body],
      [0.63, 0.042, lip],
      [0.46, 0.007, body],
      [0.001, -0.04, core],
    ];
    join(
      section.map(([r, h, c]) => ring(center.clone().add(new THREE.Vector3(0, h, 0)), r * radius, c)),
      48,
      phase + j * 0.74,
    );
  }
  join(stalk);
  return finish();
}
