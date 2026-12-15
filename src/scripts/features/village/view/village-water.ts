import { grain, oval, poly, pool, wash } from '../../../drawing/coast-light.ts';
import type { ModelFramePort } from '../../../support/ports';

/** 宫殿和远礁只采样相机的一部分位移，村口与行走区仍然处于世界坐标。 */
export function drawPalace(c: CanvasRenderingContext2D, model: ModelFramePort, cx: number, t: number) {
  c.save();
  wash(c, 0, 0, 1280, 530, '#111438d8', '#24589aa4', '#0b93a3ad', '#162651df');
  const center = 664 - cx * 0.23;
  pool(c, center, 193, 591, 262, '#49dfef96');
  // 顶珠后面的一点暖光把中心塔与更深处的青色水层分开。
  pool(c, center, 146, 88, 104, '#ffeebe59');
  const ridge = model.modelFrame('scene:reef_ridge_1', 960, 540, 0);
  if (ridge) {
    c.globalAlpha = 0.42;
    c.drawImage(ridge, -cx * 0.16, -48, 1390, 548);
  }
  const palace = model.modelFrame('scene:village_palace', 360, 380, 0);
  if (palace) {
    for (const [x, w, h] of [
      [-379, 323, 189],
      [351, 304, 229],
      [-192, 247, 165],
      [187, 211, 148],
      [0, 431, 342],
    ]) {
      c.globalAlpha = x === 0 ? .96 : .48;
      c.drawImage(palace, center + x - w / 2, 454 - h, w, h);
    }
  }
  c.globalAlpha = 1;
  wash(c, 0, 231, 1280, 282, '#2fadc800', '#1398c447', '#0c2953ec');
  for (let i = 0; i < 16; i++) {
    const x = 1450 - ((t * 39 + grain(i) * 298 + cx * 0.25 + 230) % 1600);
    const y = 183 + grain(i + 25) * 60 + Math.sin(t * 2 + i) * 5;
    const size = grain(i + 13) * 6 + 4;
    oval(c, '#194365af', x, y, size, 0.36 * size);
    poly(c, '#194365af', x + size * 0.78, y, x + size * 1.55, y - size * 0.5, x + size * 1.36, y + size * 0.47);
  }
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 22; i++) {
    const x = grain(i) * 1130 + Math.sin(i + t * 0.4) * 11;
    const w = 3 + grain(i + 28) * 45;
    poly(c, i % 3 ? '#7cd6fd09' : '#9ffaff12', x, 0, x + w, 0, x + 2 * w + 147, 448, x + 147, 448);
  }
  for (let i = 0; i < 105; i++) {
    const x = grain(i + 3) * 1280 + Math.sin(t + i) * 6;
    const y = 442 - ((t * (3 + (i % 7)) + grain(i + 321) * 445) % 445);
    oval(c, '#abffff8c', x, y, 1.6, 1.6);
    if (i % 4 === 0) pool(c, x, y, 11, 11, '#31dafa72');
  }
  c.restore();
}

export function drawVillageShallows(c: CanvasRenderingContext2D, model: ModelFramePort, left: number, t: number) {
  wash(c, left, 548, 1280, 172, '#016d9000', '#0d297c3a', '#0b1238f2');
  for (let i = 0; i < 48; i++) {
    const x = grain(i + 3) * 1780,
      y = 571 + grain(i + 19) * 140;
    c.fillStyle = '#7fefea44';
    c.fillRect(x + Math.sin(t + i) * 10, y, 4 + grain(i + 32) * 37, 2);
  }
  for (const [x, h, v] of [
    [31, 209, 1],
    [126, 123, 3],
    [418, 76, 1],
    [496, 100, 0],
    [921, 108, 3],
    [995, 80, 1],
    [1260, 169, 0],
    [1425, 110, 3],
    [1650, 97, 1],
    [1750, 195, 0],
  ]) {
    if (x + 148 < left || x - 148 > left + 1280) continue;
    const coral = model.modelFrame('scene:reef_bloom_' + v, 180, 140, 0);
    if (coral) {
      pool(c, x, 751 - h, 100, 78, v === 3 ? '#0af5e449' : '#ff43c43e');
      c.drawImage(coral, x - h * 0.63, 751 - h, h * 1.28, h);
    }
  }
}
