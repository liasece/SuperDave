/**
 * 据点可走场景 — 由旧 src/js/hubscene.js 迁入，行为与数值逐条对齐。
 *
 * 设计要点（归零重做，替换旧 DOM 导航面板）：
 * 1. 据点不再是一张按钮卡片列表，而是与村庄同一形态的可走横街：
 *    戴夫在纵深带内用 WASD/方向键行走，镜头横向跟随，建筑脚下按 E
 *    触发该建筑的交互。移动、相机、纵深缩放、气泡与浮尘全部与
 *    Village 同一套手感，玩家在两个场景里学一次就会用。
 * 2. 建筑与原作一一对应：入口牌（出海）、装备商店、武器工坊
 *    （铁匠分店，研发/强化/装备）、护符摊、材料行（售卖）、
 *    图鉴书屋、任务板、出海码头、相机馆（拍照说明+照片册）、
 *    养鱼场入口、鲛人村渡口（传送门：E 直接进村）、游戏厅
 *    （内含七台机柜，选柜进对应迷你游戏）、寿司店（开门营业）、
 *    睡觉牌（推进一天）、村庄入口。
 * 3. 每个建筑按 E 后打开「canvas 内建筑面板」（复用 Village 的
 *    行列表面板形态），动作直接调用 main.js 的结算函数（购买、
 *    研发、售卖等），逻辑与旧 DOM 面板完全同一套，只换表达形式；
 *    面板是场景内的交互层而非独立页面，关面板回到可走状态。
 * 4. 地点条目（出海/农场/村庄/餐厅/游戏厅选柜）
 *    通过 result.goto 交给 main.js 切状态，与 Village 的 goto 语义一致。
 * 5. 任何 DATA/素材缺失都不抛错：缺表画空面板提示，缺图画程序占位。
 *
 * 存档字段：只读 S，不在本模块写存档（购买等动作由 main.js 回调落盘），
 * 面板关闭时把「本窗口动作」以 result.actions 交回 main.js 做最终保存。
 *
 * 与旧版的差异只有依赖入口：DATA/UI/SFX/Assets/Actors/Game.S 改走
 * SceneDeps（deps.data/ui/sfx/assets/actors/model/getState），不再读
 * 裸全局；模块由 createHubScene 工厂创建，组合根统一把它挂到
 * window.HubScene 兼容面（见 globals A11/A16）。
 */
import type { SceneDeps } from '../support/ports';
import type { GameState } from '../support/types';

/* ---- 本地形状（与旧版运行期数据逐字段对齐） ---- */
interface KeyLike {
  code?: string;
  key?: string;
  preventDefault?: () => void;
}
interface BuildingDef {
  id: string;
  name: string;
  x: number;
  y: number;
  panel?: string;
  goto?: string;
  hint: string;
  title?: string;
  sub?: string;
}
interface PanelAction {
  a: string;
  id?: string;
  name?: string;
  sel?: unknown;
  [key: string]: unknown;
}
interface PanelRow {
  label: string;
  desc?: string;
  action: PanelAction | null;
  disabled: boolean;
}
interface PanelState {
  type: string;
  title: string;
  subtitle: string;
  lines: string[];
  rows: PanelRow[];
  footer: string;
}
interface HudData {
  mode: string;
  day: number;
  cash: number;
  debt: number;
  phase: string;
  trust: number;
  trustMax: number;
  unlocked: boolean;
  drone: boolean;
  near: string | null;
  panel: string | null;
  arcade: boolean;
  questsDone: number;
  questsTotal: number;
  chapter: number;
  completedChapters: number[];
  goto: string | null;
}
interface DebugPanel {
  type: string | null;
  scroll: number;
  rows: Array<{ label: string; action: PanelAction | null; disabled: boolean }>;
  visible: Array<{ i: number; label: string; action: PanelAction | null; disabled: boolean; y: number }>;
}
interface CamRig {
  fill: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rgba: string) => void;
}
interface CamPhoto {
  id: string;
  name: string;
  lat: number;
  bonus: number;
  spotId?: string;
  spotName?: string;
  spotZone?: string;
  scene?: string;
  tier: 'nice' | 'ok';
  inAlbum: boolean;
  seen: boolean;
  best: number;
  pending: boolean;
  desc?: string;
  fishId?: string;
  fishName?: string;
  fishStars?: number;
  fishCount?: number;
  fishPrice?: number;
  takenDay?: number;
}
interface HubResult {
  goto?: string;
  gotoId?: string;
  actions?: PanelAction[];
  [key: string]: unknown;
}
type ActionHandler = (actions: PanelAction[]) => void;

export interface HubSceneApi {
  start(opts?: { S?: GameState | null }): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onKey(e: KeyLike): void;
  onClick(x: number, y: number): void;
  stop(): void;
  hudData(): HudData | null;
  openPanelById(id: string): boolean;
  setActionHandler(fn: ActionHandler | null): void;
  readonly finished: boolean;
  readonly result: HubResult | null;
  readonly panelOpen: boolean;
  readonly debugPanel: DebugPanel | null;
}

export function createHubScene(deps: SceneDeps): HubSceneApi {
  const W = 1280, H = 720;
  const WORLD_W = 4100;                 // 据点横街总宽：十六栋建筑按 250px 间距排满（末端村庄入口在 3872），比画布宽，走路有纵深感
  const WALK_TOP = 500;                // 可行走纵深带上沿
  const WALK_BOTTOM = 642;             // 可行走纵深带下沿
  const PLAYER_START = { x: 370, y: 604 }; // 出生在南埠码头旁：第一眼先看到出海入口，与旧版出生点相对第一家店的观感一致
  const INTERACT_RANGE = 118;
  const MOVE_SPEED = 160; // px/s，横向峰值速度：陆地行走新标定（画面高 160、景深 1 时每轮两步前进 85px、0.5s 一轮），与 village/farm 同口径

  /* ---- 模块状态（全部在工厂闭包里，外部只能经接口面读写） ---- */
  interface PlayerShape { x: number; y: number; vx: number; vy: number; facing: number; moving: boolean; speed: number; walkT: number }
  let S: GameState | null = null;      // 当前存档引用（start 绑定；只读，不在本模块写存档）
  let started = false;                 // 是否处于进行中（已 start 且未 stop）
  let finished = false;                // 是否已结束本局（起飞/睡觉完成）
  let result: HubResult | null = null; // 结束时交给主控的对象：{ goto } 或 { goto:'sleep' }，面板动作走 actions
  let player: PlayerShape | null = null;
  let camera = { x: 0, y: 0 };
  let keys: Record<string, boolean> = {};
  let keyGuard: Record<string, number> = {}; // code → 上次动作毫秒时刻，吞自绑监听与主控转发造成的双触发
  let panel: PanelState | null = null;
  let panelScroll = 0;
  let actionHandler: ActionHandler | null = null; // 主控注入的面板动作结算回调（setActionHandler）；无回调时只记录不执行
  let t = 0;                           // 场景累计时间（浮尘/灯光动画用，不参与任何玩法判定）
  let bound = false;                   // window/canvas 监听是否已绑（防重复绑）
  let boundCanvas: HTMLCanvasElement | null = null;
  let sleepPending = 0;                // 睡觉动画倒计时（>0 时冻结移动，归零翻 finished）
  let sleepT = 0;                    // 睡觉动画已走秒数（只在触发后累加，避免未触发先显示 Z 字）
  let hover: { x: number; y: number } = { x: -1, y: -1 }; // 面板行悬停光标（屏幕坐标）
  interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number }
  interface Bubble { x: number; y: number; r: number; vy: number; phase: number }
  let particles: Particle[] = [];
  let bubbles: Bubble[] = [];

  function clamp(v: number, a: number, b: number) { return v < a ? a : (v > b ? b : v); }
  function num(v: unknown, d: number) { const n = Number(v); return isFinite(n) ? n : (d || 0); }
  function fmt(n: unknown) { return Math.round(Number(n) || 0).toLocaleString('zh-CN'); }
  function dataTable() {
    if (deps.data) return deps.data;
    return {} as typeof deps.data;
  }
  function toast(msg: string, type?: string) {
    try { if (deps.ui && typeof deps.ui.toast === 'function') deps.ui.toast(msg, type); } catch (e) { /* UI 缺席不炸 */ }
  }
  function sfx(name: string) { try { if (deps.sfx && deps.sfx.play) deps.sfx.play(name); } catch (e) {} }

  function drawSprite(ctx: CanvasRenderingContext2D, key: string, cx: number, cy: number, w: number, h: number, flip?: boolean) {
    /* 统一绘制管道：模型帧→统一占位全部收敛到 Actors.draw，本函数
     * 只保留既有「中心点 + 宽高 + 镜像」签名并透传返回值（true 为真图，
     * false 为已落占位），据点全部精灵/图标/面板图自此共用同一条管道。 */
    if (deps.actors && typeof deps.actors.draw === 'function') {
      try {
        return !!deps.actors.draw(ctx, key, { x: cx, y: cy, w: w, h: h, flip: !!flip, tSec: t, anchor: 'center' });
      } catch (e) { return false; }
    }
    return false;
  }
  function drawIcon(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, size: number) {
    const s = Math.round(size || 32);
    if (drawSprite(ctx, key, x + s / 2, y + s / 2, s, s, false)) return;
    /* Actors.draw 缺图时已落统一占位；只有 Actors 不在场时才补旧色块，避免双层占位互相遮字 */
    if (!deps.actors || typeof deps.actors.draw !== 'function') {
      ctx.fillStyle = 'rgba(140,200,225,0.35)';
      roundRect(ctx, x + 3, y + 3, s - 6, s - 6, 6); ctx.fill();
    }
  }
  function drawSpriteBottom(ctx: CanvasRenderingContext2D, key: string, cx: number, bottomY: number, w: number, h: number) {
    return drawSprite(ctx, key, cx, bottomY - h / 2, w, h, false);
  }

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    const rr = Math.max(0, Math.min(r, Math.min(Math.abs(w), Math.abs(h)) / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function setFont(ctx: CanvasRenderingContext2D, size: number, bold?: boolean | string) {
    ctx.font = (bold ? 'bold ' : '') + size + 'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  }
  function text(ctx: CanvasRenderingContext2D, str: unknown, x: number, y: number, size: number, color?: string, align?: string, bold?: boolean | string) {
    if (str == null) return;
    setFont(ctx, size, bold);
    ctx.fillStyle = color || '#e8f6fb';
    ctx.textAlign = (align || 'left') as CanvasTextAlign;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(str), x, y);
    ctx.textAlign = 'left';
  }
  function wrapText(ctx: CanvasRenderingContext2D, str: unknown, maxW: number, size: number, bold?: boolean | string) {
    setFont(ctx, size, bold);
    const out: string[] = [];
    let line = '';
    for (const ch of String(str || '')) {
      if (ch === '\n') { out.push(line); line = ''; continue; }
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxW) { out.push(line); line = ch; }
      else line = test;
    }
    if (line) out.push(line);
    return out.length ? out : [''];
  }
  function clipText(ctx: CanvasRenderingContext2D, str: unknown, maxW: number, size: number, bold?: boolean | string) {
    setFont(ctx, size, bold);
    let s = String(str == null ? '' : str);
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  }
  function nowMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
    return Date.now();
  }

  /* ============================ 建筑与面板定义 ============================ */

  /* 陆地农场入口（与 create-runtime 的契约）：本条目 goto 'landfarm' →
   * 主控 jumpTo case 'landfarm' 调 startFarm('land') → Farm.start({S, mode:'land'})；
   * Farm 未认 land 前回落 fish 永不空白。两农场条目间距收窄至 125px 给陆地条目腾位，
   * 其余条目坐标不变；本建筑无 HUB_LAYOUT 模型键，走色块兜底画法（不新增建筑本体造型）。 */
  /* 十六个交互入口沿横街按 250px 间距排开（120 起步、末端 3872），
   * 与 HUB_LAYOUT 的视觉中心一一对应；dock 有两个入口（南埠/出海各一处），
   * 全员交互 y 均在前排脚线一带（604），camera 亦然（旧版 y=516 的后排
   * 纵深在本表里改为左右隔开，交互半径不变即可）。
   * 交互判定只认 x/y，所以整街坐标只从这两处真源出发，不另设第二份表。 */
  const BUILDINGS: BuildingDef[] = [
    { id: 'entrance', name: '入口牌', x: 120,  y: 604, goto: 'hub',    hint: '据点入口' },
    { id: 'dock',     name: '南埠码头', x: 370,  y: 600, goto: 'dive',   hint: '出海潜水' },
    { id: 'shop',     name: '装备商店', x: 620,  y: 604, panel: 'shop',     hint: '买氧气瓶/脚蹼/灯/载重箱' },
    { id: 'farm',     name: '养鱼场',   x: 870,  y: 604, goto: 'farm',   hint: '去养鱼场' },
    { id: 'landfarm', name: '陆地农场', x: 995,  y: 604, goto: 'landfarm', hint: '去陆地农场（种地）' },
    { id: 'workshop', name: '武器工坊', x: 1120,  y: 604, panel: 'weapons',  hint: '研发新武器 · 强化 · 装备' },
    { id: 'amulet',   name: '护符摊',   x: 1372,  y: 604, panel: 'amulets',  hint: '买护符 · 装备护符' },
    { id: 'ferry',    name: '鲛人村渡口', x: 1622,  y: 604, goto: 'village', hint: '坐渡船去鲛人村' },
    { id: 'material', name: '材料行',   x: 1872,  y: 604, panel: 'materials', hint: '卖掉背包里的材料' },
    { id: 'arcade',   name: '游戏厅',   x: 2122,  y: 604, panel: 'minigames', hint: '选柜进迷你游戏' },
    { id: 'codex',    name: '图鉴书屋', x: 2372,  y: 604, panel: 'codex',    hint: '看捕获图鉴' },
    { id: 'restaurant', name: '寿司店', x: 2622,  y: 604, goto: 'restaurant', hint: '开门营业' },
    { id: 'camera',   name: '相机馆',   x: 2872,  y: 604, panel: 'camera',   hint: '拍照指南 · 照片册' },
    { id: 'board',    name: '任务板',   x: 3122,  y: 604, panel: 'quests',   hint: '接取村庄委托' },
    { id: 'sleep',    name: '睡觉牌',   x: 3372,  y: 604, panel: 'sleep',  hint: '回房睡觉，推进一天' },
    { id: 'dock',     name: '出海码头', x: 3622,  y: 604, goto: 'dive',   hint: '出海潜水' },
    { id: 'village',  name: '村庄入口', x: 3872,  y: 604, goto: 'village', hint: '去鲛人村' },
  ];
  /* BUILDING_FOOT_Y 不是建筑脚线，而是「门前地面点」（交互光圈落点）：建筑本体
   * 脚线在 HUB_LAYOUT 的 baseY=516（行走带后沿），玩家在门前站立的地面点约在
   * 604–642，光圈应落在玩家脚边而非墙根，故两个数值各管一件事。 */
  const BUILDING_FOOT_Y = 642;

  /* 据点建筑视觉拼装表：与 Village 的分层拼接口径一致，摆放真源收在一处，
   * 每栋画布位置、视觉高度与模型宽高比在此声明，WebGL 模型帧优先，取不到时
   * drawBuildingFrame 回落同位置的 Canvas 色块画法（脚线与中心对齐，檐口略矮）。
   * x 是建筑中心，baseY 是建筑物本体脚线（墙根落地面）：全部 516，贴行走带
   * 后沿 WALK_TOP+16——建筑在人行道之后、玩家永远在建筑前面那一侧活动，
   * 走到后沿（500）时只比墙根深 16px，脚踝会被建筑层在脚线排序中遮住一线。
   * 旧版 baseY 全员 642（行走带前沿）等于把墙根画在人行道近端，玩家走到
   * 后沿时整个人压在墙面上。
   * aspect 是该模型整轮并集包围盒宽高比（2026-12-11 实测：多数建筑 1.187~1.189，
   * workshop 0.867、sleep 0.933、ferry 0.983、dock 1.281、entrance 1.315），
   * h 由同宽 188px 反推（h=188/aspect），误配会让模型被拉伸并与邻居重叠。
   * dock 两个入口共用同一栋「出海码头」模型，按各自建筑画名，x 仍各取各自中心。
   * 逐栋 x 与 BUILDINGS 的交互中心同值：两处入口的几何只此一处真源维护。 */
  const HUB_LAYOUT: Record<string, { key: string; x: number; baseY: number; h: number; aspect: number; flip?: boolean; phase?: number }> = {
    entrance: { key: 'scene:hub_entrance', x: 120, baseY: 516, h: 143, aspect: 1.315 },
    dock: { key: 'scene:hub_building_dock', x: 370, baseY: 516, h: 147, aspect: 1.281 },
    shop: { key: 'scene:hub_building_shop', x: 620, baseY: 516, h: 158, aspect: 1.189 },
    farm: { key: 'scene:hub_building_farm', x: 870, baseY: 516, h: 158, aspect: 1.188 },
    workshop: { key: 'scene:hub_building_workshop', x: 1120, baseY: 516, h: 217, aspect: 0.867 },
    amulet: { key: 'scene:hub_building_amulet', x: 1372, baseY: 516, h: 158, aspect: 1.187 },
    ferry: { key: 'scene:hub_ferry', x: 1622, baseY: 516, h: 191, aspect: 0.983 },
    material: { key: 'scene:hub_building_material', x: 1872, baseY: 516, h: 158, aspect: 1.188 },
    arcade: { key: 'scene:hub_building_arcade', x: 2122, baseY: 516, h: 158, aspect: 1.188 },
    codex: { key: 'scene:hub_building_codex', x: 2372, baseY: 516, h: 158, aspect: 1.188 },
    restaurant: { key: 'scene:hub_building_restaurant', x: 2622, baseY: 516, h: 158, aspect: 1.187 },
    camera: { key: 'scene:hub_building_camera', x: 2872, baseY: 516, h: 159, aspect: 1.186 },
    board: { key: 'scene:hub_building_board', x: 3122, baseY: 516, h: 158, aspect: 1.187 },
    sleep: { key: 'scene:hub_building_sleep', x: 3372, baseY: 516, h: 202, aspect: 0.933 },
    village: { key: 'scene:hub_building_village', x: 3872, baseY: 516, h: 158, aspect: 1.188 },
  };

  function nearSpot(): BuildingDef | null {
    if (!player) return null;
    let best: BuildingDef | null = null;
    let bestD = Infinity;
    for (const b of BUILDINGS) {
      const d = Math.hypot(b.x - player.x, (b.y - player.y) * 0.7);
      if (d <= INTERACT_RANGE && d < bestD) { best = b; bestD = d; }
    }
    return best;
  }

  /* 色块兜底的左缘表：与模型层同中心同宽（中心 = BUILDINGS 的 x，宽 188），
   * 只在 WebGL 模型帧不可用时用，所以从 HUB_LAYOUT 的 x 派生而不另维护一份——
   * dock 两个入口中心不同，按各自 b.x 算，camera 也不再错位到街头。 */
  function buildingFrame(b: BuildingDef) {
    /* 回落色块按入口自身 x 画（模型路径 drawHubPiece 也用 b.x）：两个 dock 入口
     * 共用同一布局键，旧版按 lay.x 画会让两个码头都叠在 370、3622 处留空。 */
    return { x: b.x - 94, w: 188 };
  }

  function depthScale(y: number) {
    const raw = (y - WALK_TOP) / Math.max(1, WALK_BOTTOM - WALK_TOP);
    return 0.86 + clamp(raw, 0, 1) * 0.22;
  }

  /* ============================ 面板内容（只读 S，不写存档） ============================ */

  function trustOf(st: GameState | null) {
    const v = st && st.village ? Number(st.village.trust) : 0;
    return Math.max(0, isFinite(v) ? Math.round(v) : 0);
  }
  function completedChaptersOf(st: GameState | null): number[] {
    return st && st.story && Array.isArray(st.story.completedChapters) ? st.story.completedChapters.slice() : [];
  }
  function chapterOf(st: GameState | null) {
    return Math.max(0, Math.round(num(st && st.story ? st.story.chapter : 0, 0)));
  }
  function toolDef(id: string) {
    const d = dataTable();
    return (d.tools || {})[id] || null;
  }
  function isDone(st: GameState | null, id: string) {
    return !!(st && st.quests && st.quests.done && st.quests.done[id]);
  }
  function hasDrone(st: GameState | null) {
    const tool = toolDef('drone');
    const key = tool && tool.unlock ? tool.unlock : 'q2';
    return isDone(st, key);
  }
  function arcadeUnlocked(st: GameState | null) {
    if (!st) return false;
    if (st.miniGames && st.miniGames.unlocked && st.miniGames.unlocked.arcade) return true;
    if (isDone(st, 'q5')) return true;
    return trustOf(st) >= 5;
  }
  function questsTotal(st: GameState | null) {
    const d = dataTable();
    return Array.isArray(d.quests) ? d.quests.length : 0;
  }
  function questsDone(st: GameState | null) {
    const d = dataTable();
    if (!st || !Array.isArray(d.quests)) return 0;
    return d.quests.filter(function (q) { return q && q.id && isDone(st, q.id); }).length;
  }

  function panelRowsShop() {
    const st = S;
    const rows: PanelRow[] = [];
    const d = dataTable();
    const ups = d.upgrades || {};
    const su = st && st.upgrades && typeof st.upgrades === 'object' ? st.upgrades : {};
    for (const key of Object.keys(ups)) {
      const def = ups[key];
      const lv = clamp(Math.round(num(su[key], 1)), 0, (def && def.max) || 5);
      const maxed = def && lv >= def.max;
      let price: number | null = null;
      if (!maxed && def && Array.isArray(def.prices)) price = num(def.prices[lv], num(def.prices[lv - 1], 0));
      const afford = st && price != null && num(st.cash, 0) >= price;
      rows.push({
        label: (def && def.name ? def.name : key) + ' Lv.' + lv,
        desc: maxed ? '已满级' : ('升级 ' + fmt(price) + ' 円 · ' + (def && def.descs && def.descs[lv] ? def.descs[lv] : '')),
        disabled: maxed || !afford,
        action: maxed ? null : { a: 'buy', id: key },
      });
    }
    return {
      title: '装备商店',
      subtitle: '现金 ' + fmt(st && st.cash) + ' 円 · 点「升级」升一级',
      lines: ['价格与刻度均为演示校准；脚蹼与手电是演示定制线，原作无独立线。', '升级直接作用于潜水：鱼叉冷却与穿透、氧气上限、脚蹼游速、手电光圈与装载箱载重。'],
      rows: rows,
      footer: '现金不够的升级会被锁住，凑齐再来（价格表见 DATA.upgrades）。',
      type: 'shop',
    } as PanelState;
  }

  function panelRowsWeapons() {
    const st = S;
    const d = dataTable();
    const weapons = d.weapons || {};
    const researchList = Array.isArray(d.weaponResearch) ? d.weaponResearch : [];
    const research = researchList.find(function (r) { return r && r.id != null; }) ? Object.fromEntries(researchList.filter(function (r) { return r && r.id != null; }).map(function (r) { return [String(r.id), r]; })) : {};
    const ids = Object.keys(weapons);
    const rows: PanelRow[] = [];
    const lines: string[] = ['在工坊研发新武器、强化它，再装备出海。'];

    for (const id of ids) {
      const def = weapons[id];
      const owned = st && st.weapons && st.weapons[id] && st.weapons[id].owned;
      const lv = st && st.weapons && st.weapons[id] ? num(st.weapons[id].level, 1) : 0;
      const equipped = st && st.equippedWeapon === id;
      const res = research[id];
      if (!owned) {
        const mats = st && st.materials && typeof st.materials === 'object' ? st.materials : {};
        const matsEnough = !res || !(res.req || []).some(function (r) { return num(mats[r.mat], 0) < num(r.n, 0); });
        const canResearch = res && num(st && st.cash, 0) >= num(res.cost, 0) && matsEnough;
        rows.push({
          label: (def && def.name ? def.name : id) + (res ? '' : '（无法研发）'),
          desc: res ? ('研发 ' + fmt(res.cost) + ' 円 · 需要 ' + (res.req || []).map(function (r) { return r.mat + '×' + r.n; }).join('、')) : '暂无研发图纸',
          disabled: !canResearch,
          action: canResearch ? { a: 'research', id: id } : null,
        });
      } else {
        const upg = (d.upgrades || {})[id];
        const maxed = upg && lv >= (upg.max || 5);
        rows.push({
          label: (def && def.name ? def.name : id) + ' Lv.' + lv + (equipped ? '（装备中）' : ''),
          desc: maxed ? '已满级' : '强化到 Lv.' + (lv + 1),
          disabled: !!maxed,
          action: maxed ? null : { a: 'upgrade', id: id },
        });
        if (!equipped) {
          rows.push({
            label: '装备 ' + (def && def.name ? def.name : id),
            desc: '当前装备：' + (st && st.equippedWeapon ? st.equippedWeapon : 'harpoon'),
            disabled: false,
            action: { a: 'equipw', id: id },
          });
        }
      }
    }
    void lines;
    return { title: '武器工坊', subtitle: '现金 ' + fmt(st && st.cash) + ' 円', lines: lines, rows: rows, footer: '强化等级计入潜水武器；装备切换即时生效。', type: 'weapons' } as PanelState;
  }

  function panelRowsAmulets() {
    const st = S;
    const d = dataTable();
    const amulets = Array.isArray(d.amulets) ? d.amulets : [];
    const owned = st && st.amulets && Array.isArray(st.amulets.owned) ? st.amulets.owned : [];
    const equipped = st && st.amulets && Array.isArray(st.amulets.equipped) ? st.amulets.equipped : [];
    const slots = (deps.data && deps.data.amuletSlots && isFinite(Number(deps.data.amuletSlots)) && Number(deps.data.amuletSlots) > 0) ? Math.round(Number(deps.data.amuletSlots)) : 3;
    const rows: PanelRow[] = [];
    for (const def of amulets) {
      if (!def || !def.id) continue;
      const has = owned.indexOf(def.id) >= 0;
      const eq = equipped.indexOf(def.id) >= 0;
      if (!has) {
        const price = num((def as unknown as { price?: unknown }).price, 0);
        rows.push({
          label: def.name || def.id, desc: (def.desc || '') + ' · ' + fmt(price) + ' 円',
          disabled: !(st && price != null && num(st.cash, 0) >= price),
          action: { a: 'buy', id: def.id },
        });
      } else if (eq) {
        rows.push({ label: (def.name || def.id) + '（装备中）', desc: def.desc || '', disabled: false, action: { a: 'unequip', id: def.id } });
      } else {
        rows.push({ label: def.name || def.id, desc: def.desc || '', disabled: equipped.length >= slots, action: { a: 'equip', id: def.id } });
      }
    }
    return {
      title: '护符摊', subtitle: '已装备 ' + equipped.length + '/' + slots + ' · 现金 ' + fmt(st && st.cash) + ' 円',
      lines: ['买下的护符先收进背包，再手动装备到至多 ' + slots + ' 个栏位。'],
      rows: rows, footer: '装备栏已满时先卸下一件，再装备新的。', type: 'amulets',
    } as PanelState;
  }

  function panelRowsMaterials() {
    const st = S;
    const d = dataTable();
    const mats = d.materials || {};
    const bag = st && st.materials ? st.materials : {};
    const rows: PanelRow[] = [];
    const empty = Object.keys(bag).every(function (k) { return num(bag[k], 0) <= 0; });
    for (const id of Object.keys(mats)) {
      const n = num(bag[id], 0);
      if (n <= 0) continue;
      const def = mats[id];
      rows.push({
        label: (def && def.name ? def.name : id) + ' ×' + n,
        desc: '单价 ' + fmt(def && def.price) + ' 円 · 共 ' + fmt((def && def.price ? def.price : 0) * n) + ' 円',
        disabled: false,
        action: { a: 'sell', id: id },
      });
    }
    if (empty) rows.push({ label: '背包空空', desc: '先去海里采集，再回来卖给材料行', disabled: true, action: null });
    const tot = rows.reduce(function (a, r) { return a + 0; }, 0);
    void tot;
    return { title: '材料行', subtitle: '点任意材料全部卖掉（逐行处理）', lines: ['背包里的材料按 DATA.materials 单价原价回收。'], rows: rows, footer: '卖完回到背包确认；现金不足的红色类文案是负数显示bug，不要在意。', type: 'materials' } as PanelState;
  }

  function panelRowsCodex() {
    const st = S;
    const d = dataTable();
    const fish = d.fish || {};
    const coded = st && st.codex ? st.codex : {};
    const lines: string[] = [];
    const rows: PanelRow[] = [];
    const ownedFish = Object.keys(fish).filter(function (id) {
      const c = (coded as unknown as Record<string, unknown>)[id];
      return c != null;
    });
    lines.push('已记录 ' + ownedFish.length + ' 种鱼（共 ' + Object.keys(fish).length + ' 种）。');
    lines.push('在潜水后结算会自动把新鱼种写进图鉴。');
    rows.push({ label: '图鉴记录', desc: ownedFish.length + ' 种已记录', disabled: false, action: { a: 'opencodex' } });
    return { title: '图鉴书屋', subtitle: '已记录 ' + ownedFish.length + ' 种', lines: lines, rows: rows, footer: '图鉴是只读的；Boss 与演示鱼不进普通图鉴池。', type: 'codex' } as PanelState;
  }

  function panelRowsQuests() {
    const st = S;
    const d = dataTable();
    const quests = Array.isArray(d.quests) ? d.quests : [];
    const rows: PanelRow[] = [];
    const lines: string[] = [];
    let doneN = 0;
    for (const q of quests) {
      if (!q || !q.id) continue;
      const done = isDone(st, q.id);
      const active = !!(st && st.quests && st.quests.active && st.quests.active[q.id]);
      if (done) doneN++;
      rows.push({
        label: (q.name || q.id) + (done ? ' ✓' : active ? '（进行中）' : ''),
        desc: q.desc || '',
        disabled: done || active,
        action: done || active ? null : { a: 'accept', id: q.id },
      });
    }
    lines.push('已完成 ' + doneN + '/' + quests.length + ' 个委托。');
    if (!quests.length) lines.push('任务数据缺失，任务板暂时空白。');
    return { title: '任务板', subtitle: '信任度 ' + trustOf(st), lines: lines, rows: rows, footer: '接取后去海里完成条件，回来找村长交付会自动结算。', type: 'quests' } as PanelState;
  }

  function camRig(st: GameState | null): CamRig {
    const fill: CamRig['fill'] = function (ctx, x, y, w, h, rgba) {
      ctx.save();
      ctx.fillStyle = rgba;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    };
    void st;
    return { fill: fill };
  }

  function camPhotos(st: GameState | null, rig: CamRig): CamPhoto[] {
    const d = dataTable();
    const spots = (deps.data && Array.isArray(deps.data.demoPhotoSpots)) ? deps.data.demoPhotoSpots : [];
    void rig;
    const best = (st && st.photos && Array.isArray(st.photos.best)) ? st.photos.best as unknown as CamPhoto[] : [];
    const seen = (st && st.photos && Array.isArray(st.photos.seen)) ? st.photos.seen as unknown as string[] : [];
    const pending = (st && st.photos && Array.isArray(st.photos.pending)) ? st.photos.pending as unknown as CamPhoto[] : [];
    const out: CamPhoto[] = [];
    for (const s of spots) {
      if (!s || !s.id) continue;
      const b = best.find(function (p) { return p && p.id === s.id; }) || null;
      const pd = pending.find(function (p) { return p && p.id === s.id; }) || null;
      out.push({
        id: s.id,
        name: s.name || s.id,
        lat: num((s as unknown as { lat?: unknown }).lat, 0),
        bonus: num((s as unknown as { bonus?: unknown }).bonus, 0),
        spotId: s.id, spotName: s.name, spotZone: s.zone,
        scene: (s as unknown as { scene?: string }).scene,
        tier: b ? b.tier : ((pd && pd.tier) || (seen.indexOf(s.id) >= 0 ? 'ok' : 'ok')),
        inAlbum: !!b,
        seen: seen.indexOf(s.id) >= 0,
        best: b ? num(b.best, 0) : 0,
        pending: !!pd,
        desc: (s as unknown as { desc?: string }).desc,
      });
    }
    return out;
  }

  function panelRowsCamera() {
    const st = S;
    const rig = camRig(st);
    const rows: PanelRow[] = [];
    const lines: string[] = [];
    const photos = camPhotos(st, rig);
    const inAlbum = photos.filter(function (p) { return p.inAlbum; }).length;
    lines.push(inAlbum ? ('照片册已有 ' + inAlbum + ' 张照片。') : '相机已就绪，进潜水后按对应海域拍出「nice」照片即可入册。');
    lines.push('到对应水域的打卡点附近拍照，照片会先进待定区，回到相机馆确认入册。');
    const horses = (deps.data && Array.isArray(deps.data.seahorses)) ? deps.data.seahorses : [];
    const race = st ? (st.seahorseRace as unknown as { registered?: boolean; horseName?: string } | undefined) : undefined;
    const registered = race ? race.registered : undefined;
    const regName = race && race.horseName ? race.horseName : null;
    if (horses.length) lines.push('海马选美：' + (registered ? ('已登记「' + (regName || '我的海马') + '」') : '尚未登记参赛海马，可在登记台报名。'));
    const demoPhotos = st && st.demoPhotos && typeof st.demoPhotos === 'object' ? st.demoPhotos : {};
    const spotDefs = deps.data && Array.isArray(deps.data.demoPhotoSpots) ? deps.data.demoPhotoSpots : [];
    const spotDone = spotDefs.filter(function (sp) { return !!(demoPhotos as Record<string, unknown>)[sp.id]; }).length;
    const demoClaimed = !!(st && st.achievements && st.achievements.claimed && st.achievements.claimed.demoPhotoTrio);
    rows.push({
      label: '领取演示拍摄点奖励',
      desc: demoClaimed ? '已经领取过了' : (spotDefs.length && spotDone >= spotDefs.length ? '三处已拍齐，可以领取' : '还差 ' + Math.max(0, spotDefs.length - spotDone) + ' 处'),
      disabled: demoClaimed || !spotDefs.length || spotDone < spotDefs.length,
      action: { a: 'claimDemoPhotos' },
    });
    rows.push({ label: '查看照片册', desc: inAlbum + ' 张已入册', disabled: false, action: { a: 'openAlbum' } });
    if (horses.length && !(race && race.registered)) {
      rows.push({ label: '登记参赛海马', desc: '从你的海马里挑一只参赛', disabled: false, action: { a: 'registerSeahorse' } });
    }
    rows.push({ label: '相机的事', desc: '潜水后按空格拍照', disabled: false, action: { a: 'diveCamera' } });
    return { title: '相机馆', subtitle: '已入册 ' + inAlbum + ' 张', lines: lines, rows: rows, footer: '照片册是收藏口径，不直接换钱；潜水结算时取景质量影响奖励。', type: 'camera' } as PanelState;
  }

  function panelRowsMinigames() {
    const st = S;
    const d = dataTable();
    const gamesRaw = Array.isArray(d.minigames) ? d.minigames : [];
    const games = gamesRaw.slice(0, 7);
    const open = arcadeUnlocked(st);
    const rows: PanelRow[] = [];
    const lines: string[] = [open ? '游戏厅营业中，选一台机柜开玩。' : '信任度到 ' + 5 + ' 才能进游戏厅（看门老龟的规矩）。'];
    for (const g of games) {
      if (!g || !g.id) continue;
      const best = st && st.miniGames && st.miniGames.best ? st.miniGames.best[g.id] : null;
      rows.push({
        label: (g.name || g.id) + (best != null ? ' · 最高 ' + best : ''),
        desc: g.desc || '',
        disabled: !open,
        action: open ? { a: 'play', id: g.id } : null,
      });
    }
    if (!games.length) lines.push('游戏机还没搬进据点，等正式版。');
    return { title: '游戏厅', subtitle: open ? '营业中' : '信任度不足（' + trustOf(st) + '/' + 5 + '）', lines: lines, rows: rows, footer: '选柜进对应迷你游戏（经主控切状态）。', type: 'minigames' } as PanelState;
  }

  function panelRowsSleep() {
    return {
      title: '睡觉牌', subtitle: '回到房里睡一觉',
      lines: ['睡一觉推进一天，农场生长、鱼卵孵化、租金日常结算都会在醒来时统一处理。'],
      rows: [{ label: '睡觉，推进一天', desc: '确认后本局结束，切到下一天', disabled: false, action: { a: 'sleep' } }] as PanelRow[],
      footer: '出海前记得先卖材料、补装备。', type: 'sleep',
    } as PanelState;
  }

  function buildPanel(type: string): PanelState | null {
    const builders: Record<string, () => PanelState> = {
      shop: panelRowsShop,
      weapons: panelRowsWeapons,
      amulets: panelRowsAmulets,
      materials: panelRowsMaterials,
      codex: panelRowsCodex,
      quests: panelRowsQuests,
      camera: panelRowsCamera,
      minigames: panelRowsMinigames,
      sleep: panelRowsSleep,
    };
    const fn = builders[type];
    return fn ? fn() : null;
  }

  /* ============================ 面板打开 / 动作 ============================ */

  function openPanelFor(spot: BuildingDef) {
    if (!spot) return;
    if (spot.id === 'sleep') {
      if (sleepPending > 0) return;
      sleepT = 0.0001;
      sleepPending = 0.85;
      sfx('menu');
      return;
    }
    if (spot.goto) {
      result = { goto: spot.goto, gotoId: spot.id };
      finished = true;
      sfx('menu');
      return;
    }
    if (spot.panel) {
      const next = buildPanel(spot.panel);
      if (next) {
        panel = next;
        panelScroll = 0;
        sfx('menu');
      }
    }
  }

  function closePanel() {
    panel = null;
    panelScroll = 0;
  }

  function applyPanelAction(act: PanelAction | null): boolean {
    /* 返回 true 表示本动作已改变场景流（结束本局或切面板），
     * onClick 到此为止、不再重建面板；false 表示常规面板内动作，
     * 结算完由 onClick 重建当前面板以反映新价格/新余额。
     * 本模块只记录动作（actions 数组），结算由 actionHandler（主控）执行：
     * 不直接改 S、不扣钱、不发道具（与旧版一致）。 */
    if (!act) return false;
    if (!result || typeof result !== 'object') result = {};
    if (!Array.isArray(result.actions)) result.actions = [];

    if (act.a === 'sleep') {
      result.actions.push(act);
      sleepPending = 0.85;
      sleepT = 0.01;
      sfx('menu');
      return true;
    }

    if (act.a === 'opencodex' || act.a === 'openAlbum' || act.a === 'registerSeahorse' || act.a === 'diveCamera') {
      result.actions.push(act);
      sfx('menu');
      if (act.a === 'openAlbum') toast('打开照片册', 'info');
      // 这四个是「告知主控开界面」的动作：本场景不负责开 DOM，由主控回调处理。
      return true;
    }

    if (act.a === 'play') {
      result.actions.push(act);
      result.goto = 'minigame';
      result.gotoId = act.id;
      finished = true;
      sfx('menu');
      return true;
    }

    /* buy / research / upgrade / equipw / equip / unequip / sell / accept
     * / claimDemoPhotos：只记录到 result.actions，真正的扣钱、发物、装备
     * 由主控在同一次点击里同步结算（dispatchHubActions），本模块不写 S。 */
    result.actions.push(act);
    sfx('menu');
    return false;
  }

  /* ============================ 生命周期 ============================ */

  function externalState(opts?: { S?: GameState | null }): GameState | null {
    if (opts && opts.S) return opts.S;
    try {
      const gs = deps.getState ? deps.getState() : null;
      if (gs) return gs;
    } catch (e) { /* 主控未就绪时留空，面板按空存档渲染 */ }
    return null;
  }

  function start(opts?: { S?: GameState | null }) {
    /* 允许重复 start：先清掉上一局残留的监听与面板 */
    unbindListeners();
    closePanel();

    S = externalState(opts);
    started = true;
    finished = false;
    result = null;
    t = 0;
    keys = {};
    keyGuard = {};
    sleepPending = 0;
    sleepT = 0;
    hover = { x: -1, y: -1 };
    particles = [];
    bubbles = [];
    for (let i = 0; i < 26; i++) {
      bubbles.push({
        x: Math.random() * WORLD_W,
        y: 200 + Math.random() * 420,
        r: 1.5 + Math.random() * 3.5,
        vy: 14 + Math.random() * 30,
        phase: Math.random() * Math.PI * 2,
      });
    }
    player = { x: PLAYER_START.x, y: PLAYER_START.y, vx: 0, vy: 0, facing: 1, moving: false, speed: 0, walkT: 0 };
    camera = { x: clamp(player.x - W / 2, 0, Math.max(0, WORLD_W - W)), y: 0 };
    bindListeners();
  }

  function stop() {
    finished = true;
    started = false;
    unbindListeners();
    closePanel();
    keys = {};
  }

  function bindListeners() {
    if (bound) return;
    bound = true;
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    try {
      const cv = document.getElementById('game-canvas') as HTMLCanvasElement | null;
      if (cv) {
        boundCanvas = cv;
        cv.addEventListener('mousemove', onMoveEvt);
        cv.addEventListener('click', onClickEvt);
        cv.addEventListener('wheel', onWheelEvt, { passive: false });
      }
    } catch (e) {}
  }
  function unbindListeners() {
    if (!bound) return;
    bound = false;
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('keyup', onKeyUp);
    try {
      if (boundCanvas) {
        boundCanvas.removeEventListener('mousemove', onMoveEvt);
        boundCanvas.removeEventListener('click', onClickEvt);
        boundCanvas.removeEventListener('wheel', onWheelEvt);
        boundCanvas = null;
      }
    } catch (e) {}
  }

  function onClick(x: number, y: number) {
    if (panel) {
      const P = PANEL_RECT;
      const hit = panelRowAt(x, y);
      if (hit) {
        if (!hit.disabled && hit.action) {
          const type = panel.type;
          const act = hit.action;
          const changing = applyPanelAction(act);
          if (actionHandler) { try { actionHandler([act]); } catch (e) {} }
          if (changing) return;
          if (finished) return;
          /* 动作由 main.js 在同一点击里同步结算（见 dispatchHubActions），
           * 本模块只记录到 result.actions；结算改完 S 后立即重建当前面板，
           * 玩家能立刻看到新价格/新余额，就像旧 DOM 面板「回调后重开」。 */
          const spot = BUILDINGS.find(b => b.panel === type) || { name: '', panel: type } as BuildingDef;
          const rebuilt = rebuildPanel(type, spot);
          if (rebuilt) panel = rebuilt;
        }
        return;
      }
      if (x < P.x || x > P.x + P.w || y < P.y || y > P.y + P.h) closePanel();
      return;
    }
    const spot = nearSpot();
    if (!spot) return;
    const d = Math.hypot(x - (spot.x - camera.x), y - (spot.y - camera.y - 60));
    if (d < 170) openPanelFor(spot);
  }

  function rebuildPanel(type: string, spot: BuildingDef) {
    void spot;
    return buildPanel(type);
  }

  /* 面板行命中检测（与 drawPanel 使用同一份几何：行高 56，见下） */
  const PANEL_RECT = { x: 160, y: 88, w: 960, h: 564 };
  const ROW_H = 56;
  function panelVisibleRows() {
    const P = PANEL_RECT;
    const avail = P.y + P.h - 30 - (P.y + 96 + panel!.lines.length * 22);
    return Math.max(1, Math.floor(avail / ROW_H));
  }
  function maxPanelScroll() {
    if (!panel) return 0;
    return Math.max(0, panel.rows.length - panelVisibleRows());
  }
  function rowY(i: number) {
    const startY = PANEL_RECT.y + 96 + panel!.lines.length * 22;
    return startY + (i - panelScroll) * ROW_H;
  }
  function panelRowAt(x: number, y: number): PanelRow | null {
    if (!panel) return null;
    for (let i = panelScroll; i < panel.rows.length && i < panelScroll + panelVisibleRows(); i++) {
      const ry = rowY(i);
      if (x >= PANEL_RECT.x + 26 && x <= PANEL_RECT.x + PANEL_RECT.w - 26 && y >= ry && y <= ry + ROW_H - 8) {
        return panel.rows[i];
      }
    }
    return null;
  }

  /* ============================ 移动与更新 ============================ */

  function update(dt: number) {
    if (finished || !player) return;
    t += dt;
    if (sleepT > 0) sleepT += dt; // 未入睡时不计时，避免进场头几秒误显 Z 字
    if (sleepPending > 0) {
      sleepPending -= dt;
      if (sleepPending <= 0) {
        sleepPending = 0;
        result = { goto: 'sleep', gotoId: 'sleep' };
        finished = true;
        return;
      }
    }
    /* #80 启停惯性：目标速度由按键方向决定，实际速度每帧向目标 lerp。
     * 起步有前倾加速、松键滑行；位移由平滑速度积分，峰值仍为 MOVE_SPEED，
     * 不改变可行走带、交互半径与存档。面板打开时目标速度归零、人物原地收势。 */
    if (!panel && sleepPending <= 0) {
      let dx = 0, dy = 0;
      if (keys['KeyA'] || keys['ArrowLeft']) dx -= 1;
      if (keys['KeyD'] || keys['ArrowRight']) dx += 1;
      if (keys['KeyW'] || keys['ArrowUp']) dy -= 1;
      if (keys['KeyS'] || keys['ArrowDown']) dy += 1;
      if (player.vx == null) player.vx = 0;
      if (player.vy == null) player.vy = 0;
      const hasInput = (dx !== 0 || dy !== 0);
      const len = Math.hypot(dx, dy) || 1;
      const tvx = hasInput ? dx / len * MOVE_SPEED : 0;
      const tvy = hasInput ? dy / len * MOVE_SPEED * 0.55 : 0;
      const ease = clamp(dt * 7, 0, 1);
      player.vx += (tvx - player.vx) * ease;
      player.vy += (tvy - player.vy) * ease;
      if (Math.abs(player.vx) < 1 && !hasInput) player.vx = 0;
      if (Math.abs(player.vy) < 1 && !hasInput) player.vy = 0;
      const spd = Math.hypot(player.vx, player.vy);
      player.speed = spd;
      /* moving 迟滞：已移动时降到 4 以下才停步，未移动时需超过 12 才起步；
       * 读上一帧 player.moving 即可，无需新增字段，避免起停临界抖动。 */
      player.moving = player.moving ? spd > 4 : spd > 12;
      if (dx < 0) player.facing = -1;
      else if (dx > 0) player.facing = 1;
      const preX = player.x, preY = player.y;
      player.x = clamp(player.x + player.vx * dt, 60, WORLD_W - 60);
      player.y = clamp(player.y + player.vy * dt, WALK_TOP, WALK_BOTTOM);
      /* 步态时钟按钳位后真实位移派生（与 farm/village 同口径）：新标定为 0.5s 一轮
       * （两步），画面高 160、景深 1 时每轮前进 85px，故每像素相位为 0.5/85，
       * 再除以 depthScale(y) 把前景大步幅折回角色尺寸；纵向只计 35%，因为侧面步态
       * 读的是横移节奏，纵向移动在画面里主要是远近变化。抵墙钳位后差值为零，不原地 march。 */
      if (player.walkT == null) player.walkT = 0;
      const dxReal = player.x - preX;
      const dyReal = player.y - preY;
      const phaseDist = Math.hypot(dxReal, dyReal * 0.35);
      player.walkT += phaseDist * (0.5 / (85 * depthScale(player.y)));
    } else {
      player.vx = 0; player.vy = 0; player.speed = 0; player.moving = false;
    }
    camera.x = clamp(Math.round(player.x - W / 2), 0, Math.max(0, WORLD_W - W));

    /* 气泡与粒子推进：气泡上浮后在世界顶部重生，粒子自然衰减 */
    for (const b of bubbles) {
      b.y -= b.vy * dt;
      b.x += Math.sin(t * 0.8 + b.phase) * 6 * dt;
      if (b.y < 180) { b.y = WALK_BOTTOM + Math.random() * 40; b.x = Math.random() * WORLD_W; }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 120 * dt; p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  /* ============================ 渲染 ============================ */

  function render(ctx: CanvasRenderingContext2D) {
    if (!ctx) return;
    /* 背景必须在 translate(-camera.x) 之内画：drawBackdrop 内部按世界坐标
     * 以 camera.x 为屏幕左缘落笔（与养鱼场 drawWorldBackdrop 同约定），
     * 平移后全屏背景屏幕左缘恒为 0、云层以 -0.65·camera.x 向左视差。
     * 若挪到平移之外先画，背景会整体多加一份 +camera.x，向右行走时反而
     * 向右漂移并移出画面；顶栏与面板在 restore 后按屏幕坐标画。 */
    ctx.save();
    ctx.translate(-Math.round(camera.x), 0);
    drawBackdrop(ctx);
    drawGround(ctx);
    drawBubblesLayer(ctx);
    drawWorldSorted(ctx);
    drawParticlesLayer(ctx);
    drawSleepOverlay(ctx);
    ctx.restore();
    drawTopBar(ctx);
    if (panel) drawPanel(ctx);
  }

  /* 天空单向飘云（与养鱼场同一画法）：向左漂移绕屏轮播、视差 0.35，积云由两排圆
   * 叠成（下排冷灰阴影面、上排纯白）。位置由场景钟 t 与相位常数确定性算出，
   * 不写状态；画在背景图/渐变之后、远景剪影之前。 */
  const HUB_SKY_CLOUDS: Array<[number, number, number, number]> = [ // [相位, y, 体量, 速度 px/s]
    [120, 84, 1.0, 16],
    [540, 140, 0.72, 11],
    [920, 64, 0.62, 20],
    [1260, 118, 0.9, 14],
    [300, 182, 0.55, 10],
  ];
  const CLOUD_PUFFS: Array<[number, number, number]> = [ // [dx, dy, r]，相对团心
    [-32, 7, 19], [-11, 0, 26], [12, 2, 24], [31, 8, 16],
    [-19, -9, 18], [1, -14, 22], [19, -8, 15], [4, -24, 13],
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
  function drawHubSkyClouds(ctx: CanvasRenderingContext2D) {
    const tile = W + 420;
    for (const [phase, cy, cs, spd] of HUB_SKY_CLOUDS) {
      const sx = (((phase - t * spd - camera.x * 0.65) % tile) + tile) % tile - 210;
      drawPuffCloud(ctx, camera.x + sx, cy, cs);
    }
  }

  function drawBackdrop(ctx: CanvasRenderingContext2D) {
    /* 据点是海边横街：天空 → 远海地平线 → 远山剪影（下方既有视差层）→ 地面。
     * 旧版整屏借用餐厅内景（scene:restaurant_day，含室内墙面/落地窗/吊灯），
     * 建筑间隙里露出来的全是餐厅内部，与横街设定冲突，故退役为程序天海横带。 */
    const sky = ctx.createLinearGradient(camera.x, 0, camera.x, 340);
    sky.addColorStop(0, '#6fa8c8');
    sky.addColorStop(0.7, '#a8c8d8');
    sky.addColorStop(1, '#cfe0da');
    ctx.fillStyle = sky;
    ctx.fillRect(camera.x, 0, W, 340);
    drawHubSkyClouds(ctx);
    /* 远海：地平线 340 → 草地起点 470 之间铺海面带，下方远山剪影再压一层在它前面 */
    const sea = ctx.createLinearGradient(camera.x, 340, camera.x, 470);
    sea.addColorStop(0, '#3d7fa8');
    sea.addColorStop(1, '#5d9a8a');
    ctx.fillStyle = sea;
    ctx.fillRect(camera.x, 340, W, 130);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    for (let i = 0; i < 26; i++) {
      const gx = camera.x + ((i * 173 + Math.floor(t * 3) * (1 + (i % 3)) * 6) % (W + 80)) - 40;
      const gy = 352 + ((i * 97) % 104);
      ctx.fillRect(gx, gy, 18 + (i % 4) * 7, 2);
    }
    /* 远景剪影（视差层） */
    ctx.save();
    ctx.fillStyle = 'rgba(70,100,95,0.5)';
    ctx.beginPath();
    ctx.moveTo(camera.x - 40, 330);
    for (let x = -40; x <= W + 40; x += 80) {
      const wx = x + camera.x * 0.6;
      const peak = 298 - ((Math.floor(wx / 80) % 3) * 18) - ((x % 160) < 80 ? 0 : 14);
      ctx.lineTo(camera.x + x, peak);
      ctx.lineTo(camera.x + x + 40, 318);
    }
    ctx.lineTo(camera.x + W + 40, 360);
    ctx.lineTo(camera.x - 40, 360);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawGround(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#6d8a52';
    ctx.fillRect(camera.x - 40, 470, W + 80, H - 470);
    ctx.fillStyle = '#9a8a68';
    ctx.fillRect(camera.x - 40, WALK_TOP, W + 80, WALK_BOTTOM - WALK_TOP + 14);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    for (let x = Math.floor(camera.x / 96) * 96; x < camera.x + W + 96; x += 96) {
      ctx.fillRect(x, WALK_TOP + 24, 72, 12);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(camera.x - 40, WALK_BOTTOM + 12, W + 80, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let x = Math.floor(camera.x / 137) * 137; x < camera.x + W + 160; x += 137) {
      ctx.fillRect(x, WALK_TOP - 4, 26, 5);
    }
  }

  /* 模型楼单件绘制（与 village 的 drawVillagePiece 同口径）：按 HUB_LAYOUT 给定的
   * 画布宽高取运行时模型帧（固定取景口径缺省走整轮并集包围盒），像素化通道
   * 画上去并在 plank 上按建筑名落字，取不到模型帧返回 false 让调用方走色块兜底。
   * 取景口径与 Village 的 drawVillagePiece 一致：rectH 比视觉高多出 12% 的
   * pad，宽再多 5%，模型本体按 fitExtent 在 rect 内居中，视觉高 visualH
   * 才是本体在画布上的实占高，baseY 贴的是本体脚线。上一版按 visualH 直接
   * 取景时，pad 全落在画布外侧，脚线被顶高了 6% 并让锚点纵向错位近 9px。
   * 横牌字由锚点换算：三类牌（建筑横牌、入口大牌、渡口牌）的中心与牌宽都已
   * 写进规格 anchors，anchorPx 按同一取景换算到画布，几何改版后文字不脱位。 */
  function drawHubPiece(ctx: CanvasRenderingContext2D, key: string, cx: number, baseY: number, visualH: number, aspect: number, flip: boolean, phaseOff: number): boolean {
    if (!deps.model || !deps.model.modelFrame) return false;
    const rectH = Math.max(8, Math.round(visualH * 1.12));
    const rectW = Math.max(8, Math.round(rectH * aspect * 1.05));
    let cv: HTMLCanvasElement | null = null;
    try { cv = deps.model.modelFrame(key, rectW, rectH, t + (phaseOff || 0)); } catch (e) { cv = null; }
    if (!cv) return false;
    const top = baseY - visualH - (rectH - visualH) / 2;
    ctx.save();
    ctx.translate(Math.round(cx), 0);
    if (flip) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = false;
    const drewPx = !!(deps.model.drawPixelated && deps.model.drawPixelated(ctx, cv, 0, 0, cv.width, cv.height, -Math.round(rectW / 2), Math.round(top), rectW, rectH));
    if (!drewPx) ctx.drawImage(cv, -rectW / 2, top, rectW, rectH);
    ctx.restore();
    return true;
  }

  /* 在模型横牌上叠建筑名：锚点经模型帧口的 modelAnchorPx 按 drawHubPiece 的
   * rect 取景换算（rectW/rectH 同公式，与取帧共用同一套 fitExtent），取不到
   * 锚点时按建筑横牌的相对位置兜底（自脚线量起 49%）。
   * 字号受两个上限约束：牌高比例（17px 封顶，与色块版 15px 观感一致）和牌宽
   * 除以字数（长名自动缩小），下限 9px——渡口竖牌只有约 46px 宽，五字名在
   * 9px 时约 45px 刚好装下，再小就读不清了。 */
  function drawSignText(ctx: CanvasRenderingContext2D, key: string, cx: number, baseY: number, visualH: number, aspect: number, label: string) {
    const rectH = Math.max(8, Math.round(visualH * 1.12));
    const rectW = Math.max(8, Math.round(rectH * aspect * 1.05));
    const h = Math.round(visualH);
    let anchor: { cx: number; cy: number; w?: number; h?: number } | null = null;
    try {
      const ap = deps.model && typeof deps.model.modelAnchorPx === 'function'
        ? deps.model.modelAnchorPx(key, 'sign', rectW, rectH)
        : null;
      if (ap) anchor = ap;
    } catch (e) { anchor = null; }
    const top = baseY - visualH - (rectH - visualH) / 2;
    const tx = anchor ? cx - rectW / 2 + anchor.cx : cx;
    const ty = anchor ? top + anchor.cy : baseY - h * 0.49;
    const tw = anchor && anchor.w ? anchor.w : Math.round(rectW * 0.42);
    let size = clamp(Math.round(tw * 0.24), 11, 17);
    if (label.length > 0) size = Math.max(9, Math.min(size, Math.round(tw / (label.length * 1.02))));
    text(ctx, label, Math.round(tx), Math.round(ty + size * 0.36), size, '#5a3d1e', 'center', 'bold');
  }

  /* 世界层按脚线交错排序：建筑（墙根 516）、玩家（当前行走纵深）、前景灯笼
   * （690，比行走带下沿 642 还靠前）三类同表按脚线升序绘制——脚线小的先画
   * （远），脚线大的后画（近）。玩家走到后沿 500 时排在建筑之前，建筑遮住
   * 其脚踝一线；走到前沿则盖在建筑前面；前景灯笼永远在最后，压住过路时
   * 的小腿，构成相机前的第四层。旧版是建筑→气泡→浮尘→玩家固定顺序，
   * 玩家无论站多深都盖住所有建筑。 */
  const HUB_FRONT_LAMPS = [245, 745, 1245, 1745, 2245, 2745, 3245, 3745];
  function drawWorldSorted(ctx: CanvasRenderingContext2D) {
    const near = nearSpot();
    const items: Array<{ y: number; draw: () => void }> = [];
    for (const b of BUILDINGS) {
      const lay = HUB_LAYOUT[b.id];
      const baseY = lay ? lay.baseY : 516;
      items.push({
        y: baseY,
        draw: () => {
          const isNear = near === b;
          const isPanelOpen = !!(panel && BUILDINGS.find(x => x.panel === panel!.type) === b);
          let drewModel = false;
          if (lay) {
            drewModel = drawHubPiece(ctx, lay.key, b.x, lay.baseY, lay.h, lay.aspect, !!lay.flip, lay.phase || 0);
            if (drewModel) {
              drawSignText(ctx, lay.key, b.x, lay.baseY, lay.h, lay.aspect, b.name);
              drawBuildingOverlay(ctx, b, isNear, isPanelOpen, lay.baseY - lay.h);
            }
          }
          if (!drewModel) {
            const f = buildingFrame(b);
            drawBuildingFrame(ctx, b, f.x, f.w, isNear, isPanelOpen);
          }
        },
      });
    }
    for (const lx of HUB_FRONT_LAMPS) {
      items.push({
        y: 690,
        draw: () => {
          /* 前景路灯：复用鲛人村灯笼杆单模（同为正面朝相机直渲染件）；取不到帧
           * 回落一根程序灯杆，保证前景层不因模型缺失整层消失。 */
          const drew = drawHubPiece(ctx, 'scene:village_lantern_post', lx, 690, 128, 0.53, lx % 1000 === 745, 0);
          if (!drew) {
            ctx.fillStyle = '#2c2118';
            ctx.fillRect(lx - 3, 592, 6, 98);
            ctx.fillRect(lx - 14, 584, 28, 14);
            ctx.fillStyle = 'rgba(255,214,120,0.9)';
            ctx.fillRect(lx - 10, 588, 20, 8);
          }
        },
      });
    }
    if (player) {
      const py = player.y;
      items.push({ y: py, draw: () => drawPlayer(ctx) });
    }
    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
    /* 浮尘：近景低频粒子，画在世界排序之后（镜头前一层），位置由 t 确定性滚动 */
    ctx.fillStyle = 'rgba(255,244,200,0.4)';
    for (let i = 0; i < 22; i++) {
      const px = camera.x + ((i * 173 + Math.floor(t * 9) * (1 + (i % 3))) % (W + 120)) - 60;
      const py2 = 120 + ((i * 97) % 380);
      ctx.beginPath();
      ctx.arc(px, py2 + Math.sin(t * 0.7 + i) * 6, 1.6 + (i % 3) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 模型楼上的交互覆盖层：靠近脚下光圈、头顶浮字与 goto 图标，与色块版
   * drawBuildingFrame 的同路段等尺寸同位置（浮字以 lay 顶部为锚、交互判定
   * 半径不变），只换底图不换任何玩法命中口径。 */
  function drawBuildingOverlay(ctx: CanvasRenderingContext2D, b: BuildingDef, isNear: boolean, isPanelOpen: boolean, topY: number) {
    const baseY = BUILDING_FOOT_Y;
    /* 交互提示：近处建筑脚下光圈 + 头顶浮字 */
    if (isNear || isPanelOpen) {
      ctx.strokeStyle = isPanelOpen ? 'rgba(127,209,199,0.9)' : 'rgba(255,209,102,0.95)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(b.x, baseY + 6, 56, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (!panel) {
        const label = b.goto ? b.hint : '按 E ' + (b.name || '') + '';
        const bob = Math.round(Math.sin(t * 2.2 + b.x) * 3);
        const tw = Math.max(150, 60 + label.length * 13) + 16; // 补对称内边距：中点对齐时文字中心与框中心一致，不再右偏（旧式 `60+len*13` 只给左侧留了余量）
        roundRect(ctx, b.x - tw / 2, topY - 104 + bob, tw, 34, 10);
        ctx.fillStyle = 'rgba(8,25,38,0.9)';
        ctx.fill();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2;
        ctx.stroke();
        text(ctx, label, b.x, topY - 80 + bob, 15, '#ffe9b8', 'center', 'bold');
      }
    }
    /* goto 建筑的图标 */
    if (b.goto && b.id !== 'village') {
      const key = b.id === 'dock' ? 'ui:icon_boat' : b.id === 'farm' ? 'ui:icon_farm' : b.id === 'restaurant' ? 'ui:icon_restaurant' : b.id === 'ferry' ? 'ui:icon_ferry' : null;
      if (key) drawIcon(ctx, key, b.x - 20, topY - 44, 40);
    }
  }

  function drawBuildingFrame(ctx: CanvasRenderingContext2D, b: BuildingDef, x: number, w: number, isNear: boolean, isPanelOpen: boolean) {
    /* 回落色块与模型路同脚线（墙根 516）同高（布局 h）：旧版写死 386..642，
     * 与模型路错位整整一层人行道。 */
    const lay = HUB_LAYOUT[b.id];
    const baseY = lay ? lay.baseY : 516;
    const h = lay ? lay.h : 158;
    const topY = baseY - h;
    /* 建筑木框 + 砖墙：颜色按 id 微调，近处发光、打开面板时高亮描边 */
    const palette: Record<string, [string, string, string]> = {
      entrance: ['#7a5c3a', '#5f4630', '#3d2c1c'],
      shop: ['#8a5a30', '#6d4523', '#4a2e16'],
      workshop: ['#5b4a6e', '#463458', '#2d2138'],
      amulet: ['#2f6f76', '#24565c', '#163a3f'],
      material: ['#6b6f4e', '#565a3e', '#383c28'],
      codex: ['#7d5c3d', '#64472e', '#42301e'],
      board: ['#7a6a4a', '#5f5138', '#3e3424'],
      dock: ['#4a6a7a', '#3a5462', '#263a44'],
      camera: ['#6a4a5e', '#543a4a', '#382634'],
      farm: ['#5e7a3c', '#4a612e', '#323e20'],
      ferry: ['#3c6a7a', '#2e5462', '#1e3842'],
      arcade: ['#3a4a6e', '#2e3a56', '#1e2838'],
      restaurant: ['#8a4a3a', '#6e3a2e', '#4a261e'],
      sleep: ['#4a3a5e', '#3a2e4a', '#261e32'],
      village: ['#3c5a4a', '#2e463a', '#1e3026'],
    };
    const pal = palette[b.id] || palette.shop;
    ctx.fillStyle = pal[2];
    ctx.fillRect(x, topY, w, h);
    ctx.fillStyle = pal[1];
    ctx.fillRect(x, topY, w, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, topY, 10, h);
    /* 屋顶：三层台阶 */
    ctx.fillStyle = pal[2];
    ctx.fillRect(x - 14, topY - 22, w + 28, 22);
    ctx.fillStyle = pal[1];
    ctx.fillRect(x - 8, topY - 40, w + 16, 20);
    ctx.fillStyle = pal[0];
    ctx.fillRect(x + 6, topY - 56, w - 12, 18);
    /* 门 */
    const doorW = Math.min(56, w * 0.32);
    const doorH = 86;
    ctx.fillStyle = pal[2];
    ctx.fillRect(b.x - doorW / 2, baseY - doorH, doorW, doorH);
    ctx.fillStyle = 'rgba(255,214,120,0.28)';
    ctx.fillRect(b.x - doorW / 2 + 6, baseY - doorH + 10, doorW - 12, 5);
    /* 窗：暖光 */
    const winY = topY + 46;
    ctx.fillStyle = '#f2c14e';
    ctx.globalAlpha = 0.85;
    ctx.fillRect(x + 18, winY, 30, 26);
    ctx.fillRect(x + w - 48, winY, 30, 26);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(x + 31, winY, 4, 26);
    ctx.fillRect(x + w - 35, winY, 4, 26);
    /* 招牌：木牌 + 建筑名（比只用中文缩写更易定位） */
    ctx.fillStyle = '#4a3a22';
    ctx.fillRect(b.x - 78, baseY - 112, 156, 32);
    ctx.fillStyle = '#6b5330';
    ctx.fillRect(b.x - 72, baseY - 106, 144, 20);
    text(ctx, b.name, b.x, baseY - 90, 15, '#ffe9b8', 'center', 'bold');
    /* 交互提示：近处建筑脚下光圈 + 头顶浮字 */
    if (isNear || isPanelOpen) {
      ctx.strokeStyle = isPanelOpen ? 'rgba(127,209,199,0.9)' : 'rgba(255,209,102,0.95)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(b.x, baseY + 6, 56, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      if (!panel) {
        const label = b.goto ? b.hint : '按 E ' + (b.name || '') + '';
        const bob = Math.round(Math.sin(t * 2.2 + b.x) * 3);
        const tw = Math.max(150, 60 + label.length * 13) + 16; // 补对称内边距：中点对齐时文字中心与框中心一致，不再右偏（旧式 `60+len*13` 只给左侧留了余量）
        roundRect(ctx, b.x - tw / 2, topY - 104 + bob, tw, 34, 10);
        ctx.fillStyle = 'rgba(8,25,38,0.9)';
        ctx.fill();
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2;
        ctx.stroke();
        text(ctx, label, b.x, topY - 80 + bob, 15, '#ffe9b8', 'center', 'bold');
      }
    }
    /* goto 建筑的图标 */
    if (b.goto && b.id !== 'village') {
      const key = b.id === 'dock' ? 'ui:icon_boat' : b.id === 'farm' ? 'ui:icon_farm' : b.id === 'restaurant' ? 'ui:icon_restaurant' : b.id === 'ferry' ? 'ui:icon_ferry' : null;
      if (key) drawIcon(ctx, key, b.x - 20, topY - 44, 40);
    }
  }

  function drawBubblesLayer(ctx: CanvasRenderingContext2D) {
    for (const b of bubbles) {
      ctx.strokeStyle = 'rgba(190,240,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawParticlesLayer(ctx: CanvasRenderingContext2D) {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawPlayer(ctx: CanvasRenderingContext2D) {
    if (!player) return;
    const p = player;
    const s = depthScale(p.y);
    const moving = !!p.moving;
    /* 统一走 Actors 管道（与 village 同尺寸、同极性）：据点日常戴夫 120×160，
     * pose 按移动中/站定二选一。步态相位走按位移派生的 walkT（停步即冻结，
     * 不再用场景钟 t——那会让站定时行走相位也前进）；站定时喂场景钟 t 走呼吸。
     * 极性 farming 侧已统一为「模型朝左、朝右翻转」，这里入参 flip = 面向右。 */
    if (deps.actors && typeof deps.actors.drawCharacter === 'function') {
      deps.actors.drawCharacter(ctx, 'dave', moving ? 'walk' : 'stand', {
        x: p.x,
        y: p.y + 4,
        w: 120 * s,
        h: 160 * s,
        anchor: 'feet',
        flip: p.facing > 0,
        tSec: moving ? (p.walkT || 0) : t,
        transition: true,
        shadow: true,
      });
    }
  }

  function drawSleepOverlay(ctx: CanvasRenderingContext2D) {
    if (sleepPending <= 0 || !player) return;
    /* 睡觉动画：戴夫躺下 + Z 字上浮（0.85s 一段，结束后 finished 翻 goto:sleep）。
     * Alpha 随倒计时淡出到黑底，让切场景不突兀。 */
    const k = clamp(1 - sleepPending / 0.85, 0, 1);
    const zx = player.x - camera.x + 30;
    const zy = player.y - 120 - k * 18;
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#2b2416';
    ctx.font = 'bold 26px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Z z z', zx, zy);
    ctx.fillStyle = 'rgba(0,0,0,' + (k * 0.65).toFixed(3) + ')';
    ctx.fillRect(camera.x, 0, W, H);
    ctx.restore();
  }

  function drawTopBar(ctx: CanvasRenderingContext2D) {
    /* 屏幕层（restore 后），不减镜头 */
    const x = 24, y = 18, w = W - 48, h = 64;
    roundRect(ctx, x, y, w, h, 12);
    ctx.fillStyle = 'rgba(8,25,38,0.85)';
    ctx.fill();

    text(ctx, '据点大厅', x + 20, y + 40, 22, '#ffcf5c', 'left', 'bold');

    const st = S;
    const pieces: string[] = [];
    if (st) {
      pieces.push('第 ' + Math.round(num(st.day, 1)) + ' 天');
      pieces.push('现金 ' + fmt(st.cash) + ' 円');
      pieces.push('信任度 ' + trustOf(st));
    }
    text(ctx, pieces.join(' · '), x + 170, y + 40, 16, '#dceef7');

    /* 交互提示（无面板且近建筑时） */
    if (!panel) {
      const spot = nearSpot();
      if (spot) {
        const label = spot.goto ? spot.hint : ('按 E 打开' + spot.name);
        text(ctx, label, x + w - 340, y + 40, 15, '#9fd3e8', 'right', 'bold');
      }
      text(ctx, 'WASD/方向键移动 · E 交互', x + w - 20, y + 40, 13, 'rgba(190,224,238,0.75)', 'right');
    }
  }

  function drawPanel(ctx: CanvasRenderingContext2D) {
    if (!panel) return;
    const P = PANEL_RECT;

    ctx.save();
    ctx.fillStyle = 'rgba(2,10,14,0.76)';
    ctx.fillRect(0, 0, W, H);

    roundRect(ctx, P.x, P.y, P.w, P.h, 18);
    ctx.fillStyle = 'rgba(8,32,42,0.98)';
    ctx.fill();
    ctx.strokeStyle = '#2f7f96';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    roundRect(ctx, P.x, P.y, P.w, P.h, 18);
    ctx.clip();
    ctx.fillStyle = '#114a5e';
    ctx.fillRect(P.x, P.y, P.w, 78);
    ctx.restore();

    text(ctx, panel.title, P.x + 28, P.y + 46, 25, '#eaf7fb', 'left', 'bold');
    if (panel.subtitle) text(ctx, panel.subtitle, P.x + 28, P.y + 68, 13, '#9fd3e8');

    /* 关闭按钮（E/Esc 也可关） */
    const cb = { x: P.x + P.w - 108, y: P.y + 22, w: 84, h: 34 };
    roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();
    text(ctx, '关闭', cb.x + cb.w / 2, cb.y + 23, 15, '#eaf7fb', 'center', 'bold');

    /* 说明区 */
    let y = P.y + 104;
    for (const line of panel.lines) {
      const rows = wrapText(ctx, line, P.w - 72, 15);
      for (const ln of rows) {
        text(ctx, ln, P.x + 32, y, 15, '#bfe3ef');
        y += 24;
      }
    }
    y += 6;

    /* 条目区：与 panelVisibleRows/rowY 同几何，滚动时只画可见行；
     * 滚动条在右侧（hotel 场景里滚轮事件处理） */
    const vis = panelVisibleRows();
    const start = clamp(panelScroll, 0, maxPanelScroll());
    for (let i = 0; i < vis; i++) {
      const ri = start + i;
      if (ri >= panel.rows.length) break;
      const row = panel.rows[ri];
      const r = { x: P.x + 26, y: rowY(ri), w: P.w - 52, h: ROW_H - 8 };
      const hovered = hover.x >= r.x && hover.x <= r.x + r.w && hover.y >= r.y && hover.y <= r.y + r.h;

      roundRect(ctx, r.x, r.y, r.w, r.h, 10);
      ctx.fillStyle = row.disabled ? 'rgba(18,48,60,0.55)' : (hovered ? '#1a5668' : '#123a48');
      ctx.fill();
      ctx.strokeStyle = row.disabled ? 'rgba(120,150,160,0.30)' : 'rgba(89,170,190,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      text(ctx, String(ri + 1), r.x + 18, r.y + 34 - 4, 15, 'rgba(160,206,222,0.7)', 'left', 'bold');
      text(ctx, clipText(ctx, row.label || '', r.w - 240, 18, true), r.x + 44, r.y + 26, 18,
        row.disabled ? 'rgba(210,225,232,0.75)' : '#eaf7fb', 'left', 'bold');
      text(ctx, clipText(ctx, row.desc || '', r.w - 240, 13), r.x + 44, r.y + 46, 13,
        row.disabled ? 'rgba(160,196,208,0.55)' : '#9fc3d0');

      const bw = 104;
      const bx = r.x + r.w - bw - 14;
      const by = r.y + 11;
      roundRect(ctx, bx, by, bw, 34, 9);
      ctx.fillStyle = row.disabled ? 'rgba(90,110,120,0.35)' : 'rgba(255,209,102,0.92)';
      ctx.fill();
      text(ctx, row.disabled ? '不可用' : '选择', bx + bw / 2, by + 23, 14,
        row.disabled ? 'rgba(220,235,240,0.6)' : '#2b2416', 'center', 'bold');
    }

    /* 滚动条 */
    const total = panel.rows.length;
    if (total > vis) {
      const trackH = P.h - 160;
      const thumbH = Math.max(36, trackH * vis / total);
      const thumbY = P.y + 130 + (trackH - thumbH) * (start / Math.max(1, maxPanelScroll()));
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      roundRect(ctx, P.x + P.w - 18, P.y + 130, 8, trackH, 4);
      ctx.fill();
      ctx.fillStyle = 'rgba(127,209,199,0.8)';
      roundRect(ctx, P.x + P.w - 18, thumbY, 8, thumbH, 4);
      ctx.fill();
    }

    if (panel.footer) {
      text(ctx, clipText(ctx, panel.footer, P.w - 72, 12), P.x + 32, P.y + P.h - 22, 12, 'rgba(150,190,204,0.8)');
    }
    ctx.restore();
  }

  /* ============================ 输入 ============================ */

  function onKey(e: KeyLike) {
    if (!e || finished) return;
    const code = e.code || e.key || '';
    if (!code) return;
    keys[code] = true;
    if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Space') {
      if (e.preventDefault) e.preventDefault();
    }
    const now = nowMs();
    if (now - num(keyGuard[code], 0) < 45) return;
    keyGuard[code] = now;

    if (panel) {
      if (code === 'Escape' || code === 'KeyE' || code === 'KeyQ') { closePanel(); sfx('menu'); return; }
      if (code === 'ArrowDown' || code === 'KeyS') { panelScroll = clamp(panelScroll + 1, 0, maxPanelScroll()); return; }
      if (code === 'ArrowUp' || code === 'KeyW') { panelScroll = clamp(panelScroll - 1, 0, maxPanelScroll()); return; }
      if (code === 'PageDown') { panelScroll = clamp(panelScroll + panelVisibleRows(), 0, maxPanelScroll()); return; }
      if (code === 'PageUp') { panelScroll = clamp(panelScroll - panelVisibleRows(), 0, maxPanelScroll()); return; }
      const idx = code.indexOf('Digit') === 0 ? Number(code.slice(5)) : (code.indexOf('Numpad') === 0 ? Number(code.slice(6)) : 0);
      if (idx > 0) {
        const row = panel.rows[panelScroll + idx - 1];
        if (row && row.action && !row.disabled) {
          const type = panel.type;
          const changing = applyPanelAction(row.action);
          if (actionHandler) { try { actionHandler([row.action]); } catch (err) {} }
          if (!changing && !finished) {
            const spot = BUILDINGS.find(b => b.panel === type) || { name: '', panel: type } as BuildingDef;
            const rebuilt = rebuildPanel(type, spot);
            if (rebuilt) panel = rebuilt;
          }
        }
      }
      return;
    }

    if (code === 'KeyE' || code === 'Enter') {
      const spot = nearSpot();
      if (spot) openPanelFor(spot);
      return;
    }
    if (code === 'KeyQ' || code === 'Escape') { stop(); }
  }
  function onKeyUp(e: KeyboardEvent) { if (e && e.code) keys[e.code] = false; }

  function canvasPos(e: { clientX: number; clientY: number }) {
    const cv = boundCanvas || (document.getElementById('game-canvas') as HTMLCanvasElement | null);
    if (!cv) return { x: 0, y: 0 };
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }
  function onMoveEvt(e: MouseEvent) { const p = canvasPos(e); hover.x = p.x; hover.y = p.y; }
  function onClickEvt(e: MouseEvent) { const p = canvasPos(e); onClick(p.x, p.y); }
  function onWheelEvt(e: WheelEvent) {
    if (!panel) return;
    if (e.preventDefault) e.preventDefault();
    const d = e.deltaY > 0 ? 1 : -1;
    panelScroll = clamp(panelScroll + d, 0, maxPanelScroll());
  }

  /* ============================ 对外接口 ============================ */

  function hudData(): HudData | null {
    const st = S;
    if (!st) return null;
    const spot = started && !finished ? nearSpot() : null;
    return {
      mode: 'hub',
      day: num(st.day, 1),
      cash: num(st.cash, 0),
      debt: num(st.debt, 0),
      phase: String(st.phase || 'morning'),
      trust: trustOf(st),
      trustMax: 10,
      unlocked: !!(st.village && st.village.unlocked),
      drone: hasDrone(st),
      near: spot ? spot.id : null,
      panel: panel ? panel.type : null,
      arcade: arcadeUnlocked(st),
      questsDone: questsDone(st),
      questsTotal: questsTotal(st),
      chapter: chapterOf(st),
      completedChapters: completedChaptersOf(st),
      goto: result && result.goto ? String(result.goto) : null,
    };
  }

  function openPanelById(id: string): boolean {
    if (!id || !started || finished) return false;
    const want = id === 'photos' ? 'camera' : id;
    const spot = BUILDINGS.find(function (b) { return b.id === want; }) || BUILDINGS.find(function (b) { return b.panel === want; });
    if (!spot) return false;
    openPanelFor(spot);
    return true;
  }

  return {
    start: start,
    update: update,
    render: render,
    onKey: onKey,
    onClick: onClick,
    stop: stop,
    hudData: hudData,
    openPanelById: openPanelById,
    setActionHandler: function (fn: ActionHandler | null) { actionHandler = typeof fn === 'function' ? fn : null; },

    get finished() { return finished; },
    get result() { return result; },
    /* 验收调试出口：只读暴露当前面板的行表，测试按 action 类型找行，
     * 不必猜画布几何。正式玩法不读它。 */
    get panelOpen() { return !!panel; },
    get debugPanel() {
      if (!panel) return null;
      return {
        type: panel.type || null,
        scroll: panelScroll,
        rows: panel.rows.map(r => ({ label: r.label, action: r.action || null, disabled: !!r.disabled })),
        visible: panel.rows.reduce((acc: DebugPanel['visible'], r, i) => {
          if (i >= panelScroll && i < panelScroll + panelVisibleRows()) acc.push({ i, label: r.label, action: r.action || null, disabled: !!r.disabled, y: rowY(i) + 24 });
          return acc;
        }, []),
      } as DebugPanel;
    },
  };
}
