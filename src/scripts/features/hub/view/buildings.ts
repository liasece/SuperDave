import { HUB_LAYOUT, type BuildingDef } from '../../../data/hub.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import { HUB_ICONS } from '../model/config.ts';
import type { HubSession } from '../model/session.ts';
import type { HubBrushes } from './brushes.ts';

export function createHubBuildings(
  hub: SceneView<HubSession>,
  deps: Pick<DrawingPorts, 'model'>,
  brushes: HubBrushes,
) {
  const { roundRect, text, setFont, drawIcon } = brushes;

  /* 模型楼单件绘制（与 village 的 drawVillagePiece 同口径）：按 HUB_LAYOUT 给定的
   * 画布宽高取运行时模型帧（固定取景口径缺省走整轮并集包围盒），像素化通道
   * 画上去并在 plank 上按建筑名落字，取不到模型帧返回 false 让调用方走色块兜底。
   * 取景口径与 Village 的 drawVillagePiece 一致：rectH 比视觉高多出 12% 的
   * pad，宽再多 5%，模型本体按 fitExtent 在 rect 内居中，视觉高 visualH
   * 才是本体在画布上的实占高，baseY 贴的是本体脚线。上一版按 visualH 直接
   * 取景时，pad 全落在画布外侧，脚线被顶高了 6% 并让锚点纵向错位近 9px。
   * 横牌字由锚点换算：三类牌（建筑横牌、入口大牌、渡口牌）的中心与牌宽都已
   * 写进规格 anchors，anchorPx 按同一取景换算到画布，几何改版后文字不脱位。 */
  function drawHubPiece(ctx: CanvasRenderingContext2D, key: string, cx: number, baseY: number, visualH: number, aspect: number, flip: boolean, phaseOff: number): boolean {
    if (!deps.model || !deps.model.modelFrame) return false;
    const rectH = Math.max(8, Math.round(visualH * 1.12));
    const rectW = Math.max(8, Math.round(rectH * aspect * 1.05));
    let cv: HTMLCanvasElement | null = null;
    try { cv = deps.model.modelFrame(key, rectW, rectH, hub.t + (phaseOff || 0)); } catch (e) { cv = null; }
    if (!cv) return false;
    const top = baseY - visualH - (rectH - visualH) / 2;
    ctx.save();
    ctx.translate(Math.round(cx), 0);
    if (flip) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = false;
    const drewPx = !!(deps.model.drawPixelated && deps.model.drawPixelated(ctx, cv, 0, 0, cv.width, cv.height, -Math.round(rectW / 2), Math.round(top), rectW, rectH));
    if (!drewPx) ctx.drawImage(cv, -rectW / 2, top, rectW, rectH);
    ctx.restore();
    return true;
  }

  /* 在模型横牌上叠建筑名：锚点经模型帧口的 modelAnchorPx 按 drawHubPiece 的
   * rect 取景换算（rectW/rectH 同公式，与取帧共用同一套 fitExtent），取不到
   * 锚点时按建筑横牌的相对位置兜底（自脚线量起 49%）。
   * 字号受两个上限约束：牌高比例（17px 封顶，与色块版 15px 观感一致）和牌宽
   * 除以字数（长名自动缩小），下限 9px——渡口竖牌只有约 46px 宽，五字名在
   * 9px 时约 45px 刚好装下，再小就读不清了。 */
  function drawSignText(ctx: CanvasRenderingContext2D, key: string, cx: number, baseY: number, visualH: number, aspect: number, label: string) {
    const rectH = Math.max(8, Math.round(visualH * 1.12));
    const rectW = Math.max(8, Math.round(rectH * aspect * 1.05));
    const h = Math.round(visualH);
    let anchor: { cx: number; cy: number; w?: number; h?: number } | null = null;
    try {
      const ap = deps.model && typeof deps.model.modelAnchorPx === 'function'
        ? deps.model.modelAnchorPx(key, 'sign', rectW, rectH)
        : null;
      if (ap) anchor = ap;
    } catch (e) { anchor = null; }
    const top = baseY - visualH - (rectH - visualH) / 2;
    const tx = anchor ? cx - rectW / 2 + anchor.cx : cx;
    const ty = anchor ? top + anchor.cy : baseY - h * 0.49;
    const tw = anchor && anchor.w ? anchor.w : Math.round(rectW * 0.42);
    const size = 17;
    const width = Math.max(tw, label.length * size + 19);
    roundRect(ctx,tx-width/2,ty-14,width,28,5);
    ctx.fillStyle='#432b25';
    ctx.fill();
    ctx.strokeStyle='#dbac63';
    ctx.lineWidth=2;
    ctx.stroke();
    text(ctx, label, Math.round(tx), Math.round(ty + 6), size, '#fff2c8', 'center', 'bold');
  }

  // 图标归属于当前交互提示，避免悬在屋顶，远看像一条鱼或船浮在空中。
  function drawBuildingOverlay(ctx: CanvasRenderingContext2D, b: BuildingDef, isNear: boolean, isPanelOpen: boolean, topY: number) {
    if (!isNear && !isPanelOpen) return;
    ctx.strokeStyle = isPanelOpen ? 'rgba(127,209,199,0.9)' : 'rgba(255,209,102,0.95)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, 60, 18, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (hub.panel) return;
    const icon = HUB_ICONS[b.id];
    const label = 'E  ' + (b.goto ? b.hint : b.name);
    const y = topY - 54 + Math.round(Math.sin(hub.t * 2.2 + b.x) * 3);
    setFont(ctx, 15, true);
    const width = Math.max(140, Math.ceil(ctx.measureText(label).width) + (icon ? 64 : 32));
    roundRect(ctx, b.x - width / 2, y, width, 36, 10);
    ctx.fillStyle = 'rgba(8,25,38,0.93)';
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (icon) drawIcon(ctx, icon, b.x - width / 2 + 9, y + 4, 28);
    text(ctx, label, b.x + (icon ? 13 : 0), y + 19, 15, '#ffe9b8', 'center', 'bold');
  }

  function drawBuildingFrame(ctx: CanvasRenderingContext2D, b: BuildingDef, x: number, w: number, isNear: boolean, isPanelOpen: boolean) {
    /* 回落色块与模型路同脚线（墙根 516）同高（布局 h）：旧版写死 386..642，
     * 与模型路错位整整一层人行道。 */
    const lay = HUB_LAYOUT[b.id];
    const baseY = lay ? lay.baseY : 516;
    const h = lay ? lay.h : 158;
    const topY = baseY - h;
    /* 建筑木框 + 砖墙：颜色按 id 微调，近处发光、打开面板时高亮描边 */
    const palette: Record<string, [string, string, string]> = {
      entrance: ['#7a5c3a', '#5f4630', '#3d2c1c'],
      shop: ['#8a5a30', '#6d4523', '#4a2e16'],
      workshop: ['#5b4a6e', '#463458', '#2d2138'],
      amulet: ['#2f6f76', '#24565c', '#163a3f'],
      material: ['#6b6f4e', '#565a3e', '#383c28'],
      codex: ['#7d5c3d', '#64472e', '#42301e'],
      board: ['#7a6a4a', '#5f5138', '#3e3424'],
      dock: ['#4a6a7a', '#3a5462', '#263a44'],
      camera: ['#6a4a5e', '#543a4a', '#382634'],
      farm: ['#5e7a3c', '#4a612e', '#323e20'],
      landfarm: ['#8a7a3c', '#6f5f30', '#4a3e1e'],
      ferry: ['#3c6a7a', '#2e5462', '#1e3842'],
      arcade: ['#3a4a6e', '#2e3a56', '#1e2838'],
      restaurant: ['#8a4a3a', '#6e3a2e', '#4a261e'],
      sleep: ['#4a3a5e', '#3a2e4a', '#261e32'],
      village: ['#3c5a4a', '#2e463a', '#1e3026'],
    };
    const pal = palette[b.id] || palette.shop;
    ctx.fillStyle = pal[2];
    ctx.fillRect(x, topY, w, h);
    ctx.fillStyle = pal[1];
    ctx.fillRect(x, topY, w, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, topY, 10, h);
    /* 屋顶：三层台阶 */
    ctx.fillStyle = pal[2];
    ctx.fillRect(x - 14, topY - 22, w + 28, 22);
    ctx.fillStyle = pal[1];
    ctx.fillRect(x - 8, topY - 40, w + 16, 20);
    ctx.fillStyle = pal[0];
    ctx.fillRect(x + 6, topY - 56, w - 12, 18);
    /* 门 */
    const doorW = Math.min(56, w * 0.32);
    const doorH = 86;
    ctx.fillStyle = pal[2];
    ctx.fillRect(b.x - doorW / 2, baseY - doorH, doorW, doorH);
    ctx.fillStyle = 'rgba(255,214,120,0.28)';
    ctx.fillRect(b.x - doorW / 2 + 6, baseY - doorH + 10, doorW - 12, 5);
    /* 窗：暖光 */
    const winY = topY + 46;
    ctx.fillStyle = '#f2c14e';
    ctx.globalAlpha = 0.85;
    ctx.fillRect(x + 18, winY, 30, 26);
    ctx.fillRect(x + w - 48, winY, 30, 26);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x + 31, winY, 4, 26);
    ctx.fillRect(x + w - 35, winY, 4, 26);
    /* 招牌：木牌 + 建筑名（比只用中文缩写更易定位） */
    ctx.fillStyle = '#4a3a22';
    ctx.fillRect(b.x - 78, baseY - 112, 156, 32);
    ctx.fillStyle = '#6b5330';
    ctx.fillRect(b.x - 72, baseY - 106, 144, 20);
    text(ctx, b.name, b.x, baseY - 90, 15, '#ffe9b8', 'center', 'bold');
    drawBuildingOverlay(ctx, b, isNear, isPanelOpen, topY);
  }

  function drawBubblesLayer(ctx: CanvasRenderingContext2D) {
    for (const b of hub.bubbles) {
      ctx.strokeStyle = 'rgba(190,240,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawParticlesLayer(ctx: CanvasRenderingContext2D) {
    for (const p of hub.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  return {
    drawBubblesLayer,
    drawHubPiece,
    drawParticlesLayer,
    drawSignText,
    drawBuildingOverlay,
    drawBuildingFrame,
  };
}

export type HubBuildings = ReturnType<typeof createHubBuildings>;
