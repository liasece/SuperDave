import { grain, headland, oval, palm, poly, pool, wash } from '../../../drawing/coast-light.ts';

type Ctx = CanvasRenderingContext2D;

// 远处海岬比农场移动得慢，水面止于篱笆后方，鱼缸和床架仍由世界坐标定位。
export function farmBay(c: Ctx, cx: number, t: number, kelp: boolean) {
  const sun = cx + 934 - cx * 0.09;
  const y = kelp ? 195 : 112;
  pool(c, sun, y, 280, 232, kelp ? '#ffda6fda' : '#fffedbaf');
  oval(c, '#fff4cd', sun, y, kelp ? 48 : 36, kelp ? 48 : 36);
  const shift = cx * 0.65;
  for (const [x, w, h] of [
    [-116, 430, 198],
    [223, 215, 88],
    [595, 138, 50],
    [1091, 440, 176],
    [1435, 340, 108],
  ]) {
    headland(c, shift + x, 273, w, h, false, x);
  }
  wash(
    c,
    cx - 5,
    264,
    1290,
    96,
    kelp ? '#c9806485' : '#2c909aa0',
    kelp ? '#de8d43' : '#36baba',
    kelp ? '#ffdf86' : '#94e7bf',
  );
  for (let i = 0; i < 116; i++) {
    const shine = i < 26;
    const x = shine ? sun + grain(i) * 135 - 68 : cx + grain(i) * 1280;
    c.fillStyle = shine ? '#fffbceb8' : '#ffffff5a';
    c.fillRect(x + Math.sin(i + t) * 6, 270 + grain(i + 282) * 77, 4 + grain(i + 53) * 47, 2);
  }
  for (const [x, h] of [
    [58, 247],
    [144, 167],
    [520, 131],
    [1004, 97],
    [1265, 235],
    [1393, 156],
    [1802, 216],
    [2200, 134],
  ]) {
    palm(c, x + cx * 0.24, 354, h, t);
  }
  // 入海侧的碎石和草丛托住棕榈根部，遮住栅栏后方的水线。
  for (let i = Math.floor((cx * 0.76) / 18); i < (cx * 0.76 + 1320) / 18; i++) {
    const px = cx * 0.24 + i * 18,
      sy = 350 + grain(i + 91) * 8;
    const k = grain(i + 155);
    oval(c, kelp ? '#725f38' : '#32594b', px, sy, 21, 11 + k * 8);
    oval(c, kelp ? '#ae8c43' : '#72963d', px + 4, sy - 7, 15, 6 + k * 9);
    oval(c, kelp ? '#e3bc5a' : '#abc34a', px + 7, sy - 11, 10, 3 + k * 6);
  }
  wash(c, cx, 244, 1280, 116, '#ffe28400', kelp ? '#ffc48162' : '#fff7a626');
}

export function farmPath(c: Ctx, cx: number, t: number, kelp: boolean) {
  wash(c, cx, 359, 1280, 356, kelp ? '#ffb05829' : '#03acb019', '#fff18e20', '#203b3433');
  for (let i = Math.floor(cx / 10); i < cx / 10 + 130; i++) {
    const x = i * 10;
    const y = 500 + grain(i + 515) * 102;
    oval(c, i % 3 ? '#623f292e' : '#fff5c369', x, y, 2 + grain(i) * 7, 2);
    const k = grain(i + 11);
    if (k < 0.43) continue;
    oval(c, '#385631', x, 660 + Math.sin(i * 0.19) * 9 + k * 22, 14, 5);
    oval(c, '#9cb642', x, 657 + Math.sin(i * 0.19) * 9 + k * 22, 10, 3);
  }
  pool(c, 875 + cx * 0.7, 555, 510, 115, kelp ? '#ffb45367' : '#fff59946');
  for (let i = 0; i < 15; i++) {
    const x = grain(i + 40) * 1280 + cx,
      y = 440 + grain(i + 52) * 195 + Math.sin(i + t) * 12;
    pool(c, x, y, 12, 12, '#ffed8868');
    oval(c, '#fffabeaa', x, y, 2, 2);
  }
}

export function flowers(c: Ctx, model: HTMLCanvasElement | null, cx: number) {
  if (!model) return;
  const start = Math.floor(cx / 300);
  for (let i = start; i <= start + 5; i++) {
    const x = i * 300 + grain(i) * 96;
    const h = 90 + grain(i + 76) * 70;
    c.save();
    c.translate(x, 760);
    c.scale(i % 2 ? -1 : 1, 1);
    c.drawImage(model, -62, -h, h * 0.93, h);
    c.drawImage(model, 20, -h * 0.73, h * 0.63, h * 0.73);
    c.restore();
  }
}

/** 院落的边界用梯田和灌溉池围合，四角仍接入同一块地面。 */
export function courtyard(c: Ctx, t: number) {
  wash(c, 0, 0, 1280, 720, '#62c8e6', '#dbf6bd', '#8eaf43', '#668c33', '#405e36');
  headland(c, -40, 174, 670, 132, false);
  headland(c, 623, 161, 735, 146, false, 6);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 20; i++) {
      const x = i * 70 - 15,
        y = 89 + row * 47 + Math.sin(i * 0.46) * 13;
      const n = grain(i + row * 46);
      c.fillStyle = row === 2 ? '#835d3d' : '#826646';
      c.fillRect(x, y, 73, 78);
      c.fillStyle = '#af8751';
      c.fillRect(x + 6, y + 8, 41 + n * 19, 53);
      c.fillStyle = '#d4a263';
      c.fillRect(x + 7, y + 17, 10, 36);
      c.fillStyle = '#57762c';
      c.fillRect(x, y, 74, 16);
      c.fillStyle = '#a8be41';
      c.fillRect(x, y - 6, 74, 12);
      for (let j = 0; j < 5; j++) {
        const r = grain(i * 25 + j + row * 321);
        const yy = y - 1 - 8 * r;
        if (r < 0.48) continue;
        oval(c, '#6a8432', x + j * 17, yy, 11 + 6 * r, 9 * r);
        oval(c, '#afc837', x + j * 17 + 2, yy - 3, 9 + 6 * r, 5 * r);
        oval(c, '#dce766', x + j * 17 + 5, yy - 6, 9 * r, 2 * r);
      }
    }
  }
  wash(c, 0, 223, 1280, 497, '#829f36', '#a4bc46', '#779c37', '#355a36');
  for (let i = 0; i < 870; i++) {
    const x = grain(i + 213) * 1280,
      y = 228 + grain(i + 496) * 490;
    const h = 3 + grain(i) * 12;
    poly(c, i % 3 ? '#3d6e335e' : '#ebee615e', x - 6, y, x - 9, y - h, x - 2, y - 3, x + 2, y - h - 3, x + 2, y);
  }
  // 泉水顺两层台地落入水池，白色泡沫随水流相位移动。
  oval(c, '#604735', 215, 248, 175, 64);
  oval(c, '#468a86', 215, 241, 170, 58);
  oval(c, '#56c6b0', 215, 233, 158, 47);
  for (let i = 0; i < 36; i++) {
    if (i > 25 && i < 29) continue;
    const a = (i * Math.PI) / 18;
    const x = 215 + Math.cos(a) * 169,
      y = 242 + Math.sin(a) * 61;
    const r = 14 + grain(i) * 21;
    oval(c, '#766547', x, y, r, r * 0.64);
    oval(c, '#b3966b', x + 3, y - 6, r * 0.9, r * 0.61);
    oval(c, '#e8c884', x + 5, y - 12, r * 0.66, r * 0.31);
  }
  oval(c, '#3cb3ac', 202, 100, 44, 9);
  oval(c, '#bbfff3', 202, 103, 37, 4);
  wash(c, 167, 100, 71, 142, '#6ed8d4', '#a9fff0', '#50b7bc', '#e9fff4');
  for (let i = 0; i < 64; i++) {
    c.fillStyle = '#f0fff99c';
    if (i < 25) c.fillRect(168 + grain(i) * 68, 102 + ((grain(i) * 150 + t * 86) % 109), 3, 31);
    else c.fillRect(88 + grain(i) * 227, 221 + grain(i + 22) * 48, 14 + grain(i + 8) * 18, 2);
    oval(c, '#ecfff599', 168 + grain(i) * 73, 236 + Math.sin(t * 4 + i) * 7, 6, 5);
  }
  for (const [x, y, h] of [
    [45, 237, 219],
    [109, 190, 133],
    [294, 180, 144],
    [365, 191, 101],
    [1036, 204, 165],
    [1152, 245, 228],
    [1245, 262, 182],
    [46, 556, 179],
    [125, 580, 132],
    [1169, 689, 116],
    [1254, 691, 175],
  ]) {
    pool(c, x - 26, y, 95, 23, '#1c4925a0');
    palm(c, x, y, h, t);
  }
  pool(c, 856, 72, 472, 217, '#fff3a250');
}

export function coop(c: Ctx, x: number, y: number) {
  c.save();
  c.translate(x, y);
  pool(c, 3, 8, 114, 33, '#5a3117a5');
  c.fillStyle = '#633f2d';
  c.fillRect(-55, -50, 110, 60);
  for (let i = 0; i < 9; i++) {
    c.fillStyle = i % 2 ? '#aa693b' : '#c2854d';
    c.fillRect(i * 12 - 53, -50, 10, 55);
  }
  c.fillStyle = '#522f26';
  c.fillRect(6, -33, 32, 41);
  c.fillRect(-44, -36, 34, 24);
  for (let i = 0; i < 4; i++) {
    c.fillStyle = '#dfb97b';
    c.fillRect(-40 + i * 8, -36, 2, 24);
  }
  poly(c, '#713728', -72, -43, -46, -86, 48, -86, 74, -43);
  for (let i = 0; i < 4; i++) {
    const w = 50 + i * 5;
    const yy = -86 + i * 10;
    poly(c, i % 2 ? '#e3a144' : '#f4c35e', -w, yy, w, yy, w + 5, yy + 10, -w - 5, yy + 10);
    for (let j = -4; j < 5; j++) {
      c.fillStyle = '#97603266';
      c.fillRect(j * w * 0.22, yy, 3, 10);
    }
  }
  c.fillStyle = '#98672e';
  c.fillRect(-51, -90, 102, 6);
  c.restore();
}
