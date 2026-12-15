import { grain, oval, poly, pool, wash } from '../../../drawing/coast-light.ts';

type Ctx = CanvasRenderingContext2D;

// 外景透过没有后墙的棚架。木地板延伸至视野两端，让左右入场的客人先踩上地面。
export function drawDeck(c: Ctx) {
  wash(c, 0, 347, 1280, 373, '#291328', '#763e32', '#281227');
  for (let k = 0; k < 14; k++) {
    const y = 347 + k * 20 + k * k * 0.88;
    c.fillStyle = '#23142aae';
    c.fillRect(0, y, 1280, 3);
    c.fillStyle = '#ffba7537';
    c.fillRect(0, y + 3, 1280, 2);
    for (let x = grain(k) * 320; x < 1280; x += 264) c.fillRect(x, y, 2, 20 + 1.76 * k);
  }
}

export function drawVerandaLight(c: Ctx, t: number, tea: number, target: number, bonus: number) {
  c.save();
  wash(c, 0, 0, 1280, 105, '#230e26b3', '#31144000');
  // 把吊灯的光分成灯芯、纸罩透光和向下的散射。光锥在厨师身后消失。
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) {
    const x = 213 + i * 213.33 + Math.sin(t * 2 + i) * 3,
      y = 155;
    const r = 96 + 4 * Math.sin(t * 2 + i);
    pool(c, x, y, r, r, '#ff7e253f');
    pool(c, x, y, 54, 60, '#ff92332b');
    pool(c, x, y, 22, 25, '#ffcf7520');
    pool(c, x, 365, 173, 76, '#ff92332c');
    c.save();
    c.beginPath();
    c.moveTo(x - 13, y);
    c.lineTo(x + 13, y);
    c.lineTo(x + 119, 372);
    c.lineTo(x - 119, 372);
    c.clip();
    wash(c, x - 120, y, 240, 235, '#ffb43921', '#ffbd5900');
    c.restore();
  }
  pool(c, 1110, 332, 145, 73, '#16ebef2e');
  for (let i = 0; i < 18; i++) {
    const y = 361 - ((t * (9 + (i % 5)) + i * 12) % 64);
    c.fillStyle = '#affcf7a8';
    c.fillRect(1018 + grain(i) * 184 + Math.sin(t + i) * 3, y, 3, 3);
  }
  c.restore();
  // 暖帘两端垂下，吊扇在帘后。岛上的小灯与室内灯串保持不同的亮度。
  for (const left of [false, true]) {
    c.save();
    if (!left) {
      c.translate(1280, 0);
      c.scale(-1, 1);
    }
    poly(c, '#421529', 0, 0, 146, 0, 118, 77, 90, 126, 50, 161, 16, 253, 0, 260);
    poly(c, '#a5283f', 0, 0, 130, 0, 93, 80, 27, 157, 0, 228);
    poly(c, '#ce4246', 0, 0, 87, 0, 56, 79, 0, 169);
    poly(c, '#661d35', 0, 0, 54, 0, 0, 124);
    c.restore();
  }
  for (let i = 0; i <= 54; i++) {
    const x = 34 + i * 22.4,
      y = 67 + 25 * Math.abs(Math.sin((Math.PI * i) / 18));
    const r = i % 3 === 0 ? 3 : 1.6;
    oval(c, i % 3 ? '#ffc16c' : '#ffebbb', x, y, r, r);
    pool(c, x, y, r * 5, r * 5, '#ff711b93');
  }
  // 留在实体菜单板上的当晚挑战。只有结账事件会改变它的进度。
  c.save();
  c.translate(173, 255);
  c.textAlign = 'center';
  c.font = 'bold 21px sans-serif';
  c.fillStyle = '#ffd77a';
  c.fillText(tea === target ? '招待达成' : '月湾茶席', 0, -29);
  c.fillStyle = '#fff6dc';
  c.font = 'bold 16px sans-serif';
  c.fillText('上茶并端出二星以上料理', 0, -3);
  for (let i = 0; i < target; i++) {
    const x = (i - (target-1)/2) * 38;
    if (i < tea) pool(c, x, 17, 24, 24, '#ffb44287');
    oval(c, i < tea ? '#ffcb58' : '#859d80', x, 17, 9, 9);
    if (i >= tea) oval(c, '#173527', x, 17, 6, 6);
  }
  c.fillStyle = '#ffdd98';
  c.fillText((tea === target ? '已获小费' : '满 ' + target + ' 位奖励') + '  ' + bonus + ' 円', 0, 46);
  c.restore();
}

// 画在员工前、客人后。面板与台面是同一条投影线，宽度覆盖两侧出餐口。
export function drawJoinery(c: Ctx, y: number, h: number, finish?: string) {
  const colors =
    finish === 'teal' ? ['#297575', '#152437'] : finish === 'plum' ? ['#923b54', '#301528'] : ['#a95739', '#472033'];
  // 客人和手持物仍以桌沿为准。木饰面退到压条下，盘子前侧的釉边才会露出来。
  y += 10;
  h -= 10;
  wash(c, 0, y, 1280, h, colors[1], colors[0], colors[1]);
  for (let x = 0; x < 1280; x += 20) {
    c.fillStyle = '#1a11295c';
    c.fillRect(x, y + 12, 4, h - 16);
    c.fillStyle = '#ffc88e40';
    c.fillRect(x + 4, y + 12, 2, h - 16);
  }
  wash(c, 0, y, 1280, 14, '#ffda81', '#d7833e', '#612730');
  wash(c, 0, y + h - 9, 1280, 12, '#d39351', '#633330', '#32192a');
  for (let i = 0; i < 7; i++) pool(c, 160 + i * 160, 531, 64, 36, '#ff9e5054');
  for (let i = 0; i <= 8; i++) {
    const x = i * 160 - 80;
    c.fillStyle = '#382032';
    c.fillRect(x - 7, y + 13, 14, h - 22);
    for (const yy of [y + 21, y + h - 17]) oval(c, '#c7924c', x, yy, 3, 3);
    if (i === 8) break;
    c.save();
    c.strokeStyle = '#ffd48393';
    c.lineWidth = 2;
    for (const offset of [-1, 0, 1]) {
      const cx = x + 80 + offset * 35;
      const cy = y + 52 + Math.abs(offset) * 5;
      for (const r of [6, 12, 18]) {
        c.beginPath();
        c.arc(cx, cy, r, Math.PI, 2 * Math.PI);
        c.stroke();
      }
    }
    c.restore();
    pool(c, x + 80, y + 5, 92, 56, '#ffb93665');
    pool(c, x + 80, y + 201, 80, 20, '#180d2399');
  }
  wash(c, 0, 565, 1280, 155, '#210e1d00', '#130d21b9');
}
