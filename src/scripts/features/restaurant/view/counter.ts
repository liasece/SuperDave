import { SEAT_XS } from '../../../data/restaurant-layout.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import {
  CONFIG,
  CHEF_FEET_Y,
  SERVE_FEET_Y,
  COUNTER_FRONT_TOP_Y,
  COUNTER_TOP_BACK_Y,
  COUNTER_PLATE_Y,
  COUNTER_PANEL_BOTTOM_Y,
} from '../model/config.ts';
import type { RestaurantQueries } from '../model/queries.ts';
import type { RestaurantSession } from '../model/session.ts';
import type { RestaurantBrushes } from './brushes.ts';
import type { RestaurantCustomers } from './customers.ts';
import { drawJoinery } from './restaurant-light.ts';

export function createRestaurantCounter(
  shop: SceneView<RestaurantSession>,
  deps: Pick<DrawingPorts, 'actors'>,
  brushes: RestaurantBrushes,
  customers: RestaurantCustomers,
  queries: RestaurantQueries,
) {
  const { drawSushiIcon, starPath } = brushes;
  const { drawDirtyPlates } = customers;
  const { clamp } = queries;

  function drawCounter(ctx: CanvasRenderingContext2D) {
    drawJoinery(ctx, COUNTER_FRONT_TOP_Y, COUNTER_PANEL_BOTTOM_Y - COUNTER_FRONT_TOP_Y, shop.save?.restaurant?.counterFinish);
  }

  /* 台面物件层：画在柜台面板之后、顾客之前。俯视后物件统一落在台面顶面带
   * （盘位行 COUNTER_PLATE_Y 穿过的那条线，托盘菜例外停在前缘行）：托盘里的菜
   * 搁在戴夫手边（台面沿）、茶壶茶杯在倒茶戴夫与顾客之间、脏盘停在座位前的
   * 台面上、清桌刷子沿台面横扫。正面版时这四样画在面板正面中段或戴夫之前，
   * 被柜台和顾客各盖一半；俯视露出台面后改搁在顶面上，正好与背景餐具同层。 */
  function drawCounterTopItems(ctx: CanvasRenderingContext2D) {
    // 端盘戴夫托盘上的寿司：只在 toSeat 画，落点贴台面沿随戴夫 x 平移
    var a = shop.night.serveAnim;
    if (a && a.phase === 'toSeat' && shop.recipes[a.recipe]) {
      drawSushiIcon(ctx, shop.recipes[a.recipe], a.x - 18, COUNTER_FRONT_TOP_Y - 36, 36); // 托盘菜停在台面前缘：图标底边正落前缘行，随戴夫 x 平移
    }
    drawTeaOverlay(ctx);
    drawDirtyPlates(ctx);
    drawCleanFx(ctx);
  }

  /* 班乔（主厨）与艾拉（店员）在柜台之后分列两侧，和画面的站立戴夫同处后厨平面：
   * 戴夫居中是帮厨，班乔（右侧）是戴高帽的站立主厨，艾拉（左侧）是穿围裙收银的
   * 店员。两人与戴夫共用柜台面板遮挡口径（本函数画在 drawCounter 之前），腰线
   * 以下被台面前缘盖住；三人的站位错开 240px，不与居中戴夫重叠，也不与顾客车道
   * 的吧凳抢位。尺寸略低于戴夫（126x176 对 128x180）：主厨与店员是陪衬不是主角。
   * 两人常驻在场（不随判定走位）：戴夫去端盘/倒茶时后厨不空，仍有两人在台面后。
   * 催债人不进餐厅常驻：他只在结算对白里出现（GAME_DATA 的催债人台词），
   * 实体常驻于据点入口牌旁（见 hubscene 的 collector 站位），避免营业时店里
   * 站着一个与剧情无关的黑衣人。艾拉/班乔此前只有头像模型没有场景实体，
   * restaurant chrome 的员工标签点名艾拉、账户图标点名班乔，两人必须有身体。 */
  function drawCounterSideStaff(ctx: CanvasRenderingContext2D) {
    var A = deps.actors || null;
    if (!A || typeof A.drawCharacter !== 'function') return;
    var w = 140, h = 196;
    var staff = [
      { id: 'ella', x: CONFIG.VIEW_W / 2 - 240, phase: 1.7, key: 'restElla' },
      { id: 'bancho', x: CONFIG.VIEW_W / 2 + 250, phase: 0.6, key: 'restBancho' },
    ];
    for (var i = 0; i < staff.length; i++) {
      var s = staff[i];
      var bob = Math.round(Math.sin(shop.night.anim * 1.2 + s.phase) * 3);
      var yTop = CHEF_FEET_Y - h + bob;
      try {
        A.drawCharacter(ctx, s.id, 'stand', {
          x: s.x, y: yTop + h / 2, w: w, h: h, anchor: 'center', tSec: shop.night.anim + s.phase,
          transition: true, transKey: s.key,
        });
      } catch (e) { /* Actors 异常时本帧跳过该店员本体，柜台与结算逻辑不受影响 */ }
    }
  }

  function drawChef(ctx: CanvasRenderingContext2D) {
    /* 站立厨师与端盘/倒茶的戴夫互斥：端茶或端盘进行时本函数不画，避免画面中心
     * 同时站着两个戴夫（旧版回程戴夫走向待命点 640 时与站立厨师叠在一起）。
     * 三位戴夫共用同一高度家族（128x180 站立 / 118x160 行走，与顾客 108x156 同量级；
     * 旧版站立 176x240 是同场的一倍身高）。 */
    if (shop.night.serveAnim || shop.night.teaAnim) return;
    var w = 149, h = 207;
    var cx = CONFIG.VIEW_W / 2;
    var xShift = 0;
    var leanDeg = 0;
    var toolY = 0;
    var bob = Math.round(Math.sin(shop.night.anim * 1.2) * 3); // chef 轻微起伏，避免立绘死板；取整保证落点为整数
    var y = CHEF_FEET_Y - h + bob; // 顶行 = 车道脚线减身高（身高不变），胸口以上正对台面带
    var saved = false;

    if (shop.night.cook) {
      // 切菜：厨师随火候节拍前后小幅俯身，判定面板负责提示，这里只做身体语言。
      leanDeg = Math.sin(shop.night.anim * 7) * 3;
      xShift = Math.round(Math.sin(shop.night.anim * 7) * 3);
      toolY = Math.round(Math.abs(Math.sin(shop.night.anim * 7)) * 7); // 切菜 ω=7（约 0.9 秒一刀），原 5.5 略慢导致刀光与判定节拍脱钩感
      ctx.save();
      saved = true;
      ctx.translate(cx, y + h * 0.62);
      ctx.rotate(leanDeg * Math.PI / 180);
      ctx.translate(-cx, -(y + h * 0.62));
    } else if (shop.night.anim % 6 < 0.83) {
      // 待客小动作：磨刀——短促前后摆动，不引入新帧，也不占用判定状态。
      leanDeg = Math.sin(shop.night.anim * 4.5) * 2;
      xShift = Math.round(Math.sin(shop.night.anim * 4.5) * 2);
      toolY = 3;
      ctx.save();
      saved = true;
      ctx.translate(cx, y + h * 0.62);
      ctx.rotate(leanDeg * Math.PI / 180);
      ctx.translate(-cx, -(y + h * 0.62));
    } else if (shop.night.anim % 7.5 < 0.75) {
      // 摆盘等待：手臂高度的轻微上下点动，几秒后回到待客磨刀。
      toolY = Math.round(Math.sin(shop.night.anim * 3) * 3);
    }

    var x = Math.round(cx - w / 2) + xShift;
    /* 角色模型不可用时不画本体：刀光 overlay 仍可
     * 画，但不自建色块占位——占位职责已经统一收敛到 Actors 内部。 */
    var A = deps.actors || null;
    if (A && typeof A.drawCharacter === 'function') {
      try {
        A.drawCharacter(ctx, 'dave', 'chef', {
          state: 'chefFront',
          x: x + w / 2, y: y + h / 2, w: w, h: h, anchor: 'center', tSec: shop.night.anim,
          /* 与出菜绘制同帧并存（吧台厨师与端盘行走的戴夫），混合键必须
           * 分开：共用同键时每帧两种姿态交替写状态，会误触发交叉淡化闪烁。 */
          transition: true, transKey: 'daveRestChef',
        });
      } catch (e) { /* Actors 异常时本帧跳过本体，overlay 与结算逻辑不受影响 */ }
    }
    if (shop.night.cook || shop.night.anim % 6 < 0.83) {
      // 程序化厨具提示：切菜火花与磨刀闪光都用短线绘制，不新增美术资源。
      // 落点贴台面后缘（厨师手边的切菜带）：俯视后站位手位被面板遮住，
      // 刀光落在后缘行附近读作在台面上切菜，不再随被遮的手位沉下。
      var tx = cx + 48 + xShift;
      var ty = COUNTER_TOP_BACK_Y + 10 + toolY;
      ctx.strokeStyle = shop.night.cook ? '#ffd166' : '#cfd8e3';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(tx - 16, ty);
      ctx.lineTo(tx + 22, ty - 7);
      ctx.stroke();
      if (shop.night.cook && ((shop.night.anim * 6) | 0) % 2 === 0) {
        ctx.strokeStyle = '#ffb27a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx + 10, ty - 3);
        ctx.lineTo(tx + 22, ty - 12);
        ctx.moveTo(tx + 16, ty);
        ctx.lineTo(tx + 28, ty - 5);
        ctx.stroke();
      }
    }
    if (saved) ctx.restore();
  }

  /* 戴夫出菜行走绘制在顾客之前：serveAnim 仍属于 pickup 的视觉层。
   * 盘子在 drop 阶段降到桌前，随后戴夫空手回吧台；顾客 pickupTimer 不受此影响。
   * 平移阶段（toSeat/toChef）用侧面端盘行走模型 chefWalk（自带托盘与步态
   * bob），walkT 由 updateServeAnim 按真实路程累进、朝向按最近位移定；
   * 到座静止（drop）切回正面站立 chef。可辨识这道菜的寿司图标只在 toSeat
   * 叠加在模型托盘上方一小块——模型托盘只画空盘、不认菜种，图标在这里
   * 不是手绘身体部件而是菜品信息；手绘托盘椭圆与手工 bob 已随之删去。
   * 与 drawChef 的厨师站立绘制同帧并存（渲染顺序中 drawChef 在前、本
   * 函数在后），因此混合键用独立的 'daveRestServe'：本函数的混合只跟
   * 踪 chefWalk 与放下阶段 chef 之间的切换，drawChef 用 'daveRestChef'
   * 自行跟踪；若两处共用同键，每帧交替写入状态会误触发交叉淡化。 */
  function drawServeAnim(ctx: CanvasRenderingContext2D) {
    var a = shop.night.serveAnim;
    if (!a) return;
    var w = 118, h = 160;
    // 后厨人物按台面后缘裁切，托盘上的菜另在台面上绘制。
    var groundY = SERVE_FEET_Y;
    var walking = a.phase === 'toSeat' || a.phase === 'toChef';
    var A = deps.actors || null;
    if (A && typeof A.drawCharacter === 'function') {
      try {
        if (walking) {
          A.drawCharacter(ctx, 'dave', 'chefWalk', {
            state: 'chef',
            x: a.x, y: groundY, w: w, h: h, anchor: 'feet',
            flip: (a.walkDir || 1) > 0, tSec: a.walkT || 0,
            transition: true, transKey: 'daveRestServe',
          });
        } else {
          A.drawCharacter(ctx, 'dave', 'chef', {
            state: 'chefFront',
            x: a.x, y: groundY, w: w, h: h, anchor: 'feet', tSec: shop.night.anim,
            transition: true, transKey: 'daveRestServe',
          });
        }
      } catch (e) { /* Actors 异常时跳过戴夫本体，托盘图标与省略符仍可画 */ }
    }
    /* 托盘上的菜由 drawCounterTopItems 在柜台面板之后画（贴台面沿），本函数只画
     * 柜台后的身体；身体先画、面板随后遮下半身，图标晚画才不被面板盖住。 */
    if (a.phase === 'drop') {
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('…', a.x, groundY - h - 8); // 放盘省略符贴头顶上方：随车道脚线走，旧行 394 = 脚线 562 减头高 160 再减 8
      ctx.textAlign = 'left';
    }
  }

  /* 倒茶戴夫本体：站在柜台后（脚线 SERVE_FEET_Y，与站立厨师/端盘戴夫同一平面），位于
   * 顾客左侧探身倒茶；茶壶与水流由 drawTeaOverlay 在柜台面板之后画（在台面上方）。
   * 旧版只画悬空茶壶、没有人，水流落点还在顾客胸口（528）。 */
  function drawTeaAnim(ctx: CanvasRenderingContext2D) {
    var a = shop.night.teaAnim;
    if (!a || !a.customer) return;
    var c = a.customer;
    var A = deps.actors || null;
    if (A && typeof A.drawCharacter === 'function') {
      try {
        A.drawCharacter(ctx, 'dave', 'chef', {
          state: 'chefFront',
          x: c.x - 82, y: SERVE_FEET_Y, w: 118, h: 160, anchor: 'feet', tSec: shop.night.anim, // 脚线同端盘车道：倒茶与出菜不漂移高度
          transition: true, transKey: 'daveRestTea',
        });
      } catch (e) { /* Actors 异常跳过本体，茶壶叠层仍由台面层画 */ }
    }
  }

  function drawTeaOverlay(ctx: CanvasRenderingContext2D) {
    var a = shop.night.teaAnim;
    if (!a || !a.customer) return;
    var c = a.customer;
    var p = clamp(1 - a.timer / CONFIG.TEA_ANIM_DURATION, 0, 1);
    var pour = Math.sin(p * Math.PI);
    /* 壶在倒茶戴夫右手边（台面沿上）、杯在顾客面前台面上：水流从壶嘴落进杯口，
     * 两点都落在俯视台面带的盘位行 COUNTER_PLATE_Y 附近，不再落到顾客胸口。 */
    var tx = c.x - 40 + pour * 16;
    var ty = COUNTER_PLATE_Y - 17 - pour * 10; // 壶抬在盘位行上沿：旧行 470 = 旧盘行 488 减 18 同距
    ctx.strokeStyle = '#cfd8e3';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tx - 18, ty + 12);
    ctx.lineTo(tx + 4, ty);
    ctx.stroke();
    ctx.fillStyle = '#7fc4e8';
    ctx.fillRect(tx + 2, ty - 4, 18, 12);
    ctx.strokeStyle = '#3a2a20';
    ctx.lineWidth = 2;
    ctx.strokeRect(tx + 2, ty - 4, 18, 12);
    // 倒茶流线由本帧位置程序化生成，升腾蒸汽由 updateTeaAnim 按 dt 每秒率生成，不改茶水窗口数值。
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tx + 22, ty + 8);
    ctx.quadraticCurveTo(tx + 34, ty + 20, c.x + 22, COUNTER_PLATE_Y); // 水流落进台面杯口（盘位行即杯位）
    ctx.stroke();
    // 茶杯停在顾客面前的台面上（椭圆杯口 + 杯身），水流正落进杯里
    ctx.fillStyle = '#e8e4f0';
    ctx.beginPath();
    ctx.ellipse(c.x + 22, COUNTER_PLATE_Y, 15, 6, 0, 0, Math.PI * 2); // 杯口在盘位行，与脏盘同一台面线
    ctx.fill();
    ctx.fillStyle = '#cfe3ee';
    ctx.fillRect(c.x + 22 - 13, COUNTER_PLATE_Y, 26, 9);
    ctx.strokeStyle = '#3a2a20';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(c.x + 22 - 13, COUNTER_PLATE_Y, 26, 9);
  }

  function drawCleanFx(ctx: CanvasRenderingContext2D) {
    if (!shop.night.cleanFx) return;
    for (var seatKey in shop.night.cleanFx) {
      if (!Object.prototype.hasOwnProperty.call(shop.night.cleanFx, seatKey)) continue;
      var seat = parseInt(seatKey, 10);
      var left = shop.night.cleanFx[seatKey];
      var p = clamp(1 - left / CONFIG.CLEAN_TIME, 0, 1);
      var cx = SEAT_XS[seat];
      var dx = Math.sin((shop.night.anim * 5.5) + seat) * 22;
      var alpha = clamp(1 - p, 0, 1) * 0.85;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx + dx - 22, COUNTER_PLATE_Y + 2); // 清洁线贴台面盘位：旧行 490 = 旧盘行 488 加 2
      ctx.lineTo(cx + dx + 22, COUNTER_PLATE_Y + 2);
      ctx.stroke();
      ctx.fillStyle = '#e8f6ff';
      ctx.fillRect(cx + dx - 24, COUNTER_PLATE_Y - 4, 48, 7); // 刷面在清洁线上沿，同盘位行口径
      ctx.restore();
    }
  }

  function drawParticles(ctx: CanvasRenderingContext2D) {
    for (var i = 0; i < shop.night.particles.length; i++) {
      var p = shop.night.particles[i];
      if (p.life < 0 || p.life >= p.max) continue;
      var ratio = clamp(1 - p.life / p.max, 0, 1);
      ctx.save();
      ctx.globalAlpha = ratio;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot || 0);
      if (p.kind === 'star') {
        ctx.fillStyle = '#ffd166';
        starPath(ctx, 0, 0, p.size);
        ctx.fill();
      } else if (p.kind === 'smoke') {
        ctx.fillStyle = '#171a22';
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (1.25 - ratio * 0.35), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'steam') {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, p.size * (1.6 - ratio), 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawMoneyFx(ctx: CanvasRenderingContext2D) {
    for (var i = 0; i < shop.night.moneyFx.length; i++) {
      var m = shop.night.moneyFx[i];
      if (m.t < 0 || m.t >= m.dur) continue;
      ctx.save();
      ctx.translate(Math.round(m.x), Math.round(m.y));
      ctx.rotate(m.rot || 0);
      ctx.fillStyle = '#ffd166';
      ctx.strokeStyle = '#8a5a00';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5c3a00';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('¥', 0, 4);
      ctx.restore();
    }
    ctx.textAlign = 'left';
  }

  return {
    drawChef,
    drawTeaAnim,
    drawServeAnim,
    drawCounterSideStaff,
    drawCounter,
    drawCounterTopItems,
    drawParticles,
    drawMoneyFx,
  };
}

export type RestaurantCounter = ReturnType<typeof createRestaurantCounter>;
