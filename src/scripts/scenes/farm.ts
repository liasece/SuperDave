/**
 * 养鱼场 + 海藻农场场景 — 由旧 src/js/farm.js 迁入，行为与数值逐条对齐。
 *
 * 设计要点（与旧版一致）：
 * 1. 农场是「时间挂钩」玩法：场景本身不推进任何状态，所有生长只发生在
 *    主控睡觉 / 快速跳转时调用的 advanceDay(S)。这样玩法不依赖主循环
 *    计时，也就能被一键催熟，验收脚本可以直接跑逻辑而不必等真实时间。
 * 2. 养鱼场按 DATA.farmPonds 的 depth 分塘，鱼种必须与池塘深度匹配；
 *    鱼卵（S.fishEggs）放进池塘后隔天变成成鱼，同种两条成鱼每天繁殖；
 *    成鱼可以卖钱（S.cash）或送餐厅（S.icebox）。
 * 3. 海藻农场按 DATA.crops 的 days 跨天生长。地块用 S.farm.plots 保存
 *    { crop, plantedDay, stage }，stage 是生长的唯一事实来源：每次
 *    advanceDay 加一天，存储值和「第几天」解耦，催熟调用才可靠。
 * 4. 交互全部画在 1280x720 canvas 上。养鱼场与海藻田沿用横版正面步行带：
 *    戴夫在纵深行走带内用 WASD/方向键移动（与 hubscene/village 同一手感：
 *    模块自绑 keydown/keyup 记状态、主控转发的 keydown 共用同一入口，
 *    速度 lerp 平滑、镜头横向跟随、depthScale 纵深缩放），走到池塘/地块
 *    前按 E 或直接点击打开该目标的管理面板；面板打开时移动冻结，
 *    Esc/E 关闭回到行走。面板里的动作按钮仍是 actionDefs/doAction 那套
 *    既有定义与处理函数，只换了落点（居中面板行而非底部按钮条）。
 *    陆地农场（land 模式）是例外：原作图06唯一俯视斜面准等距视角，整场
 *    院落一屏可见、相机不动，戴夫与NPC用俯视背面/蹲姿、不吃 depthScale
 *    伪缩放（#95/#96/#477/#483）。land 布景全部为本文件 Canvas 矢量绘制，
 *    没有新增整屏底图也没有新增 GLB（#474 登记：鸡舍/水田/水车/喷头等
 *    元素清单先以程序化元素立项闭环，3D 模型化留待建模域补元素后拼合）。
 * 5. 任何 DATA 表或美术资源缺失都不抛错：缺表显示提示文案，缺图画纯色块。
 *
 * 存档字段（见 save v2）：S.farm.ponds[i] = { unlocked, level, fish }，
 * fish[fishId] = { eggs, adults }；S.farm.plots[i] = { crop, plantedDay, stage }。
 * 可选扩展（加字段不删字段、旧档缺字段走兜底，见 [B] 规整）：
 * - fish 条目可带 stars（成鱼星级数组，与 adults 一一对应）与 eggStars
 *   （待孵鱼卵的星级队列，与 eggs 一一对应），缺省按 1 星演示值补齐（#294）；
 * - plot 条目可带 kind（land 地块类型：paddy 水田 / hydro 水耕 / dry 旱地 /
 *   gravel 碎石，#97）与 nutrient（该地块营养比例 0..1，演示值，机制待核）。
 *
 * 与旧版的差异只有依赖入口：DATA/UI/SFX/Assets/Actors/Save/Game.S 改走
 * SceneDeps（deps.data/ui/sfx/assets/actors/save/model/getState），不再读
 * 裸全局标识符，也不在模块求值期快照 window.DATA；模块由 createFarm
 * 工厂创建，组合根统一把它挂到 window.Farm 兼容面（见 globals A11）。
 * 附带修复一处旧版监听泄漏：bindMouse 换绑到新 canvas 时先从旧 canvas
 * 解绑（旧版只加不解，旧画布上的 mousemove/click 会残留触发）。
 */
import type { SceneDeps } from '../support/ports';
import type { GameState, GameData, CropDef } from '../support/types';
import { drawKelpBed, drawCrop as drawCropModel, drawNutrientSign, demoNutrientFor, type KelpCropPainter } from './farm-crops.ts';

/* ---- 本地形状（与旧版运行期数据逐字段对齐；plots 的 crop 允许 null） ---- */
/** farm 鱼条目：eggs/adults 为既有计数真源；stars/eggStars 为可选星级挂点（#294）。 */
interface PondFishEntry {
  eggs: number;
  adults: number;
  /** 成鱼星级（1..3），与 adults 一一对应；旧档缺省补 1 星（演示值，见规整注释）。 */
  stars?: number[];
  /** 待孵鱼卵星级队列，与 eggs 一一对应；繁殖产卵时入队，孵化时出队给成鱼。 */
  eggStars?: number[];
}
/** land 地块类型枚举（#97）：水田 / 水耕 / 旱地 / 碎石四种地表语言。 */
type LandPlotKind = 'paddy' | 'hydro' | 'dry' | 'gravel';
interface PondEntry {
  unlocked: boolean;
  level: number;
  fish: Record<string, PondFishEntry>;
}
interface PlotEntry {
  crop: string | null;
  plantedDay: number;
  stage: number;
  /** land 地块类型（可选）：缺省由 land 布局表按下标推导，存档写入后以存档为准。 */
  kind?: LandPlotKind;
  /** 该地块营养比例 0..1（可选，演示值）：机制公式未核到，只驱动木牌条长（#287）。 */
  nutrient?: number;
}
interface FarmShape {
  ponds: PondEntry[];
  plots: Array<PlotEntry | null>;
  lastAdvanceDay?: number;
}
interface PlotInfo {
  cropId: string;
  def: CropDef | null;
  name: string;
  days: number;
  stage: number;
  mature: boolean;
  remain: number;
  ratio: number;
}
interface AdvanceSummary {
  hatched: number;
  bred: number;
  grown: number;
  matured: number;
  eggsBacklog: number;
  day: number;
}
interface HarvestOut {
  crops: Array<{ id: string; name: string; price: number }>;
  fish: Array<{ id: string; name: string; count: number; price: number }>;
  cash: number;
  materials: Record<string, number>;
  eggs: number;
  day: number;
}
interface FarmStopResult {
  mode: string;
  day: number;
  cashGain: number;
  crops: number;
  exited: boolean;
}
interface FarmStartOpts {
  S?: GameState | null;
  mode?: string;
}
interface KeyLike {
  code?: string;
  key?: string;
  preventDefault?: () => void;
}
interface RectLike {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface ActionBtn extends RectLike {
  id: string;
  label: string;
  kind?: string;
  disabled?: boolean;
}
interface FarmCard extends RectLike {
  i: number;
  cx: number;
}
interface PanelLayout {
  rect: RectLike;
  close: ActionBtn;
  rows: ActionBtn[];
}
interface PickerRowData {
  id: string;
  kind: 'egg' | 'seed';
  name: string;
  zone?: string;
  price: number;
  owned?: number;
  cost: number;
  days?: number;
  detail: string;
}
interface PickerRow extends RectLike {
  data: PickerRowData;
  place?: ActionBtn;
  buy?: ActionBtn;
}
interface PickerLayout {
  rect: RectLike;
  close: ActionBtn;
  rows: PickerRow[];
}
interface FarmLayout {
  switchMode: ActionBtn;
  harvestAll: ActionBtn;
  back: ActionBtn;
  cards: FarmCard[];
  actions: ActionBtn[];
  panel: PanelLayout | null;
  picker: PickerLayout | null;
}
interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grav: number;
  life: number;
  color: string;
  r: number;
  seed?: boolean;
}
interface Flyer {
  x0: number;
  y0: number;
  age: number;
  life: number;
  cropId: string;
  icon: string;
  color: string;
}

export interface FarmApi {
  start(opts?: FarmStartOpts): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onKey(e: KeyLike): void;
  onClick(x: number, y: number): void;
  stop(): void;
  advanceDay(state?: GameState | null, opts?: { quiet?: boolean }): AdvanceSummary;
  harvest(state?: GameState | null, opts?: { keep?: number }): HarvestOut;
  readonly finished: boolean;
  readonly result: FarmStopResult | null;
  readonly hudData: { mode: string; day: number; cash: number } | null;
}

export function createFarm(deps: SceneDeps): FarmApi {
  /* ---- 画布与农场常量 ---- */
  const W = 1280, H = 720;
  const PLOT_COUNT = 8;            // 海藻农场固定 8 块地（存档不足时补空地块）
  const MAX_POND_LEVEL = 5;        // 池塘扩建上限，每级容量 +2
  const KEEP_BREEDERS = 2;         // 一键收获时每种成鱼保留的繁殖数量

  /* ---- 可步行场景常量（与 hubscene/village 同一套数值，两场景学一次就会用） ---- */
  const WALK_TOP = 520;            // 可行走纵深带上沿（y 越小越靠里，画得越小）
  const WALK_BOTTOM = 645;         // 可行走纵深带下沿（贴近画面底部路径）
  const MOVE_SPEED = 160;          // px/s，横向峰值速度：陆地行走新标定（画面高 160、景深 1 时每轮两步前进 85px、0.5s 一轮），与据点/村庄一致
  const PLAYER_START = { x: 220, y: 604 };
  const INTERACT_RANGE = 150;      // 靠近池塘/地块中心多远算「在跟前」（比村庄 112 略宽：目标本身很大）
  const INTERACT_FRONT = 62;       // 沿 y 向目标底边的额外容差：站在水箱/床面前缘即算跟前（半径判定见 nearTarget）
  /* 养鱼场：6 个大水箱站在行走带后方一字排开，戴夫从水箱前走过。
   * 水箱（3D 组件 scene:farm_tank_<深度>，模型 3.4×3.0、宽高比 1.133）按 340×300 落地：
   * 底边 y=500 略高于行走带上沿 520，所以人物永远画在水箱前方、不穿模。 */
  const FISH_WORLD_W = 2400;
  const FISH_FIRST_X = 300, FISH_STEP_X = 360;
  const TANK_W = 340, TANK_H = 300, TANK_BOTTOM = 500;
  /* 海藻田三维土床（scene:farm_bed，模型 2.6×1.9、宽高比 1.368）按 260×190 落地，
   * 底边落在水槽与床脚处；旧 2D 床面带 470..590 保留为逻辑带（卡片点击与作物落点仍由
   * farm-crops.ts 按 BED_Y..BED_Y+BED_H 承载），3D 床只替换视觉底座并把作物基线对齐到
   * 规格锚点 bedSoil 换算出的土面线。名牌板与土面线的落点都只认规格锚点，
   * 因为取景留边距会让任何手写分数都失真。 */
  const KELP_WORLD_W = 2500;
  const KELP_FIRST_X = 260, KELP_STEP_X = 300;
  const BED_W = 240, BED_H = 120, BED_Y = 470;
  const BED3D_W = 260, BED3D_H = 190;
  const BED3D_BOTTOM = 590;

  /* ---- land 陆地院落（俯视斜面准等距，#95/#96）：整场一屏，相机恒 0 ----
   * 栅格坐标 (u,v)：u 向右下、v 向左下（经典斜面等距），
   * 屏幕 x = 640 + (u-v)*55，y = 168 + (u+v)*27.5；栅格域 u∈[0,10]、v∈[0,7]
   * 给出 x∈[255,1190]、y∈[168,636] 的院落面，上方留白给中央大木牌与石壁椰林。
   * u/v 只活在本会话（landU/landV），player.x/y 仍是屏幕落点（与鱼场口径同名兼容）。 */
  const LAND_WORLD_W = 1280;
  const LAND_ORIGIN_X = 640, LAND_ORIGIN_Y = 168;
  const LAND_TW = 55, LAND_TH = 27.5; // 半块菱形宽高（准等距：宽高比 2:1）
  const LAND_U_MAX = 10, LAND_V_MAX = 7;
  /* land 地块布局表（下标与 S.farm.plots[0..7] 同序，kind 由此表默认）：
   * 0 左半大水田（paddy），1..7 右半畦阵：水耕/旱地/碎石交错，每块一类作物（#97/#98）。
   * 矩形为栅格坐标 [u0,v0]-[u1,v1]，绘制时按菱形四角拼面、点击判菱形包围盒。 */
  const LAND_PLOTS: Array<{ kind: LandPlotKind; label: string; u0: number; v0: number; u1: number; v1: number }> = [
    { kind: 'paddy', label: '水田', u0: 0.3, v0: 2.2, u1: 4.2, v1: 5.6 },
    { kind: 'hydro', label: '水耕畦', u0: 5.2, v0: 1.2, u1: 7.1, v1: 3.0 },
    { kind: 'dry', label: '旱地畦', u0: 7.5, v0: 1.2, u1: 9.4, v1: 3.0 },
    { kind: 'dry', label: '旱地畦', u0: 5.2, v0: 3.4, u1: 7.1, v1: 5.2 },
    { kind: 'gravel', label: '碎石畦', u0: 7.5, v0: 3.4, u1: 9.4, v1: 5.2 },
    { kind: 'hydro', label: '水耕畦', u0: 5.2, v0: 5.6, u1: 7.1, v1: 6.8 },
    { kind: 'dry', label: '旱地畦', u0: 7.5, v0: 5.6, u1: 9.4, v1: 6.8 },
    { kind: 'gravel', label: '碎石畦', u0: 0.3, v0: 5.9, u1: 2.2, v1: 6.8 },
  ];
  /* 四地表配色（#97）：paddy 深褐水面、hydro 青绿水槽、dry 黄褐旱土、gravel 灰白碎石。 */
  const LAND_SURFACE: Record<LandPlotKind, { top: string; edge: string; line: string }> = {
    paddy: { top: '#4d3b26', edge: '#5d8a46', line: 'rgba(150,180,120,0.35)' },
    hydro: { top: '#3e6b63', edge: '#7d5c3d', line: 'rgba(190,230,220,0.35)' },
    dry: { top: '#b08d57', edge: '#8a6a42', line: 'rgba(90,65,35,0.4)' },
    gravel: { top: '#9a958c', edge: '#7d766c', line: 'rgba(70,65,58,0.45)' },
  };

  /* DATA 缺失时的兜底表，保证任何路径都能读字段而不抛错 */
  const FALLBACK_DATA = { fish: {}, crops: [], farmPonds: [], materials: {}, meta: {} } as unknown as GameData;

  /* 池塘水色（按 DATA.farmPonds[].depth 取；未知深度退回浅海） */
  const POND_TINT: Record<string, [string, string]> = {
    shallow: ['#2c86a8', '#0e455c'],
    mid: ['#1a6386', '#0a3145'],
    deep: ['#123c56', '#05161f'],
  };

  /* 作物颜色与造型：crop.icon 若存在就画图标，否则按 id 画程序化像素海藻 */
  const CROP_COLOR: Record<string, string> = { kelp: '#63c76a', kelp2: '#2f9e5a', seagrape: '#9adf6a', coral: '#ff8a75' };
  // 作物本体形态已下放 farm-crops.ts 的画布组件；本表只供粒子/飞包取色，保留口径。
  /* 收获作物时附带的材料：让农场成为武器研发材料的一个稳定来源 */
  const CROP_MATERIAL: Record<string, string> = { kelp: 'shell', kelp2: 'shell', seagrape: 'shell', coral: 'mineral' };

  /* ---- 模块状态 ---- */
  let S: GameState | null = null;    // 当前存档引用（start 时绑定，之后跟随同一对象）
  let mode = 'fish';                 // fish | kelp | land（land 为俯视斜面院落，#96）
  let landU = 1.2, landV = 6.2;      // land 模式玩家栅格坐标（会话态，不进存档）
  let sel = { fish: 0, kelp: 0 };    // 当前选中的池塘 / 地块下标
  let picker: 'egg' | 'seed' | null = null; // null | 'egg' | 'seed'：canvas 内的选择浮层
  let finished = false;
  let result: FarmStopResult | null = null;
  let elapsed = 0;                   // 动画时钟（秒），不参与任何生长计算
  let mouse = { x: -1, y: -1 };
  let boundCanvas: HTMLCanvasElement | null = null; // 鼠标移动监听绑定的 canvas
  let lastHarvest: HarvestOut | null = null; // 最近一次 harvest() 的汇总（调试/展示用）
  let session = freshSession();      // 本次进入农场的收支统计，stop() 时进 result
  /* #83-#87 表现层动画（纯程序化，不写任何存档字段）：
   * fx 粒子统一数组（播种撒土/铲除尘土/收获光尘/塘中气泡），update 推进过期即清；
   * flyers 为「拔起→飞入背包」的弧线包（收获后短暂残影），age/life 驱动插值；
   * pondSwim 为塘内鱼的确定性游动偏移表（按 tank+species+slot 派生相位，
   * 不依赖随机数、重进场景不跳），喂食聚拢由「当前选中塘」近似触发。 */
  let fx: FxParticle[] = [];
  let flyers: Flyer[] = [];
  let pondSwim: Record<string, { phase: number; speed: number; dir: number; amp: number }> = {}; // key -> { phase, speed, dir }
  let feedPulse = { pond: -1, age: 99 }; // 最近一次放卵/喂食的池塘与时间，87 聚拢用
  /* 成熟光点生成时钟：drawCrop 在渲染期按帧调用，用上一渲染帧 elapsed
   * 差值把生成概率从「每帧 0.08」换成 dt 概率，避免刷新率越高光点越多。 */
  let sparkleFrameT = -1;
  let sparklePrevT = 0;
  let sparkleDt = 0;
  /* ---- 可步行场景会话状态（纯内存，不进存档，与 hubscene 的 player/camera 同性质） ---- */
  let player: { x: number; y: number; vx: number; vy: number; facing: number; walk: number; animT: number; _mv?: boolean } | null = null; // _mv：绘制用 moving 迟滞状态（已移动时 spd>4 保持、否则需 spd>12 进入）
  let camera = { x: 0 };             // 横向镜头偏移（世界 x → 屏幕 x 只减这一个数）
  let keys: Record<string, boolean> = {}; // 键盘按下状态（keydown 记真、keyup 记假；WASD + 方向键共用）
  let keyGuard: Record<string, number> = {}; // code → 上次动作时间（毫秒），吞自绑监听与主控转发造成的双触发
  let panelOpen = false;             // 池塘/地块管理面板是否打开（打开时冻结移动）
  let nearIdx = -1;                  // 当前最近且在交互范围内的池塘/地块下标（-1 = 没有）
  let boundKeys = false;             // 全局键盘监听是否已绑（start 绑、stop 解，与 village 的 bind/unbind 同构）
  let lastClick = { t: -1, x: -1, y: -1 }; // 同一坐标 90ms 内重复点击只算一次（防自绑+主控双转发开→关抖动，同 village）

  function freshSession() {
    return { cashGain: 0, spent: 0, crops: 0, fishSold: 0, fishSent: 0, eggs: 0, materials: 0 };
  }

  /* =====================================================================
   * [A] 数据访问与通用绘制/提示工具
   * ===================================================================== */

  function D(): GameData {
    try { if (deps.data) return deps.data; } catch (e) { /* 忽略 */ }
    return FALLBACK_DATA;
  }

  function farmPondDefs() {
    const t = D().farmPonds;
    return Array.isArray(t) ? t : [];
  }
  function pondDef(i: number) { return farmPondDefs()[i] || null; }

  function cropsTable() {
    const t = D().crops;
    return Array.isArray(t) ? t : [];
  }
  function cropDef(id: string | null | undefined): CropDef | null {
    if (!id) return null;
    for (const c of cropsTable()) if (c && c.id === id) return c;
    return null;
  }

  function fishDef(id: string) {
    const t = D().fish;
    return (t && t[id]) ? t[id] : null;
  }
  function fishName(id: string) {
    const f = fishDef(id);
    return f ? (f.name || id) : '未知鱼';
  }
  function fishPrice(id: string) {
    const f = fishDef(id);
    return f ? Math.max(0, num(f.price, 0)) : 0;
  }
  function matDef(id: string) {
    const t = D().materials;
    return (t && t[id]) ? t[id] : null;
  }
  function iceCap() {
    const m = D().meta || ({} as GameData['meta']);
    const n = num(m.iceboxCap, 20);
    return n > 0 ? n : 20;
  }

  function num(v: unknown, dflt: number) {
    const n = typeof v === 'number' ? v : parseFloat(v as string);
    return isFinite(n) ? n : dflt;
  }
  function clamp(v: number, a: number, b: number) { return v < a ? a : (v > b ? b : v); }

  /* 千分位：不依赖 toLocaleString 的区域设置，Node/浏览器输出一致 */
  function fmt(n: unknown) {
    const v = Math.round(num(n, 0));
    const neg = v < 0;
    const s = String(Math.abs(v));
    let out = '';
    for (let i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s.charAt(i);
    }
    return (neg ? '-' : '') + out;
  }

  function toast(msg: string, type?: string) {
    try {
      if (deps.ui && typeof deps.ui.toast === 'function') deps.ui.toast(msg, type || 'info');
    } catch (e) { /* UI 缺失时静默 */ }
  }
  function sfx(name: string) {
    try {
      if (deps.sfx && typeof deps.sfx.play === 'function') deps.sfx.play(name);
    } catch (e) { /* 音效失败不影响玩法 */ }
  }

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    const rr = Math.max(0, Math.min(r, Math.min(w, h) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function fillRound(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string) {
    ctx.fillStyle = color;
    roundRect(ctx, x, y, w, h, r);
    ctx.fill();
  }
  function strokeRound(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string, lw?: number) {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw || 2;
    roundRect(ctx, x, y, w, h, r);
    ctx.stroke();
  }

  function inRect(r: RectLike | null | undefined, x: number, y: number) {
    return !!r && x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;
  }

  function drawText(ctx: CanvasRenderingContext2D, str: unknown, x: number, y: number, size?: number, color?: string, align?: string, weight?: string) {
    ctx.font = (weight || 'bold') + ' ' + (size || 16) + 'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    ctx.fillStyle = color || '#e8f4fa';
    ctx.textAlign = (align || 'left') as CanvasTextAlign;
    ctx.textBaseline = 'middle';
    ctx.fillText(str == null ? '' : String(str), x, y);
    ctx.textAlign = 'left';
  }

  /* 文本宽度估算：不依赖 measureText，Node stub 下也能算出稳定的按钮宽度 */
  function textWidth(str: unknown, size?: number) {
    const s = String(str == null ? '' : str);
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s.charAt(i);
      w += /[\u2e80-\u9fff\uff00-\uffef]/.test(ch) ? (size || 16) : (size || 16) * 0.56;
    }
    return w;
  }

  function clipText(str: string, maxChars: number) {
    const s = String(str == null ? '' : str);
    return s.length > maxChars ? s.slice(0, Math.max(1, maxChars - 1)) + '…' : s;
  }

  function drawSprite(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, w: number, h: number, flip: boolean, fallback?: string, fiOpt?: number) {
    /* 只走运行时模型帧：按农场动画时钟直接渲染模型，取不到帧返回 false
     * 由调用方落占位。村庄/据点已收敛到统一 Actors 管道：Actors 就绪时先走它并透传
     * flip（鱼朝向与模型原始朝向相反的约定由调用点决定，见 drawPondFish）。
     * size/flip 语义与旧管道完全一致：中心点 (cx,cy)、宽高 w/h、flip 水平镜像。 */
    const AC = deps.actors;
    if (AC && typeof AC.draw === 'function') {
      try {
        if (AC.draw(ctx, key, { x: cx, y: cy, w: w, h: h, anchor: 'center', flip: !!flip, tSec: elapsed })) return true;
      } catch (e) { /* Actors 异常时落回旧链，不让一帧绘制失败带崩场景 */ }
    }
    let modelCv: HTMLCanvasElement | null = null;
    if (deps.model && deps.model.modelFrame) {
      try { modelCv = deps.model.modelFrame(key, Math.round(w), Math.round(h), elapsed); } catch (e) { modelCv = null; }
    }
    if (modelCv) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.translate(Math.round(cx), Math.round(cy));
      if (flip) ctx.scale(-1, 1);
      const dx0 = -Math.round(modelCv.width / 2), dy0 = -Math.round(modelCv.height / 2);
      const drewPxM = (deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, modelCv, 0, 0, modelCv.width, modelCv.height, dx0, dy0, modelCv.width, modelCv.height));
      if (!drewPxM) ctx.drawImage(modelCv, dx0, dy0);
      ctx.restore();
      return true;
    }
    /* 模型帧取不到即回落占位（统一管道已收敛为只走模型帧，旧位图变体链已删除）：
     * 返回 false 由调用方的 fallback 参数决定是否画占位块，本函数不画位图源第二路。 */
    void fiOpt;
    return false;
  }

  function drawIcon(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, size: number, fallback?: string) {
    const s = Math.round(size);
    if (drawSprite(ctx, key, cx, cy, s, s, false, fallback)) return true;
    ctx.fillStyle = fallback || 'rgba(140,200,225,0.35)';
    roundRect(ctx, Math.round(cx - s / 2) + 2, Math.round(cy - s / 2) + 2, s - 4, s - 4, 6);
    ctx.fill();
    return false;
  }

  function zoneName(id: string) {
    const zs = D().zones;
    if (Array.isArray(zs)) {
      for (const z of zs) if (z && z.id === id) return z.name || id;
    }
    return id === 'mid' ? '中海' : (id === 'deep' ? '深海' : '浅海');
  }

  /* =====================================================================
   * [A-END]
   * ===================================================================== */

  /* =====================================================================
   * [B] 存档规整：把任意形态的 S 补齐成农场可用的结构
   * ===================================================================== */

  /* 取存档引用：start 传入的 S 优先，其次组合根的 getState()（旧版 Game.S）。
     快速跳转按钮可能在没进过农场场景时直接调 advanceDay / harvest，
     所以这两个入口不能只依赖实例状态。数据源改为 deps（start 参数存入模块变量）。 */
  function resolveS(): GameState | null {
    if (S && typeof S === 'object') return S;
    try {
      const gs = deps.getState ? deps.getState() : null;
      if (gs) return gs;
    } catch (e) { /* 忽略 */ }
    return null;
  }

  /* 没有存档时给一个临时状态，让场景与按钮仍然可操作（不写回 localStorage）。
   * 旧版用 __farmTemp 标记跳过 persist，本迁移原样保留该标记字段。 */
  function makeTempState(): GameState | null {
    return ensureState({
      day: 1, cash: 0, fishEggs: {}, materials: {}, icebox: {},
      farm: { ponds: [], plots: [] }, __farmTemp: true,
    });
  }

  function newPond(i: number): PondEntry { return { unlocked: i === 0, level: 1, fish: {} }; }

  /* 池塘条目对外统一成 { eggs, adults }；同时兼容早期可能写成的数字或
     { count } / { n } 形态，避免旧数据把玩法卡死。 */
  /* 星级数组规整（#294）：只保留 1..3 的整数，长度对齐计数，缺位补 1 星。
   * 旧档没有星字段，补的 1 星是演示值不是原作事实：鱼卵概率与高星产出
   * 公式均未核到（#295，见 restaurant-farms.md 养鱼场节），不得据此当定版机制。 */
  function normalizeStars(raw: unknown, count: number): number[] {
    const out: number[] = [];
    const arr = Array.isArray(raw) ? raw : [];
    for (let k = 0; k < count; k++) {
      const v = Math.round(num(arr[k], 1));
      out.push(v < 1 ? 1 : (v > 3 ? 3 : v));
    }
    return out;
  }
  function ensureFishStars(e: PondFishEntry) {
    e.stars = normalizeStars(e.stars, Math.max(0, Math.floor(num(e.adults, 0))));
    e.eggStars = normalizeStars(e.eggStars, Math.max(0, Math.floor(num(e.eggs, 0))));
  }
  /* 繁殖子代星级演示链（#294/#295）：二星父母可繁三星，其余取父母最高星。
   * 这不是概率公式——三星更易得的概率分布未核到，登记待核，不臆造。 */
  function bredStar(e: PondFishEntry): number {
    ensureFishStars(e);
    const a = e.stars && e.stars.length ? e.stars[0] : 1;
    const b = e.stars && e.stars.length > 1 ? e.stars[1] : 1;
    const mx = Math.max(a, b);
    return mx >= 2 ? 3 : mx;
  }

  function normalizePond(pondIn: unknown, i: number): PondEntry {
    const pond = (pondIn && typeof pondIn === 'object' ? pondIn : newPond(i)) as PondEntry;
    if (typeof pond.unlocked !== 'boolean') pond.unlocked = i === 0;
    pond.level = clamp(Math.round(num(pond.level, 1)), 1, MAX_POND_LEVEL);
    if (!pond.fish || typeof pond.fish !== 'object' || Array.isArray(pond.fish)) pond.fish = {};
    for (const id of Object.keys(pond.fish)) {
      const e = pond.fish[id] as unknown;
      let eggs = 0, adults = 0;
      let rawStars: unknown, rawEggStars: unknown;
      if (typeof e === 'number') {
        adults = Math.max(0, Math.floor(e));
      } else if (e && typeof e === 'object') {
        const eo = e as Record<string, unknown>;
        eggs = Math.max(0, Math.floor(num(eo.eggs, num(eo.egg, 0))));
        adults = Math.max(0, Math.floor(num(eo.adults, num(eo.count, num(eo.n, 0)))));
        rawStars = eo.stars;
        rawEggStars = eo.eggStars;
      }
      if (eggs <= 0 && adults <= 0) delete pond.fish[id];
      else pond.fish[id] = { eggs, adults, stars: normalizeStars(rawStars, adults), eggStars: normalizeStars(rawEggStars, eggs) };
    }
    return pond;
  }

  /* 地块：stage 是生长阶段的事实来源。只有 stage 缺失的旧数据才按
     plantedDay 倒推一次，之后完全由 advanceDay 逐天 +1，保证「催熟」
     和「睡觉」走同一条路径。 */
  function normalizePlot(plotIn: unknown, s: GameState, idx?: number): PlotEntry {
    /* kind/nutrient 是可选字段（#97/#287）：旧档缺字段时 kind 按 land 布局表
     * 下标补默认、nutrient 按演示值补；已存字段只做合法性钳制，不改语义。 */
    const finishKindNutrient = (plot: PlotEntry) => {
      const kinds: LandPlotKind[] = ['paddy', 'hydro', 'dry', 'gravel'];
      if (!plot.kind || kinds.indexOf(plot.kind) < 0) {
        plot.kind = idx != null && LAND_PLOTS[idx] ? LAND_PLOTS[idx].kind : 'dry';
      }
      if (typeof plot.nutrient !== 'number' || !isFinite(plot.nutrient)) {
        plot.nutrient = demoNutrientFor(idx != null ? idx : 0, typeof plot.crop === 'string' ? plot.crop : null);
      }
      plot.nutrient = clamp(plot.nutrient, 0, 1);
      return plot;
    };
    if (!plotIn || typeof plotIn !== 'object') return finishKindNutrient({ crop: null, plantedDay: s.day, stage: 0 });
    const plot = plotIn as PlotEntry;
    if (typeof plot.crop !== 'string' || !cropDef(plot.crop)) {
      plot.crop = null;
      plot.stage = 0;
      if (typeof plot.plantedDay !== 'number' || !isFinite(plot.plantedDay)) plot.plantedDay = s.day;
      return finishKindNutrient(plot);
    }
    const def = cropDef(plot.crop);
    const days = Math.max(1, Math.round(num(def && def.days, 1)));
    if (typeof plot.stage !== 'number' || !isFinite(plot.stage)) {
      const since = (typeof plot.plantedDay === 'number' && isFinite(plot.plantedDay)) ? plot.plantedDay : s.day;
      plot.stage = clamp(s.day - since, 0, days);
    }
    plot.stage = clamp(Math.round(num(plot.stage, 0)), 0, days);
    if (typeof plot.plantedDay !== 'number' || !isFinite(plot.plantedDay)) plot.plantedDay = s.day - plot.stage;
    return finishKindNutrient(plot);
  }

  /* 把任意存档补齐成农场可用的结构：缺字段就建，池塘数量按 DATA.farmPonds
     补齐（save.js 默认只给 5 个，DATA 表有 6 个，以数据表为准）。 */
  function ensureState(sIn: unknown): GameState | null {
    if (!sIn || typeof sIn !== 'object') return null;
    const s = sIn as GameState;
    s.day = Math.max(1, Math.round(num(s.day, 1)));
    s.cash = num(s.cash, 0);
    if (!s.fishEggs || typeof s.fishEggs !== 'object') s.fishEggs = {};
    if (!s.materials || typeof s.materials !== 'object') s.materials = {};
    if (!s.icebox || typeof s.icebox !== 'object') s.icebox = {};
    if (!s.farm || typeof s.farm !== 'object') s.farm = { ponds: [], plots: [] };
    const farm = s.farm as unknown as FarmShape;

    const pondDefs = farmPondDefs();
    if (!Array.isArray(farm.ponds)) farm.ponds = [];
    for (let i = 0; i < pondDefs.length; i++) farm.ponds[i] = normalizePond(farm.ponds[i], i);

    if (!Array.isArray(farm.plots)) farm.plots = [];
    while (farm.plots.length < PLOT_COUNT) farm.plots.push({ crop: null, plantedDay: s.day, stage: 0 });
    for (let i = 0; i < farm.plots.length; i++) farm.plots[i] = normalizePlot(farm.plots[i], s, i);
    return s;
  }

  function farmOf(s: GameState | null): FarmShape | null {
    return s && s.farm && typeof s.farm === 'object' ? (s.farm as unknown as FarmShape) : null;
  }
  function pondAt(s: GameState | null, i: number): PondEntry | null {
    const f = farmOf(s);
    return f && Array.isArray(f.ponds) ? (f.ponds[i] || null) : null;
  }
  function plotAt(s: GameState | null, i: number): PlotEntry | null {
    const f = farmOf(s);
    return f && Array.isArray(f.plots) ? (f.plots[i] || null) : null;
  }

  function pondCap(i: number, pond: PondEntry | null) {
    const def = pondDef(i);
    const base = Math.max(1, num(def && def.cap, 4));
    const lvl = Math.max(1, num(pond && pond.level, 1));
    return base + (lvl - 1) * 2;
  }
  function pondTotal(pond: PondEntry | null) {
    let t = 0;
    if (!pond || !pond.fish) return 0;
    for (const id of Object.keys(pond.fish)) {
      const e = pond.fish[id];
      if (!e) continue;
      t += Math.max(0, num(e.eggs, 0)) + Math.max(0, num(e.adults, 0));
    }
    return t;
  }
  function pondAdults(pond: PondEntry | null) {
    let t = 0;
    if (!pond || !pond.fish) return 0;
    for (const id of Object.keys(pond.fish)) t += Math.max(0, num(pond.fish[id] && pond.fish[id].adults, 0));
    return t;
  }
  function pondDepth(i: number) {
    const def = pondDef(i);
    return def && def.depth ? def.depth : 'shallow';
  }
  function fishFitsPond(fishId: string, i: number) {
    const f = fishDef(fishId);
    if (!f || f.boss) return false;
    return !f.zone || f.zone === pondDepth(i);
  }

  function plotInfo(plot: PlotEntry | null): PlotInfo | null {
    if (!plot || typeof plot.crop !== 'string' || !plot.crop) return null;
    const def = cropDef(plot.crop);
    const days = Math.max(1, Math.round(num(def && def.days, 1)));
    const stage = clamp(Math.round(num(plot.stage, 0)), 0, days);
    return {
      cropId: plot.crop,
      def,
      name: def ? (def.name || plot.crop) : '未知作物',
      days,
      stage,
      mature: stage >= days,
      remain: Math.max(0, days - stage),
      ratio: clamp(stage / days, 0, 1),
    };
  }

  /* 经济数值：全部从 DATA 单价派生，改表就能改平衡 */
  function eggCost(fishId: string) {
    return Math.max(200, Math.round(fishPrice(fishId) * 0.6 / 100) * 100);
  }
  function seedCost(cropId: string) {
    const def = cropDef(cropId);
    return Math.max(50, Math.round(num(def && def.price, 0) * 0.2 / 100) * 100);
  }
  function pondUpgradeCost(i: number, level: number) {
    const def = pondDef(i);
    const base = Math.max(1000, num(def && def.unlockCost, 10000));
    return Math.round(base * 0.8 * Math.max(1, level) / 100) * 100;
  }
  function cropMaterial(cropId: string) {
    const id = CROP_MATERIAL[cropId];
    return (id && matDef(id)) ? id : null;
  }

  function iceboxTotal(s: GameState | null) {
    let t = 0;
    if (!s || !s.icebox) return 0;
    for (const k of Object.keys(s.icebox)) t += Math.max(0, num(s.icebox[k], 0));
    return t;
  }
  function eggStock(s: GameState | null) {
    let t = 0;
    if (!s || !s.fishEggs) return 0;
    for (const k of Object.keys(s.fishEggs)) t += Math.max(0, num(s.fishEggs[k], 0));
    return t;
  }
  function pondFishSummary(pond: PondEntry | null) {
    const parts: string[] = [];
    let eggs = 0;
    if (pond && pond.fish) {
      for (const id of Object.keys(pond.fish)) {
        const e = pond.fish[id];
        if (!e) continue;
        eggs += Math.max(0, num(e.eggs, 0));
        const a = Math.max(0, num(e.adults, 0));
        if (a > 0) parts.push(fishName(id) + '×' + a);
      }
    }
    if (eggs > 0) parts.push('鱼卵×' + eggs);
    return parts.length ? parts.join(' · ') : '空池塘';
  }

  /* =====================================================================
   * [B-END]
   * ===================================================================== */

  /* =====================================================================
   * [C] 跨天生长与收获（主控睡觉 / 快速跳转调用）
   * ===================================================================== */

  /* 每调用一次 = 农场过一天。主控睡觉时调一次；快速跳转/催熟可以
     连续调用多次，效果等价于连续过了多天（池塘容量是硬上限，不会溢出）。
     返回汇总对象，方便调用方 toast 或写日志。 */
  function advanceDay(state?: GameState | null, opts?: { quiet?: boolean }): AdvanceSummary {
    const quiet = !!(opts && opts.quiet);
    const s = ensureState(state || resolveS());
    const summ: AdvanceSummary = { hatched: 0, bred: 0, grown: 0, matured: 0, eggsBacklog: 0, day: s ? s.day : 0 };
    if (!s) {
      if (!quiet) toast('没有存档，无法推进农场', 'bad');
      return summ;
    }
    const farm = farmOf(s) as FarmShape;

    /* ---- 养鱼场：鱼卵 → 成鱼；同种两条成鱼繁殖 ---- */
    const pondDefs = farmPondDefs();
    for (let i = 0; i < pondDefs.length; i++) {
      const pond = farm.ponds[i];
      if (!pond || !pond.unlocked) continue;
      const cap = pondCap(i, pond);
      for (const id of Object.keys(pond.fish)) {
        const e = pond.fish[id];
        if (!e) continue;
        ensureFishStars(e);
        if (e.eggs > 0) {
          /* 孵化：鱼卵星级队列出队给新成鱼，队列缺位的旧卵按 1 星演示值（#294/#295）。 */
          const hatchedStars = e.eggStars ? e.eggStars.slice(0, e.eggs) : [];
          e.adults += e.eggs;
          summ.hatched += e.eggs;
          e.eggs = 0;
          e.eggStars = [];
          e.stars = (e.stars || []).concat(hatchedStars);
          ensureFishStars(e);
        }
        /* 只有与池塘深度匹配的鱼种才会繁殖；塞错深度的旧数据仍能卖出。
         * 子代星级走 bredStar 演示链（二星可繁三星）；鱼卵出现概率与三星
         * 更易得的分布未核到，登记待核（#295），此处不编概率公式。 */
        if (e.adults >= 2 && fishFitsPond(id, i)) {
          const free = Math.max(0, cap - pondTotal(pond));
          const want = Math.floor(e.adults / 2);
          const add = Math.min(free, want);
          if (add > 0) {
            e.eggs += add;
            summ.bred += add;
            const cs = bredStar(e);
            e.eggStars = (e.eggStars || []).concat(Array.from({ length: add }, () => cs));
            ensureFishStars(e);
          } else if (free === 0) {
            /* 池塘挤满时，最多 2 枚繁殖卵转入鱼卵库存，同种库存上限 9，
               防止挂机刷卵把经济打穿。 */
            const stock = Math.max(0, num(s.fishEggs[id], 0));
            const backlog = Math.min(want, 2, Math.max(0, 9 - stock));
            if (backlog > 0) {
              s.fishEggs[id] = stock + backlog;
              summ.eggsBacklog += backlog;
            }
          }
        }
      }
    }

    /* ---- 海藻农场：每块地 stage +1，到 days 即成熟 ----
     * 登记（#468/#472）：advanceDay「过一天」语义骨架保留；原作按时段生长
     * （3/4/5/6 时段六作物、上午/下午播种错峰浪费一时段）需 game-data 作物表
     * 改时段字段 + 本处按时段推进，属跨文件规格（见回执③），未核定版前不臆改。 */
    for (const plot of farm.plots) {
      const info = plotInfo(plot);
      if (!info || info.mature || !plot) continue;
      plot.stage = clamp(info.stage + 1, 0, info.days);
      summ.grown++;
      if (plot.stage >= info.days) summ.matured++;
    }

    /* 推进日写入字段与旧版逐字一致：S.farm.lastAdvanceDay（主控快速跳转
     * 与 systems_settle 测试实际读取的字段）。 */
    farm.lastAdvanceDay = s.day;
    persist(s);

    if (!quiet && (summ.hatched || summ.bred || summ.grown)) {
      const bits: string[] = [];
      if (summ.hatched) bits.push('成鱼 ' + summ.hatched + ' 条');
      if (summ.bred) bits.push('新卵 ' + summ.bred + ' 枚');
      if (summ.eggsBacklog) bits.push('卵库 +' + summ.eggsBacklog);
      if (summ.grown) bits.push('作物生长 ' + summ.grown + ' 块');
      toast('农场过了一天：' + bits.join('，'), 'info');
    }
    return summ;
  }

  /* 一键收获：
   * - 所有成熟作物 → 现金 + 对应材料，地块清空；
   * - 所有池塘成鱼，每种保留 keep 条做种，多出来的卖成现金；
   * - 仍保有繁殖对（≥2 条）的鱼种顺手留 1 枚鱼卵（同种上限 5），
   *   写回 S.fishEggs，方便填新池塘。
   * 返回汇总，主控可以直接拿去做结算展示。 */
  function harvest(state?: GameState | null, opts?: { keep?: number }): HarvestOut {
    const s = ensureState(state || resolveS());
    const out: HarvestOut = { crops: [], fish: [], cash: 0, materials: {}, eggs: 0, day: s ? s.day : 0 };
    if (!s) {
      toast('没有存档，无法收获', 'bad');
      return out;
    }
    const farm = farmOf(s) as FarmShape;
    const keep = Math.max(0, Math.round(num(opts && opts.keep, KEEP_BREEDERS)));

    /* ---- 成熟作物 ---- */
    for (let i = 0; i < farm.plots.length; i++) {
      const plot = farm.plots[i];
      const info = plotInfo(plot);
      if (!info || !info.mature) continue;
      const price = Math.max(0, num(info.def && info.def.price, 0));
      s.cash += price;
      out.cash += price;
      out.crops.push({ id: info.cropId, name: info.name, price });
      const matId = cropMaterial(info.cropId);
      if (matId) {
        s.materials[matId] = Math.max(0, num(s.materials[matId], 0)) + 1;
        out.materials[matId] = (out.materials[matId] || 0) + 1;
      }
      farm.plots[i] = { crop: null, plantedDay: s.day, stage: 0, kind: plot ? plot.kind : undefined, nutrient: plot ? plot.nutrient : undefined };
    }

    /* ---- 成鱼：留种后卖钱 ---- */
    for (let i = 0; i < farm.ponds.length; i++) {
      const pond = farm.ponds[i];
      if (!pond || !pond.unlocked) continue;
      for (const id of Object.keys(pond.fish)) {
        const e = pond.fish[id];
        if (!e) continue;
        if (e.adults <= keep) continue;
        const n = e.adults - keep;
        const price = fishPrice(id);
        e.adults = keep;
        ensureFishStars(e);
        if (e.stars) e.stars.length = keep; // 留种星级保留在前 keep 条（#294）
        s.cash += price * n;
        out.cash += price * n;
        out.fish.push({ id, name: fishName(id), count: n, price });
        if (e.adults >= 2) {
          const stock = Math.max(0, num(s.fishEggs[id], 0));
          if (stock < 5) {
            s.fishEggs[id] = stock + 1;
            out.eggs += 1;
          }
        }
        if (e.adults <= 0 && e.eggs <= 0) delete pond.fish[id];
      }
    }

    session.cashGain += out.cash;
    session.crops += out.crops.length;
    session.fishSold += out.fish.reduce((a, f) => a + f.count, 0);
    session.eggs += out.eggs;
    for (const k of Object.keys(out.materials)) session.materials += out.materials[k];
    persist(s);
    lastHarvest = out;

    const fishCount = out.fish.reduce((a, f) => a + f.count, 0);
    if (out.crops.length || fishCount || out.eggs) {
      const bits: string[] = [];
      if (out.crops.length) bits.push(out.crops.length + ' 株作物');
      if (fishCount) bits.push(fishCount + ' 条成鱼');
      if (out.eggs) bits.push(out.eggs + ' 枚鱼卵');
      toast('收获 ' + bits.join('、') + '，入账 ' + fmt(out.cash) + ' 円', 'good');
    } else {
      toast('没有可收获的东西：作物没熟，成鱼每种至少留 ' + keep + ' 条做种', 'info');
    }
    if (out.cash > 0) sfx('coin');
    return out;
  }

  function persist(s?: GameState | null) {
    const target = s || resolveS();
    if (!target || target.__farmTemp) return;
    try {
      if (deps.save && typeof deps.save.save === 'function') deps.save.save(target);
    } catch (e) { /* 存档写入失败不影响本局游玩 */ }
  }

  /* =====================================================================
   * [C-END]
   * ===================================================================== */

  /* =====================================================================
   * [D] 布局：render 与 onClick 共用的矩形表
   * ===================================================================== */

  /* 世界与目标几何：render 把世界层 translate(-camera.x) 后画，cards 存的都是
     世界坐标矩形；屏幕点击进 onClick 后先减 camera.x 再跟 cards 比，
     顶栏与面板是屏幕坐标、原样比。两套坐标在 buildLayout 里就分清楚，
     不会出现「看着能点、点不到」。 */
  function worldW() { return mode === 'fish' ? FISH_WORLD_W : (mode === 'land' ? LAND_WORLD_W : KELP_WORLD_W); }
  function pondCenterX(i: number) { return FISH_FIRST_X + i * FISH_STEP_X; }
  function plotCenterX(i: number) { return KELP_FIRST_X + i * KELP_STEP_X; }
  function depthScale(y: number) {
    /* land 俯视斜面是真纵深：人物尺寸恒定，伪缩放随视角改废止（#477）。
     * 鱼场/海藻横版带仍保留既有 depthScale（其视角未变）。 */
    if (mode === 'land') return 1;
    const raw = (y - WALK_TOP) / Math.max(1, WALK_BOTTOM - WALK_TOP);
    return 0.86 + clamp(raw, 0, 1) * 0.22;
  }
  /* 目标中心点（世界坐标）：fx 爆发与飞包起点都从这里取，保证粒子生在水箱/床面。 */
  function pondCenter(i: number) { return { x: pondCenterX(i), y: TANK_BOTTOM - TANK_H / 2 }; }
  function plotCenter(i: number) { return { x: plotCenterX(i), y: BED_Y + BED_H / 2 }; }
  function targetCenter(i: number) { return mode === 'fish' ? pondCenter(i) : (mode === 'land' ? landPlotCenter(i) : plotCenter(i)); }

  /* ---- land 准等距换算（屏幕即世界，相机恒 0） ---- */
  function landIso(u: number, v: number) {
    return { x: LAND_ORIGIN_X + (u - v) * LAND_TW, y: LAND_ORIGIN_Y + (u + v) * LAND_TH };
  }
  function landFromScreen(x: number, y: number) {
    const dx = (x - LAND_ORIGIN_X) / LAND_TW;
    const dy = (y - LAND_ORIGIN_Y) / LAND_TH;
    return { u: (dx + dy) / 2, v: (dy - dx) / 2 };
  }
  function landPlotKind(plot: PlotEntry | null, i: number): LandPlotKind {
    if (plot && plot.kind) return plot.kind;
    const lay = LAND_PLOTS[i];
    return lay ? lay.kind : 'dry';
  }
  function landPlotNutrient(plot: PlotEntry | null, i: number): number {
    if (plot && typeof plot.nutrient === 'number' && isFinite(plot.nutrient)) return clamp(plot.nutrient, 0, 1);
    return demoNutrientFor(i, plot && plot.crop ? plot.crop : null);
  }
  function landPlotCenter(i: number) {
    const lay = LAND_PLOTS[i];
    if (!lay) return { x: 640, y: 400 };
    return landIso((lay.u0 + lay.u1) / 2, (lay.v0 + lay.v1) / 2);
  }

  function buildLayout(): FarmLayout {
    const s = resolveS() || S;
    const L: FarmLayout = {
      switchMode: { x: 800, y: 26, w: 170, h: 44, label: mode === 'fish' ? '去海藻农场' : '去养鱼场', kind: 'ghost', id: 'switchMode' },
      harvestAll: { x: 982, y: 26, w: 150, h: 44, label: '一键收获', kind: 'primary', id: 'harvestAll' },
      back: { x: 1144, y: 26, w: 100, h: 44, label: '返回', kind: 'ghost', id: 'back' },
      cards: [], actions: [], panel: null, picker: null,
    };

    if (mode === 'fish') {
      const n = Math.min(6, farmPondDefs().length);
      for (let i = 0; i < n; i++) {
        const cx = pondCenterX(i);
        L.cards.push({ i, cx, x: cx - TANK_W / 2, y: TANK_BOTTOM - TANK_H, w: TANK_W, h: TANK_H });
      }
    } else if (mode === 'land') {
      L.switchMode.label = '院落（单场）';
      L.switchMode.disabled = true;
      for (let i = 0; i < PLOT_COUNT; i++) {
        const lay = LAND_PLOTS[i];
        if (!lay) continue;
        const a = landIso(lay.u0, lay.v0), b = landIso(lay.u1, lay.v1);
        const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
        const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
        L.cards.push({ i, cx: (minX + maxX) / 2, x: minX, y: minY, w: maxX - minX, h: maxY - minY });
      }
    } else {
      for (let i = 0; i < PLOT_COUNT; i++) {
        const cx = plotCenterX(i);
        L.cards.push({ i, cx, x: cx - BED_W / 2, y: BED_Y, w: BED_W, h: BED_H });
      }
    }

    /* 管理面板（E 键或点击目标打开）：动作定义仍走 actionDefs(s) 既有那套，
     * 这里只把落点从旧底部按钮条改成居中面板的行。sel 在开面板时已指向
     * 该目标，所以动作天然作用于当前面板对应的池塘/地块。 */
    if (panelOpen) {
      const defs = actionDefs(s);
      const panelW = 640;
      const rowH = 54;
      const panelH = 118 + Math.max(1, defs.length) * rowH + 34;
      const panelX = (W - panelW) / 2;
      const panelY = clamp(Math.round((H - panelH) / 2), 96, Math.max(96, H - panelH - 20));
      const P: PanelLayout = {
        rect: { x: panelX, y: panelY, w: panelW, h: panelH },
        close: { x: panelX + panelW - 24 - 96, y: panelY + 16, w: 96, h: 36, label: '关闭', kind: 'ghost', id: 'close' },
        rows: [],
      };
      defs.forEach((b, k) => {
        b.x = panelX + 24; b.y = panelY + 104 + k * rowH; b.w = panelW - 48; b.h = 44;
        b.kind = b.kind || 'normal';
        P.rows.push(b);
      });
      L.panel = P;
      L.actions = P.rows.slice();
    }

    if (picker) L.picker = buildPickerLayout(s);
    return L;
  }

  function actionDefs(s: GameState | null): ActionBtn[] {
    const list: ActionBtn[] = [];
    if (!s) return list;

    if (mode === 'fish') {
      const def = pondDef(sel.fish);
      const pond = pondAt(s, sel.fish);
      if (!def) { list.push({ id: 'noop', label: '池塘数据缺失', kind: 'ghost', disabled: true, x: 0, y: 0, w: 0, h: 0 }); return list; }
      if (!pond || !pond.unlocked) {
        const cost = Math.max(0, num(def.unlockCost, 0));
        list.push({ id: 'unlock', label: '解锁 ' + fmt(cost) + ' 円', kind: 'primary', disabled: num(s.cash, 0) < cost, x: 0, y: 0, w: 0, h: 0 });
        return list;
      }
      const adults = pondAdults(pond);
      list.push({ id: 'eggs', label: '放鱼卵 / 买卵', kind: 'primary', x: 0, y: 0, w: 0, h: 0 });
      list.push({ id: 'sell', label: '卖成鱼 (' + adults + ')', disabled: adults <= 0, x: 0, y: 0, w: 0, h: 0 });
      list.push({ id: 'ice', label: '送餐厅 (' + adults + ')', disabled: adults <= 0, x: 0, y: 0, w: 0, h: 0 });
      const lvl = Math.max(1, num(pond.level, 1));
      if (lvl >= MAX_POND_LEVEL) {
        list.push({ id: 'upgrade', label: '池塘满级', kind: 'ghost', disabled: true, x: 0, y: 0, w: 0, h: 0 });
      } else {
        const uc = pondUpgradeCost(sel.fish, lvl);
        list.push({ id: 'upgrade', label: '扩建 Lv.' + (lvl + 1) + ' · ' + fmt(uc), disabled: num(s.cash, 0) < uc, x: 0, y: 0, w: 0, h: 0 });
      }
      return list;
    }

    const plot = plotAt(s, sel.kelp);
    const info = plotInfo(plot);
    if (!plot) {
      list.push({ id: 'noop', label: '地块数据缺失', kind: 'ghost', disabled: true, x: 0, y: 0, w: 0, h: 0 });
    } else if (!info) {
      list.push({ id: 'plant', label: '播种', kind: 'primary', x: 0, y: 0, w: 0, h: 0 });
    } else if (info.mature) {
      list.push({ id: 'cropHarvest', label: '收获 ' + info.name, kind: 'primary', x: 0, y: 0, w: 0, h: 0 });
      list.push({ id: 'cropClear', label: '铲除', kind: 'danger', x: 0, y: 0, w: 0, h: 0 });
    } else {
      list.push({ id: 'cropWait', label: '生长中 ' + info.stage + '/' + info.days + ' 天', kind: 'ghost', disabled: true, x: 0, y: 0, w: 0, h: 0 });
      list.push({ id: 'cropClear', label: '铲除', kind: 'danger', x: 0, y: 0, w: 0, h: 0 });
    }
    return list;
  }

  function buildPickerLayout(s: GameState | null): PickerLayout {
    const rows = picker === 'egg' ? eggPickerRows(s) : seedPickerRows(s);
    const rowH = clamp(Math.floor((H - 220) / Math.max(1, rows.length)), 34, 58);
    const panelW = 800;
    const panelH = 106 + Math.max(1, rows.length) * rowH + 26;
    const panelX = (W - panelW) / 2;
    const panelY = clamp(Math.round((H - panelH) / 2), 44, Math.max(44, H - panelH - 24));
    const P: PickerLayout = {
      rect: { x: panelX, y: panelY, w: panelW, h: panelH },
      close: { x: panelX + panelW - 24 - 96, y: panelY + 18, w: 96, h: 36, label: '关闭', kind: 'ghost', id: 'close' },
      rows: [],
    };
    const bh = Math.max(26, Math.min(36, rowH - 12));
    for (let idx = 0; idx < rows.length; idx++) {
      const ry = panelY + 96 + idx * rowH;
      const by = ry + Math.round((rowH - 8 - bh) / 2);
      const row: PickerRow = {
        data: rows[idx],
        x: panelX + 24, y: ry, w: panelW - 48, h: rowH - 8,
      };
      if (picker === 'egg') {
        row.place = { id: 'place', x: panelX + panelW - 24 - 116 - 10 - 140, y: by, w: 140, h: bh, label: '放入', kind: 'normal' };
        row.buy = { id: 'buy', x: panelX + panelW - 24 - 116, y: by, w: 116, h: bh, label: '购买', kind: 'primary' };
      } else {
        row.place = { id: 'place', x: panelX + panelW - 24 - 140, y: by, w: 140, h: bh, label: '播种', kind: 'primary' };
      }
      P.rows.push(row);
    }
    return P;
  }

  function eggPickerRows(s: GameState | null): PickerRowData[] {
    const out: PickerRowData[] = [];
    const fishTable = D().fish;
    if (!fishTable || typeof fishTable !== 'object') return out;
    const ids = Object.keys(fishTable).filter(id => fishFitsPond(id, sel.fish));
    ids.sort((a, b) => fishPrice(a) - fishPrice(b));
    for (const id of ids) {
      const owned = Math.max(0, num(s && s.fishEggs && s.fishEggs[id], 0));
      out.push({
        id, kind: 'egg',
        name: fishName(id),
        zone: (fishDef(id) || { zone: undefined }).zone || pondDepth(sel.fish),
        price: fishPrice(id),
        owned,
        cost: eggCost(id),
        detail: '持有鱼卵 ' + owned + ' 枚 · 成鱼售价 ' + fmt(fishPrice(id)) + ' 円',
      });
    }
    return out;
  }

  function seedPickerRows(s: GameState | null): PickerRowData[] {
    const out: PickerRowData[] = [];
    for (const c of cropsTable()) {
      if (!c || !c.id) continue;
      const days = Math.max(1, Math.round(num(c.days, 1)));
      const price = Math.max(0, num(c.price, 0));
      out.push({
        id: c.id, kind: 'seed',
        name: c.name || c.id,
        days,
        price,
        cost: seedCost(c.id),
        detail: '种子 ' + fmt(seedCost(c.id)) + ' 円 · ' + days + ' 天成熟 · 收获 ' + fmt(price) + ' 円',
      });
    }
    return out;
  }

  function pickerTitle() {
    if (picker === 'egg') return '选择鱼卵 · 池塘 ' + (sel.fish + 1) + '（' + zoneName(pondDepth(sel.fish)) + '）';
    return '选择作物 · 地块 ' + (sel.kelp + 1);
  }

  function pickerHint() {
    if (picker === 'egg') return '鱼卵放入后隔天长成成鱼；同种两条成鱼每天繁殖。没有鱼卵可以直接购买。';
    return '播种后按天数跨天生长，成熟后收获现金并附赠材料。';
  }

  /* =====================================================================
   * [D-END]
   * ===================================================================== */

  /* =====================================================================
   * [E] 渲染
   * ===================================================================== */

  function render(ctx: CanvasRenderingContext2D) {
    if (!ctx) return;
    const s = resolveS() || S;
    if (mode === 'land') {
      /* land 俯视斜面：一屏整场、相机恒 0，世界坐标即屏幕坐标（#95/#96）。 */
      drawLandScene(ctx, s);
      drawFx(ctx);
      drawFlyers(ctx);
      const Ll = buildLayout();
      drawLandInfo(ctx, s, Ll);
      drawInteractHint(ctx, s);
      if (Ll.panel) drawPanel(ctx, s, Ll.panel);
      if (Ll.picker) drawPicker(ctx, s, Ll.picker);
      return;
    }
    /* 世界层统一平移：背景、池塘/地块、fx、飞包起点都在世界坐标里画，
     * 只有镜头这一处偏移；顶栏、面板、浮层在 restore 后按屏幕坐标画。 */
    ctx.save();
    ctx.translate(-Math.round(camera.x), 0);
    drawWorldBackdrop(ctx, s);
    drawWorldSortedFarm(ctx, s);
    drawFx(ctx);
    drawFlyers(ctx);
    ctx.restore();

    const L = buildLayout();
    drawSceneInfoStrip(ctx, s, L);
    drawInteractHint(ctx, s);
    if (L.panel) drawPanel(ctx, s, L.panel);
    if (L.picker) drawPicker(ctx, s, L.picker);
  }

  /* 世界背景三维层（scene:farm_backdrop_fish/kelp，fixedFrame 1280×720）：
   * 模型 x∈[-4.8,4.8]↔屏幕 x 0..1280、y∈[-2.7,2.7]↔y 720..0，
   * 草地起 y=470、路肩 514..521、路面 514..659 与行走带 520..645 同带对齐。
   * 背景位图是屏幕窗大小，世界平移后按 camera.x 补位绘制同一张图，
   * 即远景不随镜头漂移（fixedFrame 的既有口径），底座/路纹是模型内带、无需 2D 叠加。
   * 取不到帧时回落下方的手绘全套（天空/山/栅栏/地面/路径/浮尘）。 */
  function drawWorldBackdrop3D(ctx: CanvasRenderingContext2D): boolean {
    const key = mode === 'fish' ? 'scene:farm_backdrop_fish' : 'scene:farm_backdrop_kelp';
    const cv = modelFrameOrNull(key, W, H);
    if (!cv) return false;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    drawModelRect(ctx, cv, camera.x, 0, W, H);
    ctx.restore();
    return true;
  }

  /* 世界背景（世界坐标，略带横向视差的远景层用 camera.x 的分数倍错位）：
   * 天空渐变与单向飘云 → 远山/栅栏剪影带 → 木牌 → 地面与路径条纹 → 浮尘。
   * 暖色调与据点一致；天空按「屏幕可见窗」画满，地面按世界宽铺满。 */
  /* 三维场景件取帧（与港口/整屏背景同口径）：模型直渲染优先，失败回退手绘。
   * 水箱三深度三键由 pondDepth 决定，干缸由 unlocked 决定（见 drawPondModel），
   * 背景 fixedFrame 两模式各一键由 mode 决定。 */
  function modelFrameOrNull(key: string, w: number, h: number): HTMLCanvasElement | null {
    try {
      const cv = deps.model && deps.model.modelFrame ? deps.model.modelFrame(key, w, h, elapsed) : null;
      return cv || null;
    } catch { return null; }
  }
  /* 牌面锚点换算（渲染层同一取景 -> 画布像素）：场景层只消费这里返回的
   * 像素坐标，绝不自己算分数。此前手写分数漏掉了取景边距，文字会
   * 系统性偏上；锚点不可用时返回 null，调用方回落手绘牌面。 */
  function modelAnchorPx(key: string, w: number, h: number, anchorName: string): { cx: number; cy: number; w?: number; h?: number } | null {
    try {
      const port = deps.model as unknown as { modelAnchorPx?: (k: string, n: string, w: number, h: number) => { cx: number; cy: number; w?: number; h?: number } | null } | null;
      return port && typeof port.modelAnchorPx === 'function' ? port.modelAnchorPx(key, anchorName, w, h) : null;
    } catch { return null; }
  }
  function drawModelRect(ctx: CanvasRenderingContext2D, cv: HTMLCanvasElement, x: number, y: number, w: number, h: number): boolean {
    try {
      const drew = !!(deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, cv, 0, 0, cv.width, cv.height, Math.round(x), Math.round(y), Math.round(w), Math.round(h)));
      if (!drew) ctx.drawImage(cv, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
      return true;
    } catch { return false; }
  }

  /* 按远景区段平铺同一张带状模型帧。运行时渲染会按包围盒宽度把模型
   * 内容填满目标画布，所以这里保持目标宽高比与模型世界的实际宽高比
   * 一致：远山和栅栏的模型宽 10.6、高约 0.9，按 1413×120 的目标区绘制。
   * 因为世界相机已经把画布平移到世界坐标，而远景区段还要乘以视差因子，
   * 每张图的左缘由 camera.x 与视差因子共同决定。这样镜头横移时山和栅栏
   * 只移动一部分，模型仍保持原来的世界坐标。 */
  function drawTiledBackdropModel(
    ctx: CanvasRenderingContext2D,
    key: string,
    top: number,
    height: number,
    parallax: number,
    renderW: number,
    renderH: number,
  ): boolean {
    const tileW = renderW;
    const viewLeft = camera.x * parallax;
    const viewRight = viewLeft + W;
    const first = Math.floor(viewLeft / tileW) * tileW;
    let cv: HTMLCanvasElement | null = null;
    try {
      cv = deps.model && deps.model.modelFrame ? deps.model.modelFrame(key, renderW, renderH, 0) : null;
    } catch { cv = null; }
    if (!cv) return false;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let x = first; x < viewRight; x += tileW) {
      if (!drawModelRect(ctx, cv, x, top, tileW, height)) {
        ctx.restore();
        return false;
      }
    }
    ctx.restore();
    return true;
  }

  /* 按整个世界宽度平铺路面草坪。路面模型的世界尺寸约为 10.6×2.25，
   * 所以以 1413×300 的目标区渲染，再从世界左端开始覆盖到 2400px 或
   * 2500px。模型顶缘应落在屏幕 y=359，也就是全景模型中草带顶缘的位置；
   * 这样行走带和旧地面仍然逐像素对齐。 */
  function drawWorldGroundModel(ctx: CanvasRenderingContext2D): boolean {
    const key = mode === 'fish' ? 'scene:farm_ground' : 'scene:farm_ground_kelp';
    const tileW = 1413;
    const tileH = 361;
    const top = H - tileH;
    let cv: HTMLCanvasElement | null = null;
    try {
      cv = deps.model && deps.model.modelFrame ? deps.model.modelFrame(key, tileW, tileH, 0) : null;
    } catch { cv = null; }
    if (!cv) return false;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let x = -tileW; x < worldW() + tileW; x += tileW) {
      if (!drawModelRect(ctx, cv, x, top, tileW, tileH)) {
        ctx.restore();
        return false;
      }
    }
    ctx.restore();
    return true;
  }

  /* 2D 兜底天空的单向飘云：与三维背景云（farm-backdrop.ts）同一口径向左漂移、
   * 绕屏宽轮播，不左右摇摆；形状为上下两排圆叠出的积云（下排冷灰作阴影面、
   * 上排纯白），峰略偏右。云层视差 0.35：屏上位置 = 相位 - 速度·时间 -
   * camera.x·(1-0.35)，再按 tile 宽取模绕回，绘在世界坐标里即自动跟镜头错层。
   * 位置完全由 elapsed 与相位常数确定性算出，不写游戏状态。 */
  const SKY_CLOUDS: Array<[number, number, number, number]> = [ // [相位, y, 体量, 速度 px/s]
    [90, 96, 1.12, 17],
    [430, 152, 0.78, 12],
    [770, 72, 0.68, 21],
    [1090, 130, 0.98, 15],
    [1390, 98, 0.88, 19],
    [340, 198, 0.6, 11],
  ];
  const CLOUD_PUFFS: Array<[number, number, number]> = [ // [dx, dy, r]，相对团心，按体量缩放
    [-32, 7, 19], [-11, 0, 26], [12, 2, 24], [31, 8, 16], // 底排
    [-19, -9, 18], [1, -14, 22], [19, -8, 15], [4, -24, 13], // 中顶排（峰在右上）
  ];
  function drawPuffCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
    ctx.fillStyle = 'rgba(178,206,228,0.5)';
    for (const [dx, dy, r] of CLOUD_PUFFS) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + (dy + 7) * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [dx, dy, r] of CLOUD_PUFFS) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawWorldBackdrop(ctx: CanvasRenderingContext2D, s: GameState | null) {
    const cx = camera.x;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#7fb6c9');
    g.addColorStop(0.45, '#a8c8b8');
    g.addColorStop(0.68, '#c9b98a');
    g.addColorStop(1, '#8a7a52');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 40, 0, W + 80, H);

    /* 单向飘云：画在所有远景之前，云底会被山脊盖住，符合远近层次 */
    const cloudTile = W + 420;
    for (const [phase, cy, cs, spd] of SKY_CLOUDS) {
      const sx = (((phase - elapsed * spd - cx * 0.65) % cloudTile) + cloudTile) % cloudTile - 210;
      drawPuffCloud(ctx, cx + sx, cy, cs);
    }

    /* 远山与栅栏优先使用独立带状模型。远山按 0.6 倍视差平铺，栅栏按
     * 0.2 倍视差平铺；任一份模型不可用时，下面保留原来的画布剪影。 */
    const hillsDrawn = drawTiledBackdropModel(ctx, 'scene:farm_hills', 240, 120, 0.6, 1413, 120);
    if (!hillsDrawn) {
      ctx.save();
      ctx.fillStyle = 'rgba(70,100,95,0.55)';
      ctx.beginPath();
      ctx.moveTo(cx - 40, 330);
      for (let x = -40; x <= W + 40; x += 80) {
        const wx = x + cx * 0.6;
        const peak = 300 - ((Math.floor(wx / 80) % 3) * 18) - ((x % 160) < 80 ? 0 : 14);
        ctx.lineTo(cx + x, peak);
        ctx.lineTo(cx + x + 40, 318);
      }
      ctx.lineTo(cx + W + 40, 360);
      ctx.lineTo(cx - 40, 360);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    const fenceDrawn = drawTiledBackdropModel(ctx, 'scene:farm_fence', 320, 40, 0.2, 1413, 40);
    if (!fenceDrawn) {
      ctx.save();
      ctx.fillStyle = 'rgba(90,70,45,0.75)';
      ctx.fillRect(cx - 40, 344, W + 80, 10);
      for (let x = Math.floor((cx - 40) / 46) * 46; x < cx + W + 40; x += 46) {
        ctx.fillRect(x + cx * 0.2 % 46, 330, 7, 26);
      }
      ctx.restore();
    }

    drawSceneSign(ctx);

    /* 路面与草坪优先使用独立模型，并按整个世界宽度平铺。模型不可用时
     * 保留原来的纯色带和周期短划，所以 WebGL 不可用时画面仍能完整显示。 */
    if (!drawWorldGroundModel(ctx)) {
      ctx.fillStyle = '#6d8a52';
      ctx.fillRect(-40, 470, worldW() + 80, H - 470);
      ctx.fillStyle = '#9a8a68';
      ctx.fillRect(-40, WALK_TOP - 6, worldW() + 80, WALK_BOTTOM - WALK_TOP + 26);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let x = 0; x < worldW(); x += 96) ctx.fillRect(x, WALK_TOP + 26, 72, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(-40, WALK_BOTTOM + 14, worldW() + 80, 4);
      for (let x = 40; x < worldW(); x += 137) {
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(x, WALK_TOP - 4, 26, 5);
      }
    }

    /* 浮尘：世界坐标低频粒子，位置由 elapsed 确定性滚动，不写状态 */
    ctx.fillStyle = 'rgba(255,244,200,0.35)';
    for (let i = 0; i < 26; i++) {
      const px = ((i * 173 + elapsed * 8 * (1 + (i % 3))) % Math.max(1, worldW())); // 连续滚动（平均速度不变），原 floor 量化成 1–3px 的 8Hz 阶跃
      const py = 120 + ((i * 97) % 380);
      ctx.beginPath();
      ctx.arc(px, py + Math.sin(elapsed * 0.7 + i) * 6, 1.6 + (i % 3) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSceneSign(ctx: CanvasRenderingContext2D) {
    /* 场景木牌（模型 scene:farm_sign，模型 1.9×2.0、原点包围盒中心）：
     * 牌面中心由模型锚点 signBoard 给出（建模文件导出、规格透传），经
     * 渲染层按实际取景换算到画布像素后叠字。取景会留边距，所以绝不
     * 能把模型坐标分数直接乘画布尺寸——那正是此前文字偏上牌顶的根因。
     * 世界摆法与旧 2D 牌同位：牌宽取 156px（模型宽 1.9 单位），高按同宽
     * 等比 164px；柱脚落在行走带外不挡路，鱼场牌左移到入口空地避开
     * 第一口塘左缘（cx=300，左缘 140）。取不到模型帧或锚点时回落手绘。 */
    const label = mode === 'fish' ? '养鱼场' : '海藻田';
    const x = mode === 'fish' ? 96 : 150;
    const cv = modelFrameOrNull('scene:farm_sign', 156, 164);
    if (cv) {
      const w = 156, h = 164;
      const left = x - w / 2, bottom = mode === 'fish' ? 470 : 500;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      drawModelRect(ctx, cv, left, bottom - h, w, h);
      const locked = modelAnchorPx('scene:farm_sign', w, h, 'signBoard');
      const anchor = locked || { cx: w / 2, cy: h * 0.285 };
      drawText(ctx, label, left + anchor.cx, bottom - h + anchor.cy, 24, '#5d4326', 'center');
      ctx.restore();
      return;
    }
    const postTop = 330, postBot = mode === 'fish' ? 470 : 500;
    ctx.fillStyle = '#6b4e33';
    ctx.fillRect(x - 6, postTop, 12, postBot - postTop);
    ctx.fillStyle = '#7d5c3d';
    fillRound(ctx, x - 78, postTop - 8, 156, 52, 8, '#7d5c3d');
    strokeRound(ctx, x - 78, postTop - 8, 156, 52, 8, '#54402a', 3);
    drawText(ctx, label, x, postTop + 20, 24, '#ffe9b8', 'center');
    ctx.fillStyle = '#3d2c1c';
    ctx.beginPath(); ctx.arc(x - 62, postTop + 8, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 62, postTop + 8, 3, 0, Math.PI * 2); ctx.fill();
  }

  /* 戴夫（walk/stand 走统一管道，脚锚）：输入只分走/站两态，
   *  moving 由速度模长判定（与 village 的帧差判定同效：抵墙停速即站定）。 */
  function drawPlayer(ctx: CanvasRenderingContext2D) {
    const p = player;
    if (!p) return;
    const s = depthScale(p.y);
    const spd = Math.hypot(p.vx || 0, p.vy || 0);
    /* moving 迟滞（存 _mv）：已移动时 spd>4 仍为移动，否则需 spd>12 才进入，
     * 避免起停临界帧在 walk/stand 间抖动；_mv 只在绘制处读写，不进存档。 */
    p._mv = p._mv ? spd > 4 : spd > 12;
    const moving = !!p._mv;
    const pose = moving ? 'walk' : 'stand';
    const tSec = moving ? p.walk : elapsed; // walk 已按真实位移与新步态标定累积（见 update），用 animT 会让慢走与快走同频、起步滑步
    const AC = deps.actors;
    if (AC && typeof AC.drawCharacter === 'function') {
      try {
        AC.drawCharacter(ctx, 'dave', pose, {
          x: p.x, y: p.y + 4, w: Math.round(120 * s), h: Math.round(160 * s),
          anchor: 'feet', flip: p.facing > 0, tSec: tSec, transition: true, shadow: true,
        });
        return;
      } catch (e) { /* Actors 异常时留白，不用色块小人掩盖故障（与 village 同口径） */ }
    }
  }

  /* 最近目标的交互提示（屏幕坐标，挂在目标头顶上方，跟随镜头一起飘） */
  function drawInteractHint(ctx: CanvasRenderingContext2D, s: GameState | null) {
    if (panelOpen || picker || nearIdx < 0 || !player) return;
    const c = targetCenter(nearIdx);
    const sx = Math.round(c.x - camera.x);
    if (sx < -260 || sx > W + 260) return;
    const label = mode === 'fish' ? '按 E 管理池塘' : '按 E 管理地块';
    const topY = mode === 'land' ? Math.round(c.y - 96) : (mode === 'fish' ? (TANK_BOTTOM - TANK_H - 58) : (BED_Y - 64));
    const w = Math.round(textWidth(label, 15)) + 28;
    const bob = Math.round(Math.sin(elapsed * 2.2) * 3);
    fillRound(ctx, sx - w / 2, topY + bob, w, 32, 10, 'rgba(8,25,38,0.88)');
    strokeRound(ctx, sx - w / 2, topY + bob, w, 32, 10, '#ffd166', 2);
    drawText(ctx, label, sx, topY + bob + 16, 15, '#ffe9b8', 'center');
  }

  /* #84-#86 粒子层：粒子坐标已是世界坐标（fxBurst/spawnScatter 的调用点
   * 都传入 pondCenter/plotCenter 的世界中心），当前 translate(-camera.x)
   * 的画布变换下直接画即与水箱/床面对齐，不再逐粒减镜头。 */
  function drawFx(ctx: CanvasRenderingContext2D) {
    for (const p of fx) {
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* #85 收获飞包：0–0.25s 拔起放大（从地块中心长出），随后沿弧线飞向
   * 左上背包区（顶栏现金处附近）并缩小消失。计数弹跳在 drawTopBar 读取
   * flyers 存在期间做（见 drawTopBar），残影不回写任何库存。
   * flyers 仍是世界坐标起点（x0/y0 来自 plotCenter），本函数在世界层变换下
   * 执行：起飞段贴着床面收割点，飞包轨迹的终点是顶栏现金处——世界层里
   * 现金锚点随镜头行走不固定，故终点取「当前镜头左上方的现金位」，
   * 即 camera.x+330，与旧版屏幕坐标 (330,44) 的视觉落点完全一致。 */
  function drawFlyers(ctx: CanvasRenderingContext2D) {
    for (const f of flyers) {
      const k = clamp(f.age / f.life, 0, 1);
      const lift = k < 0.33 ? (k / 0.33) : 1;
      const sx = f.x0;
      const sy = f.y0 - lift * 26;
      const tx = camera.x + 330, ty = 44;
      const ease = 1 - Math.pow(1 - Math.max(0, (k - 0.33) / 0.67), 2);
      const arcY = -Math.sin(ease * Math.PI) * 60;
      const px = sx + (tx - sx) * ease;
      const py = sy + (ty - sy) * ease + arcY;
      const sz = (28 + lift * 22) * (k > 0.8 ? Math.max(0.2, 1 - (k - 0.8) / 0.2 * 0.8) : 1);
      ctx.save();
      ctx.globalAlpha = 1 - k * 0.25;
      if (f.icon && drawSprite(ctx, f.icon, px, py, Math.round(sz), Math.round(sz), false)) {
        ctx.restore();
        continue;
      }
      ctx.fillStyle = f.color;
      ctx.fillRect(Math.round(px - sz / 2), Math.round(py - sz / 2), Math.round(sz), Math.round(sz));
      ctx.restore();
    }
  }

  /* 场景内信息系（#287/#475）：鱼场与海藻不再常驻整条屏顶栏。标题、天数、
   * 现金与鱼卵库存缩进左上角小牌，模式切换/一键收获/返回降为小钮贴边，
   * 容量与进度仍挂在塘与床的场景件上（Nutrient 木牌逻辑不动）。 */
  function drawSceneInfoStrip(ctx: CanvasRenderingContext2D, s: GameState | null, L: FarmLayout) {
    const counting = flyers.length > 0;
    const pop = counting ? 1 + Math.sin(clamp((flyers[0] ? flyers[0].age : 0) / 1.05, 0, 1) * Math.PI) * 0.18 : 1;
    const title = mode === 'fish' ? '🐟 养鱼场' : '🌿 海藻田';
    fillRound(ctx, 16, 14, 330, 56, 10, 'rgba(8,25,38,0.82)');
    drawText(ctx, title, 32, 42, 22, '#ffcf5c');
    const cash = s ? fmt(s.cash) : '0';
    ctx.save();
    if (counting) { ctx.translate(190, 42); ctx.scale(pop, pop); ctx.translate(-190, -42); }
    drawText(ctx, '第 ' + (s ? Math.round(num(s.day, 1)) : 1) + ' 天 · ' + cash + ' 円', 190, 42, 17, '#dceef7');
    ctx.restore();
    if (s && s.farm) drawText(ctx, '鱼卵 ' + eggStock(s), 32, 88, 14, '#9fd3e8');
    drawButton(ctx, L.switchMode);
    drawButton(ctx, L.harvestAll);
    drawButton(ctx, L.back);
  }

  /* land 场景内信息牌（#287/#290）：中央大木牌写总名，左上角小牌同款缩入，
   * 不再有屏顶整条栏；模式钮只在鱼场/海藻两态间保留小钮贴边。 */
  function drawLandInfo(ctx: CanvasRenderingContext2D, s: GameState | null, L: FarmLayout) {
    fillRound(ctx, 16, 14, 250, 52, 10, 'rgba(58,38,20,0.88)');
    strokeRound(ctx, 16, 14, 250, 52, 10, '#54402a', 2);
    drawText(ctx, '🌾 农场院落', 34, 40, 20, '#ffe9b8');
    const cash = s ? fmt(s.cash) : '0';
    drawText(ctx, '第 ' + (s ? Math.round(num(s.day, 1)) : 1) + ' 天 · ' + cash + ' 円', 34, 82, 14, '#f3d9a8');
    /* 中央大木牌（#290）：上方中央构图锚，写总名。 */
    const bw = 420, bh = 54, bx = W / 2 - bw / 2, by = 58;
    ctx.fillStyle = '#5d4630'; ctx.fillRect(W / 2 - 90, by + bh, 14, 42); ctx.fillRect(W / 2 + 76, by + bh, 14, 42);
    fillRound(ctx, bx, by, bw, bh, 8, '#7d5c3d');
    strokeRound(ctx, bx, by, bw, bh, 8, '#54402a', 3);
    drawText(ctx, '农 场 院 落', W / 2, by + bh / 2, 26, '#ffe9b8', 'center');
    drawButton(ctx, L.switchMode);
    drawButton(ctx, L.harvestAll);
    drawButton(ctx, L.back);
  }

  /* ---- land 陆地院落绘制（俯视斜面准等距，#95-#98/#284-#292/#477/#483） ---- */
  function landPoly(ctx: CanvasRenderingContext2D, pts: Array<{ x: number; y: number }>) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }
  function landIsoRect(ctx: CanvasRenderingContext2D, u0: number, v0: number, u1: number, v1: number) {
    landPoly(ctx, [landIso(u0, v0), landIso(u1, v0), landIso(u1, v1), landIso(u0, v1)]);
  }
  function drawLandScene(ctx: CanvasRenderingContext2D, s: GameState | null) {
    /* 天空与远景：石壁台地、椰树群、围石（#291）。 */
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#8fc3d4'); g.addColorStop(0.35, '#bcd8c2'); g.addColorStop(0.6, '#d9c48f'); g.addColorStop(1, '#b39a66');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#7a6a58';
    ctx.beginPath();
    ctx.moveTo(0, 150); ctx.lineTo(240, 96); ctx.lineTo(520, 128); ctx.lineTo(820, 84); ctx.lineTo(1080, 118); ctx.lineTo(W, 92);
    ctx.lineTo(W, 196); ctx.lineTo(0, 196); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.15)';
    for (const lx of [180, 420, 760, 1040]) ctx.fillRect(lx, 96, 26, 100);
    for (const px of [120, 330, 620, 940, 1160]) {
      const sway = Math.sin(elapsed * 0.9 + px * 0.01) * 3;
      ctx.strokeStyle = '#6b4e33'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.moveTo(px, 190); ctx.quadraticCurveTo(px + sway, 120, px + sway * 1.6, 74); ctx.stroke();
      ctx.fillStyle = '#2e6b34';
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 + elapsed * 0.02;
        ctx.beginPath();
        ctx.ellipse(px + sway * 1.6 + Math.cos(a) * 22, 70 + Math.sin(a) * 8, 24, 9, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    /* 黄褐土面（#288）：菱形院落面四向放样，边缘沉一层深色土沿。 */
    landIsoRect(ctx, -1.2, -1.2, LAND_U_MAX + 1.2, LAND_V_MAX + 1.2);
    ctx.fillStyle = '#8a6f47'; ctx.fill();
    landIsoRect(ctx, -0.8, -0.8, LAND_U_MAX + 0.8, LAND_V_MAX + 0.8);
    ctx.fillStyle = '#b08d57'; ctx.fill();
    /* 周圈绿草带：沿院落四边菱形环带。 */
    ctx.fillStyle = '#5d8a46';
    const ring: Array<[number, number, number, number]> = [
      [-1.2, -1.2, LAND_U_MAX + 1.2, -0.35], [-1.2, LAND_V_MAX + 0.35, LAND_U_MAX + 1.2, LAND_V_MAX + 1.2],
      [-1.2, -0.35, -0.35, LAND_V_MAX + 0.35], [LAND_U_MAX + 0.35, -0.35, LAND_U_MAX + 1.2, LAND_V_MAX + 0.35],
    ];
    for (const [u0, v0, u1, v1] of ring) { landIsoRect(ctx, u0, v0, u1, v1); ctx.fill(); }
    /* 灌溉水渠网（#292）：沿畦阵缝隙的青绿细带。 */
    ctx.fillStyle = 'rgba(62,107,99,0.85)';
    for (const gu of [4.7, 7.3]) { landIsoRect(ctx, gu, 0.6, gu + 0.25, 7.0); ctx.fill(); }
    for (const gv of [3.15, 5.4]) { landIsoRect(ctx, 4.9, gv, 9.7, gv + 0.25); ctx.fill(); }

    /* 四类地块（#97）：菱形面 + 土沿，地表纯色分区（#98）。 */
    for (let i = 0; i < PLOT_COUNT; i++) {
      const lay = LAND_PLOTS[i];
      if (!lay) continue;
      const plot = plotAt(s, i);
      const info = plotInfo(plot);
      const kind = landPlotKind(plot, i);
      const surf = LAND_SURFACE[kind];
      landIsoRect(ctx, lay.u0, lay.v0, lay.u1, lay.v1);
      ctx.fillStyle = surf.edge; ctx.fill();
      ctx.save(); ctx.translate(0, -6);
      landIsoRect(ctx, lay.u0 + 0.08, lay.v0 + 0.08, lay.u1 - 0.08, lay.v1 - 0.08);
      ctx.fillStyle = surf.top; ctx.fill();
      ctx.restore();
      if (info) {
        ctx.strokeStyle = surf.line; ctx.lineWidth = 2;
        for (let k = 1; k <= 3; k++) {
          const t = k / 4;
          landIsoRect(ctx, lay.u0 + (lay.u1 - lay.u0) * t - 0.05, lay.v0, lay.u0 + (lay.u1 - lay.u0) * t + 0.05, lay.v1);
          ctx.stroke();
        }
      }
      /* 满床密排同类株（#98）：按地块栅格等距排布三列两行，株高随生长比例。 */
      if (info) {
        for (let c = 0; c < 3; c++) for (let r = 0; r < 2; r++) {
          const u = lay.u0 + (lay.u1 - lay.u0) * (0.25 + c * 0.25);
          const v = lay.v0 + (lay.v1 - lay.v0) * (0.32 + r * 0.36);
          const p = landIso(u, v);
          const size = info.ratio < 0.34 ? 20 : (info.ratio < 0.7 ? 32 : 44);
          if (kind === 'paddy') {
            ctx.fillStyle = '#e8c85a';
            for (let b2 = 0; b2 < 3; b2++) ctx.fillRect(p.x - 3 + b2 * 3, p.y - size, 2, size);
            ctx.beginPath(); ctx.arc(p.x, p.y - size - 2, 4, 0, Math.PI * 2); ctx.fill();
          } else {
            drawCropModel(ctx, Math.round(p.x), Math.round(p.y), info.cropId, info.ratio, kelpPainter(ctx));
          }
        }
      } else {
        const c = landPlotCenter(i);
        drawText(ctx, kind === 'paddy' ? '水田空地' : '空地', c.x, c.y, 14, 'rgba(255,255,255,0.75)', 'center');
      }
      /* Nutrient 悬挂木牌按地块挂边（#287）。 */
      const nc = landIso(lay.u0 + 0.4, lay.v0 - 0.15);
      drawNutrientSign(ctx, nc.x, nc.y - 26, landPlotNutrient(plot, i), 104);
    }

    drawLandChickenCoop(ctx);   // #284
    drawLandSprinkler(ctx);     // #285
    drawLandWaterWheel(ctx);    // #97 水车在水田边
    drawLandScatter(ctx);       // #289 警示牌/水桶/稻草堆
    drawLandNPC(ctx);           // #286 两名蹲姿劳作 NPC
    /* 玩家俯视背面（#483）：深度恒定无伪缩放（#477），以等距坐标落点绘制。 */
    if (player) checkLandSel(ctx);
    drawPlayerLand(ctx);
  }
  function checkLandSel(ctx: CanvasRenderingContext2D) {
    if (!panelOpen) return;
    const i = sel.kelp;
    const lay = LAND_PLOTS[i];
    if (!lay) return;
    landIsoRect(ctx, lay.u0 - 0.1, lay.v0 - 0.1, lay.u1 + 0.1, lay.v1 + 0.1);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
  }
  function drawLandChickenCoop(ctx: CanvasRenderingContext2D) {
    const base = landIso(8.6, 0.6);
    ctx.fillStyle = '#6b4e33'; ctx.fillRect(base.x - 44, base.y - 34, 88, 44);
    ctx.fillStyle = '#c0564d';
    ctx.beginPath(); ctx.moveTo(base.x - 54, base.y - 34); ctx.lineTo(base.x, base.y - 62); ctx.lineTo(base.x + 54, base.y - 34); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(220,240,245,0.7)'; ctx.lineWidth = 1;
    for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(base.x - 40 + k * 20, base.y - 34); ctx.lineTo(base.x - 40 + k * 20, base.y + 8); ctx.stroke(); }
    const cols = ['#ffffff', '#c0392b', '#2b2b2b'];
    for (let i = 0; i < 11; i++) {
      const u = 7.6 + ((i * 37) % 22) / 10, v = 0.9 + ((i * 53) % 16) / 10;
      const p = landIso(u, v);
      const bob = Math.abs(Math.sin(elapsed * 3 + i * 1.7)) * 3;
      ctx.fillStyle = cols[i % 3];
      ctx.beginPath(); ctx.ellipse(p.x, p.y - 6 - bob, 7, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(p.x - 2, p.y - 2 - bob, 4, 4);
      ctx.fillStyle = '#e8a13c'; ctx.fillRect(p.x + 5, p.y - 6 - bob, 4, 2);
    }
  }
  function drawLandSprinkler(ctx: CanvasRenderingContext2D) {
    const c = landIso(6.3, 5.0);
    const ang = elapsed * 0.9;
    ctx.strokeStyle = 'rgba(220,245,255,0.75)'; ctx.lineWidth = 2;
    for (let k = 0; k < 14; k++) {
      const a = ang + (k - 7) * 0.07;
      const len = 52 + Math.sin(elapsed * 2 + k) * 4;
      ctx.beginPath();
      ctx.moveTo(c.x, c.y - 6);
      ctx.lineTo(c.x + Math.cos(a) * len, c.y - 6 + Math.sin(a) * len * 0.35);
      ctx.stroke();
    }
    ctx.fillStyle = '#3a4a55'; ctx.fillRect(c.x - 4, c.y - 14, 8, 14);
    ctx.fillStyle = '#8aa0ad'; ctx.fillRect(c.x - 3, c.y - 20, 6, 6);
  }
  function drawLandWaterWheel(ctx: CanvasRenderingContext2D) {
    const c = landIso(0.2, 3.6);
    const rot = elapsed * 0.55;
    ctx.strokeStyle = '#6b4e33'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(c.x, c.y - 16, 18, 0, Math.PI * 2); ctx.stroke();
    for (let k = 0; k < 6; k++) {
      const a = rot + (k / 6) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(c.x, c.y - 16); ctx.lineTo(c.x + Math.cos(a) * 18, c.y - 16 + Math.sin(a) * 18); ctx.stroke();
    }
    ctx.fillStyle = '#54402a'; ctx.fillRect(c.x - 3, c.y - 16, 6, 6);
  }
  function drawLandScatter(ctx: CanvasRenderingContext2D) {
    const spots = [landIso(1.4, 6.4), landIso(4.8, 6.5), landIso(9.5, 6.4), landIso(0.3, 1.2)];
    ctx.fillStyle = '#7d5c3d';
    for (const p of spots) { ctx.beginPath(); ctx.ellipse(p.x, p.y - 4, 12, 6, 0, 0, Math.PI * 2); ctx.fill(); }
    const warn = landIso(4.6, 0.7);
    ctx.fillStyle = '#54402a'; ctx.fillRect(warn.x - 2, warn.y - 22, 4, 22);
    ctx.fillStyle = '#e8c85a'; ctx.beginPath();
    ctx.moveTo(warn.x, warn.y - 34); ctx.lineTo(warn.x + 10, warn.y - 14); ctx.lineTo(warn.x - 10, warn.y - 14); ctx.closePath(); ctx.fill();
    drawText(ctx, '!', warn.x, warn.y - 21, 12, '#3a2c14', 'center');
    for (const p of [landIso(2.8, 6.6), landIso(8.0, 6.6)]) {
      ctx.fillStyle = '#8aa0ad'; ctx.fillRect(p.x - 5, p.y - 14, 10, 14);
      ctx.strokeStyle = '#5d6b74'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y - 20); ctx.lineTo(p.x + 7, p.y - 14); ctx.stroke();
    }
  }
  function drawLandNPC(ctx: CanvasRenderingContext2D) {
    for (const anchor of [{ u: 1.9, v: 4.3 }, { u: 6.2, v: 4.4 }]) {
      const p = landIso(anchor.u, anchor.v);
      const bob = Math.sin(elapsed * 2.1 + anchor.u) > 0.4 ? 3 : 0;
      ctx.fillStyle = '#3a5a8a';
      ctx.fillRect(p.x - 8, p.y - 26 + bob, 16, 26);
      ctx.fillStyle = '#e8b98a';
      ctx.beginPath(); ctx.arc(p.x, p.y - 32 + bob, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#6b4e33'; ctx.fillRect(p.x - 7, p.y - 40 + bob, 14, 6);
      ctx.strokeStyle = '#3a5a8a'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(p.x, p.y - 14 + bob); ctx.lineTo(p.x + 12, p.y - 4 + bob); ctx.stroke();
    }
  }
  function drawPlayerLand(ctx: CanvasRenderingContext2D) {
    const p = player;
    if (!p) return;
    const iso = landIso(landU, landV);
    const spd = Math.hypot(p.vx || 0, p.vy || 0);
    p._mv = p._mv ? spd > 4 : spd > 12;
    const moving = !!p._mv;
    const tSec = moving ? p.walk : elapsed;
    const AC = deps.actors;
    if (AC && typeof AC.drawCharacter === 'function') {
      try {
        AC.drawCharacter(ctx, 'dave', moving ? 'walk' : 'stand', {
          x: Math.round(iso.x), y: Math.round(iso.y) + 2, w: 120, h: 160,
          anchor: 'feet', flip: p.facing > 0, tSec, transition: true, shadow: true,
        });
        return;
      } catch (e) { /* 同 drawPlayer 口径：异常留白 */ }
    }
    /* Actors 不可用时俯视背面色块兜底（头/肩/背包三块读俯视）。 */
    ctx.fillStyle = '#e8b98a'; ctx.beginPath(); ctx.arc(iso.x, iso.y - 34, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3a5a8a'; ctx.fillRect(iso.x - 12, iso.y - 26, 24, 28);
    ctx.fillStyle = '#c0392b'; ctx.fillRect(iso.x - 8, iso.y - 22, 16, 18);
  }

  function drawButton(ctx: CanvasRenderingContext2D, b: ActionBtn | null) {
    if (!b) return;
    const base = b.kind === 'primary' ? '#2f9e5a' : b.kind === 'danger' ? '#c0564d' : b.kind === 'ghost' ? '#1b4f72' : '#2c6e9e';
    fillRound(ctx, b.x, b.y, b.w, b.h, 10, b.disabled ? '#3a4a55' : base);
    if (b.disabled) strokeRound(ctx, b.x, b.y, b.w, b.h, 10, 'rgba(255,255,255,0.12)', 2);
    drawText(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2, 16, b.disabled ? '#8aa0ad' : '#eaf6fc', 'center');
  }

  /* 场景道具三维件（pump/crates/lamp，模型源分别位于 model/farm-parts/pump.ts、crates.ts 与 lamp.ts）：
   * 泵站在第一口塘左侧净空、杂物堆在最后一口塘右侧净空、灯柱两根分立两端，
   * 全部落在行走带后方（底边在 500 附近），图优先；取不到帧整件跳过，不画假块。
   * 灯柱（模型 0.9×2.2，原点包围盒中心、底边即地面点）按 52×127 绘制，海藻态换位置避 8 地块链。
   * 泵站（模型约 1.4×1.5）按 140×150，杂物堆（约 1.7×1.6）按 170×160。 */
  /* 世界层同表排序：水箱（底 500）/泵箱灯（底 500 或 520）/土床（底 590）按各自
   * 脚线，与玩家当前行走纵深同表升序绘制；前景草丛脚线 702 在最后压小腿。
   * 旧版固定 背景→设施→玩家，玩家永远是最后一件，海藻田里会站进土床。 */
  function drawWorldSortedFarm(ctx: CanvasRenderingContext2D, s: GameState | null) {
    const items: Array<{ y: number; draw: () => void }> = [];
    if (mode === 'fish') {
      const n = Math.min(6, farmPondDefs().length);
      for (let i = 0; i < n; i++) {
        const idx = i;
        items.push({ y: TANK_BOTTOM, draw: () => drawOnePond(ctx, s, idx) });
      }
    } else {
      for (let i = 0; i < PLOT_COUNT; i++) {
        const idx = i;
        items.push({ y: BED3D_BOTTOM, draw: () => drawOneKelpBed(ctx, s, idx, kelpPainter(ctx)) });
      }
    }
    const propBottom = mode === 'fish' ? 500 : 520;
    items.push({ y: propBottom, draw: () => drawFarmProps(ctx) });
    if (player) {
      const pl = player;
      items.push({ y: pl.y, draw: () => drawPlayer(ctx) });
    }
    items.push({ y: 702, draw: () => drawFarmForeground(ctx) });
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
  }

  /* 海藻绘制器装配（painter h...见 drawKelpBeds）：排序层逐床调用时每帧装配一次。 */
  function kelpPainter(ctx: CanvasRenderingContext2D): KelpCropPainter {
    return {
      drawSprite: (key, cx, cy, w, h) => drawSprite(ctx, key, cx, cy, w, h, false),
      elapsed,
      pushSparkle: (cx, cy, size) => {
        if (elapsed !== sparkleFrameT) {
          sparkleDt = clamp(elapsed - sparklePrevT, 0, 0.1);
          sparklePrevT = elapsed;
          sparkleFrameT = elapsed;
        }
        if (Math.random() < sparkleDt * 4.8) {
          fx.push({
            x: cx + (Math.random() - 0.5) * size, y: cy - size + Math.random() * 8,
            vx: (Math.random() - 0.5) * 10, vy: -22 - Math.random() * 16,
            grav: -6, life: 0.98 + Math.random() * 0.7,
            color: '#ffe9a8', r: 1.5 + Math.random() * 1.5,
          });
        }
      },
      cropName: (cropId) => {
        const def = cropDef(cropId);
        return def ? (def.name || cropId) : '未知作物';
      },
      cropIcon: (cropId) => {
        const def = cropDef(cropId);
        return def && def.icon ? def.icon : null;
      },
    };
  }

  /* 前景草丛：脚线 702 比行走带下沿 645 还靠前，画在玩家之后，只压小腿下沿，
   * 给画面补上相机前的一层（据点共用同一手法）。确定性相位，不写状态。 */
  function drawFarmForeground(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#2e4a26';
    const start = Math.floor(camera.x / 150) * 150;
    for (let gx = start - 60; gx < camera.x + W + 120; gx += 150) {
      const k = Math.floor(gx / 150);
      const sway = Math.sin(elapsed * 1.3 + k * 1.7) * 3;
      ctx.beginPath();
      ctx.moveTo(gx - 16, 702);
      ctx.quadraticCurveTo(gx - 8 + sway, 672, gx - 14 + sway * 1.6, 656 + (k % 3) * 5);
      ctx.quadraticCurveTo(gx - 2 + sway, 692, gx + 4, 702);
      ctx.moveTo(gx + 2, 702);
      ctx.quadraticCurveTo(gx + 10 + sway, 668, gx + 16 + sway * 1.6, 660 + (k % 4) * 4);
      ctx.quadraticCurveTo(gx + 12 + sway, 694, gx + 18, 702);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawFarmProps(ctx: CanvasRenderingContext2D) {
    const place = (key: string, cx: number, bottom: number, w: number, h: number) => {
      const cv = modelFrameOrNull(key, w, h);
      if (!cv) return;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      drawModelRect(ctx, cv, cx - w / 2, bottom - h, w, h);
      ctx.restore();
    };
    if (mode === 'fish') {
      place('scene:farm_pump', pondCenterX(0) - 260, 500, 140, 150);
      place('scene:farm_crates', pondCenterX(5) + 260, 500, 170, 160);
      place('scene:farm_lamp', 60, 500, 52, 127);
      place('scene:farm_lamp', FISH_WORLD_W - 60, 500, 52, 127);
    } else {
      place('scene:farm_pump', plotCenterX(0) - 240, 520, 140, 150);
      place('scene:farm_crates', plotCenterX(PLOT_COUNT - 1) + 240, 520, 170, 160);
      place('scene:farm_lamp', 80, 520, 52, 127);
      place('scene:farm_lamp', KELP_WORLD_W - 80, 520, 52, 127);
    }
  }

  /* 三维水箱绘制（scene:farm_tank_shallow/mid/deep，模型 3.4×3.0）：
   * 按池塘深度换键、按解锁换干缸/湿缸——但运行时取帧只认键与宽高，
   * 同一键的干缸/湿缸由 Model3D 的静态规格 opts.fixedFrame 决定，locked 无法在运行时切换。
   * 因此干缸走 shallow 键直接渲染（干缸在模型里是另一套不建 stream/bubbles 的形态，
   * 本场景以灰蓝玻璃色手绘覆盖在同一矩形上实现“干缸”阅读：见 drawPondDry），
   * 湿缸按深度键取真帧。二者失败统一回落 drawFishPonds 旧手绘。
   * 名牌板中心与玻璃净空由规格锚点 tankNameplate / tankGlass 给出：
   * 池塘名叠在牌板上，鱼带落在净空内（见 drawPondFish 的卡片框口径）。
   * 注：Model3D 同键只缓存一份根，locked 差异留给离线清单三键覆盖，世界层以回落手绘保证干湿可分。 */
  function drawPondModel(ctx: CanvasRenderingContext2D, i: number, left: number, top: number, locked: boolean): boolean {
    const depth = pondDepth(i);
    const key = 'scene:farm_tank_' + (depth === 'mid' || depth === 'deep' ? depth : 'shallow');
    const cv = modelFrameOrNull(key, TANK_W, TANK_H);
    if (!cv) return false;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (locked) {
      /* 干缸：模型本身就是带水色的湿缸形态，世界层盖一层 desat 灰蓝再叠锁，
       * 保证未解锁塘一眼与已解锁塘区分（模型干缸变体只在清单 locked 规格里成模）。 */
      drawModelRect(ctx, cv, left, top, TANK_W, TANK_H);
      ctx.fillStyle = 'rgba(90,105,110,0.55)';
      ctx.fillRect(left, top, TANK_W, TANK_H);
    } else {
      drawModelRect(ctx, cv, left, top, TANK_W, TANK_H);
    }
    ctx.restore();
    return true;
  }

  function drawFishPonds(ctx: CanvasRenderingContext2D, s: GameState | null) {
    const n = Math.min(6, farmPondDefs().length);
    for (let i = 0; i < n; i++) drawOnePond(ctx, s, i);
  }

  function drawOnePond(ctx: CanvasRenderingContext2D, s: GameState | null, i: number) {
      const pond = pondAt(s, i);
      const def = pondDef(i);
      const near = nearIdx === i;
      const selected = panelOpen && ((mode === 'fish' ? sel.fish : sel.kelp) === i);
      const cx = pondCenterX(i);
      const left = cx - TANK_W / 2;
      const top = TANK_BOTTOM - TANK_H;
      const tint = POND_TINT[pondDepth(i)] || POND_TINT.shallow;
      const locked = !pond || !pond.unlocked;
      const hasModel = drawPondModel(ctx, i, left, top, locked);

      /* 水箱本体：优先三维模型（drawPondModel 已上图），取不到才走旧手绘整圈。 */
      if (!hasModel) {
        /* 水箱木架：底座横梁 + 两侧立柱 + 顶梁，箱体站在地面上（底边 TANK_BOTTOM） */
        ctx.fillStyle = '#5d4630';
        ctx.fillRect(left - 10, TANK_BOTTOM - 14, TANK_W + 20, 14);
        ctx.fillRect(left - 10, TANK_BOTTOM - 26, 16, 26);
        ctx.fillRect(left + TANK_W - 6, TANK_BOTTOM - 26, 16, 26);
        ctx.fillRect(left - 10, top - 22, TANK_W + 20, 14);
        /* 箱体：深色边框 + 水体渐变，锁定池塘整体去饱和 */
        fillRound(ctx, left, top, TANK_W, TANK_H, 12, locked ? '#33454f' : '#274b5e');
        const wg = ctx.createLinearGradient(left, top, left, TANK_BOTTOM);
        if (locked) { wg.addColorStop(0, '#4a5a61'); wg.addColorStop(1, '#2c3a40'); }
        else { wg.addColorStop(0, tint[0]); wg.addColorStop(1, tint[1]); }
        ctx.fillStyle = wg;
        roundRect(ctx, left + 8, top + 8, TANK_W - 16, TANK_H - 26, 10);
        ctx.fill();
        /* 玻璃高光斜条 */
        ctx.save();
        ctx.globalAlpha = locked ? 0.05 : 0.12;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(left + 46, top + 10);
        ctx.lineTo(left + 96, top + 10);
        ctx.lineTo(left + 40, top + TANK_H - 20);
        ctx.lineTo(left + 10, top + TANK_H - 20);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      if (near || selected) strokeRound(ctx, left - 4, top - 4, TANK_W + 8, TANK_H + 8, 14, '#ffd166', 4);

      /* 该塘的锚点换算在循环开头统一求好：名牌、玻璃净空与信息行共用同一份
       * 画布像素结果，避免同一模型在不同语句里重复换算后漂移。 */
      const plateAnchor = hasModel ? modelAnchorPx('scene:farm_tank_' + pondDepth(i), TANK_W, TANK_H, 'tankNameplate') : null;
      const glassAnchor = hasModel ? modelAnchorPx('scene:farm_tank_' + pondDepth(i), TANK_W, TANK_H, 'tankGlass') : null;
      if (locked) {
        /* 挂锁（程序化矩形锁体 + 弧形锁梁）与解锁价目 */
        const lx = cx, ly = top + TANK_H / 2 - 6;
        ctx.strokeStyle = '#c9d4da';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(lx, ly - 14, 20, Math.PI, 0);
        ctx.stroke();
        fillRound(ctx, lx - 26, ly - 14, 52, 42, 6, '#8aa0ad');
        ctx.fillStyle = '#22303a';
        ctx.beginPath(); ctx.arc(lx, ly + 4, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(lx - 3, ly + 4, 6, 12);
        drawText(ctx, '未解锁', cx, ly + 58, 16, '#cfe0e8', 'center');
        const cost = def ? fmt(Math.max(0, num(def.unlockCost, 0))) : '?';
        drawText(ctx, '解锁需 ' + cost + ' 円', cx, ly + 80, 14, '#ffcf5c', 'center');
      } else {
        const cap = pondCap(i, pond);
        const total = pondTotal(pond);
        if (hasModel) {
          /* 模型版容量/物种两行落在玻璃净空上沿内侧：净空上沿由 tankGlass 锚点
           * 换算（上沿 = 中心 y - 高 / 2），两行字相对上沿内缩 12px 与 34px。
           * 这样牌面或玻璃尺寸变化时，信息行始终跟着净空走。 */
          const glassTop = glassAnchor ? glassAnchor.cy - (glassAnchor.h || 0) / 2 : TANK_H * 0.283;
          drawText(ctx, '容量 ' + total + '/' + cap + ' · Lv.' + Math.max(1, num(pond.level, 1)), cx, top + glassTop + 12, 14, '#dceef7', 'center');
          drawText(ctx, pondFishSummary(pond), cx, top + glassTop + 34, 13, '#9fd3e8', 'center');
        } else {
          drawText(ctx, '容量 ' + total + '/' + cap + ' · Lv.' + Math.max(1, num(pond.level, 1)), cx, top + 34, 14, '#dceef7', 'center');
          drawText(ctx, pondFishSummary(pond), cx, top + 58, 13, '#9fd3e8', 'center');
        }
        drawPondFish(ctx, { i, x: left, y: top, w: TANK_W, h: TANK_H }, pond);
        /* 玻璃覆层：鱼画完之后盖一层半透明水色玻璃膜，让鱼读作「在缸内、玻璃之后」
         * 而不是浮在缸框外面游。只罩玻璃净空（内缩 10px），不盖木架与名牌。 */
        ctx.fillStyle = locked ? 'rgba(120,140,150,0.10)' : 'rgba(170,220,245,0.10)';
        ctx.fillRect(left + 10, top + 10, TANK_W - 20, TANK_H - 20);
        /* 水面气泡（表现层）：确定性漂移，不写状态 */
        ctx.fillStyle = 'rgba(220,245,255,0.5)';
        for (let b = 0; b < 4; b++) {
          const bx = left + 24 + ((i * 97 + b * 71 + elapsed * 22 * (3 + b)) % Math.max(1, TANK_W - 48));
          const by = top + TANK_H - 24 - ((b * 43 + elapsed * 16 * (2 + b)) % Math.max(1, TANK_H - 60)); // 连续坐标（平均速度不变），原 floor 让气泡以 3–6px 步长阶跃上升
          ctx.beginPath();
          ctx.arc(bx, by, 2 + (b % 2), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      /* 名牌：水箱顶部木牌，池塘名/深度。
       * 模型版文字中心取 tankNameplate 锚点换算出的画布像素，字叠在牌面
       * 空白上；回落手绘版仍画在箱顶上方 56px 的旧位置，两版共用同一句
       * 名牌文字。 */
      const zname = zoneName(pondDepth(i));
      if (hasModel) {
        drawText(ctx, '池塘 ' + (i + 1) + ' · ' + zname, plateAnchor ? left + plateAnchor.cx : cx, top + (plateAnchor ? plateAnchor.cy : TANK_H * 0.102), 16, '#5d4326', 'center');
      } else {
        fillRound(ctx, cx - 92, top - 56, 184, 34, 8, '#7d5c3d');
        strokeRound(ctx, cx - 92, top - 56, 184, 34, 8, '#54402a', 2);
        drawText(ctx, '池塘 ' + (i + 1) + ' · ' + zname, cx, top - 39, 16, '#ffe9b8', 'center');
      }
  }

  function pondSwimOf(cardI: number, fishId: string, slot: number) {
    const key = cardI + ':' + fishId + ':' + slot;
    let s = pondSwim[key];
    if (!s) {
      /* 确定性伪随机相位（不依赖 Math.random）：同一条鱼每次重进场景轨迹一致 */
      let h = 2166136261;
      const str = key;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
      const rnd = ((h >>> 0) % 1000) / 1000;
      s = { phase: rnd * Math.PI * 2, speed: 0.15 + rnd * 0.21, dir: (slot % 2) ? 1 : -1, amp: 14 + rnd * 18 };
      pondSwim[key] = s;
    }
    return s;
  }

  /* 池塘里的成鱼按物种画真实鱼精灵（'fish:<id>'），而不是统一黄椭圆：
   * 鱼带放在水箱中下部（水面之下），最多展示 3 条（物种顺序取存档键序），
   * 鱼带基线由 tank 矩形（世界坐标）推导，镜头平移自动跟随。
   * #87 塘中游动：每条鱼在水箱内做正弦巡游（x 往复、y 浮沉），
   * 朝向随速度方向翻面；成长体型：同种成鱼越多、个体越大（adults 1→72、
   * ≥3→120 的两档整数尺寸，仍为整数倍，落点取整）。
   * 喂食聚拢：feedPulse 命中本塘头 4.5 秒内向塘中心收拢并加速摆动。
   * 仍只展示 3 条、仍按存档键序，不引入新的存档字段。 */
  function drawPondFish(ctx: CanvasRenderingContext2D, card: { i: number; x: number; y: number; w: number; h: number }, pond: PondEntry | null) {
    if (!pond || !pond.fish) return;
    const cardI = card.i;
    const centerX = card.x + card.w / 2;
    const swimTop = card.y + card.h * 0.42;
    const swimBot = card.y + card.h - 58;
    const centerY = (swimTop + swimBot) / 2;
    const feeding = feedPulse.pond === cardI && feedPulse.age < 4.5;
    const feedK = feeding ? Math.max(0, 1 - feedPulse.age / 4.5) : 0;
    /* 展示裁剪（#296）：单种最多露 3 条、全塘随容量滚动（池塘内按时间轮换物种），
     * 不再固定只画前三条掩盖容量 4/6/8 的真实存量。轮换只改展示，不动存档。 */
    const capShown = Math.max(3, Math.min(pondCap(cardI, pond), 9));
    const ids = Object.keys(pond.fish).filter(id => !!pond.fish[id]);
    const rot = ids.length > 1 ? Math.floor(elapsed / 6) % ids.length : 0;
    const ordered = ids.slice(rot).concat(ids.slice(0, rot));
    let slot = 0;
    for (const id of ordered) {
      const e = pond.fish[id];
      if (!e) continue;
      const adults = Math.max(0, num(e.adults, 0));
      const shown = Math.min(3, adults);
      for (let k = 0; k < shown; k++) {
        const sw = pondSwimOf(cardI, id, slot);
        const wob = elapsed * sw.speed * (feeding ? 1.8 : 1) + sw.phase;
        const slotX = card.x + 84 + (slot % 3) * 76;
        const baseX = slot % 3 === 2 ? card.x + card.w - 84 : slotX;
        const baseY = swimTop + (slot % 2) * 26 + Math.floor(slot / 3) * 30;
        let fx = baseX + Math.sin(wob) * sw.amp * sw.dir;
        let fy = baseY + Math.sin(wob * 1.7 + sw.phase) * 5;
        if (feeding) {
          fx += (centerX - fx) * 0.55 * feedK;
          fy += (centerY - fy) * 0.4 * feedK;
        }
        fx = clamp(Math.round(fx), card.x + 62, card.x + card.w - 62);
        fy = clamp(Math.round(fy), swimTop, swimBot);
        const vxSign = Math.cos(wob) * sw.dir >= 0 ? 1 : -1;
        const flip = vxSign > 0;
        const fw = adults >= 3 ? 120 : 72;
        const fh = adults >= 3 ? 72 : 44;
        const drawn = drawSprite(ctx, 'fish:' + id, fx, fy, fw, fh, flip, 'rgba(120,180,205,0.45)');
        if (!drawn) {
          ctx.save();
          ctx.translate(Math.round(fx), Math.round(fy));
          ctx.scale(flip ? -1 : 1, 1);
          ctx.fillStyle = '#7cc7e8';
          ctx.beginPath();
          ctx.ellipse(0, 0, fw / 2.2, fh / 3.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(28 * (fw / 120), 0);
          ctx.lineTo(44 * (fw / 120), -10 * (fh / 72));
          ctx.lineTo(44 * (fw / 120), 10 * (fh / 72));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        slot++;
        if (slot >= capShown) return;
      }
    }
  }

  /* 海藻田土床与作物本体（2026-12-11 组件拆分）：绘制全部下放 farm-crops.ts
   * 的纯绘制组件，本函数只把存档推导出的 plots/near/selected/elapsed/fx
   * 状态喂给组件，不再内嵌色块绘制。成熟光点自生时钟（sparkleDt）仍由
   * 本场景持有——它是渲染期帧差状态，组件通过 painter.pushSparkle 回调索取，
   * 保证 fx 池与 240 上限口径不变。 */
  function drawOneKelpBed(ctx: CanvasRenderingContext2D, s: GameState | null, i: number, painter: KelpCropPainter) {
      const plot = plotAt(s, i);
      const info = plotInfo(plot);
      /* 三维土床底座（scene:farm_bed，模型 2.6×1.9）：底边落在旧床底 590，
       * 名牌板中心与土面基点线都由规格锚点换算（bedNameplate / bedSoil），
       * 不再用手写分数，因为取景边距会让分数直接乘画布尺寸时整体上移。
       * 取到模型时 2D 床面只画作物/插牌/进度条与空地文案，底座本身由模型承载；
       * 取不到时 drawKelpBed 画整套旧 2D 床（回落口径不变）。 */
      const bedModelCv = modelFrameOrNull('scene:farm_bed', BED3D_W, BED3D_H);
      if (bedModelCv) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        drawModelRect(ctx, bedModelCv, plotCenterX(i) - BED3D_W / 2, BED3D_BOTTOM - BED3D_H, BED3D_W, BED3D_H);
        ctx.restore();
        const bedTop3 = BED3D_BOTTOM - BED3D_H;
        const plate3 = modelAnchorPx('scene:farm_bed', BED3D_W, BED3D_H, 'bedNameplate');
        const soil3 = modelAnchorPx('scene:farm_bed', BED3D_W, BED3D_H, 'bedSoil');
        const plateCy = plate3 ? plate3.cy : BED3D_H * 0.125;
        const soilBaseY3 = bedTop3 + (soil3 ? soil3.cy : BED3D_H * 0.397);
        const bcx = plotCenterX(i);
        /* 名牌叠字落在模型牌板上，替代 2D 插牌框；
         * 状态行压在牌板正下方（牌中心之下约 46px，即土面 line 上方），
         * 不能再画在 soilBaseY3-24 处（那会盖住名牌板底沿与立柱缝）。 */
        drawText(ctx, '地块 ' + (i + 1), bcx, bedTop3 + plateCy, 15, '#5d4326', 'center');
        if (!info) {
          drawText(ctx, '空地', bcx, soilBaseY3 + 28, 16, '#c9b18a', 'center');
          drawText(ctx, '走近按 E 播种', bcx, soilBaseY3 + 52, 13, '#a8c8b8', 'center');
          if (nearIdx === i || (panelOpen && sel.kelp === i)) strokeRound(ctx, bcx - BED3D_W / 2 - 5, bedTop3 - 5, BED3D_W + 10, BED3D_H + 10, 12, '#ffd166', 4);
        } else {
          /* 模型版只画在土床上的那部分：作物本体 + 状态行 + 进度条，
           * 插牌与四周木框完全由三维底座承担，避免 2D 木框在模型上二次叠框。
           * 作物基点按 drawCrop 的「底边」锚点落在土面顶线上：图标居中于
           * 基点-尺寸/2，脚底恰踩土线、冠顶探入牌板缝隙（自然的种植盘面），
           * 而不是悬在空中。 */
          const cropBaseY = soilBaseY3;
          const cropCx = bcx;
          drawCropModel(ctx, cropCx, cropBaseY, info.cropId, info.ratio, painter);
          const statusLine = info.name + (info.mature ? ' ✓ 可收获' : '');
          drawText(ctx, statusLine, cropCx, bedTop3 + plateCy + 46, 14, info.mature ? '#7ce495' : '#dceef7', 'center');
          const progW = BED3D_W - 36;
          fillRound(ctx, cropCx - progW / 2, BED3D_BOTTOM - 14, progW, 9, 4, 'rgba(0,0,0,0.45)');
          if (info.ratio > 0) fillRound(ctx, cropCx - progW / 2, BED3D_BOTTOM - 14, progW * info.ratio, 9, 4, info.mature ? '#7ce495' : '#3fa9d9');
          if (!info.mature) drawText(ctx, '生长 ' + info.stage + '/' + info.days + ' 天', cropCx, BED3D_BOTTOM + 18, 13, '#9fd3e8', 'center');
          if (nearIdx === i || (panelOpen && sel.kelp === i)) strokeRound(ctx, bcx - BED3D_W / 2 - 5, bedTop3 - 5, BED3D_W + 10, BED3D_H + 10, 12, '#ffd166', 4);
          return;
        }
        return;
      }
      drawKelpBed(ctx, {
        x: plotCenterX(i) - BED_W / 2, y: BED_Y, w: BED_W, h: BED_H,
      }, {
        index: i,
        near: nearIdx === i,
        selected: panelOpen && sel.kelp === i,
        cropId: info ? info.cropId : null,
        cropName: info ? info.name : undefined,
        ratio: info ? info.ratio : 0,
        stage: info ? info.stage : undefined,
        days: info ? info.days : undefined,
        mature: info ? info.mature : false,
        painter,
      });
  }

  function drawPanel(ctx: CanvasRenderingContext2D, s: GameState | null, P: PanelLayout) {
    /* 管理面板（屏幕坐标）：半透明底衬压住行走世界，面板本体的动作行
     * 就是 actionDefs 给出的既有按钮定义，只是落点改到面板内；
     * 点击判定在 onClick 里对 P.rows 做（与本绘制共用同一份矩形）。
     * 面板打开期间移动冻结、顶栏按钮仍在最上层可点（返回/切模式）。 */
    ctx.fillStyle = 'rgba(2,10,18,0.45)';
    ctx.fillRect(0, 0, W, H);
    fillRound(ctx, P.rect.x, P.rect.y, P.rect.w, P.rect.h, 16, '#0d2a3d');
    strokeRound(ctx, P.rect.x, P.rect.y, P.rect.w, P.rect.h, 16, '#ffcf5c', 2);
    const title = mode === 'fish' ? panelTitleFish(s) : panelTitleKelp(s);
    drawText(ctx, title, P.rect.x + 24, P.rect.y + 38, 20, '#ffcf5c');
    drawText(ctx, panelSubtitle(s), P.rect.x + 24, P.rect.y + 68, 14, '#9fd3e8');
    drawButton(ctx, P.close);
    for (const b of P.rows) drawButton(ctx, b);
    drawText(ctx, '按 E / Esc 关闭 · 回到行走', P.rect.x + P.rect.w / 2, P.rect.y + P.rect.h - 14, 12, 'rgba(159,211,232,0.8)', 'center');
  }

  function panelTitleFish(s: GameState | null) {
    const i = sel.fish;
    const pond = pondAt(s, i);
    const base = '池塘 ' + (i + 1) + ' · ' + zoneName(pondDepth(i));
    if (!pond || !pond.unlocked) return base + '（未解锁）';
    return base + ' · 容量 ' + pondTotal(pond) + '/' + pondCap(i, pond) + ' · Lv.' + Math.max(1, num(pond.level, 1));
  }
  function panelTitleKelp(s: GameState | null) {
    const i = sel.kelp;
    const info = plotInfo(plotAt(s, i));
    if (!info) return '地块 ' + (i + 1) + ' · 空地';
    return '地块 ' + (i + 1) + ' · ' + info.name + (info.mature ? '（可收获）' : '（生长 ' + info.stage + '/' + info.days + ' 天）');
  }
  function panelSubtitle(s: GameState | null) {
    if (mode === 'fish') {
      const pond = pondAt(s, sel.fish);
      if (!pond || !pond.unlocked) return '解锁后可放鱼卵，隔天长成成鱼。';
      return '塘况：' + pondFishSummary(pond) + '。鱼卵库存 ' + eggStock(s) + ' 枚。';
    }
    const info = plotInfo(plotAt(s, sel.kelp));
    if (!info) return '空地，可以播种（种子价目在选择浮层里）。';
    return info.mature ? '已经成熟，收获入账并附带材料。' : '按天生长，睡一觉推进一天。';
  }

  function drawPicker(ctx: CanvasRenderingContext2D, s: GameState | null, P: PickerLayout) {
    // 半透明遮罩
    ctx.fillStyle = 'rgba(2,10,18,0.7)';
    ctx.fillRect(0, 0, W, H);
    fillRound(ctx, P.rect.x, P.rect.y, P.rect.w, P.rect.h, 16, '#0d2a3d');
    strokeRound(ctx, P.rect.x, P.rect.y, P.rect.w, P.rect.h, 16, '#ffcf5c', 2);
    drawText(ctx, pickerTitle(), P.rect.x + 24, P.rect.y + 40, 20, '#ffcf5c');
    drawText(ctx, pickerHint(), P.rect.x + 24, P.rect.y + 70, 14, '#9fd3e8');
    drawButton(ctx, P.close);
    for (const row of P.rows) {
      fillRound(ctx, row.x, row.y, row.w, row.h, 8, 'rgba(27,79,114,0.5)');
      drawText(ctx, row.data.name, row.x + 14, row.y + row.h / 2 - 10, 16, '#dceef7');
      drawText(ctx, row.data.detail, row.x + 14, row.y + row.h / 2 + 12, 13, '#9fd3e8');
      if (row.place) drawButton(ctx, row.place);
      if (row.buy) drawButton(ctx, row.buy);
    }
  }

  /* =====================================================================
   * [E-END]
   * ===================================================================== */

  /* =====================================================================
   * [F] 交互与生命周期（可步行：自绑全局键盘 + 主控转发同一入口，同 village）
   * ===================================================================== */

  function nowMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
    return Date.now();
  }

  function bindKeys() {
    if (boundKeys) return;
    boundKeys = true;
    try {
      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('keydown', onKey);
        window.addEventListener('keyup', onKeyUp);
      }
    } catch (e) { /* 无 window 环境（测试 stub）静默：主控转发仍可达 onKey */ }
  }
  function unbindKeys() {
    if (!boundKeys) return;
    boundKeys = false;
    try {
      if (typeof window !== 'undefined' && window.removeEventListener) {
        window.removeEventListener('keydown', onKey);
        window.removeEventListener('keyup', onKeyUp);
      }
    } catch (e) { /* 卸载失败可忽略，下次 start 会重置状态 */ }
  }

  /* 最近可交互目标（池塘/地块）：按「玩家到目标矩形（横向跨度 × 行走带纵深）
   * 最近边」的距离取最近且在范围内者。与 village nearSpot 的半径判定相比，
   * 目标是大型设施（水箱宽 320、地块宽 240），用点到中心距离会让玩家明明
   * 贴着水箱正面也够不到中心，故改用边距：横向落入目标跨度内记 0，
   * 纵向按到目标底边（水箱底 y=500 / 床面下沿 y=590）的距离计，
   * 再叠 INTERACT_FRONT 的「站在跟前」容差。 */
  function nearTarget() {
    if (!player) return -1;
    if (mode === 'land') {
      let bestL = -1, bestDL = Infinity;
      for (let i = 0; i < PLOT_COUNT; i++) {
        const lay = LAND_PLOTS[i];
        if (!lay) continue;
        const inRect = landU >= lay.u0 - 0.6 && landU <= lay.u1 + 0.6 && landV >= lay.v0 - 0.6 && landV <= lay.v1 + 0.6;
        const c = landPlotCenter(i);
        const d = Math.hypot(landIso(landU, landV).x - c.x, landIso(landU, landV).y - c.y);
        if ((inRect || d <= 150) && d < bestDL) { bestDL = d; bestL = i; }
      }
      return bestL;
    }
    const n = mode === 'fish' ? Math.min(6, farmPondDefs().length) : PLOT_COUNT;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const c = targetCenter(i);
      const halfW = mode === 'fish' ? TANK_W / 2 : BED_W / 2;
      const baseY = mode === 'fish' ? TANK_BOTTOM : BED_Y + BED_H;
      const dxEdge = Math.max(0, Math.abs(player.x - c.x) - halfW);
      const dyEdge = Math.max(0, player.y - baseY - INTERACT_FRONT);
      const d = Math.hypot(dxEdge, dyEdge);
      if (d <= INTERACT_RANGE && d < bestD) { best = i; bestD = d; }
    }
    return best;
  }

  /* 打开/关闭管理面板：打开时把 sel 指向该目标，面板动作的作用对象
   * 与玩家点的是同一个池塘/地块；关闭只清标志，不改任何存档。 */
  function openPanelFor(idx: number) {
    if (idx < 0) return;
    if (mode === 'fish') sel.fish = idx;
    else sel.kelp = idx;
    panelOpen = true;
    picker = null;
  }
  function closePanel() {
    panelOpen = false;
    picker = null;
  }
  function switchMode() {
    if (mode === 'land') return; // land 院落单场，不互翻（#475：切换钮只在鱼场/海藻间）
    mode = mode === 'fish' ? 'kelp' : 'fish';
    picker = null;
    panelOpen = false;
    /* 切模式不重置位置以外的会话状态：玩家留在原地，镜头按新世界宽钳回，
     * 避免站在宽世界右段切到另一世界后被瞬间甩到镜头外。状态本身
     * （ponds/plots 同在 S.farm 里）完全保留，鱼塘与地块互不擦除。 */
    if (player) {
      player.x = clamp(player.x, 60, worldW() - 60);
      camera.x = clamp(Math.round(player.x - W / 2), 0, Math.max(0, worldW() - W));
    }
    nearIdx = player ? nearTarget() : -1;
  }

  function bindMouse() {
    try {
      const cv = document.getElementById('game-canvas') as HTMLCanvasElement | null;
      if (!cv || boundCanvas === cv) return;
      /* 修复旧版泄漏：画布元素被替换时先从旧画布解绑再绑新画布（旧版只加不解，
       * 旧画布上的 mousemove/click 仍会触发本模块处理）。 */
      if (boundCanvas) {
        boundCanvas.removeEventListener('mousemove', onMove);
        boundCanvas.removeEventListener('click', onCanvasClick);
      }
      boundCanvas = cv;
      cv.addEventListener('mousemove', onMove);
      cv.addEventListener('click', onCanvasClick);
    } catch (e) { /* DOM 缺失时静默 */ }
  }
  function unbindMouse() {
    try {
      if (!boundCanvas) return;
      boundCanvas.removeEventListener('mousemove', onMove);
      boundCanvas.removeEventListener('click', onCanvasClick);
      boundCanvas = null;
    } catch (e) { /* 忽略 */ }
  }
  function canvasPos(e: { clientX: number; clientY: number }) {
    const cv = boundCanvas || (document.getElementById('game-canvas') as HTMLCanvasElement | null);
    if (!cv) return { x: 0, y: 0 };
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }
  function onMove(e: MouseEvent) { const p = canvasPos(e); mouse.x = p.x; mouse.y = p.y; }
  function onCanvasClick(e: MouseEvent) {
    const p = canvasPos(e);
    /* 同 village 的 90ms 同坐标去重：canvas 自绑与主控转发会把同一次
     * 点击送两次，不去重会出现「点池塘开面板又被第二次点击关掉」。 */
    const now = nowMs();
    if (now - lastClick.t < 90 && Math.abs(p.x - lastClick.x) < 2 && Math.abs(p.y - lastClick.y) < 2) return;
    lastClick = { t: now, x: p.x, y: p.y };
    onClick(p.x, p.y);
  }

  function start(opts?: FarmStartOpts) {
    const o = opts || {};
    S = ensureState(o.S || resolveS());
    mode = o.mode === 'kelp' ? 'kelp' : (o.mode === 'land' ? 'land' : 'fish');
    landU = 1.2; landV = 6.2;
    sel = { fish: 0, kelp: 0 };
    picker = null;
    finished = false;
    result = null;
    elapsed = 0;
    lastHarvest = null;
    session = freshSession();
    fx = [];
    flyers = [];
    pondSwim = {};
    feedPulse = { pond: -1, age: 99 };
    /* 可步行会话状态：玩家落在入口处（背对第一口塘），镜头与按键归零。 */
    player = { x: PLAYER_START.x, y: PLAYER_START.y, vx: 0, vy: 0, facing: 1, walk: 0, animT: 0 };
    camera = { x: 0 };
    keys = {};
    keyGuard = {};
    panelOpen = false;
    nearIdx = -1;
    lastClick = { t: -1, x: -1, y: -1 };
    bindMouse();
    bindKeys();
  }

  function update(dt: number) {
    if (finished) return;
    const step = clamp(num(dt, 0), 0, 0.1);
    elapsed += step;

    /* ---- 可步行移动（与 hubscene 同手感）：目标速度由按键方向决定，
     * 实际速度每帧向目标 lerp（起步有前倾加速、松键滑行衰减），
     * 位移由平滑速度积分，峰值仍为 MOVE_SPEED；纵向速度打 0.55 折
     * （与 village/hub 同口径）。面板/选择浮层打开或已离开时目标速度归零、
     * 人物原地收势，场景动画继续，避免画面像卡死。 */
    if (player) {
      const frozen = panelOpen || !!picker;
      let dx = 0, dy = 0;
      if (!frozen) {
        if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
        if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
        if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
        if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
      }
      if (player.vx == null) player.vx = 0;
      if (player.vy == null) player.vy = 0;
      const hasInput = dx !== 0 || dy !== 0;
      const len = Math.hypot(dx, dy) || 1;
      const tvx = hasInput ? dx / len * MOVE_SPEED : 0;
      const tvy = hasInput ? dy / len * MOVE_SPEED * 0.55 : 0;
      const ease = clamp(step * 7, 0, 1);
      player.vx += (tvx - player.vx) * ease;
      player.vy += (tvy - player.vy) * ease;
      if (Math.abs(player.vx) < 1 && !hasInput) player.vx = 0;
      if (Math.abs(player.vy) < 1 && !hasInput) player.vy = 0;
      if (dx < 0) player.facing = -1;
      else if (dx > 0) player.facing = 1;
      const preX = player.x, preY = player.y; // 钳位前坐标：钳位后用真实差值推进步态
      if (mode === 'land') {
        /* land 准等距：按键方向先转到 (u,v) 再积分栅格坐标（#477 无伪缩放）。 */
        const du = (dx - dy) * 0.9, dv = (dx + dy) * 0.9;
        const preLU = landU, preLV = landV;
        landU = clamp(landU + du * step * 1.6, 0, LAND_U_MAX);
        landV = clamp(landV + dv * step * 1.6, 0, LAND_V_MAX);
        const isoNow = landIso(landU, landV);
        player.x = isoNow.x; player.y = isoNow.y;
        const dReal = Math.hypot(landU - preLU, landV - preLV) * 55;
        if (dReal > 0) { player.walk += dReal * (0.5 / 85); player.animT += step; }
        camera.x = 0;
      } else {
      player.x = clamp(player.x + player.vx * step, 60, worldW() - 60);
      player.y = clamp(player.y + player.vy * step, WALK_TOP, WALK_BOTTOM);
      /* 海藻床禁区：床面占 y=400..590 与行走带 520..590 重叠，未禁时玩家会踩进
       * 土床压住作物。床 x 范围内、脚线在床前沿 590 以北（站进床面）时按最小
       * 穿透边推出，与鲛人村房屋禁区同口径；交互点在床正前方，推出后恰在前沿。 */
      if (mode === 'kelp') {
        for (let bi = 0; bi < PLOT_COUNT; bi++) {
          const bcx = plotCenterX(bi);
          const bl = bcx - BED3D_W / 2;
          const br = bcx + BED3D_W / 2;
          if (player.x >= bl && player.x <= br && player.y < BED3D_BOTTOM) {
            const dS = BED3D_BOTTOM - player.y;
            const dW = player.x - bl;
            const dE = br - player.x;
            const dN = player.y - WALK_TOP;
            const mn = Math.min(dS, dW, dE, dN);
            if (mn === dS) player.y = BED3D_BOTTOM;
            else if (mn === dN) player.y = WALK_TOP;
            else if (mn === dW) player.x = bl - 1;
            else player.x = br + 1;
          }
        }
      }
      /* 步态按钳位后真实位移派生（与 hubscene/village 同口径）：贴墙推挤时钳位后
       * 差值为零，步态不推进，不再用速度占比原地踏步。新标定为 0.5s 一轮（两步），
       * 画面高 160、景深 1 时每轮前进 85px，故每像素相位为 0.5/85，再除以
       * depthScale(player.y) 把前景大步幅折回角色尺寸；纵向只计 35%，因为侧面步态
       * 读横移节奏，纵向主要是远近变化。animT 仍只在真正移动过的帧累进 step。 */
      const dxReal = player.x - preX;
      const dyReal = player.y - preY;
      const phaseDist = Math.hypot(dxReal, dyReal * 0.35);
      if (phaseDist > 0) {
        player.walk += phaseDist * (0.5 / (85 * depthScale(player.y)));
        player.animT += step;
      }
      if (mode !== 'land') camera.x = clamp(Math.round(player.x - W / 2), 0, Math.max(0, worldW() - W));
      }
      if (!panelOpen && !picker) nearIdx = nearTarget();
    }

    /* #83-#87 粒子推进：粒子坐标是世界坐标（见 fxBurst 调用点），
     * 重力/浮力由粒子自带的 grav 决定，过期即清，
     * 保证池塘气泡、地块光尘不会在场景切换后残留或无限累积。 */
    for (let i = fx.length - 1; i >= 0; i--) {
      const p = fx[i];
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vy += (p.grav || 0) * step;
      p.life -= step;
      if (p.life <= 0) fx.splice(i, 1);
    }
    if (fx.length > 240) fx.splice(0, fx.length - 240);
    for (let i = flyers.length - 1; i >= 0; i--) {
      const f = flyers[i];
      f.age += step;
      if (f.age >= f.life) flyers.splice(i, 1);
    }
    feedPulse.age += step;
  }

  function fxBurst(x: number, y: number, color: string, n: number, opt?: { sp0?: number; sp1?: number; up?: number; grav?: number; life0?: number; life1?: number; r0?: number; r1?: number }) {
    const o = opt || {};
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (o.sp0 || 20) + Math.random() * (o.sp1 || 90);
      fx.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (o.up || 40),
        grav: o.grav != null ? o.grav : 160,
        life: (o.life0 || 0.56) + Math.random() * (o.life1 || 0.7),
        color, r: (o.r0 || 2) + Math.random() * (o.r1 || 3),
      });
    }
  }

  /* 收获飞包（#85）：从地块中心拔起、放大一拍后沿弧线飞向左上背包区，
   * 到达即消失。icon 缺图时画色块包，纯表现不回写任何计数。 */
  function flyCrop(cx: number, cy: number, cropId: string, info?: PlotInfo | null) {
    const def = cropDef(cropId);
    flyers.push({
      x0: cx, y0: cy, age: 0, life: 1.05,
      cropId, icon: def && def.icon ? def.icon : '',
      color: CROP_COLOR[cropId] || '#63c76a',
    });
  }

  function stop() {
    if (finished) return;
    finished = true;
    unbindMouse();
    unbindKeys();
    result = { mode, day: 0, cashGain: session.cashGain, crops: session.crops, exited: true };
  }

  /* 点击处理（参数是屏幕坐标，与主控转发、canvas 自绑两条路一致）：
   * 1) 选择浮层优先（它是最上层，点外关闭）；
   * 2) 顶栏按钮（屏幕坐标）；
   * 3) 管理面板行（屏幕坐标，面板打开时生效）；
   * 4) 世界目标：把 x 减 camera.x 换成世界坐标再比水箱/床面矩形，
   *    命中即把 sel 指向该目标并打开面板（与按 E 开面板完全同一入口）。
   * 面板打开时世界目标点击被面板底衬挡住，不做穿透开面板。 */
  function onClick(x: number, y: number) {
    const s = resolveS() || S;
    if (!s) { toast('没有存档', 'bad'); return; }
    const L = buildLayout();

    // 选择浮层优先
    if (L.picker) {
      const P = L.picker;
      if (inRect(P.close, x, y)) { picker = null; return; }
      for (const row of P.rows) {
        if (row.buy && inRect(row.buy, x, y)) { buyEgg(row.data, s); return; }
        if (row.place && inRect(row.place, x, y)) {
          if (row.data.kind === 'egg') placeEgg(row.data, s);
          else plantSeed(row.data, s);
          return;
        }
      }
      // 点浮层外关闭
      if (!inRect(P.rect, x, y)) { picker = null; return; }
      return;
    }

    // 顶部按钮（屏幕坐标）
    if (inRect(L.switchMode, x, y)) { switchMode(); return; }
    if (inRect(L.harvestAll, x, y)) { harvest(s); return; }
    if (inRect(L.back, x, y)) { stop(); return; }

    // 管理面板行（屏幕坐标；只有面板在时 L.actions 才有内容）
    if (L.panel) {
      if (inRect(L.panel.close, x, y)) { closePanel(); return; }
      for (const b of L.panel.rows) {
        if (inRect(b, x, y) && !b.disabled) { doAction(b.id, s); return; }
      }
      return;
    }

    // 世界目标（屏幕 x 换世界 x 后命中）：点中水箱/土床就开对应面板
    const wx = x + camera.x;
    for (const card of L.cards) {
      if (inRect(card, wx, y)) { openPanelFor(card.i); return; }
    }
  }

  /* 键盘统一入口（与 village.handleKey 同构）：
   * - 自绑监听与主控转发的同一次 keydown 会到达两次，先记 keys 状态
   *   再走 45ms 动作冷却吞重复，避免「按 E 开面板又被第二下关掉」；
   * - keyup 只清 keys（移动松键立即停），不触发任何动作；
   * - 面板打开时只响应 Esc/E 关闭与既有快捷键，其余被挡（移动冻结）；
   * - 无面板时：E 在最近目标前开面板，Esc 离开，Tab 切模式，H 一键收获，
   *   数字键仍选目标（兼容旧习惯）但同步把 sel 指向并开面板与否无关，
   *   这里仅设 sel 不开面板（面板靠走到跟前按 E 或点击，数字键是快捷定位）。 */
  function onKey(e: KeyLike) {
    if (!e) return;
    if (finished) return;
    const code = e.code || e.key || '';
    if (!code) return;
    keys[code] = true;
    if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Space') {
      if (e.preventDefault) e.preventDefault();
    }
    const now = nowMs();
    if (now - num(keyGuard[code], 0) < 45) return;
    keyGuard[code] = now;

    const s = resolveS() || S;
    if (!s) return;

    if (picker) {
      if (code === 'Escape' || code === 'KeyE') { picker = null; return; }
      return;
    }
    if (panelOpen) {
      if (code === 'Escape' || code === 'KeyE') { closePanel(); return; }
      if (code === 'Tab') { switchMode(); if (e.preventDefault) e.preventDefault(); return; }
      if (code === 'KeyH') { harvest(s); return; }
      return;
    }

    if (code === 'KeyE') {
      const idx = nearIdx >= 0 ? nearIdx : nearTarget();
      if (idx >= 0) { openPanelFor(idx); return; }
      toast(mode === 'fish' ? '走到池塘跟前再按 E' : '走到地块跟前再按 E', 'info');
      return;
    }
    if (code === 'Escape') { stop(); return; }
    if (code === 'KeyH') { harvest(s); return; }
    if (code === 'Tab') { switchMode(); if (e.preventDefault) e.preventDefault(); return; }
    // 数字键选目标（仅设 sel，不开面板；靠近按 E 或点击开面板）
    if (/^Digit[1-9]$/.test(code)) {
      const n = parseInt(code.slice(5), 10) - 1;
      if (mode === 'fish') { if (n < 6) sel.fish = n; }
      else { if (n < PLOT_COUNT) sel.kelp = n; }
      return;
    }
  }
  function onKeyUp(e: KeyboardEvent) { if (e && e.code) keys[e.code] = false; }

  /* ---- 动作分发 ---- */
  function doAction(id: string, s: GameState) {
    switch (id) {
      case 'unlock': unlockPond(sel.fish, s); break;
      case 'eggs': picker = 'egg'; break;
      case 'sell': sellFish(s); break;
      case 'ice': iceFish(s); break;
      case 'upgrade': upgradePond(sel.fish, s); break;
      case 'plant': picker = 'seed'; break;
      case 'cropHarvest': harvestPlot(sel.kelp, s); break;
      case 'cropClear': clearPlot(sel.kelp, s); break;
      default: break;
    }
  }

  function unlockPond(i: number, s: GameState) {
    const def = pondDef(i);
    const pond = pondAt(s, i);
    if (!def || !pond || pond.unlocked) return;
    const cost = Math.max(0, num(def.unlockCost, 0));
    if (num(s.cash, 0) < cost) { toast('现金不够解锁池塘', 'bad'); return; }
    s.cash -= cost;
    pond.unlocked = true;
    session.spent += cost;
    persist(s);
    sfx('buy');
    toast('解锁池塘 ' + (i + 1) + '！', 'good');
  }

  function placeEgg(data: PickerRowData, s: GameState) {
    const id = data.id;
    const owned = Math.max(0, num(s.fishEggs && s.fishEggs[id], 0));
    if (owned <= 0) { toast('没有这种鱼卵，可以先购买', 'bad'); return; }
    const pond = pondAt(s, sel.fish);
    if (!pond || !pond.unlocked) { toast('池塘未解锁', 'bad'); return; }
    if (pondTotal(pond) >= pondCap(sel.fish, pond)) { toast('池塘已满', 'bad'); return; }
    s.fishEggs[id] = owned - 1;
    if (s.fishEggs[id] <= 0) delete s.fishEggs[id];
    if (!pond.fish[id]) pond.fish[id] = { eggs: 0, adults: 0 };
    pond.fish[id].eggs += 1;
    persist(s);
    sfx('buy');
    toast('放入鱼卵：' + fishName(id), 'good');
    picker = null;
    /* #87 喂食近似：放卵即在本塘触发一次聚拢脉冲，塘鱼在接下来 3 秒
     * 向塘中心收拢（drawPondFish 读取），不新增独立「喂食」按钮与数值。 */
    feedPulse = { pond: sel.fish, age: 0 };
  }

  function buyEgg(data: PickerRowData, s: GameState) {
    const id = data.id;
    const cost = Math.max(0, num(data.cost, 0));
    if (num(s.cash, 0) < cost) { toast('现金不够买鱼卵', 'bad'); return; }
    s.cash -= cost;
    session.spent += cost;
    s.fishEggs[id] = Math.max(0, num(s.fishEggs[id], 0)) + 1;
    persist(s);
    sfx('buy');
    toast('购买鱼卵：' + fishName(id), 'good');
  }

  function plantSeed(data: PickerRowData, s: GameState) {
    const id = data.id;
    const cost = Math.max(0, num(data.cost, 0));
    if (num(s.cash, 0) < cost) { toast('现金不够买种子', 'bad'); return; }
    const plot = plotAt(s, sel.kelp);
    if (!plot) { toast('地块数据缺失', 'bad'); return; }
    if (plot.crop) { toast('这块地已经种了', 'bad'); return; }
    s.cash -= cost;
    session.spent += cost;
    (farmOf(s) as FarmShape).plots[sel.kelp] = { crop: id, plantedDay: s.day, stage: 0 };
    persist(s);
    sfx('buy');
    toast('播种：' + data.name, 'good');
    picker = null;
    /* #84 播种抛撒：种子从床面上方抛入地块中心、土壤溅起，嫩芽随
     * drawCrop 的生长比例从最小档开始（stage 本身已写 0，不改语义）。 */
    spawnScatter(sel.kelp, id);
  }

  /* 按地块下标算世界中心（与 drawKelpBeds/plotCenterX 同一公式）；
   * harvestPlot/clearPlot/spawnScatter 的粒子与飞包都从这里取起点，
   * 坐标是世界坐标，绘制时在 translate(-camera.x) 下对齐床面。 */
  function kelpCardCenter(i: number) {
    return mode === 'land' ? landPlotCenter(i) : plotCenter(i);
  }

  function spawnScatter(plotIdx: number, cropId: string) {
    const c = kelpCardCenter(plotIdx);
    const col = CROP_COLOR[cropId] || '#63c76a';
    for (let k = 0; k < 14; k++) {
      fx.push({
        x: c.x + (Math.random() - 0.5) * 30, y: c.y - 30 - Math.random() * 40,
        vx: (Math.random() - 0.5) * 90, vy: -20 - Math.random() * 60,
        grav: 420, life: 0.63 + Math.random() * 0.49,
        color: col, r: 2 + Math.random() * 2,
        seed: true,
      });
    }
    fxBurst(c.x, c.y + 34, '#8a6a48', 10, { sp0: 30, sp1: 80, up: 70, grav: 320, life0: 0.49, life1: 0.56 });
  }

  function sellFish(s: GameState) {
    const pond = pondAt(s, sel.fish);
    if (!pond || !pond.unlocked) return;
    let sold = 0, gain = 0;
    for (const id of Object.keys(pond.fish)) {
      const e = pond.fish[id];
      if (!e || e.adults <= 0) continue;
      const price = fishPrice(id);
      gain += price * e.adults;
      sold += e.adults;
      e.adults = 0;
      if (e.adults <= 0 && e.eggs <= 0) delete pond.fish[id];
    }
    if (sold <= 0) { toast('池塘没有成鱼可卖', 'info'); return; }
    s.cash += gain;
    session.cashGain += gain;
    session.fishSold += sold;
    persist(s);
    sfx('coin');
    toast('卖出成鱼 ' + sold + ' 条，入账 ' + fmt(gain) + ' 円', 'good');
  }

  function iceFish(s: GameState) {
    const pond = pondAt(s, sel.fish);
    if (!pond || !pond.unlocked) return;
    /* 入冰柜必须尊重上限（与潜水 capture() 同一口径，DATA.meta.iceboxCap）：
     * 池塘成鱼无上限进柜会撑破潜水侧的 20 条上限，餐厅取鱼的计数随之失真。 */
    if (!s.icebox) s.icebox = {};
    const cap = (() => { const m = (deps.data && deps.data.meta) || ({} as GameData['meta']); return num(m.iceboxCap, 20); })();
    const inBox = Object.keys(s.icebox).reduce((a, k) => a + Math.max(0, num(s.icebox[k], 0)), 0);
    let room = Math.max(0, cap - inBox);
    let sent = 0;
    for (const id of Object.keys(pond.fish)) {
      if (room <= 0) break;
      const e = pond.fish[id];
      if (!e || e.adults <= 0) continue;
      const move = Math.min(e.adults, room);
      s.icebox[id] = Math.max(0, num(s.icebox[id], 0)) + move;
      e.adults -= move;
      room -= move;
      sent += move;
      if (e.adults <= 0 && e.eggs <= 0) delete pond.fish[id];
    }
    if (sent <= 0) {
      toast(inBox >= cap ? '冰柜已满（' + cap + ' 条上限），先去餐厅消耗库存' : '池塘没有成鱼可送', 'info');
      return;
    }
    session.fishSent += sent;
    persist(s);
    sfx('coin');
    toast('送餐厅 ' + sent + ' 条成鱼', 'good');
  }

  function upgradePond(i: number, s: GameState) {
    const pond = pondAt(s, i);
    if (!pond || !pond.unlocked) return;
    const lvl = Math.max(1, num(pond.level, 1));
    if (lvl >= MAX_POND_LEVEL) { toast('池塘已满级', 'info'); return; }
    const cost = pondUpgradeCost(i, lvl);
    if (num(s.cash, 0) < cost) { toast('现金不够扩建', 'bad'); return; }
    s.cash -= cost;
    session.spent += cost;
    pond.level = lvl + 1;
    persist(s);
    sfx('buy');
    toast('池塘扩建到 Lv.' + (lvl + 1) + '！', 'good');
  }

  function harvestPlot(i: number, s: GameState) {
    const plot = plotAt(s, i);
    const info = plotInfo(plot);
    if (!info || !info.mature) { toast('作物还没成熟', 'info'); return; }
    const price = Math.max(0, num(info.def && info.def.price, 0));
    /* #85 拔起飞包必须在清空地块前记住作物与中心（清空后残影仍可画），
     * 结算数值不变，只多一份表现残影。 */
    const flyCropId = info.cropId;
    const flyInfo = info;
    s.cash += price;
    session.cashGain += price;
    session.crops += 1;
    const matId = cropMaterial(info.cropId);
    if (matId) s.materials[matId] = Math.max(0, num(s.materials[matId], 0)) + 1;
    (farmOf(s) as FarmShape).plots[i] = { crop: null, plantedDay: s.day, stage: 0 };
    persist(s);
    sfx('coin');
    toast('收获 ' + info.name + '，入账 ' + fmt(price) + ' 円', 'good');
    const c = kelpCardCenter(i);
    flyCrop(c.x, c.y + 20, flyCropId, flyInfo);
    fxBurst(c.x, c.y + 20, '#b7f0c0', 12, { sp0: 20, sp1: 70, up: 90, grav: 120, life0: 0.56, life1: 0.7 });
  }

  function clearPlot(i: number, s: GameState) {
    const plot = plotAt(s, i);
    if (!plot || !plot.crop) { toast('这块地是空的', 'info'); return; }
    const oldCrop = plot.crop;
    (farmOf(s) as FarmShape).plots[i] = { crop: null, plantedDay: s.day, stage: 0 };
    persist(s);
    toast('铲除作物', 'info');
    /* #86 铲除：根系翻出尘土——土褐大粒向外翻飞，作物色小粒混入；
     * 表现残影止于尘土，不另画飞包，与收获区分。 */
    const c = kelpCardCenter(i);
    fxBurst(c.x, c.y + 30, '#8a6a48', 16, { sp0: 40, sp1: 110, up: 110, grav: 380, life0: 0.56, life1: 0.7, r0: 2, r1: 4 });
    fxBurst(c.x, c.y + 20, CROP_COLOR[oldCrop] || '#63c76a', 8, { sp0: 20, sp1: 60, up: 70, grav: 300, life0: 0.49, life1: 0.56 });
  }

  /* =====================================================================
   * [F-END]
   * ===================================================================== */

  /* ================= 对外接口（契约见 FULL_SPEC.md §3） ================= */
  void makeTempState;
  void iceboxTotal;
  void clipText;
  void drawIcon;
  return {
    start,
    update,
    render,
    onKey,
    onClick,
    stop,
    advanceDay,
    harvest,
    get finished() { return finished; },
    get result() { return result; },
    get hudData() {
      const s = resolveS();
      if (!s) return null;
      return { mode, day: num(s.day, 1), cash: num(s.cash, 0) };
    },
  };
}
