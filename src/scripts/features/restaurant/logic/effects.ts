import { SEAT_XS } from '../../../data/restaurant-layout.ts';
import type { Customer } from '../contracts.ts';
import { CONFIG, CUSTOMER_FEET_Y, COUNTER_PLATE_Y, SERVE_WALK_T_RATE } from '../model/config.ts';
import type { RestaurantQueries } from '../model/queries.ts';
import type { RestaurantSession } from '../model/session.ts';

export function createRestaurantEffects(shop: RestaurantSession, queries: RestaurantQueries) {
  const { clamp } = queries;

  function startServeAnim(cust: Customer, recipeIndex: number) {
    if (!shop.night || !cust) return;
    shop.night.serveAnim = {
      customer: cust,
      seat: cust.seat,
      recipe: recipeIndex,
      x: CONFIG.SERVE_RETURN_X,
      targetX: cust.x,
      phase: 'toSeat',
      timer: 0,
      walkPhase: 0,
      walkT: 0,
      walkDir: cust.x >= CONFIG.SERVE_RETURN_X ? 1 : -1,
      prevX: CONFIG.SERVE_RETURN_X,
    };
  }

  function startCelebration(c: Customer) {
    if (!c || !c.dish || c.celebrateTimer > 0) return;
    c.celebrateTimer = c.dish.stars === 3 ? 1.19 : 0.63; // 纯视觉庆祝 ×1.4
    c.celebrateKind = c.dish.stars;
    var count = c.dish.stars === 3 ? 14 : 7;
    for (var i = 0; i < count; i++) {
      var ang = (Math.PI * 2 * i) / count + (shop.effect() * 0.35 - 0.175);
      var speed = 35 + shop.effect() * 55;
      shop.night.particles.push({
        kind: 'star',
        x: c.x,
        y: CUSTOMER_FEET_Y - 161, // 庆祝星在顾客头顶上方迸发：旧行 500 = 脚线 661 上方 161
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 35,
        life: 0,
        max: 0.91 + shop.effect() * 0.35,
        size: 5 + shop.effect() * 5,
        rot: shop.effect() * Math.PI * 2,
        spin: (shop.effect() - 0.5) * 4.8
      });
    }
  }

  function spawnMoneyFly(x: number, y: number, targetX?: number) {
    if (!shop.night) return;
    for (var i = 0; i < 4; i++) {
      shop.night.moneyFx.push({
        x: x + (i - 1.5) * 7,
        y: y - 18 - i * 3,
        sx: x + (i - 1.5) * 7,
        sy: y - 18 - i * 3,
        tx: (targetX || 80) + i * 8,
        ty: 34,
        t: -i * 0.07,
        dur: 0.77,
        rot: 0
      });
    }
  }

  function spawnBlackSmoke(c: Customer) {
    if (!shop.night || !c || c.expectMissFx) return;
    c.expectMissFx = true;
    for (var i = 0; i < 5; i++) {
      shop.night.particles.push({
        kind: 'smoke',
        x: c.x + (i - 2) * 7 + (shop.effect() * 6 - 3),
        y: CUSTOMER_FEET_Y - 169 - shop.effect() * 8, // 黑烟贴顾客头顶：旧行 492 相对脚线换算
        vx: (shop.effect() - 0.5) * 14,
        vy: -24 - shop.effect() * 18,
        life: -i * 0.08,
        max: 1.4,
        size: 7 + shop.effect() * 7,
        rot: shop.effect() * Math.PI * 2,
        spin: (shop.effect() - 0.5) * 1.8
      });
    }
  }

  function spawnSteam(x: number, y: number) {
    if (!shop.night) return;
    shop.night.particles.push({
      kind: 'steam',
      x: x + (shop.effect() * 8 - 4),
      y: y,
      vx: (shop.effect() - 0.5) * 8,
      vy: -26 - shop.effect() * 14,
      life: 0,
      max: 1.05,
      size: 4 + shop.effect() * 4,
      rot: shop.effect() * Math.PI * 2,
      spin: (shop.effect() - 0.5) * 1.2
    });
  }

  function spawnTapDust(c: Customer) {
    if (!shop.night || !c) return;
    shop.night.particles.push({
      kind: 'dust',
      x: c.x + 26,
      y: COUNTER_PLATE_Y + 14, // 敲桌尘在台面前缘（盘位行下方），与 drawCustomers 的敲桌线同线
      vx: 10 + shop.effect() * 12,
      vy: -12 - shop.effect() * 14,
      life: 0,
      max: 0.56,
      size: 3 + shop.effect() * 3,
      rot: 0,
      spin: 0
    });
  }

  /* 推进戴夫出菜位移：三段相位（toSeat/drop/toChef）与原速、阈值、计时
   * 全部保留，唯一新增的是从真实位移派生 walkT/walkDir——
   * move = 本帧 x 增量，walkT += |move| * SERVE_WALK_T_RATE（按位移换算的步态秒数），
   * walkDir 记录最近一次非零位移方向。遇座 snap 的残差也计入路程，避免
   * 最后一小步丢帧；drop 阶段不平移，时钟与朝向自然冻结。
   * walkPhase 只驱动托盘 bob（toSeat 段绘制）：移动时按步频累进，drop 段
   * 放慢到轻微呼吸速率，避免放盘停顿期间托盘相位以步频空转、回程相位跳变。 */
  function updateServeAnim(dt: number) {
    var a = shop.night.serveAnim;
    if (!a) return;
    a.walkPhase += dt * ((a.phase === 'toSeat' || a.phase === 'toChef') ? 5.4 : 1.1);
    if (a.prevX == null) a.prevX = a.x;
    if (a.phase === 'toSeat') {
      var seatX = a.customer ? a.customer.x : a.targetX;
      var dx = seatX - a.x;
      if (Math.abs(dx) <= 4) {
        a.x = seatX;
        a.phase = 'drop';
        a.timer = CONFIG.SERVE_PAUSE;
        var snap = Math.abs(a.x - a.prevX);
        a.walkT = (a.walkT || 0) + snap * SERVE_WALK_T_RATE;
        if (snap > 0.01) a.walkDir = a.x >= a.prevX ? 1 : -1;
        a.prevX = a.x;
        return;
      }
      a.x += (dx > 0 ? 1 : -1) * Math.min(Math.abs(dx), CONFIG.SERVE_SPEED * dt);
    } else if (a.phase === 'drop') {
      a.timer -= dt;
      if (a.timer <= 0) a.phase = 'toChef';
    } else if (a.phase === 'toChef') {
      var bx = CONFIG.SERVE_RETURN_X;
      var ddx = bx - a.x;
      if (Math.abs(ddx) <= 4) {
        shop.night.serveAnim = null;
        return;
      }
      a.x += (ddx > 0 ? 1 : -1) * Math.min(Math.abs(ddx), CONFIG.SERVE_SPEED * dt);
    }
    var move = a.x - a.prevX;
    if (Math.abs(move) > 0.01) {
      a.walkT = (a.walkT || 0) + Math.abs(move) * SERVE_WALK_T_RATE;
      a.walkDir = move > 0 ? 1 : -1;
    }
    a.prevX = a.x;
  }

  function updateTeaAnim(dt: number) {
    if (!shop.night.teaAnim) return;
    shop.night.teaAnim.timer -= dt;
    if (shop.night.teaAnim.timer <= 0) { shop.night.teaAnim = null; return; }
    // 蒸汽生成改为每秒率（dt*21 ≈ 旧 0.35/帧@60fps），不再随渲染帧率变化。
    if (shop.night.teaAnim.customer && shop.effect() < dt * 21) spawnSteam(shop.night.teaAnim.customer.x + 18, COUNTER_PLATE_Y - 7); // 茶汽从台面杯口升起
  }

  function updateParticles(dt: number) {
    for (var i = shop.night.particles.length - 1; i >= 0; i--) {
      var p = shop.night.particles[i];
      p.life += dt;
      if (p.life >= p.max) {
        shop.night.particles.splice(i, 1);
        continue;
      }
      if (p.life < 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'star') p.vy += 85 * dt;
      if (p.kind === 'smoke') p.vy -= 8 * dt;
      p.rot += (p.spin || 0) * dt;
    }
  }

  function updateMoneyFx(dt: number) {
    for (var i = shop.night.moneyFx.length - 1; i >= 0; i--) {
      var m = shop.night.moneyFx[i];
      m.t += dt;
      if (m.t >= m.dur) {
        shop.night.moneyFx.splice(i, 1);
        continue;
      }
      if (m.t < 0) continue;
      var p = clamp(m.t / m.dur, 0, 1);
      var ease = 1 - Math.pow(1 - p, 2);
      m.x = m.sx + (m.tx - m.sx) * ease;
      m.y = m.sy + (m.ty - m.sy) * ease - Math.sin(p * Math.PI) * 70;
      m.rot += dt * 5.4;
    }
  }

  function updateFx(dt: number) {
    if (!shop.night) return;
    if (shop.night.judgeHitT > 0) shop.night.judgeHitT -= dt;
    if (shop.night.cleanFx) {
      for (var seatKey in shop.night.cleanFx) {
        if (!Object.prototype.hasOwnProperty.call(shop.night.cleanFx, seatKey)) continue;
        shop.night.cleanFx[seatKey] -= dt;
        if (shop.night.cleanFx[seatKey] <= 0) { delete shop.night.cleanFx[seatKey]; continue; }
        // 清桌蒸汽改为每秒率（dt*15 ≈ 旧 0.25/帧@60fps），位置与绘制侧同频同相。
        var cleanSeat = parseInt(seatKey, 10);
        if (shop.effect() < dt * 15) spawnSteam(SEAT_XS[cleanSeat] + Math.sin(shop.night.anim * 5.5 + cleanSeat) * 22, COUNTER_PLATE_Y - 4); // 清桌蒸汽贴台面盘位
      }
    }
    updateServeAnim(dt);
    updateTeaAnim(dt);
    updateParticles(dt);
    updateMoneyFx(dt);
  }

  function addFloat(x: number, y: number, text: string, color?: string) {
    shop.night.floats.push({ x: x, y: y, text: text, color: color || '#ffffff', life: 0, max: 1.96 });
  }

  function updateFloats(dt: number) {
    for (var i = shop.night.floats.length - 1; i >= 0; i--) {
      var f = shop.night.floats[i];
      f.life += dt;
      f.y -= 30 * dt; // 缓慢上飘
      if (f.life >= f.max) shop.night.floats.splice(i, 1);
    }
  }

  return {
    spawnBlackSmoke,
    addFloat,
    spawnMoneyFly,
    startCelebration,
    spawnTapDust,
    spawnSteam,
    startServeAnim,
    updateFx,
    updateFloats,
  };
}

export type RestaurantEffects = ReturnType<typeof createRestaurantEffects>;
