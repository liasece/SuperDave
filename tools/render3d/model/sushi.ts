import * as THREE from 'three';
import { blob, finFan, latheMesh, mat, mesh, taperedTube } from './base.ts';
import { softBox, tintHeight } from './finish.ts';

/**
 * 沿鱼肉长度扫过一圈圆角切面。切面向两端下垂，白色脂线沿斜切方向
 * 穿过背面、侧缘和底部，鱼片抬起时纹路始终留在肉上。
 */
function fillet(color: number) {
  const flesh = new THREE.Color(color),
    fat = new THREE.Color(0xffead4);
  const outline = [
    [-0.27, 0.008],
    [-0.29, 0.078],
    [-0.25, 0.128],
    [-0.12, 0.154],
    [0.09, 0.158],
    [0.247, 0.138],
    [0.29, 0.094],
    [0.289, 0.025],
    [0.25, -0.009],
    [0, -0.026],
    [-0.25, -0.009],
    [-0.27, 0.008],
  ];
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const stops = [
    [-1, 0],
    [-0.96, 0],
    [-0.84, 0],
  ];
  for (const u of [-0.71, -0.38, -0.05, 0.28, 0.61]) {
    stops.push([u - 0.052, 0], [u - 0.022, 1], [u + 0.019, 0.94], [u + 0.055, 0]);
  }
  stops.push([0.82, 0], [0.96, 0], [1, 0]);
  const n = outline.length;
  for (const [u, cream] of stops) {
    const tip = Math.abs(u);
    for (let i = 0; i < n; i++) {
      const [z, y] = outline[i];
      const t = u + (z * 0.47 - y * 0.53) * (1 - u * u);
      const r = tip > 0.99 ? 0.002 : (1 - t * t * 0.19) * (tip > 0.95 ? 0.85 : 1);
      const k = positions.length / 3;
      positions.push(0.67 * t, 0.062 + (y - 0.06) * r - 0.155 * t * t, z * r);
      const c = flesh
        .clone()
        .lerp(fat, cream * 0.78)
        .multiplyScalar(0.7 + 2.9 * y);
      colors.push(c.r, c.g, c.b);
      if (i && k >= n) indices.push(k - n - 1, k - n, k, k - n - 1, k, k - 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return mesh(geo, mat(0xffffff, 0.36, { vertexColors: true, flatShading: false, side: THREE.DoubleSide }));
}

function riceBed(g: THREE.Group, rice: THREE.Material) {
  const base = softBox(1.04, 0.4, 0.53, rice, 0, 0.195, 0, 0.182);
  g.add(base);
  const grain = mat(0xfff7df, 0.67);
  for (let i = 0; i < 18; i++) {
    const x = ((i % 9) - 4) * 0.102 + (i < 9 ? 0.02 : -0.02);
    const y = (i < 9 ? 0.132 : 0.235) + Math.sin(i * 17) * 0.025;
    const z = 0.255 - Math.max(0, Math.abs(x) - 0.29) * 0.38;
    const piece = blob(0.058, 0.029, 0.021, grain, x, y, z);
    piece.rotation.z = Math.sin(i * 7) * 0.55;
    g.add(piece);
  }
}

function rolls(g: THREE.Group, color: number, rice: THREE.Material) {
  const nori = mat(0x173d42, 0.38);
  const fillings = [mat(color, 0.36), mat(0x90cd49), mat(0xffce4c), mat(0xe15a53)];
  for (let i = 0; i < 2; i++) {
    const roll = new THREE.Group();
    roll.name = 'makiRoll' + i;
    roll.position.set(i ? 0.337 : -0.337, 0.33, i ? -0.033 : 0.033);
    roll.rotation.set(-0.12, i ? -0.19 : 0.1, i ? -0.44 : 0.1);
    for (const [r, depth, m] of [
      [0.331, 0.52, nori],
      [0.275, 0.53, rice],
    ] as const) {
      const cylinder = mesh(new THREE.CylinderGeometry(r, r, depth, 32), m);
      cylinder.rotation.x = Math.PI / 2;
      roll.add(cylinder);
    }
    for (const side of [-1, 1]) {
      roll.add(mesh(new THREE.TorusGeometry(0.303, 0.028, 8, 28), nori, 0, 0, side * 0.253));
    }
    for (let k = 0; k < 4; k++) {
      const bite = softBox(0.14, 0.139, 0.556, fillings[k], ((k % 2) - 0.5) * 0.131, (k < 2 ? 1 : -1) * 0.064, 0, 0.04);
      roll.add(bite);
    }
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6;
      const grain = blob(0.043, 0.021, 0.012, rice, 0.217 * Math.cos(a), 0.217 * Math.sin(a), 0.269);
      grain.rotation.z = a + 0.98;
      roll.add(grain);
    }
    g.add(roll);
  }
}

function sashimi(g: THREE.Group, color: number) {
  const plate = latheMesh(
    [
      [0, 0],
      [0.46, 0],
      [0.73, 0.072],
      [0.74, 0.1],
      [0.7, 0.11],
      [0.52, 0.064],
      [0, 0.063],
    ],
    mat(0xffffff, 0.32, { vertexColors: true }),
    40,
  );
  tintHeight(plate.geometry, 0x105d7f, 0xb6f6e9);
  plate.scale.z = 0.74;
  g.add(plate);
  for (let i = -1; i <= 1; i++) {
    const leaf = finFan(0.59, 0.54, 0.016, mat(i ? 0x3baf77 : 0x8ac646), -0.18, 0.07, -0.16, 1.76 + i * 0.65, 'round');
    leaf.rotation.x = -0.59;
    g.add(leaf);
  }
  for (let i = 0; i < 3; i++) {
    const slice = fillet(i === 1 ? 0xf75b60 : color);
    slice.name = 'slice' + i;
    slice.scale.set(0.68, 1.15, 0.52);
    slice.position.set(-0.11 + i * 0.105, 0.276 - i * 0.048, -0.205 + i * 0.21);
    slice.rotation.set(0.39, -0.22, -0.13 + i * 0.105);
    g.add(slice);
  }
  const wasabi = mat(0xb1ce46);
  g.add(blob(0.095, 0.072, 0.086, wasabi, -0.465, 0.143, 0.222));
  g.add(blob(0.06, 0.05, 0.05, wasabi, -0.475, 0.19, 0.222));
}

function shrimpAndRoe(parent: THREE.Mesh) {
  const prawn = new THREE.Group();
  prawn.name = 'shrimp';
  prawn.position.set(0.04, 0.15, 0.025);
  const shell = mat(0xff6932, 0.4),
    stripe = mat(0xffdfb8, 0.4);
  for (let i = 0; i < 7; i++) {
    const a = i / 6,
      r = 0.115 - 0.062 * a;
    const segment = blob(
      r * 0.88,
      r,
      r * 1.47,
      i % 2 ? stripe : shell,
      i * 0.084,
      0.05 + 0.075 * Math.sin(Math.PI * a),
      0,
    );
    segment.rotation.z = 0.35 - a * 0.76;
    prawn.add(segment);
  }
  for (const a of [0.28, 1.05]) prawn.add(finFan(0.235, 0.215, 0.037, shell, 0.49, 0.055, 0, a, 'round'));
  parent.add(prawn);
  const amber = mat(0xff8228, 0.28),
    coral = mat(0xff4934, 0.32),
    shine = mat(0xfff9cd, 0.33);
  for (const [x, y, z] of [
    [-0.43, 0.145, -0.024],
    [-0.29, 0.2, -0.035],
    [-0.16, 0.215, -0.013],
    [-0.32, 0.197, 0.115],
    [-0.22, 0.31, 0.034],
  ]) {
    parent.add(blob(0.083, 0.082, 0.084, x < -0.27 ? amber : coral, x, y, z));
    parent.add(blob(0.023, 0.014, 0.012, shine, x - 0.031, y + 0.051, z + 0.057));
  }
  parent.add(
    taperedTube(
      [
        [-0.4, 0.155, -0.07],
        [-0.42, 0.29, -0.1],
        [-0.53, 0.36, -0.1],
      ],
      (t) => 0.046 * (1 - t),
      mat(0x79c64e),
      8,
      6,
    ),
  );
}

export function buildSushi(type: string, p: { fish?: number; rice?: number } = {}) {
  const g = new THREE.Group();
  const color = p.fish ?? 0xff6a48,
    rice = mat(p.rice ?? 0xffefd4, 0.78, { flatShading: false });
  if (type === 'maki') rolls(g, color, rice);
  else if (type === 'sashimi') sashimi(g, color);
  else {
    riceBed(g, rice);
    const top = fillet(color);
    top.name = 'topSlice';
    top.position.y = 0.362;
    top.rotation.y = -0.12;
    if (type === 'deluxe') shrimpAndRoe(top);
    g.add(top);
  }
  return g;
}
