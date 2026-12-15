import type { SceneView } from '../../../support/ports.ts';
import { grain, oval, wash } from '../../../drawing/coast-light.ts';
import type { DrawingPorts } from '../../../support/ports.ts';
import type { GameState } from '../../../support/types.ts';
import { PLOT_COUNT, LAND_U_MAX, LAND_V_MAX, LAND_PLOTS, LAND_SURFACE } from '../model/config.ts';
import type { FarmLayout } from '../model/layout.ts';
import type { FarmQueries } from '../model/queries.ts';
import type { FarmSession } from '../model/session.ts';
import type { FarmBrushes } from './brushes.ts';
import { courtyard, coop } from './coast-farm.ts';
import { drawCrop as drawCropModel, drawNutrientSign } from './farm-crops.ts';
import type { FarmPonds } from './ponds.ts';

export function createFarmLand(
  farm: SceneView<FarmSession>,
  deps: Pick<DrawingPorts, 'actors'>,
  layout: FarmLayout,
  queries: FarmQueries,
  ponds: FarmPonds,
  brushes: FarmBrushes,
) {
  const { landIso, landPlotKind, landPlotCenter, landPlotNutrient } = layout;
  const { plotAt, plotInfo } = queries;
  const { kelpPainter } = ponds;
  const { fillRound, drawText, modelFrameOrNull } = brushes;

  /* ---- land 陆地院落绘制（俯视斜面准等距，#95-#98/#284-#292/#477/#483） ---- */
  function landPoly(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }

  function landIsoRect(ctx: CanvasRenderingContext2D, u0: number, v0: number, u1: number, v1: number) {
    landPoly(ctx, [landIso(u0, v0), landIso(u1, v0), landIso(u1, v1), landIso(u0, v1)]);
  }

  function drawLandScene(ctx: CanvasRenderingContext2D, s: SceneView<GameState> | null) {
    courtyard(ctx, farm.elapsed);
    ctx.save();
    ctx.translate(0, 16);
    landIsoRect(ctx, -1.2, -1.2, LAND_U_MAX + 1.2, LAND_V_MAX + 1.2);
    ctx.fillStyle = '#6a5134';
    ctx.fill();
    ctx.restore();
    landIsoRect(ctx, -1.2, -1.2, LAND_U_MAX + 1.2, LAND_V_MAX + 1.2);
    ctx.fillStyle = '#8a6f47'; ctx.fill();
    landIsoRect(ctx, -0.8, -0.8, LAND_U_MAX + 0.8, LAND_V_MAX + 0.8);
    ctx.fillStyle = '#d7a254'; ctx.fill();
    ctx.save();
    ctx.clip();
    for (let i = 0; i < 900; i++) {
      const pt = landIso(grain(i)*11-0.5, grain(i+915)*8-0.5);
      ctx.fillStyle = i%3 ? '#90492431' : '#ffe19288';
      ctx.fillRect(pt.x, pt.y, 2 + grain(i+330)*7, 3);
    }
    ctx.restore();
    ctx.fillStyle = '#84a735';
    const ring: Array<[number, number, number, number]> = [
      [-1.2, -1.2, LAND_U_MAX + 1.2, -0.35], [-1.2, LAND_V_MAX + 0.35, LAND_U_MAX + 1.2, LAND_V_MAX + 1.2],
      [-1.2, -0.35, -0.35, LAND_V_MAX + 0.35], [LAND_U_MAX + 0.35, -0.35, LAND_U_MAX + 1.2, LAND_V_MAX + 0.35],
    ];
    for (const [u0, v0, u1, v1] of ring) { landIsoRect(ctx, u0, v0, u1, v1); ctx.fill(); }
    /* 灌溉水渠网（#292）：沿畦阵缝隙的青绿细带。 */
    for (let i = 0; i < 400; i++) {
      const u = i%2 ? (i%4 === 1 ? -.72 : 10.78) : grain(i)*11-0.5;
      const v = i%2 ? grain(i)*8-0.5 : (i%4 === 0 ? -.78 : 7.78);
      const pt = landIso(u,v);
      oval(ctx, i%3 ? '#4e882e' : '#acc63b', pt.x, pt.y, 6+grain(i)*10, 6);
      if(i%7===0) oval(ctx, i%3 ? '#ffdf74' : '#fe8341', pt.x, pt.y-5, 4, 4);
    }
    ctx.fillStyle = '#4e8778';
    for (const gu of [4.7, 7.3]) { landIsoRect(ctx, gu, 0.6, gu + 0.25, 7.0); ctx.fill(); }
    for (const gv of [3.15, 5.4]) { landIsoRect(ctx, 4.9, gv, 9.7, gv + 0.25); ctx.fill(); }

    /* 四类地块（#97）：菱形面 + 土沿，地表纯色分区（#98）。 */
    for (let i = 0; i < PLOT_COUNT; i++) {
      const lay = LAND_PLOTS[i];
      if (!lay) continue;
      const plot = plotAt(s, i);
      const info = plotInfo(plot);
      const kind = landPlotKind(plot, i);
      const surf = LAND_SURFACE[kind];
      landIsoRect(ctx, lay.u0, lay.v0, lay.u1, lay.v1);
      ctx.fillStyle = surf.edge; ctx.fill();
      ctx.save(); ctx.translate(0, -6);
      landIsoRect(ctx, lay.u0 + 0.08, lay.v0 + 0.08, lay.u1 - 0.08, lay.v1 - 0.08);
      ctx.fillStyle = surf.top; ctx.fill();
      ctx.clip();
      const wet = kind === 'hydro' || kind === 'paddy';
      const ctr = landPlotCenter(i);
      if (wet) wash(ctx,ctr.x-216,ctr.y-106,432,214,'#41877a67','#ffffff28','#0b464140');
      if (kind !== 'gravel') {
        const rows = i ? 5 : 10;
        for(let k=0;k<rows;k++) {
          const u=lay.u0+(lay.u1-lay.u0)*(k+.5)/rows;
          landIsoRect(ctx,u-.07,lay.v0,u+.07,lay.v1);
          ctx.fillStyle = surf.line; ctx.fill();
          landIsoRect(ctx,u+.07,lay.v0,u+.105,lay.v1);
          ctx.fillStyle = '#ffe29577';ctx.fill();
        }
      }
      for(let k=0;k<(i ? 60 : 130);k++){
        const p = landIso(lay.u0+grain(k+42)*(lay.u1-lay.u0), lay.v0+grain(k+215)*(lay.v1-lay.v0));
        if(wet) {
          ctx.fillStyle = '#d1fff266';
          ctx.fillRect(p.x+Math.sin(farm.elapsed+k)*4,p.y,grain(k)*16+3,2);
        } else oval(ctx,k%2?'#65493580':'#fff1b796',p.x,p.y,grain(k)*5+1,2);
      }
      ctx.restore();
      if (info) {
        for (let c = 0; c < 3; c++) for (let r = 0; r < 2; r++) {
          const u = lay.u0 + (lay.u1 - lay.u0) * (0.25 + c * 0.25);
          const v = lay.v0 + (lay.v1 - lay.v0) * (0.32 + r * 0.36);
          const p = landIso(u, v);
          const size = info.ratio < 0.34 ? 20 : (info.ratio < 0.7 ? 32 : 44);
          if (kind === 'paddy') {
            ctx.fillStyle = '#e8c85a';
            for (let b2 = 0; b2 < 3; b2++) ctx.fillRect(p.x - 3 + b2 * 3, p.y - size, 2, size);
            ctx.beginPath(); ctx.arc(p.x, p.y - size - 2, 4, 0, Math.PI * 2); ctx.fill();
          } else {
            drawCropModel(ctx, Math.round(p.x), Math.round(p.y), info.cropId, info.ratio, kelpPainter(ctx));
          }
        }
      } else {
        const c = landPlotCenter(i);
        fillRound(ctx, c.x-39, c.y-15, 78, 27, 8, '#30281dc4');
        drawText(ctx, lay.label, c.x, c.y-1, 15, '#fff2c0', 'center');
      }
      const nc = landIso(lay.u0,lay.v0);
      drawNutrientSign(ctx, nc.x - (i===7 ? 87 : 0), nc.y + (i === 7 ? -6 : 2), landPlotNutrient(plot, i), 90);
    }

    drawLandChickenCoop(ctx);   // #284
    drawLandSprinkler(ctx);     // #285
    drawLandWaterWheel(ctx);    // #97 水车在水田边
    drawLandScatter(ctx);       // #289 警示牌/水桶/稻草堆
    drawLandNPC(ctx);           // #286 两名蹲姿劳作 NPC
    /* 玩家俯视背面（#483）：深度恒定无伪缩放（#477），以等距坐标落点绘制。 */
    if (farm.player) checkLandSel(ctx);
    drawPlayerLand(ctx);
    const bloom = modelFrameOrNull('scene:farm_garden', 180, 200);
    if (bloom) {
      for (const [x,y,h] of [[-35,518,226],[94,585,142],[215,590,172],[1000,615,150],[1139,507,234],[1190,622,127]]) {
        ctx.drawImage(bloom,x,y,h*.9,h);
      }
    }
  }

  function checkLandSel(ctx: CanvasRenderingContext2D) {
    const i = farm.panelOpen ? farm.sel.kelp : farm.nearIdx;
    const lay = LAND_PLOTS[i];
    if (!lay) return;
    landIsoRect(ctx, lay.u0 - 0.1, lay.v0 - 0.1, lay.u1 + 0.1, lay.v1 + 0.1);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
  }

  function drawLandChickenCoop(ctx: CanvasRenderingContext2D) {
    const base = landIso(8.9, -.14);
    coop(ctx, base.x, base.y);
    const cols = ['#ffffff', '#c0392b', '#2b2b2b'];
    for (let i = 0; i < 11; i++) {
      const u = 7.4 + grain(i+39)*2.65, v = .1 + grain(i)*.91;
      const p = landIso(u, v);
      const bob = Math.abs(Math.sin(farm.elapsed * 3 + i * 1.7)) * 3;
      oval(ctx,'#6239136b',p.x,p.y,10,3);
      oval(ctx,cols[i%3],p.x+5,p.y-12-bob,5,5);
      oval(ctx,'#ec442f',p.x+5,p.y-17-bob,4,2);
      ctx.fillStyle = cols[i % 3];
      ctx.beginPath(); ctx.ellipse(p.x, p.y - 6 - bob, 8, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(p.x - 2, p.y - 2 - bob, 4, 4);
      ctx.fillStyle = '#e8a13c'; ctx.fillRect(p.x + 9, p.y - 12 - bob, 4, 2);
    }
  }

  function drawLandSprinkler(ctx: CanvasRenderingContext2D) {
    const c = landIso(6.3, 5.0);
    const ang = farm.elapsed * 0.9;
    ctx.strokeStyle = 'rgba(220,245,255,0.75)'; ctx.lineWidth = 2;
    for (let k = 0; k < 14; k++) {
      const a = ang + (k - 7) * 0.07;
      const len = 52 + Math.sin(farm.elapsed * 2 + k) * 4;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 6);
      ctx.lineTo(c.x + Math.cos(a) * len, c.y - 6 + Math.sin(a) * len * 0.35);
      ctx.stroke();
    }
    ctx.fillStyle = '#3a4a55'; ctx.fillRect(c.x - 4, c.y - 14, 8, 14);
    ctx.fillStyle = '#8aa0ad'; ctx.fillRect(c.x - 3, c.y - 20, 6, 6);
  }

  function drawLandWaterWheel(ctx: CanvasRenderingContext2D) {
    const c = landIso(0.2, 3.6);
    const rot = farm.elapsed * 0.55;
    ctx.strokeStyle = '#6b4e33'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(c.x, c.y - 16, 18, 0, Math.PI * 2); ctx.stroke();
    for (let k = 0; k < 6; k++) {
      const a = rot + (k / 6) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(c.x, c.y - 16); ctx.lineTo(c.x + Math.cos(a) * 18, c.y - 16 + Math.sin(a) * 18); ctx.stroke();
    }
    ctx.fillStyle = '#54402a'; ctx.fillRect(c.x - 3, c.y - 16, 6, 6);
  }

  function drawLandScatter(ctx: CanvasRenderingContext2D) {
    const spots = [landIso(1.4, 6.4), landIso(4.8, 6.5), landIso(9.5, 6.4), landIso(0.3, 1.2)];
    ctx.fillStyle = '#7d5c3d';
    for (const p of spots) { ctx.beginPath(); ctx.ellipse(p.x, p.y - 4, 12, 6, 0, 0, Math.PI * 2); ctx.fill(); }
    const warn = landIso(4.6, 0.7);
    ctx.fillStyle = '#54402a'; ctx.fillRect(warn.x - 2, warn.y - 22, 4, 22);
    ctx.fillStyle = '#e8c85a'; ctx.beginPath();
    ctx.moveTo(warn.x, warn.y - 34); ctx.lineTo(warn.x + 10, warn.y - 14); ctx.lineTo(warn.x - 10, warn.y - 14); ctx.closePath(); ctx.fill();
    drawText(ctx, '!', warn.x, warn.y - 21, 12, '#3a2c14', 'center');
    for (const p of [landIso(2.8, 6.6), landIso(8.0, 6.6)]) {
      ctx.fillStyle = '#8aa0ad'; ctx.fillRect(p.x - 5, p.y - 14, 10, 14);
      ctx.strokeStyle = '#5d6b74'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y - 20); ctx.lineTo(p.x + 7, p.y - 14); ctx.stroke();
    }
  }

  function drawLandNPC(ctx: CanvasRenderingContext2D) {
    const AC = deps.actors;
    if (!AC || typeof AC.drawCharacter !== 'function') return;
    for (const anchor of [{ id: 'grower', u: 1.9, v: 4.3 }, { id: 'gardener', u: 4.48, v: 1.89 }]) {
      const p = landIso(anchor.u, anchor.v);
      AC.drawCharacter(ctx, anchor.id, 'tend', {
        state: 'landFarm',
        x: Math.round(p.x), y: Math.round(p.y), w: 82, h: 96,
        anchor: 'feet', tSec: farm.elapsed + anchor.u, shadow: true,
      });
    }
  }

  function drawPlayerLand(ctx: CanvasRenderingContext2D) {
    const p = farm.player;
    if (!p) return;
    const iso = landIso(farm.landU, farm.landV);
    const moving = !!p.moving;
    const tSec = moving ? p.walk : farm.elapsed;
    const AC = deps.actors;
    if (AC && typeof AC.drawCharacter === 'function') {
      try {
        /* 等距俯视用背面状态（landFarm 的 landWalk/landStand）：玩家在院落里
         * 朝深处走时观众看到后背，朝镜头走时同一背面模型转 π 后仍是后背——
         * 等距俯视里人物朝向只靠模型背面轮廓读，不翻转镜像，因为镜像会把草帽
         * 的左右位置颠倒。原先误用侧面 daily 模型，草帽侧面在等距面里
         * 读成横躺的帽檐，与地块投影完全脱节。 */
        AC.drawCharacter(ctx, 'dave', moving ? 'landWalk' : 'landStand', {
          state: 'landFarm',
          x: Math.round(iso.x), y: Math.round(iso.y) + 2, w: 120, h: 160,
          anchor: 'feet', tSec, transition: true, shadow: true,
        });
        return;
      } catch (e) { /* 同 drawPlayer 口径：异常留白 */ }
    }
    /* Actors 不可用时俯视背面色块兜底（头、肩、衣身三块读俯视）。 */
    ctx.fillStyle = '#e8b98a'; ctx.beginPath(); ctx.arc(iso.x, iso.y - 34, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a5a8a'; ctx.fillRect(iso.x - 12, iso.y - 26, 24, 28);
    ctx.fillStyle = '#c0392b'; ctx.fillRect(iso.x - 8, iso.y - 22, 16, 18);
  }

  return { drawLandScene };
}

export type FarmLand = ReturnType<typeof createFarmLand>;
