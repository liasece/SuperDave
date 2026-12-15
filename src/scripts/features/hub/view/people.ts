import { BUILDINGS } from '../../../data/hub.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import type { HubQueries } from '../model/queries.ts';
import type { HubSession } from '../model/session.ts';
import type { HubBrushes } from './brushes.ts';

export function createHubPeople(
  hub: SceneView<HubSession>,
  deps: Pick<DrawingPorts, 'actors'>,
  brushes: HubBrushes,
  queries: HubQueries,
) {
  const { setFont, roundRect, text } = brushes;
  const { depthScale } = queries;

  /* 达飞（武器工坊门前）：金发肥体加后背小背包（pack 在 person.ts 里是
   * torsoGroup 后侧 -Z 的静态组，转 π 不作用于正面模型，所以他在工坊前以
   * 正面朝向街道时背包在身后——背包的正确位置就是后背，胸口不背包）。 */
  function drawWorkshopDuff(ctx: CanvasRenderingContext2D) {
    if (!deps.actors || typeof deps.actors.drawCharacter !== 'function') return;
    const x = BUILDINGS.find(b => b.id === 'workshop')!.x;
    /* 工坊门前待客：正面站姿，脚线贴建筑墙根 516——与建筑同脚线排序，他会被
     * 玩家从身后遮住脚踝，正符合「站在店面前面」这一层关系。尺寸对齐据点
     * 人物家族（120×160 同村庄 NPC 高度），不放大抢玩家视觉权重。 */
    deps.actors.drawCharacter(ctx, 'duff', 'stand', {
      x: x + 58, y: 516 + 4,
      w: 108, h: 152,
      anchor: 'feet', tSec: hub.t, transition: true, transKey: 'hubDuff', shadow: true,
    });
    /* 名字牌：常驻一道小字比「走近了才知道是谁」更能读出此人身份；牌宽按
     * 实测文宽取整，与建筑浮字同口径（measureText），不估全角宽度。 */
    setFont(ctx, 13, true);
    const label = '达飞 · 武器工坊';
    const tw = Math.round(ctx.measureText(label).width) + 20;
    roundRect(ctx, x + 58 - tw / 2, 516 - 176, tw, 24, 8);
    ctx.fillStyle = 'rgba(8,25,38,0.82)';
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, label, x + 58, 516 - 176 + 12, 13, '#ffe9b8', 'center', 'bold');
  }

  /* 催债人（入口牌旁街口）：一身黑加墨镜加手杖的瘦高身影，常驻等待债务结算
   * 的剧情触发。与达飞同款绘制口径（同脚线排序、玩家可遮挡脚踝），只有
   * 人物与站位不同；名字牌同达飞口径（实测文宽），让他与结算对白的
   * 「催债人」称呼对上号。 */
  function drawHubCollector(ctx: CanvasRenderingContext2D) {
    if (!deps.actors || typeof deps.actors.drawCharacter !== 'function') return;
    const x = (BUILDINGS[0].x + BUILDINGS[1].x) / 2;
    deps.actors.drawCharacter(ctx, 'collector', 'stand', {
      x: x, y: 516 + 4,
      w: 100, h: 160,
      anchor: 'feet', tSec: hub.t, transition: true, transKey: 'hubCollector', shadow: true,
    });
    setFont(ctx, 13, true);
    const label = '催债人';
    const tw = Math.round(ctx.measureText(label).width) + 20;
    roundRect(ctx, x - tw / 2, 516 - 184, tw, 24, 8);
    ctx.fillStyle = 'rgba(8,25,38,0.82)';
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, label, x, 516 - 184 + 12, 13, '#ffe9b8', 'center', 'bold');
  }

  function drawPlayer(ctx: CanvasRenderingContext2D) {
    if (!hub.player) return;
    const p = hub.player;
    const s = depthScale(p.y);
    const moving = !!p.moving;
    /* 统一走 Actors 管道（与 village 同尺寸、同极性）：据点日常戴夫 120×160，
     * pose 按移动中/站定二选一。步态相位走按位移派生的 walkT（停步即冻结，
     * 不再用场景钟 t——那会让站定时行走相位也前进）；站定时喂场景钟 t 走呼吸。
     * 极性 farming 侧已统一为「模型朝左、朝右翻转」，这里入参 flip = 面向右。 */
    if (deps.actors && typeof deps.actors.drawCharacter === 'function') {
      /* state 显式给 daily：状态选模型戴夫日常侧面模型，无状态 stand 在潜泳状态
       * 登记缺失后本可落到日常首命中，但显式声明把取模意图写死在调用点上，
       * 状态表再改顺序也不会把站立戴夫换成潜泳横姿。 */
      deps.actors.drawCharacter(ctx, 'dave', moving ? 'walk' : 'stand', {
        state: 'daily',
        x: p.x,
        y: p.y + 4,
        w: 120 * s,
        h: 160 * s,
        anchor: 'feet',
        flip: p.facing > 0,
        tSec: moving ? (p.walkT || 0) : hub.t,
        transition: true,
        shadow: true,
      });
    }
  }

  return { drawWorkshopDuff, drawHubCollector, drawPlayer };
}

export type HubPeople = ReturnType<typeof createHubPeople>;
