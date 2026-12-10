/**
 * panel.S 须以 markRaw 写入：它是完整存档对象（普通数据，不是界面状态），
 * 若被深度 reactive 包裹，面板任一字段的派生计算都会订阅整棵存档树，
 * 而宿主回写同一引用时又会触发全树重跑——点「营业」就是这样把主线程转死的。
 *
 * 界面投影状态 — Vue 界面层唯一的响应式状态面（R4）。
 *
 * 为什么单独一份投影：旧 UI 层把每条 toast、每行对话框、每个遮罩的
 * 显隐都写成命令式 DOM 操作，主控与场景只能通过方法调用间接改界面，
 * 界面状态散在闭包变量里无法从一处看全。现在把「界面上现在长什么样」
 * 收敛成这一个响应式对象：逻辑层通过 facade 方法写入投影，
 * Vue 组件只读投影渲染。投影不是第二份业务状态——存档与场景状态
 * 仍归逻辑层，投影只保存显示快照与回调，比如潜水数据由主控每帧
 * 喂进来、对话框行由调用方传入后在投影里逐字打出。
 *
 * 兼容面（A2）由 facade 在写入投影的同时保持：方法的签名、回调
 * 时机、DOM 类名与测试钉子（.title-buttons .btn、.dialog-box、
 * .modal .btn、.ending-title 等）全部以旧 ui.js/ui2.js 为准。
 */
import { markRaw, reactive } from 'vue';
import type { GameState } from '../support/types';

/** 打字机进行中的一条对话行（name 空则不渲染名字行）。 */
export interface DialogLineState {
  name: string;
  text: string;
  icon: string;
}

export interface ToastItem {
  id: number;
  text: string;
  type: 'good' | 'bad' | 'info';
  /** 入场态：挂载后下一帧置 true，驱动 CSS 过渡的进入与退场对称。 */
  shown: boolean;
}

export interface RewardFlyItem {
  id: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  arc: number;
  icon: string;
  text: string;
  stars: number;
  /** 落点元素中心（逻辑坐标）；缺省时组件在挂载后按 HUD 载重项位置自算。 */
  toEl: HTMLElement | null;
  bumpEl: HTMLElement | null;
}

export interface FeedbackItem {
  id: number;
  win: boolean;
  text: string;
}

export interface HudEntry {
  key: string;
  kind: 'text' | 'bar' | 'hearts' | 'icon';
  icon: string;
  text: string;
  /** bar 的数值面：fill 是 0..1 的填充比例，valueText 是条右侧计数文字。 */
  fill: number;
  valueText: string;
  hp: number;
  hpMax: number;
  /** 通用 HUD 的低氧与满载状态，逐项对齐旧 ui2.js 的条目标记。 */
  low: boolean;
  critical: boolean;
  full: boolean;
}

/** 潜水 HUD（ui.js 的 .hud 面，与通用 HUD 是两套并存的渲染，见 facade 说明）。 */
export interface DiveHudState {
  visible: boolean;
  oxygen: number;
  oxygenMax: number;
  oxygenRatio: number;
  oxygenLow: boolean;
  oxygenCrit: boolean;
  warningShow: boolean;
  warningText: string;
  hp: number;
  hpMax: number;
  depth: number;
  ice: number;
  iceMax: number;
  carryText: string;
  carryFull: boolean;
  hasCarry: boolean;
  timeText: string;
  timeDim: boolean;
  zone: string;
  tool: string;
  toolName: string;
  toolIcon: string;
  // 截图式 HUD 扩展字段（原作左下氧气盘 + 右下武器栏）：
  depthText: string;      // 深度数值（含一位小数时由调用方格式化）
  depthZoneLabel: string; // Normal Depth / 区域名小字
  carryWeight: number;
  carryCap: number;
  weaponName: string;
  weaponLevel: number;
  weaponKind: string; // harpoon / gun / sleep 显示不同栏位字样
  weaponIcon: string;
  slotMain: string;
  slotAuxiliary: string;
  isBoss: boolean;
  bossName: string;
}

export type PanelId =
  | 'title'
  | 'codex'
  | 'results'
  | 'night'
  | 'ending'
  | 'pixel'
  | 'confirmReset'
  | 'photoAlbum'
  /* 菜单三栏面板（菜单域 #85）：与既有面板同约定时 panel.id==='menu' 显示，
   * 数据切片走下面的 menu 字段；谁打开（骨架域菜单入口 / hub 厨房点）由组合根
   * 写 panel.id + panel.S，口径在回执接口说明里写死给主代理集成。 */
  | 'menu';

/** 菜单三栏的显示切片（非业务状态源，业务真值在存档 restaurant.menu，见 save.ts）。 */
export interface MenuProjectionState {
  selectedRecipeId: string | null;
  /** 左栏黄高亮槽下标（#88：选中空槽保持待选、点中栏菜落此槽）。 */
  activeSlotIndex: number;
  sortKey: 'obtained' | 'tastiness';
  autoSupply: boolean;
}
/** 面板向宿主回告的载荷（自动供应/开始营业/废弃菜单池共用一条签名）。 */
export interface MenuConfirmPayload {
  slots: Array<string | null>;
  portions: Record<string, number>;
  autoSupply: boolean;
  selectedRecipeId: string | null;
  /** discardOnly=true 时宿主只应废弃菜单池份量账（打烊钩子），不扣冰柜。 */
  discardOnly?: boolean;
}

/** 店面头部三件 + 开始营业横幅 + 五宫格的显示切片（#274/#275/#276/#277-#282）。 */
export type RestaurantChromeMode = 'pending' | 'opening' | 'service' | 'locked';
export type RestaurantTabId = 'menu' | 'research' | 'staff' | 'ingredients' | 'decor';
export type RestaurantTabVisual = 'lit' | 'dim' | 'locked';
export interface RestaurantTabState {
  id: RestaurantTabId;
  label: string;
  visual: RestaurantTabVisual;
  /** 红色 N 角标（#281）：有新内容时亮，点开宫格对应面板后由宿主清。 */
  badgeN: boolean;
}
export interface RestaurantChromeState {
  visible: boolean;
  mode: RestaurantChromeMode;
  cash: number;
  goodReviews: number;
  /** 好评分母（图03 的 74/20）：口径待核时 null，头部只显计数不显分母。 */
  goodReviewTarget: number | null;
  cookstaLevel: number;
  cookingFire: number;
  /** COOKSTA 气泡亮态（#274）：有火可研（料理之火>0 且存在基础可达研究）时亮。 */
  cookstaBubbleLit: boolean;
  bannerVisible: boolean;
  bannerText: string;
  tabs: RestaurantTabState[];
}
const RESTAURANT_TAB_LABELS: Array<{ id: RestaurantTabId; label: string }> = [
  { id: 'menu', label: '菜单' },
  { id: 'research', label: '料理研究' },
  { id: 'staff', label: '员工' },
  { id: 'ingredients', label: '食材' },
  { id: 'decor', label: '装修' },
];
/**
 * 四态亮灭表（#282，同源驱动 RestaurantChrome 五宫格，依据 visual 图03/05/09）：
 * pending/opening 可点全亮；service 营业中只菜单+食材亮、其余让位压暗 dim；
 * locked 空店待机只食材亮、其余锁死 locked 灰。此表只管亮灭不管角标，
 * 角标 badgeN 由宿主按新菜/新材/可研状态逐格回写。
 */
export function restaurantTabsForMode(
  mode: RestaurantChromeMode,
  badgeOf?: (id: RestaurantTabId) => boolean,
): RestaurantTabState[] {
  return RESTAURANT_TAB_LABELS.map(({ id, label }) => {
    let visual: RestaurantTabVisual = 'lit';
    if (mode === 'service') visual = id === 'menu' || id === 'ingredients' ? 'lit' : 'dim';
    if (mode === 'locked') visual = id === 'ingredients' ? 'lit' : 'locked';
    return { id, label, visual, badgeN: badgeOf ? badgeOf(id) : false };
  });
}
export function defaultRestaurantChrome(): RestaurantChromeState {
  return {
    visible: false,
    mode: 'locked',
    cash: 0,
    goodReviews: 0,
    goodReviewTarget: null,
    cookstaLevel: 1,
    cookingFire: 0,
    cookstaBubbleLit: false,
    bannerVisible: false,
    bannerText: '开始营业',
    tabs: restaurantTabsForMode('locked'),
  };
}

export interface PanelState {
  id: PanelId | null;
  S: GameState | null;
}

/** 面板打开参数按编号保存，回调只留一份语义明确的引用，避免组件直接持有调用方闭包。 */
export interface UiProjection {
  diveHud: DiveHudState;
  genericHudVisible: boolean;
  genericHudEntries: HudEntry[];
  genericHudHint: string;
  dialog: {
    open: boolean;
    owner: 'ui' | 'ui2' | '';
    name: string;
    nameVisible: boolean;
    portraitName: string;
    portraitIcon: string;
    shownText: string;
    fullText: string;
    typing: boolean;
  };
  toasts: ToastItem[];
  zoneBanner: { name: string; sub: string; show: boolean; key: number };
  /** 捕获提示卡（截图左上黄黑斜切卡：鱼名 / Rank / 星级 / 公斤 + NEW 角标）。
   *  capture() 写入，组件计时自动退场；null 时不渲染。 */
  captureCard: {
    fishId: string; name: string; rank: number; stars: number;
    kgText: string; isNew: boolean; key: number;
  } | null;
  sceneFade: { active: boolean; key: number };
  rewardFlies: RewardFlyItem[];
  feedbacks: FeedbackItem[];
  /** panel.S 存的是原样存档引用，写入时统一走 markRaw（见文件头注释），读出即原对象。 */
  panel: PanelState;
  /** 菜单三栏切片：null 表示未打开过；打开时由宿主或 MenuPanel 自写。 */
  menu: MenuProjectionState | null;
  /** 店面 chrome 切片（头部三件/横幅/五宫格）：骨架域写、RestaurantChrome 只读。 */
  restaurantChrome: RestaurantChromeState;
  title: { hasSave: boolean };
  results: { data: Record<string, unknown> } | null;
  night: { data: Record<string, unknown> } | null;
  ending: { win: boolean; data: Record<string, unknown> } | null;
  pixel: { value: number; sizes: number[] } | null;
  confirmResetOpen: boolean;
  photoAlbum: { S: unknown } | null;
  debugNav: { current: string; open: boolean };
  vignetteOn: boolean;
  /** 顶栏开关的实时状态：组合根普通闭包里的变量不是响应式的，Vue 读不到变化
   *  所以必须走这里同步一份给顶栏渲染；像素粒度与音效开关同理。 */
  topBar: { pixelText: string; soundOn: boolean; paused: boolean };
}

let toastSeq = 0;
let flySeq = 0;
let feedbackSeq = 0;

export function nextToastId(): number {
  return ++toastSeq;
}
export function nextFlyId(): number {
  return ++flySeq;
}
export function nextFeedbackId(): number {
  return ++feedbackSeq;
}

export const uiProjection: UiProjection = reactive({
  diveHud: {
    visible: false,
    oxygen: 0,
    oxygenMax: 100,
    oxygenRatio: 1,
    oxygenLow: false,
    oxygenCrit: false,
    warningShow: false,
    warningText: '',
    hp: 3,
    hpMax: 3,
    depth: 0,
    ice: 0,
    iceMax: 20,
    carryText: '',
    carryFull: false,
    hasCarry: false,
    timeText: '',
    timeDim: false,
    zone: '',
    tool: '',
    toolName: '',
    toolIcon: '',
    depthText: '0.0',
    depthZoneLabel: '',
    carryWeight: 0,
    carryCap: 0,
    weaponName: '',
    weaponLevel: 1,
    weaponKind: 'harpoon',
    weaponIcon: '',
    slotMain: '',
    slotAuxiliary: '',
    isBoss: false,
    bossName: '',
  },
  genericHudVisible: false,
  genericHudEntries: [],
  genericHudHint: '',
  dialog: {
    open: false,
    owner: '',
    name: '',
    nameVisible: false,
    portraitName: '',
    portraitIcon: '',
    shownText: '',
    fullText: '',
    typing: false,
  },
  toasts: [],
  zoneBanner: { name: '', sub: '', show: false, key: 0 },
  captureCard: null,
  sceneFade: { active: false, key: 0 },
  rewardFlies: [],
  feedbacks: [],
  panel: { id: null, S: null },
  menu: null,
  restaurantChrome: defaultRestaurantChrome(),
  title: { hasSave: false },
  results: null,
  night: null,
  ending: null,
  pixel: null,
  confirmResetOpen: false,
  photoAlbum: null,
  debugNav: { current: '', open: false },
  vignetteOn: false,
  topBar: { pixelText: '▦ 像素 1.3', soundOn: false, paused: false },
});
