/**
 * 夜海小艇插图场景（boat-night）— 时间推进的纯演出过场（原作图08）。
 *
 * 为什么单独成场景：白天潜水结束、据点进店开夜营业之间，原作是一张
 * 夜海插图加淡入（小艇图 → 寿司店图09空店），没有任何 HUD 或业务控件；
 * 旧链路 goNight 直接 sceneFade 后启餐厅，小艇从未在推进时出现（#99）。
 * 本场景只负责「演完插图、把控制权交回」，落点（餐厅/图09待机）由
 * create-runtime 的 pending 变量决定，本模块不 import 主控、不决定去向。
 *
 * 画面（1280×720，与其它场景同一画布口径）：水平海平线分上下两半——
 * 上半深蓝星空（纯白小十字星）+ 灰蓝岩壁剪影（点缀黄绿灌木与孤立棕榈），
 * 下半深青绿海面带细横波纹、近处色更深；右侧地平线带平房的小岛屿，
 * 左侧岩壁根部白色浪花点；主体大艇横居左中（船体占画面约一半宽），
 * 艇上两人出航候命（白发红衫老人 + 黑衣潜水镜潜水员）。整图低对比平涂，
 * 与白天水面剖面（diving 的浅色波浪罩面）完全分离另起色场（#301/#307/#494）。
 *
 * 时序（演示值，已在代码标注，正式版可再定表）：整段 2.4 秒——
 * 0–0.6 秒淡入（全黑渐显，衔接前场 sceneFade 的黑场），0.6–1.8 秒持图
 * （艇身轻浮沉、波纹横线缓漂、十字星微闪），1.8–2.4 秒淡出至黑，
 * 随后 finished 翻 true，主控在同一帧消费 pending 落餐厅图09待机
 * （同机位淡入承接，#500）；T 键可跳过持图直接走淡出（图09时间钟的
 * 待机衔接钩子，#498：钩子已埋，圆盘本体归骨架域，本场景只认 T）。
 *
 * 契约（与 Village/Farm 同签名）：start({S, pending?}) / update(dt) /
 * render(ctx) / onKey(e) / onClick(x,y) / finished / result / stop()。
 * result = { pending } 只回显落点名，不执行落点（执行在主控）。
 * deps 只用只读的 getState/assets，零 UI 控件、零存档写入。
 */
import type { SceneDeps } from '../support/ports';
import type { GameState } from '../support/types';

interface KeyLike {
  code?: string;
  key?: string;
  preventDefault?: () => void;
}

export interface BoatNightResult {
  /** 插图演完后的落点路由名（主控 pending 决定，如 {kind:'restaurant'}），本场景只透传不执行。 */
  pending: unknown;
}

export interface BoatNightApi {
  start(opts?: { S?: GameState | null; pending?: unknown }): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onKey(e: KeyLike): void;
  onClick(x: number, y: number): void;
  stop(): void;
  readonly finished: boolean;
  readonly result: BoatNightResult | null;
}

export function createBoatNight(deps: SceneDeps): BoatNightApi {
  const W = 1280, H = 720;
  const HORIZON = 348; // 海平线：上半星空岩壁、下半青绿海面（水平分半，#301）
  /* 演示时长表（#486，原 sceneFade 定 1.15 秒为 UI 层口径，本插图自有节奏）：
   * 淡入 0.6s + 持图 1.2s + 淡出 0.6s = 2.4s；T 跳过直接进淡出段。 */
  const FADE_IN = 0.6, HOLD = 1.2, FADE_OUT = 0.6, TOTAL = FADE_IN + HOLD + FADE_OUT;

  /* 低对比平涂四色定表（#494）：深蓝空 / 青绿海 / 灰蓝岩 / 黄绿点缀 */
  const C = {
    skyTop: '#16283e', skyBot: '#1d3a52',
    seaFar: '#1e5a54', seaNear: '#123c3a', seaLine: '#3f9a8c',
    rock: '#3d5568', rockDark: '#2c4152',
    bush: '#9db45c', palm: '#48684a', palmTrunk: '#2c4152',
    island: '#24455c', house: '#4a6274', houseRoof: '#31485c', winLight: '#ffd98a',
    star: '#ffffff', foam: '#e8f4f2',
  };

  let S: GameState | null = null;
  let started = false;
  let finished = false;
  let result: BoatNightResult | null = null;
  let pending: unknown = null;
  let t = 0;          // 自 start 起的累计秒数（驱动淡入淡出与浮沉相位）
  let skipped = false; // T 跳过后直接进淡出段（不再回持图）

  /* 确定性星点/灌木/波纹偏移表：由下标派生，不用 Math.random，重进不跳位 */
  const starAt = (i: number) => ({ x: (i * 173 + 41) % W, y: 18 + ((i * 97) % 260), s: 2 + (i % 3) * 2 });
  const bushAt = (i: number) => ({ x: 30 + ((i * 211) % 560), y: HORIZON - 26 - ((i * 53) % 90), r: 8 + (i % 4) * 4 });

  function alpha(): number {
    /* 画面透明度：淡入段 0→1、持图段 1、淡出段 1→0；T 跳过后按淡出段重算 */
    const el = skipped ? Math.max(FADE_IN + HOLD, t) : t;
    if (el < FADE_IN) return el / FADE_IN;
    if (el < FADE_IN + HOLD) return 1;
    return Math.max(0, 1 - (el - FADE_IN - HOLD) / FADE_OUT);
  }

  function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, tw: number) {
    /* 纯白小十字星（#301）：横竖两笔等长，微闪只改透明度不改尺寸 */
    ctx.save();
    ctx.globalAlpha = (0.55 + 0.45 * tw) * alpha();
    ctx.fillStyle = C.star;
    ctx.fillRect(x - s, y - 1, s * 2, 2);
    ctx.fillRect(x - 1, y - s, 2, s * 2);
    ctx.restore();
  }

  function drawSky(ctx: CanvasRenderingContext2D) {
    const g = ctx.createLinearGradient(0, 0, 0, HORIZON);
    g.addColorStop(0, C.skyTop);
    g.addColorStop(1, C.skyBot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, HORIZON);
    for (let i = 0; i < 46; i++) {
      const st = starAt(i);
      drawStar(ctx, st.x, st.y, st.s, 0.5 + 0.5 * Math.sin(t * 1.7 + i * 1.3));
    }
  }

  function drawRockWall(ctx: CanvasRenderingContext2D) {
    /* 灰蓝岩壁剪影带：沿海平线起伏的阶梯块，左高右低沉入海面；
     * 岩顶点缀黄绿灌木、根部孤立棕榈（#492），左侧根部白色浪花点 */
    ctx.fillStyle = C.rockDark;
    ctx.beginPath();
    ctx.moveTo(0, HORIZON);
    const peaks = [70, 150, 235, 310, 385, 470, 545, 620];
    for (let i = 0; i < peaks.length; i++) {
      ctx.lineTo((i * 97) % 640, HORIZON - peaks[i] * 0.55);
      ctx.lineTo(((i * 97) % 640) + 48, HORIZON - peaks[i] * 0.55);
    }
    ctx.lineTo(660, HORIZON);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.rock;
    for (let i = 0; i < 7; i++) {
      const bx = 24 + ((i * 83) % 560), bh = 40 + ((i * 61) % 110);
      ctx.fillRect(bx, HORIZON - bh, 54, bh);
      ctx.fillRect(bx + 8, HORIZON - bh - 12, 38, 12);
    }
    /* 黄绿灌木孤立点缀：岩顶小团（只点缀，不铺满） */
    ctx.fillStyle = C.bush;
    for (let i = 0; i < 9; i++) {
      const b = bushAt(i);
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(b.x + b.r * 0.9, b.y + 3, b.r * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    /* 孤立棕榈两株：弯干 + 垂叶剪影，立于岩壁根部 */
    for (const px of [120, 512]) {
      ctx.strokeStyle = C.palmTrunk;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(px, HORIZON - 30);
      ctx.quadraticCurveTo(px + 10, HORIZON - 80, px + 26, HORIZON - 118);
      ctx.stroke();
      ctx.strokeStyle = C.palm;
      ctx.lineWidth = 4;
      for (let k = 0; k < 5; k++) {
        const a = -0.4 - k * 0.5;
        ctx.beginPath();
        ctx.moveTo(px + 26, HORIZON - 118);
        ctx.quadraticCurveTo(px + 26 + Math.cos(a) * 30, HORIZON - 118 + Math.sin(a) * 26 - 8, px + 26 + Math.cos(a) * 52, HORIZON - 118 + Math.sin(a) * 34 + 14);
        ctx.stroke();
      }
    }
    /* 左侧岩壁根部白色浪花点：贴海平线的断续白点 */
    ctx.fillStyle = C.foam;
    for (let i = 0; i < 8; i++) ctx.fillRect(10 + i * 26 + (i % 3) * 6, HORIZON - 3, 12, 3);
  }

  function drawIsland(ctx: CanvasRenderingContext2D) {
    /* 右侧地平线小岛平房（#493）：岛体压在地平线上，平房亮一扇窗，低对比剪影 */
    const ix = 1030, iy = HORIZON;
    ctx.fillStyle = C.island;
    ctx.beginPath();
    ctx.moveTo(ix - 90, iy);
    ctx.lineTo(ix - 30, iy - 26);
    ctx.lineTo(ix + 70, iy - 22);
    ctx.lineTo(ix + 120, iy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.house;
    ctx.fillRect(ix - 6, iy - 52, 74, 30);
    ctx.fillStyle = C.houseRoof;
    ctx.beginPath();
    ctx.moveTo(ix - 14, iy - 52);
    ctx.lineTo(ix + 31, iy - 72);
    ctx.lineTo(ix + 76, iy - 52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = C.winLight;
    ctx.fillRect(ix + 12, iy - 44, 14, 12);
    ctx.fillStyle = C.palmTrunk;
    ctx.fillRect(ix + 84, iy - 40, 4, 18);
  }

  function drawSea(ctx: CanvasRenderingContext2D) {
    /* 青绿海面（#307）：远浅近深两段平涂，细横波纹波线缓漂，不复用白天剖面 */
    ctx.fillStyle = C.seaFar;
    ctx.fillRect(0, HORIZON, W, H - HORIZON);
    ctx.fillStyle = C.seaNear;
    ctx.fillRect(0, HORIZON + 150, W, H - HORIZON - 150);
    ctx.strokeStyle = C.seaLine;
    ctx.lineWidth = 2;
    for (let i = 0; i < 22; i++) {
      const y = HORIZON + 14 + i * 17;
      const off = ((t * (8 + (i % 4) * 3) + i * 131) % 220) - 110;
      ctx.beginPath();
      for (let x = -40; x <= W + 40; x += 44) {
        const yy = y + Math.sin((x + off) * 0.02 + i) * 2;
        if (x === -40) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    /* 海平线亮边：一条细亮线把上下两半分清 */
    ctx.fillStyle = C.seaLine;
    ctx.fillRect(0, HORIZON - 1, W, 2);
  }

  /* 主体大艇（#303/#495）：横居左中占约一半画宽，造型与 buildBoat/boat.svg 同源——
   * 黄顶棚、驾驶舱玻璃、红褐船身、三橙白救生圈、船头栏、船尾跳板、船名牌；
   * 程序绘制只求剪影可读（底色平涂），细节以色块区分，不画倒影不画锚链那套水面背景件。 */
  function drawBoat(ctx: CanvasRenderingContext2D, bobY: number, tilt: number) {
    const bx = 36, by = HORIZON + 26 + bobY; // 船体甲板线 y（左中主体，横贯画面左半）
    ctx.save();
    ctx.translate(bx + 300, by);
    ctx.rotate(tilt);
    ctx.translate(-(bx + 300), -by);
    /* 船体红褐（0x9e4a32 同源）：船头尖左、船尾平右、龙骨下收 */
    ctx.fillStyle = '#9e4a32';
    ctx.beginPath();
    ctx.moveTo(bx + 4, by);
    ctx.lineTo(bx + 560, by);
    ctx.lineTo(bx + 552, by + 66);
    ctx.lineTo(bx + 430, by + 104);
    ctx.lineTo(bx + 210, by + 112);
    ctx.lineTo(bx + 70, by + 96);
    ctx.lineTo(bx + 16, by + 52);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7c3324'; // 水线下深红棕辅助带
    ctx.fillRect(bx + 120, by + 66, 380, 22);
    ctx.fillStyle = '#f4efe4'; // 水线白漆条
    ctx.fillRect(bx + 130, by + 58, 360, 8);
    /* 甲板 */
    ctx.fillStyle = '#d9b98a';
    ctx.fillRect(bx + 8, by - 10, 552, 12);
    /* 驾驶舱：白舱 + 黄顶棚 + 玻璃带 */
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(bx + 330, by - 96, 176, 86);
    ctx.fillStyle = '#2c5f7c';
    ctx.fillRect(bx + 342, by - 84, 152, 36);
    ctx.fillStyle = '#f2b32c';
    ctx.beginPath();
    ctx.moveTo(bx + 318, by - 96);
    ctx.lineTo(bx + 418, by - 138);
    ctx.lineTo(bx + 518, by - 96);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8a6a1e';
    ctx.fillRect(bx + 316, by - 100, 204, 6);
    /* 桅 + 黄旗 */
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(bx + 178, by - 170, 10, 160);
    ctx.fillStyle = '#f2b32c';
    ctx.beginPath();
    ctx.moveTo(bx + 188, by - 168);
    ctx.lineTo(bx + 244, by - 156);
    ctx.lineTo(bx + 188, by - 144);
    ctx.closePath();
    ctx.fill();
    /* 船头栏：纵杆 + 立柱，船头横绕一段 */
    ctx.strokeStyle = '#6b4a2f';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(bx + 16, by - 44);
    ctx.lineTo(bx + 330, by - 44);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx + 16, by - 44);
    ctx.lineTo(bx + 16, by - 12);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const px = bx + 60 + i * 52;
      ctx.beginPath();
      ctx.moveTo(px, by - 44);
      ctx.lineTo(px, by - 12);
      ctx.stroke();
    }
    /* 船尾跳板：艉外伸木板 */
    ctx.fillStyle = '#b08a5c';
    ctx.fillRect(bx + 556, by - 12, 96, 10);
    /* 三只橙白救生圈：舱左右 + 船头栏 */
    const ring = (cx: number, cy: number) => {
      ctx.lineWidth = 9;
      for (let k = 0; k < 4; k++) {
        ctx.strokeStyle = k % 2 === 0 ? '#f07d26' : '#f4efe4';
        ctx.beginPath();
        ctx.arc(cx, cy, 17, (k * Math.PI) / 2 + 0.35, ((k + 1) * Math.PI) / 2 - 0.35);
        ctx.stroke();
      }
    };
    ring(bx + 352, by - 52);
    ring(bx + 492, by - 52);
    ring(bx + 92, by - 26);
    /* 船名牌：白板 + 深字（Canvas 绘制可直接写字，与 3D/SVG 的 rect 拼字同源文案） */
    ctx.fillStyle = '#f4efe4';
    ctx.fillRect(bx + 120, by + 24, 190, 30);
    ctx.fillStyle = '#22303f';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('Nodens 68', bx + 132, by + 47);
    /* 两人候命：白发红衫老人船头、黑衣潜水镜潜水员桅旁（低对比平涂小剪影） */
    const person = (px: number, shirt: string, whiteHair: boolean, goggles: boolean) => {
      ctx.fillStyle = '#f0c8a0';
      ctx.fillRect(px - 9, by - 78, 18, 20);
      if (whiteHair) { ctx.fillStyle = '#f4f4f4'; ctx.fillRect(px - 10, by - 84, 20, 8); }
      if (goggles) { ctx.fillStyle = '#10222e'; ctx.fillRect(px - 10, by - 70, 20, 6); }
      ctx.fillStyle = shirt;
      ctx.fillRect(px - 11, by - 58, 22, 34);
      ctx.fillRect(px - 16, by - 54, 6, 26);
      ctx.fillRect(px + 10, by - 54, 6, 26);
      ctx.fillStyle = '#2a2f36';
      ctx.fillRect(px - 9, by - 24, 7, 24);
      ctx.fillRect(px + 2, by - 24, 7, 24);
    };
    person(bx + 76, '#c0392b', true, false);
    person(bx + 262, '#1f242b', false, true);
    ctx.restore();
  }

  function start(opts?: { S?: GameState | null; pending?: unknown }) {
    S = opts?.S ?? deps.getState();
    pending = opts?.pending ?? null;
    started = true;
    finished = false;
    result = null;
    t = 0;
    skipped = false;
  }

  function update(dt: number) {
    if (!started || finished) return;
    const step = Math.max(0, Math.min(Number(dt) || 0, 0.1));
    t += step;
    if (t >= TOTAL) {
      finished = true;
      result = { pending };
    }
  }

  function render(ctx: CanvasRenderingContext2D) {
    if (!started) return;
    const a = alpha();
    ctx.save();
    ctx.globalAlpha = a;
    drawSky(ctx);
    drawRockWall(ctx);
    drawIsland(ctx);
    drawSea(ctx);
    /* 艇身轻浮沉：与持图相位同源，淡入段已在位、淡出段随透明度退场 */
    const bobY = Math.sin(t * 1.4) * 4;
    const tilt = Math.sin(t * 1.1 + 0.6) * 0.012;
    drawBoat(ctx, bobY, tilt);
    ctx.restore();
    /* 淡出至黑：覆盖层透明度 = 1-a 的一半量（与图09空店的熄灯色场同向，承接同机位淡入） */
    if (a < 1) {
      ctx.fillStyle = `rgba(4,10,18,${(1 - a).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function onKey(e: KeyLike) {
    /* T 跳过待机（图09时间钟衔接钩子 #498）：圆盘与按钮本体归骨架域，
     * 本场景只认 T 直接进淡出段；任意键在淡入未满前不跳，避免误触吞掉首帧 */
    if (!started || finished) return;
    if ((e.code === 'KeyT') && t > FADE_IN) skipped = true;
  }

  function onClick(_x: number, _y: number) {
    /* 零控件插图（#485）：点击不推进、不响应，推进只由计时与 T 承担 */
  }

  function stop() {
    finished = true;
  }

  return {
    start,
    update,
    render,
    onKey,
    onClick,
    stop,
    get finished() { return finished; },
    get result() { return result; },
  };
}
