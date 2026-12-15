import type { SceneView } from '../../../support/ports.ts';
import type { DrawingPorts } from '../../../support/ports.ts';
import { W } from '../model/config.ts';
import type { FarmSession } from '../model/session.ts';

export function createFarmBrushes(
  farm: SceneView<FarmSession>,
  deps: Pick<DrawingPorts, 'actors' | 'model'>,
) {

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function fillRound(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string) {
    ctx.fillStyle = color;
    roundRect(ctx, x, y, w, h, r);
    ctx.fill();
  }

  function strokeRound(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string, lw?: number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw || 2;
    roundRect(ctx, x, y, w, h, r);
    ctx.stroke();
  }

  function drawText(ctx: CanvasRenderingContext2D, str: unknown, x: number, y: number, size?: number, color?: string, align?: string, weight?: string) {
    ctx.font = (weight || 'bold') + ' ' + (size || 16) + 'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    ctx.fillStyle = color || '#e8f4fa';
    ctx.textAlign = (align || 'left') as CanvasTextAlign;
    ctx.textBaseline = 'middle';
    ctx.fillText(str == null ? '' : String(str), x, y);
    ctx.textAlign = 'left';
  }

  /* 文本宽度估算：不依赖 measureText，Node stub 下也能算出稳定的按钮宽度 */
  function textWidth(str: unknown, size?: number) {
    const s = String(str == null ? '' : str);
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charAt(i);
      w += /[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? (size || 16) : (size || 16) * 0.56;
    }
    return w;
  }

  function drawSprite(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, w: number, h: number, flip: boolean, fiOpt?: number) {
    /* 只走运行时模型帧：按农场动画时钟直接渲染模型，取不到帧返回 false
     * 由调用方落占位。村庄/据点已收敛到统一 Actors 管道：Actors 就绪时先走它并透传
     * flip（鱼朝向与模型原始朝向相反的约定由调用点决定，见 drawPondFish）。
     * size/flip 语义与旧管道完全一致：中心点 (cx,cy)、宽高 w/h、flip 水平镜像。 */
    const AC = deps.actors;
    if (AC && typeof AC.draw === 'function') {
      try {
        if (AC.draw(ctx, key, { x: cx, y: cy, w: w, h: h, anchor: 'center', flip: !!flip, tSec: farm.elapsed })) return true;
      } catch (e) { /* Actors 异常时落回旧链，不让一帧绘制失败带崩场景 */ }
    }
    let modelCv: HTMLCanvasElement | null = null;
    if (deps.model && deps.model.modelFrame) {
      try { modelCv = deps.model.modelFrame(key, Math.round(w), Math.round(h), farm.elapsed); } catch (e) { modelCv = null; }
    }
    if (modelCv) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(Math.round(cx), Math.round(cy));
      if (flip) ctx.scale(-1, 1);
      const dx0 = -Math.round(modelCv.width / 2), dy0 = -Math.round(modelCv.height / 2);
      const drewPxM = (deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, modelCv, 0, 0, modelCv.width, modelCv.height, dx0, dy0, modelCv.width, modelCv.height));
      if (!drewPxM) ctx.drawImage(modelCv, dx0, dy0);
      ctx.restore();
      return true;
    }
    /* 模型帧取不到即回落占位（统一管道已收敛为只走模型帧，旧位图变体链已删除）：
     * 返回 false 由调用方的 fallback 参数决定是否画占位块，本函数不画位图源第二路。 */
    void fiOpt;
    return false;
  }

  /* 世界背景（世界坐标，略带横向视差的远景层用 camera.x 的分数倍错位）：
   * 天空渐变与单向飘云 → 远山/栅栏剪影带 → 木牌 → 地面与路径条纹 → 浮尘。
   * 暖色调与据点一致；天空按「屏幕可见窗」画满，地面按世界宽铺满。 */
  /* 三维场景件取帧（与港口/整屏背景同口径）：模型直渲染优先，失败回退手绘。
   * 水箱三深度三键由 pondDepth 决定，干缸由 unlocked 决定（见 drawPondModel），
   * 背景 fixedFrame 两模式各一键由 mode 决定。 */
  function modelFrameOrNull(key: string, w: number, h: number): HTMLCanvasElement | null {
    try {
      const cv = deps.model && deps.model.modelFrame ? deps.model.modelFrame(key, w, h, farm.elapsed) : null;
      return cv || null;
    } catch { return null; }
  }

  /* 牌面锚点换算（渲染层同一取景 -> 画布像素）：场景层只消费这里返回的
   * 像素坐标，绝不自己算分数。此前手写分数漏掉了取景边距，文字会
   * 系统性偏上；锚点不可用时返回 null，调用方回落手绘牌面。 */
  function modelAnchorPx(key: string, w: number, h: number, anchorName: string): { cx: number; cy: number; w?: number; h?: number } | null {
    try {
      return deps.model?.modelAnchorPx?.(key, anchorName, w, h) ?? null;
    } catch { return null; }
  }

  function drawModelRect(ctx: CanvasRenderingContext2D, cv: HTMLCanvasElement, x: number, y: number, w: number, h: number): boolean {
    try {
      const drew = !!(deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, cv, 0, 0, cv.width, cv.height, Math.round(x), Math.round(y), Math.round(w), Math.round(h)));
      if (!drew) ctx.drawImage(cv, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
      return true;
    } catch { return false; }
  }

  // 以实体的左右端点对齐相邻区段。裁切目标画布，像素采样器仍能复用整帧的缓存。
  function drawTiledBackdropModel(
    ctx: CanvasRenderingContext2D,
    key: string,
    top: number,
    height: number,
    parallax: number,
    renderW: number,
    renderH: number,
  ): boolean {
    const tileW = renderW;
    const viewLeft = Math.round(farm.camera.x * parallax);
    const viewRight = viewLeft + W;
    const first = Math.floor(viewLeft / tileW) * tileW;
    let cv: HTMLCanvasElement | null = null;
    try {
      cv = deps.model && deps.model.modelFrame ? deps.model.modelFrame(key, renderW, renderH, 0) : null;
    } catch { cv = null; }
    if (!cv) return false;
    const tile = modelAnchorPx(key, renderW, renderH, 'tile');
    // 两侧各避开一列半透明的抗锯齿像素。
    const scale = tile?.w && tile.w > 2 ? tileW / (tile.w - 2) : 1;
    const offset = tile ? Math.round(tile.cx * scale - tileW / 2) : 0;
    for (let x = first; x < viewRight; x += tileW) {
      const left = x + Math.round(farm.camera.x) - viewLeft;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.beginPath();
      ctx.rect(left, top, tileW, height);
      ctx.clip();
      const ok = drawModelRect(ctx, cv, left - offset, top, renderW * scale, height);
      ctx.restore();
      if (!ok) return false;
    }
    return true;
  }

  return {
    modelFrameOrNull,
    drawModelRect,
    drawTiledBackdropModel,
    modelAnchorPx,
    drawText,
    fillRound,
    strokeRound,
    textWidth,
    drawSprite,
    roundRect,
  };
}

export type FarmBrushes = ReturnType<typeof createFarmBrushes>;
