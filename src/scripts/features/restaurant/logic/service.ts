import { voyageLeg } from '../../../data/voyages.ts';
import { SEAT_XS } from '../../../data/restaurant-layout.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { CustomerDef } from '../../../support/types.ts';
import type { Customer } from '../contracts.ts';
import { CONFIG, CUSTOMER_FEET_Y, COUNTER_PLATE_Y } from '../model/config.ts';
import type { RestaurantQueries } from '../model/queries.ts';
import type { RestaurantSession } from '../model/session.ts';
import type { RestaurantClosing } from './closing.ts';
import type { RestaurantCooking } from './cooking.ts';
import type { RestaurantEffects } from './effects.ts';

export function createRestaurantService(
  shop: RestaurantSession,
  deps: Pick<GamePorts, 'data' | 'sfx'>,
  queries: RestaurantQueries,
  closing: RestaurantClosing,
  effects: RestaurantEffects,
  cooking: RestaurantCooking,
) {
  const { remaining, iceboxCount, dayNumber, clamp, roundToHundred } = queries;
  const { endNight } = closing;
  const { spawnBlackSmoke, addFloat, spawnMoneyFly, startCelebration, spawnTapDust, spawnSteam } = effects;
  const { serveTea } = cooking;

  // 在途与已入座的顾客都要占份额。开工后冰柜已经扣料，不能再计一次预留。
  function chooseOrder(): number | undefined {
    const held = new Map<string, number>();
    const portions = new Map<string, number>();
    for (const c of shop.night.customers) {
      if (c.committed || (c.state !== 'walkin' && c.state !== 'waiting')) continue;
      const recipe = shop.recipes[c.orderRecipe];
      portions.set(recipe.id, (portions.get(recipe.id) || 0) + 1);
      for (const f of recipe.fishCost) held.set(f.id, (held.get(f.id) || 0) + f.n);
    }
    const choices = shop.recipes.map((_, index) => index).filter(index => {
      const recipe = shop.recipes[index];
      return remaining(recipe) > (portions.get(recipe.id) || 0)
        && recipe.fishCost.every(f => iceboxCount(f.id) - (held.get(f.id) || 0) >= f.n);
    });
    // 预约宴席优先分配招牌菜，手动配餐和其他订单预留的限制仍然生效。
    const leg = voyageLeg(shop.save);
    if (leg?.service === 'signature' && shop.night.signature < leg.quota) {
      const booked = choices.find(i => shop.recipes[i].id === 'coast_' + leg.fish);
      if (booked !== undefined) return booked;
    }
    // 第一桌先消耗完整配方，避免散鱼菜抢走首份握寿司的材料。
    if (shop.night.dishes === 0 && !shop.night.customers.length && choices.includes(0)) return 0;
    return choices[Math.floor(shop.random() * choices.length)];
  }

  function spawnCustomer(): boolean {
    var seat = -1;
    for (var i = 0; i < CONFIG.MAX_SEATS; i++) {
      if (!shop.night.seatBusy[i]) { seat = i; break; }
    }
    if (seat < 0) return false;
    const orderRecipe = chooseOrder();
    if (orderRecipe == null) return false;
    shop.night.seatBusy[seat] = true;

    // 星级期望只是气泡里给玩家的压力展示（演示展示，数值效果待客流系统定，#234/#437），加权随机偏二星（演示权重）
    var roll = shop.random();
    var expect = roll < 0.3 ? 1 : (roll < 0.75 ? 2 : 3);

    // 顾客性格接线：DATA.customers 三种形象各有耐心秒数与小费系数。
    // 耐心按当晚基础值比例缩放（保住随天数收紧的节奏），小费系数在结账时生效。
    // 旧版从不读 DATA.customers，表里的数值等于摆设。
    var custDef: CustomerDef | null = (deps.data.customers && deps.data.customers[seat % 3]) || null;
    var basePatience = Math.max(CONFIG.PATIENCE_MIN, CONFIG.PATIENCE_BASE - (dayNumber() - 1) * CONFIG.PATIENCE_STEP);
    var patienceMax = custDef && custDef.patience ? Math.max(CONFIG.PATIENCE_MIN, basePatience * custDef.patience / 26) : basePatience;

    if (shop.save?.voyage?.projects.includes('lounge')) patienceMax += 3;
    shop.night.customers.push({
      seat: seat,
      x: CONFIG.VIEW_W + 60,          // 从屏幕右侧入场
      targetX: SEAT_XS[seat],
      variant: seat % 3,              // 三张顾客图轮换
      tipMult: custDef && custDef.tipMult ? custDef.tipMult : 1,
      phase: shop.effect() * Math.PI * 2, // 浮动动画相位错开，避免整齐划一的机械感
      state: 'walkin',                // walkin/waiting/pickup/eating/leaving/angry
      patience: 0,
      patienceMax: patienceMax,
      orderRecipe,
      starExpect: expect,
      committed: false,               // 是否已有料理在为其制作（防止一份料理被预定两次）
      redFace: false,                 // 已经出现过红脸事件（做菜全失或耐心耗尽），愤怒离店时计为差评
      teaNeed: false,                 // 等待期间是否需要倒茶（入座时置真，倒茶或取餐时置假）
      teaDone: false,                 // 本次等待是否已完成倒茶
      teaTimer: 0,                    // 倒茶剩余窗口秒数；判定占用期间暂停递减
      dish: null,
      pickupTimer: 0,
      eatTimer: 0,
      servedRatio: 0,                 // 上菜那一刻的耐心比例，锁定报酬系数用
      alpha: 1,
      // 动画字段只由 updateCustomers / drawCustomers 读写，不改变顾客状态枚举
      walkPhase: shop.effect() * Math.PI * 2, // 步态相位，避免多人同步起脚
      lookTimer: 0,                   // walkin 环顾找座的换向计时
      lookDir: 0,                     // 环顾方向：-1 左、0 正前、1 右
      settleTimer: 0,                 // 到座拉椅入座的短停顿，结束才切 waiting
      angryTimer: 0,                  // 愤怒起身停顿计时，结束才开始离席移动
      angryChairTimer: 0,             // 倒椅视觉保留计时，不占用或释放座位
      impatientTimer: shop.effect() * 0.9, // 等待小动作的节拍起点（视觉节拍 ×1.5）
      celebrateTimer: 0,              // 完美料理庆祝计时
      celebrateKind: 0,               // 庆祝强度：3 星最强，2 星较轻
      expectMissFx: false,            // 是否已生成本客人的差评黑气，避免逐帧重复生成
      teaFxTimer: 0,                  // 倒茶完成后的蒸汽粒子节拍
      moneyFxSpawned: false,          // 本次结账是否已经生成金币轨迹
      // 倒酒演示（#227）：约四成客人额外需要啤酒，窗口取耐心 ×0.85（演示校准），与倒茶窗口独立计时
      beerNeed: shop.random() < CONFIG.BEER_CHANCE,
      beerDone: false,
      beerTimer: 0,                   // 入座切 waiting 时按 patienceMax 初始化
      backFacing: seat >= 5,          // 近端两座背向镜头（程序发盖近似，绘制层读取）
    });
    deps.sfx.play('bubble'); // 入场气泡音，轻用：只在生成时放一次
    return true;
  }

  /* 差评扣罚只有一处定义：等待客人生气离店与离店后的脏桌超时共用同一数字，
   * 但脏桌超时没有在场客人，所以不能复用 goAngry 的离店状态转移。 */
  function applyBadReview(): void {
    shop.night.badReviews++;
    shop.night.reputation -= CONFIG.REP_ANGRY_PENALTY;
    if (shop.night.reputation <= 0) {
      shop.night.reputation = 0;
      endNight();
    }
  }

  function goAngry(c: Customer) {
    // 拍桌起身是 angry 状态内的前置视觉阶段：先停顿蓄势，再由 updateCustomers
    // 以原有 ANGRY_WALK_OUT 速度移动，因此差评只在此处结算一次，不新增顾客状态。
    if (c.state === 'angry' && c.angryTimer > 0) return;
    c.state = 'angry';
    c.redFace = true;
    c.angryTimer = CONFIG.ANGRY_STAND_DURATION;
    c.angryChairTimer = CONFIG.ANGRY_CHAIR_DURATION;
    spawnBlackSmoke(c);
    shop.night.angry++;
    applyBadReview();
    addFloat(c.x, CUSTOMER_FEET_Y - 201, '客人等不及走了', '#ff6b5e'); // 浮字贴顾客头顶：旧行 460 相对顾客脚线 661 的偏移，车道换算后同距
    deps.sfx.play('bad');
    // 若该客人已有料理在制/待取，料理随人走作废（鱼已消耗），resolveCook 里会处理
  }

  function payCustomer(c: Customer) {
    const dish = c.dish!;
    var r = shop.recipes[dish.recipe];
    if (!r) return;
    // 报酬 = 基准价 × 星级系数 × 耐心系数，整百取整；
    // revenue/tips 拆分：基准价部分记 revenue，星级与耐心带来的溢价记 tips（tips 不为负）
    var factor = (CONFIG.PATIENCE_FACTOR_MIN +
      (CONFIG.PATIENCE_FACTOR_MAX - CONFIG.PATIENCE_FACTOR_MIN) * clamp(c.servedRatio, 0, 1)) * (c.tipMult || 1);
    var total = roundToHundred(r.basePrice * CONFIG.STAR_FACTORS[dish.stars - 1] * factor);
    var base = roundToHundred(r.basePrice);
    var tips = Math.max(0, total - base);
    /* 期望落差只记数不改钱：星级低于期望是展示压力，不另设未经核实的扣款口径。 */
    if (dish.stars < (c.starExpect || 1)) shop.night.expectMiss++;
    shop.night.revenue += total - tips;
    shop.night.tips += tips;
    // 每位客人只在 eating 离开时结一次账。奖励与正常小费共用打烊结算路径。
    if (c.teaDone && dish.stars >= 2 && shop.night.teaPairs < CONFIG.TEA_TARGET) {
      shop.night.teaPairs++;
      if (shop.night.teaPairs === CONFIG.TEA_TARGET) {
        shop.night.tips += CONFIG.TEA_BONUS;
        spawnMoneyFly(173, 204, 490);
      }
    }
    const leg = voyageLeg(shop.save);
    if (leg && r.id === 'coast_' + leg.fish) shop.night.signature++;
    shop.night.goodReviews++;
    if (!c.moneyFxSpawned) {
      c.moneyFxSpawned = true;
      spawnMoneyFly(c.x, CUSTOMER_FEET_Y - 191, 80); // 钱从顾客头顶上方飞向左上钱袋计数器（目标是屏幕空间 HUD，起点贴车道）
    }
    addFloat(c.x, CUSTOMER_FEET_Y - 191, '+¥' + total, '#ffd166'); // 结账浮字：旧行 470 相对脚线同距
    deps.sfx.play('coin');
  }

  /* 脏桌计时与倒茶窗口同口径：火候判定占用点击时暂停计时，玩家结束判定后仍有机会清理。
   * 超时只扣一次并自动收盘释放座位，避免一张脏桌把座位永久堵死到打烊。 */
  function updateSeats(dt: number) {
    for (var seat = 0; seat < CONFIG.MAX_SEATS && !shop.night.closing; seat++) {
      if (!shop.night.seatDirty[seat] || shop.night.cook) continue;
      shop.night.dirtyTimer[seat] -= dt;
      if (shop.night.dirtyTimer[seat] > 0) continue;
      shop.night.dirtyTimer[seat] = 0;
      if (!shop.night.dirtyPenalized[seat]) {
        shop.night.dirtyPenalized[seat] = true;
        shop.night.tableTimeout++;
        addFloat(SEAT_XS[seat], COUNTER_PLATE_Y + 12, '清桌太晚，差评了', '#ff6b5e'); // 脏盘已落在台面盘位，浮字贴盘位行
        deps.sfx.play('bad');
        applyBadReview();
      }
      shop.night.seatDirty[seat] = false;
      shop.night.seatBusy[seat] = false;
    }
  }

  function updateCustomers(dt: number) {
    for (var i = shop.night.customers.length - 1; i >= 0 && !shop.night.closing; i--) {
      var c = shop.night.customers[i];
      updateCustomerAnim(c, dt);
      switch (c.state) {
        case 'walkin':
          c.walkPhase += dt * 6;
          c.lookTimer -= dt;
          if (c.lookTimer <= 0) {
            c.lookTimer = 0.83 + shop.effect() * 0.75;
            c.lookDir = Math.floor(shop.effect() * 3) - 1;
          }
          if (c.settleTimer > 0) {
            // 到座拉椅：顾客停在座位前完成 0.5 秒环顾，期间不再前移（适度延长，会延后耐心初始化）。
            c.settleTimer -= dt;
            if (c.settleTimer <= 0) {
              c.x = c.targetX;
              c.state = 'waiting';
              c.patience = c.patienceMax;
              c.teaNeed = true;
              c.teaDone = false;
              c.teaTimer = Math.max(1, c.patienceMax * CONFIG.TEA_RATIO);
              if (shop.save?.restaurant?.teaAssistant) serveTea(c, true);
              if (c.beerNeed) c.beerTimer = Math.max(1, c.patienceMax * CONFIG.BEER_RATIO);
            }
            break;
          }
          c.x -= CONFIG.WALK_IN_SPEED * dt;
          if (c.x <= c.targetX) {
            c.x = c.targetX;
            c.settleTimer = 0.5;
          }
          break;
        case 'waiting':
          c.patience -= dt;
          /* 茶窗与酒窗都与耐心并行递减；判定占用点击时两窗同暂停，避免不可避免的超时。
           * 任一窗归零走既有愤怒路径（红脸、差评、扣声誉），与原作未及时供饮的后果同口径。 */
          if (!shop.night.cook) {
            if (c.teaNeed) {
              c.teaTimer -= dt;
              if (c.teaTimer <= 0) { goAngry(c); break; }
            }
            if (c.beerNeed && !c.beerDone) {
              c.beerTimer -= dt;
              if (c.beerTimer <= 0) { goAngry(c); break; }
            }
          }
          if (c.patience <= 0) goAngry(c);
          break;
        case 'pickup': // 料理已好，等客人伸手来取（契约：1.5 秒）
          c.pickupTimer += dt;
          if (c.pickupTimer >= CONFIG.COOK_PICKUP_DELAY) {
            c.state = 'eating';
            c.eatTimer = 0;
            if (c.dish && c.dish.stars >= 2 && c.celebrateTimer <= 0) startCelebration(c);
            deps.sfx.play('eat');
          }
          break;
        case 'eating':
          c.eatTimer += dt;
          if (c.eatTimer >= CONFIG.EAT_DURATION) {
            payCustomer(c);
            c.state = 'leaving';
          }
          break;
        case 'leaving':
          c.walkPhase += dt * 4.8;
          c.x += CONFIG.WALK_OUT_SPEED * dt;
          if (c.x > CONFIG.VIEW_W + 80) {
            shop.night.seatDirty[c.seat] = true;
            shop.night.dirtyTimer[c.seat] = CONFIG.TABLE_DIRTY_TIMEOUT;
            shop.night.dirtyPenalized[c.seat] = false;
            shop.night.customers.splice(i, 1);
          }
          break;
        case 'angry':
          c.walkPhase += dt * 6.6;
          if (c.angryTimer > 0) {
            c.angryTimer -= dt;
            break; // 拍桌起身停顿中不移动，停顿结束后恢复愤怒快步离席
          }
          c.x += CONFIG.ANGRY_WALK_OUT * dt;
          if (c.x > CONFIG.VIEW_W + 80) {
            // 只有正常吃完离店才在桌上留下脏盘；生气离店从未上菜，直接释放座位。
            shop.night.seatBusy[c.seat] = false;
            shop.night.customers.splice(i, 1);
          }
          break;
      }
    }
  }

  /* 顾客动画计时统一在这里递减，随后由 drawCustomers 按真实 state 读取：
   * celebrate/期望差评/倒茶蒸汽只是一次性视觉事件，不新增顾客状态枚举，
   * 也不会重复触发 goAngry、payCustomer 或 spawnCustomer 的经营逻辑。 */
  function updateCustomerAnim(c: Customer, dt: number) {
    if (c.celebrateTimer > 0) c.celebrateTimer -= dt;
    if (c.angryChairTimer > 0) c.angryChairTimer -= dt;
    if (c.teaFxTimer > 0) c.teaFxTimer -= dt;

    if (c.state === 'waiting') {
      c.impatientTimer -= dt;
      if (c.impatientTimer <= 0) {
        c.impatientTimer = 1.35;
        var ratio = c.patienceMax > 0 ? clamp(c.patience / c.patienceMax, 0, 1) : 1;
        if (ratio < 0.55) spawnTapDust(c);
      }
      // 期望落差的黑气在 pickup 生成（resolveCook），这里不再重复生成。
    }

    if (c.state === 'pickup' && c.dish && c.dish.stars === 3 && c.pickupTimer > 0.15 && c.celebrateTimer <= 0) {
      startCelebration(c);
    }
    if (c.state === 'eating' && c.teaDone && c.teaFxTimer > 0 && shop.effect() < dt * 2.2) {
      spawnSteam(c.x + 18, COUNTER_PLATE_Y - 2); // 进食蒸汽从台面餐盘升起（525 在旧前面板上，俯视后属台面）
    }
  }

  return { spawnCustomer, updateCustomers, updateSeats };
}

export type RestaurantService = ReturnType<typeof createRestaurantService>;
