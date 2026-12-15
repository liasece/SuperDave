import * as THREE from 'three';

type Point = [number, number, number];

// 远礁与游戏中的可接触台面分开制作。每个礁群只提交一个网格，顶点色烘入水下散射和岩面背光。
export function buildReefRidge(_palette: unknown, opts: { variant?: number } = {}) {
  const variant = opts.variant ?? 0;
  let seed = 719 + variant * 3503;
  const roll = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const vertices: number[] = [],
    colors: number[] = [];
  const tones = new Map<string, THREE.Color>();
  const put = ([x, y, z]: Point, color: string) => {
    vertices.push(x / 100 - 4.8, 2.7 - y / 100, z / 100);
    if (!tones.has(color)) tones.set(color, new THREE.Color(color));
    const c = tones.get(color)!;
    colors.push(c.r, c.g, c.b);
  };
  function plane(a: Point, b: Point, c: Point, d: Point, top: string, bottom = top) {
    put(a, top);
    put(b, top);
    put(d, bottom);
    put(b, top);
    put(c, bottom);
    put(d, bottom);
  }
  function branch(x: number, y: number, z: number, h: number, angle: number, n: number, color: string) {
    const endX = x + Math.sin(angle) * h,
      endY = y - Math.cos(angle) * h;
    const w = h * 0.184;
    plane(
      [x - w, y, z],
      [x + w, y, z],
      [endX + w * 0.55, endY, z + 0.1],
      [endX - w * 0.55, endY, z + 0.1],
      color,
      n ? color : '#e4ebee',
    );
    if (n > 0) {
      branch(endX, endY, z + 0.1, h * 0.74, angle + 0.15 + roll() * 0.65, n - 1, color);
      branch(endX, endY, z + 0.1, h * 0.8, angle - 0.2 - roll() * 0.6, n - 1, color);
    }
  }
  function terrace(x: number, y: number, w: number, z: number) {
    const b = 9 + roll() * 8,
      radius = Math.min(32, w * 0.15);
    const points: Point[] = [
      [x + radius, y, z - 36],
      [x + w - radius, y, z - 36],
      [x + w, y + b, z - 12],
      [x + w - radius * 0.55, y + b * 1.7, z],
      [x + radius, y + b * 1.7 + roll() * 5, z],
      [x, y + b * 0.7, z - 14],
    ];
    // 岩沿的起伏与枝丫各自取样，主峰在更深处能留下透水的拱形轮廓。
    const lumps = 5 + Math.floor(roll() * 4);
    for (let i = 0; i < lumps; i++) {
      const cx = x + w * (0.16 + (0.68 * i) / (lumps - 1)),
        cy = y + b * 0.85;
      const r = 0.12 * w * (0.54 + 0.82 * roll()),
        h = r * (0.4 + 0.93 * roll());
      const c: Point = [cx, cy - h * 0.36, z - 21];
      const ring: Point[] = [];
      for (let q = 0; q < 9; q++) {
        const a = (Math.PI * 2 * q) / 9;
        ring.push([cx + r * Math.cos(a), cy - h * Math.sin(a), z - 25]);
      }
      for (let q = 0; q < 9; q++) {
        const edge = q < 4 ? '#b4ecea' : '#547dac';
        put(ring[q], edge);
        put(ring[(q + 1) % 9], edge);
        put(c, '#5b98b7');
      }
    }
    const sand = y < 250 ? '#cdf3e9' : '#a1d9e7';
    const rim = points.map(([px, py, pz]): Point => [px, py + 6 + roll() * 6, pz]);
    const foot = points.map(([px, , pz]): Point => [px, 561, pz]);
    for (let j = 0; j < 6; j++) {
      const k = (j + 1) % 6;
      put(points[j], sand);
      put(points[k], sand);
      put([x + w * 0.5, y + b, z - 17], sand);
      plane(points[j], points[k], rim[k], rim[j], j === 2 ? '#73a9ca' : '#b4dce0');
      const face = ['#214876', '#1c4580', '#254075', '#4677a7', '#5f9dbb', '#3b79ae'][j];
      plane(rim[j], rim[k], foot[k], foot[j], face, '#122655');
    }
    // 阴面的竖向节理与偶尔探出岩壁的桌状珊瑚。
    const right = rim[3][0],
      left = rim[4][0],
      mid = left + (right - left) * (0.4 + 0.42 * roll());
    plane(
      [mid, rim[4][1], z + 0.1],
      [right, rim[3][1], z + 0.1],
      [right, 548, z + 0.1],
      [mid - 18, 548, z + 0.1],
      '#31558a',
      '#162654',
    );
    plane(
      [left, rim[4][1], z + 0.2],
      [mid, rim[4][1], z + 0.2],
      [mid - 24, y + b * 3 + 17, z + 0.2],
      [left, y + b * 5 + 24, z + 0.2],
      '#659abc',
      '#4487a8',
    );
    if (roll() > 0.2) {
      for (let i = 0; i < 3; i++) {
        const cx = x + 9 + roll() * 8,
          cy = y + 60 + i * 14,
          r = 14 + roll() * 22;
        plane(
          [cx - r, cy, z + 2],
          [cx + r, cy, z + 2],
          [cx + r * 0.7, cy + 6, z + 2],
          [cx - r * 0.6, cy + 6, z + 2],
          '#b7bbef',
          '#555da2',
        );
      }
    }
    for (let i = 0; i < 4; i++) {
      const cx = x + w * (0.12 + roll() * 0.76),
        h = 9 + roll() * 18;
      const color = ['#7778ba', '#6ec8d4', '#cc8ebb', '#4870a4'][Math.floor(roll() * 4)];
      for (let j = -2; j <= 2; j++) branch(cx, y + b, z - 3, h * (0.6 + 0.5 * roll()), j * 0.33, 2, color);
    }
  }
  // 三组轮廓分别构成斜坡、双塔和中央隆起的环礁。
  const clusters = [
    [
      [45, 83, 220],
      [213, 170, 182],
      [30, 234, 256],
      [355, 254, 165],
      [475, 304, 183],
      [250, 348, 237],
      [596, 378, 240],
      [770, 464, 158],
    ],
    [
      [91, 154, 155],
      [644, 76, 163],
      [24, 239, 201],
      [685, 169, 221],
      [550, 231, 171],
      [191, 318, 225],
      [411, 375, 260],
      [620, 439, 310],
    ],
    [
      [425, 86, 205],
      [230, 149, 275],
      [602, 208, 191],
      [390, 229, 237],
      [91, 286, 284],
      [480, 320, 287],
      [745, 370, 185],
      [226, 407, 300],
      [22, 470, 320],
    ],
  ];
  clusters[variant].forEach(([x, y, w], index) => terrace(x, y, w, index * 48 - 200));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  return group;
}
