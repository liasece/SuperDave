import type { SceneView } from '../../../support/ports.ts';
import type { PanelAction, HitRect } from '../contracts.ts';
import { W, H, CONFIG } from '../model/config.ts';
import type { VillageQueries } from '../model/queries.ts';
import type { VillageSession } from '../model/session.ts';
import type { VillageBrushes } from './brushes.ts';

export function createVillageOverlays(
  village: SceneView<VillageSession>,
  queries: VillageQueries,
  brushes: VillageBrushes,
  hits: HitRect[],
) {
  const { trustOf, getQuests, isDone, clamp, num, hasDrone, arcadeUnlocked, nearSpot } = queries;
  const { roundRect, text, wrapText, clipText } = brushes;

  function drawHud(ctx: CanvasRenderingContext2D) {
    const st = village.save;
    if (!st) return;
    const trust = trustOf(st);
    const quests = getQuests();
    const done = quests.filter(function (q) { return q && q.id && isDone(st, q.id); }).length;

    ctx.save();
    roundRect(ctx, 18, 14, 456, 96, 14);
    ctx.fillStyle = 'rgba(5,24,32,0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(127,209,199,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    text(ctx, '鲛人村 · 信任度', 36, 42, 17, '#9fd3e8', 'left', 'bold');
    text(ctx, trust + ' / ' + CONFIG.trustBarMax, 452, 42, 17, '#ffd166', 'right', 'bold');

    /* 信任度格子：10 格，超过 10 的值不增加格数，只在数字上体现 */
    for (let i = 0; i < CONFIG.trustBarMax; i++) {
      const on = i < trust;
      ctx.fillStyle = on ? '#7fd1c7' : 'rgba(127,209,199,0.16)';
      ctx.fillRect(36 + i * 42, 52, 36, 12);
      ctx.fillStyle = on ? 'rgba(255,255,255,0.22)' : 'transparent';
      ctx.fillRect(36 + i * 42, 52, 36, 4);
    }

    /* #79 委托计数滚动：完成瞬间数字从上一个值滚到新值（0.75s）再落定，
     * 落定后与静态文案一致；hudData 的 questsDone 仍是事实来源，这里只做展示。 */
    const dispDone = (village.questBeam && done > 0) ? Math.floor(Math.max(0, done - 1) + clamp(village.questBeam.age / 0.75, 0, 1)) : done;
    const bits = [
      '现金 ' + num(st.cash, 0).toLocaleString() + ' 円',
      '委托 ' + dispDone + '/' + quests.length,
      '无人机 ' + (hasDrone(st) ? '已解锁' : '未解锁'),
      '游戏厅 ' + (arcadeUnlocked(st) ? '营业' : '锁住'),
    ];
    text(ctx, bits.join('　·　'), 36, 92, 13, '#a9cbd8');
    ctx.restore();

    /* 右上角两个按钮：任务板与离开 */
    drawHudButton(ctx, W - 268, 16, 110, 38, '任务板 T', { a: 'help' });
    drawHudButton(ctx, W - 150, 16, 132, 38, '离开村庄', { a: 'exit' }, '#ff8a80');
  }

  function drawHudButton(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, action: PanelAction, accent?: string) {
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = 'rgba(7,28,38,0.86)';
    ctx.fill();
    ctx.strokeStyle = accent || 'rgba(127,209,199,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, label, x + w / 2, y + h / 2 + 6, 15, '#dff1f8', 'center', 'bold');
    if (!village.panel) hits.push({ x: x, y: y, w: w, h: h, action: action });
  }

  function drawPrompt(ctx: CanvasRenderingContext2D) {
    const spot = nearSpot();
    const barY = H - 42;
    ctx.fillStyle = 'rgba(4,18,24,0.62)';
    ctx.fillRect(0, barY - 16, W, 58);
    text(ctx, '← → ↑ ↓ 移动　E 交互　T 任务板　ESC 离开村庄', 26, barY + 10, 14, 'rgba(190,224,238,0.85)');

    if (!spot) return;

    const label = spot.kind === 'exit'
      ? '离开村庄'
      : spot.kind === 'arcade'
        ? (arcadeUnlocked(village.save) ? '进入游戏厅' : '查看游戏厅')
        : '与 ' + spot.name + ' 交谈';

    const w = Math.max(190, 132 + label.length * 15);
    const x = W / 2 - w / 2;
    const y = H - 118;
    roundRect(ctx, x, y, w, 48, 12);
    ctx.fillStyle = 'rgba(8,34,44,0.94)';
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffd166';
    roundRect(ctx, x + 12, y + 10, 30, 28, 6);
    ctx.fill();
    text(ctx, 'E', x + 27, y + 30, 18, '#2b2416', 'center', 'bold');
    text(ctx, label, x + 54, y + 31, 18, '#eaf7fb', 'left', 'bold');
  }

  /* #79 交付光柱：世界坐标画在角色之前（脚下光柱不遮人）。age/life 由
   * update 推进，start 时清零；光柱宽度先扩后收，末尾淡出。 */
  function drawQuestBeam(ctx: CanvasRenderingContext2D) {
    if (!village.questBeam) return;
    const age = village.questBeam.age;
    const fade = clamp(village.questBeam.life / 0.5, 0, 1);
    const grow = clamp(age / 0.27, 0, 1);
    const wdt = (26 + 34 * grow) * (1 - 0.3 * (1 - fade));
    const x0 = village.questBeam.x - wdt / 2;
    const y1 = village.questBeam.y + 4;
    const y0 = y1 - 190;
    ctx.save();
    ctx.globalAlpha = 0.55 * fade;
    const grad = ctx.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, 'rgba(255,233,160,0)');
    grad.addColorStop(0.7, 'rgba(255,233,160,0.75)');
    grad.addColorStop(1, 'rgba(255,209,102,0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, y0, wdt, y1 - y0);
    ctx.globalAlpha = 0.8 * fade;
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.ellipse(village.questBeam.x, y1, wdt * 0.75, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBanner(ctx: CanvasRenderingContext2D) {
    if (!village.banner) return;
    const alpha = clamp(village.banner.life / 0.75, 0, 1);
    const w = Math.min(W - 120, 220 + village.banner.text.length * 18);
    const x = W / 2 - w / 2;
    const y = 128;
    ctx.save();
    ctx.globalAlpha = alpha;
    /* #79 星标弹跳：横幅出现头 0.75s 内整体 overshoot（1→1.12→1），
     * 并在框前画一颗随同一节律缩放的星形标记；之后回归原样，不持续闪烁。 */
    const ageB = (village.banner.age != null ? village.banner.age : 0);
    const pop = ageB < 0.75 ? 1 + 0.12 * Math.sin(Math.min(1, ageB / 0.75) * Math.PI) : 1;
    ctx.translate(W / 2, y + 24);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -(y + 24));
    roundRect(ctx, x, y, w, 48, 12);
    ctx.fillStyle = 'rgba(16,46,30,0.94)';
    ctx.fill();
    ctx.strokeStyle = village.banner.color || '#ffd166';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, village.banner.text, W / 2, y + 31, 17, village.banner.color || '#ffd166', 'center', 'bold');
    if (ageB < 1.35) {
      const sx = x - 22;
      const sy = y + 24;
      const sr = 13 * (ageB < 0.75 ? pop : 1);
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const ang = -Math.PI / 2 + k * Math.PI / 5;
        const rr = (k % 2 === 0) ? sr : sr * 0.45;
        const px = sx + Math.cos(ang) * rr;
        const py = sy + Math.sin(ang) * rr;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMessages(ctx: CanvasRenderingContext2D) {
    if (!village.messages.length) return;
    let y = 196;
    for (const m of village.messages) {
      const alpha = clamp(m.life, 0, 1);
      const color = m.type === 'bad' ? '#ff8a80' : (m.type === 'good' ? '#8fe3a0' : '#9fd3e8');
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(4,18,24,0.85)';
      roundRect(ctx, W / 2 - 250, y, 500, 34, 8);
      ctx.fill();
      text(ctx, m.text, W / 2, y + 23, 14, color, 'center');
      ctx.restore();
      y += 42;
    }
  }

  function drawPanel(ctx: CanvasRenderingContext2D) {
    if (!village.panel) return;
    const P = { x: 160, y: 88, w: 960, h: 564 };

    ctx.save();
    ctx.fillStyle = 'rgba(2,10,14,0.76)';
    ctx.fillRect(0, 0, W, H);

    roundRect(ctx, P.x, P.y, P.w, P.h, 18);
    ctx.fillStyle = 'rgba(8,32,42,0.98)';
    ctx.fill();
    ctx.strokeStyle = '#2f7f96';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* 标题条：只铺上半部分，底部用底色接缝，保持圆角干净 */
    ctx.save();
    roundRect(ctx, P.x, P.y, P.w, P.h, 18);
    ctx.clip();
    ctx.fillStyle = '#114a5e';
    ctx.fillRect(P.x, P.y, P.w, 78);
    ctx.restore();

    text(ctx, village.panel.title, P.x + 28, P.y + 46, 25, '#eaf7fb', 'left', 'bold');
    if (village.panel.subtitle) text(ctx, village.panel.subtitle, P.x + 28, P.y + 68, 13, '#9fd3e8');

    /* 关闭按钮 */
    const cb = { x: P.x + P.w - 108, y: P.y + 22, w: 84, h: 34 };
    roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();
    text(ctx, '关闭', cb.x + cb.w / 2, cb.y + 23, 15, '#eaf7fb', 'center', 'bold');
    hits.push({ x: cb.x, y: cb.y, w: cb.w, h: cb.h, action: { a: 'close' } });

    /* 说明区：逐行排版，行数由文案决定。
     * #78 面板逐字：首行按 panelTypeT 逐字出现（每秒 18 字），长文后续行跟随显形；
     * 全部显完后与原静态排版一致，行高占位不变，不会引起条目区上下跳。 */
    let y = P.y + 104;
    {
      const linesAll = village.panel.lines || [];
      const joined = linesAll.join('');
      const budget = Math.min(joined.length, 4 + Math.floor(village.panelTypeT * 18));
      let spent = 0;
      for (const line of linesAll) {
        const rows = wrapText(ctx, line, P.w - 72, 15);
        for (const ln of rows) {
          const avail = Math.max(0, budget - spent);
          const vis = ln.slice(0, Math.min(ln.length, avail));
          if (vis) text(ctx, vis, P.x + 32, y, 15, '#bfe3ef');
          spent += ln.length;
          y += 24;
        }
      }
    }
    y += 6;

    /* 条目区：整行可点，右侧是动作按钮的外观 */
    const rows = village.panel.rows || [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const r = { x: P.x + 26, y: y, w: P.w - 52, h: 56 };
      if (r.y + r.h > P.y + P.h - 52) break;

      const hover = village.mouse.x >= r.x && village.mouse.x <= r.x + r.w && village.mouse.y >= r.y && village.mouse.y <= r.y + r.h;
      roundRect(ctx, r.x, r.y, r.w, r.h, 10);
      ctx.fillStyle = row.disabled ? 'rgba(18,48,60,0.55)' : (hover ? '#1a5668' : '#123a48');
      ctx.fill();
      ctx.strokeStyle = row.disabled ? 'rgba(120,150,160,0.30)' : 'rgba(89,170,190,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      text(ctx, String(i + 1), r.x + 18, r.y + 34, 15, 'rgba(160,206,222,0.7)', 'left', 'bold');

      const labelColor = row.disabled ? 'rgba(210,225,232,0.75)' : '#eaf7fb';
      const labelText = clipText(ctx, row.label || '', r.w - 240, 18, true);
      text(ctx, labelText, r.x + 44, r.y + 26, 18, labelColor, 'left', 'bold');

      if (row.tag) {
        const tw = 14 + row.tag.length * 13;
        roundRect(ctx, r.x + 48 + ctx.measureText(labelText).width, r.y + 12, tw, 18, 5);
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fill();
        text(ctx, row.tag, r.x + 48 + ctx.measureText(labelText).width + tw / 2, r.y + 25, 11, row.tagColor || '#8fd3e8', 'center', 'bold');
      }

      text(ctx, clipText(ctx, row.desc || '', r.w - 240, 13), r.x + 44, r.y + 46, 13,
        row.disabled ? 'rgba(160,196,208,0.55)' : '#9fc3d0');

      /* 右侧动作按钮 */
      const bw = 104;
      const bx = r.x + r.w - bw - 14;
      const by = r.y + 11;
      roundRect(ctx, bx, by, bw, 34, 9);
      ctx.fillStyle = row.disabled ? 'rgba(90,110,120,0.35)' : 'rgba(255,209,102,0.92)';
      ctx.fill();
      text(ctx, row.right || '选择', bx + bw / 2, by + 23, 14,
        row.disabled ? 'rgba(220,235,240,0.6)' : '#2b2416', 'center', 'bold');

      if (row.action && !row.disabled) {
        hits.push({ x: r.x, y: r.y, w: r.w, h: r.h, action: row.action });
      }
      y += CONFIG.rowStep;
    }

    if (village.panel.footer) {
      text(ctx, clipText(ctx, village.panel.footer, P.w - 72, 12), P.x + 32, P.y + P.h - 22, 12, 'rgba(150,190,204,0.8)');
    }

    ctx.restore();
  }

  return { drawQuestBeam, drawHud, drawPrompt, drawBanner, drawMessages, drawPanel };
}

export type VillageOverlays = ReturnType<typeof createVillageOverlays>;
