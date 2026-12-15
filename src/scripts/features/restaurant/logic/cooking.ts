import type { KeyInput } from '../../../support/input.ts';
import { SEAT_XS } from '../../../data/restaurant-layout.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { NormRecipe, Customer, CookState } from '../contracts.ts';
import { CONFIG, CUSTOMER_FEET_Y, BUBBLE_Y, COUNTER_PLATE_Y } from '../model/config.ts';
import type { RestaurantQueries } from '../model/queries.ts';
import type { RestaurantSession } from '../model/session.ts';
import type { RestaurantEffects } from './effects.ts';

export function createRestaurantCooking(
  shop: RestaurantSession,
  deps: Pick<GamePorts, 'sfx' | 'ui'>,
  queries: RestaurantQueries,
  effects: RestaurantEffects,
) {
  const { iceboxCount, isPending, hasFish, remaining, findTarget, clamp } = queries;
  const { addFloat, startServeAnim, startCelebration, spawnBlackSmoke } = effects;

  // 开判定即扣鱼：相当于把食材"预订"给这份料理。两段全 miss 时鱼照样消耗（浪费），
  // 这样冰柜计数与在制料理始终一致，也杜绝判定途中再点一份造成超扣。
  function deductFish(recipe: NormRecipe) {
    if (!shop.save) return;
    const menu = shop.save.restaurant?.menu;
    if (menu?.slots.includes(recipe.id) && !menu.autoSupply) menu.portions[recipe.id]--;
    if (!shop.save.icebox) shop.save.icebox = {};
    for (var i = 0; i < recipe.fishCost.length; i++) {
      var f = (recipe.fishCost[i] || { id: '', n: 1 }) as { id: string; n?: number };
      var need = (typeof f.n === 'number' && f.n > 0) ? f.n : 1;
      var cur = iceboxCount(f.id);
      shop.save!.icebox[f.id] = Math.max(0, cur - need);
    }
  }

  function randZoneCenter(): number {
    return CONFIG.JUDGE_ZONE_MIN + shop.random() * (CONFIG.JUDGE_ZONE_MAX - CONFIG.JUDGE_ZONE_MIN);
  }

  function startCook(recipeIndex: number): void {
    if (shop.status.finished || !shop.night || isPending() || shop.night.closing) return;
    if (shop.night.cook) return; // 同一时间只处理一份料理，判定是专注玩法，不允许并发
    var recipe = shop.recipes[recipeIndex];
    if (!recipe) return;

    if (!hasFish(recipe)) {
      deps.ui.toast(remaining(recipe) ? '冰柜里没有足够的鱼' : '这道菜今晚不再供应', 'bad');
      deps.sfx.play('bad');
      return;
    }
    // 没有客人点这个寿司时拒绝开工：避免玩家浪费判定操作与食材，契约的"缺鱼置灰"只管鱼
    var target = findTarget(recipe.id);
    if (!target) {
      deps.ui.toast('现在没有客人想吃这个', 'warn');
      return;
    }
    shop.night.holdingSpace = shop.night.skipHeld = false;
    shop.night.skipHoldT = 0;
    target.committed = true;
    deductFish(recipe);

    shop.night.cook = {
      recipe: recipeIndex,
      customer: target,
      segment: 0,
      results: [],            // 每段的判定结果：perfect/good/miss
      t: 0,                   // 指针位置（0~1，条长比例）
      dir: 1,                 // 往返方向
      speed: CONFIG.JUDGE_SPEED_1 * (1 + (recipe.difficulty - 1) * .4) * (shop.save?.restaurant?.researchedRecipeIds.includes(recipe.id) ? .85 : 1), // 难度越高指针越快
      zoneCenter: randZoneCenter(),
      segTimer: 0
    };
  }

  function judgePress(): void {
    var k = shop.night.cook;
    if (!k) return;
    var d = Math.abs(k.t - k.zoneCenter);
    var res = (d <= CONFIG.JUDGE_GOLD_HALF) ? 'perfect' : (d <= CONFIG.JUDGE_GREEN_HALF) ? 'good' : 'miss';
    recordResult(k, res);
  }

  function recordResult(k: CookState, res: string) {
    k.results[k.segment] = res;
    // 判定停顿只是视觉节拍：在原判定结果产生后记录，不改变 judgePress 的阈值、
    // 段数推进或 timeout 逻辑，停顿期间 updateCook 仍按原速度推进指针。
    if (shop.night) {
      shop.night.judgeHitT = CONFIG.JUDGE_HIT_PAUSE;
      shop.night.judgeHitKind = res;
    }
    if (res === 'perfect') deps.sfx.play('ding'); // 金区命中给轻反馈，完美音效留给整道菜结算时
    k.segment++;
    if (k.segment >= CONFIG.JUDGE_SEGMENTS) {
      resolveCook(k);
    } else {
      k.zoneCenter = randZoneCenter(); // 第二段换新位置并提速
      k.speed *= CONFIG.JUDGE_SPEED_MUL;
      k.segTimer = 0;
    }
  }

  function updateCook(dt: number) {
    var k = shop.night.cook;
    if (!k) return;
    // 指针三角波往返：到边界反弹，形成规律的摆动节奏供玩家读条
    k.t += k.dir * k.speed * dt;
    if (k.t > 1) { k.t = 1; k.dir = -1; }
    if (k.t < 0) { k.t = 0; k.dir = 1; }
    k.segTimer += dt;
    if (k.segTimer >= CONFIG.JUDGE_TIMEOUT) recordResult(k, 'miss'); // 长按不按自动失误
  }

  function resolveCook(k: CookState) {
    shop.night.cook = null;
    var perfects = 0, misses = 0;
    for (var i = 0; i < k.results.length; i++) {
      if (k.results[i] === 'perfect') perfects++;
      if (k.results[i] === 'miss') misses++;
    }

    // 两段全 miss：料理失败，鱼已在开工时扣掉。必须清掉 committed 并标记红脸，
    // 否则顾客会被 findTarget 永久跳过，直到耐心耗尽才以普通愤怒离店，玩家无从补救。
    if (misses >= CONFIG.JUDGE_SEGMENTS) {
      deps.sfx.play('bad');
      var failedCust = k.customer;
      if (failedCust && failedCust.state === 'waiting') {
        failedCust.committed = false;
        failedCust.redFace = true;
      }
      addFloat(CONFIG.VIEW_W / 2, 300, '火候全失，料理浪费了…', '#ff6b5e');
      return;
    }

    var stars = perfects >= 2 ? 3 : (perfects === 1 ? 2 : 1);
    var cust = k.customer;
    // 料理做好时客人若已气走，料理只能报废；同时清掉他的预定标记，避免残留占用。
    if (!cust || cust.state !== 'waiting') {
      if (cust) cust.committed = false;
      deps.sfx.play('bad');
      addFloat(CONFIG.VIEW_W / 2, 300, '客人走了，料理浪费了…', '#ff9f6b');
      return;
    }

    deps.sfx.play(stars === 3 ? 'perfect' : 'ding');
    cust.committed = false;
    cust.teaNeed = false; // 已进入取餐阶段，倒茶窗口随等待结束而取消
    cust.state = 'pickup';
    cust.pickupTimer = 0;
    cust.dish = { recipe: k.recipe, stars: stars };
    cust.servedRatio = clamp(cust.patience / cust.patienceMax, 0, 1); // 锁定报酬用的耐心快照
    cust.moneyFxSpawned = false;
    cust.expectMissFx = false;
    startServeAnim(cust, k.recipe);
    if (stars === 3) startCelebration(cust);

    shop.night.dishes++;
    if (stars === 3) shop.night.perfect++;
    var starText = '';
    for (var s = 0; s < stars; s++) starText += '★';
    addFloat(cust.x, CUSTOMER_FEET_Y - 206, starText + (stars === 3 ? ' 完美!' : ''), stars === 3 ? '#ffd166' : '#bfe3ff'); // 星评浮字贴顾客头顶：旧行 455 相对脚线换算
    if (stars < (cust.starExpect || 1)) spawnBlackSmoke(cust);
  }

  function onKey(e: KeyInput): void {
    if (!e || shop.status.finished || !shop.night || isPending() || shop.night.closing) return;
    const key = e.key || '';
    if (key === ' ' || key === 'Spacebar' || e.code === 'Space') {
      e.preventDefault?.();
      if (e.type === 'keyup') {
        shop.night.holdingSpace = shop.night.skipHeld = false;
        shop.night.skipHoldT = 0;
      } else if (!e.repeat) {
        if (shop.night.cook) judgePress();
        else shop.night.holdingSpace = true;
      }
      return;
    }
    if (e.type === 'keyup' || e.repeat) return;
    if (/^[1-9]$/.test(key) && Number(key) <= shop.recipes.length) {
      if (!shop.night.cook) startCook(parseInt(key, 10) - 1);
    }
  }

  function serveTea(c: Customer, assistant: boolean) {
    c.teaDone = true; // 命中行与绘制同源（BUBBLE_Y 常量），俯视后仍点得中气泡
    c.teaNeed = false;
    c.teaTimer = 0;
    c.teaFxTimer = CONFIG.TEA_ANIM_DURATION;
    if (!assistant) shop.night.teaAnim = { customer: c, seat: c.seat, timer: CONFIG.TEA_ANIM_DURATION };
    shop.night.teaServed++;
    addFloat(c.x, BUBBLE_Y + 58, assistant ? '艾拉已上茶' : '倒茶完成', '#bfe3ff');
    deps.sfx.play('ding');
  }

  /* 等待气泡命中：与 drawOrderBubble 共用同一几何（150×64，顶行 BUBBLE_Y，俯视车道换算）。
   * 判定占用时 onClick 先走 judgePress，所以本函数只在无判定点击时被调用。 */
  function tryServeTea(x: number, y: number): boolean {
    for (var i = 0; i < shop.night.customers.length; i++) {
      var c = shop.night.customers[i];
      if (c.state !== 'waiting' || !c.teaNeed || c.teaDone) continue;
      var bx = c.x - 75;
      if (x >= bx && x <= bx + 150 && y >= BUBBLE_Y && y <= BUBBLE_Y + 64) {
        serveTea(c, false);
        return true;
      }
    }
    return false;
  }

  /* 倒酒命中与倒茶共用等待气泡几何（150×64，顶行 BUBBLE_Y）：点中等待需酒客的气泡即完成倒酒。
   * 两窗可同时存在，先茶后酒是点击归属的固定次序，玩家点一次只完成一件事。 */
  function tryServeBeer(x: number, y: number): boolean {
    for (var i = 0; i < shop.night.customers.length; i++) {
      var c = shop.night.customers[i];
      if (c.state !== 'waiting' || !c.beerNeed || c.beerDone) continue;
      var bx = c.x - 75;
      if (x >= bx && x <= bx + 150 && y >= BUBBLE_Y && y <= BUBBLE_Y + 64) {
        c.beerDone = true; // 与倒茶同源命中行，见 tryServeTea
        c.beerTimer = 0;
        shop.night.beerServed++;
        addFloat(c.x, BUBBLE_Y + 58, '倒酒完成', '#ffd166'); // 浮字贴气泡下缘，同倒茶口径
        deps.sfx.play('ding');
        return true;
      }
    }
    return false;
  }

  /* 清桌命中区以台面上的脏盘为中心放宽：x 为座位中心 ±40，y 为盘位行
   * COUNTER_PLATE_Y 上下放宽带（盘体椭圆在盘位行、计时条在其下 16，命中带
   * 向下放宽，点在盘子下方的面板上也能清桌，对玩家更宽容）。同座位有脏盘时无法入座，横向命中不跨座，
   * 因而点单和清桌不会争抢同一次点击。行号与 drawDirtyPlates 同读 COUNTER_PLATE_Y。 */
  function tryCleanTable(x: number, y: number): boolean {
    for (var seat = 0; seat < CONFIG.MAX_SEATS; seat++) {
      if (!shop.night.seatDirty[seat]) continue;
      var cx = SEAT_XS[seat];
      if (x >= cx - 40 && x <= cx + 40 && y >= COUNTER_PLATE_Y - 32 && y <= COUNTER_PLATE_Y + 48) { // 80 高放宽带，与脏盘绘制同源行
        shop.night.seatDirty[seat] = false;
        shop.night.dirtyTimer[seat] = 0;
        shop.night.seatBusy[seat] = false;
        shop.night.cleanFx = shop.night.cleanFx || {};
        shop.night.cleanFx[seat] = CONFIG.CLEAN_TIME;
        shop.night.tableCleaned++;
        addFloat(cx, COUNTER_PLATE_Y + 12, '清桌完成', '#bfe3ff'); // 浮字贴盘位：旧行 500 = 旧盘行 488+12
        deps.sfx.play('ding');
        return true;
      }
    }
    return false;
  }

  function onClick(x: number, y: number): void {
    if (shop.status.finished || !shop.night) return;
    if (isPending()) return;
    if (shop.night.closing) return;
    // 判定阶段点画面任意处 = 按空格（契约要求），优先于一切服务与按钮命中
    if (shop.night.cook) { judgePress(); return; }
    if (tryServeTea(x, y)) return;
    if (tryServeBeer(x, y)) return;
    tryCleanTable(x, y);
  }

  return { startCook, onKey, onClick, serveTea, updateCook };
}

export type RestaurantCooking = ReturnType<typeof createRestaurantCooking>;
