/** 甲壳、头足和浮游生物。动画只转动命名关节，附着的花纹和触须使用关节本地坐标。 */
import * as THREE from 'three';
import { mat, mesh, blob, taperedTube, limbSegment } from './base.ts';
import { tintHeight } from './finish.ts';

type Colors = { body?: number; belly?: number; fin?: number; stripe?: number };
type Size = {
  feature?: string;
  height?: number;
  tentacles?: number;
  wide?: number;
  scale?: number;
  whiskers?: boolean;
};
const cream = 0xffedbd;
const ink = 0x1c2341;
const tau = Math.PI * 2;

function joint(parent: THREE.Group, name: string, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}
function enamel(
  rx: number,
  ry: number,
  rz: number,
  low: THREE.ColorRepresentation,
  high: THREE.ColorRepresentation,
  x = 0,
  y = 0,
  z = 0,
) {
  const g = tintHeight(new THREE.SphereGeometry(1, 28, 18), low, high);
  const m = mesh(g, mat(0xffffff, 0.48, { vertexColors: true }), x, y, z);
  m.scale.set(rx, ry, rz);
  return m;
}
function eye(g: THREE.Group, x: number, y: number, z: number, r: number, side = 1) {
  g.add(blob(r * 1.2, r * 1.28, r * 0.59, mat(cream), x, y, z));
  g.add(blob(r, r * 1.065, r * 0.54, mat(ink, 0.38), x - 0.1 * r, y, z + side * r * 0.28));
  g.add(
    blob(
      r * 0.35,
      r * 0.34,
      r * 0.16,
      mat(0xf6ffff, 0.2, { emissive: 0xbde7ff, emissiveIntensity: 0.33 }),
      x - 0.38 * r,
      y + 0.37 * r,
      z + side * r * 0.765,
    ),
  );
  g.add(blob(r * 0.16, r * 0.15, r * 0.09, mat(0x67cde8), x + 0.15 * r, y - 0.4 * r, z + side * r * 0.76));
}
function arcSmile(g: THREE.Group, x: number, y: number, z: number, r: number, side = 1) {
  g.add(
    taperedTube(
      [
        [x - r, y, z],
        [x, y - r * 0.4, z + side * 0.007],
        [x + r, y + 0.005, z],
      ],
      (t) => r * (0.086 + 0.061 * Math.sin(t * Math.PI)),
      mat(ink),
      10,
      6,
    ),
  );
}

export function buildCrustacean(p: Colors, opts: Size = {}) {
  const g = new THREE.Group();
  const lobster = opts.whiskers,
    king = opts.feature === 'kingSpines';
  const shell = mat(p.body, 0.43),
    underside = mat(p.belly),
    red = mat(p.fin),
    tip = mat(cream, 0.45);
  const tint = p.stripe ?? 0xff9350;
  g.scale.setScalar((opts.wide ?? 1.6) / 1.6);
  if (lobster) {
    g.add(enamel(0.65, 0.344, 0.39, p.body!, tint, -0.34, 0.06), blob(0.526, 0.194, 0.295, underside, -0.33, -0.062));
    for (let j = 0; j < 5; j++) {
      const t = j / 4;
      const ring = enamel(
        0.206,
        0.309 - 0.119 * t,
        0.315 - 0.118 * t,
        p.fin!,
        j % 2 ? p.body! : tint,
        0.16 + 0.78 * t,
        0.062 - 0.32 * t * t,
      );
      ring.rotation.z = -0.66 * t;
      g.add(ring);
    }
    const fan = joint(g, 'tailfan', 0.996, -0.31);
    for (let j = -1; j < 2; j++) {
      const leaf = blob(0.284, 0.112, 0.08, j ? red : shell, 0.18 + j * 0.114, -0.173 + j * 0.134);
      leaf.rotation.z = -0.74 + j * 0.79;
      fan.add(leaf);
    }
  } else {
    // 螃蟹面对镜头横行。背甲、步足和钳尖分开成三层，步足在钳后收拢。
    g.add(enamel(0.726, 0.448, 0.437, p.body!, tint), blob(0.531, 0.235, 0.328, underside, 0, -0.169, 0.018));
    if (king) {
      for (let i = -4; i <= 4; i++) {
        const a = i * 0.294,
          x = Math.sin(a),
          y = Math.cos(a),
          l = i % 2 ? 0.18 : 0.272;
        g.add(
          taperedTube(
            [
              [0.69 * x, 0.416 * y, 0],
              [0.717 * x + l * x * 0.5, 0.439 * y + l * y * 0.56, 0],
              [0.736 * x + l * x, 0.459 * y + l * y, 0],
            ],
            (t) => 0.107 * (1 - t) ** 1.25,
            underside,
            9,
            9,
          ),
        );
      }
      g.add(blob(0.064, 0.059, 0.021, tip, 0, 0.152, 0.409));
    }
    arcSmile(g, 0, -0.054, 0.44, 0.104);
  }
  for (const side of [-1, 1]) {
    const s = side === 1 ? 'R' : 'L';
    const z = side * 0.289;
    if (lobster) {
      eye(g, -0.74, 0.154, z, 0.102, side);
      const whisker = joint(g, 'whisker' + s, -0.806, 0.205, z * 0.48);
      whisker.add(
        taperedTube(
          [
            [0.02, 0, 0],
            [-0.222, 0.336, 0.09 * side],
            [-0.712, 0.481 + 0.12 * side, 0.198 * side],
            [-1.177, 0.307 + 0.22 * side, 0.37 * side],
          ],
          (t) => 0.031 * (1 - 0.902 * t),
          red,
          24,
          7,
        ),
      );
      for (let i = 0; i < 4; i++)
        g.add(
          blob(
            0.034,
            0.028,
            0.018,
            tip,
            -0.466 + 0.124 * i,
            0.153 + 0.044 * Math.sin(i * 1.3),
            side * (0.359 - 0.012 * i),
          ),
        );
    } else {
      g.add(limbSegment([side * 0.257, 0.217, 0.148], [side * 0.287, 0.398, 0.226], 0.092, shell));
      eye(g, side * 0.282, 0.353, 0.238, 0.121);
      g.add(blob(0.103, 0.046, 0.022, mat(0xffb070), side * 0.372, 0.074, 0.372));
      for (let i = 0; i < 3; i++)
        g.add(blob(0.028, 0.026, 0.019, tip, side * (0.472 + 0.06 * i), 0.176 - 0.057 * i, 0.285 - 0.025 * i));
    }

    const claw = joint(g, 'claw' + s, lobster ? -0.554 : side * 0.512, -0.064, lobster ? z : 0.138);
    if (lobster) {
      claw.rotation.z = side * 0.177 + 0.435;
      claw.rotation.y = side * 0.26;
      claw.scale.setScalar(side > 0 ? 1.016 : 0.82);
    } else claw.scale.x = -side;
    claw.add(
      limbSegment([0, 0, 0], [-0.35, 0.015, 0.07], 0.107, red),
      limbSegment([-0.35, 0.015, 0.07], [-0.511, 0.296, 0.15], 0.094, shell),
    );
    const palm = joint(claw, '', -0.552, 0.332, 0.16);
    palm.rotation.z = lobster ? 1.132 : king ? -0.12 : 0.24;
    palm.add(enamel(0.256, 0.233, 0.187, p.body!, tint), blob(0.06, 0.024, 0.019, tip, 0.089, 0.054, 0.175));
    for (const d of [-1, 1]) {
      const h = d > 0 ? 0.39 : 0.32;
      palm.add(
        taperedTube(
          [
            [0.104 * d, 0.022, 0],
            [0.161 * d, 0.166, 0],
            [0.154 * d, h * 0.836, 0],
            [(king ? 0.044 : 0.092) * d, h, 0],
          ],
          (t) => 0.122 * (1 - t ** 1.61) + 0.003,
          d > 0 ? shell : red,
          15,
          10,
        ),
      );
    }
    for (let j = 0; j < 4; j++) {
      const step = joint(
        g,
        'walk' + s + j,
        lobster ? -0.45 + 0.244 * j : side * (0.181 + 0.089 * j),
        lobster ? -0.116 : -0.164,
        lobster ? side * 0.158 : 0.147 - 0.118 * j,
      );
      const reach = king ? 1.47 : 1;
      if (!lobster) step.scale.x = side;
      const dx = lobster ? 0.154 - 0.068 * j : (0.191 + j * 0.094) * reach,
        y = lobster ? -0.19 : -0.25 + 0.089 * j;
      const dz = lobster ? 0.194 * side : 0;
      step.add(limbSegment([0, 0, 0], [dx, y, dz], 0.057, red));
      const x1 = lobster ? dx - 0.178 : dx + 0.143 * reach;
      const path = [
        [dx, y, dz],
        [x1, -0.343 + 0.05 * j, dz],
        [x1 + (lobster ? -0.026 : 0.042), -0.483 - j * 0.003, dz],
        [x1 + (lobster ? -0.096 : -0.012), -0.538, dz],
      ];
      step.add(
        taperedTube(path, (t) => 0.067 * (1 - t * t) + 0.003, shell, 15, 8),
        blob(0.072, 0.066, 0.069, underside, dx, y, dz),
      );
    }
  }
  return g;
}

export function buildSeahorse(p: Colors, opts: Size = {}) {
  const g = new THREE.Group();
  const f = opts.feature,
    dwarf = f === 'dwarf',
    golden = f === 'golden',
    spiky = f === 'spiky',
    lined = f === 'lined';
  const deep = new THREE.Color(p.body).lerp(new THREE.Color(0x7c2838), 0.23);
  const body = mat(p.body),
    accent = mat(cream),
    coral = mat(golden ? 0xff6842 : (p.fin ?? 0xffbe4f));
  const low = dwarf ? -0.11 : -0.195;
  // 尾巴沿对数螺线从腹部收紧。躯干和第一圈共用一根渐细管，不在收尖处加球节。
  const pts = [
    [0.032, 0.115, 0],
    [0.019, low, 0],
    [0.157, -0.52, 0],
  ];
  for (let i = 0; i <= 29; i++) {
    const a = -Math.PI * 0.68 + i * 0.299,
      r = 0.274 * Math.exp(-i * 0.054);
    pts.push([0.44 + Math.cos(a) * r, -0.426 + Math.sin(a) * r, 0]);
  }
  const tail = taperedTube(pts, (t) => 0.162 * (1 - t) ** 1.23 + 0.006, body, 72, 12);
  g.add(tail);
  const tummy = enamel(0.254, dwarf ? 0.278 : 0.359, 0.227, deep, p.body!, 0, 0.001);
  tummy.rotation.z = 0.248;
  g.add(tummy);
  g.add(
    taperedTube(
      [
        [0.093, 0.021, 0],
        [0.109, 0.279, 0],
        [0.001, 0.477, 0],
        [-0.147, 0.504, 0],
      ],
      (t) => 0.146 - 0.018 * t,
      body,
      24,
      14,
    ),
  );
  const head = joint(g, 'head', -0.079, 0.477, 0);
  head.add(enamel(0.294, 0.245, 0.233, deep, p.body!, -0.059, 0.063));
  const len = dwarf ? 0.421 : 0.565;
  head.add(
    taperedTube(
      [
        [-0.236, 0.033, 0],
        [-0.365, -0.018, 0],
        [-len, -0.048, 0],
      ],
      (t) => 0.084 - 0.056 * Math.sin(Math.PI * t) * 0.44,
      body,
      16,
      12,
    ),
  );
  head.add(blob(0.037, 0.089, 0.088, coral, -len, -0.046));
  for (const side of [-1, 1]) {
    eye(head, -0.154, 0.088, side * 0.218, 0.084, side);
    head.add(blob(0.063, 0.027, 0.018, mat(0xff9475), -0.085, -0.023, side * 0.225));
    for (let i = 0; i < 3; i++)
      head.add(blob(0.022, 0.02, 0.01, accent, 0.003 + i * 0.052, 0.146 - 0.029 * i, side * (0.211 - i * 0.009)));
    for (let i = 0; i < 5; i++) {
      const y = 0.184 - 0.087 * i;
      const z = side * (0.228 * Math.sqrt(1 - (y / (dwarf ? 0.278 : 0.359)) ** 2));
      if (lined)
        g.add(
          taperedTube(
            [
              [-0.192, y + 0.014, z * 0.588],
              [-0.024, y - 0.011, z],
              [0.144, y + 0.014, z * 0.766],
            ],
            (t) => 0.018 * Math.sin(Math.PI * t),
            accent,
            12,
            6,
          ),
        );
      else g.add(blob(0.031, 0.03, 0.009, accent, -0.077 - 0.039 * Math.sin(i * 0.89), y, z * 0.9));
    }
  }
  const n = dwarf ? 2 : golden ? 5 : 3;
  for (let i = 0; i < n; i++) {
    const x = -0.11 + (i * 0.268) / (n - 1),
      height = dwarf ? 0.334 : 0.426 - 0.038 * Math.abs(i - (n - 1) / 2);
    head.add(
      taperedTube(
        [
          [x, 0.193, 0],
          [x + 0.028, 0.291, 0],
          [x + 0.095, height, 0],
        ],
        (t) => 0.07 * (1 - t ** 1.9) + 0.004,
        coral,
        12,
        8,
      ),
    );
    if (golden) head.add(blob(0.031, 0.031, 0.031, accent, x + 0.095, height));
  }
  if (spiky || f === 'crown')
    for (let j = 0; j < 6; j++) {
      const x = 0.15 + 0.06 * Math.sin(j * 0.62),
        y = 0.497 - j * 0.14;
      g.add(
        taperedTube(
          [
            [x - 0.056, y, 0],
            [x + 0.078, y + 0.016, 0],
            [x + (spiky ? 0.179 : 0.108), y + 0.034, 0],
          ],
          (t) => 0.068 * (1 - t),
          coral,
          10,
          8,
        ),
      );
    }
  const dorsal = joint(g, 'dorsal', 0.16, 0.152);
  for (let j = 0; j < 3; j++) {
    const fin = enamel(0.158, 0.059, 0.026, p.body!, cream, 0.132, 0.079 - j * 0.095);
    fin.rotation.z = 0.541 - 0.624 * j;
    dorsal.add(fin);
  }
  g.scale.setScalar(opts.scale ?? 1);
  return g;
}

export function buildCeph(p: Colors, opts: Size = {}) {
  const g = new THREE.Group();
  const squid = opts.feature === 'squidFins',
    vamp = opts.feature === 'cloak',
    n = opts.tentacles ?? 8;
  const mantle = joint(g, 'mantle', -0.24);
  const blush = mat(0xff9a81),
    spot = mat(cream),
    arm = mat(p.body, 0.46),
    shade = mat(p.fin, 0.46);
  const rx = squid ? 0.73 : 0.501,
    ry = squid ? 0.347 : 0.481,
    rz = 0.394;
  const body = enamel(rx, ry, rz, p.fin!, p.body!);
  // 乌贼的胴体向前收尖，鳍根跟随胴体呼吸。章鱼的头顶饱满，眼睛更低。
  if (squid) {
    const pos = body.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const k = 1 + pos.getX(i) * 0.47;
      pos.setY(i, pos.getY(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
    }
    body.geometry.computeVertexNormals();
  }
  mantle.add(body);
  for (const side of [-1, 1]) {
    eye(
      mantle,
      squid ? 0.217 : -0.206,
      squid ? -0.02 : -0.071,
      side * (squid ? 0.42 : 0.357),
      squid ? 0.102 : 0.125,
      side,
    );
    mantle.add(
      blob(0.075, 0.029, 0.018, blush, squid ? 0.246 : -0.157, squid ? -0.187 : -0.241, side * (squid ? 0.368 : 0.296)),
    );
    for (let j = 0; j < 5; j++) {
      const u = -0.421 + 0.189 * j,
        v = 0.568 + Math.cos(j * 2.5) * 0.08,
        r = 0.028 + (j % 2) * 0.011;
      const d = squid ? 1 + 0.47 * u : 1;
      mantle.add(blob(r, r * 0.92, r * 0.542, spot, u * rx, v * ry * d, side * rz * Math.sqrt(1 - u * u - v * v) * d));
    }
    if (squid || vamp) {
      const flap = joint(mantle, side < 0 ? 'finL' : 'finR', squid ? -0.442 : -0.15, side * (squid ? 0.096 : 0.351), 0);
      const lobe = enamel(squid ? 0.359 : 0.19, squid ? 0.143 : 0.1, 0.094, p.fin!, p.body!, -0.029, side * 0.093);
      lobe.rotation.z = 0.437 * side;
      flap.add(lobe);
    }
  }
  if (!squid) arcSmile(mantle, -0.347, -0.22, 0.212, 0.065);
  const bundle = joint(g, 'tentacles', -0.24 + 0.71 * rx, -ry * 0.37);
  const web = vamp ? mat(p.fin, 0.6, { side: THREE.DoubleSide }) : null;
  const paths: THREE.CatmullRomCurve3[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i * tau) / n,
      v = Math.cos(a),
      z = Math.sin(a),
      long = squid && (i === 0 || i === n / 2);
    const span = (long ? 1.409 : squid ? 0.854 : vamp ? 0.932 : 0.834) + 0.131 * Math.sin(i * 3.9);
    const pts = [
      [-0.12, 0.227 * v, z * 0.22],
      [0.19, 0.233 * v - 0.043, z * 0.238],
      [span * 0.67, 0.427 * v - 0.103, z * 0.38],
      [span * 0.925, v * 0.447 - 0.033 + 0.121 * Math.sin(i * 2.3), 0.431 * z],
      [span, 0.387 * v + 0.111 * Math.sin(i * 2.3) + 0.036, 0.459 * z],
    ];
    if (!squid && !vamp && i % 2 === 0)
      pts.push([span - 0.076, 0.411 * v + 0.124 * Math.sin(i * 2.3) + 0.074, 0.472 * z]);
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    paths.push(curve);
    const tentacle = taperedTube(
      pts,
      (t) => (long ? 0.058 : 0.084) * (1 - 0.92 * t) + (long ? 0.031 * Math.exp(-(((t - 0.924) / 0.066) ** 2)) : 0),
      i % 2 ? shade : arm,
      27,
      9,
    );
    bundle.add(tentacle);
    if (!squid && z > -0.01)
      for (let j = 0; j < 5; j++) {
        const t = 0.364 + 0.119 * j,
          pt = curve.getPointAt(t),
          r = 0.027 * (1 - t * 0.66);
        bundle.add(blob(r, r, r * 0.55, spot, pt.x, pt.y - 0.013, pt.z + 0.077 * (1 - 0.92 * t)));
      }
  }
  if (web)
    for (let i = 0; i < n; i++) {
      const v: number[] = [],
        ix: number[] = [];
      for (let k = 0; k <= 12; k++) {
        for (let j = 0; j <= 6; j++) {
          const t = (k / 12) * (0.789 - 0.183 * Math.sin((Math.PI * j) / 6));
          const p = paths[i].getPointAt(t).lerp(paths[(i + 1) % n].getPointAt(t), j / 6);
          v.push(p.x, p.y, p.z);
          const m = v.length / 3 - 1;
          if (j && k) ix.push(m - 8, m, m - 1, m - 8, m - 7, m);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      geo.setIndex(ix);
      geo.computeVertexNormals();
      bundle.add(mesh(geo, web));
    }
  g.scale.setScalar((opts.height ?? 0.9) / 0.9);
  return g;
}

export function buildJelly(p: Colors, opts: Size = {}) {
  const g = new THREE.Group(),
    bell = joint(g, 'bell'),
    t = joint(g, 'tentacles');
  const rim = mat(p.fin, 0.36),
    light = mat(0xffe6d8, 0.35, { emissive: 0xffacd8, emissiveIntensity: 0.37 });
  const dome = tintHeight(new THREE.SphereGeometry(1, 42, 21, 0, tau, 0, Math.PI * 0.52), 0xb58cec, p.body!);
  const glass = mesh(
    dome,
    mat(0xffffff, 0.32, {
      transparent: true,
      opacity: 0.81,
      vertexColors: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  glass.scale.set(0.604, 0.484, 0.604);
  bell.add(glass);
  bell.add(enamel(0.44, 0.18, 0.44, 0xcb81eb, 0xfcaacc, 0, 0.069));
  for (let i = 0; i < 18; i++) {
    const a = (i * tau) / 18,
      x = 0.559 * Math.cos(a),
      z = 0.559 * Math.sin(a);
    const scallop = blob(0.118, 0.067, 0.064, i % 2 ? rim : light, x, 0.007, z);
    scallop.rotation.y = Math.PI / 2 - a;
    bell.add(scallop);
    const v = 0.452 + 0.222 * Math.sin(i * 1.419),
      r = 0.61 * Math.sqrt(1 - v * v);
    bell.add(blob(0.034, 0.031, 0.034, light, r * Math.cos(a), v * 0.49, r * Math.sin(a)));
  }
  const n = opts.tentacles ?? 7;
  for (let i = 0; i < n; i++) {
    const a = (i * tau) / n,
      x = 0.45 * Math.cos(a),
      z = 0.45 * Math.sin(a),
      len = 0.66 + 0.29 * (1 + Math.sin(i * 6.81));
    const pts = Array.from({ length: 10 }, (_, j) => {
      const v = j / 9;
      return [
        x * (1 - v * 0.41) + 0.107 * Math.sin(v * 8 + i * 3) * v,
        0.036 - len * v,
        z + 0.104 * v * Math.cos(v * 5 + i),
      ];
    });
    t.add(taperedTube(pts, (v) => (0.033 + 0.017 * Math.sin(v * 11 + i)) * (1 - v * 0.89), i % 2 ? rim : light, 22, 8));
    t.add(blob(0.024, 0.03, 0.024, light, pts[9][0], pts[9][1], pts[9][2]));
  }
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.137;
    t.add(
      taperedTube(
        [
          [x, 0, 0],
          [x + 0.076, -0.278, 0.08],
          [x - 0.071, -0.526, 0.06],
          [x + 0.038, -0.77 - i * 0.062, 0],
        ],
        (u) => 0.08 * (1 - u ** 2),
        mat(i % 2 ? p.body : p.belly),
        25,
        10,
      ),
    );
  }
  return g;
}

export function buildAnomalocaris(p: Colors, opts: Size = {}) {
  const g = new THREE.Group(),
    body = joint(g, 'body'),
    tail = joint(g, 'tail', 0.472);
  const blue = mat(p.fin),
    gold = mat(p.belly),
    tip = mat(cream);
  for (let i = 0; i < 9; i++) {
    const t = i / 8,
      s = 1 - 0.64 * t * t,
      x = -0.748 + i * 0.204,
      y = 0.095 - 0.166 * t * t;
    const host = i < 6 ? body : tail,
      dx = x - host.position.x;
    host.add(
      enamel(0.246 * s, 0.266 * s, 0.311 * s, p.fin!, p.body!, dx, y),
      blob(0.136 * s, 0.071 * s, 0.213 * s, gold, dx, y + 0.178 * s),
    );
    for (const side of [-1, 1]) {
      const flap = enamel(
        0.223 * s,
        0.097 * s,
        0.095 * s,
        p.fin!,
        0x6adce1,
        dx + 0.044 * s,
        y - 0.151 * s,
        side * 0.242 * s,
      );
      flap.rotation.z = -0.719;
      host.add(flap);
    }
  }
  body.add(enamel(0.348, 0.286, 0.37, p.fin!, p.body!, -0.944, 0.078));
  for (const side of [-1, 1]) {
    eye(body, -1.117, 0.112, 0.326 * side, 0.125, side);
    for (let j = 0; j < 3; j++) body.add(blob(0.023, 0.021, 0.019, tip, -1.013 + j * 0.078, 0.228, 0.315 * side));
    const z = 0.196 * side;
    const pts = [
      [-1.087, -0.075, z],
      [-1.361, -0.123, z * 1.22],
      [-1.591, -0.282, z * 1.43],
      [-1.531, -0.504, z * 1.11],
      [-1.319, -0.587, z * 0.94],
    ];
    body.add(taperedTube(pts, (t) => 0.095 * (1 - 0.923 * t), gold, 28, 10));
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    for (let j = 0; j < 5; j++) {
      const t = 0.253 + j * 0.139,
        pt = curve.getPointAt(t),
        v = curve.getTangentAt(t);
      body.add(
        taperedTube(
          [pt.toArray(), [pt.x - 0.04 * v.y, pt.y + 0.047 * v.x, z * 1.21], [pt.x - 0.134 * v.y, pt.y + 0.13 * v.x, z]],
          (u) => 0.044 * (1 - u),
          tip,
          8,
          6,
        ),
      );
    }
  }
  for (let i = -1; i <= 1; i++) {
    const tip = blob(0.269, 0.082, 0.05, blue, 0.614, -0.057 + i * 0.124, i * 0.04);
    tip.rotation.z = 0.563 * i;
    tail.add(tip);
  }
  g.scale.setScalar(opts.scale ?? 1);
  return g;
}
