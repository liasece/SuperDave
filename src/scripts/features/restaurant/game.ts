import { kitchenRecipes } from '../../data/market.ts';
import { roundRandom } from '../../support/random.ts';
import { SEAT_XS } from '../../data/restaurant-layout.ts';
import type { GamePorts } from '../../support/ports.ts';
import type { GameState, RecipeDef } from '../../support/types.ts';
import type { NormRecipe, RestaurantDebugState, RestaurantGame } from './contracts.ts';
import { createRestaurantClosing } from './logic/closing.ts';
import { createRestaurantCooking } from './logic/cooking.ts';
import { createRestaurantEffects } from './logic/effects.ts';
import { createRestaurantService } from './logic/service.ts';
import { CONFIG, DEFAULT_RECIPES, BUBBLE_Y, COUNTER_PLATE_Y, SKIP_HOLD_SECONDS } from './model/config.ts';
import { createRestaurantQueries } from './model/queries.ts';
import { createRestaurantSession } from './model/session.ts';

export function createRestaurantGame(deps: Pick<GamePorts, 'data' | 'sfx' | 'ui'>) {
  const shop = createRestaurantSession();
  const queries = createRestaurantQueries(shop);
  const effects = createRestaurantEffects(shop, queries);
  const cooking = createRestaurantCooking(shop, deps, queries, effects);
  const closing = createRestaurantClosing(shop);
  const service = createRestaurantService(shop, deps, queries, closing, effects, cooking);
  const { updateCook, startCook, onKey, onClick } = cooking;
  const { isPending, clamp, dayNumber, findTarget, hasFish } = queries;
  const { endNight } = closing;
  const { updateFx, updateFloats } = effects;
  const { spawnCustomer, updateCustomers, updateSeats } = service;

  /** pending→open：启动夜钟与首轮客流，并把调试直达的 openNow 一并清零。 */
  function openBusiness(): void {
    if (!shop.night || shop.status.finished || shop.night.phase !== 'pending') return;
    // 开店前的菜谱和员工设置已经保存。开工只消耗当晚的原料和份数，打烊后再统一入账。
    if (shop.save) {
      const { icebox, restaurant } = shop.save;
      // 浏览菜谱的已读标记仍属于玩家。只有今晚会消耗的份数和原料需要隔离。
      shop.save = {
        ...shop.save,
        icebox: { ...icebox },
        restaurant: restaurant && {
          ...restaurant,
          menu: { ...restaurant.menu, portions: { ...restaurant.menu.portions } },
        },
      };
    }
    shop.night.phase = 'open';
    shop.night.spawnTimer = CONFIG.SPAWN_FIRST_DELAY;
    deps.sfx.play('menu');
  }

  let menuRecipes: RecipeDef[] = [];
  // 进店时锁定菜品，制作按钮、配餐画面和订单使用同一顺序。
  // tiltDeg/spinDeg 兜底到同位内置配方的角度：正式表的每道菜都带角度（见 game-data），
  // 这里只防旧表/空表丢字段时餐品悄悄变正向；角度本身不在场景里另设常量，改表即改展示。
  function normalizeRecipes(): NormRecipe[] {
    var list: RecipeDef[] | null = null;
    try {
      menuRecipes = kitchenRecipes(shop.save, deps.data);
      list = menuRecipes;
    } catch (e) {
      list = null;
    }
    var src: Array<RecipeDef | NormRecipe> = list && list.length > 0 ? list : DEFAULT_RECIPES;
    var out: NormRecipe[] = [];
    for (var i = 0; i < src.length; i++) {
      var r = src[i] || {};
      var def = DEFAULT_RECIPES[i] || DEFAULT_RECIPES[0];
      out.push({
        icon: r.icon,
        id: typeof r.id === 'string' && r.id ? r.id : def.id,
        name: typeof r.name === 'string' && r.name ? r.name : def.name,
        basePrice: typeof r.basePrice === 'number' && r.basePrice > 0 ? r.basePrice : def.basePrice,
        difficulty: typeof r.difficulty === 'number' && r.difficulty > 0 ? r.difficulty : 1,
        fishCost: Array.isArray(r.fishCost) && r.fishCost.length > 0 ? r.fishCost : def.fishCost,
        tiltDeg: typeof r.tiltDeg === 'number' && Number.isFinite(r.tiltDeg) ? r.tiltDeg : def.tiltDeg,
        spinDeg: typeof r.spinDeg === 'number' && Number.isFinite(r.spinDeg) ? r.spinDeg : def.spinDeg,
      });
    }
    return out;
  }

  function start(state: GameState | null): void {
    Object.assign(shop, roundRandom());
    shop.save = state || null;
    if (shop.save && !shop.save.icebox) shop.save.icebox = {}; // 契约里 icebox 应存在，这里再兜一层兼容缺少冰柜字段的旧存档
    shop.recipes = normalizeRecipes();

    shop.night = {
      anim: 0, // 累计动画时钟（浮动、摆动都用它，避免依赖外部时间）
      phase: 'pending', // 入场即未营业态：点横幅进菜单挂点、点大按钮直接 openBusiness
      skipHeld: false,
      skipHoldT: 0,
      holdingSpace: false,
      goodReviews: 0,
      beerServed: 0,
      nightTime: CONFIG.NIGHT_TIME, // 剩余营业秒数（pending 阶段冻结在满值）
      reputation: CONFIG.REP_MAX,
      revenue: 0,
      tips: 0,
      dishes: 0,
      perfect: 0,
      angry: 0,
      badReviews: 0,
      expectMiss: 0,
      signature: 0,
      teaServed: 0,
      teaPairs: 0,
      tableCleaned: 0,
      tableTimeout: 0,
      customers: [],
      cleanFx: {}, // 清桌擦拭保留计时：seat -> seconds，过期后删除
      floats: [], // 飘字（+¥、失败提示等）
      particles: [], // 程序化视觉粒子：完美星爆、差评黑气、茶汽与清桌擦拭
      moneyFx: [], // 金币飞入收银机的视觉轨迹，不参与金额计算
      serveAnim: null, // 戴夫出菜行走状态：{recipe, x, phase, timer, customer, seat}
      teaAnim: null, // 戴夫倒茶动作：{customer, seat, timer}
      judgeHitT: 0, // 最近一次单段判定的瞬间停顿计时（纯视觉）
      judgeHitKind: '', // 最近一次单段判定类型：perfect/good/miss
      closing: false, // 打烊熄灯视觉阶段：数值已冻结，1.6 秒后才置 finished
      closingTimer: 0, // 打烊熄灯剩余秒数，由 update 在营业阶段推进
      closedOverlayAlpha: 0, // 打烊遮罩由亮到暗的视觉进度，结算数值不依赖它
      cook: null, // 当前料理的判定状态，null 表示空闲
      spawnTimer: CONFIG.SPAWN_FIRST_DELAY,
      seatBusy: new Array(CONFIG.MAX_SEATS),
      seatDirty: new Array(CONFIG.MAX_SEATS),
      dirtyTimer: new Array(CONFIG.MAX_SEATS),
      dirtyPenalized: new Array(CONFIG.MAX_SEATS),
    };
    for (var i = 0; i < CONFIG.MAX_SEATS; i++) {
      shop.night.seatBusy[i] = false;
      shop.night.seatDirty[i] = false;
      shop.night.dirtyTimer[i] = 0;
      shop.night.dirtyPenalized[i] = false;
    }

    shop.status.finished = false;
    shop.status.nightResult = null;

    deps.sfx.play('menu'); // 每晚开场的菜单音，标记新的一晚开始
  }

  function update(dt: number): void {
    if (shop.status.finished || !shop.night) return;
    if (!(dt > 0)) return; // 防御异常 dt（0、负数、NaN 都会在这被拦下）

    shop.night.anim += dt;

    if (isPending()) {
      // 未营业只走待机动画：夜钟、客流与服务窗全部冻结，等横幅或大按钮点开本函数。
      updateFx(dt);
      return;
    }

    if (shop.night.closing) {
      // 熄灯阶段只推进视觉计时：nightTime、顾客和判定都已冻结，数值不再变化。
      shop.night.closingTimer -= dt;
      var cp = clamp(1 - shop.night.closingTimer / CONFIG.CLOSED_LAMP_DURATION, 0, 1);
      shop.night.closedOverlayAlpha = cp;
      if (shop.night.closingTimer <= 0) shop.status.finished = true;
      return;
    }

    const clock = dt;
    if (shop.night.holdingSpace) {
      shop.night.skipHoldT += dt;
      shop.night.skipHeld = shop.night.skipHoldT >= SKIP_HOLD_SECONDS;
      if (shop.night.skipHeld) dt *= 3;
    }
    shop.night.nightTime -= dt;
    if (shop.night.nightTime <= 0) {
      shop.night.nightTime = 0;
      endNight();
      return;
    }

    // 客人生成：间隔随天数缩短；没座位或临近打烊则短延迟重试
    shop.night.spawnTimer -= dt;
    if (shop.night.spawnTimer <= 0) {
      var spawned = false;
      if (shop.night.nightTime > CONFIG.SPAWN_STOP_REMAIN) {
        spawned = spawnCustomer();
      }
      if (spawned) {
        var interval = Math.max(CONFIG.SPAWN_INTERVAL_MIN, CONFIG.SPAWN_INTERVAL_BASE - (dayNumber() - 1) * CONFIG.SPAWN_INTERVAL_STEP);
        shop.night.spawnTimer = interval;
      } else {
        shop.night.spawnTimer = CONFIG.SPAWN_RETRY_DELAY;
      }
    }

    updateCustomers(dt);
    updateSeats(dt);
    if (shop.night.closing) return;
    updateCook(clock);
    updateFx(dt);
    updateFloats(dt);
  }

  const Restaurant: RestaurantGame = {
    get finished() {
      return shop.status.finished;
    },
    get workingState() {
      return shop.save;
    },
    get nightResult() {
      return shop.status.nightResult;
    },
    get phase() {
      return shop.night?.phase ?? 'pending';
    },
    start,
    openBusiness,
    openNow: () => {
      openBusiness();
      if (shop.night && shop.night.phase === 'open') shop.night.spawnTimer = 0;
    },
    startCook,
    get menuRecipes() { return menuRecipes; },
    get serviceStatus() {
      // 菜品按数字键顺序占位。订单和库存未变时不触发 Vue 重绘。
      const orders = shop.recipes.reduce((bits, r, i) => (findTarget(r.id) ? bits | (1 << i) : bits), 0);
      const available = shop.recipes.reduce((bits, r, i) => (hasFish(r) ? bits | (1 << i) : bits), 0);
      return {
        outstanding: shop.night.customers.filter(c => ['walkin','waiting','pickup','eating'].includes(c.state)).length,
        signature: shop.night.signature,
        tea: shop.night.teaServed,
        tables: shop.night.tableCleaned,
        perfect: shop.night.perfect,
        tips: shop.night.tips,
        seconds: Math.ceil(shop.night.nightTime),
        revenue: shop.night.revenue + shop.night.tips,
        dishes: shop.night.dishes,
        reputation: shop.night.reputation,
        reviews: shop.night.goodReviews,
        closing: shop.night.closing,
        fastForward: shop.night.skipHeld,
        orders,
        available,
        cooking: !!shop.night.cook,
      };
    },
    update,

    onKey,
    onClick,
    onKeyUp: onKey,
    releaseInput() {
      if (!shop.night) return;
      shop.night.holdingSpace = shop.night.skipHeld = false;
      shop.night.skipHoldT = 0;
    },
    stop() {
      shop.status.finished = true;
    },
    forceEnd: () => endNight(),
    // 对外只读快照供浏览器验收使用，业务流程只读取 phase 与 serviceStatus。
    get debugState(): RestaurantDebugState {
      return {
        customers: shop.night
          ? shop.night.customers.map((c) => ({
              state: c.state,
              orderRecipe: c.orderRecipe,
              patience: c.patience,
              patienceMax: c.patienceMax,
              committed: !!c.committed,
              redFace: !!c.redFace,
              starExpect: c.starExpect || 1,
              seat: c.seat,
              x: Math.round(c.x || 0),
              teaNeed: !!c.teaNeed,
              teaDone: !!c.teaDone,
              teaTimer: Math.round((Number(c.teaTimer) || 0) * 10) / 10,
              beerNeed: !!c.beerNeed,
              beerDone: !!c.beerDone,
              beerTimer: Math.round((Number(c.beerTimer) || 0) * 10) / 10,
              backFacing: !!c.backFacing,
            }))
          : [],
        phase: shop.night ? shop.night.phase : 'pending',
        skipHeld: shop.night ? !!shop.night.skipHeld : false,
        goodReviews: shop.night ? shop.night.goodReviews : 0,
        beerServed: shop.night ? shop.night.beerServed : 0,
        seatXs: [...SEAT_XS],
        cook:
          shop.night && shop.night.cook
            ? {
                t: shop.night.cook.t,
                zoneCenter: shop.night.cook.zoneCenter,
                recipe: shop.night.cook.recipe,
                segment: shop.night.cook.segment,
              }
            : null,
        nightTime: shop.night ? shop.night.nightTime : 0,
        reputation: shop.night ? shop.night.reputation : 0,
        dishes: shop.night ? shop.night.dishes : 0,
        badReviews: shop.night ? shop.night.badReviews : 0,
        expectMiss: shop.night ? shop.night.expectMiss : 0,
        teaServed: shop.night ? shop.night.teaServed : 0,
        teaPairs: shop.night ? shop.night.teaPairs : 0,
        tableCleaned: shop.night ? shop.night.tableCleaned : 0,
        tableTimeout: shop.night ? shop.night.tableTimeout : 0,
        seats: shop.night
          ? shop.night.seatDirty.map((dirty, seat) => ({
              seat,
              x: SEAT_XS[seat],
              busy: !!shop.night.seatBusy[seat],
              dirty: !!dirty,
              dirtyTimer: Math.round((Number(shop.night.dirtyTimer[seat]) || 0) * 10) / 10,
            }))
          : [],
        revenue: shop.night ? shop.night.revenue : 0,
        tips: shop.night ? shop.night.tips : 0,
        perfect: shop.night ? shop.night.perfect : 0,
        angry: shop.night ? shop.night.angry : 0,
        // 追加字段须在 R 未建时也给出确定值（与 seats 空表同口径）：常量本就在闭包内恒定。
        bubbleY: BUBBLE_Y,
        dirtyPlateY: COUNTER_PLATE_Y,
      };
    },
  };

  return { api: Restaurant, shop, queries };
}
