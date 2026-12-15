import type { KeyInput } from '../../support/input.ts';
// 夜海过场只推进演出时间和跳过状态。下一站由场景清单指定，兼容入口仍可读取传入的 pending。
import { drawBay, grain, pool } from '../../drawing/coast-light.ts';
import type { ModelFramePort } from '../../support/ports';
import type { GameState } from '../../support/types';

export interface BoatNightResult {
  /** 插图演完后的落点路由名（主控 pending 决定，如 {kind:'restaurant'}），本场景只透传不执行。 */
  pending: unknown;
}

export interface BoatNightApi {
  start(opts?: { S?: GameState | null; pending?: unknown }): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onKey(e: KeyInput): void;
  onClick(x: number, y: number): void;
  stop(): void;
  readonly finished: boolean;
  readonly result: BoatNightResult | null;
}

export function createBoatNight(deps: { model: ModelFramePort }): BoatNightApi {
  const W = 1280,
    H = 720;
  /* 演示时长表（#486，原 sceneFade 定 1.15 秒为 UI 层口径，本插图自有节奏）：
   * 淡入 0.6s + 持图 1.2s + 淡出 0.6s = 2.4s；T 跳过直接进淡出段。 */
  const FADE_IN = 0.6,
    HOLD = 1.2,
    FADE_OUT = 0.6,
    TOTAL = FADE_IN + HOLD + FADE_OUT;

  let started = false;
  let finished = false;
  let result: BoatNightResult | null = null;
  let pending: unknown = null;
  let t = 0; // 自 start 起的累计秒数（驱动淡入淡出与浮沉相位）
  let skipped = false; // T 跳过后直接进淡出段（不再回持图）

  function alpha(): number {
    /* 画面透明度：淡入段 0→1、持图段 1、淡出段 1→0；T 跳过后按淡出段重算 */
    const el = skipped ? Math.max(FADE_IN + HOLD, t) : t;
    if (el < FADE_IN) return el / FADE_IN;
    if (el < FADE_IN + HOLD) return 1;
    return Math.max(0, 1 - (el - FADE_IN - HOLD) / FADE_OUT);
  }

  function drawBoat(ctx: CanvasRenderingContext2D) {
    const w = 788,
      h = 510,
      water = 518;
    const boat = deps.model.modelFrame('scene:boat', w, h, t);
    if (!boat) return;
    const bob = Math.sin(t * 1.4) * 4;
    pool(ctx, 422, water, 453, 75, '#04162af5');
    ctx.save();
    ctx.translate(420, water + bob);
    ctx.rotate(Math.sin(t * 1.1 + 0.6) * 0.012);
    // 反射按水线向下取样，越靠近镜头，反射碎片越短、偏移越大。
    for (let i = 0; i < 50; i++) {
      ctx.globalAlpha = 0.38 * (1 - i / 50);
      ctx.drawImage(boat, 0, h - 62 - i * 8, w, 8, -w / 2 + Math.sin(i * 1.9 + t * 3) * (5 + i * 0.35), i * 4, w, 4);
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(boat, -w / 2, -h + 62);
    pool(ctx, -7, -17, 310, 48, '#042245aa');
    pool(ctx, 96, -181, 139, 98, '#ffbd5585');
    pool(ctx, -144, -397, 87, 79, '#ffb65394');
    pool(ctx, -144, -397, 18, 18, '#ffe68bec');
    ctx.restore();
    for (let i = 0; i < 116; i++) {
      ctx.fillStyle = i % 3 ? '#51cfe386' : '#c7fff6bc';
      ctx.fillRect(66 + grain(i) * 720 + Math.sin(i + t * 2) * 9, water + grain(i + 90) * 37, grain(i + 27) * 26, 2);
    }
  }

  function start(opts?: { S?: GameState | null; pending?: unknown }) {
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
    drawBay(ctx, t);
    const tower = deps.model.modelFrame('scene:hub_lighthouse', 112, 240, 0);
    if (tower) {
      ctx.drawImage(tower, 1135, 149, 48, 103);
      pool(ctx, 1159, 176, 64, 60, '#ffe6a876');
    }
    drawBoat(ctx);
    ctx.restore();
    /* 淡出至黑：覆盖层透明度 = 1-a（与图09空店的熄灯色场同向，承接同机位淡入） */
    if (a < 1) {
      ctx.fillStyle = `rgba(4,10,18,${(1 - a).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function onKey(e: KeyInput) {
    // 淡入完成后才接受跳过，避免触发转场的按键同时略过首帧。
    if (!started || finished) return;
    if (e.code === 'KeyT' && t > FADE_IN) skipped = true;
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
    get finished() {
      return finished;
    },
    get result() {
      return result;
    },
  };
}
