import type { SceneView } from '../../../support/ports.ts';
import type { DrawingPorts } from '../../../support/ports.ts';
import type { GameState } from '../../../support/types.ts';
import { W, PLOT_COUNT, TANK_W, TANK_H, TANK_BOTTOM, BED3D_W, BED3D_H, BED3D_BOTTOM } from '../model/config.ts';
import type { FarmLayout } from '../model/layout.ts';
import type { FarmQueries } from '../model/queries.ts';
import type { FarmSession } from '../model/session.ts';
import { createFarmBackdrop } from './backdrop.ts';
import { createFarmBrushes } from './brushes.ts';
import { createFarmLand } from './land.ts';
import { createFarmPanelView } from './panels.ts';
import { createFarmPonds } from './ponds.ts';

export function createFarmRenderer(
  farm: SceneView<FarmSession>,
  queries: FarmQueries,
  layout: FarmLayout,
  deps: Pick<DrawingPorts, 'actors' | 'model'>,
) {
  const brushes = createFarmBrushes(farm, deps);
  const ponds = createFarmPonds(farm, brushes, queries, layout);
  const land = createFarmLand(farm, deps, layout, queries, ponds, brushes);
  const panels = createFarmPanelView(farm, queries, brushes, layout);
  const backdrop = createFarmBackdrop(farm, brushes, layout);
  const { drawLandScene } = land;
  const { buildLayout, depthScale, targetCenter, visibleInFarm, pondCenterX, plotCenterX } = layout;
  const { drawLandInfo, drawPanel, drawPicker, drawSceneInfoStrip } = panels;
  const { drawWorldBackdrop } = backdrop;
  const { textWidth, fillRound, strokeRound, drawText, drawSprite } = brushes;
  const { clamp, farmPondDefs } = queries;
  const { drawOnePond, drawOneKelpBed, kelpPainter, drawFarmProps, drawFarmForeground } = ponds;

  function render(ctx: CanvasRenderingContext2D) {
    if (!ctx) return;
    const s = farm.save;
    if (farm.mode === 'land') {
      /* land 俯视斜面：一屏整场、相机恒 0，世界坐标即屏幕坐标（#95/#96）。 */
      drawLandScene(ctx, s);
      drawFx(ctx);
      drawFlyers(ctx);
      const Ll = buildLayout();
      drawLandInfo(ctx, s, Ll);
      drawInteractHint(ctx);
      if (Ll.panel) drawPanel(ctx, s, Ll.panel);
      if (Ll.picker) drawPicker(ctx, Ll.picker);
      return;
    }
    /* 世界层统一平移：背景、池塘/地块、fx、飞包起点都在世界坐标里画，
     * 只有镜头这一处偏移；顶栏、面板、浮层在 restore 后按屏幕坐标画。 */
    ctx.save();
    ctx.translate(-Math.round(farm.camera.x), 0);
    drawWorldBackdrop(ctx);
    drawWorldSortedFarm(ctx, s);
    drawFx(ctx);
    drawFlyers(ctx);
    ctx.restore();

    const L = buildLayout();
    drawSceneInfoStrip(ctx, s, L);
    drawInteractHint(ctx);
    if (L.panel) drawPanel(ctx, s, L.panel);
    if (L.picker) drawPicker(ctx, L.picker);
  }

  /* 戴夫（walk/stand 走统一管道，脚锚）：输入只分走/站两态，
   *  moving 由速度模长判定（与 village 的帧差判定同效：抵墙停速即站定）。 */
  function drawPlayer(ctx: CanvasRenderingContext2D) {
    const p = farm.player;
    if (!p) return;
    const s = depthScale(p.y);
    const moving = !!p.moving;
    const pose = moving ? 'walk' : 'stand';
    const tSec = moving ? p.walk : farm.elapsed; // walk 已按真实位移与新步态标定累积（见 update），用 animT 会让慢走与快走同频、起步滑步
    const AC = deps.actors;
    if (AC && typeof AC.drawCharacter === 'function') {
      try {
        /* state 显式 daily：鱼场/海藻是侧面横向带，与据点日常同一种戴夫，
         * 显式声明避免配置表顺序变动把站立误落到潜泳模型。 */
        AC.drawCharacter(ctx, 'dave', pose, {
          state: 'daily',
          x: p.x, y: p.y + 4, w: Math.round(120 * s), h: Math.round(160 * s),
          anchor: 'feet', flip: p.facing > 0, tSec: tSec, transition: true, shadow: true,
        });
        return;
      } catch (e) { /* Actors 异常时留白，不用色块小人掩盖故障（与 village 同口径） */ }
    }
  }

  /* 最近目标的交互提示（屏幕坐标，挂在目标头顶上方，跟随镜头一起飘） */
  function drawInteractHint(ctx: CanvasRenderingContext2D) {
    if (farm.panelOpen || farm.picker || farm.nearIdx < 0 || !farm.player) return;
    const c = targetCenter(farm.nearIdx);
    const sx = Math.round(c.x - farm.camera.x);
    if (sx < -260 || sx > W + 260) return;
    const label = farm.mode === 'fish' ? '按 E 管理池塘' : '按 E 管理地块';
    const topY = farm.mode === 'land' ? Math.max(110, Math.round(c.y - 201)) : (farm.mode === 'fish' ? (TANK_BOTTOM - TANK_H - 58) : (BED3D_BOTTOM - BED3D_H - 79));
    const w = Math.round(textWidth(label, 15)) + 28;
    const bob = Math.round(Math.sin(farm.elapsed * 2.2) * 3);
    fillRound(ctx, sx - w / 2, topY + bob, w, 32, 10, 'rgba(8,25,38,0.88)');
    strokeRound(ctx, sx - w / 2, topY + bob, w, 32, 10, '#ffd166', 2);
    drawText(ctx, label, sx, topY + bob + 16, 15, '#ffe9b8', 'center');
  }

  /* #84-#86 粒子层：粒子坐标已是世界坐标（fxBurst/spawnScatter 的调用点
   * 都传入 pondCenter/plotCenter 的世界中心），当前 translate(-camera.x)
   * 的画布变换下直接画即与水箱/床面对齐，不再逐粒减镜头。 */
  function drawFx(ctx: CanvasRenderingContext2D) {
    for (const p of farm.fx) {
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* #85 收获飞包：0–0.25s 拔起放大（从地块中心长出），随后沿弧线飞向
   * 左上背包区（顶栏现金处附近）并缩小消失。计数弹跳在 drawTopBar 读取
   * flyers 存在期间做（见 drawTopBar），残影不回写任何库存。
   * flyers 仍是世界坐标起点（x0/y0 来自 plotCenter），本函数在世界层变换下
   * 执行：起飞段贴着床面收割点，飞包轨迹的终点是顶栏现金处——世界层里
   * 现金锚点随镜头行走不固定，故终点取「当前镜头左上方的现金位」，
   * 即 camera.x+330，与旧版屏幕坐标 (330,44) 的视觉落点完全一致。 */
  function drawFlyers(ctx: CanvasRenderingContext2D) {
    for (const f of farm.flyers) {
      const k = clamp(f.age / f.life, 0, 1);
      const lift = k < 0.33 ? (k / 0.33) : 1;
      const sx = f.x0;
      const sy = f.y0 - lift * 26;
      const tx = farm.camera.x + 330, ty = 44;
      const ease = 1 - Math.pow(1 - Math.max(0, (k - 0.33) / 0.67), 2);
      const arcY = -Math.sin(ease * Math.PI) * 60;
      const px = sx + (tx - sx) * ease;
      const py = sy + (ty - sy) * ease + arcY;
      const sz = (28 + lift * 22) * (k > 0.8 ? Math.max(0.2, 1 - (k - 0.8) / 0.2 * 0.8) : 1);
      ctx.save();
      ctx.globalAlpha = 1 - k * 0.25;
      if (f.icon && drawSprite(ctx, f.icon, px, py, Math.round(sz), Math.round(sz), false)) {
        ctx.restore();
        continue;
      }
      ctx.fillStyle = f.color;
      ctx.fillRect(Math.round(px - sz / 2), Math.round(py - sz / 2), Math.round(sz), Math.round(sz));
      ctx.restore();
    }
  }

  function drawWorldSortedFarm(ctx: CanvasRenderingContext2D, s: SceneView<GameState> | null) {
    const items: Array<{ y: number; draw: () => void }> = [];
    if (farm.mode === 'fish') {
      const n = Math.min(6, farmPondDefs().length);
      for (let i = 0; i < n; i++) {
        if (!visibleInFarm(pondCenterX(i), TANK_W)) continue;
        const idx = i;
        items.push({ y: TANK_BOTTOM, draw: () => drawOnePond(ctx, s, idx) });
      }
    } else {
      for (let i = 0; i < PLOT_COUNT; i++) {
        if (!visibleInFarm(plotCenterX(i), BED3D_W)) continue;
        const idx = i;
        items.push({ y: BED3D_BOTTOM, draw: () => drawOneKelpBed(ctx, s, idx, kelpPainter(ctx)) });
      }
    }
    const propBottom = farm.mode === 'fish' ? 500 : 520;
    items.push({ y: propBottom, draw: () => drawFarmProps(ctx) });
    if (farm.player) {
      const pl = farm.player;
      items.push({ y: pl.y, draw: () => drawPlayer(ctx) });
    }
    items.push({ y: 702, draw: () => drawFarmForeground(ctx) });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
  }

  return render;
}
