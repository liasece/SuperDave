import type { HitRect } from '../contracts.ts';
import { pool } from '../../../drawing/coast-light.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import { W, CONFIG, ARCADE, EXIT, FILLER_HOUSES, LANTERN_POST_XS, BACK_PROPS, FRONT_PROPS } from '../model/config.ts';
import type { VillageQueries } from '../model/queries.ts';
import type { VillageSession } from '../model/session.ts';
import { createVillageBrushes } from './brushes.ts';
import { createVillageOverlays } from './overlays.ts';
import { createVillagePeople } from './people.ts';
import { drawPalace, drawVillageShallows } from './village-water.ts';
import { createVillageBuildings } from './village.ts';

export function createVillageRenderer(
  village: SceneView<VillageSession>,
  queries: VillageQueries,
  deps: Pick<DrawingPorts, 'actors' | 'model'>,
) {
  const brushes = createVillageBrushes();
  const buildings = createVillageBuildings(village, deps, brushes, queries);
  // 文字折行取决于画布字体，点击只使用最后一次完整绘制的按钮位置。
  const hits: HitRect[] = [];
  let paintedPanel = village.panel;
  const overlays = createVillageOverlays(village, queries, brushes, hits);
  const people = createVillagePeople(village, deps, queries, brushes);
  const {
    drawBackdrop,
    drawGround,
    drawBubbles,
    drawVillagePiece,
    drawHut,
    hutKeyFor,
    drawArcade,
    drawExitGate,
    drawLanterns,
  } = buildings;
  const { drawQuestBeam, drawHud, drawPrompt, drawBanner, drawMessages, drawPanel } = overlays;
  const { drawParticles, drawNpc, drawPlayer } = people;
  const { arcadeUnlocked, nearSpot } = queries;
  const { text } = brushes;

  function render(ctx: CanvasRenderingContext2D) {
    if (!ctx) return;
    hits.length = 0;
    paintedPanel = village.panel;

    drawBackdrop(ctx);
    drawPalace(ctx, deps.model, village.camera.x, village.t);

    ctx.save();
    ctx.translate(-Math.round(village.camera.x), 0);
    drawGround(ctx);
    drawQuestBeam(ctx);
    /* 建筑、道具、角色同表按脚线排序（drawWorldSortedVillage），旧版建筑层整层
     * 在角色之前画，玩家无论站多深都盖住全部建筑；气泡/粒子移到实体之后作
     * 镜头前的近层水雾。 */
    drawWorldSortedVillage(ctx);
    drawVillageShallows(ctx, deps.model, Math.round(village.camera.x), village.t);
    drawBubbles(ctx);
    drawParticles(ctx);
    ctx.restore();

    if (!village.panel) {
      drawHud(ctx);
      drawPrompt(ctx);
    }
    drawBanner(ctx);
    drawMessages(ctx);
    drawPanel(ctx);
  }

  /* 世界层同表排序：居民小屋、NPC 小屋、游戏厅、村门、村牌、灯笼、墙边道具、
   * 前景道具与全部角色按各自脚线（baseY / 角色 feet 落点）升序同表绘制。
   * 脚线小的（远）先画、脚线大的（近）后画：玩家走到深处经过灯笼/村牌时会被
   * 其杆身遮住小腿，走到房屋正面时被屋墙挡住（房屋 x 范围另有碰撞禁区，玩家
   * 不会站进屋内）。旧版是建筑整层→角色→前景道具三段固定顺序，玩家永远在
   * 所有建筑前面。前景道具脚线 666–680 大于行走带下沿 642，天然排在最后。 */
  function drawWorldSortedVillage(ctx: CanvasRenderingContext2D) {
    const hutPalettes = [
      ['#2f6f76', '#24565c', '#163a3f', '#f2c14e'],
      ['#8a5a30', '#6d4523', '#4a2e16', '#ff9f5a'],
      ['#5b4677', '#463458', '#2d2138', '#c9a6e8'],
    ];
    const fillerPal = ['#3d6b6a', '#2c4f4e', '#1d3436', '#f2c14e'];
    const items: Array<{ y: number; draw: () => void }> = [];

    /* ① 巷后居民小屋 */
    for (const f of FILLER_HOUSES) {
      items.push({
        y: f.baseY,
        draw: () => {
          if (!drawVillagePiece(ctx, f.key, f.x, f.baseY, f.h, f.aspect, !!f.flip, f.phase || 0)) {
            drawHut(ctx, f.x, f.baseY, Math.round(f.h * f.aspect), Math.round(f.h * 0.62), fillerPal, '');
          }
        },
      });
    }

    /* ② NPC 身份小屋：屋体以本人位置为中心（门口正对 NPC，与 Canvas 回落路径同口径；
     * 旧版左移 72px 让 NPC 站到右墙角、与门口脱节）。名字不再画在居中招牌上
     * （立绘会整块遮住牌面），改为屋顶上方的浮字标牌。 */
    for (let i = 0; i < village.npcs.length; i++) {
      const npc = village.npcs[i];
      const pal = hutPalettes[i % hutPalettes.length];
      const isElder = npc.id === 'elder';
      const hutH = isElder ? 215 : 208;
      const hutAspect = isElder ? 0.98 : 1.18;
      const hutBaseY = npc.y - 35;
      items.push({
        y: hutBaseY,
        draw: () => {
          const x = npc.x + (i%2 ? 48 : -48);
          pool(ctx,x,hutBaseY,142,27,'#14143cad');
          if (drawVillagePiece(ctx, hutKeyFor(npc.id), x, hutBaseY, hutH, hutAspect, false, i % 2 ? 0.5 : 0)) {
            pool(ctx,x,hutBaseY-46,75,68,'#ffbd6568');
          } else {
            drawHut(ctx, npc.x, npc.y - 6, 210, 128, pal, npc.name);
          }
        },
      });
    }

    /* ③ 游戏厅建筑与门头灯串同件：灯串是门头的一部分，挂在建筑正面上，
     * 按建筑脚线一起画（旧版按自身 baseY=556 排在建筑之前，灯串下沿被建筑盖住）。 */
    items.push({
      y: ARCADE.y,
      draw: () => {
        const cx = ARCADE.x;
        const baseY = ARCADE.y + 4;
        const arcadeH = 205;
        if (drawVillagePiece(ctx, 'scene:village_arcade', cx, baseY, arcadeH, 1.23, false, 0)) {
          const open = arcadeUnlocked(village.save);
          if (!open) {
            ctx.fillStyle = 'rgba(10,18,24,0.38)';
            ctx.fillRect(cx - Math.round(arcadeH * 1.23 * 0.5), baseY - Math.round(arcadeH * 0.97), Math.round(arcadeH * 1.23), Math.round(arcadeH * 0.3));
          }
          text(ctx, '游戏厅', cx, baseY - Math.round(arcadeH * 0.836) + 9, 27, '#ffffff', 'center', 'bold');
          text(ctx, open ? '营业中' : '信任度 ' + CONFIG.arcadeTrust + ' 开放', cx, baseY - Math.round(arcadeH * 0.62) + 4, 13, open ? '#2e7d5b' : '#a63d2e', 'center', 'bold');
        } else {
          drawArcade(ctx);
        }
        drawVillagePiece(ctx, 'scene:village_lantern_string', cx - 15, 556, 100, 2.56, false, 0);
      },
    });

    /* ④ 村口门 */
    items.push({
      y: EXIT.y,
      draw: () => {
        const cx = EXIT.x;
        const baseY = EXIT.y + 6;
        if (drawVillagePiece(ctx, 'scene:village_gate', cx, baseY, 200, 1.0, false, 0)) {
          text(ctx, '村口', cx, baseY - 136 + 5, 15, '#5a3d1a', 'center', 'bold');
          text(ctx, '离开', cx, baseY - 70, 13, 'rgba(255,233,184,0.85)', 'center', 'bold');
        } else {
          drawExitGate(ctx);
        }
      },
    });

    /* ⑤ 村牌：脚线 540，是巷中地标而非屋前前景——按脚线排在深处，玩家经过时
     * 会被牌面/立柱遮住。旧注释说它压在屋角前面，但旧实现画在建筑层、实际在
     * 角色之后，意图与实现互斥，现以脚线为准。 */
    items.push({
      y: 540,
      draw: () => {
        const signH = 118;
        if (drawVillagePiece(ctx, 'scene:village_sign', 634, 540, signH, 1.32, false, 0)) {
          text(ctx, '鲛人村', 634, 540 - Math.round(signH * 0.7) + 6, 19, '#3a2a14', 'center', 'bold');
        } else {
          ctx.fillStyle = '#8a7a58';
          ctx.fillRect(560, 430, 12, 92);
          ctx.fillRect(696, 430, 12, 92);
          ctx.fillStyle = '#a08e66';
          ctx.fillRect(544, 408, 180, 34);
          ctx.fillStyle = '#6c5c3e';
          ctx.fillRect(544, 442, 180, 8);
          text(ctx, '鲛人村', 634, 432, 20, '#2b2416', 'center', 'bold');
        }
      },
    });

    /* ⑥ 灯笼组（逐盏按脚线，两盏石灯笼夹村牌脚） */
    for (let i = 0; i < LANTERN_POST_XS.length; i++) {
      const lx = LANTERN_POST_XS[i];
      const flip = i % 2 === 1;
      items.push({
        y: 552,
        draw: () => {
          pool(ctx,lx,552,105,21,'#ffcd6a53');
          if (!drawVillagePiece(ctx, 'scene:village_lantern_post', lx, 552, 165, 0.53, flip, flip ? 0.5 : 0)) {
            drawLanterns(ctx);
          }
          pool(ctx,lx+(flip?-20:20),444,65,64,'#ffb14fa8');
        },
      });
    }
    items.push({ y: 556, draw: () => { drawVillagePiece(ctx, 'scene:village_lantern_stone', 520, 556, 76, 0.62, false, 0); } });
    items.push({ y: 556, draw: () => { drawVillagePiece(ctx, 'scene:village_lantern_stone', 748, 556, 76, 0.62, true, 0.5); } });

    /* ⑦ 墙边散布道具按各自脚线 */
    for (const p of BACK_PROPS) {
      items.push({
        y: p.baseY,
        draw: () => { drawVillagePiece(ctx, p.key, p.x, p.baseY, p.h, p.aspect, !!p.flip, p.phase || 0); },
      });
    }

    /* ⑧ 前景道具：脚线大于行走带下沿，排在所有角色之后，只压脚踝 */
    for (const p of FRONT_PROPS) {
      items.push({
        y: p.baseY,
        draw: () => { drawVillagePiece(ctx, p.key, p.x, p.baseY, p.h, p.aspect, !!p.flip, p.phase || 0); },
      });
    }

    /* ⑨ 角色：NPC 以 feet 落点（y+4）、玩家同样以 feet 落点入表，与建筑同表排序；
     * NPC 与玩家之间的先后仍由脚线决定（同深时入表顺序 NPC 在前、玩家在后）。 */
    const near = nearSpot();
    for (const npc of village.npcs) {
      if (Math.abs(npc.x - village.camera.x - W / 2) > W / 2 + 160) continue;
      items.push({ y: npc.y + 4, draw: () => drawNpc(ctx, npc, near === npc) });
    }
    if (village.player) {
      const pl = village.player;
      items.push({ y: pl.y + 4, draw: () => drawPlayer(ctx, pl) });
    }

    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
  }

  function hitTest(x: number, y: number) {
    if (paintedPanel !== village.panel) return null;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h.action;
    }
    return null;
  }

  return { render, hitTest };
}
