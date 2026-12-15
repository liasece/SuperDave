import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import type { HubSession } from '../model/session.ts';

export function createHubBrushes(hub: SceneView<HubSession>, deps: Pick<DrawingPorts, 'actors'>) {

  function drawSprite(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, w: number, h: number, flip?: boolean) {
    /* 统一绘制管道：模型帧→统一占位全部收敛到 Actors.draw，本函数
     * 只保留既有「中心点 + 宽高 + 镜像」签名并透传返回值（true 为真图，
     * false 为已落占位），据点全部精灵/图标/面板图自此共用同一条管道。 */
    if (deps.actors && typeof deps.actors.draw === 'function') {
      try {
        return !!deps.actors.draw(ctx, key, { x: cx, y: cy, w: w, h: h, flip: !!flip, tSec: hub.t, anchor: 'center' });
      } catch (e) { return false; }
    }
    return false;
  }

  function drawIcon(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, size: number) {
    const s = Math.round(size || 32);
    if (drawSprite(ctx, key, x + s / 2, y + s / 2, s, s, false)) return;
    /* Actors.draw 缺图时已落统一占位；只有 Actors 不在场时才补旧色块，避免双层占位互相遮字 */
    if (!deps.actors || typeof deps.actors.draw !== 'function') {
      ctx.fillStyle = 'rgba(140,200,225,0.35)';
      roundRect(ctx, x + 3, y + 3, s - 6, s - 6, 6); ctx.fill();
    }
  }

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    const rr = Math.max(0, Math.min(r, Math.min(Math.abs(w), Math.abs(h)) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function setFont(ctx: CanvasRenderingContext2D, size: number, bold?: boolean | string) {
    ctx.font = (bold ? 'bold ' : '') + size + 'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  }

  function text(ctx: CanvasRenderingContext2D, str: unknown, x: number, y: number, size: number, color?: string, align?: string, bold?: boolean | string) {
    if (str == null) return;
    setFont(ctx, size, bold);
    ctx.fillStyle = color || '#e8f6fb';
    ctx.textAlign = (align || 'left') as CanvasTextAlign;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(str), x, y);
    ctx.textAlign = 'left';
  }

  function wrapText(ctx: CanvasRenderingContext2D, str: unknown, maxW: number, size: number, bold?: boolean | string) {
    setFont(ctx, size, bold);
    const out: string[] = [];
    let line = '';
    for (const ch of String(str || '')) {
      if (ch === '\n') { out.push(line); line = ''; continue; }
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxW) { out.push(line); line = ch; }
      else line = test;
    }
    if (line) out.push(line);
    return out.length ? out : [''];
  }

  function clipText(ctx: CanvasRenderingContext2D, str: unknown, maxW: number, size: number, bold?: boolean | string) {
    setFont(ctx, size, bold);
    let s = String(str == null ? '' : str);
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  }

  return { roundRect, text, setFont, drawIcon, wrapText, clipText };
}

export type HubBrushes = ReturnType<typeof createHubBrushes>;
