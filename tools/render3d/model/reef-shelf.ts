import * as THREE from 'three';

/**
 * 礁体在固定相机内占满 9.6 × 5.4。每块岩石由相邻种子的垂直平分面切出，
 * 共用边界可以封住石缝，向内收一圈形成受光的棱和背光的凹槽。
 * 沙顶的投影中线是碰撞面，左右保留完整宽度供种植和放置宝箱。
 *
 * 横向砂岩层用按层着色的各向异性 Voronoi 单元拼接。侧光、倒角和檐下阴影
 * 在顶点色中表达，这样拼接成大型台阶时仍然只需一个网格和一种材质。
 */
type Point = [number, number];
type Polygon = Point[];

function clip(poly: Polygon, a: Point, b: Point, vertical: number): Polygon {
  const nx = b[0] - a[0],
    ny = (b[1] - a[1]) * vertical;
  const d = ((a[0] + b[0]) * nx + (a[1] + b[1]) * ny) / 2;
  const dist = ([x, y]: Point) => x * nx + y * ny - d;
  const out: Polygon = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length];
    const u = dist(p),
      v = dist(q);
    if (u <= 0) out.push(p);
    if (u <= 0 !== v <= 0) out.push([p[0] + ((q[0] - p[0]) * u) / (u - v), p[1] + ((q[1] - p[1]) * u) / (u - v)]);
  }
  return out;
}

/** Andrew 凸包。轮廓必须是凸多边形，半平面裁剪才不会拉出废边。 */
function hull(pts: Point[]): Polygon {
  const s = pts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Polygon = [];
  for (const p of s) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Polygon = [];
  for (let i = s.length - 1; i >= 0; i--) {
    const p = s[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function buildReefShelf(
  p: { stone: string[]; sand: string; moss: string },
  opts: { seed: number; ledge: boolean },
) {
  const root = new THREE.Group();
  let seed = opts.seed >>> 0;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  }
  // 装饰件走独立随机流：调整点缀密度不会挪动岩体分面。
  let dseed = (opts.seed ^ 0x27d4eb2f) >>> 0;
  function drandom() {
    dseed = (Math.imul(dseed, 1664525) + 1013904223) >>> 0;
    return dseed / 0x100000000;
  }
  const positions: number[] = [],
    colors: number[] = [];
  type Vertex = [number, number, number];
  const point = (v: Point, z: number): Vertex => [v[0], v[1], z];
  // 同一块岩石的顶面能接到水色反光，底部逐渐偏蓝。深浅变化留在顶点色中。
  const caustic = new THREE.Color(p.moss).lerp(new THREE.Color(0x68e5df), 0.46);
  const shadow = new THREE.Color(0x232751);
  const shaded = new THREE.Color();
  function face(c: THREE.Color, ...v: Vertex[]) {
    for (let i = 2; i < v.length; i++) {
      for (const [x, y, z] of [v[0], v[i - 1], v[i]]) {
        positions.push((x - 300) * 0.016, (169 - y) * 0.016, z * 0.016);
        if (z <= 49) {
          const t = Math.min(1, Math.max(0, y / 338));
          shaded
            .copy(c)
            .lerp(caustic, 0.28 * (1 - t) ** 4)
            .lerp(shadow, t * 0.54);
          colors.push(shaded.r, shaded.g, shaded.b);
        } else colors.push(c.r, c.g, c.b);
      }
    }
  }
  const color = (value: string, f = 1) => new THREE.Color(value).multiplyScalar(f);
  const sand = color(p.sand);
  const moss = color(p.moss);
  const dark = color(p.stone[0], 0.48);
  // 结壳、海绵、石灰岩都从本变体的调色板派生，不引入与该变体无关的色相。
  const crust = color(p.stone[2]).lerp(moss, 0.35);
  const sponge = sand.clone().offsetHSL(-0.05, 0.3, -0.24);
  const lime = color(p.stone[3]).lerp(sand, 0.18);
  const height = opts.ledge ? 2.25 : 1.1;

  /* 灯向近似：模型用无光照材质，场景灯照不到，所以明暗只能在建模端按面法线折算。
   * 关键光在右上后方、补光在左前，和离线渲染页的灯位一致。 */
  const KEY = new THREE.Vector3(3.5, 5, 4).normalize();
  const RIM = new THREE.Vector3(-5, 2, -4).normalize();
  const FILL = new THREE.Vector3(-2, -1, 5).normalize();
  function litOf(nx: number, ny: number, nz: number) {
    const wy = -ny; // 模型 y 向下、世界 y 向上
    const key = Math.max(0, nx * KEY.x + wy * KEY.y + nz * KEY.z);
    const rim = Math.max(0, nx * RIM.x + wy * RIM.y + nz * RIM.z);
    const fill = Math.max(0, nx * FILL.x + wy * FILL.y + nz * FILL.z);
    return key * 0.72 + rim * 0.26 + fill * 0.34 + (0.5 + 0.5 * wy) * 0.22;
  }
  const litFront = litOf(0, 0, 1);
  function shadeOf(nx: number, ny: number, nz: number) {
    const s = 1 + (litOf(nx, ny, nz) - litFront) * 0.95;
    return s < 0.55 ? 0.55 : s > 1.5 ? 1.5 : s;
  }

  // 轮廓：上沿满宽不动（沙顶投影中线是碰撞面），侧壁带折角与肩部，底缘由凸包收成缓弧。
  const tilt = (random() - 0.5) * 48;
  const shoulder = 0.42 + random() * 0.18;
  const prof: Point[] = [
    [6, 12],
    [594, 12],
  ];
  const steps = 4 + Math.floor(random() * 3);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    prof.push([594 - t * 64 * shoulder - tilt * t * 0.5 + (random() - 0.5) * 18, 12 + t * 262]);
  }
  for (let i = 0; i <= steps; i++) {
    const t = 1 - i / steps;
    prof.push([6 + t * 24 + tilt * t * 0.5 + (random() - 0.5) * 18, 12 + t * 258]);
  }
  prof.push(
    [446 + random() * 70, 326 + random() * 12],
    [286 + random() * 90, 334 + random() * 12],
    [150 + random() * 70, 324 + random() * 14],
  );
  const outline = hull(prof);

  // 横桥的投影本身很扁，减少层数，保持石块在不同宽高比下的体量。
  const seeds: Point[] = [];
  const rows = opts.ledge ? 3 : 5;
  for (let row = 0; row < rows; row++) {
    const count = opts.ledge ? 5 : 3 + Math.floor(random() * 2);
    for (let i = 0; i < count; i++) {
      seeds.push([((i + 0.17 + random() * 0.66) * 600) / count, ((row + 0.18 + random() * 0.64) * 338) / rows]);
    }
  }
  type Cell = { cx: number; cy: number; z: number; inner: Vertex[] };
  const cells: Cell[] = [];
  for (const a of seeds) {
    let poly = outline;
    for (const b of seeds) if (a !== b && poly.length) poly = clip(poly, a, b, opts.ledge ? 1.4 : 4.6);
    if (poly.length < 3) continue;
    const cx = poly.reduce((s, v) => s + v[0], 0) / poly.length;
    const cy = poly.reduce((s, v) => s + v[1], 0) / poly.length;
    const z = 18 + random() * 24;
    const insetX = 0.78 + random() * 0.11,
      insetY = 0.66 + random() * 0.16;
    const inner = poly.map(([x, y]): Vertex => [cx + (x - cx) * insetX, cy + (y - cy) * insetY, z]);
    const layer = Math.min(rows - 1, Math.floor((a[1] * rows) / 338));
    const shade = (1.32 - 0.0032 * cy) * (0.82 + 0.18 * Math.sin(cx * 0.017 + cy * 0.012)) * (0.82 + z * 0.008);
    const base = color(p.stone[(layer * 3 + opts.seed) % p.stone.length], shade);
    cells.push({ cx, cy, z, inner });
    for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length;
      const l = point(poly[i], -8),
        r = point(poly[j], -8);
      const m = inner[i],
        n = inner[j];
      const dx = r[0] - l[0],
        dy = r[1] - l[1];
      const len = Math.hypot(dx, dy) || 1;
      // 外法线取远离岩块形心的一侧，倒角面因此朝向外侧并偏向相机。
      let ox = dy / len,
        oy = -dx / len;
      const mx = (l[0] + r[0]) / 2,
        my = (l[1] + r[1]) / 2;
      if (ox * (mx - cx) + oy * (my - cy) < 0) {
        ox = -ox;
        oy = -oy;
      }
      const dz = (m[2] + n[2]) / 2 + 8;
      const inset = Math.hypot((m[0] + n[0]) / 2 - mx, (m[1] + n[1]) / 2 - my);
      const nb = new THREE.Vector3(ox * dz, oy * dz, inset).normalize();
      const sb = shadeOf(nb.x, nb.y, nb.z);
      const rim = base.clone().multiplyScalar(sb * (oy < -0.2 ? 1.23 : 0.79));
      face(rim, l, r, n, m);
      face(dark, l, r, [r[0], r[1], -66], [l[0], l[1], -66]);
      // 受光的棱：断面边缘补一道亮边，让块面之间不糊在一起。
      if (facingEdge(ox, oy) > 0.35 && Math.abs(dx) > 30) {
        face(base.clone().multiplyScalar(Math.min(1.55, sb * 1.5)), m, n, [
          m[0] + dx * 0.22,
          m[1] + dy * 0.22 + 3,
          z + 7,
        ]);
      }
    }
    face(base, ...inner);
    // 薄层内的色带顺着同一个沉积方向，和倒角共同交代深浅。
    for (let k = 0; k < 3; k++) {
      const w = 12 + random() * 29,
        y = cy + (random() - 0.5) * 15,
        x = cx - 32 + random() * 34;
      face(
        base.clone().multiplyScalar(0.78 + random() * 0.4),
        [x, y, z + 0.2],
        [x + w, y - 2, z + 0.2],
        [x + w - 7, y + 3, z + 0.2],
        [x + 4, y + 4, z + 0.2],
      );
    }
    // 小孔与矿斑沿岩理聚集，避免均匀噪点盖掉大块的明暗关系。
    for (let i = 0; i < 5; i++) {
      const x = cx + (random() - 0.5) * 36,
        y = cy + (random() - 0.5) * 16,
        s = 1 + random() * 3;
      face(
        i % 3 === 0 ? moss.clone().multiplyScalar(shade) : dark,
        [x - s, y, z + 8],
        [x, y - s * 0.7, z + 8],
        [x + s * 1.3, y, z + 8],
        [x + s * 0.4, y + s * 0.7, z + 8],
      );
    }
  }
  face(dark, ...outline.map((v) => point(v, -66)));

  /* 岩脚碎屑裙：下缘原本是一条平线，碎块裙把底部轮廓打散，
   * 顺带把底部的透明缺口收窄。 */
  const skirt = outline.filter((v) => v[1] > 236);
  for (let i = 0; i + 1 < skirt.length; i++) {
    const a = skirt[i],
      b = skirt[i + 1];
    if (b[0] - a[0] > 150) continue;
    const da = 8 + random() * 16,
      db = 8 + random() * 16;
    const ca = color(p.stone[Math.floor(random() * p.stone.length)], 0.52);
    const cb = color(p.stone[Math.floor(random() * p.stone.length)], 0.42);
    face(ca.multiplyScalar(0.9), point(a, -6), point(b, -6), [b[0], b[1] + db, -10], [a[0], a[1] + da, -10]);
    face(cb, point(a, -10), [a[0], a[1] + da, -10], [a[0] + 2, a[1] + da + 2, -12], [a[0] - 2, a[1] + da - 2, -12]);
  }
  // 碎石沿下缘线段生长，缩窄的岩脚之外不能出现悬空孤块。
  for (let i = 0; i < 7 && skirt.length > 1; i++) {
    const j = Math.floor(random() * (skirt.length - 1));
    const a = skirt[j],
      b = skirt[j + 1];
    const f = random(),
      s = 7 + random() * 11;
    const x = a[0] + (b[0] - a[0]) * f;
    const y = a[1] + (b[1] - a[1]) * f - 2;
    const c = color(p.stone[Math.floor(random() * p.stone.length)], 0.46 + random() * 0.16);
    const ring: Vertex[] = [];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + random() * 0.5;
      const rr = s * (0.6 + random() * 0.55);
      ring.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.62, -14]);
    }
    face(c, ...ring);
  }

  /* 壁面点缀：局部生长的珊瑚礁石灰岩结壳、低矮海绵与海草。
   * 数量压得很低，只在几处成簇生长，不抢主形体。 */
  const clusters = 3 + Math.floor(drandom() * 2);
  for (let ci = 0; ci < clusters; ci++) {
    const seedCell = cells[Math.floor(drandom() * cells.length)];
    if (!seedCell) continue;
    const near = cells.filter((c) => Math.abs(c.cx - seedCell.cx) < 150 && Math.abs(c.cy - seedCell.cy) < 120);
    const blobs = 4 + Math.floor(drandom() * 6);
    for (let bi = 0; bi < blobs; bi++) {
      const host = near[Math.floor(drandom() * near.length)] ?? seedCell;
      const r = 2 + drandom() * 3;
      const edge = host.inner[Math.floor(drandom() * host.inner.length)];
      const f = 0.15 + drandom() * 0.55;
      const ox = host.cx + (edge[0] - host.cx) * f;
      const oy = host.cy + (edge[1] - host.cy) * f;
      const z = host.z + 7;
      const kind = drandom();
      const c =
        kind < 0.46
          ? lime.clone().multiplyScalar(0.92 + drandom() * 0.22)
          : kind < 0.78
            ? crust.clone().multiplyScalar(0.88 + drandom() * 0.3)
            : moss.clone().multiplyScalar(0.9 + drandom() * 0.3);
      const ring: Vertex[] = [];
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const rr = r * (0.62 + drandom() * 0.6);
        ring.push([ox + Math.cos(a) * rr, oy + Math.sin(a) * rr * 0.82, z]);
      }
      face(c, ring[0], ring[1], ring[2], ring[3], ring[4], ring[5], ring[6]);
      // 结壳下缘压一道暗边，凸起感来自这一道边。
      face(dark.clone().multiplyScalar(1.1), ring[6], ring[0], [ox - r * 0.5, oy - r * 0.62, z - 3]);
      if (kind >= 0.78 && kind < 0.9) {
        // 海绵：带出水孔的小囊
        face(
          sponge.clone().multiplyScalar(0.85 + drandom() * 0.3),
          [ox - r * 0.42, oy - r * 0.2, z + 1],
          [ox, oy - r * 0.5, z + 1],
          [ox + r * 0.42, oy - r * 0.2, z + 1],
          [ox + r * 0.3, oy + r * 0.3, z + 1],
          [ox, oy + r * 0.46, z + 1],
          [ox - r * 0.3, oy + r * 0.3, z + 1],
        );
        face(
          dark,
          [ox - r * 0.16, oy - r * 0.14, z + 2],
          [ox + r * 0.16, oy - r * 0.14, z + 2],
          [ox + r * 0.12, oy + r * 0.2, z + 2],
          [ox - r * 0.12, oy + r * 0.2, z + 2],
        );
      }
    }
  }
  // 海葡萄从沙沿下面的岩缝垂落。轮廓留在原平台内，不能伸进游泳区域。
  function oval(x: number, y: number, z: number, rx: number, ry: number, c: THREE.Color, tilt = 0) {
    const ring: Vertex[] = [];
    for (let i = 0; i < 9; i++) {
      const a = (i * Math.PI * 2) / 9;
      ring.push([x + rx * Math.cos(a) + tilt * Math.sin(a), y + ry * Math.sin(a), z]);
    }
    face(c, ...ring);
  }
  const green = moss.clone().lerp(new THREE.Color(0x0f7792), 0.69);
  const fresh = moss.clone().lerp(new THREE.Color(0x48ebca), 0.69);
  const coral = new THREE.Color(opts.seed % 2 ? 0xe07586 : 0x9370cb);
  for (let j = 0; j < 4; j++) {
    const origin = 54 + j * 139 + drandom() * 56;
    for (let i = -2; i <= 2; i++) {
      const x = origin + i * 12,
        y = height * 16;
      const n = Math.floor(3 + drandom() * 5 - Math.abs(i));
      const drift = (drandom() - 0.5) * 6;
      let last = x;
      for (let k = 1; k <= n; k++) {
        const cx = x + Math.sin(k * 0.83) * 4 + k * drift,
          cy = y + k * 9;
        face(green, [last - 2, cy - 9, 57], [last + 2, cy - 9, 57], [cx + 1, cy, 57], [cx - 1, cy, 57]);
        const d = k % 2 ? -1 : 1;
        const tone = green.clone().lerp(fresh, (k / n) * 0.86);
        oval(cx + d * 3, cy, 59, 4.1, 6.6, tone, d * 3.6);
        oval(cx + d * 3, cy - 2, 60, 2.9, 3.2, tone.clone().lerp(sand, 0.27), d * 1.8);
        last = cx;
      }
    }
    // 小簇海绵长在背光的岩缝上，错开高度以免形成第二条整齐的台阶。
    const cx = origin + 38,
      cy = 89 + drandom() * 94;
    for (let i = 0; i < 3; i++) {
      const x = cx + i * 10,
        y = cy + 5 * Math.cos(i),
        h = 9 + drandom() * 14,
        dx = (i - 1) * 5;
      face(coral, [x - 4, y, 53], [x - 6 + dx, y - h, 53], [x + 6 + dx, y - h, 53], [x + 4, y, 53]);
      oval(x + dx, y - h, 54, 6.9, 4.3, coral.clone().lerp(sand, 0.45));
      oval(x + dx, y - h, 55, 4.1, 2.5, coral.clone().lerp(dark, 0.8));
    }
  }

  /* 沙层：沿台沿走一圈。上沿是碰撞面，位置与旧模型一致，
   * 只把随机抖动换成低频波纹，边缘加湿沙线与零星小石。 */
  const slices: Vertex[][] = [];
  for (let i = 0; i <= 32; i++) {
    const x = (i * 600) / 32;
    const rim = height * (13 + Math.sin(i * 0.55) * 1.7 + Math.sin(i * 0.21) * 1.1 + (random() - 0.5) * 1.2);
    const foot = rim + height * (4 + random() * 4);
    slices.push([
      [x, random() * 3, -82],
      [x, rim, 56],
      [x, foot, 51],
      [x, foot + height * (4 + random() * 8), 50],
      [x, foot + height * (6 + random() * 12), -66],
    ]);
  }
  for (let i = 1; i < slices.length; i++) {
    const l = slices[i - 1],
      r = slices[i];
    const bands = [
      sand.clone().multiplyScalar(0.94 + random() * 0.1),
      sand.clone().multiplyScalar(0.56 + random() * 0.22),
      moss
        .clone()
        .lerp(dark, 0.47)
        .multiplyScalar(0.85 + random() * 0.22),
      dark,
    ];
    for (let j = 0; j < bands.length; j++) face(bands[j], l[j], r[j], r[j + 1], l[j + 1]);
    if (i === 1 || i === 32) face(moss, ...(i === 1 ? l : r));
    // 台沿下缘的湿沙暗线与零星小石，避免沙沿是一条干净的直线。
    if (random() < 0.72) {
      const wy = l[1][1] - 1.5,
        wy2 = r[1][1] - 1.5;
      face(
        sand.clone().multiplyScalar(0.5 + random() * 0.16),
        [l[0][0], wy, 58],
        [r[0][0], wy2, 58],
        [r[0][0], wy2 - 1.6, 57],
        [l[0][0], wy - 1.6, 57],
      );
    }
    if (random() < 0.5) {
      const x = l[0][0] + random() * 15,
        y = (3 + random() * 7) * height;
      face(
        sand.clone().multiplyScalar(0.4 + random() * 0.9),
        [x, y, 57],
        [x + 2 + random() * 4, y, 57],
        [x + 1, y + 2 * height, 57],
      );
    }
    // 沙面波纹：近水平的浅色带，读起来是风纹而不是平板。
    if (random() < 0.8) {
      const x0 = l[0][0] + random() * 10;
      const len = 8 + random() * 20;
      const yy = 2 + random() * 5;
      face(
        sand.clone().multiplyScalar(0.86 + random() * 0.16),
        [x0, yy, 40],
        [x0 + len, yy + (random() - 0.5), 40],
        [x0 + len, yy + 1.6, 39],
        [x0, yy + 1.6, 39],
      );
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const body = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }),
  );
  body.name = 'reefStone';
  root.add(body);
  return root;
}

/** 断面法线的明暗倾向：法线越朝右，越吃到右上方的关键光。 */
function facingEdge(ox: number, oy: number) {
  return ox * 0.82 - oy * 0.5;
}
