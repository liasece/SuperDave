import type { SceneView } from '../../../support/ports.ts';
import type { FarmLayout as FarmControls } from '../contracts.ts';
import type { GameState } from '../../../support/types.ts';
import type { ActionBtn, PanelLayout, PickerLayout } from '../contracts.ts';
import { W, H } from '../model/config.ts';
import type { FarmLayout } from '../model/layout.ts';
import type { FarmQueries } from '../model/queries.ts';
import type { FarmSession } from '../model/session.ts';
import type { FarmBrushes } from './brushes.ts';

export function createFarmPanelView(
  farm: SceneView<FarmSession>,
  queries: FarmQueries,
  brushes: FarmBrushes,
  layout: FarmLayout,
) {
  const {
    clamp,
    fmt,
    num,
    eggStock,
    pondAt,
    zoneName,
    pondDepth,
    pondTotal,
    pondCap,
    plotInfo,
    plotAt,
    pondFishSummary,
  } = queries;
  const { fillRound, drawText, strokeRound } = brushes;
  const { pickerTitle, pickerHint } = layout;

  /* 场景内信息系（#287/#475）：鱼场与海藻不再常驻整条屏顶栏。标题、天数、
   * 现金与鱼卵库存缩进左上角小牌，模式切换/一键收获/返回降为小钮贴边，
   * 容量与进度仍挂在塘与床的场景件上（Nutrient 木牌逻辑不动）。 */
  function drawSceneInfoStrip(ctx: CanvasRenderingContext2D, s: SceneView<GameState> | null, L: FarmControls) {
    const counting = farm.flyers.length > 0;
    const pop = counting ? 1 + Math.sin(clamp((farm.flyers[0] ? farm.flyers[0].age : 0) / 1.05, 0, 1) * Math.PI) * 0.18 : 1;
    const title = farm.mode === 'fish' ? '🐟 养鱼场' : '🌿 海藻田';
    fillRound(ctx, 16, 14, 330, 56, 10, 'rgba(8,25,38,0.82)');
    drawText(ctx, title, 32, 42, 22, '#ffcf5c');
    const cash = s ? fmt(s.cash) : '0';
    ctx.save();
    if (counting) { ctx.translate(190, 42); ctx.scale(pop, pop); ctx.translate(-190, -42); }
    drawText(ctx, '第 ' + (s ? Math.round(num(s.day, 1)) : 1) + ' 天 · ' + cash + ' 円', 190, 42, 17, '#dceef7');
    ctx.restore();
    if (s && s.farm && farm.mode === 'fish') {
      fillRound(ctx, 24, 76, 93, 30, 9, '#0c3541dc');
      drawText(ctx, '鱼卵 ' + eggStock(s), 70, 91, 16, '#cef3ef', 'center');
    }
    drawButton(ctx, L.switchMode);
    drawButton(ctx, L.harvestAll);
    drawButton(ctx, L.back);
  }

  /* land 场景内信息牌（#287/#290）：中央大木牌写总名，左上角小牌同款缩入，
   * 不再有屏顶整条栏；模式钮只在鱼场/海藻两态间保留小钮贴边。 */
  function drawLandInfo(ctx: CanvasRenderingContext2D, s: SceneView<GameState> | null, L: FarmControls) {
    fillRound(ctx, 16, 14, 250, 80, 10, 'rgba(58,38,20,0.88)');
    strokeRound(ctx, 16, 14, 250, 80, 10, '#54402a', 2);
    drawText(ctx, '🌾 农场院落', 34, 40, 20, '#ffe9b8');
    const cash = s ? fmt(s.cash) : '0';
    drawText(ctx, '第 ' + (s ? Math.round(num(s.day, 1)) : 1) + ' 天 · ' + cash + ' 円', 36, 70, 16, '#f3d9a8');
    /* 中央大木牌（#290）：上方中央构图锚，写总名。 */
    const bw = 246, bh = 50, bx = W / 2 - bw / 2, by = 73;
    ctx.fillStyle = '#5d4630'; ctx.fillRect(W / 2 - 90, by + bh, 14, 42); ctx.fillRect(W / 2 + 76, by + bh, 14, 42);
    fillRound(ctx, bx, by, bw, bh, 8, '#7d5c3d');
    strokeRound(ctx, bx, by, bw, bh, 8, '#54402a', 3);
    drawText(ctx, '农 场 院 落', W / 2, by + bh / 2, 26, '#ffe9b8', 'center');
    drawButton(ctx, L.switchMode);
    drawButton(ctx, L.harvestAll);
    drawButton(ctx, L.back);
  }

  function drawButton(ctx: CanvasRenderingContext2D, b: ActionBtn | null) {
    if (!b) return;
    const base = b.kind === 'primary' ? '#2f9e5a' : b.kind === 'danger' ? '#c0564d' : b.kind === 'ghost' ? '#1b4f72' : '#2c6e9e';
    fillRound(ctx, b.x, b.y, b.w, b.h, 10, b.disabled ? '#3a4a55' : base);
    if (b.disabled) strokeRound(ctx, b.x, b.y, b.w, b.h, 10, 'rgba(255,255,255,0.12)', 2);
    drawText(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2, 16, b.disabled ? '#8aa0ad' : '#eaf6fc', 'center');
  }

  function drawPanel(ctx: CanvasRenderingContext2D, s: SceneView<GameState> | null, P: PanelLayout) {
    /* 管理面板（屏幕坐标）：半透明底衬压住行走世界，面板本体的动作行
     * 就是 actionDefs 给出的既有按钮定义，只是落点改到面板内；
     * 点击判定在 onClick 里对 P.rows 做（与本绘制共用同一份矩形）。
     * 面板打开期间移动冻结、顶栏按钮仍在最上层可点（返回/切模式）。 */
    ctx.fillStyle = 'rgba(2,10,18,0.45)';
    ctx.fillRect(0, 0, W, H);
    fillRound(ctx, P.rect.x, P.rect.y, P.rect.w, P.rect.h, 16, '#0d2a3d');
    strokeRound(ctx, P.rect.x, P.rect.y, P.rect.w, P.rect.h, 16, '#ffcf5c', 2);
    const title = farm.mode === 'fish' ? panelTitleFish(s) : panelTitleKelp(s);
    drawText(ctx, title, P.rect.x + 24, P.rect.y + 38, 20, '#ffcf5c');
    drawText(ctx, panelSubtitle(s), P.rect.x + 24, P.rect.y + 68, 14, '#9fd3e8');
    drawButton(ctx, P.close);
    for (const b of P.rows) drawButton(ctx, b);
    drawText(ctx, '按 E / Esc 关闭 · 回到行走', P.rect.x + P.rect.w / 2, P.rect.y + P.rect.h - 14, 12, 'rgba(159,211,232,0.8)', 'center');
  }

  function panelTitleFish(s: SceneView<GameState> | null) {
    const i = farm.sel.fish;
    const pond = pondAt(s, i);
    const base = '池塘 ' + (i + 1) + ' · ' + zoneName(pondDepth(i));
    if (!pond || !pond.unlocked) return base + '（未解锁）';
    return base + ' · 容量 ' + pondTotal(pond) + '/' + pondCap(i, pond) + ' · Lv.' + Math.max(1, num(pond.level, 1));
  }

  function panelTitleKelp(s: SceneView<GameState> | null) {
    const i = farm.sel.kelp;
    const info = plotInfo(plotAt(s, i));
    if (!info) return '地块 ' + (i + 1) + ' · 空地';
    return '地块 ' + (i + 1) + ' · ' + info.name + (info.mature ? '（可收获）' : '（生长 ' + info.stage + '/' + info.days + ' 天）');
  }

  function panelSubtitle(s: SceneView<GameState> | null) {
    if (farm.mode === 'fish') {
      const pond = pondAt(s, farm.sel.fish);
      if (!pond || !pond.unlocked) return '解锁后可放鱼卵，隔天长成成鱼。';
      return '塘况：' + pondFishSummary(pond) + '。鱼卵库存 ' + eggStock(s) + ' 枚。';
    }
    const info = plotInfo(plotAt(s, farm.sel.kelp));
    if (!info) return '空地，可以播种（种子价目在选择浮层里）。';
    return info.mature ? '已经成熟，收获入账并附带材料。' : '按天生长，睡一觉推进一天。';
  }

  function drawPicker(ctx: CanvasRenderingContext2D, P: PickerLayout) {
    // 半透明遮罩
    ctx.fillStyle = 'rgba(2,10,18,0.7)';
    ctx.fillRect(0, 0, W, H);
    fillRound(ctx, P.rect.x, P.rect.y, P.rect.w, P.rect.h, 16, '#0d2a3d');
    strokeRound(ctx, P.rect.x, P.rect.y, P.rect.w, P.rect.h, 16, '#ffcf5c', 2);
    drawText(ctx, pickerTitle(), P.rect.x + 24, P.rect.y + 40, 20, '#ffcf5c');
    drawText(ctx, pickerHint(), P.rect.x + 24, P.rect.y + 70, 14, '#9fd3e8');
    drawButton(ctx, P.close);
    for (const row of P.rows) {
      fillRound(ctx, row.x, row.y, row.w, row.h, 8, 'rgba(27,79,114,0.5)');
      drawText(ctx, row.data.name, row.x + 14, row.y + row.h / 2 - 10, 16, '#dceef7');
      drawText(ctx, row.data.detail, row.x + 14, row.y + row.h / 2 + 12, 13, '#9fd3e8');
      if (row.place) drawButton(ctx, row.place);
      if (row.buy) drawButton(ctx, row.buy);
    }
  }

  return { drawLandInfo, drawPanel, drawPicker, drawSceneInfoStrip };
}

export type FarmPanelView = ReturnType<typeof createFarmPanelView>;
