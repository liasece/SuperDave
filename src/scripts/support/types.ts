/**
 * 契约类型 — 存档形状 S 与各数据表类型（R1 冻结）。
 *
 * 字段与旧 src/js/save.js 的 defaultState()、src/js/data.js 的表逐条对齐；
 * 兼容注册表 A1–A16 的失败面（direct S mutation、JSON 往返、autostart/种子习惯）
 * 见 docs/vue-ts-refactor-design-2026-12-11.html 的 R1 节。
 * 本文件只描述形状，不持有状态、不碰 DOM、不依赖 Vue。
 */

/** 存档版本：写死在状态里供 migrate 判断。改 S 结构时递增并补迁移。 */
export type SaveVersion = 2;

export type Phase = 'morning' | 'afternoon' | 'night';

export type ZoneId = 'shallow' | 'mid' | 'deep';

export type FishBehavior = 'swim' | 'hover' | 'dash';

export interface FishDef {
  name: string;
  zone: ZoneId | string;
  price: number;
  rarity: number;
  behavior: FishBehavior | string;
  damage: number;
  /** boss:true 表示 Boss 战专属（不进普通刷新与卡册池）。 */
  boss?: boolean;
  /** seahorse:true 表示演示海马（卡册池排除，服务登记参赛链）。 */
  seahorse?: boolean;
  spawnWeight?: number;
  desc: string;
}

export interface RecipeDef {
  id: string;
  name: string;
  icon: string;
  basePrice: number;
  difficulty: number;
  fishCost: Array<{ id: string; n: number }>;
  desc: string;
  /**
   * 餐厅展示倾斜角（度，向观众俯视的前倾角）：餐品图标正向平放时看不出
   * 是什么，向观众倾斜一定角度后盘面与切面才可读。只压纵向（挤压率 = cos），
   * 不改横向宽度，角度越大纵向压得越扁；0 表示正向不倾斜。仅餐厅展示读取，
   * 其他场景引用本表时忽略。
   */
  tiltDeg?: number;
  /**
   * 平面微旋角（度，负值右端下沉）：叠在前倾之上模拟餐盘在桌面上微微
   * 朝向观众摆放的姿态；只给「俯视感」不做大幅歪斜，建议 |值| ≤ 8。
   * 与 tiltDeg 一样只由餐厅展示读取，缺省按 0 处理。
   */
  spinDeg?: number;
}

export interface CustomerDef {
  img: string;
  name: string;
  patience: number;
  tipMult: number;
}

export interface UpgradeLineDef {
  name: string;
  icon: string;
  max: number;
  /** prices[i] 是从 i 级升到 i+1 级的价格（当前等级从 1 开始，0 级价为 0）。 */
  prices: number[];
  descs: string[];
}

export type UpgradeKey = 'harpoon' | 'tank' | 'fins' | 'light' | 'carry';

export interface DialogLine {
  name?: string;
  text?: string;
  icon?: string;
}

export interface WeaponDef {
  name: string;
  type: 'harpoon' | 'melee' | 'sleep' | 'net' | 'gun' | string;
  icon: string;
  dmg: number;
  price: number;
  stars: number;
  sleep?: boolean;
  net?: boolean;
  spread?: number;
  splash?: boolean;
  desc: string;
}

export interface WeaponResearchDef {
  id: string;
  req: Array<{ mat: string; n: number }>;
  cost: number;
}

export interface AmuletDef {
  id: string;
  name: string;
  icon: string;
  effect: 'speed' | 'dash' | 'damage' | 'collect' | 'carry' | 'oxygen' | 'cash' | string;
  value: number;
  desc: string;
}

export interface MaterialDef {
  name: string;
  icon: string;
  price: number;
  desc: string;
}

export interface CropDef {
  id: string;
  name: string;
  icon: string;
  days: number;
  price: number;
  desc: string;
}

export interface FarmPondDef {
  depth: ZoneId | string;
  unlockCost: number;
  cap: number;
}

export interface VillagerDef {
  id: string;
  name: string;
  icon: string;
  role: string;
  desc: string;
}

export type QuestReq =
  | { fish: string; n: number }
  | { boss: string; n: number }
  | { mat: string; n: number }
  | { zone: string; n: number }
  | { trust: number }
  | { fishes: string[] };

export interface QuestDef {
  id: string;
  name: string;
  type: 'main' | 'side';
  chapter?: number;
  chapterComplete?: number;
  desc: string;
  req: QuestReq;
  reward: { cash: number; trust: number; unlock?: string };
}

export interface MinigameDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  control: 'jump' | 'feed' | 'shoot' | 'tap' | 'dodge' | 'flip' | 'mash' | string;
  gamble?: { stake: number; currency: string; payoutMult: number; dailyWinLimit: number; dailyCoinLimit: number };
  requiresSeahorseRegistration?: boolean;
}

export interface DemoPhotoSpotDef {
  id: string;
  name: string;
  zone: string;
  x: number;
  y: number;
}

export interface SeahorseDef {
  id: string;
  name: string;
  rank: number;
  desc: string;
}

export interface ToolDef {
  name: string;
  icon: string;
  stars?: number;
  unlock?: string;
  desc: string;
}

export interface GameData {
  meta: {
    startDebt: number;
    dailyInterest: number;
    maxDays: number;
    iceboxCap: number;
    nightSeconds: number;
    winDebtNote: string;
  };
  zones: Array<{ id: string; name: string; from: number; to: number; bg: string; danger: number; desc: string }>;
  fish: Record<string, FishDef>;
  recipes: RecipeDef[];
  customers: CustomerDef[];
  upgrades: Record<string, UpgradeLineDef>;
  dialogs: Record<string, DialogLine[]>;
  texts: Record<string, string>;
  weightedPick<T>(list: T[], weightFn: (item: T) => number): T;
  weapons: Record<string, WeaponDef>;
  weaponResearch: WeaponResearchDef[];
  amuletSlots: number;
  amulets: AmuletDef[];
  materials: Record<string, MaterialDef>;
  crops: CropDef[];
  farmPonds: FarmPondDef[];
  villagers: VillagerDef[];
  quests: QuestDef[];
  minigames: MinigameDef[];
  demoPhotoSpots: DemoPhotoSpotDef[];
  demoPhotoReward: number;
  seahorses: SeahorseDef[];
  tools: Record<string, ToolDef>;
  fastJumpTargets: Array<{ id: string; name: string }>;
}

/** codex 条目：新档。v1 数字写法 {id: count} 由 migrate 升为此形状。 */
export interface CodexEntry {
  count: number;
  bestStars: number;
}

export interface PondState {
  unlocked: boolean;
  level: number;
  fish: Record<string, { eggs: number; adults: number }>;
}

export interface PlotState {
  crop: string;
  plantedDay: number;
  stage: number;
}

export interface PhotoEntry {
  fishId?: string;
  name?: string;
  count?: number;
  stars?: number;
  day?: number;
  note?: string;
  icon?: string;
}

/**
 * 存档状态 S v2。
 *
 * 直接字段赋值是历史契约（种子脚本、面板结算、模块互写都靠改字段），
 * 因此本类型是普通可变对象形状，不建不可变 store，也不加响应式代理
 * 让赋值失效。settings 二期加入 pixelSize（玩家选过后由 setPixelSize 动态写入）。
 * cards 字段（图鉴卡册领取登记 S.cards.claimed）不在 defaultState 里，
 * 由图鉴卡册逻辑首次领取检查时动态创建，故在此声明为可选。
 */
export interface GameState {
  version: SaveVersion;
  day: number;
  phase: Phase;
  cash: number;
  debt: number;
  icebox: Record<string, number>;
  carryWeight: number;
  carryCap: number;
  upgrades: Record<UpgradeKey, number> & Record<string, number>;
  weapons: Record<string, { level: number; owned: boolean }>;
  equippedWeapon: string;
  amulets: { owned: string[]; equipped: string[] };
  materials: Record<string, number>;
  fishEggs: Record<string, number>;
  farm: { ponds: PondState[]; plots: Array<PlotState | null> };
  village: { trust: number; unlocked: boolean };
  story: { chapter: number; completedChapters: number[] };
  quests: { active: Record<string, { prog?: Record<string, number>; [k: string]: unknown }>; done: Record<string, unknown> };
  miniGames: {
    best: Record<string, number>;
    unlocked: Record<string, unknown>;
    fishmanCoin: number;
    daily: Record<string, Record<string, { wins?: number; coinsWon?: number }>>;
    seahorseRegistry: { registered: string[]; bonusGranted: boolean };
  };
  photos: Record<string, PhotoEntry | number>;
  demoPhotos: Record<string, unknown>;
  achievements: { claimed: Record<string, unknown> };
  codex: Record<string, CodexEntry>;
  /** 图鉴卡册领取登记（浅/中/深三册claimed=1）。可选因为旧档与默认档都没有此字段。 */
  cards?: { claimed: Record<string, number | boolean> };
  bossKingcrab: number;
  bossMegalodon: number;
  bossGiantAniso: number;
  bossGreatWhite: number;
  bossGiantSquid: number;
  stats: { totalCaught: number; totalRevenue: number; bestNight: number; dives: number };
  settings: { sound: boolean; pixelSize?: number };
  /** 农场跨天推进写入的最近推进日（systems_settle 断言读取）。可选因为默认档没有。 */
  farmLastAdvanceDay?: number;
  [key: string]: unknown;
}

/** 潜水 HUD 快照（Diving.hudData 的字段面，R1 冻结，逐字段见 diving.js 的 getter）。 */
export interface DiveHudData {
  oxygen: number;
  oxygenMax: number;
  hp: number;
  hpMax: number;
  depth: number;
  ice: number;
  iceMax: number;
  carry: number;
  carryCap: number;
  weapon: string;
  materials: Record<string, number>;
  /** 软参考倒计时（180-elapsed），仅展示不强制上浮。 */
  time: number;
  elapsed: number;
  zone: string;
  tool: string | null;
  photos: number;
  photoEntries: PhotoEntry[];
  photoShots: number;
  demoPhotos: Record<string, unknown>;
  demoPhotoSpots: DemoPhotoSpotDef[];
  photoSpotId: string | null;
  photoFishId: string | null;
  bossPhase: number | null;
  bossPhases: number | null;
  /** 截图式 HUD 扩展（可选，老存档/测试桩可不提供）。 */
  weaponKind?: string;
  weaponLevel?: number;
  isBoss?: boolean;
  bossName?: string;
  depthFloat?: number;
}

/** 游戏状态机节点（main.js 的 state 枚举）。 */
export type GameStateId =
  | 'boot'
  | 'title'
  | 'hub'
  | 'dive'
  | 'farm'
  | 'village'
  | 'minigame'
  | 'restaurant'
  | 'boat-night'
  | 'results'
  | 'night'
  | 'ending';

/** 潜水结算结果（Diving.result）。 */
export interface DiveResult {
  caught: Array<{ id: string; name: string; price: number; count: number; stars: number }>;
  total: number;
  cash: number;
  oxygenLeft: number;
  hpLeft: number;
  dead: boolean;
  bossKilled: boolean;
  mats: Record<string, number>;
  time: number;
}

/** 夜晚结算结果（Restaurant.nightResult）。 */
export interface NightResult {
  revenue: number;
  tips: number;
  dishes: number;
  perfect: number;
  angry: number;
  badReviews?: number;
  expectMiss?: number;
  teaServed?: number;
  tableCleaned?: number;
  tableTimeout?: number;
  reputation?: number;
}
