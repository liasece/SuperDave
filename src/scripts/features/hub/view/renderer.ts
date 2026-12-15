import { BUILDINGS, HUB_LAYOUT, W } from '../../../data/hub.ts';
import { pool, poly } from '../../../drawing/coast-light.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import { HUB_FRONT_LAMPS } from '../model/config.ts';
import type { HubQueries } from '../model/queries.ts';
import type { HubSession } from '../model/session.ts';
import { createHubBrushes } from './brushes.ts';
import { createHubBuildings } from './buildings.ts';
import { drawHarbour, drawWharf } from './hub-view.ts';
import { createHubPanelView } from './panels.ts';
import { createHubPeople } from './people.ts';

export function createHubRenderer(
  hub: SceneView<HubSession>,
  queries: HubQueries,
  deps: Pick<DrawingPorts, 'actors' | 'model'>,
) {
  const brushes = createHubBrushes(hub, deps);
  const buildings = createHubBuildings(hub, deps, brushes);
  const panels = createHubPanelView(hub, queries, brushes);
  const people = createHubPeople(hub, deps, brushes, queries);
  const {
    drawBubblesLayer,
    drawHubPiece,
    drawParticlesLayer,
    drawSignText,
    drawBuildingOverlay,
    drawBuildingFrame,
  } = buildings;
  const { drawSleepOverlay, drawTopBar, drawPanel } = panels;
  const { nearSpot, buildingFrame } = queries;
  const { drawWorkshopDuff, drawHubCollector, drawPlayer } = people;

  function render(ctx: CanvasRenderingContext2D) {
    if (!ctx) return;
    // 世界层和海港绘制共用取整后的相机，避免移动时接缝在相邻像素之间抖动。
    const left = Math.round(hub.camera.x);
    ctx.save();
    ctx.translate(-left, 0);
    drawHarbour(ctx, left, hub.t, deps.model.modelFrame('scene:hub_lighthouse',112,240,0));
    drawBubblesLayer(ctx);
    drawWorldSorted(ctx);
    drawWharf(ctx,left);
    for (const x of [115,1010,1590,2310,3030,3990]) {
      if (x < left-102 || x > left+W+102) continue;
      pool(ctx,x,715,125,25,'#080e1cc0');
      drawHubPiece(ctx,'scene:hub_cargo',x,719,99,1.73,x%3===0,0);
    }
    drawParticlesLayer(ctx);
    drawSleepOverlay(ctx);
    ctx.restore();
    drawTopBar(ctx);
    if (hub.panel) drawPanel(ctx);
  }

  function drawWorldSorted(ctx: CanvasRenderingContext2D) {
    const near = nearSpot();
    const items: Array<{ y: number; draw: () => void }> = [];
    for (const b of BUILDINGS) {
      if (b.x < hub.camera.x - 160 || b.x > hub.camera.x + W + 160) continue;
      const lay = HUB_LAYOUT[b.id];
      const baseY = lay ? lay.baseY : 516;
      items.push({
        y: baseY,
        draw: () => {
          const isNear = near === b;
          const isPanelOpen = !!(hub.panel && BUILDINGS.find(x => x.panel === hub.panel!.type) === b);
          let drewModel = false;
          if (lay) {
            const r = lay.h * lay.aspect * .41;
            poly(ctx,'#4d273633',b.x-r,baseY-5,b.x+r,baseY-5,b.x+r-54,baseY+29,b.x-r-42,baseY+29);
            pool(ctx,b.x,baseY,r*1.44,26,'#2212238b');
            ctx.fillStyle = 'rgba(48,30,16,0.19)';
            ctx.beginPath();
            ctx.ellipse(b.x - 5, baseY, lay.h * lay.aspect * .47, 9, 0, 0, Math.PI * 2);
            ctx.fill();
            drewModel = drawHubPiece(ctx, lay.key, b.x, lay.baseY, lay.h, lay.aspect, !!lay.flip, lay.phase || 0);
            if (drewModel) {
              pool(ctx,b.x+36,baseY-46,54,47,'#ffbb5955');
              drawSignText(ctx, lay.key, b.x, lay.baseY, lay.h, lay.aspect, b.name);
              drawBuildingOverlay(ctx, b, isNear, isPanelOpen, lay.baseY - lay.h);
            }
          }
          if (!drewModel) {
            const f = buildingFrame(b);
            drawBuildingFrame(ctx, b, f.x, f.w, isNear, isPanelOpen);
          }
        },
      });
    }
    for (const lx of HUB_FRONT_LAMPS) {
      if (lx < hub.camera.x - 52 || lx > hub.camera.x + W + 52) continue;
      items.push({
        y: 690,
        draw: () => {
          /* 前景路灯：复用鲛人村灯笼杆单模（同为正面朝相机直渲染件）；取不到帧
           * 回落一根程序灯杆，保证前景层不因模型缺失整层消失。 */
          const drew = drawHubPiece(ctx, 'scene:village_lantern_post', lx, 690, 128, 0.53, lx % 1000 === 745, 0);
          pool(ctx, lx + (lx % 1000 === 745 ? -16 : 16), 608, 49, 54, '#ffd9738c');
          if (!drew) {
            ctx.fillStyle = '#2c2118';
            ctx.fillRect(lx - 3, 592, 6, 98);
            ctx.fillRect(lx - 14, 584, 28, 14);
            ctx.fillStyle = 'rgba(255,214,120,0.9)';
            ctx.fillRect(lx - 10, 588, 20, 8);
          }
        },
      });
    }
    /* 达飞在武器工坊门前（工坊建筑 x=1370，脚线同建筑墙根 516）：工坊面板
     * 本就叫向达飞买武器升级，他本人站在工坊前与面板指同一人。按脚线与
     * 建筑、玩家同表排序：玩家走到他身后会被建筑遮，玩家在他前面时他居中。 */
    if (hub.camera.x < 1510) items.push({ y: 516, draw: () => drawWorkshopDuff(ctx) });
    /* 催债人立在入口牌与码头之间的街口：他不是任何据点
     * 商店的店员，只在债务结算对白里出现，站在街口等待玩家走近时能读出
     * 「他一直在那儿等着收钱」这一层关系，比让他凭空出现在结算画面里更
     * 符合叙事。无面板无交互，只是站位常驻，与达飞同为据点氛围实体。 */
    if (hub.camera.x < 280) items.push({ y: 516, draw: () => drawHubCollector(ctx) });
    if (hub.player) {
      const py = hub.player.y;
      items.push({ y: py, draw: () => drawPlayer(ctx) });
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    /* 浮尘：近景低频粒子，画在世界排序之后（镜头前一层），位置由 t 确定性滚动 */
    ctx.fillStyle = 'rgba(255,244,200,0.4)';
    for (let i = 0; i < 22; i++) {
      const px = hub.camera.x + ((i * 173 + Math.floor(hub.t * 9) * (1 + (i % 3))) % (W + 120)) - 60;
      const py2 = 120 + ((i * 97) % 380);
      ctx.beginPath();
      ctx.arc(px, py2 + Math.sin(hub.t * 0.7 + i) * 6, 1.6 + (i % 3) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return render;
}
