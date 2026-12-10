/**
 * 夜晚寿司店场景工厂 —— 发起接待、点单、火候判定、上菜与三项桌边服务的一晚状态机。
 *
 * 原作对齐口径以 docs/DaveTheDiver/Design/restaurant-farms.md 与
 * systems-overview.md 为准：等待顾客须及时倒茶与倒啤酒，清桌须在窗口内完成，
 * 任一服务窗超时都会让顾客红脸、把好评换成差评；无人及时上菜同样走这条路。
 * 魅力数值不改小费，数值梯度保持单点定义，避免配方表与场景表双份漂移。
 *
 * 生命周期由三段相位收口：pending 未营业只推进待机动画，open 营业推进夜钟、
 * 客流、服务窗与判定，closing 熄灯冻结数值后超时才置 finished。主控只调
 * start/update/render/onKey/onClick，并在 finished 后读一次冻结的 nightResult；
 * 存档只经 S.icebox 一处被开判即扣，其余状态全部收在工厂闭包内，start 时整体重建。
 * debugState 是测试与组合根同步外壳的唯一只读快照面，字段以 RestaurantDebugState
 * 为准，新增字段只许追加，不许改名或改口径。
 */
import type { SceneDeps } from '../support/ports';
import type { GameState, NightResult, RecipeDef, CustomerDef } from '../support/types';

/** 归一化配方（数字键 1~4 用；字段兜底口径与旧 normalizeRecipes 一致）。 */
export interface NormRecipe {
  id: string;
  name: string;
  basePrice: number;
  difficulty: number;
  fishCost: Array<{ id: string; n: number }>;
  /** 展示前倾角（度，向观众俯视倾斜），口径与 RecipeDef.tiltDeg 一致，只由本场景展示读取。 */
  tiltDeg: number;
  /** 平面微旋角（度，负值右端下沉），口径与 RecipeDef.spinDeg 一致。 */
  spinDeg: number;
}

/** 顾客运行时状态（字段集与旧 spawnCustomer 的对象逐字一致）。 */
export interface RestaurantCustomer {
  seat: number;
  x: number;
  targetX: number;
  variant: number;
  tipMult: number;
  phase: number;
  state: string;
  patience: number;
  patienceMax: number;
  orderRecipe: number;
  starExpect: number;
  committed: boolean;
  redFace: boolean;
  teaNeed: boolean;
  teaDone: boolean;
  teaTimer: number;
  dish: { recipe: number; stars: number } | null;
  pickupTimer: number;
  eatTimer: number;
  servedRatio: number;
  alpha: number;
  walkPhase: number;
  lookTimer: number;
  lookDir: number;
  settleTimer: number;
  angryTimer: number;
  angryChairTimer: number;
  impatientTimer: number;
  celebrateTimer: number;
  celebrateKind: number;
  expectMissFx: boolean;
  teaFxTimer: number;
  moneyFxSpawned: boolean;
  /** 倒酒窗与倒茶窗同口径并行：入座时若需啤酒则按耐心比例起算，判定时暂停，超时红脸差评。 */
  beerNeed: boolean;
  beerDone: boolean;
  beerTimer: number;
  /** 近端座位背向镜头近似：只需在绘制层读它遮面，逻辑状态不依赖此标记。 */
  backFacing: boolean;
}

type Customer = RestaurantCustomer;

interface CookState {
  recipe: number;
  customer: Customer;
  segment: number;
  results: string[];
  t: number;
  dir: number;
  speed: number;
  zoneCenter: number;
  segTimer: number;
}

interface ServeAnimState {
  customer: Customer | null;
  seat: number;
  recipe: number;
  x: number;
  targetX: number;
  phase: string;
  timer: number;
  walkPhase: number;
  walkT: number;
  walkDir: number;
  prevX: number;
}

interface TeaAnimState {
  customer: Customer;
  seat: number;
  timer: number;
}

interface ParticleState {
  kind: string;
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number; rot: number; spin: number;
}

interface MoneyFxState {
  x: number; y: number; sx: number; sy: number; tx: number; ty: number;
  t: number; dur: number; rot: number;
}

interface FloatState {
  x: number; y: number; text: string; color: string; life: number; max: number;
}

/** 店面阶段：pending=未营业待机（图03/图09之间的开店前态），open=营业中。打烊仍用 closing 布尔。 */
export type RestaurantPhase = 'pending' | 'open';

interface NightState {
  anim: number;
  /** 店面相位：pending 冻结夜钟与客流、只推进待机动画；open 才推进营业逻辑。 */
  phase: RestaurantPhase;
  /** 长按（按住空格两秒）触发的翻倍推进开关，见 onKey 的按住计时；短按仍只判火候。 */
  skipHeld: boolean;
  /** 空格按住累计秒数（重复键事件推进），松开即清零；判定占用时不累积。 */
  skipHoldT: number;
  /** 本晚已结账的好评计数：每位正常吃完离店的顾客记一次，与差评计数互为对偶。 */
  goodReviews: number;
  /** 本晚已服务的倒酒次数，与倒茶次数并列计数，超时走同一差评路径。 */
  beerServed: number;
  nightTime: number;
  reputation: number;
  revenue: number; tips: number; dishes: number; perfect: number; angry: number;
  badReviews: number; expectMiss: number; teaServed: number;
  tableCleaned: number; tableTimeout: number;
  customers: Customer[];
  cleanFx: Record<string, number>;
  floats: FloatState[];
  particles: ParticleState[];
  moneyFx: MoneyFxState[];
  serveAnim: ServeAnimState | null;
  teaAnim: TeaAnimState | null;
  judgeHitT: number;
  judgeHitKind: string;
  closing: boolean;
  closingTimer: number;
  closedOverlayAlpha: number;
  cook: CookState | null;
  spawnTimer: number;
  seatBusy: boolean[];
  seatDirty: boolean[];
  dirtyTimer: number[];
  dirtyPenalized: boolean[];
}

/** debugState 快照字段面（A16，与旧 Object.defineProperty getter 逐字段一致）。 */
export interface RestaurantDebugState {
  customers: Array<{
    state: string; orderRecipe: number; patience: number; patienceMax: number;
    committed: boolean; redFace: boolean; starExpect: number;
    seat: number; x: number; teaNeed: boolean; teaDone: boolean; teaTimer: number;
    beerNeed: boolean; beerDone: boolean; beerTimer: number; backFacing: boolean;
  }>;
  phase: RestaurantPhase;
  skipHeld: boolean;
  goodReviews: number;
  beerServed: number;
  /** 座位横坐标表快照（按座位序），调试与验收点脏桌时直接读它，不再各抄一份旧坐标。 */
  seatXs: number[];
  cook: { t: number; zoneCenter: number; recipe: number; segment: number } | null;
  nightTime: number;
  reputation: number;
  dishes: number;
  badReviews: number;
  expectMiss: number;
  teaServed: number;
  tableCleaned: number;
  tableTimeout: number;
  seats: Array<{ seat: number; x: number; busy: boolean; dirty: boolean; dirtyTimer: number }>;
  revenue: number;
  tips: number;
  perfect: number;
  angry: number;
}

/**
 * 菜单域挂点上下文（#68 接口预置，本域不实现三栏菜单本体）。
 * 后续菜单域通过 RestaurantApi.setMenuHook 注入实现；未注入时点击
 * 只给行为中性的占位反馈（invokeMenuHook），禁止在此写死最终菜单文案。
 * openBusiness 供菜单编排完成后进营业使用（点横幅走菜单、点大按钮直接走它）。
 */
export interface RestaurantMenuContext {
  /** 直接开始营业（幂等：pending 时切到 open 并启动夜钟与客流）。 */
  openBusiness: () => void;
  /** 当前归一化配方表（只读快照，菜单域不得改写本场景的配方数组）。 */
  recipes: readonly NormRecipe[];
  /** 某配方按当前冰柜可做份数（与存量木牌同源，见 stockOf）。 */
  stockOf: (recipe: NormRecipe) => number;
  /** 当天数（dayNumber 口径）。 */
  day: number;
  /** 存档金币（S.cash，缺档为 0）。 */
  cash: number;
}
export type RestaurantMenuHook = (ctx: RestaurantMenuContext) => void;

export interface RestaurantApi {
  finished: boolean;
  nightResult: NightResult | null;
  start(state: GameState | null): void;
  /** pending→open：启动夜钟与客流（开始营业大按钮的程序入口，幂等）。 */
  openBusiness(): void;
  /**
   * 调试直达变体（autostart 与验收探针专用）：立刻开放并跳过首客缓冲，
   * 不依赖玩家点横幅。玩家路径禁止调用；正式流程只能经菜单或大按钮进营业。
   */
  openNow(): void;
  /** 注入菜单域实现（单一可替换挂点，见 RestaurantMenuHook）；传 null 恢复占位行为。 */
  setMenuHook(hook: RestaurantMenuHook | null): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onKey(e: KeyboardEvent): void;
  onClick(x: number, y: number): void;
  forceEnd(): void;
  readonly debugState: RestaurantDebugState;
}

export function createRestaurant(deps: SceneDeps): RestaurantApi {

  /* ============================ 可调数值 ============================ */

  const CONFIG = {
    VIEW_W: 1280,             // 画布宽（契约固定）
    VIEW_H: 720,              // 画布高（契约固定）

    NIGHT_TIME: 90,           // 每晚营业总秒数
    HUD_URGENT_TIME: 10,      // 剩余时间低于此值时 HUD 计时变红，制造打烊前的紧迫感
    SPAWN_STOP_REMAIN: 6,     // 剩余时间低于此值不再放新客进店，保证已进店的客人有饱腹机会

    MAX_SEATS: 7,             // 吧台式座位数 = 同时在场顾客上限（#225 按图05满座六七位扩至7；生成加密与债务平衡的联合校准仍待校，见 SPAWN_INTERVAL_BASE 注）
    SPAWN_FIRST_DELAY: 1.2,   // 每晚开场到第一位客人进店的缓冲，给玩家准备时间（pending 阶段不计时，点开始营业时重新起算）
    SKIP_MULT: 3,             // 长按跳过倍速（演示值，#222）：营业时钟与顾客推进 ×3，火候指针保持原速，见 update
    SPAWN_INTERVAL_BASE: 5.0, // 第 1 天的客人生成间隔（秒）；2026-12-10 由 6.5 加密，配合翻倍配方价校准还债可赢性。#225 的进一步加密须与债务平衡联合校准，本轮不先加密
    SPAWN_INTERVAL_STEP: 0.5, // 每过一天间隔缩短的秒数：天数越多客流越密，难度自然上升
    SPAWN_INTERVAL_MIN: 2.8,  // 间隔下限，防止后期密到无法操作
    SPAWN_RETRY_DELAY: 0.8,   // 没座位可放时的短重试间隔，避免空等整个生成周期

    WALK_IN_SPEED: 260,       // 客人入场行走速度 px/s
    WALK_OUT_SPEED: 300,      // 满意离店速度
    ANGRY_WALK_OUT: 380,      // 生气离店速度：走得更快，情绪通过速度外显

    PATIENCE_BASE: 16,        // 第 1 天客人耐心秒数
    PATIENCE_STEP: 0.5,       // 每天耐心递减秒数：后期客人更急躁
    PATIENCE_MIN: 10,         // 耐心下限
    TEA_RATIO: 0.6,           // 倒茶窗 = 耐心 × 0.6：原作只定性要求未及时倒茶红脸差评
                              // （S63/S70），未给秒数；取六成使窗口短于耐心、长于一次判定
    BEER_RATIO: 0.85,         // 倒酒窗 = 耐心 × 0.85：同茶窗口径，未及时倒酒同样红脸差评（S63）
    BEER_CHANCE: 0.4,         // 需要啤酒的顾客占比：与茶窗独立起算，两窗可同时存在
    TABLE_DIRTY_TIMEOUT: 12,  // 清桌窗秒数：原作只定性要求未及时清桌红脸差评（S63），
                              // 低到留给玩家一次判定加一次点击的机动窗口
    PATIENCE_FACTOR_MIN: 0.6, // 报酬里的耐心系数下限（ patience 见底时客人只肯付六折）
    PATIENCE_FACTOR_MAX: 1.2, // 耐心系数上限（耐心满格时最高 1.2 倍，鼓励快上菜）

    REP_MAX: 100,             // 声誉满值；头部改粉色好评条按此满值显示当前/上限数字（#76），三心显示退役
    REP_ANGRY_PENALTY: 20,    // 单个客人生气离店扣的声誉：约 5 个生气客即提前打烊

    STAR_FACTORS: [1.0, 1.5, 2.2], // 一/二/三星料理的报酬系数，三星跃升明显，激励练判定
    PRICE_ROUND: 100,         // 报酬四舍五入到的整百数，贴合日元现金感

    COOK_PICKUP_DELAY: 1.5,   // 料理做好后客人取餐的延迟秒数（契约要求）
    EAT_DURATION: 2.0,        // 进食时长秒数（契约要求）

    JUDGE_SEGMENTS: 2,        // 火候判定的段数（演示定值，原作段数待核，#425）
    JUDGE_SPEED_1: 0.85,      // 第 1 段指针往返速度：每秒扫过条长的比例
    JUDGE_SPEED_MUL: 1.5,     // 第 2 段速度倍率（第二段更快，提高上限）
    JUDGE_GREEN_HALF: 0.11,   // Good 绿区半宽（占条长比例）
    JUDGE_GOLD_HALF: 0.04,    // Perfect 金区半宽：窄得多，完美判定靠精度不靠蒙
    JUDGE_ZONE_MIN: 0.3,      // 判定区中心的随机范围：位置不固定，防止背板
    JUDGE_ZONE_MAX: 0.7,
    JUDGE_TIMEOUT: 5,         // 单段玩家长时间不按则自动记 miss，避免无限拖延卡住经营节奏

    /* 动画接入（#63–#76）：只控制视觉与人物位移，不参与价格、耐心和判定计算。
     * SERVE 阶段是顾客状态机之外的戴夫视觉行走；客人在此期间仍处于 pickup，
     * 因此原有 1.5 秒取餐计时和 cook 单份判定契约不变。 */
    SERVE_SPEED: 185,         // 戴夫端盘往返速度 px/s：标定口径为 chefWalk 独立周期 8/24 秒一轮、
                              // 88x120 绘制尺寸下每轮行进约 64 像素，步态时钟速率见 SERVE_WALK_T_RATE；
                              // 已核对 serveAnim 只在顾客进入 pickup 时启动（resolveCook），
                              // pickup→eating 由 pickupTimer 达 1.5 秒独立决定，serveAnim 只移动自身 x 并自清，
                              // 故本值只影响出菜视觉层行走快慢与步态推进，顾客真实状态计时不受影响
    SERVE_PAUSE: 0.42,        // 放下餐盘以及戴夫回吧台前的短暂停顿秒数（休闲节奏：视觉停顿 ×1.5，不改端盘速度）
    SERVE_RETURN_X: 640,      // 戴夫吧台后待命点，厨房与客座之间的分界

    ANGRY_STAND_DURATION: 0.7, // 愤怒客人拍桌起身的停顿秒数；期间不移动、不重复扣评（休闲节奏适度延长，会延后离席但不改差评结算）
    ANGRY_CHAIR_DURATION: 1.35,  // 倒椅提示的保留秒数（只保存视觉计时，不占用座位；纯视觉 ×1.5）

    TEA_ANIM_DURATION: 1.05,   // 倒茶动作时长（纯视觉 ×1.5）；茶水窗口仍按原茶计时判定
    CLEAN_TIME: 1.1,         // 清桌动作保留时长（纯视觉 ×1.5）；点击当帧仍完成原有清理逻辑
    CLOSED_LAMP_DURATION: 2.4, // 打烊逐盏关灯的视觉时长（×1.5，仍 <3s），结算完成状态保持原契约
    JUDGE_HIT_PAUSE: 0.12,    // 单段判定瞬间停顿秒数（闪光略延长），标志量由 recordResult 记录
  };

  /* ============================ 内置默认配方 ============================
   * data.js 尚未编写时的兜底（正式数值以 data.js 的 recipes 为准，价格与之对齐）：
   * fishCost = [{id, n}]（消耗的冰柜鱼），basePrice 基准价，difficulty 影响指针速度。
   * 鱼种 id 取自 ASSETS.md 的鱼清单，保证 demo 阶段真实可合成。
   */
  const DEFAULT_RECIPES: NormRecipe[] = [
    { id: 'nigiri',  name: '握寿司',   basePrice: 800,  difficulty: 1.0, fishCost: [{ id: 'sardine', n: 1 }], tiltDeg: 20, spinDeg: -4 },
    { id: 'sashimi', name: '刺身',     basePrice: 1400, difficulty: 1.2, fishCost: [{ id: 'mackerel', n: 1 }], tiltDeg: 18, spinDeg: -4 },
    { id: 'maki',    name: '海苔卷',   basePrice: 2400, difficulty: 1.4, fishCost: [{ id: 'clownfish', n: 1 }, { id: 'sardine', n: 1 }], tiltDeg: 22, spinDeg: -4 },
    { id: 'deluxe',  name: '豪华拼盘', basePrice: 6000, difficulty: 1.6, fishCost: [{ id: 'yellowtail', n: 1 }, { id: 'lobster', n: 1 }], tiltDeg: 16, spinDeg: -3 }
  ];

  // 7 个座位的吧台前横向坐标（顾客中心 x）。这是全仓唯一的座位坐标源：
  // 命中区、清桌浮字与 debugState 快照都读它，外部验收只许读快照、不许再抄第二份。
  const SEAT_XS = [180, 340, 500, 660, 820, 980, 1140];
  const CUSTOMER_IDS = ['customer_a', 'customer_b', 'customer_c']; // Actors 注册表里的人物 id（drawCustomers 按 variant 取模轮换）
  const SCENE_KEY_NIGHT = 'scene:restaurant_night';
  const SCENE_KEY_DAY = 'scene:restaurant_day';

  /* ============================ 全局状态 ============================ */

  let S: GameState | null = null;   // main.js 传入的存档状态引用（只读为主，仅 S.icebox 会被扣减）
  let recipes: NormRecipe[] = [];   // 归一化后的配方表（最多 4 条，对应数字键 1~4）
  let R: NightState = null!;        // 当晚运行时状态，start 时整体重建；未 start 前为 null（render/update 已判空，内部函数只在 start 后被调用）

  const Restaurant: RestaurantApi = {
    finished: false,     // 一晚是否结束（时间到或声誉归零）
    nightResult: null,   // {revenue, tips, dishes, perfect, angry}，finished 后由 main.js 读取
    start,
    openBusiness,
    openNow: () => {
      openBusiness();
      if (R && R.phase === 'open') R.spawnTimer = 0;
    },
    setMenuHook: (hook) => { menuHookImpl = hook; },
    update,
    render,
    onKey,
    onClick,
    forceEnd: () => endNight(),
    debugState: null as unknown as RestaurantDebugState,
  };

  /* ============================ 小工具 ============================ */

  function clamp(v: number, lo: number, hi: number) { return v < lo ? lo : (v > hi ? hi : v); }

  // 外部全局可能未加载或加载失败：一律吞掉异常静默跳过，demo 宁可没音效也不能崩
  function sfx(name: string) {
    try {
      if (deps.sfx && typeof deps.sfx.play === 'function') deps.sfx.play(name);
    } catch (e) { /* 静默 */ }
  }

  function toast(text: string, type?: string) {
    try {
      if (deps.ui && typeof deps.ui.toast === 'function') deps.ui.toast(text, type);
    } catch (e) { /* 静默 */ }
  }

  function dayNumber() {
    return (S && typeof S.day === 'number' && S.day > 0) ? S.day : 1;
  }

  function isPending(): boolean {
    return !!R && R.phase === 'pending';
  }

  /* 菜单挂点：pending 期画面横幅是唯一入口，宿主经 setMenuHook 接入三栏菜单；
   * 未接入时点击只给行为中性的占位反馈，不写菜单文案、也不进营业。 */
  let menuHookImpl: RestaurantMenuHook | null = null;
  function invokeMenuHook(): void {
    if (menuHookImpl) {
      try {
        menuHookImpl({ openBusiness, recipes: recipes.slice(), stockOf, day: dayNumber(), cash: cashAmount() });
      } catch (e) { /* 菜单域异常不拖垮店面主循环 */ }
      return;
    }
    sfx('menu');
    toast('菜单（待接入）', 'warn');
  }

  /** pending→open：启动夜钟与首轮客流，并把调试直达的 openNow 一并清零。 */
  function openBusiness(): void {
    if (!R || R.phase !== 'pending') return;
    R.phase = 'open';
    R.spawnTimer = CONFIG.SPAWN_FIRST_DELAY;
    sfx('menu');
  }

  function cashAmount(): number {
    return S && typeof S.cash === 'number' && Number.isFinite(S.cash) ? S.cash : 0;
  }

  function roundToHundred(v: number) {
    return Math.round(v / CONFIG.PRICE_ROUND) * CONFIG.PRICE_ROUND;
  }

  /* ============================ 位图绘制（委托 Actors） ============================
   * 本文件不再自建 Image 缓存、也不再画带色矩形占位：全部位图走 deps.actors
   * 的统一管道（模型帧 → SVG → 统一占位），drawSprite 只是保留旧签名的一层
   * 转发，调用点与坐标口径都不变。Actors 本身没加载时 drawSprite 返回 false，
   * 由少数纯程序化底色（如背景渐变）兜底，绝不抛错。 */

  /* 旧签名转发层：(ctx, key, x, y, w, h, alpha, frameTime, flip)，坐标仍是
   * 左上角 + 宽高，内部换算成 Actors 的 topleft 锚点。返回 false 只发生在
   * Actors 未加载时；真图缺失由 Actors 内部画统一占位并返回 false，调用方
   * 不应再据此叠自己的色块回退。frameTime 为空时取营业时钟 R.anim。
   * pixel 默认随 Actors：实心绘制程关平滑、缺图降级 SVG 时由其内部处理。 */
  function drawSprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, w: number, h: number, alpha?: number, frameTime?: number, flip?: boolean) {
    var A = deps.actors || null;
    if (!A || typeof A.draw !== 'function') return false;
    try {
      return !!A.draw(ctx, key, {
        x: x, y: y, w: w, h: h,
        anchor: 'topleft',
        alpha: alpha,
        flip: !!flip,
        tSec: frameTime == null ? (R ? R.anim : 0) : frameTime,
      });
    } catch (e) { return false; }
  }

  /* 按钮底框是纯程序化 UI（非位图），保留一张本地圆角矩形绘制：它画的是
   * 制作按钮的属性样式而非缺图占位，颜色语义与位图管道无关。 */
  function buttonRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color?: string, alpha?: number, radius?: number) {
    var r = (radius == null) ? Math.min(10, w * 0.2, h * 0.2) : radius;
    if (alpha != null) ctx.globalAlpha = alpha;
    ctx.fillStyle = color || '#7a8699';
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (alpha != null) ctx.globalAlpha = 1;
  }

  function heartPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + r * 0.9);
    ctx.bezierCurveTo(cx - r * 1.4, cy - r * 0.1, cx - r * 0.6, cy - r * 1.1, cx, cy - r * 0.35);
    ctx.bezierCurveTo(cx + r * 0.6, cy - r * 1.1, cx + r * 1.4, cy - r * 0.1, cx, cy + r * 0.9);
    ctx.closePath();
  }

  function starPath(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / 5;
      var rr = (i % 2 === 0) ? r : r * 0.45;
      var px = cx + Math.cos(ang) * rr;
      var py = cy + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function setFont(ctx: CanvasRenderingContext2D, size: number, bold?: boolean) {
    // 系统字体栈：契约禁止外部字体，中文走系统默认
    ctx.font = (bold ? 'bold ' : '') + size + 'px "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';
  }

  /* ============================ 配方与冰柜 ============================ */

  // data.js 缺席时用内置配方；存在时按其顺序取前 4 条（数字键只有 1~4），字段逐项兜底。
  // tiltDeg/spinDeg 兜底到同位内置配方的角度：正式表的每道菜都带角度（见 game-data），
  // 这里只防旧表/空表丢字段时餐品悄悄变正向；角度本身不在场景里另设常量，改表即改展示。
  function normalizeRecipes(): NormRecipe[] {
    var list: RecipeDef[] | null = null;
    try {
      list = (deps.data && Array.isArray(deps.data.recipes)) ? deps.data.recipes : null;
    } catch (e) { list = null; }
    var src: Array<RecipeDef | NormRecipe> = (list && list.length > 0) ? list : DEFAULT_RECIPES;
    var out: NormRecipe[] = [];
    for (var i = 0; i < src.length && i < 4; i++) {
      var r = src[i] || {};
      var def = DEFAULT_RECIPES[i] || DEFAULT_RECIPES[0];
      out.push({
        id: (typeof r.id === 'string' && r.id) ? r.id : def.id,
        name: (typeof r.name === 'string' && r.name) ? r.name : def.name,
        basePrice: (typeof r.basePrice === 'number' && r.basePrice > 0) ? r.basePrice : def.basePrice,
        difficulty: (typeof r.difficulty === 'number' && r.difficulty > 0) ? r.difficulty : 1,
        fishCost: Array.isArray(r.fishCost) && r.fishCost.length > 0 ? r.fishCost : def.fishCost,
        tiltDeg: (typeof r.tiltDeg === 'number' && Number.isFinite(r.tiltDeg)) ? r.tiltDeg : def.tiltDeg,
        spinDeg: (typeof r.spinDeg === 'number' && Number.isFinite(r.spinDeg)) ? r.spinDeg : def.spinDeg
      });
    }
    return out;
  }

  function sushiIconKey(recipeId: string) { return 'ui:sushi_' + recipeId; }

  function iceboxCount(fishId: string) {
    if (!S || !S.icebox) return 0;
    var n = S.icebox[fishId];
    return (typeof n === 'number' && n > 0) ? n : 0;
  }

  /** 可做份数：每种鱼在冰柜里能撑几份该配方，取短板；配方不耗鱼时为 Infinity（木牌显 ∞）。木牌、按钮售罄、菜单挂点共用此源（#219/#435）。 */
  function stockOf(recipe: NormRecipe): number {
    if (!recipe || !recipe.fishCost || recipe.fishCost.length === 0) return Infinity;
    var minStock = Infinity;
    for (var i = 0; i < recipe.fishCost.length; i++) {
      var f = (recipe.fishCost[i] || { id: '', n: 1 }) as { id: string; n?: number };
      var need = (typeof f.n === 'number' && f.n > 0) ? f.n : 1;
      minStock = Math.min(minStock, Math.floor(iceboxCount(f.id) / need));
    }
    return minStock;
  }

  function hasFish(recipe: NormRecipe) {
    for (var i = 0; i < recipe.fishCost.length; i++) {
      var f = (recipe.fishCost[i] || { id: '', n: 1 }) as { id: string; n?: number };
      var need = (typeof f.n === 'number' && f.n > 0) ? f.n : 1;
      if (iceboxCount(f.id) < need) return false;
    }
    return true;
  }

  // 开判定即扣鱼：相当于把食材"预订"给这份料理。两段全 miss 时鱼照样消耗（浪费），
  // 这样冰柜计数与在制料理始终一致，也杜绝判定途中再点一份造成超扣。
  function deductFish(recipe: NormRecipe) {
    if (!S) return;
    if (!S.icebox) S.icebox = {};
    for (var i = 0; i < recipe.fishCost.length; i++) {
      var f = (recipe.fishCost[i] || { id: '', n: 1 }) as { id: string; n?: number };
      var need = (typeof f.n === 'number' && f.n > 0) ? f.n : 1;
      var cur = iceboxCount(f.id);
      S!.icebox[f.id] = Math.max(0, cur - need);
    }
  }

  /* ============================ 开局 ============================ */

  function start(state: GameState | null): void {
    S = state || null;
    if (S && !S.icebox) S.icebox = {}; // 契约里 icebox 应存在，这里再兜一层防止 main.js 漏初始化
    recipes = normalizeRecipes();

    R = {
      anim: 0,                       // 累计动画时钟（浮动、摆动都用它，避免依赖外部时间）
      phase: 'pending',              // 入场即未营业态：点横幅进菜单挂点、点大按钮直接 openBusiness
      skipHeld: false,
      skipHoldT: 0,
      goodReviews: 0,
      beerServed: 0,
      nightTime: CONFIG.NIGHT_TIME,  // 剩余营业秒数（pending 阶段冻结在满值）
      reputation: CONFIG.REP_MAX,
      revenue: 0, tips: 0, dishes: 0, perfect: 0, angry: 0, badReviews: 0, expectMiss: 0, teaServed: 0,
      tableCleaned: 0, tableTimeout: 0,
      customers: [],
      cleanFx: {},                   // 清桌擦拭保留计时：seat -> seconds，过期后删除
      floats: [],                    // 飘字（+¥、失败提示等）
      particles: [],                 // 程序化视觉粒子：完美星爆、差评黑气、茶汽与清桌擦拭
      moneyFx: [],                   // 金币飞入收银机的视觉轨迹，不参与金额计算
      serveAnim: null,               // 戴夫出菜行走状态：{recipe, x, phase, timer, customer, seat}
      teaAnim: null,                 // 戴夫倒茶动作：{customer, seat, timer}
      judgeHitT: 0,                  // 最近一次单段判定的瞬间停顿计时（纯视觉）
      judgeHitKind: '',              // 最近一次单段判定类型：perfect/good/miss
      closing: false,                // 打烊熄灯视觉阶段：数值已冻结，1.6 秒后才置 finished
      closingTimer: 0,               // 打烊熄灯剩余秒数，由 update 在营业阶段推进
      closedOverlayAlpha: 0,         // 打烊遮罩由亮到暗的视觉进度，结算数值不依赖它
      cook: null,                    // 当前料理的判定状态，null 表示空闲
      spawnTimer: CONFIG.SPAWN_FIRST_DELAY,
      seatBusy: new Array(CONFIG.MAX_SEATS),
      seatDirty: new Array(CONFIG.MAX_SEATS),
      dirtyTimer: new Array(CONFIG.MAX_SEATS),
      dirtyPenalized: new Array(CONFIG.MAX_SEATS)
    };
    for (var i = 0; i < CONFIG.MAX_SEATS; i++) {
      R.seatBusy[i] = false;
      R.seatDirty[i] = false;
      R.dirtyTimer[i] = 0;
      R.dirtyPenalized[i] = false;
    }

    Restaurant.finished = false;
    Restaurant.nightResult = null;

    // 不再预热：位图缓存已收敛到 Actors（actors.js），首次绘制时懒加载即可。

    sfx('menu'); // 每晚开场的菜单音，标记新的一晚开始
  }

  /* ============================ 顾客 ============================ */

  function spawnCustomer(): boolean {
    var seat = -1;
    for (var i = 0; i < CONFIG.MAX_SEATS; i++) {
      if (!R.seatBusy[i]) { seat = i; break; }
    }
    if (seat < 0) return false;
    R.seatBusy[seat] = true;

    // 星级期望只是气泡里给玩家的压力展示（演示展示，数值效果待客流系统定，#234/#437），加权随机偏二星（演示权重）
    var roll = Math.random();
    var expect = roll < 0.3 ? 1 : (roll < 0.75 ? 2 : 3);

    // 顾客性格接线：DATA.customers 三种形象各有耐心秒数与小费系数。
    // 耐心按当晚基础值比例缩放（保住随天数收紧的节奏），小费系数在结账时生效。
    // 旧版从不读 DATA.customers，表里的数值等于摆设。
    var custDef: CustomerDef | null = (deps.data.customers && deps.data.customers[seat % 3]) || null;
    var basePatience = Math.max(CONFIG.PATIENCE_MIN, CONFIG.PATIENCE_BASE - (dayNumber() - 1) * CONFIG.PATIENCE_STEP);
    var patienceMax = custDef && custDef.patience ? Math.max(CONFIG.PATIENCE_MIN, basePatience * custDef.patience / 26) : basePatience;

    R.customers.push({
      seat: seat,
      x: CONFIG.VIEW_W + 60,          // 从屏幕右侧入场
      targetX: SEAT_XS[seat],
      variant: seat % 3,              // 三张顾客图轮换
      tipMult: custDef && custDef.tipMult ? custDef.tipMult : 1,
      phase: Math.random() * Math.PI * 2, // 浮动动画相位错开，避免整齐划一的机械感
      state: 'walkin',                // walkin/waiting/pickup/eating/leaving/angry
      patience: 0,
      patienceMax: patienceMax,
      orderRecipe: Math.floor(Math.random() * recipes.length),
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
      walkPhase: Math.random() * Math.PI * 2, // 步态相位，避免多人同步起脚
      lookTimer: 0,                   // walkin 环顾找座的换向计时
      lookDir: 0,                     // 环顾方向：-1 左、0 正前、1 右
      settleTimer: 0,                 // 到座拉椅入座的短停顿，结束才切 waiting
      angryTimer: 0,                  // 愤怒起身停顿计时，结束才开始离席移动
      angryChairTimer: 0,             // 倒椅视觉保留计时，不占用或释放座位
      impatientTimer: Math.random() * 0.9, // 等待小动作的节拍起点（视觉节拍 ×1.5）
      celebrateTimer: 0,              // 完美料理庆祝计时
      celebrateKind: 0,               // 庆祝强度：3 星最强，2 星较轻
      expectMissFx: false,            // 是否已生成本客人的差评黑气，避免逐帧重复生成
      teaFxTimer: 0,                  // 倒茶完成后的蒸汽粒子节拍
      moneyFxSpawned: false,          // 本次结账是否已经生成金币轨迹
      // 倒酒演示（#227）：约四成客人额外需要啤酒，窗口取耐心 ×0.85（演示校准），与倒茶窗口独立计时
      beerNeed: Math.random() < CONFIG.BEER_CHANCE,
      beerDone: false,
      beerTimer: 0,                   // 入座切 waiting 时按 patienceMax 初始化
      backFacing: seat >= 5,          // 近端两座背向镜头（程序发盖近似，绘制层读取）
    });
    sfx('bubble'); // 入场气泡音，轻用：只在生成时放一次
    return true;
  }

  // 找一份料理该端给谁：在等位、未被预定、点的是同种寿司的客人里挑耐心最低（最急）的
  function findTarget(recipeId: string) {
    var best: Customer | null = null;
    for (var i = 0; i < R.customers.length; i++) {
      var c = R.customers[i];
      if (c.state !== 'waiting' || c.committed) continue;
      var r = recipes[c.orderRecipe];
      if (!r || r.id !== recipeId) continue;
      if (!best || c.patience < best.patience) best = c;
    }
    return best;
  }

  /* 差评扣罚只有一处定义：等待客人生气离店与离店后的脏桌超时共用同一数字，
   * 但脏桌超时没有在场客人，所以不能复用 goAngry 的离店状态转移。 */
  function applyBadReview(): void {
    R.badReviews++;
    R.reputation -= CONFIG.REP_ANGRY_PENALTY;
    if (R.reputation <= 0) {
      R.reputation = 0;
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
    R.angry++;
    applyBadReview();
    addFloat(c.x, 460, '客人等不及走了', '#ff6b5e');
    sfx('bad');
    // 若该客人已有料理在制/待取，料理随人走作废（鱼已消耗），resolveCook 里会处理
  }

  function payCustomer(c: Customer) {
    const dish = c.dish!;
    var r = recipes[dish.recipe];
    if (!r) return;
    // 报酬 = 基准价 × 星级系数 × 耐心系数，整百取整；
    // revenue/tips 拆分：基准价部分记 revenue，星级与耐心带来的溢价记 tips（tips 不为负）
    var factor = (CONFIG.PATIENCE_FACTOR_MIN +
      (CONFIG.PATIENCE_FACTOR_MAX - CONFIG.PATIENCE_FACTOR_MIN) * clamp(c.servedRatio, 0, 1)) * (c.tipMult || 1);
    var total = roundToHundred(r.basePrice * CONFIG.STAR_FACTORS[dish.stars - 1] * factor);
    var base = roundToHundred(r.basePrice);
    var tips = Math.max(0, total - base);
    /* 期望落差只记数不改钱：星级低于期望是展示压力，不另设未经核实的扣款口径。 */
    if (dish.stars < (c.starExpect || 1)) R.expectMiss++;
    R.revenue += total - tips;
    R.tips += tips;
    R.goodReviews++;
    if (!c.moneyFxSpawned) {
      c.moneyFxSpawned = true;
      spawnMoneyFly(c.x, 470, 80);
    }
    addFloat(c.x, 470, '+¥' + total, '#ffd166');
    sfx('coin');
  }

  /* 脏桌计时与倒茶窗口同口径：火候判定占用点击时暂停计时，玩家结束判定后仍有机会清理。
   * 超时只扣一次并自动收盘释放座位，避免一张脏桌把座位永久堵死到打烊。 */
  function updateSeats(dt: number) {
    for (var seat = 0; seat < CONFIG.MAX_SEATS; seat++) {
      if (!R.seatDirty[seat] || R.cook) continue;
      R.dirtyTimer[seat] -= dt;
      if (R.dirtyTimer[seat] > 0) continue;
      R.dirtyTimer[seat] = 0;
      if (!R.dirtyPenalized[seat]) {
        R.dirtyPenalized[seat] = true;
        R.tableTimeout++;
        addFloat(SEAT_XS[seat], 500, '清桌太晚，差评了', '#ff6b5e');
        sfx('bad');
        applyBadReview();
      }
      R.seatDirty[seat] = false;
      R.seatBusy[seat] = false;
    }
  }

  function updateCustomers(dt: number) {
    for (var i = R.customers.length - 1; i >= 0; i--) {
      var c = R.customers[i];
      updateCustomerAnim(c, dt);
      switch (c.state) {
        case 'walkin':
          c.walkPhase += dt * 6;
          c.lookTimer -= dt;
          if (c.lookTimer <= 0) {
            c.lookTimer = 0.83 + Math.random() * 0.75;
            c.lookDir = Math.floor(Math.random() * 3) - 1;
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
          if (!R.cook) {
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
            sfx('eat');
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
            R.seatDirty[c.seat] = true;
            R.dirtyTimer[c.seat] = CONFIG.TABLE_DIRTY_TIMEOUT;
            R.dirtyPenalized[c.seat] = false;
            R.customers.splice(i, 1);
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
            R.seatBusy[c.seat] = false;
            R.customers.splice(i, 1);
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
    if (c.state === 'eating' && c.teaDone && c.teaFxTimer > 0 && Math.random() < dt * 2.2) {
      spawnSteam(c.x + 18, 525);
    }
  }

  /* ============================ 制作与火候判定 ============================ */

  function randZoneCenter(): number {
    return CONFIG.JUDGE_ZONE_MIN + Math.random() * (CONFIG.JUDGE_ZONE_MAX - CONFIG.JUDGE_ZONE_MIN);
  }

  function startCook(recipeIndex: number): void {
    if (Restaurant.finished || !R) return;
    if (R.cook) return; // 同一时间只处理一份料理，判定是专注玩法，不允许并发
    var recipe = recipes[recipeIndex];
    if (!recipe) return;

    if (!hasFish(recipe)) {
      toast('冰柜里没有足够的鱼', 'bad');
      sfx('bad');
      return;
    }
    // 没有客人点这个寿司时拒绝开工：避免玩家浪费判定操作与食材，契约的"缺鱼置灰"只管鱼
    var target = findTarget(recipe.id);
    if (!target) {
      toast('现在没有客人想吃这个', 'warn');
      return;
    }
    target.committed = true;
    deductFish(recipe);

    R.cook = {
      recipe: recipeIndex,
      customer: target,
      segment: 0,
      results: [],            // 每段的判定结果：perfect/good/miss
      t: 0,                   // 指针位置（0~1，条长比例）
      dir: 1,                 // 往返方向
      speed: CONFIG.JUDGE_SPEED_1 * recipe.difficulty, // 难度越高指针越快
      zoneCenter: randZoneCenter(),
      segTimer: 0
    };
  }

  function judgePress(): void {
    var k = R.cook;
    if (!k) return;
    var d = Math.abs(k.t - k.zoneCenter);
    var res = (d <= CONFIG.JUDGE_GOLD_HALF) ? 'perfect' : (d <= CONFIG.JUDGE_GREEN_HALF) ? 'good' : 'miss';
    recordResult(k, res);
  }

  function recordResult(k: CookState, res: string) {
    k.results[k.segment] = res;
    // 判定停顿只是视觉节拍：在原判定结果产生后记录，不改变 judgePress 的阈值、
    // 段数推进或 timeout 逻辑，停顿期间 updateCook 仍按原速度推进指针。
    if (R) {
      R.judgeHitT = CONFIG.JUDGE_HIT_PAUSE;
      R.judgeHitKind = res;
    }
    if (res === 'perfect') sfx('ding'); // 金区命中给轻反馈，完美音效留给整道菜结算时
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
    var k = R.cook;
    if (!k) return;
    // 指针三角波往返：到边界反弹，形成规律的摆动节奏供玩家读条
    k.t += k.dir * k.speed * dt;
    if (k.t > 1) { k.t = 1; k.dir = -1; }
    if (k.t < 0) { k.t = 0; k.dir = 1; }
    k.segTimer += dt;
    if (k.segTimer >= CONFIG.JUDGE_TIMEOUT) recordResult(k, 'miss'); // 长按不按自动失误
  }

  function resolveCook(k: CookState) {
    R.cook = null;
    var perfects = 0, misses = 0;
    for (var i = 0; i < k.results.length; i++) {
      if (k.results[i] === 'perfect') perfects++;
      if (k.results[i] === 'miss') misses++;
    }

    // 两段全 miss：料理失败，鱼已在开工时扣掉。必须清掉 committed 并标记红脸，
    // 否则顾客会被 findTarget 永久跳过，直到耐心耗尽才以普通愤怒离店，玩家无从补救。
    if (misses >= CONFIG.JUDGE_SEGMENTS) {
      sfx('bad');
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
      sfx('bad');
      addFloat(CONFIG.VIEW_W / 2, 300, '客人走了，料理浪费了…', '#ff9f6b');
      return;
    }

    sfx(stars === 3 ? 'perfect' : 'ding');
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

    R.dishes++;
    if (stars === 3) R.perfect++;
    var starText = '';
    for (var s = 0; s < stars; s++) starText += '★';
    addFloat(cust.x, 455, starText + (stars === 3 ? ' 完美!' : ''), stars === 3 ? '#ffd166' : '#bfe3ff');
    if (stars < (cust.starExpect || 1)) spawnBlackSmoke(cust);
  }

  /* ============================ 程序化动画状态 ============================
   * 以下状态只服务于 render/update 的视觉层：顾客真实状态仍是
   * walkin/waiting/pickup/eating/leaving/angry，金额、耐心、判定和座位释放
   * 一律沿用原有函数，不在这里改写。 */

  /* walkT 是 chefWalk 姿态的秒级步态时钟：只在戴夫真正平移时累进，停下
   * 放盘（drop）或冻结在最后一帧时不推进，这样步频与位移严格成比例，
   * 不会站着原地迈步。walkPhase 保留原名只为兼容旧调试读取点。
   * 速率标定：chefWalk 是独立周期，8/24 秒走完一轮；88x120 绘制尺寸下
   * 每轮行进 64 像素，所以每像素位移推进 (8/24)/64 秒的步态时钟，即
   * 本速率（单位：秒/像素）。它只由步态周期与轮距决定，与 SERVE_SPEED
   * 解耦：改 SERVE_SPEED 只改旅行快慢，不改步频与位移的比例。 */
  var SERVE_WALK_T_RATE = (8 / 24) / 64; // 秒每像素：chefWalk 一轮 8/24 秒 ÷ 每轮 64 像素行程

  function startServeAnim(cust: Customer, recipeIndex: number) {
    if (!R || !cust) return;
    R.serveAnim = {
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
      var ang = (Math.PI * 2 * i) / count + (Math.random() * 0.35 - 0.175);
      var speed = 35 + Math.random() * 55;
      R.particles.push({
        kind: 'star',
        x: c.x,
        y: 500,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 35,
        life: 0,
        max: 0.91 + Math.random() * 0.35,
        size: 5 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 4.8
      });
    }
  }

  function spawnMoneyFly(x: number, y: number, targetX?: number) {
    if (!R) return;
    for (var i = 0; i < 4; i++) {
      R.moneyFx.push({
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
    if (!R || !c || c.expectMissFx) return;
    c.expectMissFx = true;
    for (var i = 0; i < 5; i++) {
      R.particles.push({
        kind: 'smoke',
        x: c.x + (i - 2) * 7 + (Math.random() * 6 - 3),
        y: 492 - Math.random() * 8,
        vx: (Math.random() - 0.5) * 14,
        vy: -24 - Math.random() * 18,
        life: -i * 0.08,
        max: 1.4,
        size: 7 + Math.random() * 7,
        rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.8
      });
    }
  }

  function spawnSteam(x: number, y: number) {
    if (!R) return;
    R.particles.push({
      kind: 'steam',
      x: x + (Math.random() * 8 - 4),
      y: y,
      vx: (Math.random() - 0.5) * 8,
      vy: -26 - Math.random() * 14,
      life: 0,
      max: 1.05,
      size: 4 + Math.random() * 4,
      rot: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.2
    });
  }

  function spawnTapDust(c: Customer) {
    if (!R || !c) return;
    R.particles.push({
      kind: 'dust',
      x: c.x + 26,
      y: 548,
      vx: 10 + Math.random() * 12,
      vy: -12 - Math.random() * 14,
      life: 0,
      max: 0.56,
      size: 3 + Math.random() * 3,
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
    var a = R.serveAnim;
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
        R.serveAnim = null;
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
    if (!R.teaAnim) return;
    R.teaAnim.timer -= dt;
    if (R.teaAnim.timer <= 0) { R.teaAnim = null; return; }
    // 蒸汽生成改为每秒率（dt*21 ≈ 旧 0.35/帧@60fps），不再随渲染帧率变化。
    if (R.teaAnim.customer && Math.random() < dt * 21) spawnSteam(R.teaAnim.customer.x + 18, 518);
  }

  function updateParticles(dt: number) {
    for (var i = R.particles.length - 1; i >= 0; i--) {
      var p = R.particles[i];
      p.life += dt;
      if (p.life >= p.max) {
        R.particles.splice(i, 1);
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
    for (var i = R.moneyFx.length - 1; i >= 0; i--) {
      var m = R.moneyFx[i];
      m.t += dt;
      if (m.t >= m.dur) {
        R.moneyFx.splice(i, 1);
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
    if (!R) return;
    if (R.judgeHitT > 0) R.judgeHitT -= dt;
    if (R.cleanFx) {
      for (var seatKey in R.cleanFx) {
        if (!Object.prototype.hasOwnProperty.call(R.cleanFx, seatKey)) continue;
        R.cleanFx[seatKey] -= dt;
        if (R.cleanFx[seatKey] <= 0) { delete R.cleanFx[seatKey]; continue; }
        // 清桌蒸汽改为每秒率（dt*15 ≈ 旧 0.25/帧@60fps），位置与绘制侧同频同相。
        var cleanSeat = parseInt(seatKey, 10);
        if (Math.random() < dt * 15) spawnSteam(SEAT_XS[cleanSeat] + Math.sin(R.anim * 5.5 + cleanSeat) * 22, 522);
      }
    }
    updateServeAnim(dt);
    updateTeaAnim(dt);
    updateParticles(dt);
    updateMoneyFx(dt);
  }

  /* ============================ 飘字 ============================ */

  function addFloat(x: number, y: number, text: string, color?: string) {
    R.floats.push({ x: x, y: y, text: text, color: color || '#ffffff', life: 0, max: 1.96 });
  }

  function updateFloats(dt: number) {
    for (var i = R.floats.length - 1; i >= 0; i--) {
      var f = R.floats[i];
      f.life += dt;
      f.y -= 30 * dt; // 缓慢上飘
      if (f.life >= f.max) R.floats.splice(i, 1);
    }
  }

  /* ============================ 一晚结束 ============================ */

  function endNight(): void {
    if (Restaurant.finished) return;
    // 打烊熄灯需要真实可见的 2.4 秒过程，但结算数值必须在开始打烊时冻结，
    // 因此先冻结 nightResult 并进入 closing 视觉阶段，计时结束后再置 finished，
    // 让 main.js 现有的 finished→onNightDone 跳转契约保持不变。
    if (!R.closing) {
      R.closing = true;
      R.closingTimer = CONFIG.CLOSED_LAMP_DURATION;
      R.closedOverlayAlpha = 0;
      Restaurant.nightResult = {
        revenue: R.revenue,
        tips: R.tips,
        dishes: R.dishes,
        perfect: R.perfect,
        angry: R.angry,
        badReviews: R.badReviews || 0,
        expectMiss: R.expectMiss || 0,
        teaServed: R.teaServed || 0,
        tableCleaned: R.tableCleaned || 0,
        tableTimeout: R.tableTimeout || 0,
        reputation: R.reputation
      };
      return;
    }
    Restaurant.finished = true;
    Restaurant.nightResult = {
      revenue: R.revenue,
      tips: R.tips,
      dishes: R.dishes,
      perfect: R.perfect, // 记三星料理数（比逐次 Perfect 判定更适合做战绩统计）
      angry: R.angry,
      badReviews: R.badReviews || 0,
      expectMiss: R.expectMiss || 0,
      teaServed: R.teaServed || 0,
      tableCleaned: R.tableCleaned || 0,
      tableTimeout: R.tableTimeout || 0,
      reputation: R.reputation
    };
  }

  /* ============================ 输入 ============================ */

  // 按住空格超过此秒数翻为跳过态：短按只判火候，长按才加速推进。
  const SKIP_HOLD_SECONDS = 2;

  function onKey(e: KeyboardEvent): void {
    if (!e || Restaurant.finished || !R) return;
    var key = e.key;
    if (key === ' ' || key === 'Spacebar') {
      if (isPending()) return;
      if (e.type === 'keydown' && e.repeat) {
        // 按住期间每帧重复键事件只累积计时，到阈值时翻为跳过态并提示一次。
        if (!R.cook && !R.skipHeld) {
          R.skipHoldT = (R.skipHoldT || 0) + 1 / 60;
          if (R.skipHoldT >= SKIP_HOLD_SECONDS) {
            R.skipHeld = true;
            toast('时间跳过中（松开空格恢复）', 'warn');
            sfx('menu');
          }
        }
        if (typeof e.preventDefault === 'function') e.preventDefault();
        return;
      }
      if (e.type === 'keyup') {
        if (R.skipHeld) { R.skipHeld = false; toast('恢复正常速度', 'warn'); }
        R.skipHoldT = 0;
        return;
      }
      if (R.cook) {
        judgePress();
        if (typeof e.preventDefault === 'function') e.preventDefault(); // 防止空格滚动页面
      }
      return;
    }
    if (key >= '1' && key <= '4') {
      if (!R.cook) startCook(parseInt(key, 10) - 1);
    }
  }

  function buttonRects() {
    // 与 render 里绘制的按钮共用同一套布局，保证命中判定和画面一致。
    // 纵向必须避开外壳五宫格（DOM 层占 626..720）：按钮行上提到吧凳带上方
    // （556..614），提示字随之移到 542；否则画布按钮会被 DOM 五宫格盖住且点不到。
    var n = recipes.length;
    var bw = 170, bh = 58, gap = 16;
    var total = n * bw + (n - 1) * gap;
    var x0 = (CONFIG.VIEW_W - total) / 2;
    var rects: Array<{ x: number; y: number; w: number; h: number }> = [];
    for (var i = 0; i < n; i++) {
      rects.push({ x: x0 + i * (bw + gap), y: 556, w: bw, h: bh });
    }
    return rects;
  }

  /* 等待气泡命中：与 drawOrderBubble 共用同一几何（150×64，y=412）。
   * 判定占用时 onClick 先走 judgePress，所以本函数只在无判定点击时被调用。 */
  function tryServeTea(x: number, y: number): boolean {
    for (var i = 0; i < R.customers.length; i++) {
      var c = R.customers[i];
      if (c.state !== 'waiting' || !c.teaNeed || c.teaDone) continue;
      var bx = c.x - 75;
      if (x >= bx && x <= bx + 150 && y >= 412 && y <= 412 + 64) {
        c.teaDone = true;
        c.teaNeed = false;
        c.teaTimer = 0;
        c.teaFxTimer = CONFIG.TEA_ANIM_DURATION;
        R.teaAnim = { customer: c, seat: c.seat, timer: CONFIG.TEA_ANIM_DURATION };
        R.teaServed++;
        addFloat(c.x, 470, '倒茶完成', '#bfe3ff');
        sfx('ding');
        return true;
      }
    }
    return false;
  }

  /* 倒酒命中与倒茶共用等待气泡几何（150×64，y=412）：点中等待需酒客的气泡即完成倒酒。
   * 两窗可同时存在，先茶后酒是点击归属的固定次序，玩家点一次只完成一件事。 */
  function tryServeBeer(x: number, y: number): boolean {
    for (var i = 0; i < R.customers.length; i++) {
      var c = R.customers[i];
      if (c.state !== 'waiting' || !c.beerNeed || c.beerDone) continue;
      var bx = c.x - 75;
      if (x >= bx && x <= bx + 150 && y >= 412 && y <= 412 + 64) {
        c.beerDone = true;
        c.beerTimer = 0;
        R.beerServed++;
        addFloat(c.x, 470, '倒酒完成', '#ffd166');
        sfx('ding');
        return true;
      }
    }
    return false;
  }

  /* 清桌命中区以台面上的脏盘为中心放宽：x 为座位中心 ±40，y 为 478–556
   * （盘体椭圆 488±13、计时条 504，命中带向下放宽到柜台面下沿，点在盘子下方的
   * 面板上也能清桌，对玩家更宽容）。它与茶气泡的 412–476、配方按钮的
   * 556–614 纵向不重叠，所以点击归属不会歧义。 */
  function tryCleanTable(x: number, y: number): boolean {
    for (var seat = 0; seat < CONFIG.MAX_SEATS; seat++) {
      if (!R.seatDirty[seat]) continue;
      var cx = SEAT_XS[seat];
      if (x >= cx - 40 && x <= cx + 40 && y >= 478 && y <= 556) {
        R.seatDirty[seat] = false;
        R.dirtyTimer[seat] = 0;
        R.seatBusy[seat] = false;
        R.cleanFx = R.cleanFx || {};
        R.cleanFx[seat] = CONFIG.CLEAN_TIME;
        R.tableCleaned++;
        addFloat(cx, 500, '清桌完成', '#bfe3ff');
        sfx('ding');
        return true;
      }
    }
    return false;
  }

  function onClick(x: number, y: number): void {
    if (Restaurant.finished || !R) return;
    if (isPending()) {
      // 未营业只响应两钮：横幅进菜单挂点，大按钮直接开营业；其余点击不进配方与服务。
      var pr = pendingHitRects();
      if (x >= pr.banner.x && x <= pr.banner.x + pr.banner.w && y >= pr.banner.y && y <= pr.banner.y + pr.banner.h) { invokeMenuHook(); return; }
      if (x >= pr.start.x && x <= pr.start.x + pr.start.w && y >= pr.start.y && y <= pr.start.y + pr.start.h) { openBusiness(); return; }
      return;
    }
    if (R.closing) return;
    // 判定阶段点画面任意处 = 按空格（契约要求），优先于一切服务与按钮命中
    if (R.cook) { judgePress(); return; }
    // 无判定占用时先茶后酒，再清桌，最后才落到配方按钮；次序固定避免同点歧义。
    if (tryServeTea(x, y)) return;
    if (tryServeBeer(x, y)) return;
    if (tryCleanTable(x, y)) return;
    var rects = buttonRects();
    for (var i = 0; i < rects.length; i++) {
      var b = rects[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        startCook(i);
        return;
      }
    }
  }

  /* ============================ 渲染 ============================ */

  function render(ctx: CanvasRenderingContext2D): void {
    if (!ctx) return;

    // 背景：图未就绪时画夜色渐变占位，保证画面永远是"深夜寿司店"的底色
    if (!drawSprite(ctx, SCENE_KEY_NIGHT, 0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H)) {
      var g = ctx.createLinearGradient(0, 0, 0, CONFIG.VIEW_H);
      g.addColorStop(0, '#0d1430');
      g.addColorStop(1, '#1b2547');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      for (var i = 0; i < 24; i++) { // 随手撒几颗星，占位也不失氛围
        var sx = (i * 173 + 61) % CONFIG.VIEW_W;
        var sy = (i * 97 + 23) % 220;
        ctx.fillRect(sx, sy, 2, 2);
      }
    }

    if (!R) { // start 尚未被调用：只画背景与提示
      setFont(ctx, 22, true);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.textAlign = 'center';
      ctx.fillText('寿司店还没开门', CONFIG.VIEW_W / 2, 360);
      ctx.textAlign = 'left';
      return;
    }

    /* 纵深顺序（由后向前）：背景（含烤进全景的料理台/吧凳/地板）→ 柜台后的三位
     * 戴夫（站立厨师/倒茶/端盘，三者互斥出现）→ 柜台前面板（遮三位戴夫的下半身，
     * 台面带 y=468..560）→ 台面上的物件（托盘菜/茶壶茶杯/脏盘/清桌特效）→ 顾客。
     * 柜台面板必须画在戴夫之后，这是「厨师在柜台后面」的唯一成立条件；
     * 旧版顺序是柜台→厨师，厨师反而站在柜台前面。 */
    drawChef(ctx);
    drawTeaAnim(ctx);
    drawServeAnim(ctx);
    drawCounter(ctx);
    drawCounterTopItems(ctx);
    drawCustomers(ctx);
    drawParticles(ctx);
    drawMoneyFx(ctx);
    if (isPending()) {
      // 待机不画按钮：横幅入口已由外壳 DOM 独占（见 drawPendingScene 说明）。
    } else {
      drawCookPanel(ctx);
      drawButtons(ctx);
    }
    drawHUD(ctx);
    drawFloats(ctx);

    if (Restaurant.finished || (R && R.closing)) drawClosedOverlay(ctx);
  }

  /* 未营业提示层：只画一行小字引导，不再自绘横幅与黄钮。横幅按钮已由外壳
   * （RestaurantChrome 的 DOM「开始营业」+「营业」）独占同一语义，各画一份只会
   * 叠字（实测两套文案交叉）。保留画布命中：点横幅矩形仍走菜单挂点、点黄钮矩形
   * 仍直接开营业，供无 DOM 外壳的直达与测试探针使用。 */

  function drawCounter(ctx: CanvasRenderingContext2D) {
    /* 吧台前面板：画在三位戴夫之后，遮住其 y=468 以下的下半身，形成「人站在
     * 吧台后面」。配色与全景模型夜间柜台一致（台面顶 0xa9743f → 体面 0x6e4525），
     * 面板与背景里烤进的柜台同矩形（468..560）叠合，只作遮挡层、不新增第二张柜台：
     * 背景柜台在戴夫之前画、会被戴夫的腿穿过，面板在其后画一遍把它盖回去。
     * 吧凳座面/凳腿由全景模型的五张吧凳承担（空座可见、坐下时被顾客遮住大半），
     * 本函数不再另画程序凳子——旧版 y=652 的程序凳面与模型凳面（顶约 560）上下
     * 错开约 90px，是「一个座位两张凳」的来源。 */
    var y = 468, h = 92;
    var grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, '#a9743f');
    grad.addColorStop(1, '#6e4525');
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, CONFIG.VIEW_W, h);
    ctx.fillStyle = '#c98d54'; // 台面上沿高光（与模型 counterHi 同色）
    ctx.fillRect(0, y, CONFIG.VIEW_W, 6);
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 2;
    for (var x = 80; x < CONFIG.VIEW_W; x += 160) { // 木板缝
      ctx.beginPath();
      ctx.moveTo(x, y + 6);
      ctx.lineTo(x, y + h);
      ctx.stroke();
    }
  }

  /* 台面物件层：画在柜台面板之后、顾客之前。物件都在柜台顶面带（y≈468..512 的
   * 台面透视带）内，与面板正面区分开：托盘里的菜搁在戴夫手边（台面沿）、
   * 茶壶茶杯在倒茶戴夫与顾客之间、脏盘停在座位前的台面上、清桌刷子沿台面横扫。
   * 旧版这四样都画在面板正面中段（y≈524..548，竖直面）或戴夫之前，被柜台和
   * 顾客各盖一半。 */
  function drawCounterTopItems(ctx: CanvasRenderingContext2D) {
    // 端盘戴夫托盘上的寿司：只在 toSeat 画，落点贴台面沿随戴夫 x 平移
    var a = R.serveAnim;
    if (a && a.phase === 'toSeat' && recipes[a.recipe]) {
      drawSushiIcon(ctx, recipes[a.recipe], a.x - 18, 442, 36);
    }
    drawTeaOverlay(ctx);
    drawDirtyPlates(ctx);
    drawCleanFx(ctx);
  }

  function drawChef(ctx: CanvasRenderingContext2D) {
    /* 站立厨师与端盘/倒茶的戴夫互斥：端茶或端盘进行时本函数不画，避免画面中心
     * 同时站着两个戴夫（旧版回程戴夫走向待命点 640 时与站立厨师叠在一起）。
     * 三位戴夫共用同一高度家族（128x180 站立 / 118x160 行走，与顾客 108x156 同量级；
     * 旧版站立 176x240 是同场的一倍身高）。 */
    if (R.serveAnim || R.teaAnim) return;
    /* 几何落点按「腰线贴台面沿」定：高 180 时 y=369，脚底 549（柜台底 560 之内），
     * 腰约在画面高 55% 处即 y≈468，正好被随后绘制的柜台面板（468 起）遮住下半身。
     * 旧版 y=235、高 240、脚底 475 只探进柜台 7px，即使顺序调对也遮不住。 */
    var w = 128, h = 180;
    var cx = CONFIG.VIEW_W / 2;
    var xShift = 0;
    var leanDeg = 0;
    var toolY = 0;
    var bob = Math.round(Math.sin(R.anim * 1.2) * 3); // chef 轻微起伏，避免立绘死板；取整保证落点为整数
    var y = 369 + bob;
    var saved = false;

    if (R.cook) {
      // 切菜：厨师随火候节拍前后小幅俯身，判定面板负责提示，这里只做身体语言。
      leanDeg = Math.sin(R.anim * 7) * 3;
      xShift = Math.round(Math.sin(R.anim * 7) * 3);
      toolY = Math.round(Math.abs(Math.sin(R.anim * 7)) * 7); // 切菜 ω=7（约 0.9 秒一刀），原 5.5 略慢导致刀光与判定节拍脱钩感
      ctx.save();
      saved = true;
      ctx.translate(cx, y + h * 0.62);
      ctx.rotate(leanDeg * Math.PI / 180);
      ctx.translate(-cx, -(y + h * 0.62));
    } else if (R.anim % 6 < 0.83) {
      // 待客小动作：磨刀——短促前后摆动，不引入新帧，也不占用判定状态。
      leanDeg = Math.sin(R.anim * 4.5) * 2;
      xShift = Math.round(Math.sin(R.anim * 4.5) * 2);
      toolY = 3;
      ctx.save();
      saved = true;
      ctx.translate(cx, y + h * 0.62);
      ctx.rotate(leanDeg * Math.PI / 180);
      ctx.translate(-cx, -(y + h * 0.62));
    } else if (R.anim % 7.5 < 0.75) {
      // 摆盘等待：手臂高度的轻微上下点动，几秒后回到待客磨刀。
      toolY = Math.round(Math.sin(R.anim * 3) * 3);
    }

    var x = Math.round(cx - w / 2) + xShift;
    /* Actors 没就绪时（main.js 未加载顺序异常）不画本体：刀光 overlay 仍可
     * 画，但不自建色块占位——占位职责已经统一收敛到 Actors 内部。 */
    var A = deps.actors || null;
    if (A && typeof A.drawCharacter === 'function') {
      try {
        A.drawCharacter(ctx, 'dave', 'chef', {
          x: x + w / 2, y: y + h / 2, w: w, h: h, anchor: 'center', tSec: R.anim,
          /* 与出菜绘制同帧并存（吧台厨师与端盘行走的戴夫），混合键必须
           * 分开：共用同键时每帧两种姿态交替写状态，会误触发交叉淡化闪烁。 */
          transition: true, transKey: 'daveRestChef',
        });
      } catch (e) { /* Actors 异常时本帧跳过本体，overlay 与结算逻辑不受影响 */ }
    }
    if (R.cook || R.anim % 6 < 0.83) {
      // 程序化厨具提示：切菜火花与磨刀闪光都用短线绘制，不新增美术资源。
      // 落点贴新站位的手位（y+92 ≈ 461，即柜台顶沿 468 之上一线）：料理台面在台沿
      // 之下一点，刀光正好压着台面；旧落点 y+105 随旧站位在半空。
      var tx = cx + 48 + xShift;
      var ty = y + 92 + toolY;
      ctx.strokeStyle = R.cook ? '#ffd166' : '#cfd8e3';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(tx - 16, ty);
      ctx.lineTo(tx + 22, ty - 7);
      ctx.stroke();
      if (R.cook && ((R.anim * 6) | 0) % 2 === 0) {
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
    var a = R.serveAnim;
    if (!a) return;
    var w = 118, h = 160;
    /* 端盘戴夫全程走在柜台后平面：脚底 562 贴柜台底沿（560），随后绘制的柜台面板
     * 遮住其 468 以下，下半身藏在吧台后，只露上半身与托盘——与出自同一后厨的
     * 站立厨师、倒茶戴夫同平面。旧版地面线 525 正落在柜台正面带 468..560 中间，
     * 等于在柜台板面上横着走；尺寸 88x120 也比站立厨师小一倍高。 */
    var groundY = 562;
    var walking = a.phase === 'toSeat' || a.phase === 'toChef';
    var A = deps.actors || null;
    if (A && typeof A.drawCharacter === 'function') {
      try {
        if (walking) {
          A.drawCharacter(ctx, 'dave', 'chefWalk', {
            x: a.x, y: groundY, w: w, h: h, anchor: 'feet',
            flip: (a.walkDir || 1) > 0, tSec: a.walkT || 0,
            transition: true, transKey: 'daveRestServe',
          });
        } else {
          A.drawCharacter(ctx, 'dave', 'chef', {
            x: a.x, y: groundY, w: w, h: h, anchor: 'feet', tSec: R.anim,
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
      ctx.fillText('…', a.x, 394);
      ctx.textAlign = 'left';
    }
  }

  /* 倒茶戴夫本体：站在柜台后（脚底 562，与站立厨师/端盘戴夫同一平面），位于
   * 顾客左侧探身倒茶；茶壶与水流由 drawTeaOverlay 在柜台面板之后画（在台面上方）。
   * 旧版只画悬空茶壶、没有人，水流落点还在顾客胸口（528）。 */
  function drawTeaAnim(ctx: CanvasRenderingContext2D) {
    var a = R.teaAnim;
    if (!a || !a.customer) return;
    var c = a.customer;
    var A = deps.actors || null;
    if (A && typeof A.drawCharacter === 'function') {
      try {
        A.drawCharacter(ctx, 'dave', 'chef', {
          x: c.x - 82, y: 562, w: 118, h: 160, anchor: 'feet', tSec: R.anim,
          transition: true, transKey: 'daveRestTea',
        });
      } catch (e) { /* Actors 异常跳过本体，茶壶叠层仍由台面层画 */ }
    }
  }

  function drawTeaOverlay(ctx: CanvasRenderingContext2D) {
    var a = R.teaAnim;
    if (!a || !a.customer) return;
    var c = a.customer;
    var p = clamp(1 - a.timer / CONFIG.TEA_ANIM_DURATION, 0, 1);
    var pour = Math.sin(p * Math.PI);
    /* 壶在倒茶戴夫右手边（台面沿上）、杯在顾客面前台面上：水流从壶嘴落进杯口，
     * 两点都在柜台顶面带（468..512）内，不再落到顾客胸口。 */
    var tx = c.x - 40 + pour * 16;
    var ty = 470 - pour * 10;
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
    ctx.quadraticCurveTo(tx + 34, ty + 20, c.x + 22, 498);
    ctx.stroke();
    // 茶杯停在顾客面前的台面上（椭圆杯口 + 杯身），水流正落进杯里
    ctx.fillStyle = '#e8e4f0';
    ctx.beginPath();
    ctx.ellipse(c.x + 22, 498, 15, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#cfe3ee';
    ctx.fillRect(c.x + 22 - 13, 498, 26, 9);
    ctx.strokeStyle = '#3a2a20';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(c.x + 22 - 13, 498, 26, 9);
  }

  function drawCleanFx(ctx: CanvasRenderingContext2D) {
    if (!R.cleanFx) return;
    for (var seatKey in R.cleanFx) {
      if (!Object.prototype.hasOwnProperty.call(R.cleanFx, seatKey)) continue;
      var seat = parseInt(seatKey, 10);
      var left = R.cleanFx[seatKey];
      var p = clamp(1 - left / CONFIG.CLEAN_TIME, 0, 1);
      var cx = SEAT_XS[seat];
      var dx = Math.sin((R.anim * 5.5) + seat) * 22;
      var alpha = clamp(1 - p, 0, 1) * 0.85;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx + dx - 22, 490);
      ctx.lineTo(cx + dx + 22, 490);
      ctx.stroke();
      ctx.fillStyle = '#e8f6ff';
      ctx.fillRect(cx + dx - 24, 484, 48, 7);
      ctx.restore();
    }
  }

  function drawParticles(ctx: CanvasRenderingContext2D) {
    for (var i = 0; i < R.particles.length; i++) {
      var p = R.particles[i];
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
    for (var i = 0; i < R.moneyFx.length; i++) {
      var m = R.moneyFx[i];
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

  function drawCustomers(ctx: CanvasRenderingContext2D) {
    for (var i = 0; i < R.customers.length; i++) {
      var c = R.customers[i];
      /* 顾客源图是 36x52，旧尺寸 117x169 不是整数倍（3.25 倍），细线在此处
       * 比潜水更明显。改用 3 倍的 108x156，并保持落点取整。 */
      var w = 108, h = 156;
      var baseBob = Math.round(Math.sin(R.anim * 1.3 + c.phase) * 4);
      var walkBob = 0;
      var walkLean = 0;
      var lookLean = 0;
      var celebrateY = 0;
      var patienceRatio = c.patienceMax > 0 ? clamp((c.patience || 0) / c.patienceMax, 0, 1) : 1;
      var impatient = clamp(1 - patienceRatio, 0, 1);

      /* 左右倾摆幅度统一收小：旋转枢轴在脚底（groundY），身高 156px 时
       * 0.1 rad 会让头顶横移约 16px，所以正常状态峰值压到 0.04 rad
       * 以内（约 6px），愤怒状态保留到 0.065 rad 的明显倾身但不再夸张；
       * 竖直 bob（baseBob/walkBob）不受影响，频率也保持原样。 */
      if (c.state === 'walkin' || c.state === 'leaving' || c.state === 'angry') {
        walkBob = Math.round(Math.abs(Math.sin(c.walkPhase || 0)) * 5);
        walkLean = Math.sin(c.walkPhase || 0) * 0.018;
        if (c.state === 'walkin') lookLean = (c.lookDir || 0) * 0.03;
        if (c.state === 'walkin' && c.settleTimer > 0) {
          walkLean = -0.02;
          lookLean = Math.sin(R.anim * 2.4 + c.phase) * 0.035;
        }
      }
      if (c.state === 'waiting') {
        walkLean = Math.sin(R.anim * (1.2 + impatient * 2.4) + c.phase) * (0.012 + impatient * 0.028);
        baseBob += Math.round(Math.sin(R.anim * (3 + impatient * 5.4) + c.phase) * impatient * 3);
        if (patienceRatio < 0.3) baseBob += Math.round(Math.sin(R.anim * 6.8 + c.phase) * 1.5); // 焦躁颤动 ω=6.8（周期约 0.92 秒），原 11 已超敲腿类目标区间上限
      }
      if (c.state === 'eating') {
        baseBob += Math.round(Math.sin(R.anim * 3.8 + c.phase) * 3);
        walkLean = Math.sin(R.anim * 3.8 + c.phase) * 0.015;
      }
      if (c.state === 'angry' && c.angryTimer > 0) {
        var ap = clamp(1 - c.angryTimer / CONFIG.ANGRY_STAND_DURATION, 0, 1);
        walkLean = ap < 0.45 ? 0.065 : 0.065 - (ap - 0.45) / 0.55 * 0.065;
        if (ap < 0.45) baseBob += Math.round(Math.sin(R.anim * 6.2) * 2); // 拍桌起身颤动 ω=6.2（周期约 1.0 秒），原 9.6 偏快
      }
      if (c.celebrateTimer > 0) {
        var cp = clamp(c.celebrateTimer / (c.celebrateKind === 3 ? 1.19 : 0.63), 0, 1);
        celebrateY = -Math.abs(Math.sin((1 - cp) * Math.PI * 3)) * (c.celebrateKind === 3 ? 13 : 7);
        walkLean += Math.sin((1 - cp) * Math.PI * 2) * 0.025;
      }

      var bob = baseBob + walkBob;
      var x = Math.round(c.x) - w / 2;
      var y = 505 + bob + celebrateY; // 与旧落点同名同值供后续 mood UI 取坐标
      /* 入场/离场走顾客座椅前面的过道（脚线比坐姿低 26px）：离座位远时在过道里
       * 走，接近自己座位时才回到坐姿落点。否则全程与已坐下的顾客同一地面线、
       * 同一画法，会从他们和凳腿上面横穿过去。 */
      if (c.state === 'walkin' || c.state === 'leaving') {
        var laneDip = clamp((Math.abs(c.x - c.targetX) - 40) / 160, 0, 1) * 26;
        y += laneDip;
      }
      /* 愤怒起身：整只上抬 16px，与坐姿读出区别（无专用起身姿势帧时的程序化近似）。 */
      if (c.state === 'angry') y -= 16;
      var groundY = y + h; // 本地落点 (x, y) 的底边中点，feet 锚与旧落点等价
      var charId = CUSTOMER_IDS[c.variant % CUSTOMER_IDS.length];
      ctx.save();
      ctx.translate(Math.round(c.x), Math.round(groundY));
      ctx.rotate(walkLean + lookLean);
      ctx.translate(-Math.round(c.x), -(Math.round(groundY)));
      var lowPatience = c.state === 'waiting' && c.patienceMax > 0 && patienceRatio < 0.3;
      /* 顾客步态时钟标定：正面人物新增 walk 段，周期 0.5 秒。顾客入场
       * 速度 260px/s、离场 300px/s（CONFIG.WALK_IN_SPEED/WALK_OUT_SPEED），
       * 绘制高度 156 时每轮行进约 83 像素，严格匹配的 tSec 速率约为
       * 1.6–1.8（真实秒倍率），但那会把步频推到每秒 6 步以上读成原地
       * 快踩，所以除数取 4.5 把速率压到入场 1.33、离场 1.07 的急促步态，
       * 残余滑步可接受。walkPhase 在 walkin 以 dt*6、leaving 以 dt*4.8
       * 递增且横幅摆动等其他读取点仍依赖它，所以只在绘制侧除以 4.5。
       * 其余状态（含 angry 与
       * 等待）传站立呼吸：pose 用 'stand'、tSec 用 R.anim，angry 的既有
       * 红色脉冲在下方原样保留。注册表中顾客没有 walk_pose 键时回落到
       * stand 键取帧，但动画名仍正确取到 walk 段，这是预期行为。 */
      var custWalking = c.state === 'walkin' || c.state === 'leaving';
      var custT = custWalking ? (c.walkPhase || 0) / 4.5 : R.anim;
      var ActorsRef = deps.actors || null;
      if (ActorsRef && typeof ActorsRef.drawCharacter === 'function') {
        try {
          /* charId 即注册表人物 id；缺帧由 Actors 画统一占位并标短名。 */
          ActorsRef.drawCharacter(ctx, charId, custWalking ? 'walk' : 'stand', {
            x: c.x, y: groundY, w: w, h: h, anchor: 'feet',
            alpha: c.alpha, tSec: custT,
          });
        } catch (e) { /* Actors 异常时本帧跳过顾客本体，mood UI 仍画 */ }
      }
      /* 坐凳面覆层（就坐状态）：全景模型的吧凳座面顶约 y=560，画在顾客身体之前，
       * 顾客的站姿双腿会直穿凳面。这里在本之后补一张凳面前缘（臀位 y≈groundY-64，
       * 按 156 高站姿约在腿中段），压住穿过的大腿上段，读出「坐着」而不是
       * 「站在凳子前面」。入场/离场在过道行走不画（人不在座上）。 */
      if (!custWalking && c.seat >= 0) {
        ctx.fillStyle = '#8a4a2b';
        ctx.beginPath();
        ctx.ellipse(c.x, groundY - 64, 47, 11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b55a3a';
        ctx.beginPath();
        ctx.ellipse(c.x, groundY - 68, 44, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (lowPatience) {
        // #66 双通道：顾客本体泛红抖动与气泡条脉冲同时发生，数值阈值不改。
        var pulse = 0.18 + Math.sin(R.anim * 6 + c.phase) * 0.08;
        ctx.save();
        ctx.globalAlpha = clamp(pulse, 0.08, 0.32);
        ctx.fillStyle = '#ff3b30';
        ctx.beginPath();
        ctx.ellipse(c.x, y + h * 0.48, w * 0.52, h * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,59,48,0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
      }
      if (c.state === 'waiting' && c.teaNeed && !c.teaDone) {
        // 等待敲桌：耐心消耗时在桌面带画短促敲击线，幅度随耐心比例递增。
        var tap = Math.sin(R.anim * (2.4 + impatient * 4.8) + c.phase);
        if (tap > 0.55) {
          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(c.x + 24, 548);
          ctx.lineTo(c.x + 42, 548 - tap * 6);
          ctx.stroke();
        }
      }
      if (c.state === 'eating' && c.dish && c.dish.stars === 3 && (R.anim % 2.1) < 0.33) {
        // 偶尔举拇指的程序化近似：茶杯旁竖起小拇指线，不新造动作帧。
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(c.x + 38, y + 64);
        ctx.lineTo(c.x + 38, y + 42);
        ctx.stroke();
      }
      ctx.restore();

      if (c.state === 'angry') {
        // 漫画式怒气符号：头顶三条红短线
        ctx.strokeStyle = '#e0533d';
        ctx.lineWidth = 3;
        for (var a = 0; a < 3; a++) {
          var ax = c.x + 30 + a * 8;
          ctx.beginPath();
          ctx.moveTo(ax, y - 6);
          ctx.lineTo(ax + 6, y - 16);
          ctx.stroke();
        }
        if (c.angryTimer > 0) {
          // 拍桌冲击线只在起身前半段出现，与 angryTimer 同步，不改变离席速度。
          var ap2 = clamp(1 - c.angryTimer / CONFIG.ANGRY_STAND_DURATION, 0, 1);
          if (ap2 < 0.5) {
            ctx.strokeStyle = 'rgba(255,255,255,0.8)';
            ctx.lineWidth = 2;
            for (var b = 0; b < 4; b++) {
              var bx2 = c.x - 28 + b * 18;
              ctx.beginPath();
              ctx.moveTo(bx2, 552);
              ctx.lineTo(bx2 + (b % 2 ? 8 : -8), 540);
              ctx.stroke();
            }
          }
        }
        if (c.angryChairTimer > 0 && c.seat >= 0 && c.seat < SEAT_XS.length) {
          // 倒椅：座位旁倾倒的凳影保留至 angryChairTimer 结束，座位释放仍按原离屏逻辑。
          var seatX = SEAT_XS[c.seat];
          ctx.save();
          ctx.translate(seatX - 48, 668);
          ctx.rotate(-0.9);
          ctx.fillStyle = 'rgba(92,58,30,0.9)';
          ctx.fillRect(-28, -8, 56, 10);
          ctx.fillRect(-22, 2, 8, 24);
          ctx.fillRect(14, 2, 8, 24);
          ctx.restore();
        }
      }

      if (c.state === 'pickup' && c.dish) {
        // 待取餐：料理盘浮在客人头顶，取走后进食
        drawSushiIcon(ctx, recipes[c.dish!.recipe], c.x - 20, y - 46, 40);
        if (c.dish.stars === 3) {
          ctx.fillStyle = '#ffd166';
          ctx.font = 'bold 13px sans-serif';
          ctx.textAlign = 'center';
          var starPulse = 1 + Math.sin(R.anim * 5) * 0.08;
          ctx.save();
          ctx.translate(c.x + 30, y - 34);
          ctx.scale(starPulse, starPulse);
          starPath(ctx, 0, 0, 9);
          ctx.fill();
          ctx.restore();
          ctx.textAlign = 'left';
        }
      }
      if (c.state === 'eating' && c.dish) {
        // 进食：料理图标在脸侧越吃越小，配合缩放脉动与本体点头节拍。
        var shrink = 1 - (c.eatTimer / CONFIG.EAT_DURATION) * 0.6;
        var chew = 1 + Math.sin(R.anim * 4.6 + c.phase) * 0.045; // 咀嚼 ω=4.6（周期约 1.4 秒），落在自然咀嚼 1.2–1.8 秒区间（原 7 偏快）
        var pulse = 1 + Math.sin(R.anim * 6) * 0.06;
        var iw = 34 * shrink * pulse * chew;
        drawSushiIcon(ctx, recipes[c.dish!.recipe], c.x + 34, y + 30, iw);
        if (c.dish.stars === 3 && (R.anim % 1.65) < 0.45) {
          ctx.fillStyle = '#ffd166';
          starPath(ctx, c.x + 62, y + 20, 7);
          ctx.fill();
        }
      }

      if ((c.state === 'angry' || (c.expectMissFx && c.state !== 'angry')) && c.x > 40 && c.x < CONFIG.VIEW_W - 40) {
        // 差评心碎只画在顾客附近的屏幕内区域，黑气粒子由 updateCustomerAnim 生成。
        var brokenY = y - 28 + Math.sin(R.anim * 1.8 + c.phase) * 3;
        ctx.strokeStyle = '#ff6b5e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(c.x - 10, brokenY);
        ctx.lineTo(c.x, brokenY + 9);
        ctx.lineTo(c.x + 10, brokenY);
        ctx.lineTo(c.x, brokenY - 8);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(c.x, brokenY - 8);
        ctx.lineTo(c.x - 2, brokenY + 2);
        ctx.lineTo(c.x + 3, brokenY + 9);
        ctx.stroke();
      }

      if (c.state === 'waiting') drawOrderBubble(ctx, c);
    }
  }

  /* 脏盘画在吧台台面带内，与清桌命中区同心；细条按剩余比例由绿转红，
   * 让玩家在不打开调试快照的情况下也能判断哪张桌子快要超时。 */
  function drawDirtyPlates(ctx: CanvasRenderingContext2D) {
    for (var seat = 0; seat < CONFIG.MAX_SEATS; seat++) {
      if (!R.seatDirty[seat]) continue;
      var cx = SEAT_XS[seat];
      ctx.fillStyle = '#e8e4f0';
      ctx.strokeStyle = '#3a2a20';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, 488, 32, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffb27a';
      ctx.beginPath();
      ctx.ellipse(cx, 485, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      var ratio = Math.max(0, Math.min(1, (Number(R.dirtyTimer[seat]) || 0) / CONFIG.TABLE_DIRTY_TIMEOUT));
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(cx - 32, 504, 64, 5);
      ctx.fillStyle = ratio > 0.5 ? '#7ce495' : (ratio > 0.25 ? '#ffd166' : '#ff6b5e');
      ctx.fillRect(cx - 32, 504, 64 * ratio, 5);
    }
  }

  /* 寿司图标只走 drawSprite → Actors：缺图时 Actors 已画统一占位并返回
   * false，这里不再叠加旧的每菜一色圆圈占位，免得真占位上再盖一层圆。
   * 坐标口径与旧的 (x, y, size, size) 不变；连续缩放尺寸由 Actors 内部
   * 取整像素步进，动画本身仍是缩放效果，只是步进更粗。
   *
   * 倾斜（配置表 recipes[].tiltDeg/spinDeg，本场景唯一展示倾斜入口）：
   * 模型本身已在规格里带 26° 展示俯视（viewElevDeg），这里的前倾只是
   * 小幅叠加，单独靠 2D 挤压救不了 3D 侧壁（挤压只能压扁已渲染的像素）。
   * tiltDeg 是前倾角，只压纵向（squashY = cos(tiltDeg)），横向宽度不变，
   * 这样盘面像在桌面上朝观众俯视倾斜；spinDeg 是平面微旋，负值右端
   * 下沉，只给餐盘微微朝向观众的摆放感。两角都按配方逐条取，缺省正向。
   * 倾斜绕图标中心转：调用方仍按未倾斜时的 (x,y,size) 左上角给几何，
   * 本函数把左上角换成中心锚再叠加 rot/squashY，于是五处展示面
   * （订单气泡、制作按钮、戴夫托盘、取餐、进食）的位置口径全都不变，
   * 改配置表任意一道菜的角度，五处一起变。各处传入的命中区（气泡、
   * 按钮）仍按未倾斜几何判读，因为倾斜只挪绘制像素、不改交互几何。 */
  function drawSushiIcon(ctx: CanvasRenderingContext2D, recipe: NormRecipe | undefined, x: number, y: number, size: number) {
    if (!recipe || !recipe.id) return;
    var tiltDeg = typeof recipe.tiltDeg === 'number' && Number.isFinite(recipe.tiltDeg) ? recipe.tiltDeg : 0;
    var spinDeg = typeof recipe.spinDeg === 'number' && Number.isFinite(recipe.spinDeg) ? recipe.spinDeg : 0;
    var A = deps.actors || null;
    if (!tiltDeg && !spinDeg) {
      drawSprite(ctx, sushiIconKey(recipe.id), x, y, size, size);
      return;
    }
    if (!A || typeof A.draw !== 'function') return;
    try {
      A.draw(ctx, sushiIconKey(recipe.id), {
        x: x + size / 2, y: y + size / 2, w: size, h: size,
        anchor: 'center',
        rot: spinDeg * Math.PI / 180,
        squashY: Math.cos(tiltDeg * Math.PI / 180),
        tSec: R ? R.anim : 0,
      });
    } catch (e) { /* Actors 异常时本帧跳过餐品图标，不影响结算与命中 */
    }
  }

  function drawOrderBubble(ctx: CanvasRenderingContext2D, c: Customer) {
    var bw = 150, bh = 64;
    var bx = c.x - bw / 2;
    var by = 412;
    // 气泡主体 + 指向头顶的尾巴
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeStyle = '#c9d0dd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + 10, by);
    ctx.arcTo(bx + bw, by, bx + bw, by + bh, 10);
    ctx.arcTo(bx + bw, by + bh, bx, by + bh, 10);
    ctx.arcTo(bx, by + bh, bx, by, 10);
    ctx.arcTo(bx, by, bx + bw, by, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c.x - 8, by + bh);
    ctx.lineTo(c.x + 8, by + bh);
    ctx.lineTo(c.x, by + bh + 12);
    ctx.closePath();
    ctx.fill();

    // 想吃的寿司
    var r = recipes[c.orderRecipe];
    if (r) drawSushiIcon(ctx, r, bx + 10, by + 8, 36);

    /* 服务需求标识：茶在寿司右侧、酒在其下各占一格，点气泡即按先茶后酒完成对应服务；
     * 已完成的不再显示，避免重复点击误判。 */
    if (c.teaNeed && !c.teaDone) {
      var tx = bx + 52, ty = by + 10;
      ctx.fillStyle = '#7fc4e8';
      ctx.fillRect(tx, ty, 18, 12);
      ctx.fillStyle = '#e8f6ff';
      ctx.fillRect(tx + 2, ty + 2, 14, 4);
      ctx.strokeStyle = '#3a2a20';
      ctx.lineWidth = 2;
      ctx.strokeRect(tx, ty, 18, 12);
      ctx.fillStyle = '#2b3540';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('茶', tx + 24, ty + 12);
    }
    if (c.beerNeed && !c.beerDone) {
      var gx = bx + 52, gy = by + 30;
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(gx, gy, 18, 12);
      ctx.fillStyle = '#fff3c9';
      ctx.fillRect(gx + 2, gy + 2, 14, 4);
      ctx.strokeStyle = '#3a2a20';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx, gy, 18, 12);
      ctx.fillStyle = '#2b3540';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('酒', gx + 24, gy + 12);
    }

    // 星级期望：小星排列在气泡右上
    for (var s = 0; s < c.starExpect; s++) {
      var sx = bx + bw - 16 - s * 16;
      if (!drawSprite(ctx, 'ui:icon_star', sx - 7, by + 6, 14, 14)) {
        ctx.fillStyle = '#f5a623';
        starPath(ctx, sx, by + 13, 7);
        ctx.fill();
      }
    }

    // 耐心条：比例决定颜色（绿→黄→红），玩家一眼读出还剩多少时间
    var ratio = clamp(c.patience / c.patienceMax, 0, 1);
    var barX = bx + 10, barY = by + bh - 16, barW = bw - 20, barH = 8;
    var lowPulse = ratio < 0.3 ? (0.72 + Math.sin(R.anim * 6 + c.phase) * 0.28) : 1;
    ctx.fillStyle = '#2b3040';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.save();
    ctx.globalAlpha = clamp(lowPulse, 0.45, 1);
    ctx.fillStyle = ratio > 0.5 ? '#58b368' : (ratio > 0.25 ? '#f2c14e' : '#e0533d');
    ctx.fillRect(barX, barY, barW * ratio, barH);
    ctx.restore();
    if (ratio < 0.3) {
      ctx.strokeStyle = 'rgba(224,83,61,0.85)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(barX - 1, barY - 1, barW + 2, barH + 2);
    }
  }

  function drawCookPanel(ctx: CanvasRenderingContext2D) {
    var k = R.cook;
    if (!k) return;

    // 判定时轻微压暗全场，把注意力引到判定条
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);

    var px = 290, py = 110, pw = 700, ph = 150;
    ctx.fillStyle = 'rgba(10,14,28,0.9)';
    ctx.strokeStyle = '#5a7aa6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 12, py);
    ctx.arcTo(px + pw, py, px + pw, py + ph, 12);
    ctx.arcTo(px + pw, py + ph, px, py + ph, 12);
    ctx.arcTo(px, py + ph, px, py, 12);
    ctx.arcTo(px, py, px + pw, py, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    setFont(ctx, 22, true);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText('火候判定 —— 按 空格 或 点击画面', CONFIG.VIEW_W / 2, py + 36);

    // 判定条
    var barX = px + 40, barY = py + 62, barW = pw - 80, barH = 26;
    ctx.fillStyle = '#222a3f';
    ctx.fillRect(barX, barY, barW, barH);

    // 绿区（Good）与金区（Perfect）：先算指针，再按距离做视觉吸入。
    // 原判定仍使用 k.t 与 JUDGE_*_HALF 阈值，drawCookPanel 不回写 k.t，避免改变公平性。
    var cz = barX + k.zoneCenter * barW;
    var gw = CONFIG.JUDGE_GREEN_HALF * barW;
    var pw2 = CONFIG.JUDGE_GOLD_HALF * barW;
    var dist = Math.abs(k.t - k.zoneCenter);
    var goldPulse = 0.82 + Math.sin(R.anim * 6) * 0.18;
    ctx.fillStyle = 'rgba(88,179,104,0.9)';
    ctx.fillRect(cz - gw, barY, gw * 2, barH);
    ctx.save();
    ctx.globalAlpha = clamp(goldPulse, 0.55, 1);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cz - pw2, barY, pw2 * 2, barH);
    ctx.restore();
    if (dist <= CONFIG.JUDGE_GOLD_HALF * 1.6) {
      // 光标吸入只改绘制位置：越接近金区中心，绘制指针越向中心靠拢。
      var pull = clamp(1 - dist / (CONFIG.JUDGE_GOLD_HALF * 1.6), 0, 1);
      var visualTx = k.t + (k.zoneCenter - k.t) * pull * 0.22;
    } else {
      var visualTx = k.t;
    }

    // 指针：白色竖线 + 顶部三角，位置就是当前 t（视觉吸入后仍指向受影响的中心区）
    var pxr = barX + visualTx * barW;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pxr, barY - 6);
    ctx.lineTo(pxr, barY + barH + 6);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(pxr - 7, barY - 6);
    ctx.lineTo(pxr + 7, barY - 6);
    ctx.lineTo(pxr, barY + 4);
    ctx.closePath();
    ctx.fill();

    if (R.judgeHitT > 0) {
      // 单段判定瞬间：条纹闪光 + 面板轻微缩放，120ms 后由 updateFx 递减，不冻结指针逻辑。
      var hp = clamp(R.judgeHitT / CONFIG.JUDGE_HIT_PAUSE, 0, 1);
      ctx.save();
      ctx.globalAlpha = hp * 0.85;
      ctx.fillStyle = R.judgeHitKind === 'perfect' ? '#ffd166' : (R.judgeHitKind === 'good' ? '#58b368' : '#e0533d');
      ctx.fillRect(barX, barY - 4, barW, barH + 8);
      ctx.restore();
      setFont(ctx, 22, true);
      ctx.fillStyle = R.judgeHitKind === 'perfect' ? '#ffd166' : (R.judgeHitKind === 'good' ? '#58b368' : '#ff6b5e');
      ctx.fillText(R.judgeHitKind === 'perfect' ? 'PERFECT!' : (R.judgeHitKind === 'good' ? 'GOOD!' : 'MISS'), CONFIG.VIEW_W / 2, barY - 16);
    }

    // 段数与已产生的判定结果
    setFont(ctx, 16, false);
    ctx.fillStyle = '#9fb0c8';
    ctx.fillText('第 ' + (k.segment + 1) + ' / ' + CONFIG.JUDGE_SEGMENTS + ' 段', CONFIG.VIEW_W / 2, py + ph - 16);
    for (var i = 0; i < k.results.length; i++) {
      var res = k.results[i];
      ctx.fillStyle = res === 'perfect' ? '#ffd166' : (res === 'good' ? '#58b368' : '#e0533d');
      ctx.beginPath();
      ctx.arc(px + 60 + i * 22, py + ph - 21, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textAlign = 'left';
  }

  function drawButtons(ctx: CanvasRenderingContext2D) {
    if (R.cook) return; // 判定中不显示制作按钮，避免误触

    var rects = buttonRects();
    setFont(ctx, 14, false);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.textAlign = 'center';
    ctx.fillText('按 1~4 或点击下方按钮制作寿司', CONFIG.VIEW_W / 2, 542);
    ctx.textAlign = 'left';

    for (var i = 0; i < rects.length; i++) {
      var b = rects[i];
      var r = recipes[i];
      if (!r) continue;
      var enough = hasFish(r);
      // 缺鱼置灰（契约要求）；有鱼但没人点也压暗一档作提示
      var wanted = !!findTarget(r.id);
      var bg = enough ? (wanted ? '#2c3a55' : '#252c3d') : '#3a3f4a';
      var border = enough ? (wanted ? '#5a7aa6' : '#44506a') : '#555a66';

      ctx.globalAlpha = enough ? 1 : 0.6;
      buttonRect(ctx, b.x, b.y, b.w, b.h, bg, enough ? 1 : 0.6, 12);
      ctx.strokeStyle = border;
      ctx.lineWidth = 2;
      ctx.stroke();

      drawSushiIcon(ctx, r, b.x + 10, b.y + 11, 36);

      setFont(ctx, 16, true);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(r.name, b.x + 54, b.y + 26);
      setFont(ctx, 13, false);
      ctx.fillStyle = '#9fb0c8';
      ctx.fillText('¥' + r.basePrice, b.x + 54, b.y + 46);
      ctx.fillStyle = '#c9d0dd';
      setFont(ctx, 13, true);
      ctx.fillText('[' + (i + 1) + ']', b.x + b.w - 34, b.y + 22);

      if (!enough) {
        setFont(ctx, 12, true);
        ctx.fillStyle = '#ff6b5e';
        ctx.fillText('缺鱼', b.x + b.w - 40, b.y + b.h - 10);
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawHUD(ctx: CanvasRenderingContext2D) {
    // 顶部半透明 HUD 条：时间 / 收入 / 上菜数 / 声誉
    ctx.fillStyle = 'rgba(8,12,24,0.78)';
    ctx.fillRect(0, 0, CONFIG.VIEW_W, 64);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, 64, CONFIG.VIEW_W, 2);

    var remain = Math.max(0, Math.ceil(R.nightTime));
    var urgent = R.nightTime <= CONFIG.HUD_URGENT_TIME;

    // 剩余时间：最后 10 秒变红
    drawSprite(ctx, 'ui:icon_timer', 20, 18, 28, 28);
    setFont(ctx, 24, true);
    ctx.fillStyle = urgent ? '#ff5a4e' : '#ffffff';
    ctx.fillText(remain + ' 秒', 58, 42);

    // 今晚收入
    drawSprite(ctx, 'ui:icon_money', 210, 18, 28, 28);
    setFont(ctx, 24, true);
    ctx.fillStyle = '#ffd166';
    ctx.fillText('¥' + R.revenue, 248, 42);

    // 已上菜数
    drawSprite(ctx, 'ui:sushi_nigiri', 430, 18, 28, 28);
    setFont(ctx, 22, true);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('× ' + R.dishes, 468, 41);

    // 天数与相位：pending 时夜钟冻结，中央只读「未营业」，避免玩家误以为时间在走。
    setFont(ctx, 20, true);
    ctx.fillStyle = '#9fb0c8';
    ctx.textAlign = 'center';
    ctx.fillText(isPending() ? '未营业' : '第 ' + dayNumber() + ' 晚', CONFIG.VIEW_W / 2, 40);
    ctx.textAlign = 'left';

    // 声誉心形：满值用 icon_heart 图，非整颗用路径裁剪画部分填充
    var hearts = 3;
    var repRatio = clamp(R.reputation / CONFIG.REP_MAX, 0, 1);
    for (var i = 0; i < hearts; i++) {
      var hx = CONFIG.VIEW_W - 40 - (hearts - 1 - i) * 40;
      var hy = 32;
      var fill = clamp(repRatio * hearts - i, 0, 1);
      if (fill >= 1) {
        if (!drawSprite(ctx, 'ui:icon_heart', hx - 15, hy - 15, 30, 30)) {
          ctx.fillStyle = '#e0533d';
          heartPath(ctx, hx, hy, 14);
          ctx.fill();
        }
      } else {
        // 底心（暗）+ 按比例的红色填充
        ctx.fillStyle = 'rgba(224,83,61,0.22)';
        heartPath(ctx, hx, hy, 14);
        ctx.fill();
        if (fill > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(hx - 16, hy - 16, 32 * fill, 32);
          ctx.clip();
          ctx.fillStyle = '#e0533d';
          heartPath(ctx, hx, hy, 14);
          ctx.fill();
          ctx.restore();
        }
        ctx.strokeStyle = 'rgba(224,83,61,0.6)';
        ctx.lineWidth = 2;
        heartPath(ctx, hx, hy, 14);
        ctx.stroke();
      }
    }
  }

  function drawFloats(ctx: CanvasRenderingContext2D) {
    ctx.textAlign = 'center';
    for (var i = 0; i < R.floats.length; i++) {
      var f = R.floats[i];
      var alpha = clamp(1 - f.life / f.max, 0, 1);
      setFont(ctx, 20, true);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'left';
  }

  function drawClosedOverlay(ctx: CanvasRenderingContext2D) {
    // 打烊熄灯：closing 前 2.4 秒逐盏关灯并加深遮罩，结束时才由 update 置 finished。
    // nightResult 在 endNight 首次调用时已冻结，因此这里只读冻结数值，不改生成时机语义。
    var lampP = R && typeof R.closedOverlayAlpha === 'number' ? clamp(R.closedOverlayAlpha, 0, 1) : 1;
    if (Restaurant.finished) lampP = 1;
    ctx.fillStyle = 'rgba(0,0,0,' + (0.25 + lampP * 0.4).toFixed(3) + ')';
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);

    var lamps = [180, 420, 660, 900, 1140];
    for (var li = 0; li < lamps.length; li++) {
      var threshold = li / lamps.length;
      var lampOn = lampP < threshold;
      ctx.fillStyle = lampOn ? 'rgba(255,214,120,' + (0.28 - lampP * 0.12).toFixed(3) + ')' : 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.arc(lamps[li], 120, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lampOn ? '#ffd166' : '#3a4152';
      ctx.beginPath();
      ctx.arc(lamps[li], 108, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    setFont(ctx, 18, false);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.45 - lampP * 0.12).toFixed(3) + ')';
    ctx.textAlign = 'center';
    ctx.fillText('招牌与吊灯正在熄灭…', CONFIG.VIEW_W / 2, 150);
    ctx.textAlign = 'left';

    setFont(ctx, 44, true);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText('打烊了', CONFIG.VIEW_W / 2, 330);
    setFont(ctx, 24, false);
    ctx.fillStyle = '#ffd166';
    var resultForOverlay = Restaurant.nightResult || R;
    ctx.fillText('今晚收入 ¥' + resultForOverlay.revenue + '（小费 ¥' + resultForOverlay.tips + '）', CONFIG.VIEW_W / 2, 380);
    ctx.textAlign = 'left';
  }

  /* ============================ 主循环 ============================ */

  /** pending 期命中几何：横幅钮与营业大钮，与 render 的 pending 装饰共用同一套矩形。 */
  function pendingHitRects() {
    const cx = CONFIG.VIEW_W / 2;
    return {
      banner: { x: cx - 460, y: 250, w: 920, h: 76 },
      start: { x: cx - 110, y: 344, w: 220, h: 52 },
    };
  }

  function update(dt: number): void {
    if (Restaurant.finished || !R) return;
    if (!(dt > 0)) return; // 防御异常 dt（0、负数、NaN 都会在这被拦下）

    R.anim += dt;

    if (isPending()) {
      // 未营业只走待机动画：夜钟、客流与服务窗全部冻结，等横幅或大按钮点开本函数。
      updateFx(dt);
      return;
    }

    if (R.closing) {
      // 熄灯阶段只推进视觉计时：nightTime、顾客和判定都已冻结，数值不再变化。
      R.closingTimer -= dt;
      var cp = clamp(1 - R.closingTimer / CONFIG.CLOSED_LAMP_DURATION, 0, 1);
      R.closedOverlayAlpha = cp;
      if (R.closingTimer <= 0) endNight();
      return;
    }

    R.nightTime -= dt;
    if (R.nightTime <= 0) {
      R.nightTime = 0;
      endNight();
      return;
    }

    // 客人生成：间隔随天数缩短；没座位或临近打烊则短延迟重试
    R.spawnTimer -= dt;
    if (R.spawnTimer <= 0) {
      var spawned = false;
      if (R.nightTime > CONFIG.SPAWN_STOP_REMAIN) {
        spawned = spawnCustomer();
      }
      if (spawned) {
        var interval = Math.max(
          CONFIG.SPAWN_INTERVAL_MIN,
          CONFIG.SPAWN_INTERVAL_BASE - (dayNumber() - 1) * CONFIG.SPAWN_INTERVAL_STEP
        );
        R.spawnTimer = interval;
      } else {
        R.spawnTimer = CONFIG.SPAWN_RETRY_DELAY;
      }
    }

    updateCustomers(dt);
    updateSeats(dt);
    updateCook(dt);
    updateFx(dt);
    updateFloats(dt);
  }

  /* 调试/验收快照：只读暴露当晚内部状态，字段面以 RestaurantDebugState 为准。
   * 正常游玩不依赖它；组合根只读 phase 同步外壳，验收只读坐标与计数。 */
  Object.defineProperty(Restaurant, 'debugState', {
    get(): RestaurantDebugState {
      return {
        customers: R ? R.customers.map((c) => ({
          state: c.state, orderRecipe: c.orderRecipe, patience: c.patience, patienceMax: c.patienceMax,
          committed: !!c.committed, redFace: !!c.redFace, starExpect: c.starExpect || 1,
          seat: c.seat, x: Math.round(c.x || 0),
          teaNeed: !!c.teaNeed, teaDone: !!c.teaDone,
          teaTimer: Math.round((Number(c.teaTimer) || 0) * 10) / 10,
          beerNeed: !!c.beerNeed, beerDone: !!c.beerDone,
          beerTimer: Math.round((Number(c.beerTimer) || 0) * 10) / 10,
          backFacing: !!c.backFacing,
        })) : [],
        phase: R ? R.phase : 'pending',
        skipHeld: R ? !!R.skipHeld : false,
        goodReviews: R ? R.goodReviews : 0,
        beerServed: R ? R.beerServed : 0,
        seatXs: [...SEAT_XS],
        cook: R && R.cook ? { t: R.cook.t, zoneCenter: R.cook.zoneCenter, recipe: R.cook.recipe, segment: R.cook.segment } : null,
        nightTime: R ? R.nightTime : 0,
        reputation: R ? R.reputation : 0,
        dishes: R ? R.dishes : 0,
        badReviews: R ? R.badReviews : 0,
        expectMiss: R ? R.expectMiss : 0,
        teaServed: R ? R.teaServed : 0,
        tableCleaned: R ? R.tableCleaned : 0,
        tableTimeout: R ? R.tableTimeout : 0,
        seats: R ? R.seatDirty.map((dirty, seat) => ({
          seat,
          x: SEAT_XS[seat],
          busy: !!R.seatBusy[seat],
          dirty: !!dirty,
          dirtyTimer: Math.round((Number(R.dirtyTimer[seat]) || 0) * 10) / 10,
        })) : [],
        revenue: R ? R.revenue : 0,
        tips: R ? R.tips : 0,
        perfect: R ? R.perfect : 0,
        angry: R ? R.angry : 0,
      };
    },
  });

  return Restaurant;
}
