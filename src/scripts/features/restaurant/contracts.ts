import type { KeyInput } from '../../support/input.ts';
import type { GameState, NightResult } from '../../support/types.ts';

/** 归一化配方（数字键按当晚配方顺序排列；字段兜底口径与旧 normalizeRecipes 一致）。 */
export interface NormRecipe {
  icon?: string;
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

export type Customer = RestaurantCustomer;

export interface CookState {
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

export interface ServeAnimState {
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

export interface TeaAnimState {
  customer: Customer;
  seat: number;
  timer: number;
}

export interface ParticleState {
  kind: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  rot: number;
  spin: number;
}

export interface MoneyFxState {
  x: number;
  y: number;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  t: number;
  dur: number;
  rot: number;
}

export interface FloatState {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  max: number;
}

/** 店面阶段：pending=未营业待机（图03/图09之间的开店前态），open=营业中。打烊仍用 closing 布尔。 */
export type RestaurantPhase = 'pending' | 'open';

export interface NightState {
  anim: number;
  /** 店面相位：pending 冻结夜钟与客流、只推进待机动画；open 才推进营业逻辑。 */
  phase: RestaurantPhase;
  /** 长按（按住空格两秒）触发的翻倍推进开关，见 onKey 的按住计时；短按仍只判火候。 */
  skipHeld: boolean;
  /** 空格按住累计秒数（重复键事件推进），松开即清零；判定占用时不累积。 */
  skipHoldT: number;
  holdingSpace: boolean;
  /** 本晚已结账的好评计数：每位正常吃完离店的顾客记一次，与差评计数互为对偶。 */
  goodReviews: number;
  /** 本晚已服务的倒酒次数，与倒茶次数并列计数，超时走同一差评路径。 */
  beerServed: number;
  nightTime: number;
  reputation: number;
  revenue: number;
  tips: number;
  dishes: number;
  perfect: number;
  angry: number;
  badReviews: number;
  expectMiss: number;
  signature: number;
  teaServed: number;
  teaPairs: number;
  tableCleaned: number;
  tableTimeout: number;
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
    state: string;
    orderRecipe: number;
    patience: number;
    patienceMax: number;
    committed: boolean;
    redFace: boolean;
    starExpect: number;
    seat: number;
    x: number;
    teaNeed: boolean;
    teaDone: boolean;
    teaTimer: number;
    beerNeed: boolean;
    beerDone: boolean;
    beerTimer: number;
    backFacing: boolean;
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
  teaPairs: number;
  tableCleaned: number;
  tableTimeout: number;
  seats: Array<{ seat: number; x: number; busy: boolean; dirty: boolean; dirtyTimer: number }>;
  revenue: number;
  tips: number;
  perfect: number;
  angry: number;
  /** 追加字段（俯视相机）：等待气泡顶行，与显示/命中同源（BUBBLE_Y），
   *  验收点击倒茶读此值取气泡中心，不再抄第二份行号。 */
  bubbleY: number;
  /** 追加字段（俯视相机）：台面脏盘行，与清桌显示/命中同源（COUNTER_PLATE_Y），
   *  验收点击清桌读此值加落点偏移，不再抄第二份行号。 */
  dirtyPlateY: number;
}

export interface ServiceStatus {
  signature: number;
  outstanding: number;
  tea: number;
  tables: number;
  perfect: number;
  tips: number;
  seconds: number;
  revenue: number;
  dishes: number;
  reputation: number;
  reviews: number;
  cooking: boolean;
  orders: number;
  available: number;
  closing: boolean;
  fastForward: boolean;
}

export interface RestaurantGame {
  readonly menuRecipes: import('../../support/types.ts').RecipeDef[];
  readonly phase: RestaurantPhase;
  readonly finished: boolean;
  readonly workingState: GameState | null;
  readonly nightResult: NightResult | null;
  start(state: GameState | null): void;
  /** pending→open：启动夜钟与客流（开始营业大按钮的程序入口，幂等）。 */
  openBusiness(): void;
  /**
   * 调试直达变体（autostart 与验收探针专用）：立刻开放并跳过首客缓冲，
   * 不依赖玩家点横幅。玩家路径禁止调用；正式流程只能经菜单或大按钮进营业。
   */
  openNow(): void;
  readonly serviceStatus: ServiceStatus;
  startCook(index: number): void;
  update(dt: number): void;
  onKey(e: KeyInput): void;
  onClick(x: number, y: number): void;
  onKeyUp(event: KeyInput): void;
  releaseInput(): void;
  stop(): void;
  forceEnd(): void;
  readonly debugState: RestaurantDebugState;
}
