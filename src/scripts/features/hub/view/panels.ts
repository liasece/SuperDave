import type { SceneView } from '../../../support/ports.ts';
import { H, W } from '../../../data/hub.ts';
import { PANEL_RECT, ROW_H } from '../model/config.ts';
import type { HubQueries } from '../model/queries.ts';
import type { HubSession } from '../model/session.ts';
import type { HubBrushes } from './brushes.ts';

export function createHubPanelView(hub: SceneView<HubSession>, queries: HubQueries, brushes: HubBrushes) {
  const { clamp, num, fmt, trustOf, nearSpot, panelVisibleRows, maxPanelScroll, rowY } = queries;
  const { roundRect, text, wrapText, clipText } = brushes;

  function drawSleepOverlay(ctx: CanvasRenderingContext2D) {
    if (hub.sleepPending <= 0 || !hub.player) return;
    /* 睡觉动画：戴夫躺下 + Z 字上浮（0.85s 一段，结束后 finished 翻 goto:sleep）。
     * Alpha 随倒计时淡出到黑底，让切场景不突兀。 */
    const k = clamp(1 - hub.sleepPending / 0.85, 0, 1);
    const zx = hub.player.x - hub.camera.x + 30;
    const zy = hub.player.y - 120 - k * 18;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#2b2416';
    ctx.font = 'bold 26px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Z z z', zx, zy);
    ctx.fillStyle = 'rgba(0,0,0,' + (k * 0.65).toFixed(3) + ')';
    ctx.fillRect(hub.camera.x, 0, W, H);
    ctx.restore();
  }

  function drawTopBar(ctx: CanvasRenderingContext2D) {
    /* 屏幕层（restore 后），不减镜头 */
    const x = 24, y = 14, w = W - 234, h = 56;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = 'rgba(8,25,38,0.85)';
    ctx.fill();

    text(ctx, '据点大厅', x + 20, y + 40, 22, '#ffcf5c', 'left', 'bold');

    const st = hub.save;
    const pieces: string[] = [];
    if (st) {
      pieces.push('第 ' + Math.round(num(st.day, 1)) + ' 天');
      pieces.push('现金 ' + fmt(st.cash) + ' 円');
      pieces.push('信任度 ' + trustOf(st));
    }
    text(ctx, pieces.join(' · '), x + 170, y + 40, 16, '#dceef7');

    /* 交互提示（无面板且近建筑时） */
    if (!hub.panel) {
      const spot = nearSpot();
      if (spot) {
        const label = spot.goto ? spot.hint : ('按 E 打开' + spot.name);
        text(ctx, label, x + w - 340, y + 40, 15, '#9fd3e8', 'right', 'bold');
      }
      text(ctx, 'WASD/方向键移动 · E 交互', x + w - 20, y + 40, 13, 'rgba(190,224,238,0.75)', 'right');
    }
  }

  function drawPanel(ctx: CanvasRenderingContext2D) {
    if (!hub.panel) return;
    const P = PANEL_RECT;

    ctx.save();
    ctx.fillStyle = 'rgba(2,10,14,0.76)';
    ctx.fillRect(0, 0, W, H);

    roundRect(ctx, P.x, P.y, P.w, P.h, 18);
    ctx.fillStyle = 'rgba(8,32,42,0.98)';
    ctx.fill();
    ctx.strokeStyle = '#2f7f96';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    roundRect(ctx, P.x, P.y, P.w, P.h, 18);
    ctx.clip();
    ctx.fillStyle = '#114a5e';
    ctx.fillRect(P.x, P.y, P.w, 78);
    ctx.restore();

    text(ctx, hub.panel.title, P.x + 28, P.y + 46, 25, '#eaf7fb', 'left', 'bold');
    if (hub.panel.subtitle) text(ctx, hub.panel.subtitle, P.x + 28, P.y + 68, 13, '#9fd3e8');

    /* 关闭按钮（E/Esc 也可关） */
    const cb = { x: P.x + P.w - 108, y: P.y + 22, w: 84, h: 34 };
    roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();
    text(ctx, '关闭', cb.x + cb.w / 2, cb.y + 23, 15, '#eaf7fb', 'center', 'bold');

    /* 说明区 */
    let y = P.y + 104;
    for (const line of hub.panel.lines) {
      const rows = wrapText(ctx, line, P.w - 72, 15);
      for (const ln of rows) {
        text(ctx, ln, P.x + 32, y, 15, '#bfe3ef');
        y += 24;
      }
    }
    y += 6;

    /* 条目区：与 panelVisibleRows/rowY 同几何，滚动时只画可见行；
     * 滚动条在右侧（hotel 场景里滚轮事件处理） */
    const vis = panelVisibleRows();
    const start = clamp(hub.panelScroll, 0, maxPanelScroll());
    for (let i = 0; i < vis; i++) {
      const ri = start + i;
      if (ri >= hub.panel.rows.length) break;
      const row = hub.panel.rows[ri];
      const r = { x: P.x + 26, y: rowY(ri), w: P.w - 52, h: ROW_H - 8 };
      const hovered = hub.hover.x >= r.x && hub.hover.x <= r.x + r.w && hub.hover.y >= r.y && hub.hover.y <= r.y + r.h;

      roundRect(ctx, r.x, r.y, r.w, r.h, 10);
      ctx.fillStyle = row.disabled ? 'rgba(18,48,60,0.55)' : (hovered ? '#1a5668' : '#123a48');
      ctx.fill();
      ctx.strokeStyle = row.disabled ? 'rgba(120,150,160,0.30)' : 'rgba(89,170,190,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      text(ctx, String(ri + 1), r.x + 18, r.y + 34 - 4, 15, 'rgba(160,206,222,0.7)', 'left', 'bold');
      text(ctx, clipText(ctx, row.label || '', r.w - 240, 18, true), r.x + 44, r.y + 26, 18,
        row.disabled ? 'rgba(210,225,232,0.75)' : '#eaf7fb', 'left', 'bold');
      text(ctx, clipText(ctx, row.desc || '', r.w - 240, 13), r.x + 44, r.y + 46, 13,
        row.disabled ? 'rgba(160,196,208,0.55)' : '#9fc3d0');

      const bw = 104;
      const bx = r.x + r.w - bw - 14;
      const by = r.y + 11;
      roundRect(ctx, bx, by, bw, 34, 9);
      ctx.fillStyle = row.disabled ? 'rgba(90,110,120,0.35)' : 'rgba(255,209,102,0.92)';
      ctx.fill();
      text(ctx, row.disabled ? '不可用' : '选择', bx + bw / 2, by + 23, 14,
        row.disabled ? 'rgba(220,235,240,0.6)' : '#2b2416', 'center', 'bold');
    }

    /* 滚动条 */
    const total = hub.panel.rows.length;
    if (total > vis) {
      const trackH = P.h - 160;
      const thumbH = Math.max(36, trackH * vis / total);
      const thumbY = P.y + 130 + (trackH - thumbH) * (start / Math.max(1, maxPanelScroll()));
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      roundRect(ctx, P.x + P.w - 18, P.y + 130, 8, trackH, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(127,209,199,0.8)';
      roundRect(ctx, P.x + P.w - 18, thumbY, 8, thumbH, 4);
      ctx.fill();
    }

    if (hub.panel.footer) {
      text(ctx, clipText(ctx, hub.panel.footer, P.w - 72, 12), P.x + 32, P.y + P.h - 22, 12, 'rgba(150,190,204,0.8)');
    }
    ctx.restore();
  }

  return { drawSleepOverlay, drawTopBar, drawPanel };
}

export type HubPanelView = ReturnType<typeof createHubPanelView>;
