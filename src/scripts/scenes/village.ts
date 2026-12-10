/**
 * 鲛人村场景 + 村庄任务系统 — 由旧 src/js/village.js 迁入，行为与数值逐条对齐。
 *
 * 为什么单独成模块：鲛人村是「任务 / 信任度 / 村庄服务」的集散地，它既不是
 * 潜水也不是餐厅，但任务奖励必须回写同一份存档 S。因此本模块承担三件事：
 *   1. 场景：1280x720 的村庄可走场景，方向键移动，靠近 NPC 按 E 交互。画面由
 *      独立 3D 组件拼合（洞窟背景 bg_village、地面条带、各建筑/灯笼/道具单模），
 *      摆放真源是本文件的拼装表（FILLER_HOUSES/BACK_PROPS/FRONT_PROPS 等），
 *      WebGL 不可用时各组件回落同位置的 Canvas 画法。
 *   2. 任务：checkQuest(S, ctx) 是纯判定函数。潜水/主控在捕鱼、采集、击败
 *      Boss 之后调用它，把 DATA.quests 的 req 换算成进度并结算奖励。
 *   3. 服务：柯布拉（无人机）、铁匠（武器强化）、村长（任务板）、游戏厅入口。
 *
 * 契约（FULL_SPEC.md §2/§3）：
 *   Village.start({S}) / update(dt) / render(ctx) / onKey(e) / onClick(x,y)
 *   Village.finished / result / stop() / hudData / checkQuest(S, ctx)
 *   以及 acceptQuest(st, id)、hasDrone(st)、debugState（验收快照）。
 *
 * 与旧版的差异只有依赖入口：DATA/UI/SFX/Save/Assets/Actors/Game.S 改走
 * SceneDeps（deps.data/ui/sfx/save/assets/actors/model/getState），不再读
 * 裸全局；UI.dialog 与 UI.toast 在 UiFeedbackPort 上只有 toast，故
 * showDialog 的旧行为保留：deps.ui 没有 dialog 方法时按旧版走 toast 兜底
 * （首行「名字：文案」），有 dialog 时优先委托。模块由 createVillage
 * 工厂创建，组合根统一把它挂到 window.Village 兼容面（见 globals A11/A16）。
 */
import type { SceneDeps } from '../support/ports';
import type { GameState, GameData, QuestDef, VillagerDef } from '../support/types';

/* ---- 本地形状（与旧版运行期数据逐字段对齐） ---- */
interface KeyLike {
  code?: string;
  key?: string;
  type?: string;
  preventDefault?: () => void;
}
interface NpcSpot {
  id: string;
  kind: string;
  name: string;
  role: string;
  desc: string;
  x: number;
  y: number;
}
interface PanelAction {
  a: string;
  id?: string;
  name?: string;
}
interface PanelRow {
  label: string;
  tag?: string;
  tagColor?: string;
  desc?: string;
  right?: string;
  disabled: boolean;
  action: PanelAction | null;
}
interface PanelState {
  type: string;
  npcId: string | null;
  title: string;
  subtitle: string;
  lines: string[];
  rows: PanelRow[];
  footer: string;
}
interface HitRect {
  x: number;
  y: number;
  w: number;
  h: number;
  action: PanelAction;
}
interface PlayerState {
  x: number;
  y: number;
  facing: number;
  walk: number;
  moving: boolean;
  _px: number;
  _py: number;
}
interface VillageResult {
  trust: number;
  completedQuests: string[];
  completed: Array<{ id: string; name: string; type: string; reward: QuestDef['reward']; unlocks: string[] }>;
  cash: number;
  unlocked: boolean;
  drone: boolean;
  goto: { minigame: string } | null;
  reason: string;
}
interface CompletedEntry {
  id: string;
  name: string;
  type: string;
  reward: QuestDef['reward'];
  unlocks: string[];
}
interface QuestCtx {
  fish?: unknown;
  mat?: unknown;
  boss?: unknown;
  zone?: unknown;
}
interface QuestNeed {
  kind: string;
  id: string;
  n: number;
}
interface DialogCapableUi {
  dialog?: (lines: unknown) => unknown;
}
/** 存档里村民兼容的最小形状（fallbackState 只给子集，ensureState 就地补齐）。 */
type VillageState = GameState;

export interface VillageApi {
  start(opts?: { S?: GameState | null }): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onKey(e: KeyLike): void;
  onClick(x: number, y: number): void;
  stop(): void;
  readonly finished: boolean;
  readonly result: VillageResult | null;
  readonly hudData: {
    trust: number;
    trustMax: number;
    trustNext: number;
    unlocked: boolean;
    questsTotal: number;
    questsDone: number;
    cash: number;
    day: number;
    chapter: number;
    completedChapters: number[];
    drone: boolean;
    arcade: boolean;
    near: string | null;
    panel: string | null;
    finished: boolean;
  };
  readonly debugState: {
    started: boolean;
    finished: boolean;
    trust: number;
    unlocked: boolean;
    panel: string | null;
    near: string | null;
    player: { x: number; y: number } | null;
    npcs: Array<{ id: string; name: string; x: number }>;
    visitCompleted: string[];
  };
  checkQuest(targetS?: GameState | null, ctx?: QuestCtx): CompletedEntry[];
  acceptQuest(stIn: GameState | null | undefined, id: string): void;
  hasDrone(st?: GameState | null): boolean;
}

export function createVillage(deps: SceneDeps): VillageApi {
  /* ============================ 场景与数值常量 ============================ */

  const W = 1280;                       // 画布逻辑宽（契约固定）
  const H = 720;                        // 画布逻辑高（契约固定）
  const WORLD_W = 1780;                 // 村庄横向总宽：比画布宽，相机跟随时有走路感
  const WALK_TOP = 520;                 // 可行走纵深带上沿（y 越小越靠里，画得越小）
  const WALK_BOTTOM = 642;              // 可行走纵深带下沿（贴地）
  const PLAYER_START = { x: 210, y: 604 };

  const CONFIG = {
    moveSpeed: 160,                     // px/s，村庄漫步速度：陆地行走新标定（画面高 160、景深 1 时每轮两步前进 85px、0.5s 一轮），与 hubscene/farm 同口径
    interactRange: 112,                 // 与 NPC/设施的交互半径（像素）
    villageUnlockTrust: 2,              // 信任度到 2：S.village.unlocked 置 true，村庄正式开放
    smithTrust: 2,                      // 铁匠只服务已获得村庄认可的客人
    arcadeTrust: 5,                     // 游戏厅看门人的门槛：信任度 5
    trustBarMax: 10,                    // 画布信任度条的最大格数（数值本身不封顶）
    weaponMaxLevel: 5,                  // 武器强化上限，与 DATA.upgrades.*.max 保持一致
    rowStep: 62,                        // 任务/强化列表每行占用的纵向像素
    startCamera: 0,
  };

  /* 铁匠强化价目表：下标 = 当前等级 - 1（1→2 用 [0]）。
   * 用材料 + 现金双重门槛，让潜水采集（贝壳/金属碎片/矿物/珍珠）有去处。 */
  const UPGRADE_COST = [
    { cash: 3000,  mats: { shell: 2 } },
    { cash: 8000,  mats: { shell: 3, scrap: 1 } },
    { cash: 16000, mats: { scrap: 3, mineral: 1 } },
    { cash: 30000, mats: { scrap: 5, pearl: 1 } },
  ];

  /* NPC 站位：按 DATA.villagers 的顺序依次落座；人数超出时自动往右排。
   * 站位放在可行走带里，保证玩家能走到身边触发交互。 */
  const NPC_SLOTS = [
    { x: 340, y: 606 },
    { x: 800, y: 596 },
    { x: 1140, y: 610 },
    { x: 1300, y: 600 },
    { x: 1500, y: 610 },
  ];

  /* 村庄固定设施：游戏厅入口与村口（离开村庄）。它们和 NPC 一样参与
   * 「靠近 → E」的交互，区别只是打开的面板/结束方式不同。 */
  const ARCADE: NpcSpot = { id: 'arcade', kind: 'arcade', name: '游戏厅', x: 1470, y: 600, role: '迷你游戏入口', desc: '' };
  const EXIT: NpcSpot = { id: 'exit',   kind: 'exit',   name: '村口',   x: 1700, y: 606, role: '离开村庄', desc: '' };

  /* ---- 鲛人村组件拼装表（2026-12-11 场景重构，唯一的摆放真源）----
   * 建筑、灯笼、洞窟背景、地面与道具已拆为独立 3D 单模（建造器在
   * tools/render3d/model/village-buildings.ts、village-lanterns.ts、
   * village-backdrop.ts，经 village-parts.ts 的 buildVillagePart 分发，
   * 清单条目在 tools/render3d/render.ts，键 scene:village_* / scene:bg_village）。
   * 每件组件原点贴地、正面朝相机；本表给出世界坐标 x、接地线 baseY、视觉高 h，
   * 宽由各模型实测包围盒宽高比 aspect 推出。拼合时按「远景小屋 → NPC 小屋 →
   * 游戏厅/村口门 → 村牌 → 灯笼 → 墙边道具」的画家顺序落位，前景道具
   * （FRONT_PROPS）在角色之后画，压出纵深。招牌文字由 Canvas 叠加在模型
   * 空白 plank 上，位置口径与模型侧一致（均按建筑高度比例、从地面算）：
   * 小屋牌心 51%、游戏厅招牌框 84% 与状态带 62%、村口门悬牌 68%、村牌大牌 70%。 */
  interface VillagePiece {
    key: string;      // 模型键（scene:village_*）
    x: number;        // 世界横坐标（组件中心）
    baseY: number;    // 接地线（画家纵深，越小越远）
    h: number;        // 视觉高（px）
    aspect: number;   // 模型宽÷高（实测包围盒）
    flip?: boolean;   // 水平镜像（同模型复用时换一边、也错开摆动相位）
    phase?: number;   // 动画相位偏移（秒，只取 0 / 0.5 两档免得缓存膨胀）
  }
  /* 巷道两侧的居民小屋（纯背景摆件，无交互）：baseY 比 NPC 小屋小一截表示退在巷后，
   * 与对应 NPC 小屋错开半个身位咬合，像沿巷排布的一排人家，而不是悬空的图标。 */
  const FILLER_HOUSES: VillagePiece[] = [
    { key: 'scene:village_hut_house2', x: 80,   baseY: 560, h: 148, aspect: 1.18 },
    { key: 'scene:village_hut_house',  x: 500,  baseY: 556, h: 140, aspect: 1.18, flip: true },
    { key: 'scene:village_hut_house2', x: 975,  baseY: 560, h: 146, aspect: 1.18, flip: true },
    { key: 'scene:village_hut_house',  x: 1305, baseY: 554, h: 138, aspect: 1.18 },
  ];
  /* 路灯站位：沿巷每 280px 一盏，与旧 Canvas 灯笼同一节奏；左右交替镜像，
   * 因为曲臂都朝同一侧探出，镜像后灯臂朝向交替、摆动相位也不再整齐划一。 */
  const LANTERN_POST_XS = [160, 480, 760, 1040, 1320, 1580];
  /* 墙边与空地散布道具（背后层，画在建筑之后、角色之前）：
   * 木桶木箱靠着铁匠铺与工坊的墙角，珊瑚海草填屋间空隙，蚌珠落在村长宅前水洼边。 */
  const BACK_PROPS: VillagePiece[] = [
    { key: 'scene:village_prop_kelp',  x: 95,   baseY: 572, h: 66, aspect: 0.96, flip: true },
    { key: 'scene:village_prop_crates', x: 262, baseY: 582, h: 64, aspect: 1.11, phase: 0.5 },
    { key: 'scene:village_prop_coral', x: 232,  baseY: 560, h: 56, aspect: 1.09 },
    { key: 'scene:village_prop_rocks', x: 660,  baseY: 562, h: 42, aspect: 1.84 },
    { key: 'scene:village_prop_crates', x: 715, baseY: 576, h: 58, aspect: 1.11 },
    { key: 'scene:village_prop_barrel', x: 882, baseY: 578, h: 62, aspect: 0.73 },
    { key: 'scene:village_prop_barrel', x: 1092, baseY: 574, h: 56, aspect: 0.73, flip: true },
    { key: 'scene:village_prop_clam',  x: 1218, baseY: 586, h: 50, aspect: 1.23 },
    { key: 'scene:village_prop_coral', x: 1388, baseY: 566, h: 54, aspect: 1.09, flip: true },
    { key: 'scene:village_prop_rocks', x: 1592, baseY: 570, h: 40, aspect: 1.84 },
  ];
  /* 前景道具（画在角色之后，压住画面下沿）：个头矮，只盖脚踝一线，
   * 是「相机前还有一层海草」的前景提示；避开 NPC 与设施站位本身。 */
  const FRONT_PROPS: VillagePiece[] = [
    { key: 'scene:village_prop_coral', x: 185,  baseY: 670, h: 48, aspect: 1.09, flip: true },
    { key: 'scene:village_prop_kelp',  x: 565,  baseY: 680, h: 58, aspect: 0.96 },
    { key: 'scene:village_prop_rocks', x: 905,  baseY: 666, h: 36, aspect: 1.84 },
    { key: 'scene:village_prop_clam',  x: 1262, baseY: 674, h: 44, aspect: 1.23 },
    { key: 'scene:village_prop_coral', x: 1525, baseY: 676, h: 50, aspect: 1.09 },
    { key: 'scene:village_prop_kelp',  x: 1695, baseY: 668, h: 54, aspect: 0.96, flip: true },
  ];

  /* 缺 DATA.villagers 时的兜底名单：保证场景里始终有可交互的人，
   * 而不是一张空背景。名字与 id 与 data.js 的正式表保持一致。 */
  const FALLBACK_VILLAGERS: VillagerDef[] = [
    { id: 'kobura', name: '柯布拉', role: '无人机解锁', icon: '', desc: '' },
    { id: 'smith',  name: '铁匠',   role: '武器强化', icon: '', desc: '' },
    { id: 'elder',  name: '村长',   role: '任务发布', icon: '', desc: '' },
  ];

  /* Boss 任务到存档 flag 的映射：checkQuest 在拿不到 ctx 时，用存档里的
   * 击败标记兜底，保证「打赢 Boss → 任务完成」不会因为调用方漏传 ctx 而丢。 */
  const BOSS_FLAGS: Record<string, string> = {
    kingcrab: 'bossKingcrab',
    megalodon: 'bossMegalodon',
    giantaniso: 'bossGiantAniso',
    greatwhite: 'bossGreatWhite',
    giantsquid: 'bossGiantSquid',
  };

  /* 本模块自己持有的文案表。GAME_SPEC 要求中文文案集中在 data.js，但本次
   * 任务只允许新增 village.ts，所以村庄专属对白放在这里，按 id 取用。 */
  const LINES = {
    welcome(elder: string) {
      return [
        { name: elder, text: '站住，陆地人。鲛人村不接待空手的客人。' },
        { name: '戴夫', text: '我带了胆子，也带了力气，够不够？' },
        { name: elder, text: '先去浅海抓十条沙丁鱼，再帮村里跑几趟腿。信任度到了 2，铁匠和游戏厅自然会考虑对你开门。' },
      ];
    },
    elderIntro: '村里的事，靠信任说话。完成委托能提升信任度，信任度到了，全村都给你方便。',
    koburaIntro: '无人机是我用沉船零件拼出来的，只交给能打赢巨镰帝王蟹的人。',
    smithIntro: '把材料带来，我就能把你的家伙事儿再打磨一个档次。',
    arcadeLocked: '游戏厅的灯亮着，可看门的老龟只放信任度 5 以上的客人进去。',
    arcadeOpen: '机器都通着电。直接点一台机器就能开玩（会离开村庄进游戏厅）。',
    noQuestData: '任务数据缺失，村里暂时没有委托可接。',
    noQuestMore: '暂时没有新的委托，先去海里闯闯再来。',
    exitConfirm: '你离开了鲛人村。',
    help: [
      '方向键 / WASD 在村里走动，靠近人或设施按 E 交互。',
      'T 随时打开任务板；面板里按数字键选择对应条目，ESC 关闭。',
      '信任度来自任务奖励：主线「浅海丰收」+1，支线「海底采集者」+1，Boss 任务 +2。',
      '信任度 2 解锁村庄与铁匠，信任度 5 解锁游戏厅；柯布拉的无人机看「第一次 Boss」是否完成。',
    ],
  };

  /* ============================ 模块状态 ============================ */

  let S: VillageState | null = null;   // 存档引用（外部传进来，模块直接读写村庄/任务字段）
  let pendingGoto: { minigame: string } | null = null; // 游戏厅直达请求：面板选好游戏后随 finish 结果交给主控跳场景
  let started = false;                 // start 之后、finish 之前为 true
  let finished = false;                // 本局是否已结束（离开村庄）
  let result: VillageResult | null = null; // finished 后给主控读的结果对象
  let player: PlayerState | null = null;
  let camera = { x: 0 };
  let npcs: NpcSpot[] = [];            // 归一化后的 NPC 实体（站位 + 展示信息）
  let keys: Record<string, boolean> = {}; // 键盘按下状态（keydown/keyup 都记录）
  let keyGuard: Record<string, number> = {}; // code → 上次动作时间，过滤重复/转发造成的双触发
  let panel: PanelState | null = null; // 当前打开的面板 { type, npcId, title, lines, rows, footer }
  let hits: HitRect[] = [];            // 当前帧可点击区域（render 时重建）
  let mouse = { x: -1, y: -1 };        // 画布坐标，仅用于面板行的悬停高亮
  let t = 0;                           // 场景累计秒数
  interface Bubble { x: number; y: number; r: number; vy: number; phase: number }
  interface Particle { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number }
  let bubbles: Bubble[] = [];          // 上浮气泡
  let particles: Particle[] = [];      // 任务完成的粒子
  let banner: { text: string; life: number; age: number; color: string } | null = null; // 任务完成横幅
  let questBeam: { x: number; y: number; age: number; life: number } | null = null; // 任务交付光柱+星标弹跳（#79），update 推进、过期清零
  let dialogBubble: { npcId: string; text: string; bornAt: number; expires: number } | null = null; // 世界内对话气泡（#78）
  let panelTypeT = 0;                  // 面板说明逐字计时（#78），openPanel 时归零、update 推进
  let messages: Array<{ text: string; type: string; life: number }> = []; // UI.toast 不可用时的画布内提示
  let visitCompleted: CompletedEntry[] = []; // 本次进村完成的任务 [{id,name,reward}]
  let welcomed = false;                // 本次游戏会话是否播过欢迎对话（模块级，跨次进村只播一次）
  let bound = false;                   // 是否已绑定全局输入
  let lastClick = { t: -1, x: -1, y: -1 };

  /* ============================ 通用小工具 ============================ */

  function clamp(v: number, lo: number, hi: number) { return v < lo ? lo : (v > hi ? hi : v); }

  function num(v: unknown, dflt: number) {
    const n = Number(v);
    return isFinite(n) ? n : dflt;
  }

  function nowMs() {
    if (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') return performance.now();
    return Date.now();
  }

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.closePath();
  }

  function setFont(ctx: CanvasRenderingContext2D, size: number, bold?: boolean | string) {
    ctx.font = (bold ? 'bold ' : '') + size + 'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  }

  /* 统一文本绘制入口：所有坐标都是逻辑像素，对齐方式显式传入，
   * 避免各处 ctx.textAlign 状态泄漏。 */
  function text(ctx: CanvasRenderingContext2D, str: unknown, x: number, y: number, size: number, color?: string, align?: string, bold?: boolean | string) {
    if (str == null) return;
    setFont(ctx, size, bold);
    ctx.fillStyle = color || '#e8f6fb';
    ctx.textAlign = (align || 'left') as CanvasTextAlign;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(str), x, y);
    ctx.textAlign = 'left';
  }

  /* 中文按字符切行：不依赖空格断词，适合本项目的短文案。 */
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

  /* ============================ 外部全局访问（已收敛到 deps） ============================ */

  function data(): GameData {
    if (deps.data) return deps.data;
    return {} as GameData;
  }

  function ui() {
    return deps.ui || null;
  }

  function sfx(name: string) {
    try {
      if (deps.sfx && typeof deps.sfx.play === 'function') deps.sfx.play(name);
    } catch (e) { /* 音效失败不影响玩法 */ }
  }

  function saveApi() {
    if (deps.save && typeof deps.save.save === 'function') return deps.save;
    return null;
  }

  function persist(st: VillageState | null) {
    const api = saveApi();
    if (!api || !st) return;
    try { api.save(st); } catch (e) { /* 隐私模式等写入失败静默跳过 */ }
  }

  /* toast 优先交给 UI；UI 不可用时退化为画布内消息，保证反馈不会完全消失。 */
  function toast(str: string, type?: string) {
    const api = ui();
    if (api && typeof api.toast === 'function') {
      try { api.toast(str, type || 'info'); return; } catch (e) { /* 继续走画布兜底 */ }
    }
    messages.push({ text: String(str), type: type || 'info', life: 4.8 });
    if (messages.length > 4) messages.shift();
  }

  function showDialog(lines: Array<{ name?: string; text?: string }>) {
    const api = ui() as unknown as DialogCapableUi | null;
    if (api && typeof api.dialog === 'function') {
      try { api.dialog(lines); return true; } catch (e) { /* 走 toast 兜底 */ }
    }
    if (lines && lines.length && lines[0]) toast((lines[0].name || '') + '：' + (lines[0].text || ''), 'info');
    return false;
  }

  /* 角色位图与精灵变体管道已统一到 Actors：本文件不再自己栅格化
   * 角色基底/变体，戴夫与 NPC 全部经 Actors.drawCharacter 出图，缺模型时落到
   * Actors 的统一占位。场景层（背景/建筑/灯笼/地面）同样走模型帧
   * （drawVillagePiece/drawBackdrop）。*/

  /* ============================ 数据访问（全部可缺失） ============================ */

  function getVillagers(): VillagerDef[] {
    const d = data();
    if (Array.isArray(d.villagers) && d.villagers.length) return d.villagers;
    return FALLBACK_VILLAGERS;
  }

  function getQuests(): QuestDef[] {
    const d = data();
    return Array.isArray(d.quests) ? d.quests : [];
  }

  function getMinigames() {
    const d = data();
    return Array.isArray(d.minigames) ? d.minigames : [];
  }

  function questById(id: string): QuestDef | null {
    for (const q of getQuests()) if (q && q.id === id) return q;
    return null;
  }

  function fishName(id: string) {
    const f = (data().fish || {})[id];
    return f && f.name ? f.name : String(id || '鱼');
  }

  function matName(id: string) {
    const m = (data().materials || {})[id];
    return m && m.name ? m.name : String(id || '材料');
  }

  function weaponDef(id: string) {
    const w = (data().weapons || {})[id];
    if (w) return w;
    const up = (data().upgrades || {})[id];
    return up || null;
  }

  function toolDef(id: string) {
    return (data().tools || {})[id] || null;
  }

  /* ============================ 存档字段兜底 ============================
   * FULL_SPEC v2 的 S 结构由 save 提供；但旧档迁移、测试用临时对象、
   * 外部调用 checkQuest 的临时 S 都可能缺字段。这里只补默认值，不覆盖
   * 已有数值，保证任何调用路径都不会因为字段缺失读到 undefined。 */
  function ensureState(candidate: unknown): VillageState | null {
    const st = (candidate && typeof candidate === 'object' ? candidate : null) as VillageState | null;
    if (!st) return null;

    if (!st.village || typeof st.village !== 'object') st.village = { trust: 0, unlocked: false };
    if (!isFinite(Number(st.village.trust))) st.village.trust = 0;
    else st.village.trust = Number(st.village.trust);
    st.village.unlocked = !!st.village.unlocked;

    if (!st.quests || typeof st.quests !== 'object') st.quests = { active: {}, done: {} };
    if (!st.quests.active || typeof st.quests.active !== 'object') st.quests.active = {};
    if (!st.quests.done || typeof st.quests.done !== 'object') st.quests.done = {};

    if (!st.story || typeof st.story !== 'object') st.story = { chapter: 0, completedChapters: [] };
    if (!Array.isArray(st.story.completedChapters)) st.story.completedChapters = [];
    st.story.chapter = isFinite(Number(st.story.chapter)) ? Math.max(0, Math.round(Number(st.story.chapter))) : 0;

    if (!st.miniGames || typeof st.miniGames !== 'object') st.miniGames = { best: {}, unlocked: {} } as VillageState['miniGames'];
    if (!st.miniGames.best || typeof st.miniGames.best !== 'object') st.miniGames.best = {};
    if (!st.miniGames.unlocked || typeof st.miniGames.unlocked !== 'object') st.miniGames.unlocked = {};

    if (!isfiniteCash(st.cash)) st.cash = 0;
    if (!st.weapons || typeof st.weapons !== 'object') st.weapons = { harpoon: { level: 1, owned: true } };
    if (!st.materials || typeof st.materials !== 'object') st.materials = {};
    if (!st.upgrades || typeof st.upgrades !== 'object') st.upgrades = { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 } as VillageState['upgrades'];
    if (!st.stats || typeof st.stats !== 'object') st.stats = { totalCaught: 0, totalRevenue: 0, bestNight: 0, dives: 0 };
    if (!st.settings || typeof st.settings !== 'object') st.settings = { sound: false };
    if (typeof st.settings.sound !== 'boolean') st.settings.sound = false;
    return st;
  }

  function isfiniteCash(v: unknown) { return typeof v === 'number' && isFinite(v); }

  /* 没有存档时也要能进村（例如被单独调试），给一份最小可玩状态。
   * 这份状态不会被写回 localStorage，除非玩家真的产生了村庄行为。 */
  function fallbackState(): VillageState {
    return {
      version: 2, day: 1, phase: 'morning', cash: 0, debt: 0,
      icebox: {}, carryWeight: 0, carryCap: 30,
      upgrades: { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 },
      weapons: { harpoon: { level: 1, owned: true } },
      equippedWeapon: 'harpoon',
      amulets: { owned: [], equipped: [] },
      materials: {}, fishEggs: {},
      farm: { ponds: [], plots: [{ crop: null, plantedDay: 1, stage: 0 }], lastAdvanceDay: 0 },
      village: { trust: 0, unlocked: false },
      quests: { active: {}, done: {} },
      story: { chapter: 0, completedChapters: [] },
      flags: {},
      miniGames: { best: {}, unlocked: {} },
      diving: { unlockedAreas: [], completedBosses: [] },
      diveRecords: {},
      restaurant: { reputation: 0, rating: 0, served: 0, badReviews: 0 },
      stats: { totalCaught: 0, totalRevenue: 0, bestNight: 0, dives: 0 },
      settings: { sound: false },
      photos: { seen: [], best: [], pending: [] },
      codex: {},
      farmLastAdvanceDay: 0,
    } as unknown as VillageState;
  }

  function trustOf(st: VillageState | null | undefined) {
    const v = st && st.village ? Number(st.village.trust) : 0;
    return Math.max(0, isFinite(v) ? Math.round(v) : 0);
  }

  /* 信任度达到阈值就点亮 S.village.unlocked。只从 false 置 true，
   * 不做反向重置，避免读档/迁移抖动导致村庄突然关掉。 */
  function refreshUnlocks(st: VillageState | null) {
    if (!st || !st.village) return;
    if (trustOf(st) >= CONFIG.villageUnlockTrust) st.village.unlocked = true;
  }

  /* 无人机解锁状态：DATA.tools.drone.unlock 指向任务 id（契约里是 'q2'）。
   * 直接由 quests.done 派生，不再发明新的存档字段，保证与潜水模块共用同一
   * 份真相。数据表缺失时退回 'q2'，与当前 data.js 保持一致。 */
  function hasDrone(st?: VillageState | null) {
    const target = st || S;
    if (!target) return false;
    const tool = toolDef('drone');
    const key = tool && tool.unlock ? tool.unlock : 'q2';
    return isDone(target, key);
  }

  function smithUnlocked(st: VillageState | null | undefined) {
    return !!st && (!!(st.village && st.village.unlocked) || trustOf(st) >= CONFIG.smithTrust);
  }

  function arcadeUnlocked(st: VillageState | null | undefined) {
    if (!st) return false;
    if (st.miniGames && st.miniGames.unlocked && st.miniGames.unlocked.arcade) return true;
    if (isDone(st, 'q5')) return true;
    return trustOf(st) >= CONFIG.arcadeTrust;
  }

  /* ============================ 任务引擎 ============================ */

  function isDone(st: VillageState | null | undefined, id: string) {
    return !!(st && st.quests && st.quests.done && st.quests.done[id]);
  }

  function isActive(st: VillageState | null | undefined, id: string) {
    return !!(st && st.quests && st.quests.active && st.quests.active[id]);
  }

  /* 进度条目形状固定为 { prog: { 'fish:sardine': 3 } }。旧数据可能是数字，
   * 这里就地归一化，避免读档后出现 undefined 运算。 */
  function activeEntry(st: VillageState, id: string) {
    if (!st.quests.active) st.quests.active = {};
    let e = st.quests.active[id] as { prog?: unknown } | undefined;
    if (!e || typeof e !== 'object') e = { prog: {} };
    if (typeof e.prog === 'number') e.prog = { _: e.prog };
    if (!e.prog || typeof e.prog !== 'object') e.prog = {};
    st.quests.active[id] = e as GameState['quests']['active'][string];
    return e as { prog: Record<string, number> };
  }

  function progKey(nd: QuestNeed) { return nd.kind + ':' + nd.id; }

  /* req 归一化成条件数组。DATA.quests 目前是单条件，但这里按多条件处理，
   * 以后在 data.js 里加组合型 req 不需要改判定代码。 */
  function questNeeds(q: QuestDef): QuestNeed[] {
    const req = (q && q.req) || ({} as QuestDef['req']);
    const list: QuestNeed[] = [];
    const r = req as unknown as Record<string, unknown>;
    if (r.fish) list.push({ kind: 'fish', id: String(r.fish), n: Math.max(1, num(r.n, 1)) });
    /* fishes 是多鱼种各计一次的组合条件（林辰找回四只逃马）：每种生成独立的
     * fish:<id> 需求，重复捕获同一只不会替其他物种充数。 */
    if (Array.isArray(r.fishes)) {
      for (const fid of r.fishes as unknown[]) {
        if (fid == null || String(fid) === '') continue;
        list.push({ kind: 'fish', id: String(fid), n: 1 });
      }
    }
    if (r.mat) list.push({ kind: 'mat', id: String(r.mat), n: Math.max(1, num(r.n, 1)) });
    if (r.boss) list.push({ kind: 'boss', id: String(r.boss), n: Math.max(1, num(r.n, 1)) });
    if (r.zone) list.push({ kind: 'zone', id: String(r.zone), n: Math.max(1, num(r.n, 1)) });
    if (r.trust != null) list.push({ kind: 'trust', id: '', n: Math.max(0, num(r.trust, 0)) });
    return list;
  }

  function needValue(st: VillageState, q: QuestDef, nd: QuestNeed) {
    if (nd.kind === 'trust') return trustOf(st);
    const e = isActive(st, q.id) ? st.quests.active[q.id] : null;
    return e && e.prog ? num(e.prog[progKey(nd)], 0) : 0;
  }

  function addProgress(st: VillageState, q: QuestDef, nd: QuestNeed, inc: number) {
    const e = activeEntry(st, q.id);
    const k = progKey(nd);
    e.prog[k] = num(e.prog[k], 0) + inc;
    return e.prog[k];
  }

  /* 从 ctx 里数「这次事件命中多少」。ctx 允许三种形状：
   *   { fish: { sardine: 3 } }  /  { fish: 'sardine' }  /  { fish: [{ id, n }] }
   * 这样无论调用方按整次潜水汇总，还是按每一条鱼逐次调用都能工作。 */
  function mapCount(bag: unknown, id: string) {
    if (bag == null) return 0;
    if (typeof bag === 'string') return bag === id ? 1 : 0;
    if (typeof bag === 'number') return 0;
    if (Array.isArray(bag)) {
      let n = 0;
      for (const it of bag as unknown[]) {
        const ito = it as Record<string, unknown> | string;
        const bid = typeof ito === 'string' ? ito : (ito && (ito as Record<string, unknown>).id);
        if (bid === id) n += Math.max(0, num(ito && typeof ito === 'object' ? ((ito as Record<string, unknown>).n != null ? (ito as Record<string, unknown>).n : (ito as Record<string, unknown>).count) : 1, 1));
      }
      return n;
    }
    if (typeof bag === 'object') {
      const bo = bag as Record<string, unknown>;
      if (id in bo) return Math.max(0, num(bo[id], 0));
      if (bo.id === id) return Math.max(1, num(bo.n != null ? bo.n : bo.count, 1));
    }
    return 0;
  }

  function fishCount(ctx: QuestCtx | undefined, id: string) {
    return mapCount(ctx && ctx.fish, id);
  }

  function matCount(ctx: QuestCtx | undefined, id: string) {
    return mapCount(ctx && ctx.mat, id);
  }

  function bossCount(ctx: QuestCtx | undefined, id: string, st: VillageState) {
    let n = mapCount(ctx && ctx.boss, id);
    if (!n && st) {
      const flag = BOSS_FLAGS[id];
      if (flag && num((st as unknown as Record<string, unknown>)[flag], 0) > 0) n = 1;
    }
    return n;
  }

  /* zone 条件有两种来源：调用方直接给 zone，或给 fish 明细（按 DATA.fish.zone
   * 反查）。两条都支持，主控在结算时不必为了任务额外整理海域数据。 */
  function fishInZone(bag: unknown, zoneId: string) {
    const defs = data().fish || {};
    if (bag == null) return 0;
    if (Array.isArray(bag)) {
      let n = 0;
      for (const it of bag as unknown[]) {
        const ito = it as Record<string, unknown> | string;
        const id = typeof ito === 'string' ? ito : (ito && (ito as Record<string, unknown>).id) as string;
        const def = defs[id];
        if (def && def.zone === zoneId) n += Math.max(0, num(ito && typeof ito === 'object' ? ((ito as Record<string, unknown>).n != null ? (ito as Record<string, unknown>).n : (ito as Record<string, unknown>).count) : 1, 1));
      }
      return n;
    }
    if (typeof bag === 'object') {
      let n = 0;
      for (const id of Object.keys(bag as Record<string, unknown>)) {
        const def = defs[id];
        if (def && def.zone === zoneId) n += Math.max(0, num((bag as Record<string, unknown>)[id], 0));
      }
      return n;
    }
    return 0;
  }

  function zoneCount(ctx: QuestCtx | undefined, zoneId: string) {
    const z = ctx && ctx.zone;
    if (typeof z === 'string') return z === zoneId ? 1 : 0;
    if (Array.isArray(z)) {
      let n = 0;
      for (const it of z as unknown[]) {
        const ito = it as Record<string, unknown> | string;
        const zid = typeof ito === 'string' ? ito : (ito && ((ito as Record<string, unknown>).id || (ito as Record<string, unknown>).zone));
        if (zid === zoneId) n += Math.max(0, num(ito && typeof ito === 'object' ? ((ito as Record<string, unknown>).n != null ? (ito as Record<string, unknown>).n : (ito as Record<string, unknown>).count) : 1, 1));
      }
      return n;
    }
    if (z && typeof z === 'object') {
      const zo = z as Record<string, unknown>;
      const zid = zo.id || zo.zone;
      if (zid && zid === zoneId) return Math.max(1, num(zo.n != null ? zo.n : zo.count, 1));
      if (zoneId in zo) return Math.max(0, num(zo[zoneId], 0));
    }
    return fishInZone(ctx && ctx.fish, zoneId);
  }

  function countFromCtx(ctx: QuestCtx | undefined, nd: QuestNeed, st: VillageState) {
    if (!ctx) return 0;
    if (nd.kind === 'fish') return fishCount(ctx, nd.id);
    if (nd.kind === 'mat') return matCount(ctx, nd.id);
    if (nd.kind === 'boss') return bossCount(ctx, nd.id, st);
    if (nd.kind === 'zone') return zoneCount(ctx, nd.id);
    return 0;
  }

  /* 奖励里的 unlock 字段含义见 FULL_SPEC §2（存档节下的解锁语义）：
   *   'village' → 点亮 S.village.unlocked
   *   'minigame'/'arcade' → 游戏厅开门（S.miniGames.unlocked.arcade）
   *   'drone' → 由 quests.done 派生（DATA.tools.drone.unlock = 'q2'），不另写字段
   * 未知解锁键不猜测落点，只把名字回传，避免污染别的模块的存档区。 */
  function markUnlock(st: VillageState, key: string) {
    if (!key) return false;
    if (key === 'village') { st.village.unlocked = true; return true; }
    if (key === 'minigame' || key === 'arcade') {
      st.miniGames.unlocked.arcade = true;
      return true;
    }
    if (key === 'drone') return true;
    return false;
  }

  function rewardText(reward: QuestDef['reward'] | undefined) {
    const r = reward || ({ cash: 0, trust: 0 } as QuestDef['reward']);
    const parts: string[] = [];
    if (r.cash) parts.push('+' + Number(r.cash).toLocaleString() + ' 円');
    if (r.trust) parts.push('+' + r.trust + ' 信任');
    if (r.unlock) parts.push('解锁 ' + ([] as string[]).concat(r.unlock).join('/'));
    return parts.join(' · ');
  }

  /* 完成任务：写 done、发奖励、刷新解锁、返回给 checkQuest 的结果条目。
   * 所有写操作都经过 ensureState 之后的 S，调用方传临时 S 也不会炸。 */
  function completeQuest(st: VillageState, q: QuestDef, out: CompletedEntry[]) {
    if (!st || !q || !q.id || isDone(st, q.id)) return null;
    st.quests.done[q.id] = true;
    if (st.quests.active) delete st.quests.active[q.id];

    const reward = q.reward || ({ cash: 0, trust: 0 } as QuestDef['reward']);
    if (reward.cash) st.cash = num(st.cash, 0) + num(reward.cash, 0);
    if (reward.trust) st.village.trust = trustOf(st) + num(reward.trust, 0);
    if (q.chapterComplete != null) {
      if (!st.story || typeof st.story !== 'object') st.story = { chapter: 0, completedChapters: [] };
      if (!Array.isArray(st.story.completedChapters)) st.story.completedChapters = [];
      const doneChapter = Math.max(0, Math.round(num(q.chapterComplete, 0)));
      st.story.completedChapters.push(doneChapter);
      st.story.chapter = Math.max(num(st.story.chapter, 0), doneChapter);
    }

    const unlocks: string[] = [];
    if (reward.unlock) {
      for (const key of ([] as string[]).concat(reward.unlock)) {
        markUnlock(st, key);
        unlocks.push(key);
      }
    }
    refreshUnlocks(st);

    const entry: CompletedEntry = {
      id: q.id,
      name: q.name || q.id,
      type: q.type || 'side',
      reward: reward,
      unlocks: unlocks,
    };
    if (started && !finished) visitCompleted.push(entry);
    announce(entry);
    out.push(entry);
    return entry;
  }

  function announce(entry: CompletedEntry) {
    const rt = rewardText(entry.reward);
    banner = {
      text: '任务完成：' + entry.name + (rt ? '　' + rt : ''),
      life: 5.1,
      age: 0,
      color: '#ffd166',
    };
    toast('任务完成：' + entry.name + (rt ? '（' + rt + '）' : ''), 'good');
    sfx('perfect');
    /* #79：交付瞬间先在玩家脚下立光柱再迸出金粒，星标弹跳由 drawBanner 按 age 缩放；
     * 光柱坐标跟随玩家锚点（世界坐标绘制），面板内交付时玩家仍在场景中、仍可看见。 */
    if (started && player) {
      questBeam = { x: player.x, y: player.y, age: 0, life: 1.65 };
      burst(player.x, player.y - 60, '#ffd166', 18);
      burst(player.x, player.y - 40, '#fff3c4', 10);
    }
  }

  /* 公开任务判定：把 ctx 命中量累加进 S.quests.active[id].prog，达标即结算。
   * ctx 只在第一轮累加一次；第二轮只重新评估信任类条件，不再重复喂入同一
   * 事件（旧实现两轮都累加，单次调用会把 4 条鱼记成 8）。两轮循环的意义是
   * 让「完成 Boss 任务 +2 信任」立刻带动「信任度 5」的支线在同一次调用里
   * 完成。返回本轮完成的条目数组（可能为空）。 */
  function checkQuest(targetS?: GameState | null, ctx?: QuestCtx): CompletedEntry[] {
    const st = ensureState(targetS || S);
    if (!st) return [];
    const out: CompletedEntry[] = [];
    const quests = getQuests();

    for (let pass = 0; pass < 2; pass++) {
      let changed = false;
      for (const q of quests) {
        if (!q || !q.id || isDone(st, q.id)) continue;
        const needs = questNeeds(q);
        if (!needs.length) continue;

        let met = true;
        for (const nd of needs) {
          if (nd.kind === 'trust') {
            if (trustOf(st) < nd.n) met = false;
            continue;
          }
          if (pass === 0) {
            const inc = countFromCtx(ctx, nd, st);
            if (inc > 0) { addProgress(st, q, nd, inc); changed = true; }
          }
          if (needValue(st, q, nd) < nd.n) met = false;
        }
        if (met) {
          completeQuest(st, q, out);
          changed = true;
        }
      }
      /* 第二轮只在前一轮真的推进过进度时才有意义（信任变化可能解锁 trust 型任务） */
      if (!changed || pass === 1) break;
    }

    return out;
  }

  /* ============================ NPC / 设施模型 ============================ */

  function buildNpcs() {
    const defs = getVillagers();
    npcs = defs.slice(0, NPC_SLOTS.length).map(function (def, i) {
      const slot = NPC_SLOTS[i] || { x: 300 + i * 240, y: 600 };
      const id = def && def.id ? String(def.id) : 'villager' + i;
      return {
        id: id,
        kind: 'npc',
        name: (def && def.name) || ('村民' + (i + 1)),
        role: (def && def.role) || '',
        desc: (def && def.desc) || '',
        x: slot.x,
        y: slot.y,
      } as NpcSpot;
    });
    if (!npcs.length) {
      npcs = FALLBACK_VILLAGERS.map(function (def, i) {
        const slot = NPC_SLOTS[i] || { x: 300 + i * 240, y: 600 };
        return {
          id: def.id, kind: 'npc', name: def.name, role: def.role || '', desc: '',
          x: slot.x, y: slot.y,
        } as NpcSpot;
      });
    }
  }

  function allSpots(): NpcSpot[] {
    return npcs.concat([ARCADE, EXIT]);
  }

  function nearSpot(): NpcSpot | null {
    if (!player) return null;
    let best: NpcSpot | null = null;
    let bestD = Infinity;
    for (const spot of allSpots()) {
      const d = Math.hypot(spot.x - player.x, (spot.y - player.y) * 0.7);
      if (d <= CONFIG.interactRange && d < bestD) { best = spot; bestD = d; }
    }
    return best;
  }

  /* ============================ 面板：打开与重建 ============================ */

  function openHotspot(spot: NpcSpot) {
    if (!spot) return;
    if (spot.kind === 'exit') { finish('leave'); return; }
    if (spot.kind === 'arcade') { openPanel('arcade'); return; }
    openPanelForNpc(spot);
  }

  function openPanelForNpc(npc: NpcSpot) {
    if (!npc) return;
    if (npc.id === 'smith') { openPanel('smith', npc.id); return; }
    if (npc.id === 'kobura') { openPanel('kobura', npc.id); return; }
    if (npc.id === 'elder') { openPanel('quest', npc.id); return; }
    openPanel('chat', npc.id);
  }

  function openPanel(type: string, npcId?: string) {
    panelTypeT = 0;
    panel = {
      type: type,
      npcId: npcId || null,
      title: '',
      subtitle: '',
      lines: [],
      rows: [],
      footer: '',
    };
    /* 打开面板时同步一次任务与解锁：玩家可能在别处完成了任务（例如刚打完
     * Boss 回村），任务板应当立刻反映最新状态，而不是等下一次 checkQuest。 */
    const st = ensureState(S);
    if (st) {
      refreshUnlocks(st);
      checkQuest(st, {});
    }
    rebuildPanel();
    /* #78：把面板首行说明同步复制到 NPC 头顶气泡，气泡逐字长出；
     * expires 只是兜底上限，正常由 closePanel 立即清掉，不会残留到下一次对话。 */
    const firstLine = panel && panel.lines && panel.lines[0] ? String(panel.lines[0]) : '';
    dialogBubble = (npcId && firstLine) ? { npcId: npcId, text: firstLine.slice(0, 42), bornAt: t, expires: t + 45 } : null;
    sfx('menu');
  }

  function closePanel() {
    panel = null;
    dialogBubble = null;
  }

  function npcById(id: string): NpcSpot | null {
    for (const n of npcs) if (n.id === id) return n;
    return null;
  }

  function panelNpcName() {
    const npc = panel && panel.npcId ? npcById(panel.npcId) : null;
    return npc ? npc.name : '';
  }

  function rebuildPanel() {
    if (!panel) return;
    const st = ensureState(S);
    panel.lines = [];
    panel.rows = [];
    panel.footer = '';
    panel.subtitle = '';

    if (!st) return;

    if (panel.type === 'quest') {
      buildQuestPanel(st);
    } else if (panel.type === 'smith') {
      buildSmithPanel(st);
    } else if (panel.type === 'kobura') {
      buildKoburaPanel(st);
    } else if (panel.type === 'arcade') {
      buildArcadePanel(st);
    } else if (panel.type === 'help') {
      buildHelpPanel();
    } else {
      buildChatPanel(st);
    }
  }

  function buildQuestPanel(st: VillageState) {
    const elder = npcById('elder');
    const total = getQuests().length;
    const doneCount = getQuests().filter(function (q) { return q && q.id && isDone(st, q.id); }).length;
    panel!.title = '村长 · 村庄委托';
    panel!.subtitle = '信任度 ' + trustOf(st) + ' · 已完成 ' + doneCount + '/' + total;
    panel!.lines.push(elder && elder.desc ? elder.desc : LINES.elderIntro);

    const list = getQuests().filter(function (q) { return q && q.id && !isDone(st, q.id); });
    list.sort(function (a, b) {
      const am = a.type === 'main' ? 0 : 1;
      const bm = b.type === 'main' ? 0 : 1;
      return am - bm;
    });

    for (const q of list) {
      const needs = questNeeds(q);
      const progress = needs.map(function (nd) { return needText(st, q, nd); }).join(' · ');
      const active = isActive(st, q.id);
      panel!.rows.push({
        label: q.name || q.id,
        tag: q.type === 'main' ? '主线' : '支线',
        tagColor: q.type === 'main' ? '#ffd166' : '#8fd3e8',
        desc: (q.desc || '') + (progress ? '　' + progress : ''),
        right: active ? '进行中' : '接取',
        disabled: active,
        action: { a: 'accept', id: q.id },
      });
    }

    if (!panel!.rows.length) {
      panel!.lines.push(getQuests().length ? LINES.noQuestMore : LINES.noQuestData);
    }
    panel!.footer = '完成委托立刻结算奖励：现金进钱包，信任度进 S.village.trust。';
  }

  function buildSmithPanel(st: VillageState) {
    const unlocked = smithUnlocked(st);
    panel!.title = '铁匠 · 武器强化';
    panel!.subtitle = unlocked ? '素材 + 现金，一级一级往上打' : '信任度不足';
    const smith = npcById('smith');
    panel!.lines.push(smith && smith.desc ? smith.desc : LINES.smithIntro);

    if (!unlocked) {
      panel!.lines.push('铁匠抬了抬眼皮：先让村里信得过你（信任度 ' + CONFIG.smithTrust + '），再谈打磨。');
      panel!.footer = '信任度到 ' + CONFIG.smithTrust + ' 后，强化台会自动开张。';
      return;
    }

    const owned = Object.keys(st.weapons || {}).filter(function (id) {
      return st.weapons[id] && st.weapons[id].owned !== false;
    });
    if (!owned.length) owned.push('harpoon');

    for (const id of owned) {
      const lvl = weaponLevel(st, id);
      const def = weaponDef(id);
      const maxed = lvl >= CONFIG.weaponMaxLevel;
      const cost = maxed ? null : upgradeCost(lvl);
      panel!.rows.push({
        label: (def && def.name ? def.name : id) + '　Lv.' + lvl + ' → ' + (maxed ? 'MAX' : 'Lv.' + (lvl + 1)),
        desc: maxed ? '已经打到顶了' : ('需要 ' + costText(cost) + '　持有现金 ' + num(st.cash, 0).toLocaleString() + ' 円'),
        right: maxed ? '满级' : '强化',
        disabled: maxed,
        action: { a: 'upgrade', id: id },
      });
    }
    panel!.footer = '鱼叉等级会同步到 S.upgrades.harpoon，潜水冷却立刻生效。';
  }

  function buildKoburaPanel(st: VillageState) {
    const drone = toolDef('drone');
    const droneDone = hasDrone(st);
    const q2 = questById('q2');
    const q2Done = isDone(st, 'q2');
    const q2Active = isActive(st, 'q2');

    panel!.title = '柯布拉 · 无人机工坊';
    panel!.subtitle = droneDone ? '无人机：已解锁' : '无人机：未解锁';
    panel!.lines.push(npcById('kobura') && npcById('kobura')!.desc ? npcById('kobura')!.desc : LINES.koburaIntro);

    panel!.rows.push({
      label: droneDone ? '无人机已交付' : '无人机还在装配',
      desc: drone && drone.desc ? drone.desc : '击败巨镰帝王蟹后交付（任务：第一次 Boss）',
      right: droneDone ? '已获得' : '未解锁',
      disabled: true,
      action: null,
    });

    if (!q2Done && q2) {
      panel!.rows.push({
        label: '任务：' + (q2.name || '第一次 Boss'),
        desc: q2.desc || '击败巨镰帝王蟹',
        tag: '主线',
        tagColor: '#ffd166',
        right: q2Active ? '进行中' : '接取',
        disabled: q2Active,
        action: { a: 'accept', id: 'q2' },
      });
    }

    panel!.rows.push({
      label: '无人机怎么用',
      desc: '潜水时按 F 切换，左键射鱼、右键收物，活捉记三星',
      right: '知道了',
      disabled: false,
      action: { a: 'close' },
    });
    panel!.footer = '无人机解锁条件写死在 DATA.tools.drone.unlock = "' + ((drone && drone.unlock) || 'q2') + '"。';
  }

  function buildArcadePanel(st: VillageState) {
    const open = arcadeUnlocked(st);
    panel!.title = '游戏厅 · 迷你游戏入口';
    panel!.subtitle = open ? '营业中' : '未开放（信任度 ' + CONFIG.arcadeTrust + '）';
    panel!.lines.push(open ? LINES.arcadeOpen : LINES.arcadeLocked);

    const games = getMinigames();
    for (const g of games.slice(0, 6)) {
      panel!.rows.push({
        label: g.name || g.id,
        desc: g.desc || '',
        right: open ? '开玩' : '锁住',
        disabled: !open,
        action: open ? { a: 'minigame', id: g.id, name: g.name || g.id } : null,
      });
    }
    if (!games.length) panel!.lines.push('游戏机还没搬进村，等 Collect 版本更新。');
    if (games.length > 6) panel!.footer = '还有 ' + (games.length - 6) + ' 台机器，完整列表在 Hub 的迷你游戏界面。';
    else panel!.footer = '实际游玩请从 Hub 的「迷你游戏」进入；这里负责解锁与入口。';
  }

  function buildHelpPanel() {
    panel!.title = '鲛人村 · 玩法说明';
    panel!.subtitle = '方向键移动 · E 交互 · T 任务板';
    panel!.lines = LINES.help.slice();
    panel!.rows.push({ label: '回到村庄', desc: '', right: '关闭', disabled: false, action: { a: 'close' } });
    panel!.footer = '任务进度保存在 S.quests.active，完成标记在 S.quests.done。';
  }

  function buildChatPanel(st: VillageState) {
    const npc = panel && panel.npcId ? npcById(panel.npcId) : null;
    panel!.title = (npc ? npc.name : '村民') + ' · 闲聊';
    panel!.subtitle = npc && npc.role ? npc.role : '';
    panel!.lines.push((npc && npc.desc) || '村民冲你点了点头，又低头忙自己的事。');
    panel!.rows.push({ label: '离开', desc: '', right: '好', disabled: false, action: { a: 'close' } });
    panel!.footer = '信任度 ' + trustOf(st) + ' / ' + CONFIG.villageUnlockTrust + '（村庄开放门槛）';
  }

  /* 面板里的进度文案，例如「捕获沙丁鱼 3/10」「信任度 5/5」。 */
  function needText(st: VillageState, q: QuestDef, nd: QuestNeed) {
    const cur = Math.min(nd.n, Math.round(needValue(st, q, nd)));
    if (nd.kind === 'fish') return '捕获' + fishName(nd.id) + ' ' + cur + '/' + nd.n;
    if (nd.kind === 'mat') return '采集' + matName(nd.id) + ' ' + cur + '/' + nd.n;
    if (nd.kind === 'boss') return '击败' + bossName(nd.id) + ' ' + cur + '/' + nd.n;
    if (nd.kind === 'zone') return zoneName(nd.id) + '捕获 ' + cur + '/' + nd.n;
    if (nd.kind === 'trust') return '信任度 ' + cur + '/' + nd.n;
    return cur + '/' + nd.n;
  }

  function bossName(id: string) {
    const d = data();
    const b = ((d as unknown as Record<string, unknown>).bosses as Record<string, { intro?: string }> | undefined || {})[id];
    if (b) return String(id) === 'kingcrab' ? '巨镰帝王蟹' : String(id) === 'megalodon' ? '巨齿鲨' : (b.intro || id);
    const f = (d.fish || {})[id];
    return f && f.name ? f.name : String(id);
  }

  function zoneName(id: string) {
    const d = data();
    const z = Array.isArray(d.zones) ? d.zones.find(function (x) { return x && x.id === id; }) : null;
    return z && z.name ? z.name : String(id);
  }

  function upgradeCost(level: number) {
    return UPGRADE_COST[clamp(level - 1, 0, UPGRADE_COST.length - 1)];
  }

  function costText(cost: { cash: number; mats: Partial<Record<string, number>> } | null) {
    if (!cost) return '';
    const mats = Object.keys(cost.mats || {}).map(function (k) { return matName(k) + '×' + (cost.mats as Record<string, number>)[k]; });
    const cash = Number(cost.cash || 0).toLocaleString() + ' 円';
    return mats.length ? cash + ' + ' + mats.join('、') : cash;
  }

  function weaponLevel(st: VillageState, id: string) {
    const w = st && st.weapons ? st.weapons[id] : null;
    let lv = w && isFinite(Number(w.level)) ? Number(w.level) : 1;
    if (id === 'harpoon' && st && st.upgrades) lv = Math.max(lv, num(st.upgrades.harpoon, 1));
    return clamp(Math.round(lv), 1, CONFIG.weaponMaxLevel);
  }

  /* ============================ 面板动作 ============================ */

  function runAction(action: PanelAction | null) {
    if (!action || typeof action !== 'object') return;
    if (action.a === 'close') { closePanel(); return; }
    if (action.a === 'exit') { finish('leave'); return; }
    if (action.a === 'accept') { acceptQuest(action.id); return; }
    if (action.a === 'upgrade') { upgradeWeapon(action.id); return; }
    if (action.a === 'minigame') { openMinigame(action.id, action.name); return; }
    if (action.a === 'help') { openPanel('help'); return; }
  }

  function acceptQuest(id?: string) {
    const st = ensureState(S);
    if (!st || !id) return;
    if (isDone(st, id)) { toast('这个委托已经完成了', 'info'); return; }
    const q = questById(id);
    if (!q) { toast('任务数据缺失，暂时接不了这个委托', 'bad'); return; }
    if (isActive(st, id)) { toast('「' + (q.name || id) + '」正在进行中', 'info'); rebuildPanel(); return; }
    activeEntry(st, id);
    toast('接下委托：' + (q.name || id), 'good');
    sfx('menu');
    persist(st);
    refreshUnlocks(st);
    rebuildPanel();
  }

  function upgradeWeapon(id?: string) {
    const st = ensureState(S);
    if (!st || !id) return;
    if (!smithUnlocked(st)) { toast('铁匠还没打算搭理你（信任度不足）', 'bad'); return; }
    const lvl = weaponLevel(st, id);
    if (lvl >= CONFIG.weaponMaxLevel) { toast('这件武器已经满级了', 'info'); return; }

    const cost = upgradeCost(lvl);
    if (num(st.cash, 0) < cost.cash) {
      toast('现金不足：还差 ' + Math.ceil(cost.cash - num(st.cash, 0)).toLocaleString() + ' 円', 'bad');
      return;
    }
    for (const k of Object.keys(cost.mats || {})) {
      const have = num(st.materials[k], 0);
      if (have < cost.mats[k]) {
        toast('材料不足：' + matName(k) + ' 还差 ' + Math.ceil(cost.mats[k] - have) + ' 个', 'bad');
        return;
      }
    }

    st.cash = num(st.cash, 0) - cost.cash;
    for (const k of Object.keys(cost.mats || {})) st.materials[k] = num(st.materials[k], 0) - cost.mats[k];
    if (!st.weapons[id] || typeof st.weapons[id] !== 'object') st.weapons[id] = { owned: true, level: 1 };
    st.weapons[id].owned = true;
    st.weapons[id].level = lvl + 1;
    /* 鱼叉是当前潜水玩法的实际武器：把等级镜像回 S.upgrades.harpoon，
     * 否则铁匠强化在潜水里看不出任何手感变化。 */
    if (id === 'harpoon' && st.upgrades) st.upgrades.harpoon = Math.max(num(st.upgrades.harpoon, 1), lvl + 1);

    const def = weaponDef(id);
    toast((def && def.name ? def.name : id) + ' 强化到 Lv.' + (lvl + 1) + '！', 'good');
    sfx('buy');
    persist(st);
    if (player) burst(player.x, player.y - 60, '#8fe3f6', 14);
    rebuildPanel();
  }

  function openMinigame(id?: string, name?: string) {
    /* 游戏厅直达：旧版只弹一句「请走 Hub 入口」的提示，面板里的开玩按钮是个假门。
     * 现在把选择写进 pendingGoto 并结束村庄场景，主控读 Village.result.goto
     * 直接进 Minigames.start，村庄不再需要玩家自己绕回 Hub。 */
    const st = ensureState(S);
    if (!arcadeUnlocked(st)) {
      toast('游戏厅还没开门：先把村庄信任度提到 ' + CONFIG.arcadeTrust, 'bad');
      return;
    }
    pendingGoto = { minigame: id || '' };
    sfx('menu');
    finish('minigame');
  }

  /* ============================ 输入 ============================ */

  function canvasEl(): HTMLCanvasElement | null {
    if (typeof document === 'undefined' || !document.getElementById) return null;
    return document.getElementById('game-canvas') as HTMLCanvasElement | null;
  }

  function bind() {
    if (bound || typeof window === 'undefined' || !window.addEventListener) return;
    window.addEventListener('keydown', onWindowKey);
    window.addEventListener('keyup', onWindowKey);
    const cv = canvasEl();
    if (cv && cv.addEventListener) {
      cv.addEventListener('click', onCanvasClick);
      cv.addEventListener('mousemove', onCanvasMove);
      cv.addEventListener('contextmenu', onCanvasContext);
    }
    bound = true;
  }

  function unbind() {
    if (!bound) return;
    bound = false;
    try {
      window.removeEventListener('keydown', onWindowKey);
      window.removeEventListener('keyup', onWindowKey);
      const cv = canvasEl();
      if (cv && cv.removeEventListener) {
        cv.removeEventListener('click', onCanvasClick);
        cv.removeEventListener('mousemove', onCanvasMove);
        cv.removeEventListener('contextmenu', onCanvasContext);
      }
    } catch (e) { /* 卸载失败可忽略，下次 start 会重置状态 */ }
  }

  function canvasPos(e: { clientX?: number; clientY?: number; offsetX?: number; offsetY?: number }) {
    const cv = canvasEl();
    if (!cv || !cv.getBoundingClientRect) return { x: e.offsetX || 0, y: e.offsetY || 0 };
    const r = cv.getBoundingClientRect();
    if (!r || !r.width || !r.height || e.clientX == null || e.clientY == null) return { x: e.offsetX || 0, y: e.offsetY || 0 };
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }

  function onWindowKey(e: KeyboardEvent) {
    handleKey(e);
  }

  function onCanvasClick(e: MouseEvent) {
    const p = canvasPos(e);
    handleClick(p.x, p.y);
  }

  function onCanvasMove(e: MouseEvent) {
    const p = canvasPos(e);
    mouse.x = p.x;
    mouse.y = p.y;
  }

  function onCanvasContext(e: Event) {
    if (e && e.preventDefault) e.preventDefault();
  }

  function numberFromCode(code: string) {
    if (!code) return 0;
    if (code.indexOf('Digit') === 0) return Number(code.slice(5)) || 0;
    if (code.indexOf('Numpad') === 0) return Number(code.slice(6)) || 0;
    return 0;
  }

  /* 键盘统一入口：既做状态记录（移动需要 keydown+keyup），也做动作分发。
   * 45ms 的动作冷却用于吞掉「模块自绑监听 + 主控转发」造成的同一事件
   * 双触发，不依赖调用方是否去重。 */
  function handleKey(e: KeyLike) {
    if (!e) return;
    if (!started || finished) return;
    const code = e.code || e.key || '';
    if (!code) return;

    if (e.type === 'keyup') {
      keys[code] = false;
      return;
    }
    keys[code] = true;

    const now = nowMs();
    if (now - num(keyGuard[code], 0) < 45) return;
    keyGuard[code] = now;

    if (panel) {
      if (code === 'Escape' || code === 'KeyE' || code === 'KeyQ') { closePanel(); return; }
      const idx = numberFromCode(code);
      if (idx > 0) {
        const row = panel.rows[idx - 1];
        if (row && row.action && !row.disabled) runAction(row.action);
      }
      return;
    }

    if (code === 'KeyE' || code === 'Enter') {
      const spot = nearSpot();
      if (spot) { openHotspot(spot); return; }
      toast('附近没有人，走到 NPC 身边再按 E', 'info');
      return;
    }
    if (code === 'Escape') { finish('leave'); return; }
    if (code === 'KeyT') { openPanel('quest'); return; }
    if (code === 'KeyH') { openPanel('help'); return; }
  }

  function handleClick(x: number, y: number) {
    if (!started || finished) return;
    const now = nowMs();
    /* 同一坐标 90ms 内的重复点击只算一次：主控若也转发了 onClick，
     * 这里不会出现「打开面板又被第二次点击关掉」的抖动。 */
    if (now - lastClick.t < 90 && Math.abs(x - lastClick.x) < 2 && Math.abs(y - lastClick.y) < 2) return;
    lastClick = { t: now, x: x, y: y };
    mouse.x = x;
    mouse.y = y;

    if (panel) {
      for (let i = hits.length - 1; i >= 0; i--) {
        const h = hits[i];
        if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { runAction(h.action); return; }
      }
      return;
    }

    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) { runAction(h.action); return; }
    }

    const spot = hotspotAtScreen(x, y);
    if (spot) { openHotspot(spot); return; }
  }

  function hotspotAtScreen(sx: number, sy: number): NpcSpot | null {
    const wx = sx + camera.x;
    let best: NpcSpot | null = null;
    let bestD = Infinity;
    for (const spot of allSpots()) {
      const d = Math.hypot(spot.x - wx, spot.y - sy);
      if (d < 70 && d < bestD) { best = spot; bestD = d; }
    }
    return best;
  }

  /* ============================ 主循环：update ============================ */

  /* 建筑正面禁区：房屋 x 范围内、脚线在正面线以北（y<front）视为站进屋内，
   * 按最小穿透边推出（向南回到正面、向侧边回到屋侧、向北回到行走带后沿）。
   * 排序层（drawWorldSortedVillage）负责「深处被遮挡」的视觉，这里负责「人
   * 根本站不进去」——没有禁区时玩家会整段消失在屋墙后面。范围与绘制同源：
   * 居民小屋 FILLER_HOUSES、NPC 小屋（中心=npc.x）、游戏厅、村口门。 */
  function pushOutOfVillageBuildings(x: number, y: number): { x: number; y: number } {
    const rects: Array<{ l: number; r: number; front: number }> = [];
    for (const f of FILLER_HOUSES) {
      const w = Math.round(f.h * f.aspect);
      rects.push({ l: f.x - w / 2, r: f.x + w / 2, front: f.baseY });
    }
    for (const npc of npcs) {
      const hutH = npc.id === 'elder' ? 215 : 208;
      const hutAspect = npc.id === 'elder' ? 0.98 : 1.18;
      const w = Math.round(hutH * hutAspect);
      rects.push({ l: npc.x - w / 2, r: npc.x + w / 2, front: npc.y + 4 });
    }
    rects.push({ l: ARCADE.x - 126, r: ARCADE.x + 126, front: ARCADE.y + 4 });
    rects.push({ l: EXIT.x - 100, r: EXIT.x + 100, front: EXIT.y + 6 });
    for (const rc of rects) {
      if (x >= rc.l && x <= rc.r && y < rc.front) {
        const dSouth = rc.front - y;
        const dWest = x - rc.l;
        const dEast = rc.r - x;
        const dNorth = y - WALK_TOP;
        const m = Math.min(dSouth, dWest, dEast, dNorth);
        if (m === dSouth) y = rc.front;
        else if (m === dNorth) y = WALK_TOP;
        else if (m === dWest) x = rc.l - 1;
        else x = rc.r + 1;
      }
    }
    return { x, y };
  }

  function update(dt: number) {
    if (!started || finished) return;
    const step = Math.min(0.05, Math.max(0, num(dt, 0)));
    t += step;

    /* 面板打开时冻结移动，但场景动画继续，避免画面像卡死 */
    if (player) player.moving = false; // 每帧先清零；本帧真有位移（或被墙钳住）时在下面重新置真
    if (!panel && player) {
      let dx = 0;
      let dy = 0;
      if (keys['ArrowLeft'] || keys['KeyA']) dx -= 1;
      if (keys['ArrowRight'] || keys['KeyD']) dx += 1;
      if (keys['ArrowUp'] || keys['KeyW']) dy -= 1;
      if (keys['ArrowDown'] || keys['KeyS']) dy += 1;
      if (dx || dy) {
        const len = Math.hypot(dx, dy) || 1;
        player._px = player.x;
        player._py = player.y;
        player.x = clamp(player.x + dx / len * CONFIG.moveSpeed * step, 40, WORLD_W - 60);
        player.y = clamp(player.y + dy / len * CONFIG.moveSpeed * 0.55 * step, WALK_TOP, WALK_BOTTOM);
        const pushed = pushOutOfVillageBuildings(player.x, player.y);
        player.x = pushed.x;
        player.y = pushed.y;
        if (dx) player.facing = dx > 0 ? 1 : -1;
        /* 步态按钳位后真实位移派生（与 moving 同源、与 hubscene/farm 同口径）：
         * 新标定为 0.5s 一轮（两步），画面高 160、景深 1 时每轮前进 85px，故每像素
         * 相位为 0.5/85，再除以 depthScale(player.y) 把前景大步幅折回角色尺寸
         * （depthScale 是同工厂闭包内的函数声明，后部定义也可直接调用，无作用域问题）；
         * 纵向只计 35%，因为侧面步态读横移节奏，纵向主要是远近变化。 */
        const dxReal = player.x - player._px;
        const dyReal = player.y - player._py;
        const movedDist = Math.hypot(dxReal, dyReal);
        const phaseDist = Math.hypot(dxReal, dyReal * 0.35);
        player.walk += phaseDist * (0.5 / (85 * depthScale(player.y)));
        /* 移动判定用实际位移而非按键状态：按住方向键抵墙（钳位后位移为 0）时
         * 人仍在原地，继续播 walkSea 会当场踏步；位移归零即停步、切回 standSea。
         * 这里保留 movedDist>0.001 判定、不做迟滞：本场景没有起停惯性速度，
         * 停步跳变由戴夫绘制的 transition 交叉淡化处理，不再叠加迟滞。 */
        player.moving = movedDist > 0.001;
      }
    }

    if (player) {
      camera.x = clamp(player.x - W * 0.45, 0, Math.max(0, WORLD_W - W));
    }

    updateBubbles(step);
    updateParticles(step);

    /* #79 光柱计时与 #78 面板逐字计时：面板打开时移动冻结，但这两条动画
     * 必须独立于移动继续走，所以放在冻结分支之外、始终推进。 */
    panelTypeT += step;
    if (questBeam) {
      questBeam.age += step;
      questBeam.life -= step;
      if (questBeam.life <= 0) questBeam = null;
    }
    if (dialogBubble && t > dialogBubble.expires) dialogBubble = null;

    if (banner) {
      banner.life -= step;
      if (banner.age != null) banner.age += step;
      if (banner.life <= 0) banner = null;
    }
    for (const m of messages) m.life -= step;
    messages = messages.filter(function (m) { return m.life > 0; });
  }

  function updateBubbles(dt: number) {
    for (const b of bubbles) {
      b.y -= b.vy * dt;
      b.x += Math.sin(t * 0.8 + b.phase) * 6 * dt;
      if (b.y < 200) {
        b.y = WALK_BOTTOM + Math.random() * 40;
        b.x = Math.random() * WORLD_W;
      }
    }
  }

  function updateParticles(dt: number) {
    for (const p of particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt;
    }
    particles = particles.filter(function (p) { return p.life > 0; });
  }

  function burst(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 150;
      particles.push({
        x: x, y: y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        life: 0.75 + Math.random() * 0.9,
        color: color,
        size: 2 + Math.random() * 4,
      });
    }
  }

  function seedBubbles() {
    bubbles = [];
    for (let i = 0; i < 26; i++) {
      bubbles.push({
        x: Math.random() * WORLD_W,
        y: 240 + Math.random() * (WALK_BOTTOM - 200),
        r: 1.5 + Math.random() * 3.5,
        vy: 14 + Math.random() * 30,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /* ============================ 渲染：背景与村庄布景 ============================ */

  function render(ctx: CanvasRenderingContext2D) {
    if (!ctx) return;
    hits = [];

    drawBackdrop(ctx);

    ctx.save();
    ctx.translate(-Math.round(camera.x), 0);
    drawGround(ctx);
    drawQuestBeam(ctx);
    /* 建筑、道具、角色同表按脚线排序（drawWorldSortedVillage），旧版建筑层整层
     * 在角色之前画，玩家无论站多深都盖住全部建筑；气泡/粒子移到实体之后作
     * 镜头前的近层水雾。 */
    drawWorldSortedVillage(ctx);
    drawBubbles(ctx);
    drawParticles(ctx);
    ctx.restore();

    if (!panel) {
      drawHud(ctx);
      drawPrompt(ctx);
    }
    drawBanner(ctx);
    drawMessages(ctx);
    drawPanel(ctx);
  }

  function drawBackdrop(ctx: CanvasRenderingContext2D) {
    /* 村庄专属洞窟背景模型优先：固定取景整屏（洞顶钟乳、两侧岩框、远景屋脊、
     * 光束与浮游点，中央留空让前景建筑站立），按村庄时钟直渲染。
     * 取不到模型（WebGL 不可用）才落到下面的 Canvas 色带兜底——旧版直接借
     * 浅海图 bg_shallow 的做法已退役，村庄不再与潜水背景同图。 */
    let bgCv: HTMLCanvasElement | null = null;
    if (deps.model && deps.model.modelFrame) {
      try { bgCv = deps.model.modelFrame('scene:bg_village', W, H, t); } catch (e) { bgCv = null; }
    }
    if (bgCv) {
      ctx.imageSmoothingEnabled = false;
      const drewBgPx = !!(deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, bgCv, 0, 0, bgCv.width, bgCv.height, 0, 0, W, H));
      if (!drewBgPx) ctx.drawImage(bgCv, 0, 0, W, H);
      /* 只轻压一层底色统一明暗：洞窟背景本身已按「衬前景」配色，不再用旧版对浅海图的重压 */
      ctx.fillStyle = 'rgba(3,22,30,0.20)';
      ctx.fillRect(0, 0, W, H);
      return;
    }
    const bands = ['#062a3a', '#08394c', '#0a475e', '#0c5470', '#0e6383', '#107291'];
    const bh = Math.ceil(H / bands.length);
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(0, i * bh, W, bh + 1);
    }

    /* 水面光柱：随时间轻微摇摆，给静态背景一点生命感 */
    for (let i = 0; i < 4; i++) {
      const x = ((i * 397 + 140) % (W + 260)) - 120;
      const wob = Math.sin(t * 0.4 + i) * 26;
      ctx.fillStyle = 'rgba(150,230,255,' + (0.045 + 0.02 * Math.sin(t * 0.6 + i)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.moveTo(x - 46 + wob, 0);
      ctx.lineTo(x + 46 + wob, 0);
      ctx.lineTo(x + 132 + wob, H);
      ctx.lineTo(x - 16 + wob, H);
      ctx.closePath();
      ctx.fill();
    }

    /* 远景岩壁：视差最慢的一层，用大块深色阶梯轮廓 */
    const offset = -(camera.x * 0.25);
    ctx.fillStyle = 'rgba(3,19,26,0.6)';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i <= 14; i++) {
      const x = i * 120 + offset % 240;
      const h = 150 + Math.sin(i * 1.7) * 60 + Math.cos(i * 0.9) * 34;
      ctx.lineTo(x, H - h);
    }
    ctx.lineTo(W + 240, H);
    ctx.closePath();
    ctx.fill();
  }

  function drawGround(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#0b3340';
    ctx.fillRect(-200, WALK_TOP - 140, WORLD_W + 400, H);
    ctx.fillStyle = '#9c8557';
    ctx.fillRect(-200, WALK_TOP, WORLD_W + 400, H);
    ctx.fillStyle = '#b39a67';
    ctx.fillRect(-200, WALK_TOP, WORLD_W + 400, 24);
    ctx.fillStyle = '#7d6844';
    ctx.fillRect(-200, WALK_BOTTOM + 20, WORLD_W + 400, H);

    /* 地面条带模型覆盖其上：波浪沙丘顶缘 + 横贯全带的石板路 + 潮池，石板路正压在
     * 行走带下沿（视觉中心约 y609），角色脚底落在板面上而不是沙地里。
     * 与潜水海底条带同一画法（整条一次生成、横向拉伸覆盖全世界宽），横向分辨率
     * 由模型帧上限决定、靠像素化通道收口。取不到模型时保留下方的 Canvas 石板矩形兜底。 */
    const drewGroundModel = drawVillagePiece(ctx, 'scene:village_ground', WORLD_W / 2, 750, 262, 5.77, false, 0);
    if (!drewGroundModel) {
      /* 石板路兜底：用错位矩形拼出砖缝，不画平滑线 */
      for (let x = -120; x < WORLD_W + 120; x += 96) {
        const row = Math.abs((x / 96) | 0) % 2;
        ctx.fillStyle = 'rgba(255,244,214,0.06)';
        ctx.fillRect(x, WALK_TOP + 40 + row * 14, 82, 10);
        ctx.fillStyle = 'rgba(24,20,10,0.10)';
        ctx.fillRect(x + 6, WALK_TOP + 54 + row * 14, 70, 3);
      }
    }

    /* 潮池反光：缓慢左右漂移的椭圆亮点 */
    for (let i = 0; i < 14; i++) {
      const x = (i * 137 + 60) % WORLD_W;
      const y = WALK_TOP + 50 + (i % 4) * 24;
      ctx.fillStyle = 'rgba(180,245,255,0.08)';
      ctx.beginPath();
      ctx.ellipse(x + Math.sin(t * 0.5 + i) * 10, y, 26, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 按拼装表把一件组件模型画到世界坐标：模型帧优先（按村庄时钟 + 相位偏移直渲染），
   * 取不到返回 false 由调用方走 Canvas 兜底。
   * 取景补偿：非固定取景模型由 Model3D 按包围盒并集 + 1.12 padding 取景，
   * 请求矩形的高宽比必须不小于模型宽高比（aspect*1.05），高度才是限制维，
   * 模型脚底才会贴请求矩形下沿（再减去 padding 的半边距），横向居中于 cx。
   * 这样拼装表里的 baseY/h 就是地面落点与视觉高，摆放表不用反推画面边距。 */
  function drawVillagePiece(ctx: CanvasRenderingContext2D, key: string, cx: number, baseY: number, visualH: number, aspect: number, flip: boolean, phaseOff: number): boolean {
    if (!deps.model || !deps.model.modelFrame) return false;
    const rectH = Math.max(8, Math.round(visualH * 1.12));
    const rectW = Math.max(8, Math.round(rectH * aspect * 1.05));
    let cv: HTMLCanvasElement | null = null;
    try { cv = deps.model.modelFrame(key, rectW, rectH, t + phaseOff); } catch (e) { cv = null; }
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

  /* NPC 身份 → 专属小屋模型键：三位村民各有身份建筑，其余（数据扩展时）落居民小屋 */
  function hutKeyFor(id: string): string {
    if (id === 'kobura') return 'scene:village_hut_kobura';
    if (id === 'smith') return 'scene:village_hut_smith';
    if (id === 'elder') return 'scene:village_hut_elder';
    return 'scene:village_hut_house';
  }

  /* 世界层同表排序：居民小屋、NPC 小屋、游戏厅、村门、村牌、灯笼、墙边道具、
   * 前景道具与全部角色按各自脚线（baseY / 角色 feet 落点）升序同表绘制。
   * 脚线小的（远）先画、脚线大的（近）后画：玩家走到深处经过灯笼/村牌时会被
   * 其杆身遮住小腿，走到房屋正面时被屋墙挡住（房屋 x 范围另有碰撞禁区，玩家
   * 不会站进屋内）。旧版是建筑整层→角色→前景道具三段固定顺序，玩家永远在
   * 所有建筑前面。前景道具脚线 666–680 大于行走带下沿 642，天然排在最后。 */
  function drawWorldSortedVillage(ctx: CanvasRenderingContext2D) {
    const hutPalettes = [
      ['#2f6f76', '#24565c', '#163a3f', '#f2c14e'],
      ['#8a5a30', '#6d4523', '#4a2e16', '#ff9f5a'],
      ['#5b4677', '#463458', '#2d2138', '#c9a6e8'],
    ];
    const fillerPal = ['#3d6b6a', '#2c4f4e', '#1d3436', '#f2c14e'];
    const items: Array<{ y: number; draw: () => void }> = [];

    /* ① 巷后居民小屋 */
    for (const f of FILLER_HOUSES) {
      items.push({
        y: f.baseY,
        draw: () => {
          if (!drawVillagePiece(ctx, f.key, f.x, f.baseY, f.h, f.aspect, !!f.flip, f.phase || 0)) {
            drawHut(ctx, f.x, f.baseY, Math.round(f.h * f.aspect), Math.round(f.h * 0.62), fillerPal, '');
          }
        },
      });
    }

    /* ② NPC 身份小屋：屋体以本人位置为中心（门口正对 NPC，与 Canvas 回落路径同口径；
     * 旧版左移 72px 让 NPC 站到右墙角、与门口脱节）。名字不再画在居中招牌上
     * （立绘会整块遮住牌面），改为屋顶上方的浮字标牌。 */
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      const pal = hutPalettes[i % hutPalettes.length];
      const isElder = npc.id === 'elder';
      const hutH = isElder ? 215 : 208;
      const hutAspect = isElder ? 0.98 : 1.18;
      const hutBaseY = npc.y + 4;
      items.push({
        y: npc.y,
        draw: () => {
          if (drawVillagePiece(ctx, hutKeyFor(npc.id), npc.x, hutBaseY, hutH, hutAspect, false, i % 2 ? 0.5 : 0)) {
            text(ctx, npc.name, npc.x, hutBaseY - hutH - 10, 15, '#eaf7fb', 'center', 'bold');
          } else {
            drawHut(ctx, npc.x, npc.y - 6, 210, 128, pal, npc.name);
          }
        },
      });
    }

    /* ③ 游戏厅建筑与门头灯串同件：灯串是门头的一部分，挂在建筑正面上，
     * 按建筑脚线一起画（旧版按自身 baseY=556 排在建筑之前，灯串下沿被建筑盖住）。 */
    items.push({
      y: ARCADE.y,
      draw: () => {
        const cx = ARCADE.x;
        const baseY = ARCADE.y + 4;
        const arcadeH = 205;
        if (drawVillagePiece(ctx, 'scene:village_arcade', cx, baseY, arcadeH, 1.23, false, 0)) {
          const open = arcadeUnlocked(S);
          if (!open) {
            ctx.fillStyle = 'rgba(10,18,24,0.38)';
            ctx.fillRect(cx - Math.round(arcadeH * 1.23 * 0.5), baseY - Math.round(arcadeH * 0.97), Math.round(arcadeH * 1.23), Math.round(arcadeH * 0.3));
          }
          text(ctx, '游戏厅', cx, baseY - Math.round(arcadeH * 0.836) + 9, 27, '#ffffff', 'center', 'bold');
          text(ctx, open ? '营业中' : '信任度 ' + CONFIG.arcadeTrust + ' 开放', cx, baseY - Math.round(arcadeH * 0.62) + 4, 13, open ? '#2e7d5b' : '#a63d2e', 'center', 'bold');
        } else {
          drawArcade(ctx);
        }
        drawVillagePiece(ctx, 'scene:village_lantern_string', cx - 15, 556, 100, 2.56, false, 0);
      },
    });

    /* ④ 村口门 */
    items.push({
      y: EXIT.y,
      draw: () => {
        const cx = EXIT.x;
        const baseY = EXIT.y + 6;
        if (drawVillagePiece(ctx, 'scene:village_gate', cx, baseY, 200, 1.0, false, 0)) {
          text(ctx, '村口', cx, baseY - 136 + 5, 15, '#5a3d1a', 'center', 'bold');
          text(ctx, '离开', cx, baseY - 70, 13, 'rgba(255,233,184,0.85)', 'center', 'bold');
        } else {
          drawExitGate(ctx);
        }
      },
    });

    /* ⑤ 村牌：脚线 540，是巷中地标而非屋前前景——按脚线排在深处，玩家经过时
     * 会被牌面/立柱遮住。旧注释说它压在屋角前面，但旧实现画在建筑层、实际在
     * 角色之后，意图与实现互斥，现以脚线为准。 */
    items.push({
      y: 540,
      draw: () => {
        const signH = 118;
        if (drawVillagePiece(ctx, 'scene:village_sign', 634, 540, signH, 1.32, false, 0)) {
          text(ctx, '鲛人村', 634, 540 - Math.round(signH * 0.7) + 6, 19, '#3a2a14', 'center', 'bold');
        } else {
          ctx.fillStyle = '#8a7a58';
          ctx.fillRect(560, 430, 12, 92);
          ctx.fillRect(696, 430, 12, 92);
          ctx.fillStyle = '#a08e66';
          ctx.fillRect(544, 408, 180, 34);
          ctx.fillStyle = '#6c5c3e';
          ctx.fillRect(544, 442, 180, 8);
          text(ctx, '鲛人村', 634, 432, 20, '#2b2416', 'center', 'bold');
        }
      },
    });

    /* ⑥ 灯笼组（逐盏按脚线，两盏石灯笼夹村牌脚） */
    for (let i = 0; i < LANTERN_POST_XS.length; i++) {
      const lx = LANTERN_POST_XS[i];
      const flip = i % 2 === 1;
      items.push({
        y: 552,
        draw: () => {
          if (!drawVillagePiece(ctx, 'scene:village_lantern_post', lx, 552, 165, 0.53, flip, flip ? 0.5 : 0)) {
            drawLanterns(ctx);
          }
        },
      });
    }
    items.push({ y: 556, draw: () => { drawVillagePiece(ctx, 'scene:village_lantern_stone', 520, 556, 76, 0.62, false, 0); } });
    items.push({ y: 556, draw: () => { drawVillagePiece(ctx, 'scene:village_lantern_stone', 748, 556, 76, 0.62, true, 0.5); } });

    /* ⑦ 墙边散布道具按各自脚线 */
    for (const p of BACK_PROPS) {
      items.push({
        y: p.baseY,
        draw: () => { drawVillagePiece(ctx, p.key, p.x, p.baseY, p.h, p.aspect, !!p.flip, p.phase || 0); },
      });
    }

    /* ⑧ 前景道具：脚线大于行走带下沿，排在所有角色之后，只压脚踝 */
    for (const p of FRONT_PROPS) {
      items.push({
        y: p.baseY,
        draw: () => { drawVillagePiece(ctx, p.key, p.x, p.baseY, p.h, p.aspect, !!p.flip, p.phase || 0); },
      });
    }

    /* ⑨ 角色：NPC 以 feet 落点（y+4）、玩家同样以 feet 落点入表，与建筑同表排序；
     * NPC 与玩家之间的先后仍由脚线决定（同深时入表顺序 NPC 在前、玩家在后）。 */
    const near = nearSpot();
    for (const npc of npcs) {
      items.push({ y: npc.y + 4, draw: () => drawNpc(ctx, npc, near === npc) });
    }
    if (player) {
      const pl = player;
      items.push({ y: pl.y + 4, draw: () => drawPlayer(ctx, pl) });
    }

    items.sort((a, b) => a.y - b.y);
    for (const it of items) it.draw();
  }

  function drawHut(ctx: CanvasRenderingContext2D, cx: number, baseY: number, w: number, h: number, pal: string[], label: string) {
    const left = cx - w / 2;
    /* 墙体与明暗：三档色阶，靠色块而非渐变表现体积 */
    ctx.fillStyle = pal[1];
    ctx.fillRect(left, baseY - h, w, h);
    ctx.fillStyle = pal[0];
    ctx.fillRect(left, baseY - h, w, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(left, baseY - h, 12, h);
    ctx.fillStyle = pal[2];
    ctx.fillRect(left, baseY - 16, w, 16);

    /* 阶梯屋顶：三层收窄，避免平滑三角形 */
    ctx.fillStyle = pal[2];
    ctx.fillRect(left - 18, baseY - h - 20, w + 36, 20);
    ctx.fillStyle = pal[1];
    ctx.fillRect(left - 10, baseY - h - 36, w + 20, 18);
    ctx.fillStyle = pal[0];
    ctx.fillRect(left + 10, baseY - h - 52, w - 20, 18);

    /* 门与窗：窗口暖光，夜间辨识度高 */
    const doorW = 46;
    const doorH = 62;
    ctx.fillStyle = pal[2];
    ctx.fillRect(cx - doorW / 2, baseY - doorH, doorW, doorH);
    ctx.fillStyle = 'rgba(255,214,120,0.25)';
    ctx.fillRect(cx - doorW / 2 + 6, baseY - doorH + 8, doorW - 12, 4);

    const winY = baseY - h + 36;
    ctx.fillStyle = pal[3] || '#f2c14e';
    ctx.fillRect(left + 24, winY, 34, 28);
    ctx.fillRect(left + w - 58, winY, 34, 28);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(left + 39, winY, 4, 28);
    ctx.fillRect(left + w - 43, winY, 4, 28);

    /* 招牌：木牌 + 名字，比把名字浮在空中更贴合村庄 */
    ctx.fillStyle = '#4a3a22';
    ctx.fillRect(cx - 54, baseY - 74, 108, 28);
    ctx.fillStyle = '#6b5330';
    ctx.fillRect(cx - 50, baseY - 71, 100, 22);
    text(ctx, label, cx, baseY - 54, 16, '#ffe9b8', 'center', 'bold');
  }

  function drawArcade(ctx: CanvasRenderingContext2D) {
    const open = arcadeUnlocked(S);
    const cx = ARCADE.x;
    const baseY = ARCADE.y - 4;
    const w = 240;
    const h = 150;
    const left = cx - w / 2;

    ctx.fillStyle = '#1d3b52';
    ctx.fillRect(left, baseY - h, w, h);
    ctx.fillStyle = '#2b5a78';
    ctx.fillRect(left, baseY - h, w, 22);
    ctx.fillStyle = '#122736';
    ctx.fillRect(left, baseY - 18, w, 18);

    /* 霓虹招牌：灯的明暗随时间错开，像真的在闪 */
    const on = Math.sin(t * 1.8) > -0.4;
    ctx.fillStyle = open ? (on ? '#ff5fa2' : '#a03465') : '#5b6570';
    ctx.fillRect(left + 20, baseY - h - 26, w - 40, 30);
    text(ctx, '游戏厅', cx, baseY - h - 4, 22, open ? '#fff3f8' : '#c7d3da', 'center', 'bold');

    /* 门洞与门帘 */
    ctx.fillStyle = '#0b1a24';
    ctx.fillRect(cx - 38, baseY - 92, 76, 92);
    ctx.fillStyle = open ? '#ffd166' : '#3b4a55';
    ctx.fillRect(cx - 26, baseY - 82, 52, 6);

    /* 招牌下的小灯串 */
    for (let i = 0; i < 7; i++) {
      const lx = left + 24 + i * 32;
      const lit = open && Math.sin(t * 2.5 + i * 0.9) > -0.2;
      ctx.fillStyle = lit ? '#ffe27a' : '#4d5b63';
      ctx.fillRect(lx, baseY - 106, 8, 8);
    }

    text(ctx, open ? '营业中' : '信任度 ' + CONFIG.arcadeTrust + ' 开放',
      cx, baseY - 34, 14, open ? '#8fe3d6' : '#c98b8b', 'center', 'bold');
  }

  function drawExitGate(ctx: CanvasRenderingContext2D) {
    const cx = EXIT.x;
    const baseY = EXIT.y + 6;
    ctx.fillStyle = '#6d4b32';
    ctx.fillRect(cx - 64, baseY - 140, 18, 146);
    ctx.fillRect(cx + 46, baseY - 140, 18, 146);
    ctx.fillStyle = '#8a6440';
    ctx.fillRect(cx - 88, baseY - 156, 176, 18);
    ctx.fillStyle = '#5a3c26';
    ctx.fillRect(cx - 74, baseY - 176, 148, 16);
    text(ctx, '村口', cx, baseY - 132, 18, '#ffe9b8', 'center', 'bold');
    text(ctx, '离开', cx, baseY - 72, 13, 'rgba(255,233,184,0.7)', 'center');
  }

  function drawLanterns(ctx: CanvasRenderingContext2D) {
    for (let x = 160; x < WORLD_W - 80; x += 280) {
      ctx.fillStyle = '#4a3a22';
      ctx.fillRect(x, 400, 8, 150);
      ctx.fillStyle = '#6b5330';
      ctx.fillRect(x - 18, 398, 44, 8);
      /* #88：灯体绕挂点(x+4,406)摆动而非整体平移，摆角由位置错相；
       * 杆身不动、仅灯体与光晕随摆，光晕再叠呼吸明灭。 */
      const sway = Math.sin(t * 1.0 + x * 0.013);
      const lx = x + 4 + sway * 5;
      const ly = 424 + Math.abs(sway) * 1.5;
      const glow = 0.55 + 0.25 * Math.sin(t * 1.2 + x);
      ctx.globalAlpha = 0.35 * glow;
      ctx.fillStyle = '#ffb04a';
      ctx.beginPath();
      ctx.arc(lx, ly, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(74,58,34,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 4, 406);
      ctx.lineTo(lx, ly - 14);
      ctx.stroke();
      ctx.fillStyle = '#ffcf7a';
      ctx.fillRect(lx - 10, ly - 10, 20, 20);
      ctx.fillStyle = '#ff9a3c';
      ctx.fillRect(lx - 10, ly + 2, 20, 8);
    }
  }

  function drawBubbles(ctx: CanvasRenderingContext2D) {
    for (const b of bubbles) {
      ctx.strokeStyle = 'rgba(190,240,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  /* ============================ 渲染：角色 ============================ */

  /* 角色绘制 drawNpc/drawPlayer 已并入 drawWorldSortedVillage 同表排序，
   * 不再有独立的角色层（旧 drawEntities 只排角色之间、建筑不参与）。 */

  function depthScale(y: number) {
    const raw = (y - WALK_TOP) / Math.max(1, WALK_BOTTOM - WALK_TOP);
    return 0.86 + clamp(raw, 0, 1) * 0.22;
  }

  function drawNpc(ctx: CanvasRenderingContext2D, npc: NpcSpot, isNear: boolean) {
    const s = depthScale(npc.y);
    /* #77 待机生命感（纯参数）：呼吸缩放 + 低频 bob 合成；每约 14s 有一段
     * 1.0s 伸懒腰（轻微拉高、上浮），相位按 x 错开避免全村同步。
     * 玩家进入 220px 时身体轻微朝向玩家倾斜并抬头（上浮 3px）：
     * 头顶标记与名字不跟随，倾斜只作用于本体精灵——正面精灵镜像会变假侧面，
     * 故不翻转，只做平移倾斜，这是城市场景下的程序化近似。 */
    const phase = npc.x * 0.01;
    const breath = 1 + 0.015 * Math.sin(t * 0.9 + phase);
    const stretchCyc = ((t * 0.07 + phase * 0.13) % 1 + 1) % 1;
    const stretch = stretchCyc < 0.07 ? Math.sin(stretchCyc / 0.07 * Math.PI) : 0;
    let leanX = 0;
    let headLift = 0;
    if (player) {
      const dxp = player.x - npc.x;
      const distP = Math.hypot(dxp, (player.y - npc.y) * 0.7);
      if (distP < 220) {
        const k = 1 - distP / 220;
        leanX = clamp(dxp / 220, -1, 1) * 4 * k;
        headLift = 3 * k;
      }
    }
    const bob = Math.sin(t * 1.1 + phase) * 2 - stretch * 4 - headLift;

    /* 交互高亮：脚下的光圈，靠近才出现，避免场景到处发光 */
    if (isNear) {
      ctx.strokeStyle = 'rgba(255,209,102,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(npc.x, npc.y + 4, 34 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    /* 尺寸沿用旧 90s x 176s（深度 s 缩放，视觉高约 151-190px）：宽高比贴源图
     * 帧，模型帧与 SVG 回退同高；与戴夫 120s x 160s 同属一个高度家族。锚 feet 直接把底边
     * 贴在 npc.y+4s（旧代码是「中心上移 84s」近似，脚底略高 4s px，改锚后站位
     * 反而更齐）；bob 与 leanX 折进 opts（bob 进 y、leanX 的倾斜意图只做平移，
     * 与旧实现一致不真旋转）；呼吸/伸懒腰的纵缩放进 h 一起折现（h × breath
     * 只拉高、不动底边，因为锚在脚）。 */
    // NPC 与戴夫（drawPlayer）如今同走 Actors 的统一管道：NPC 站姿、
    // 正面朝向（建模已改正面），不按玩家位置左右镜像，镜像会把正面转成左右
    // 翻转的假侧面——缺图时由 Actors 落到统一占位，不再拼像素配色。t 传场景
    // 时钟 t，站姿模型相位只在呼吸节律上动，不抢 #77 的 breath。
    if (deps.actors && typeof deps.actors.drawCharacter === 'function') {
      deps.actors.drawCharacter(ctx, npc.id, 'stand', {
        x: npc.x + leanX,
        y: npc.y + 4 * s + bob,
        w: 90 * s,
        h: 176 * s * breath * (1 + stretch * 0.03),
        anchor: 'feet',
        tSec: t,
        flip: false,
      });
    }
    /* Actors 不可用时直接不画本体（只剩名字/标记）也不抛错：走到这里
     * 只说明宿主没注入 Actors，留白比再画一个色块小人更利于发现管线断链。 */
    drawNpcBubble(ctx, npc, s, bob);

    /* 头顶标记：有可接任务或无人机就绪时给一个「!」 */
    const mark = npcMark(npc);
    if (mark) {
      const my = npc.y - 128 * s + bob;
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(npc.x - 3, my - 22, 6, 14);
      ctx.fillRect(npc.x - 3, my - 4, 6, 5);
    }

    text(ctx, npc.name, npc.x, npc.y + 22, 15, '#eaf7fb', 'center', 'bold');
    if (npc.role) text(ctx, npc.role, npc.x, npc.y + 40, 11, 'rgba(160,206,222,0.85)', 'center');
  }

  /* #78 气泡：openPanel 时把首行说明同步到当前 NPC 头顶，按 bornAt 逐字长出；
   * 头像点头近似为气泡轻点（y 随说话节律小幅起伏）。面板打开时场景仍在
   * 背景渲染，所以气泡可见；关面板即清，不会与下一位 NPC 串台。 */
  function drawNpcBubble(ctx: CanvasRenderingContext2D, npc: NpcSpot, s: number, bob: number) {
    if (!dialogBubble || dialogBubble.npcId !== npc.id) return;
    const age = Math.max(0, t - dialogBubble.bornAt);
    const shown = dialogBubble.text.slice(0, Math.min(dialogBubble.text.length, 2 + Math.floor(age * 11)));
    if (!shown) return;
    const nod = Math.sin(age * 4) * 1.5;
    const bx = npc.x + 58 * s;
    const by = npc.y - 150 * s + bob + nod;
    const bw = Math.min(260, 44 + shown.length * 10);
    const bh = 40;
    ctx.save();
    ctx.globalAlpha = 0.96;
    roundRect(ctx, bx - bw / 2, by - bh / 2, bw, bh, 12);
    ctx.fillStyle = 'rgba(10,38,48,0.94)';
    ctx.fill();
    ctx.strokeStyle = '#7fd1c7';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx - bw / 2 + 14, by + bh / 2 - 2);
    ctx.lineTo(bx - bw / 2 + 2, by + bh / 2 + 12);
    ctx.lineTo(bx - bw / 2 + 38, by + bh / 2 - 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10,38,48,0.94)';
    ctx.fill();
    text(ctx, shown, bx, by + 6, 13, '#eaf7fb', 'center');
    ctx.restore();
  }

  function npcMark(npc: NpcSpot) {
    const st = ensureState(S);
    if (!st) return false;
    if (npc.id === 'elder') {
      return getQuests().some(function (q) { return q && q.id && !isDone(st, q.id); });
    }
    if (npc.id === 'kobura') return hasDrone(st) && !panel;
    if (npc.id === 'smith') return smithUnlocked(st);
    return false;
  }


  function drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState) {
    const s = depthScale(p.y);
    /* 与 NPC 同走 Actors 统一管道（模型帧 → SVG → 统一占位），删除了原
     * fillRect 程序化小人：同一模型家族在各场景里同宽高、同朝向，单独画只会和
     * NPC、据点里的戴夫悄悄分叉。姿势按当帧是否前进选：前进时 w 的脚步相位
     * 由 p.walk（update 只按钳位后真实位移以新步态标定累积、停步即冻结）付给 walkSea，
     * 因此停下瞬间相位停在哪张帧就停在哪张，不会在原地 march；站定时换静态
     * standSea 并把场景时钟 t 喂给它呼吸。moving 来自 update 用帧前帧后坐标
     * 差算的实际位移，按键抵墙钳位后位移为零便也停步（见 update）。
     * 尺寸取据点日常戴夫同一的 120s x 160s：宽高比（0.75）与模型/SVG 源图一致，
     * 模型帧按框适配入画时字形高度与 SVG 回退整图绘制才同高；与 NPC 的 90s x
     * 176s 同属 160-176s 高度家族、同乘 depthScale s，村里纵深移动时不忽大忽小。
     * 旧色块图形高约 100s 是矮压缩小，与 NPC 并排会缩一号，故随这次统一一并拉齐。
     * 锚 feet 把底边贴在 p.y+4，与原影子椭圆同落点；原色块人随 bob 上下浮动
     * 用在这里会让脚离地，所以起伏改走模型相位而非整只平移。flip 沿用
     * diving 的极性：模型朝左，前进方向朝右（facing>0）才翻转。 */
    const moving = !!p.moving;
    const pose = moving ? 'walkSea' : 'standSea';
    const tSec = moving ? p.walk : t;
    if (deps.actors && typeof deps.actors.drawCharacter === 'function') {
      deps.actors.drawCharacter(ctx, 'dave', pose, {
        x: p.x,
        y: p.y + 4,
        w: 120 * s,
        h: 160 * s,
        anchor: 'feet',
        flip: p.facing > 0,
        tSec: tSec,
        transition: true,
        shadow: true,
      });
    }
    /* Actors 不可用时不画本体、留白即可：走到这里只说明宿主管道断链，
     * 画回色块小人反而掩盖故障。 */
  }

  function drawParticles(ctx: CanvasRenderingContext2D) {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  /* ============================ 渲染：HUD / 提示 ============================ */

  function drawHud(ctx: CanvasRenderingContext2D) {
    const st = ensureState(S) as VillageState;
    const trust = trustOf(st);
    const quests = getQuests();
    const done = quests.filter(function (q) { return q && q.id && isDone(st, q.id); }).length;

    ctx.save();
    roundRect(ctx, 18, 14, 456, 96, 14);
    ctx.fillStyle = 'rgba(5,24,32,0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(127,209,199,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    text(ctx, '鲛人村 · 信任度', 36, 42, 17, '#9fd3e8', 'left', 'bold');
    text(ctx, trust + ' / ' + CONFIG.trustBarMax, 452, 42, 17, '#ffd166', 'right', 'bold');

    /* 信任度格子：10 格，超过 10 的值不增加格数，只在数字上体现 */
    for (let i = 0; i < CONFIG.trustBarMax; i++) {
      const on = i < trust;
      ctx.fillStyle = on ? '#7fd1c7' : 'rgba(127,209,199,0.16)';
      ctx.fillRect(36 + i * 42, 52, 36, 12);
      ctx.fillStyle = on ? 'rgba(255,255,255,0.22)' : 'transparent';
      ctx.fillRect(36 + i * 42, 52, 36, 4);
    }

    /* #79 委托计数滚动：完成瞬间数字从上一个值滚到新值（0.75s）再落定，
     * 落定后与静态文案一致；hudData 的 questsDone 仍是事实来源，这里只做展示。 */
    const dispDone = (questBeam && done > 0) ? Math.floor(Math.max(0, done - 1) + clamp(questBeam.age / 0.75, 0, 1)) : done;
    const bits = [
      '现金 ' + num(st.cash, 0).toLocaleString() + ' 円',
      '委托 ' + dispDone + '/' + quests.length,
      '无人机 ' + (hasDrone(st) ? '已解锁' : '未解锁'),
      '游戏厅 ' + (arcadeUnlocked(st) ? '营业' : '锁住'),
    ];
    text(ctx, bits.join('　·　'), 36, 92, 13, '#a9cbd8');
    ctx.restore();

    /* 右上角两个按钮：任务板与离开 */
    drawHudButton(ctx, W - 268, 16, 110, 38, '任务板 T', { a: 'help' });
    drawHudButton(ctx, W - 150, 16, 132, 38, '离开村庄', { a: 'exit' }, '#ff8a80');
  }

  function drawHudButton(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, label: string, action: PanelAction, accent?: string) {
    roundRect(ctx, x, y, w, h, 10);
    ctx.fillStyle = 'rgba(7,28,38,0.86)';
    ctx.fill();
    ctx.strokeStyle = accent || 'rgba(127,209,199,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    text(ctx, label, x + w / 2, y + h / 2 + 6, 15, '#dff1f8', 'center', 'bold');
    if (!panel) hits.push({ x: x, y: y, w: w, h: h, action: action });
  }

  function drawPrompt(ctx: CanvasRenderingContext2D) {
    const spot = nearSpot();
    const barY = H - 42;
    ctx.fillStyle = 'rgba(4,18,24,0.62)';
    ctx.fillRect(0, barY - 16, W, 58);
    text(ctx, '← → ↑ ↓ 移动　E 交互　T 任务板　ESC 离开村庄', 26, barY + 10, 14, 'rgba(190,224,238,0.85)');

    if (!spot) return;

    const label = spot.kind === 'exit'
      ? '离开村庄'
      : spot.kind === 'arcade'
        ? (arcadeUnlocked(S) ? '进入游戏厅' : '查看游戏厅')
        : '与 ' + spot.name + ' 交谈';

    const w = Math.max(190, 132 + label.length * 15);
    const x = W / 2 - w / 2;
    const y = H - 118;
    roundRect(ctx, x, y, w, 48, 12);
    ctx.fillStyle = 'rgba(8,34,44,0.94)';
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#ffd166';
    roundRect(ctx, x + 12, y + 10, 30, 28, 6);
    ctx.fill();
    text(ctx, 'E', x + 27, y + 30, 18, '#2b2416', 'center', 'bold');
    text(ctx, label, x + 54, y + 31, 18, '#eaf7fb', 'left', 'bold');
  }

  /* #79 交付光柱：世界坐标画在角色之前（脚下光柱不遮人）。age/life 由
   * update 推进，start 时清零；光柱宽度先扩后收，末尾淡出。 */
  function drawQuestBeam(ctx: CanvasRenderingContext2D) {
    if (!questBeam) return;
    const age = questBeam.age;
    const fade = clamp(questBeam.life / 0.5, 0, 1);
    const grow = clamp(age / 0.27, 0, 1);
    const wdt = (26 + 34 * grow) * (1 - 0.3 * (1 - fade));
    const x0 = questBeam.x - wdt / 2;
    const y1 = questBeam.y + 4;
    const y0 = y1 - 190;
    ctx.save();
    ctx.globalAlpha = 0.55 * fade;
    const grad = ctx.createLinearGradient(0, y0, 0, y1);
    grad.addColorStop(0, 'rgba(255,233,160,0)');
    grad.addColorStop(0.7, 'rgba(255,233,160,0.75)');
    grad.addColorStop(1, 'rgba(255,209,102,0.95)');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, y0, wdt, y1 - y0);
    ctx.globalAlpha = 0.8 * fade;
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.ellipse(questBeam.x, y1, wdt * 0.75, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBanner(ctx: CanvasRenderingContext2D) {
    if (!banner) return;
    const alpha = clamp(banner.life / 0.75, 0, 1);
    const w = Math.min(W - 120, 220 + banner.text.length * 18);
    const x = W / 2 - w / 2;
    const y = 128;
    ctx.save();
    ctx.globalAlpha = alpha;
    /* #79 星标弹跳：横幅出现头 0.75s 内整体 overshoot（1→1.12→1），
     * 并在框前画一颗随同一节律缩放的星形标记；之后回归原样，不持续闪烁。 */
    const ageB = (banner.age != null ? banner.age : 0);
    const pop = ageB < 0.75 ? 1 + 0.12 * Math.sin(Math.min(1, ageB / 0.75) * Math.PI) : 1;
    ctx.translate(W / 2, y + 24);
    ctx.scale(pop, pop);
    ctx.translate(-W / 2, -(y + 24));
    roundRect(ctx, x, y, w, 48, 12);
    ctx.fillStyle = 'rgba(16,46,30,0.94)';
    ctx.fill();
    ctx.strokeStyle = banner.color || '#ffd166';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, banner.text, W / 2, y + 31, 17, banner.color || '#ffd166', 'center', 'bold');
    if (ageB < 1.35) {
      const sx = x - 22;
      const sy = y + 24;
      const sr = 13 * (ageB < 0.75 ? pop : 1);
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const ang = -Math.PI / 2 + k * Math.PI / 5;
        const rr = (k % 2 === 0) ? sr : sr * 0.45;
        const px = sx + Math.cos(ang) * rr;
        const py = sy + Math.sin(ang) * rr;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawMessages(ctx: CanvasRenderingContext2D) {
    if (!messages.length) return;
    let y = 196;
    for (const m of messages) {
      const alpha = clamp(m.life, 0, 1);
      const color = m.type === 'bad' ? '#ff8a80' : (m.type === 'good' ? '#8fe3a0' : '#9fd3e8');
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(4,18,24,0.85)';
      roundRect(ctx, W / 2 - 250, y, 500, 34, 8);
      ctx.fill();
      text(ctx, m.text, W / 2, y + 23, 14, color, 'center');
      ctx.restore();
      y += 42;
    }
  }

  /* ============================ 渲染：面板 ============================ */

  function drawPanel(ctx: CanvasRenderingContext2D) {
    if (!panel) return;
    const P = { x: 160, y: 88, w: 960, h: 564 };

    ctx.save();
    ctx.fillStyle = 'rgba(2,10,14,0.76)';
    ctx.fillRect(0, 0, W, H);

    roundRect(ctx, P.x, P.y, P.w, P.h, 18);
    ctx.fillStyle = 'rgba(8,32,42,0.98)';
    ctx.fill();
    ctx.strokeStyle = '#2f7f96';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* 标题条：只铺上半部分，底部用底色接缝，保持圆角干净 */
    ctx.save();
    roundRect(ctx, P.x, P.y, P.w, P.h, 18);
    ctx.clip();
    ctx.fillStyle = '#114a5e';
    ctx.fillRect(P.x, P.y, P.w, 78);
    ctx.restore();

    text(ctx, panel.title, P.x + 28, P.y + 46, 25, '#eaf7fb', 'left', 'bold');
    if (panel.subtitle) text(ctx, panel.subtitle, P.x + 28, P.y + 68, 13, '#9fd3e8');

    /* 关闭按钮 */
    const cb = { x: P.x + P.w - 108, y: P.y + 22, w: 84, h: 34 };
    roundRect(ctx, cb.x, cb.y, cb.w, cb.h, 9);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.stroke();
    text(ctx, '关闭', cb.x + cb.w / 2, cb.y + 23, 15, '#eaf7fb', 'center', 'bold');
    hits.push({ x: cb.x, y: cb.y, w: cb.w, h: cb.h, action: { a: 'close' } });

    /* 说明区：逐行排版，行数由文案决定。
     * #78 面板逐字：首行按 panelTypeT 逐字出现（每秒 18 字），长文后续行跟随显形；
     * 全部显完后与原静态排版一致，行高占位不变，不会引起条目区上下跳。 */
    let y = P.y + 104;
    {
      const linesAll = panel.lines || [];
      const joined = linesAll.join('');
      const budget = Math.min(joined.length, 4 + Math.floor(panelTypeT * 18));
      let spent = 0;
      for (const line of linesAll) {
        const rows = wrapText(ctx, line, P.w - 72, 15);
        for (const ln of rows) {
          const avail = Math.max(0, budget - spent);
          const vis = ln.slice(0, Math.min(ln.length, avail));
          if (vis) text(ctx, vis, P.x + 32, y, 15, '#bfe3ef');
          spent += ln.length;
          y += 24;
        }
      }
    }
    y += 6;

    /* 条目区：整行可点，右侧是动作按钮的外观 */
    const rows = panel.rows || [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const r = { x: P.x + 26, y: y, w: P.w - 52, h: 56 };
      if (r.y + r.h > P.y + P.h - 52) break;

      const hover = mouse.x >= r.x && mouse.x <= r.x + r.w && mouse.y >= r.y && mouse.y <= r.y + r.h;
      roundRect(ctx, r.x, r.y, r.w, r.h, 10);
      ctx.fillStyle = row.disabled ? 'rgba(18,48,60,0.55)' : (hover ? '#1a5668' : '#123a48');
      ctx.fill();
      ctx.strokeStyle = row.disabled ? 'rgba(120,150,160,0.30)' : 'rgba(89,170,190,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      text(ctx, String(i + 1), r.x + 18, r.y + 34, 15, 'rgba(160,206,222,0.7)', 'left', 'bold');

      const labelColor = row.disabled ? 'rgba(210,225,232,0.75)' : '#eaf7fb';
      const labelText = clipText(ctx, row.label || '', r.w - 240, 18, true);
      text(ctx, labelText, r.x + 44, r.y + 26, 18, labelColor, 'left', 'bold');

      if (row.tag) {
        const tw = 14 + row.tag.length * 13;
        roundRect(ctx, r.x + 48 + ctx.measureText(labelText).width, r.y + 12, tw, 18, 5);
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fill();
        text(ctx, row.tag, r.x + 48 + ctx.measureText(labelText).width + tw / 2, r.y + 25, 11, row.tagColor || '#8fd3e8', 'center', 'bold');
      }

      text(ctx, clipText(ctx, row.desc || '', r.w - 240, 13), r.x + 44, r.y + 46, 13,
        row.disabled ? 'rgba(160,196,208,0.55)' : '#9fc3d0');

      /* 右侧动作按钮 */
      const bw = 104;
      const bx = r.x + r.w - bw - 14;
      const by = r.y + 11;
      roundRect(ctx, bx, by, bw, 34, 9);
      ctx.fillStyle = row.disabled ? 'rgba(90,110,120,0.35)' : 'rgba(255,209,102,0.92)';
      ctx.fill();
      text(ctx, row.right || '选择', bx + bw / 2, by + 23, 14,
        row.disabled ? 'rgba(220,235,240,0.6)' : '#2b2416', 'center', 'bold');

      if (row.action && !row.disabled) {
        hits.push({ x: r.x, y: r.y, w: r.w, h: r.h, action: row.action });
      }
      y += CONFIG.rowStep;
    }

    if (panel.footer) {
      text(ctx, clipText(ctx, panel.footer, P.w - 72, 12), P.x + 32, P.y + P.h - 22, 12, 'rgba(150,190,204,0.8)');
    }

    ctx.restore();
  }

  /* ============================ 生命周期 ============================ */

  function externalState(opts?: { S?: GameState | null }): GameState | null {
    if (opts && opts.S) return opts.S;
    try {
      const gs = deps.getState ? deps.getState() : null;
      if (gs) return gs;
    } catch (e) { /* 主控未就绪时用最小状态兜底 */ }
    return null;
  }

  function start(opts?: { S?: GameState | null }) {
    /* 允许重复 start：先清掉上一局残留的监听与面板 */
    unbind();
    closePanel();

    S = ensureState(externalState(opts)) || ensureState(fallbackState());
    started = true;
    finished = false;
    result = null;
    panel = null;
    hits = [];
    keys = {};
    keyGuard = {};
    t = 0;
    mouse = { x: -1, y: -1 };
    banner = null;
    questBeam = null;
    dialogBubble = null;
    panelTypeT = 0;
    messages = [];
    particles = [];
    visitCompleted = [];
    lastClick = { t: -1, x: -1, y: -1 };

    player = { x: PLAYER_START.x, y: PLAYER_START.y, facing: 1, walk: 0, moving: false, _px: PLAYER_START.x, _py: PLAYER_START.y };
    camera = { x: 0 };
    /* 相机首帧就位，避免第一帧从最左端跳一下 */
    camera.x = clamp(player.x - W * 0.45, 0, Math.max(0, WORLD_W - W));

    buildNpcs();
    seedBubbles();

    const cur = S as VillageState;
    const wasUnlocked = !!(cur.village && cur.village.unlocked);
    refreshUnlocks(cur);
    autoAcceptMain(cur);
    checkQuest(cur, {});
    if (!wasUnlocked && cur.village.unlocked) {
      toast('信任度达到 ' + CONFIG.villageUnlockTrust + '，鲛人村正式对你开放', 'good');
    }

    bind();

    if (!welcomed && trustOf(S) === 0) {
      welcomed = true;
      const elder = npcById('elder');
      showDialog(LINES.welcome(elder ? elder.name : '村长'));
    }
  }

  /* 主线任务自动接取：玩家第一次进村之前可能已经打完了 Boss，
   * 若坚持「必须先接任务才算进度」，任务就会永远卡在可接状态。
   * 支线仍保留手动接取（但 checkQuest 对未接取的支线也宽容计数）。 */
  function autoAcceptMain(st: VillageState) {
    for (const q of getQuests()) {
      if (!q || !q.id || q.type !== 'main') continue;
      if (isDone(st, q.id) || isActive(st, q.id)) continue;
      activeEntry(st, q.id);
    }
  }

  function finish(reason: string) {
    if (finished) return;
    finished = true;
    started = false;
    closePanel();
    unbind();

    const st = ensureState(S);
    result = {
      trust: st ? trustOf(st) : 0,
      completedQuests: visitCompleted.map(function (q) { return q.id; }),
      completed: visitCompleted.slice(),
      cash: st ? num(st.cash, 0) : 0,
      unlocked: st ? !!(st.village && st.village.unlocked) : false,
      drone: st ? hasDrone(st) : false,
      goto: pendingGoto,
      reason: reason || 'leave',
    };
    persist(st);
    if (reason === 'leave') toast(LINES.exitConfirm, 'info');
  }

  function stop() {
    if (!finished && started) {
      finish('stop');
      return;
    }
    closePanel();
    unbind();
    started = false;
    keys = {};
  }

  /* ============================ 对外接口 ============================ */

  void panelNpcName;

  return {
    start: start,
    update: update,
    render: render,
    onKey: handleKey,
    onClick: handleClick,

    get finished() { return finished; },
    get result() { return result; },

    /* HUD 快照：主控 / UI2 需要时读取；无存档时返回全零而不是 null，
     * 调用方无需再判空。 */
    get hudData() {
      const st = ensureState(S);
      const quests = getQuests();
      const spot = started ? nearSpot() : null;
      return {
        trust: trustOf(st),
        trustMax: CONFIG.trustBarMax,
        trustNext: CONFIG.villageUnlockTrust,
        unlocked: !!(st && st.village && st.village.unlocked),
        questsTotal: quests.length,
        questsDone: quests.filter(function (q) { return q && q.id && isDone(st, q.id); }).length,
        cash: st ? num(st.cash, 0) : 0,
        day: st ? num(st.day, 1) : 1,
        chapter: st && st.story ? Math.max(0, Math.round(num(st.story.chapter, 0))) : 0,
        completedChapters: st && st.story && Array.isArray(st.story.completedChapters) ? st.story.completedChapters.slice() : [],
        drone: st ? hasDrone(st) : false,
        arcade: arcadeUnlocked(st),
        near: spot ? spot.id : null,
        panel: panel ? panel.type : null,
        finished: finished,
      };
    },

    checkQuest: checkQuest,

    /* 供主控任务面板调用：内部 acceptQuest 只认模块当前 S（村庄场景在本时未必 started），
     * 这里临时把存档引用切到调用方传入的 st 上执行，做完恢复，不污染场景状态。 */
    acceptQuest: function (stIn: GameState | null | undefined, id: string) {
      const prev = S;
      S = (stIn || S) as VillageState | null;
      try { acceptQuest(id); } finally { S = prev; }
    },

    /* 交叉模块只读查询：潜水 HUD / 主控判断无人机是否可用 */
    hasDrone: function (st?: GameState | null) { return hasDrone((st || S) as VillageState | null); },

    /* 调试/验收快照：自动化脚本据此确认面板、NPC 与移动状态 */
    get debugState() {
      return {
        started: started,
        finished: finished,
        trust: trustOf(S),
        unlocked: !!(S && S.village && S.village.unlocked),
        panel: panel ? panel.type : null,
        near: started && nearSpot() ? nearSpot()!.id : null,
        player: player ? { x: Math.round(player.x), y: Math.round(player.y) } : null,
        npcs: npcs.map(function (n) { return { id: n.id, name: n.name, x: n.x }; }),
        visitCompleted: visitCompleted.map(function (q) { return q.id; }),
      };
    },

    stop: stop,
  };
}
