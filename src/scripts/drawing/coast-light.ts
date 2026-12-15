/** 外景用稳定的空间采样，不消耗决定订单和收获的随机序列。 */
type Ctx = CanvasRenderingContext2D;

export function grain(i: number) {
  const n = Math.sin(i * 145.31 + 3.91) * 43758.5453;
  return n - Math.floor(n);
}

export function wash(c: Ctx, x: number, y: number, w: number, h: number, ...stops: string[]) {
  const g = c.createLinearGradient(x, y, x, y + h);
  stops.forEach((color, i) => g.addColorStop(i / (stops.length - 1), color));
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
}

export function pool(c: Ctx, x: number, y: number, rx: number, ry: number, color: string) {
  c.save();
  c.translate(x, y);
  c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
}

export function poly(c: Ctx, fill: string, ...points: number[]) {
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

export function oval(c: Ctx, fill: string, x: number, y: number, w: number, h: number) {
  c.beginPath();
  c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

/** 树冠以枝条为轴，叶片从主脉两侧向下垂，侧光只打在一边。 */
export function palm(c: Ctx, x: number, y: number, h: number, t: number, night = false) {
  c.save();
  c.translate(x, y);
  c.scale(h / 100, h / 100);
  const dark = night ? '#0c2639' : '#1d5742',
    mid = night ? '#12384a' : '#3d813c',
    light = night ? '#285361' : '#97ba43';
  poly(c, night ? '#152937' : '#734830', -5, 0, 2, -45, 1, -83, 6, -83, 8, -45, 4, 0);
  poly(c, night ? '#253e51' : '#b87c40', 0, 0, 5, -45, 4, -83, 6, -83, 8, -45, 4, 0);
  c.translate(3, -82);
  c.rotate(0.045 * Math.sin(t * 1.62 + x));
  for (let i = 0; i < 8; i++) {
    c.save();
    c.scale(i % 2 ? 1 : -1, 1);
    c.rotate([-0.7, -0.99, -0.33, -0.17, 0.17, 0.32, 0.75, 0.91][i]);
    const w = 36 + grain(i + x) * 18;
    c.scale(w / 50, 1);
    poly(
      c,
      i > 4 ? dark : mid,
      0,
      0,
      9,
      -9,
      23,
      -12,
      39,
      -6,
      50,
      6,
      39,
      0,
      38,
      -3,
      36,
      0,
      30,
      -2,
      30,
      -6,
      27,
      -1,
      18,
      -2,
      13,
      1,
    );
    poly(c, i > 4 ? mid : light, 0, 0, 9, -9, 23, -12, 39, -6, 19, -8);
    c.restore();
  }
  c.restore();
}

// 限定为当前画布最近的六种海岬。相机移动只平移贴图，静态礁石不必逐帧重建路径。
const capes = new WeakMap<Ctx, Map<string, HTMLCanvasElement>>();
export function headland(c: Ctx, x: number, y: number, w: number, h: number, night: boolean, seed = 1) {
  const { a, e } = c.getTransform();
  const left = -e / a;
  if (x + w * 1.22 < left || x - w * 0.1 > 1280 + left) return;
  let cache = capes.get(c);
  if (!cache) {
    cache = new Map();
    capes.set(c, cache);
  }
  const key = String(night) + seed;
  let image = cache.get(key);
  if (!image) {
    image = document.createElement('canvas');
    image.width = 384;
    image.height = 256;
    const layer = image.getContext('2d');
    if (!layer) return;
    paintCape(layer, 24, 256, night, seed);
    if (cache.size >= 6) cache.delete(cache.keys().next().value!);
    cache.set(key, image);
  }
  c.drawImage(image, x - (w * 24) / 300, y - (h * 256) / 200, (w * 384) / 300, (h * 256) / 200);
}

// 每组岩柱共享一条高度曲线，暗面落入水中，亮面在向海的一侧形成连续岩脊。
function paintCape(c: Ctx, x: number, y: number, night: boolean, seed: number) {
  c.save();
  c.translate(x, y);
  for (let row = 0; row < 3; row++) {
    const shades = night
      ? [
          ['#22415e', '#2b5477', '#416d85'],
          ['#132f4a', '#23455d', '#36627a'],
          ['#102639', '#193448', '#29526a'],
        ]
      : [
          ['#638794', '#7fa3a4', '#99b8ad'],
          ['#466777', '#678988', '#a8b394'],
          ['#344d64', '#516f75', '#8d9b75'],
        ];
    const [a, b, d] = shades[row];
    for (let i = 0; i < 13; i++) {
      const n = i + seed * 23 + row * 41;
      const X = i * 24 + grain(n) * 9;
      const H =
        (1 - row * 0.34) * (42 + 133 * Math.sin((Math.PI * i) / 13) ** 2 + 22 * Math.sin(i * 1.45) + grain(n + 4) * 28);
      const top = -H;
      poly(c, a, X - 19, 0, X - 8, top * 0.68, X, top, X + 25, top - 6, X + 42, top * 0.46, X + 58, 0);
      poly(c, b, X - 11, 0, X + 2, top + 3, X + 14, top + 1, X + 10, top * 0.49, X + 20, 0);
      poly(c, d, X + 16, top, X + 25, top - 4, X + 30, top * 0.5, X + 23, top * 0.28, X + 22, top * 0.66);
      if (H > 42) {
        for (let j = 0; j < 5; j++) {
          const xx = X + j * 6,
            yy = top - 4 - grain(n + j) * 8;
          oval(c, night ? '#113746' : '#347054', xx, yy + 4, 11, 8);
          oval(c, night ? '#235564' : '#78a247', xx + 2, yy, 8, 5);
        }
      }
    }
  }
  c.restore();
}

export function drawBay(c: Ctx, t: number, inside = false) {
  const horizon = inside ? 247 : 342;
  const bottom = inside ? 425 : 720;
  const moon = inside ? 754 : 934,
    y = inside ? 171 : 139,
    r = inside ? 26 : 44;
  wash(c, 0, 0, 1280, horizon, '#100e33', '#222859', '#265687', '#6ebed0');
  pool(c, moon, y, 390, 310, '#99ddff50');
  for (let i = 0; i < 128; i++) {
    const x = grain(i) * 1280,
      sy = grain(i + 396) * horizon * 0.91;
    c.fillStyle = i % 8 ? '#cbecfba0' : '#ffefd7';
    c.fillRect(x, sy, 2, 2);
    if (i % 9 === 0) {
      const s = 3 + Math.sin(2 * t + i) * 2;
      c.fillRect(x - s, sy, 2 * s, 1);
      c.fillRect(x, sy - s, 1, 2 * s);
      pool(c, x, sy, 11, 11, '#ace6ff59');
    }
  }
  pool(c, moon, y, r * 3.8, r * 3.8, '#baeaff91');
  pool(c, moon, y, r * 1.6, r * 1.6, '#fffecaac');
  oval(c, '#fffde3', moon, y, r, r);
  for (let i = 0; i < 5; i++)
    oval(c, '#ffdd972b', moon + (grain(i + 300) - 0.5) * r, y + (grain(i + 23) - 0.5) * r, r * 0.17, r * 0.17);
  for (let i = 0; i < 68; i++) {
    const x = grain(i + 7) * 1470 - 116 + Math.sin(t * 0.1 + i) * 19;
    const yy = horizon - 13 - grain(i + 87) * 81;
    oval(c, '#c4d1fe15', x, yy, 21 + grain(i) * 98, 1 + grain(i) * 3);
  }
  wash(c, 0, horizon, 1280, bottom - horizon, '#268eab', '#175376', '#103356', '#091c38');
  for (let i = 0; i < 3; i++) {
    const xx = [235, 534, 1050][i];
    headland(c, xx, horizon, 300, [58, 22, 65][i], true, i + 2);
  }
  headland(c, -74, horizon + 12, inside ? 492 : 527, inside ? 156 : 306, true);
  headland(c, inside ? 905 : 1033, horizon + 14, 435, inside ? 145 : 177, true, 3);
  palm(c, 126, horizon - (inside ? 144 : 283), 82, t, true);
  palm(c, inside ? 1097 : 1225, horizon - (inside ? 120 : 156), 64, t, true);
  // 沙滩只在进店后的近景里露出，浪线在厨师背后经过。
  if (inside) {
    for (let x = 0; x < 1280; x += 8) {
      const sy = 331 + Math.sin(0.018 * x + t) * 4 + Math.sin(0.05 * x - t) * 2;
      c.fillStyle = '#d2f8eea8';
      c.fillRect(x, sy, 8, 3);
      c.fillStyle = '#8e6850';
      c.fillRect(x, sy + 3, 8, 25);
    }
  }
  // 岛上的灯火与倒影共享横坐标。
  for (let i = 0; i < 19; i++) {
    const x = (i < 11 ? 177 : 1042) + grain(i + 66) * 214;
    const yy = horizon - 7 - grain(i + 30) * 22;
    c.fillStyle = '#ffc878';
    c.fillRect(x, yy, 4, 3);
    pool(c, x, yy, 12, 9, '#ffad55a1');
    for (let j = 0; j < 6; j++) c.fillRect(x + Math.sin(j + t * 2) * 4, horizon + 21 + j * 4, 4 + j, 1);
  }
  pool(c, moon, horizon + 18, 172, inside ? 72 : 222, '#9dffff7c');
  for (let i = 0; i < 560; i++) {
    const d = grain(i + 352);
    const sy = horizon + 2 + ((inside ? 321 : bottom) - horizon) * d * d;
    const shine = i < 136;
    const x = shine ? moon + (grain(i) - 0.5) * (34 + 210 * d * d) : grain(i) * 1280;
    const len = (3 + grain(i + 7) * 41) * (0.31 + d);
    const wave = Math.sin(i + t * 1.62);
    c.fillStyle = shine ? (wave > 0 ? '#e3fff5bb' : '#94fff680') : i % 3 ? '#79dfe841' : '#0714384a';
    c.fillRect(x + wave * 8, sy, Math.max(2, len * (1 + 0.36 * wave)), d > 0.8 ? 3 : 1.5);
  }
}
