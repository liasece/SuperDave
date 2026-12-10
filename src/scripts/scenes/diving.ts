/**
 * 白天潜水场景（横卷轴）— 由旧 src/js/diving.js 迁入，玩法数值逐字对齐。
 *
 * 设计要点（与旧版文件头一致）：
 * 1. 世界是一块 3840x2400 的连续水域，深度由 y 坐标线性映射到 0~950m，
 *    三个海域（浅/中/深）只是深度带 + 鱼种表 + 背景贴图的区别，
 *    这样玩家从浅游到深是连续体验，而不是切关卡。
 * 2. 鱼的行为只有三种原语（swim 巡游 / hover 悬停 / dash 冲刺），
 *    靠 deps.data.fish[].behavior 分发，新鱼种不需要改代码。
 * 3. 深海用「径向黑暗遮罩 + 手电光圈」实现照明显影，光圈半径随
 *    light 升级变大，制造「升级手电才能下更深」的成长钩子。
 * 4. Boss 战复用同一套潜水框架，只是关掉普通刷鱼、启用 Boss AI 状态机。
 *
 * 与旧版的差异只有依赖入口：旧版是直接挂 window.Diving 的 IIFE 并在
 * 求值期快照数据表、直读 DATA/UI/SFX/Actors/Assets/Game 全局；迁入后
 * 改为 createDiving(deps) 工厂，数据表与各能力经 SceneDeps 注入
 * （deps.data/ui/sfx/actors/assets/model/save），模块求值期不读数据表，
 * 文件内不写任何 window.X = 赋值，组合根负责把返回对象挂到
 * window.Diving 兼容面（A11）。start(opts) 只存 opts.S 引用并改字段、
 * 不替换引用（直接字段赋值仍是历史契约）。双路输入保持旧版原样：
 * 场景自绑 window 键盘/画布监听，同时主控可转发 onKey/onKeyUp/onClick，
 * 两路共用同一套 keys 状态与冷却/去重时间戳逻辑，时序数值不变。
 */
import type { SceneDeps } from '../support/ports';
import type { DemoPhotoSpotDef, DiveHudData, DiveResult, GameData, GameState } from '../support/types';

/** Boss 配置行（BOSSES 表的字段面；数值与旧版逐字一致）。 */
export interface BossConfig {
  hp: number;
  speed: number;
  chargeSpeed: number;
  summonEvery: number;
  phases: number;
  summonIds: string[];
  contactDamage: number;
  lootFish: string;
  lootCount: number;
  lootCash: number;
  intro: string;
}

/** 戴夫动画状态（只属本次下潜的一份 player 对象，绝不写进存档 S）。 */
export interface PlayerAnim {
  state: string;
  stateT: number;
  frameTime: number;
  tilt: number;
  prevFacing: number;
  turnT: number;
  hurtT: number;
  impX: number;
  impY: number;
  dashT: number;
  recoilT: number;
  recoilX: number;
  recoilY: number;
  dryT: number;
  toolT: number;
  bumpT: number;
  bumpCd: number;
  breathT: number;
  bregT: number;
  dustT: number;
  splashT: number;
  entryT: number;
  entrySplash: boolean;
  exitClock: number;
  deadT: number;
  wasSurface: boolean;
  wasFloor: boolean;
  surfCd: number;
  torchAng: number;
  carryRatio: number;
  /** 站立回望（#146）：贴台面且鲨在屏时向鲨侧头转向的幅度 0..1（演示校准，无原作帧据，仅姿态近似）。 */
  lookAtShark: number;
}

export interface PlayerEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hp: number;
  hpMax: number;
  oxygen: number;
  oxygenMax: number;
  invuln: number;
  anim: PlayerAnim;
  [key: string]: any;
}

/** 鱼 / Boss / 召唤物统一实体形状；Boss 专属与状态机期字段走索引签名（any）以免逐字段声明。 */
export interface FishEntity {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  hp: number;
  hpMax: number;
  behavior: string;
  t: number;
  state: string;
  stateT: number;
  isBoss: boolean;
  isMinion: boolean;
  flip: boolean;
  [key: string]: any;
}

export interface HarpoonEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  pierce: number;
  t: number;
  type: string;
  stars: number;
  dmg: number;
  splash: boolean;
  dead?: boolean;
}

/** 鱼群剪影：远景残影只做位移与绘制，不带 hp/行为状态（#150）。 */
export interface SilhouetteFish { x: number; y: number; w: number; vx: number; ph: number; species: string; depth: string }

export interface ChestEntity {
  x: number;
  y: number;
  opened: boolean;
  t: number;
  openT?: number;
}

export interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  r: number;
  drag?: number;
}

export interface BubbleEntity {
  x: number;
  y: number;
  r: number;
  vy: number;
  life: number;
  seed?: number;
}

export interface CapGhostEntity {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  t: number;
  dur: number;
  kind: string;
  ox: number;
  oy: number;
}

/** start(opts) 入参：S 为存档引用（只改字段不替换引用），mode/bossId 与旧版一致。 */
export interface DiveStartOpts {
  S: GameState;
  mode?: string;
  bossId?: string | null;
}

/** debugState 的字段面（与旧版 getter 逐字一致，测试按字段断言）。 */
export interface DiveDebugState {
  mode: string;
  bossId: string | null;
  elapsed: number;
  finished: boolean;
  boss: {
    id: string;
    hp: number;
    hpMax: number;
    phase: number;
    phases: number;
    x: number;
    y: number;
    state: string;
  } | null;
  harpoons: number;
  fishes: number;
  player: { x: number; y: number } | null;
  camera: { x: number; y: number };
  fishList: Array<{ id: string; hp: number; dead: boolean; asleep: boolean; x: number; y: number }>;
}

/** createDiving 返回面：与旧 window.Diving 导出逐项一致（含 getter 组）。 */
export interface DivingApi {
  start(opts: DiveStartOpts): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onKey(e: KeyboardEvent): void;
  onKeyUp(e: KeyboardEvent): void;
  onClick(x: number, y: number): void;
  useTool(name: string): void;
  readonly activeTool: string | null;
  readonly finished: boolean;
  readonly result: DiveResult | null;
  readonly debugState: DiveDebugState;
  readonly hudData: DiveHudData | null;
  /** 玩家主动结束本次潜水（潜水 HUD 按钮）：走 finish(false) 结算并保留渔获。
   *  与 stop() 的区别是语义：stop() 是调试/验收的外部强制中止，endDive() 是玩家正常游玩入口；
   *  两者最终都落到 finish(false)，因此不会出现两套结算结果。 */
  endDive(): void;
  stop(): void;
}

export function createDiving(deps: SceneDeps): DivingApi {
  /* 防御式转发：与旧版「先判全局存在再调用」逐条等价——注入对象或方法
   * 缺席时静默跳过，绝不抛错打断帧循环。 */
  function uiToast(text: string, type?: string): void {
    if (deps.ui && typeof deps.ui.toast === 'function') deps.ui.toast(text, type);
  }
  function sfxPlay(name: string): void {
    if (deps.sfx && typeof deps.sfx.play === 'function') deps.sfx.play(name);
  }


  /* ---- 世界常量 ---- */
  const W = 1280, H = 720;
  const WORLD_W = 3840, WORLD_H = 2400;
  /* 下潜起始点：整张地图的水平中心。用户 2026-12-11 两次纠正——船和角色都要出生在
   * 地图中间，不能贴着世界左边界（旧值 300 让入场画面被相机左钳制，角色偏在屏幕左侧）。
   * 角色、船、无人机初值与出水收尾的靠船方向都从这里取值，不再各写一个数字。 */
  const SPAWN_X = WORLD_W / 2;                    // 1920
  const SURFACE_Y = 140;                          // 水面 y
  const PX_PER_M = (WORLD_H - SURFACE_Y) / 950;   // 像素→米
  const FLOOR_H = 300;                            // 海底条带高度
  /* 玩法钳位（不可改动）：逻辑钳位线就是 SURFACE_Y-30，与 0b4e7d1 原版
   * 一致；回氧判定 atSurface = player.y <= SURFACE_Y+26 依赖「上浮能把
   * 中心压进这条带」，钳位若下移（如曾试的 +37）玩家永远到不了回氧深度
   * （2026-12-11 用户实测「无法上浮到水面呼吸」）。水面漂浮的视觉高度
   * 只许在绘制层偏移（见 drawPlayer 的 FLOAT_DRAW_DY），逻辑坐标一律
   * 不碰——深度、回氧、破水涟漪触发全走 player.y。 */
  const SURFACE_CLAMP_TOP = SURFACE_Y - 30;
  /* 礁塔地形（单一事实来源，由原作三张水下图 01/02/07 逆推，2026-12-11 用户看截图纠正）：
   * 原作石台不是一条从左上向右下单调下行的台阶链，而是多座礁塔、横向 ledge、塔间水道
   * 与低层踏石拼出的立体场景：塔与塔之间有水道可穿，上台可经 ledge 或 step 回升，
   * 洞口与桥下留白是可游通道。所以 PLATFORMS 是一张手工定点的离散石块表（有升有降、
   * 有间隙也有桥），不是母线量化链；深度仍只看 player.y（depthOf），地形整体随 x 下沉
   * 只是让礁场贴合深度带，不参与深度计算。
   * 重排铁律（改表前先验）：①任意两块石块在 x∩y 上不得重叠（只许贴边相接）；
   * ②平台最小宽 220px（<48px 会被布景 inset 夹成碎片，<240px 装不下招牌地标）；
   * ③水道间隙 ≥150px（巡游鲨宽 240 需水道 150-200px 的纵游通道，玩家宽 60 随便穿）；
   * ④vertical 分层：同 x 列块 ty 间隔 ≥150px（ledge 与塔基之间留可游层）；
   * ⑤出生点 (SPAWN_X,200) 在地图中心的开阔水柱里，正下方不要求有台（旧规则「入口
   *   (300,200) 下方 140px 内必有石台」随 2026-12-11 出生点迁到地图中心一并作废）；
   * ⑥同 x 多块时 terrainY 取最浅块的 ty（最上沿），spawn 贴顶 70px 兜底不进石。 */
  // ===== 礁塔平台层（离散石块表）=====
  // 每块：cx 中心横坐标、ty 台面顶 y（向下为正）、w 台面宽、depth 崖面下探深度（视觉柱体厚度）。
  // kind 只进绘制分类（tower=高塔柱 / ledge=横桥薄板 / step=矮踏石），碰撞三者同口径。
  interface Platform {
    cx: number; ty: number; w: number; depth: number; kind: 'tower' | 'ledge' | 'step';
  }
  /** 台面沙帽厚度（px，slope-reef-scene.md 裁定 10px）：世界绘制沙帽与模型台面碎砾共用一份口径。 */
  const SAND_CAP_H = 10;
  /** 礁塔石块表（手工定点）：整体左浅右深（84m→454m），局部有回升（270 高塔、350 高 ledge、
   *  640 step、760 中 ledge）与水道间隙（2510-2680 桥洞、3170-3500 宽水道）。
   *  x 区间互不重叠以外的同列叠台只在 ledge-under-tower 处（630-970 低 ledge 藏在 420-880 高塔之下），
   *  那里 ty 间隔 230px 留足穿游层；其余石块 x 区间整体错开、首尾相接或留 90px 以上水道。 */
  const PLATFORMS: Platform[] = [
    /* 左端浅塔：世界最左的浅水塔（2026-12-11 出生点迁到地图中心前的旧入口塔）。 */
    { cx: 210, ty: 340, w: 420, depth: 300, kind: 'tower' }, // 0-420
    /* 高塔：比左端浅塔高一截，从左端向右是上行台阶。 */
    { cx: 650, ty: 270, w: 460, depth: 180, kind: 'tower' }, // 420-880（底 450）
    /* 低 ledge：高塔正下方 150px 的穿游层（塔底 450 与页顶 600 之间），鲨与玩家可从桥洞下钻出。 */
    { cx: 800, ty: 600, w: 340, depth: 140, kind: 'ledge' }, // 630-970
    /* 桥 ledge：与低 ledge 之间留 10px 水缝，桥下是通往中塔的下层水道。 */
    { cx: 1110, ty: 390, w: 260, depth: 90, kind: 'ledge' }, // 980-1240（底 480）
    /* 中塔：桥下方的主塔体，与桥顶同 x 列间隔 230px。 */
    { cx: 1220, ty: 620, w: 400, depth: 230, kind: 'tower' }, // 1020-1420
    /* 回升塔：从中塔向上 100px，与中塔在 x=1420 贴边相接（ty 520 在中塔体 620-850 之外，无 y 重叠）。 */
    { cx: 1590, ty: 520, w: 340, depth: 180, kind: 'tower' }, // 1420-1760
    /* 高 ledge：回升塔右上方再升一截，塔与 ledge 之间留 170px 穿游层。 */
    { cx: 1720, ty: 350, w: 220, depth: 130, kind: 'ledge' }, // 1610-1830
    /* 深塔：高 ledge 右下方的大落差主塔（浅坑卷轴所在塔顶 1650 的 terrainY 由回升塔给出 520）。 */
    { cx: 1950, ty: 720, w: 420, depth: 250, kind: 'tower' }, // 1740-2160
    /* 踏石：深塔右侧回升 80px 的矮石，桥塔之间的落脚点。 */
    { cx: 2290, ty: 640, w: 240, depth: 150, kind: 'step' }, // 2170-2410
    /* 深塔：宽水道 2510-2680 之外的下一座塔（与踏石 x 重叠 2320-2410，但踏石底 790 与塔顶 850 之间留 60px 水层）。 */
    { cx: 2500, ty: 850, w: 360, depth: 260, kind: 'tower' }, // 2320-2680
    /* 中 ledge：深塔上方 90px 的回升桥面。 */
    { cx: 2840, ty: 760, w: 300, depth: 170, kind: 'ledge' }, // 2690-2990
    /* 深塔：中 ledge 正下方 240px 的塔体（金碎片 3120 所在塔顶）。 */
    { cx: 3000, ty: 1000, w: 340, depth: 240, kind: 'tower' }, // 2830-3170
    /* 尾塔：宽水道 3170-3500 之后的礁场收尾塔。 */
    { cx: 3360, ty: 1070, w: 280, depth: 280, kind: 'tower' }, // 3220-3500，与终塔贴边（x=3500）不重叠
    /* 终塔：世界右缘收尾，与尾塔贴边相接组成右下礁墙。 */
    { cx: 3670, ty: 1220, w: 340, depth: 300, kind: 'tower' }, // 3500-3840
  ];
  /** 某横坐标的地形面：取该列覆盖的最浅块（最小 ty）；无块覆盖处返回 Infinity 表示开阔水体，
   *  调用方须先判有限性（spawn/布景贴地只在有台处取面，间隙是水道不是地形）。 */
  function terrainY(worldX: number): number {
    let best = Infinity;
    for (const pf of PLATFORMS) {
      if (worldX >= pf.cx - pf.w / 2 && worldX <= pf.cx + pf.w / 2 && pf.ty < best) best = pf.ty;
    }
    return best;
  }
  /** 某点是否在某块石台的 solid 区：台面范围取整块宽度（台沿不收边，贴沿站位不穿沿），
   *  顶面向下只挡到沙帽以下 50px（活动面即台地顶层平面，不是整块塔身盒子）；
   *  塔壁中下段只是视觉垫底、不挡叉也不挡人（图 01 桥下/塔间可穿游）。 */
  function platformSolidAt(x: number, y: number): Platform | null {
    for (const pf of PLATFORMS) {
      if (x < pf.cx - pf.w / 2 || x > pf.cx + pf.w / 2) continue;
      if (y >= pf.ty && y <= pf.ty + SAND_CAP_H + 50) return pf;
    }
    return null;
  }
  /** 找「脚下最近块」：在该横坐标有石台且台面顶不高于参考线 yRef 的块里取 ty 最小的一块（顶面离参考线最近）。
   *  玩家下潜拦截用它而不是全列最浅块，否则同一列的桥下水道会被桥面顶住消失（图 01 桥下通道）。
   *  无块覆盖或脚下全是更浅的石块时返回 null（水道/已越过台面，调用方不拦截）。 */
  function platformBelowAt(x: number, yRef: number): Platform | null {
    let best: Platform | null = null;
    for (const pf of PLATFORMS) {
      if (x < pf.cx - pf.w / 2 || x > pf.cx + pf.w / 2) continue;
      if (pf.ty < yRef) continue;
      if (!best || pf.ty < best.ty) best = pf;
    }
    return best;
  }
  /** 把人物/鱼压回台面之上：若中心已进入某块石台的 solid 区，压到该块顶面减余量并清向下速度。
   *  同列多块时以命中的那一块为准（不是最浅块），否则桥下穿游会被上层桥面吸住、桥下通道消失。 */
  function clampToPlatformTop(ent: { x: number; y: number; vy: number }, margin: number): boolean {
    const pf = platformSolidAt(ent.x, ent.y);
    if (!pf) return false;
    const lim = pf.ty - margin;
    if (ent.y > lim) { ent.y = lim; if (ent.vy > 0) ent.vy = 0; return true; }
    return false;
  }

  /** 地形面挡路余量：人物中心不得低于坡面减此值，越界压回并由调用方清向下速度。 */
  const PLAYER_TERRAIN_MARGIN = 20;
  /* 漂浮绘制下沉量（第1条，仅绘制）：漂浮时把精灵往下画多少 px。
   * 旋转几何（120×96 帧、内容 bbox (13,7)-(101,71)、漂浮角 -0.95rad）：
   * 身体顶端在中心上方约 62px、脚蹼底约 +47px；头盔旋转后落在
   * 中心上方约 54px。逻辑中心钳在 SURFACE_Y-30 时，未偏移绘制顶端
   * 在水线上约 92px（整身离水面穿帮）；下沉 67px 后顶端落在水线
   * 上约 25px（头盔出水）、脚蹼底在水线下约 4px——骑在水线。前一版
   * 把这 67px 做成了逻辑钳位（SURFACE_Y+37）导致无法回氧，故收回
   * 逻辑层、只留绘制层。波浪升沉 ±4px 叠加其上不改此结论。 */
  const FLOAT_DRAW_DY = 67;

  /* ---- 玩家/鱼叉常量（数值平衡入口） ---- */
  /* 玩家常量（演示校准，#370/#373/#374）：速度/鱼叉/无敌/回氧/氧尽扣血均为手调演示值，
   * 原作有无氧尽扣血已核（原作氧气耗空后直接扣心，本仓 10/s 为演示节奏近似）；
   * oxygenMax 100+(lv-1)*40 与 HP 上限 3 心均为演示刻度，非原作逐级表（#373/#374）。 */
  const PLAYER = {
    baseSpeed: 260,          // px/s，fins 每级 +12%（演示）
    harpoonSpeed: 900,       // 演示
    harpoonRadius: 26,       // 演示
    invulnTime: 1.5,         // 演示（秒）
    surfaceRegen: 30,        // 水面氧气回复 /s（演示）
    drownDps: 10,            // 氧尽后每秒扣血（演示节奏，#370）
  };

  /* ---- 鱼体型（按稀有度定档） ----
   * 源图是 60x36 格（见 docs/spec/HANDWRITTEN_ART.md），必须按源图的整数倍
   * 绘制：非整数倍时相邻格之间会混入一条半透明细线，看起来像长方形描边，
   * 这是 2026-12-10 修复的像素缝问题（实测见 docs/spec/ASSETS.md「像素缝」）。
   * 240:140 不是 60:36 的整数倍，旧表 84/165/210 与它都不是整数倍，
   * 现统一为 2x/3x/4x：120x72、180x108、240x144。 */
  /* 体型定标（#136/#148/#149，原作图01「人大于鱼群、小于鲨鱼」层级）：戴夫绘制宽 120px、
   * 鲨约屏宽 1/5（1280 的 1/5 ≈ 256）、人鲨约 3:1。旧表 120/180/240/300 使最常见鱼与戴夫同宽、
   * 稀有鱼反超戴夫两倍；现压为 60/84/108/120（仍是源图 60 宽的整数倍 1x/1.4x…取整像素，
   * 高随 36/60 同比），普通鱼一律小于主角。Boss 鲨保留 540 而与野游鲨拆开记账（见 BOSS_SIZE 下注）。 */
  const SIZE_BY_RARITY: Record<number, number> = { 1: 60, 2: 84, 3: 108, 4: 120 };
  /** 野游鲨宽（px）：屏宽 1280 的 1/5 ≈ 256，取源图整数倍 240（4x60）；巡游鲨用此宽，与 Boss 位 540 分表（#135/#136）。 */
  const PATROL_SHARK_W = 240;
  /** 浅坑卷轴与金碎片点位（#139/#140/#145）：与宝箱同走固定生成位思路，位置定点在石块台面上，
   *  不入存档（每次下潜同位）。x 取中段台面、y 贴 terrainY（回升塔 1420-1760 顶 520，坑在塔顶）。
   *  金碎片逐个对位（平台顶用 platformTopAt 指定块）：900→低 ledge 630-970 顶 600（x=900 只在低 ledge 覆盖内，避开高塔最浅面）；
   *  1470→回升塔 1420-1760 顶 520；2380→踏石 2170-2410 顶 640；3120→深塔 2830-3170 顶 1000。 */
  const PIT_ROLL_X = 1500;
  const PIT_ROLL_Y_OFF = -2; // 坑口贴台面：坑面中心距台面顶 -2px
  const GOLD_SHARD_XS = [900, 1470, 2380, 3120];
  /** 指定石块的台面顶（坑/金碎片/配件锚点用）：同列多块时取指定块的 ty，不用最浅块；
   *  x 不在任何块台面范围内返回 Infinity（调用方贴地前先判有限）。 */
  function platformTopAt(worldX: number): number {
    let best = Infinity;
    for (const pf of PLATFORMS) {
      if (worldX >= pf.cx - pf.w / 2 + 24 && worldX <= pf.cx + pf.w / 2 - 24 && pf.ty < best) best = pf.ty;
    }
    return best;
  }
  /** 鱼背常驻红瞄准点半径（px）：原作图02鲨背红点；野游鲨与 Boss 鲨共用同一常驻标记，Boss 蓄力提示另行分开（#137）。 */
  const SHARK_TARGET_R = 7;
  /** 三带目标鱼数（演示校准，#151/#378）：浅密深疏，与 zones danger（0.4/1.0/2.0）同向——danger 越高在场实体越少，
   *  深带多用不可交互剪影补群感。数值待用户以鱼种带为准重切（#43）后同步回调。 */
  const ZONE_FISH_TARGET: Record<string, number> = { shallow: 14, mid: 10, deep: 7 };

  /* ---- Boss 配置：hp/速度/召唤物/掉落；phases>1 表示多阶段 ---- */
  const BOSSES: Record<string, BossConfig> = {
    kingcrab: {
      hp: 30, speed: 120, chargeSpeed: 520, summonEvery: 7, phases: 1,
      summonIds: ['sardine', 'jellyfish', 'crab'],
      contactDamage: 2, lootFish: 'kingcrab', lootCount: 1, lootCash: 30000,
      intro: '巨镰帝王蟹',
    },
    megalodon: {
      hp: 45, speed: 170, chargeSpeed: 640, summonEvery: 6, phases: 1,
      summonIds: ['lanternfish', 'fangtooth'],
      contactDamage: 3, lootFish: 'megalodon', lootCount: 1, lootCash: 80000,
      intro: '巨齿鲨',
    },
    giantaniso: {
      hp: 24, speed: 140, chargeSpeed: 480, summonEvery: 5, phases: 3,
      summonIds: ['clownfish', 'bluetang', 'angelfish'],
      contactDamage: 2, lootFish: 'giantaniso', lootCount: 2, lootCash: 40000,
      intro: '三阶段巨奇虾',
    },
    greatwhite: {
      hp: 40, speed: 190, chargeSpeed: 700, summonEvery: 8, phases: 1,
      summonIds: ['yellowtail', 'moray'],
      contactDamage: 3, lootFish: 'greatwhite', lootCount: 3, lootCash: 50000,
      intro: '限定大白鲨',
    },
    giantsquid: {
      hp: 36, speed: 135, chargeSpeed: 560, summonEvery: 6, phases: 1,
      summonIds: ['squid'],
      contactDamage: 3, lootFish: 'giantsquid', lootCount: 2, lootCash: 45000,
      intro: '大王鱿鱼',
    },
  };
  /* Boss 同理用源图（60x36）的整数倍：7x/9x/8x/9x。旧值 430/540/460/520
   * 不是整数倍，Boss 在画面上同样有细线，且比普通鱼更显眼。 */
  const BOSS_SIZE: Record<string, number> = { kingcrab: 420, megalodon: 540, giantaniso: 480, greatwhite: 540, giantsquid: 480 };

  /* ---- 武器：由 S.equippedWeapon 决定发射物类型与捕获星级 ----
   * type 决定命中行为；stars 决定捕获时记的星级（1 杀 / 2 叉 / 3 睡眠或网活捉）。
   */
  /* 旧版在 IIFE 求值期快照 deps.data.weapons；迁入后改为工厂内读 deps.data，
   * 模块求值期不求值数据表（组合根可在建场后替换/补齐数据而仍生效）。 */
  const WEAPON_BY_ID: Record<string, any> = (deps.data.weapons) ? deps.data.weapons : {
    harpoon: { type: 'harpoon', dmg: 1, stars: 2 },
  };
  function curWeapon(): any {
    const id = (S && S.equippedWeapon) || 'harpoon';
    const base = WEAPON_BY_ID[id] || WEAPON_BY_ID.harpoon || { type: 'harpoon', dmg: 1, stars: 2 };
    /* 武器等级必须真的影响伤害：面板强化此前只涨等级数字，发射仍按表定 dmg。
     * 每级 +20% 伤害（睡眠/网枪 dmg 为 0，不受影响、不被洗成普通武器）。 */
    let lv = 1;
    const owned = (S && S.weapons && S.weapons[id]) ? S.weapons[id] : null;
    if (owned && isFinite(Number(owned.level))) lv = Math.min(5, Math.max(1, Math.round(Number(owned.level))));
    if (id === 'harpoon' && S && S.upgrades && isFinite(Number(S.upgrades.harpoon))) {
      lv = Math.max(lv, Math.min(5, Math.max(1, Math.round(Number(S.upgrades.harpoon)))));
    }
    const w = Object.assign({}, base);
    const amuletDamage = amulets().damage || 0;
    w.dmg = (base.dmg || 0) * (1 + 0.2 * (lv - 1)) * (1 + amuletDamage);
    w.level = lv;
    return w;
  }

  /* ---- 护符效果：由 S.amulets.equipped 决定生效的属性加成 ---- */
  function amulets(): { speed: number; damage: number; carry: number; oxygen: number; collect: number; cash: number; dash: boolean; consumeMul: number; grace: number } {
    const out = { speed: 0, damage: 0, carry: 0, oxygen: 0, collect: 0, cash: 0, dash: false, consumeMul: 1, grace: 0 };
    if (!S || !S.amulets || !Array.isArray(S.amulets.equipped)) return out;
    const table = (deps.data.amulets) ? deps.data.amulets : [];
    for (const aid of S.amulets.equipped) {
      const a = table.find(x => x.id === aid);
      if (!a) continue;
      if (a.effect === 'speed') out.speed += a.value;
      else if (a.effect === 'damage') out.damage += a.value;
      else if (a.effect === 'carry') out.carry += a.value;
      else if (a.effect === 'oxygen') {
        out.oxygen += a.value;
        /* 两种 oxygen 护符数值口径相反，必须分开读：sharkarm 的 value=10 是
         * 「归零后宽限秒数」，redpearl 的 value=0.2 是「耗氧削减比例」。
         * 旧实现把两者加进同一个 out.oxygen 后无人读取，等于两件护符都没效果。 */
        if (a.value >= 1) out.grace = Math.max(out.grace, a.value);
        else if (a.value > 0) out.consumeMul *= (1 - a.value);
      }
      else if (a.effect === 'collect') out.collect += a.value;
      else if (a.effect === 'cash') out.cash += a.value;
      else if (a.effect === 'dash') out.dash = true;
    }
    return out;
  }

  /* ---- 模块状态 ---- */
  let S: GameState & Record<string, any> = null as unknown as GameState & Record<string, any>; // start(opts) 赋存档引用，只改字段不替换引用                 // 全局存档引用
  let mode = 'normal';          // normal | boss
  let bossId: string | null = null;
  let player: PlayerEntity = null as unknown as PlayerEntity; // start() 建场前由 !player 守卫先行返回，类型上先声明为实体以免各内部函数到处非空断言
  let camera = { x: 0, y: 0 };
  let fishes: FishEntity[] = [];              // 普通鱼 + Boss + 召唤物
  let harpoons: HarpoonEntity[] = [];
  let chests: ChestEntity[] = [];              // 海底宝箱
  let particles: ParticleEntity[] = [];
  let bubbles: BubbleEntity[] = [];
  let caught: Record<string, number> = {};              // 本次下潜捕获 {id: count}
  let caughtMax: Record<string, number> = {};           // 本次下潜每种鱼的最高捕获星级（结算估值用）
  let diveCash = 0;             // 本次下潜现金（宝箱）
  let oxygenTimer = 0;
  let elapsed = 0;
  let spawnCooldown = 0;
  let greatWhitePatrolT = 18; // 普通下潜巡鲨计时：不是 Boss 入场，而是平台间路过掠食者
  let greatWhitePatrol: FishEntity | null = null;
  /** 鱼群剪影层（#150/#152）：不可交互远景残影，单独数组维护，不入 fishes、不进命中/编队/计数。 */
  let silhouettes: SilhouetteFish[] = [];
  let boss: FishEntity | null = null;              // Boss 实体引用
  let finished = false;
  let result: DiveResult | null = null;
  let keys: Record<string, boolean> = {};
  let mouse = { x: W / 2, y: H / 2, down: false };
  let listenersBound = false;
  let shakeT = 0;               // 屏幕震动计时

  /* ==== 统一动画状态层（animation-suggestions-100 第1-62条）====
   * 本层只存「表现状态」：不写进持久化 S，不改速度/伤害/冷却/氧气的原数值。
   * 戴夫与每条鱼各有一份 anim 字段（见 start/makeFish/makeBoss），
   * 本层模块变量只放跨实体的特效队列（涟漪、捕获飞包影、近战弧光、枪口火光、
   * 火花、宝箱光柱、区域横幅、海洋雪），每帧由 updateFx 推进、render 绘制，
   * 保证每个特效都挂在真实 update/render 路径上，不留死代码。
   * 需要新帧组而本作无美术资源的条目（死亡上浮/河豚鼓胀/海马直立等）
   * 一律程序化近似：倾斜+缩放+上下浮动+帧裁切速度变化，并在各绘制处注释说明。
   * 水面漂浮（第1条）同样无专用帧组：模型侧只有 swim_loop（见
   * tools/render3d/model/scene.ts poseAnim 的 diver 分支），故 drawPlayer
   * 用仰倾+波浪升沉+慢帧率近似，修复落在旋转几何与钳位高度上：
   * 漂浮旋转朝向须随 facing 反号（否则朝左时头朝下扎水），钳位线保持原版 SURFACE_Y-30，视觉下沉只在绘制层做（FLOAT_DRAW_DY）。
   * 休闲节奏基线（全仓统一口径，2026-12-11 按类别周期契约重定，见 base.ts）：
   * 模型通道采样恒 12fps，但一轮周期按类别定——潜水员游泳约 1.08 秒、游鱼约
   * 1.17 秒（鲨鱼约 1.42 秒）、水母脉冲 2.0 秒、场景环境约 3.17 秒、船浮沉约
   * 2.5 秒；帧钟速率的实际效果是「一轮秒数 = 类别周期 ÷ 速率」。角频率（sin
   * 系数）与持续时间沿用既有休闲化取值，瞬时反馈（受击震屏、火光）可略快。
   * 玩法数值不改（移动速度、冲刺速、340 冲刺、判定、伤害、氧气），只改视觉频率/帧钟速率/粒子寿命/视觉计时。
   * 全部动画时钟都是真实秒累积（dt 求和），不存在每帧常数 += 的帧耦合写法。
   * 帧钟速率表（有效周期 = 类别周期 ÷ 速率；速率 1 = 类别标称周期）：
   * - 玩家 frameTime 速率（updatePlayerAnim，潜水员周期约 1.08 秒）：游泳 0.3+速度项×0.55
   *   （巡航约 0.85 → 一轮约 1.3 秒）、冲刺 1.2（→约 0.9 秒）、悬停 0.08（近停）、水面漂浮 0.2
   *   （→约 5.4 秒慢摆）、贴底移动 0.42/静止 0.05、死亡 0.02；上浮 ×1.25、下潜 ×0.8、缺氧 ×0.8。
   * - 鱼 animTime 速率（鱼周期约 1.17 秒）：巡游 swim 0.4+速度项×0.3（→一轮约 1.4-2.9 秒；受惊 ×1.4）、
   *   hover 水母 0.57（→约 3.5 秒，与程序化 sin(f.t×1.8) 的 3.49 秒脉冲同周期同相速）、
   *   海马 0.7 / 鮟鱇 0.15 / 其余 0.08、dash 巡游 0.35 / 蓄力 0.2 / 冲锋 1.25（→约 0.93 秒）、
   *   眩晕 0.6、鱿鱼喷墨 ×1.3、昏睡 0.03（近停）。
   * - Boss animTime 速率（updateBoss）：enter/roam 0.75（→一轮约 1.56 秒）、telegraph 0.25、
   *   charge 1.25（→约 0.93 秒）、summon 0.4、slam 1.0、rage 0.06、dying 0.03。
   * - 捕获影/相纸/海底/背景/船/宝箱等直用 elapsed（速率 1）的精灵按各自类别周期转。 */
  let animT = 0;                // 本次下潜动画时钟（秒），不入存档
  /* ==== 世界布景层（潜水重做）：珊瑚/岩石/藻类/地标走独立模型逐件直绘 ====
   * 形态只有 scene:reef_* 一批独立键（tools/render3d/model/reef-parts.ts 分发），
   * 本层只负责「摆在哪、多大、翻不翻面、何时画」：位表由定种子 LCG 一次性排定
   * （世界生成时算定、下沉重进同结果，不随每帧随机漂移），逐件以脚底锚点
   * （落在模型底部中心）定位。绘制走 deps.model.modelFrame → drawPixelated
   * 同旧海底轨道口径；帧相位逐件错峰（phase 由 seed 派生进 0..0.9），
   * 同物种不同实例不会同步摆；深海层位按摆放深度渐进染深、发光件豁免。
   * 本层不设碰撞：礁石纯装饰，玩家可游过（与既有手绘残骸剪影同口径——
   * 剪影画在世界坐标但无碰撞判定，故改为真实模型也不得挡路或改玩法数值。 */
  /* 布景三级（#168/#358/#359）：
   * - 暖色跳点（引导视线）：conch/scallop/starfish 小件暖色；glowcoral/glowalgae 发光件在深染层豁免、与手电分工（发光件常亮、手电只照锥内）；
   * - 普通：rock/boulder/dune/staghorn/brain/table/fan/tubesponge/anemone/kelp/seagrass/broadleaf/tubeworms；
   * - 杀风景/地标限量：wreck/whale/statue/arch/vent/anchor 只在招牌位各一件，不进随机撒件表（mid/deep 撒件表里的 anchor/statue 为既有点位，保留但登记为限量）。 */
  type ReefKind = 'slopeTerrace' | 'slopeForeground' | 'slopeColumn' | 'rock' | 'boulder' | 'arch' | 'dune' | 'staghorn' | 'brain' | 'table' | 'fan' | 'tubesponge' | 'anemone' | 'glowcoral' | 'kelp' | 'seagrass' | 'broadleaf' | 'tubeworms' | 'glowalgae' | 'conch' | 'scallop' | 'starfish' | 'wreck' | 'whale' | 'vent' | 'anchor' | 'statue';
  interface ReefInstance { kind: ReefKind; x: number; y: number; w: number; h: number; flip: boolean; phase: number; seed: number; depthShade: number; platformTop?: boolean }
  let reefField: ReefInstance[] = [];
  /** 世界前景岩层实例：复用 ReefInstance 形状，但 kind 只出现 slopeForeground/slopeColumn/slopeTerrace 三种地形件。 */
  let foreField: ReefInstance[] = [];
  /** 坡面下美化层实例：与 reefField 同形状（kind/x/y/w/h），只是脚点落在剖面下带而非坡顶线。 */
  type SlopeDressKind = Exclude<ReefKind, 'wreck' | 'whale' | 'statue' | 'arch' | 'vent'>;
  let slopeField: ReefInstance[] = [];
  /** 摆放参考高：各物种原生包围盒高（单位空间）折算到目标宽的像素高，近似足够——
   *  规格表里没有逐件实测高，摆放只求纵深错落、不要求像素级贴地精确。 */
  const REEF_ASPECT: Record<string, number> = {
    rock: 0.55, boulder: 0.66, arch: 0.8, dune: 0.27, staghorn: 0.8, brain: 0.55, table: 0.6, fan: 1.03,
    tubesponge: 1.05, anemone: 0.58, glowcoral: 0.9, kelp: 1.52, seagrass: 0.71, broadleaf: 0.98,
    tubeworms: 1.17, glowalgae: 1.1, conch: 0.64, scallop: 0.62, starfish: 0.16,
    wreck: 0.72, whale: 0.2, vent: 2.7, anchor: 1.18, statue: 0.6,
    slopeTerrace: 0.95, slopeForeground: 1.15, slopeColumn: 1.9,
  };
  /** 世界布景排位：定种子乘同余逐件定点。坡面脚点（terrainY）自东向西每 ~110px
   *  放一件近景物，偶尔补礁台（y 上抬 140~240）与高台（y 上抬 300~520、宽体，
   *  按深度选种——浅海珊瑚礁、中海岩柱海扇、深海发光与管虫）；沉船/鲸落/石像
   *  三处招牌地标与演示拍摄点对位（中海沉船拍摄点恰在沉船旁、深海岩壁拍摄点旁
   *  立石像），其余热泉锚点落在原三处海底裂口（见 updateFx 气泡生成点）。 */
  /* 宝箱占位（#31）：先定种子箱位算出避让半径，buildReefField 与 spawnChests 共读同一组坐标，
   * 保证布景排位与宝箱生成不打架（箱位跨全宽种子定点、y 贴 terrainY；布景在半径内禁撒件）。 */
  const CHEST_SPOTS: Array<{ x: number }> = (() => {
    let cs = 0x51ab3d07 >>> 0;
    const crnd = () => { cs = (cs * 1664525 + 1013904223) >>> 0; return cs / 4294967296; };
    return [{ x: 600 + crnd() * 900 }, { x: 2200 + crnd() * 1200 }];
  })();
  const CHEST_NO_DRESS_R = 180;
  function nearChestSpot(x: number): boolean {
    for (const sp of CHEST_SPOTS) if (Math.abs(x - sp.x) < CHEST_NO_DRESS_R) return true;
    return false;
  }
  function buildReefField(): ReefInstance[] {
    // 台面布景：普通礁物只落在平台台面上，脚底就是 pf.ty，模型底座正好压在沙帽上。
    // 平台之间没有可站的面，所以缝隙处不放任何接地物件，避免再出现悬空珊瑚。
    const footY = (wx: number) => terrainY(wx) + 8;
    let s = 0x9e3779b9 >>> 0; // 定种子：整场布景每次下潜一致，不用 Math.random
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const out: ReefInstance[] = [];
    const add = (kind: ReefKind, x: number, y: number, w: number, platformTop = true) => {
      // 安全区留白（#31）：普通撒件落在宝箱占位半径内直接丢弃；招牌地标（wreck/whale/statue/arch/vent/anchor）为显式限量件，不在此守卫内过滤。
      if (nearChestSpot(x) && kind !== 'wreck' && kind !== 'whale' && kind !== 'statue' && kind !== 'arch' && kind !== 'vent' && kind !== 'anchor') return;
      const aspect = REEF_ASPECT[kind] || 0.7;
      out.push({
        kind, x, y, w, h: Math.round(w * aspect),
        flip: rnd() > 0.5, phase: rnd() * 0.9, seed: 1 + Math.floor(rnd() * 1000000),
        depthShade: clamp((y - (SURFACE_Y + 700)) / 1200, 0, 1),
        platformTop,
      });
    };
    const zoneKind = (y: number): ReefKind => {
      const depthRatio = clamp((y - SURFACE_Y) / (WORLD_H - SURFACE_Y), 0, 1);
      const r = rnd();
      if (depthRatio < 0.35) return (['boulder', 'staghorn', 'brain', 'table', 'anemone', 'tubesponge', 'kelp', 'broadleaf', 'conch', 'starfish'] as ReefKind[])[Math.floor(r * 10) % 10];
      if (depthRatio < 0.7) return (['rock', 'fan', 'staghorn', 'kelp', 'seagrass', 'anchor', 'scallop', 'boulder'] as ReefKind[])[Math.floor(r * 8) % 8];
      return (['glowcoral', 'glowalgae', 'tubeworms', 'brain', 'rock', 'statue', 'seagrass'] as ReefKind[])[Math.floor(r * 7) % 7];
    };
    const platformAtX = (wx: number): Platform | null => {
      for (const pf of PLATFORMS) {
        if (wx >= pf.cx - pf.w / 2 + 24 && wx <= pf.cx + pf.w / 2 - 24) return pf;
      }
      return null;
    };
    // 普通礁物只在平台台面横向错开落脚：每块平台撒 6~10 件，件宽控制在台面宽的 1/5 以内，
    // 这样截图里平台顶的珊瑚/海带/贝壳都能找到脚下沙面，平台间缝隙保持干净开阔水体。
    for (const pf of PLATFORMS) {
      const l = pf.cx - pf.w / 2, r = pf.cx + pf.w / 2;
      const count = 6 + Math.floor(rnd() * 5);
      for (let i = 0; i < count; i++) {
        const fx = l + 34 + rnd() * Math.max(40, (r - l - 68));
        if (rnd() > 0.82) continue; // 留一点台面空白，物件不是贴满一排
        // 珊瑚脚底坐沙面顶部（pf.ty），不再沉进石身；小件宽度收在台面 1/5 以内避免糊成一排。
        add(zoneKind(pf.ty), fx, pf.ty, 40 + Math.floor(rnd() * 58));
      }
      // 台面下小台沿珊瑚：落在石身中部的小 ledge 唇上（platformTop=false，走 cliff 绘制口径），
      // 像原图石台中段探出的小台面，脚底有石，不悬空。
      const lipN = pf.kind === 'tower' ? 2 : 1;
      for (let i = 0; i < lipN; i++) {
        if (rnd() > 0.72) continue;
        const lx = l + 52 + rnd() * Math.max(40, (r - l - 104));
        const ly = pf.ty + 22 + Math.floor(rnd() * Math.max(30, pf.depth * 0.38));
        add(zoneKind(ly), lx, ly, 44 + Math.floor(rnd() * 48), false);
      }
    }
    // 招牌地标对位：只落在所属平台台面上；演示拍摄点附近原先按坡面估算的点位，
    // 现在统一吸附到最近平台的台面，脚底不会再悬在缝隙上方。
    const landmarkOnPlatform = (wx: number): { x: number; y: number } => {
      let best = PLATFORMS[0];
      let bestD = Infinity;
      for (const pf of PLATFORMS) {
        const cx = clamp(wx, pf.cx - pf.w / 2 + 60, pf.cx + pf.w / 2 - 60);
        const d = Math.abs(cx - wx);
        if (d < bestD) { bestD = d; best = pf; }
      }
      return { x: clamp(wx, best.cx - best.w / 2 + 60, best.cx + best.w / 2 - 60), y: best.ty + 8 };
    };
    const wreckSpot = landmarkOnPlatform(1500);
    add('wreck', wreckSpot.x, wreckSpot.y - 14, 200);
    const anchorSpot = landmarkOnPlatform(1290);
    add('anchor', anchorSpot.x, anchorSpot.y, 86);
    const statueSpot = landmarkOnPlatform(2750);
    add('statue', statueSpot.x, statueSpot.y + 4, 160);
    const whaleSpot = landmarkOnPlatform(2620);
    add('whale', whaleSpot.x, whaleSpot.y + 14, 190);
    const archSpot = landmarkOnPlatform(900);
    add('arch', archSpot.x, archSpot.y + 2, 150);
    add('vent', archSpot.x + 150, archSpot.y, 112);
    const ventSpot2 = landmarkOnPlatform(1900);
    add('vent', ventSpot2.x, ventSpot2.y, 104);
    const ventSpot3 = landmarkOnPlatform(2900);
    add('vent', ventSpot3.x, ventSpot3.y, 122);
    const tableSpot = landmarkOnPlatform(700);
    add('table', tableSpot.x, tableSpot.y, 130);
    const broadSpot = landmarkOnPlatform(1150);
    add('broadleaf', broadSpot.x, broadSpot.y, 100);
    void footY;
    return out;
  }
  /** 坡面下美化排位：剖面下带（脚点 terrainY+18..+210）逐件定点，坡体剖面读起来是
   *  层层叠叠的礁壁断面而不是一条直边。全部走既有 reef_* 模型（无新增资产），
   *  种子与 reefField 同源不同步，换下潜不变；种类只取普通礁物，地标留在坡顶层。 */
  function buildSlopeField(): ReefInstance[] {
    let s = 0x5f3759df >>> 0;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const out: ReefInstance[] = [];
    const add = (kind: SlopeDressKind, x: number, y: number, w: number) => {
      const aspect = REEF_ASPECT[kind] || 0.7;
      out.push({
        kind, x, y, w, h: Math.round(w * aspect),
        flip: rnd() > 0.5, phase: rnd() * 0.9, seed: 1 + Math.floor(rnd() * 1000000),
        depthShade: clamp((y - (SURFACE_Y + 700)) / 1200, 0, 1),
        platformTop: false,
      });
    };
    // 每块平台的崖壁面贴 2~4 件礁物：脚点在台面下 40~depth-30 的崖面带内，
    // 横向在台面左/中/右错开——截图里平台崖壁上嵌着珊瑚与贝壳就是这个读法。
    // 缝隙处不放（无崖面可贴），物品全部走既有 reef_* 模型，无新增资产。
    for (const pf of PLATFORMS) {
      const l = pf.cx - pf.w / 2, r = pf.cx + pf.w / 2;
      const n = 2 + Math.floor(rnd() * 3); // 2~4 件
      for (let i = 0; i < n; i++) {
        const fx = l + 40 + rnd() * Math.max(40, (r - l - 80));
        const drop = 40 + rnd() * Math.max(30, pf.depth - 70);
        const kind = (['rock', 'boulder', 'brain', 'tubesponge', 'fan', 'anemone', 'scallop', 'conch', 'staghorn', 'table'] as SlopeDressKind[])[Math.floor(rnd() * 10) % 10];
        add(kind, fx, pf.ty + drop, 56 + Math.floor(rnd() * 76));
      }
      // 深平台补发光件：崖面越深越暗，发光珊瑚/发光藻给剖面亮点。
      if (pf.ty > SURFACE_Y + 700 && rnd() > 0.35) {
        add(rnd() > 0.5 ? 'glowcoral' : 'glowalgae', l + 60 + rnd() * Math.max(40, (r - l - 120)), pf.ty + 60 + rnd() * 90, 78 + Math.floor(rnd() * 72));
      }
    }
    return out;
  }
  /** 世界前景排位：每隔约 700px 立一块前景大岩压在画面边缘与台阶沿，全部走真实模型帧，
   *  取不到模型时整层跳过（不画占位块）。前景件只装饰、不挡路：画在鱼与玩家之后，
   *  玩家游过时会被前景岩的近景部分短暂遮住一角，正是原作「贴着礁壁游」的纵深读感。 */
  function buildForeField(): ReefInstance[] {
    let s = 0x31ce4b05 >>> 0;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const out: ReefInstance[] = [];
    const add = (kind: ReefInstance['kind'], x: number, y: number, w: number) => {
      out.push({
        kind, x, y, w, h: Math.round(w * (REEF_ASPECT[kind] || 0.95)),
        flip: rnd() > 0.5, phase: rnd() * 0.9, seed: 1 + Math.floor(rnd() * 1000000),
        depthShade: clamp((y - (SURFACE_Y + 700)) / 1200, 0, 1),
        platformTop: true,
      });
    };
    // 前景只占水道口与画面边缘，不占台面顶：大岩立在相邻石台之间的缺口里，底座沉到缺口下方的石身上，
    // 玩家游过水道时前景岩角会从镜头前掠过，但台面珊瑚和宝箱不会被一团黑岩盖住。
    // 中间小台沿只取 terrace 岩块，落在石身中部偏下，像近景另一座石台探进来。
    for (let i = 0; i < PLATFORMS.length - 1; i++) {
      const a = PLATFORMS[i], b = PLATFORMS[i + 1];
      const ar = a.cx + a.w / 2, bl = b.cx - b.w / 2;
      const gap = bl - ar;
      if (gap < 40) continue;
      if (rnd() > 0.62) continue;
      const gx = (ar + bl) / 2;
      const gy = Math.max(a.ty, b.ty) + 120;
      add('slopeForeground', gx, gy, 104 + Math.floor(rnd() * 44));
    }
    for (const pf of PLATFORMS) {
      if (pf.cx > 1200 && rnd() > 0.58) {
        add('slopeTerrace', pf.cx + (rnd() - 0.5) * (pf.w * 0.30), pf.ty + Math.min(150, pf.depth * 0.55), 88 + Math.floor(rnd() * 40));
      }
    }
    return out;
  }
  let renderClock = 0;          // render 侧真实秒时钟（performance.now 差分累积；finish 后 update 停摆时仍推进出水收尾）
  let lastRenderMs = 0;         // 上一帧 render 的时间戳（毫秒）
  let ripples: Array<{ x: number; y: number; t: number; dur: number; maxR: number }> = [];             // 破水/气泡破裂涟漪 {x,y,t,dur,maxR}
  let capGhosts: CapGhostEntity[] = [];           // 捕获飞包影/死亡翻肚影 {id,x,y,w,h,t,dur,kind}
  let meleeArcs: Array<{ x: number; y: number; a: number; t: number }> = [];           // 近战挥击弧光 {x,y,a,t}
  let muzzleFx: Array<{ x: number; y: number; a: number; t: number; kind: string }> = [];            // 枪口火光 {x,y,a,t,kind}
  let sparkFx: Array<{ x: number; y: number; a: number; t: number }> = [];             // 叉命中环境火花 {x,y,a,t}
  let chestBeams: Array<{ x: number; y: number; t: number }> = [];          // 宝箱光柱 {x,y,t}
  let snow: Array<{ x: number; y: number; r: number; ph: number; layer: number }> = [];                // 海洋雪 {x,y,r,ph,layer}
  let zoneBanner = { id: null, text: '', t: 0 };   // 区域横幅（canvas 文字）
  let lastZoneId: string | null = null;
  let ropeState: { fish: FishEntity; t: number } | null = null;         // 命中拉扯 {fish,t,maxHp}
  let droneFxT = 0;             // 无人机捕获尾迹计时
  let capGhostKind = 'bag';       // 下一次捕获影种类：bag 飞包 / drone 无人机卷吸
  let photoFlashT = 0;          // 拍照闪光计时
  let photoPreview: { id: string | null; t: number } | null = null;      // 拍照相纸预览 {id,t}
  let camFx = 0, camFy = 0;     // 相机平滑跟随的未取整坐标
  function dampK(dt: number, rate: number): number { return 1 - Math.exp(-Math.max(0, dt) * rate); }
  function spawnRipple(x: number, y: number, maxR?: number): void {
    ripples.push({ x, y, t: 0, dur: 1.05, maxR: maxR || 46 });
    if (ripples.length > 40) ripples.splice(0, ripples.length - 40);
  }
  function spawnSnow() {
    snow = [];
    for (let i = 0; i < 90; i++) {
      snow.push({
        x: Math.random() * WORLD_W, y: Math.random() * WORLD_H,
        r: 1 + Math.random() * 2.2, ph: Math.random() * 6.28,
        layer: 0.4 + Math.random() * 0.6,
      });
    }
  }
  /* 水流方向场（第59条）：只影响可视化漂移（雪粒/气泡/海草），不推玩家，
   * 因为把水流推力加进移动会改速度数值口径，与本批「只改视觉」约束冲突。 */
  function currentAt(y: number): number { return Math.sin(animT * 0.14 + y * 0.0016) * 26; }
  /* 戴夫动画状态初值：只属于本次下潜的 player 对象，绝不写进存档 S。 */
  function freshPlayerAnim(): PlayerAnim {
    return {
      state: 'swim', stateT: 0, frameTime: 0, tilt: 0, prevFacing: 1,
      turnT: 0, hurtT: 0, impX: 0, impY: 0, dashT: 0, recoilT: 0,
      recoilX: 0, recoilY: 0, dryT: 0, toolT: 0, bumpT: 0, bumpCd: 0,
      breathT: 2, bregT: 0, dustT: 0, splashT: 0, entryT: 0,
      entrySplash: false, exitClock: -1, deadT: 0, wasSurface: false,
      wasFloor: false, surfCd: 0, torchAng: 0, carryRatio: 0, lookAtShark: 0,
    };
  }
  /* updateFx — 特效队列统一推进（每帧由 update 调用）：
   * 涟漪/飞包影/弧光/火光/火花/光柱/横幅/海洋雪/热泉气泡（第2/50/57/53/54/61条）。
   * 区域横幅在这里监测深度带切换并触发，绘制在 render 末尾的 canvas 文字层。 */
  function updateFx(dt: number): void {
    animT += dt;
    for (const r of ripples) r.t += dt;
    ripples = ripples.filter(r => r.t < r.dur);
    for (const g of capGhosts) g.t += dt;
    capGhosts = capGhosts.filter(g => g.t < g.dur);
    for (const m of meleeArcs) m.t += dt;
    meleeArcs = meleeArcs.filter(m => m.t < 0.45);
    for (const m of muzzleFx) m.t += dt;
    muzzleFx = muzzleFx.filter(m => m.t < 0.27);
    for (const m of sparkFx) m.t += dt;
    sparkFx = sparkFx.filter(m => m.t < 0.5);
    for (const b of chestBeams) b.t += dt;
    chestBeams = chestBeams.filter(b => b.t < 1.9);
    zoneBanner.t = Math.max(0, zoneBanner.t - dt);
    if (ropeState) {
      ropeState.t -= dt;
      if (ropeState.t <= 0 || !ropeState.fish || ropeState.fish.dead) ropeState = null;
    }
    photoFlashT = Math.max(0, photoFlashT - dt);
    droneFxT = Math.max(0, droneFxT - dt);
    if (photoPreview) { photoPreview.t -= dt; if (photoPreview.t <= 0) photoPreview = null; }
    updateSilhouettes(dt); // 剪影层位移（#150）：只横游，调用在 updateFx 统一推进
    if (player) {
      const zNow = zoneAtDepth(depthOf(player.y));
      if (lastZoneId && zNow.id !== lastZoneId) {
        /* 水域横幅统一由 deps.ui.zoneBanner 负责（#91，DOM 横幅含深度副标题且有同名去重）；
         * 本文件不再画 canvas 横幅，否则两个横幅同帧双播。区域雾效仍由本层承担（#53）。 */
      }
      lastZoneId = zNow.id;
    }
    /* 海洋雪（第54条）：随水流缓慢漂浮，超出相机范围就绕回另一侧，保持密度恒定。 */
    for (const sn of snow) {
      sn.y += (5 + sn.layer * 9) * dt;
      sn.x += (currentAt(sn.y) * 0.6 + Math.sin(animT * 0.3 + sn.ph) * 4) * dt;
      if (sn.x < camera.x - 90) sn.x += W + 180;
      if (sn.x > camera.x + W + 90) sn.x -= W + 180;
      if (sn.y < camera.y - 90) sn.y += H + 180;
      if (sn.y > camera.y + H + 90) sn.y -= H + 180;
    }
    /* 热泉气泡柱（第61条）：三处海底裂口定期冒泡，水温扰动只影响气泡与雪粒观感。 */
    if (Math.random() < dt * 7) {
      const vx = [900, 1900, 2900][Math.floor(Math.random() * 3)];
      // 裂口锚到最浅块顶（落在石台面上冒泡）；间隙处无台面则不冒，避免气泡从水道空气口冒出。
      const vTop = terrainY(vx);
      if (isFinite(vTop) && Math.abs(vx - (camera.x + W / 2)) < W / 2 + 60) {
        bubbles.push({ x: vx + (Math.random() - 0.5) * 34, y: vTop - 8, r: 2 + Math.random() * 3, vy: 75 + Math.random() * 45, life: 4.8, seed: Math.random() * 6.28 });
      }
    }
  }
  /* updatePlayerAnim — 戴夫动画状态机（第1-18条的表现层）：
   * 状态优先级：死亡上浮 > 水面漂浮 > 贴底 > 悬停 > 冲刺 > 缺氧 > 负重 > 游泳。
   * 此函数只更新动画计时与帧钟（frameTime 按速度/状态变速累积；有效帧率=速率×12，休闲节奏目标：游泳约6fps、悬停约1fps、冲刺约9-10fps），
   * 不改任何氧气/血量/速度数值；缺氧「动作变慢20%」只落在帧钟上。
   * 新帧组近似：漂浮无专用帧，用 drawPlayer 的仰倾+波浪升沉+慢帧率近似（见该处注释）。 */
  function updatePlayerAnim(dt: number, d: ReturnType<typeof derived>, ax: number, ay: number, dashMul: number): void {
    const a = player.anim; if (!a) return;
    const atSurface = player.y <= SURFACE_Y + 26;
    const standingPf = platformSolidAt(player.x, player.y + PLAYER_TERRAIN_MARGIN);
    // 贴地判定锚到脚下那块石台顶（standingPf.ty），不是全列最浅面：桥下穿游贴低 ledge 时不会误判贴桥面。
    const onFloor = !!standingPf && player.y >= standingPf.ty - PLAYER_TERRAIN_MARGIN - 6;
    const hasInput = ax !== 0 || ay !== 0;
    const o2Ratio = player.oxygenMax > 0 ? player.oxygen / player.oxygenMax : 1;
    a.carryRatio = d.carryCap > 0 ? clamp((S.carryWeight || 0) / d.carryCap, 0, 1) : 0;
    let st = 'swim';
    if (a.deadT > 0) st = 'dead-float';
    else if (atSurface) st = 'surface-float';
    else if (onFloor) st = 'floor';
    else if (!hasInput && Math.hypot(player.vx, player.vy) < 40) st = 'hover';
    else if (dashMul > 1) st = 'dash';
    else if (o2Ratio < 0.15) st = 'low-oxygen';
    else if (a.carryRatio > 0.8) st = 'heavy';
    if (st !== a.state) { a.state = st; a.stateT = 0; } else a.stateT += dt;
    /* 转向预摆（第5条）：朝向反转时给 0.18s 计时，绘制层在此期间挤压缩放掩盖翻面跳变。 */
    if (ax !== 0) {
      const nf = ax > 0 ? 1 : -1;
      if (nf !== a.prevFacing) a.turnT = 0.27;
      a.prevFacing = nf;
    }
    a.turnT = Math.max(0, a.turnT - dt);
    a.hurtT = Math.max(0, a.hurtT - dt);
    a.dryT = Math.max(0, a.dryT - dt);
    a.recoilT = Math.max(0, a.recoilT - dt);
    a.toolT = Math.max(0, a.toolT - dt);
    a.bumpT = Math.max(0, a.bumpT - dt);
    a.bumpCd = Math.max(0, a.bumpCd - dt);
    a.splashT = Math.max(0, a.splashT - dt);
    a.surfCd = Math.max(0, a.surfCd - dt);
    if (a.dashT > 0) a.dashT = Math.max(0, a.dashT - dt);
    /* 帧钟变速（第6条）：水平速度决定基础节奏；垂直方向上浮加快、下潜变慢，
     * 传达努力程度；悬停/漂浮/贴底静止时几乎停帧，对应「静止就该像静止」。 */
    const sp = Math.hypot(player.vx, player.vy);
    let rate = 0.3 + clamp(sp / Math.max(1, d.speed), 0, 1.4) * 0.55;
    if (st === 'dash') rate = 1.2;             // 冲刺独立高档：周期 1.08/1.2≈0.9 秒一轮（约 2.2 蹬/秒）
    else if (st === 'hover') rate = 0.08;      // 悬停：近停，周期放大约 13 倍
    else if (st === 'surface-float') rate = 0.2;
    else if (st === 'floor') rate = hasInput ? 0.42 : 0.05;
    else if (st === 'dead-float') rate = 0.02;
    if (ay < 0) rate *= 1.25; else if (ay > 0) rate *= 0.8;
    if (o2Ratio < 0.15 && st !== 'dead-float') rate *= 0.8;
    a.frameTime += dt * rate;
    /* 冲刺尾迹（第7条）：气泡尾随身体后方生成，冲刺结束后自然消散。 */
    if (st === 'dash') {
      a.dashT = 0.45;
      if (Math.random() < 0.75 * dt * 60) {   // 每秒概率恒定（dt 乘概率），不再每帧 75%
        bubbles.push({ x: player.x - player.facing * (26 + Math.random() * 22), y: player.y + (Math.random() - 0.5) * 30, r: 1.5 + Math.random() * 3, vy: 26 + Math.random() * 30, life: 1.2, seed: Math.random() * 6.28 });
      }
    }
    /* 破水入水（第2条）与冲出水面（第1条）的涟漪触发：穿过水面线时扩散，贴面时小圈。 */
    if (a.wasSurface && !atSurface && player.y > SURFACE_Y + 56) {
      spawnRipple(player.x, SURFACE_Y + 2, 62);
      burst(player.x, SURFACE_Y + 2, '#dff6ff', 9);
      a.splashT = 0.38;
    }
    if (!a.wasSurface && atSurface && a.surfCd <= 0) {
      spawnRipple(player.x, SURFACE_Y + 2, 42);
      a.surfCd = 1.8;
    }
    a.wasSurface = atSurface;
    /* 贴底停靠（第12条）与踢沉积物（第56条）：落地瞬间扬尘，贴底移动时持续轻扬。 */
    if (onFloor && !a.wasFloor && player.vy > 30) {
      for (let i = 0; i < 10; i++) {
        particles.push({ x: player.x + (Math.random() - 0.5) * 76, y: standingPf.ty - 8, vx: (Math.random() - 0.5) * 90, vy: -8 - Math.random() * 34, life: 1.05 + Math.random() * 0.75, color: '#c2b280', r: 2.5 + Math.random() * 4, drag: 2.2 });
      }
    }
    if (onFloor && hasInput && Math.abs(player.vx) > 60) {
      a.dustT -= dt;
      if (a.dustT <= 0) {
        a.dustT = 0.14;
        particles.push({ x: player.x - player.facing * 18, y: standingPf.ty - 6, vx: -player.facing * 24, vy: -10 - Math.random() * 18, life: 1.2, color: '#c2b280', r: 2 + Math.random() * 3, drag: 2.2 });
      }
    }
    a.wasFloor = onFloor;
    {
      let look = 0;
      if (onFloor) {
        for (const f of fishes) {
          if (f.isBoss || f.patrolShark) { look = 1; break; }
        }
      }
      a.lookAtShark = (a.lookAtShark || 0) + ((look ? 1 : 0) - (a.lookAtShark || 0)) * dampK(dt, 5);
    }
    /* 呼吸气泡节律（第18条）：水下约4s一串小气泡，缺氧时缩短到1.6s。 */
    a.breathT -= dt;
    if (a.breathT <= 0 && st !== 'dead-float') {
      a.breathT = o2Ratio < 0.15 ? 2.4 : 6;   // 呼吸周期按约六成角频率同步延长（仅视觉气泡节律，不动氧气数值）
      for (let i = 0; i < 3; i++) {
        bubbles.push({ x: player.x + player.facing * 22, y: player.y - 26 - i * 7, r: 1.6 + Math.random() * 2.2, vy: 34 + Math.random() * 22, life: 3.6, seed: Math.random() * 6.28 });
      }
    }
    /* 水面换气节拍（第10条）：贴水面回氧时周期性扩散小气泡圈，离开水面即停。 */
    if (atSurface && st !== 'dead-float') {
      a.bregT -= dt;
      if (a.bregT <= 0) { a.bregT = 1.3; spawnRipple(player.x, SURFACE_Y + 4, 27); }
    }
    /* 潜水入场（第15条）：0.55 进度时在水面线炸开水花，此后由绘制层抛物线偏移收尾。入场总时长 1.65s（原 1.1s ×1.5）。 */
    if (a.entryT > 0) {
      a.entryT -= dt;
      const prog = 1 - Math.max(0, a.entryT) / 1.65;
      if (prog > 0.55 && !a.entrySplash) {
        a.entrySplash = true;
        spawnRipple(player.x, SURFACE_Y + 2, 66);
        burst(player.x, SURFACE_Y + 2, '#dff6ff', 12);
      }
    }
    /* 手电光锥扫动（第27条）：光锥角平滑追随准星方向，无准星移动时保持朝向水平。 */
    {
      const wx = mouse.x + camera.x, wy = mouse.y + camera.y;
      const target = Math.hypot(wx - player.x, wy - player.y) > 30
        ? Math.atan2(wy - player.y, wx - player.x)
        : (player.facing > 0 ? 0 : Math.PI);
      let diff = target - a.torchAng;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      a.torchAng += diff * dampK(dt, 4.2);
    }
    /* 死亡上浮（第14条）：仰面缓升到水面，动画播完才结算，不在死亡帧瞬切场景。
     * 上浮速度是表现位移（位置仍走 clamp），氧气/血量数值已在 damagePlayer 置零。 */
    if (a.deadT > 0) {
      a.deadT -= dt;
      player.y = clamp(player.y - 35 * dt, SURFACE_CLAMP_TOP, WORLD_H - FLOOR_H - 20);
      clampToPlatformTop(player, PLAYER_TERRAIN_MARGIN);
      burst(player.x + (Math.random() - 0.5) * 30, player.y - 20, '#bfe9ff', 1);
      if (a.deadT <= 0) finish(true);
    }
  }

  /* ---- 工具：无人机 / 拍照 ----
   * active 是当前激活的工具名，null 表示徒手。两个工具互斥，同一时刻只开一个。
   * dronePos 是无人机实体位置；photoT 是拍照取景计时。
   * 工具的解锁判定读 S（drone 走村庄任务 q2，camera 永久可用）。
   * 本体没有可养成潜艇系统，原先的潜艇工具与 upgrades.sub 空转字段已经按 D5 拍板删除。
   * 拍照目标分两类：photoSpotTarget 是本作演示拍摄点（deps.data.demoPhotoSpots），
   * photoTarget 是鱼实体；updateTools 优先判定点位，点位不存在时再判定鱼，
   * 保证取景框变绿的含义与实际入账口径一致。 */
  let activeTool: string | null = null;
  let dronePos = { x: 0, y: 0, t: 0 };
  let photoT = 0;
  let photoTarget: FishEntity | null = null;
  let photoSpotTarget: DemoPhotoSpotDef | null = null;
  const TOOL_KEYS = ['drone', 'camera'];

  function drawSprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, w: number, h: number, flip: boolean, frameTime: number | null | undefined, fps?: number): void {
    const baseKey = key;
    const tNow = frameTime == null ? elapsed : frameTime;
    void fps; // 旧雪碧帧率入参已无对应位图源，保留签名兼容调用点
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    if (flip) ctx.scale(-1, 1);
    const dx0 = -Math.round(w / 2), dy0 = -Math.round(h / 2), dw0 = Math.round(w), dh0 = Math.round(h);
    /* 运行时直渲染优先：经统一入口 deps.actors.frame 取模型帧（其内部优先
     * deps.model.modelFrame、其次 Model3D.frameAtSec，与旧直调同源、行为一致），
     * 这样单位在任意像素粒度下都由同一份模型实时生成，不再读序列帧 PNG。 */
    let frameCv: HTMLCanvasElement | null = null;
    if (deps.actors && typeof deps.actors.frame === 'function') {
      try { frameCv = deps.actors.frame(baseKey, dw0, dh0, tNow); } catch (e) { frameCv = null; }
    }
    if (frameCv) {
      const drewPx = (deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, frameCv, 0, 0, frameCv.width, frameCv.height, dx0, dy0, dw0, dh0));
      if (!drewPx) ctx.drawImage(frameCv, dx0, dy0, dw0, dh0);
    } else if (deps.actors && typeof deps.actors.drawPlaceholder === 'function') {
      /* 统一占位：当前 ctx 已 translate 到精灵中心并可能 scale(-1,1) 镜像，
       * 先反向镜像使标签不被翻字，再在局部原点 (0,0) 以 w×h 画占位。 */
      ctx.save();
      if (flip) ctx.scale(-1, 1);
      deps.actors.drawPlaceholder(ctx, 0, 0, w, h, baseKey);
      ctx.restore();
    } else {
      // deps.actors 未就绪时兜底：深色圆角块，保证缺图也不报错、不空白
      ctx.fillStyle = 'rgba(30,60,90,0.85)';
      roundRect(ctx, -w / 2, -h / 2, w, h, 8);
      ctx.fill();
    }
    ctx.restore();
  }
  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ---- 深度与海域 ---- */
  function depthOf(y: number): number { return Math.max(0, (y - SURFACE_Y) / PX_PER_M); }
  function zoneAtDepth(d: number): GameData['zones'][number] {
    for (const z of deps.data.zones) if (d >= z.from && d < z.to) return z;
    return deps.data.zones[deps.data.zones.length - 1];
  }
  function zoneById(id: string): GameData['zones'][number] | undefined { return deps.data.zones.find(z => z.id === id); }

  /* ---- 玩家升级派生数值（含护符加成与装载箱载重） ----
   * 装载箱购买行已接回 deps.data.upgrades.carry（演示版 5 级、每级 +15kg）：
   * 这里按 max 夹紧等级再算派生上限，避免旧档残留超限值时面板与实际载重不一致。 */
  function derived() {
    const u = S.upgrades;
    const am = amulets();
    /* 五条购买线统一按各自 max 夹紧并把缺失值读成 1 级，避免旧档或调试种子
     * 里的超限、非数字等级污染氧气、移速和冷却。 */
    const upgradeLevel = (key) => {
      const row: any = (deps.data.upgrades && deps.data.upgrades[key]) || {};
      const max = Math.max(1, Math.round(Number(row.max) || 5));
      return Math.min(max, Math.max(1, Math.round(Number(u[key]) || 1)));
    };
    const finsLv = upgradeLevel('fins');
    const tankLv = upgradeLevel('tank');
    const harpoonLv = upgradeLevel('harpoon');
    const lightLv = upgradeLevel('light');
    const carryLv = upgradeLevel('carry');
    const carry = carryLv - 1;
    return {
      speed: PLAYER.baseSpeed * (1 + 0.12 * (finsLv - 1)) * (1 + am.speed),
      oxygenMax: 100 + (tankLv - 1) * 40, // 演示刻度（#373）：100 起每级 +40，非原作氧气瓶逐级表
      cooldown: Math.max(0.4, 0.9 - (harpoonLv - 1) * 0.125),
      pierce: harpoonLv >= 5 ? 2 : (harpoonLv >= 4 ? 1 : 0),
      lightRadius: 150 + (lightLv - 1) * 70,
      lightPower: (lightLv - 1) * 0.16,  // 抵消黑暗的强度，只由手电升级决定
      damage: 1 + am.damage,              // 护符增伤
      carryCap: (S.carryCap || 30) + carry * 15 + am.carry,  // 载重上限：演示刻度，基础 30kg 与每级 +15kg 均非原作逐级表
      collect: am.collect,                 // 采集加成
      cash: am.cash,                       // 宝箱现金加成
      dash: am.dash,                       // 冲刺护符
      consumeMul: am.consumeMul,           // 耗氧倍率（赤红珍珠）
      sharkGrace: am.grace,                // 氧气归零宽限秒数（鲛人手镯）
    };
  }

  /* ---- 事件绑定：潜水期间独占键盘鼠标 ---- */
  function onContextMenu(e: Event): void { e.preventDefault(); }
  function bindListeners(): void {
    if (listenersBound) return;
    listenersBound = true;
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const cv = document.getElementById('game-canvas') as HTMLCanvasElement;
    cv.addEventListener('mousemove', onMove);
    cv.addEventListener('mousedown', onDown);
    cv.addEventListener('mouseup', onUp);
    cv.addEventListener('contextmenu', onContextMenu);
  }
  function unbindListeners(): void {
    if (!listenersBound) return;
    listenersBound = false;
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    const cv = document.getElementById('game-canvas') as HTMLCanvasElement;
    cv.removeEventListener('mousemove', onMove);
    cv.removeEventListener('mousedown', onDown);
    cv.removeEventListener('mouseup', onUp);
    /* 有意修复（旧版泄漏）：旧版 contextmenu 用匿名箭头函数绑定且 unbind 从不解绑，
     * 每次 start 都叠加一个永不移除的监听；现改为具名 onContextMenu 并在此解绑。 */
    cv.removeEventListener('contextmenu', onContextMenu);
  }
  function canvasPos(e: MouseEvent): { x: number; y: number } {
    const cv = document.getElementById('game-canvas') as HTMLCanvasElement;
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }
  function onKeyDown(e: KeyboardEvent): void {
    keys[e.code] = true;
    /* 相机模式下空格是快门键：旧版同一事件先调 fireHarpoon 再在 update 里拍照，
     * 玩家按快门会先打死鱼再去拍它；现改为相机模式阻断开火，只记录快门意图，
     * 实际拍摄仍由 updateTools 在节流到期后执行，避免连拍刷计数。 */
    if (e.code === 'Space') {
      if (activeTool === 'camera') { /* 快门由 updateTools 处理，这里不发射鱼叉 */ }
      else { fireHarpoon(); }
      e.preventDefault();
    }
    /* 工具切换：F 换无人机、C 换拍照模式。
     * 两个工具都需要先解锁，没解锁只提示不切换。 */
    if (e.code === 'KeyF') { toggleTool('drone'); e.preventDefault(); }
    if (e.code === 'KeyC') { toggleTool('camera'); e.preventDefault(); }
  }
  function onKeyUp(e: KeyboardEvent): void { keys[e.code] = false; }
  function onMove(e: MouseEvent): void { const p = canvasPos(e); mouse.x = p.x; mouse.y = p.y; }
  function onDown(e: MouseEvent): void {
    if (e.button !== 0) return;
    mouse.down = true;
    const p = canvasPos(e);
    mouse.x = p.x; mouse.y = p.y;
    /* 鼠标左键与空格同规则：相机模式点按是快门意图（由 updateTools 节流拍摄），
     * 不发射鱼叉；其余模式点按点位即瞄准点，朝着点击处发射。之前只写 mouse.down
     * 不更新瞄准坐标，离上次移动位置远时叉会朝旧方向飞，玩家体感就是「点了不准」。 */
    if (activeTool === 'camera') { keys['Space'] = true; return; }
    fireHarpoon();
  }
  function onUp(): void { mouse.down = false; }

  /* ---- 刷鱼 ----
   * 只在相机附近 ±1.5 屏维持鱼群；超出就回收，进入就补充。
   * 稀有度权重 1/rarity^1.6，保证常见鱼为主、稀有鱼可遇不可求。
   */
  /* 宝箱安全区禁刷半径（#138）：宝箱点无大型生物、砂面留空（图07 安全区三项）；
   *  普通鱼生成点落在任一宝箱 260px 内即放弃该点（换点重试），Boss/野游鲨另有闸口（见 spawnGreatWhitePatrol）。 */
  const CHEST_SAFE_R = 260;
  function nearChestSafe(x: number, y: number): boolean {
    for (const c of chests) {
      if (Math.hypot(x - c.x, y - c.y) < CHEST_SAFE_R) return true;
    }
    return false;
  }
  /* 刷鱼：保持同一种 swim 鱼成群生成，而不是把十二条鱼逐条随机撒开。
   * 截图右上角是同种小鱼抱团穿过平台缝，所以首波和补刷都先选一个
   * 当前深度带的物种，再生成 4~6 条同种鱼；后续补刷只补同群缺口，
   * 这样每次下潜开场就能看见完整鱼群，捕获一只也不会立刻把群刷散。
   * 按带密度（#151/#378）：target 读 ZONE_FISH_TARGET 并与 zone.danger 同向（浅密深疏），
   * danger 字段终于被刷怪量消费；外海拌入（#379）：每波 12% 概率允许邻带物种一条低频混入。 */
  function spawnWave(): void {
    const zone = zoneAtDepth(depthOf(player.y));
    const species = Object.keys(deps.data.fish).filter(id => {
      const f = deps.data.fish[id];
      if (f.boss) return false;
      if (f.zone === zone.id) return true;
      return false;
    });
    if (!species.length) return;
    const alive = fishes.filter(f => !f.isBoss && !f.isMinion && !f.dead).length;
    const target = ZONE_FISH_TARGET[zone.id] || 12;
    if (alive >= target) return;

    const isSchoolSpecies = (id: string): boolean => {
      const f = deps.data.fish[id];
      return f.behavior === 'swim' && f.rarity <= 2 && !f.spawnWeight;
    };
    const pickSpecies = (): string => deps.data.weightedPick(species, s => {
      const w = deps.data.fish[s] && deps.data.fish[s].spawnWeight;
      return (w != null && isFinite(Number(w)) && Number(w) > 0) ? Number(w) : 1 / Math.pow(deps.data.fish[s].rarity, 1.6);
    });
    /* 外海拌入（#379，演示校准）：每次下潜随机少量拌入邻带物种——原作「每次进入随机拌外海鱼」只登记低频位，
     * 比例 12% 为演示值，无原作帧据；拌入只影响选种，不改带危险与密度。 */
    const pickSpeciesWithOffshore = (): string => {
      if (Math.random() < 0.12) {
        const others = Object.keys(deps.data.fish).filter(id => {
          const f = deps.data.fish[id];
          return !f.boss && f.zone !== zone.id;
        });
        if (others.length) return others[Math.floor(Math.random() * others.length)];
      }
      return pickSpecies();
    };
    const zoneYRange = (): [number, number] => {
      const yMin = Math.max(SURFACE_Y + 60, SURFACE_Y + zone.from * PX_PER_M - 40);
      const yMax = Math.min(WORLD_H - FLOOR_H - 60, SURFACE_Y + Math.min(zone.to, 940) * PX_PER_M + 40);
      return [yMin, Math.max(yMin, yMax)];
    };
    const clampSpawnY = (x: number, y: number): number => {
      const [yMin, yMax] = zoneYRange();
      let yy = clamp(y, yMin, yMax);
      // 落点地形：同列多块取最浅块顶（terrainY），间隙无块时让鱼在水道里自由落——
      // 旧母线 terrainY 恒有限会把间隙处落点也压到假顶面上，现判有限才压。
      const top = terrainY(x);
      if (isFinite(top) && yy > top - 70) yy = Math.max(yMin, top - 70);
      // 宝箱安全区：落点距任一宝箱不足半径（#138）：先尝试上抬，仍违规则左右探位（同 y 左右 ±200/±400），
      // 两边都放不下（被台面顶住）时沿用旧口径贴顶面放行，仍被防死循环闸钳住。
      for (let tries = 0; tries < 3 && nearChestSafe(x, yy); tries++) yy = Math.max(yMin, yy - 180);
      if (nearChestSafe(x, yy)) {
        for (const dxTry of [-220, 220, -420, 420]) {
          const nx = clamp(x + dxTry, 40, WORLD_W - 40);
          let ny = clamp(yy, yMin, yMax);
          const nTop = terrainY(nx);
          if (isFinite(nTop) && ny > nTop - 70) ny = Math.max(yMin, nTop - 70);
          ny = clamp(ny, yMin, Math.max(yMin, yMax));
          // 探位点改写原落点（后续 makeFish 的 x/y 会就地改，探位不改坐标只判定 y 可用性）：
          // 这里把 yy 上调到探位可用的最高点，并同步 x 的落点偏移由调用方无法感知，
          // 因此探位只能在同 x 可用时生效——调用方仍按原 x 生成，故探位失败就放行原点。
          if (!nearChestSafe(nx, ny)) { yy = ny; break; }
        }
      }
      return clamp(yy, yMin, Math.max(yMin, yMax));
    };

    const existingSchools = new Map<string, FishEntity[]>();
    for (const f of fishes) {
      if (f.isBoss || f.isMinion || f.dead || !isSchoolSpecies(f.id)) continue;
      const group = existingSchools.get(f.id) || [];
      group.push(f);
      existingSchools.set(f.id, group);
    }

    let need = target - alive;
    const schoolIds = Array.from(existingSchools.keys());
    if (schoolIds.length && Math.random() < 0.72) {
      const id = schoolIds[Math.floor(Math.random() * schoolIds.length)];
      const group = existingSchools.get(id)!;
      const leader = group.find(f => f.schoolLeader) || group[0];
      const missing = Math.max(0, 5 - group.length);
      const count = Math.min(need, Math.max(1, missing));
      const dir = leader.vx >= 0 ? 1 : -1;
      for (let i = 0; i < count; i++) {
        const offX = -dir * (50 + Math.random() * 150) + (Math.random() - 0.5) * 90;
        const offY = (Math.random() - 0.5) * 110;
        const fx = clamp(leader.x + offX, 40, WORLD_W - 40);
        const fy = clampSpawnY(fx, leader.y + offY);
        const fish = makeFish(id, fx, fy);
        fish.vx = dir * (48 + Math.random() * 38);
        fish.schoolId = leader.schoolId;
        fish.schoolOffX = offX;
        fish.schoolOffY = offY;
        fishes.push(fish);
      }
      need -= count;
      if (need <= 0) return;
    }

    while (need > 0) {
      const id = pickSpeciesWithOffshore();
      if (!isSchoolSpecies(id)) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const x = camera.x + (side < 0 ? 60 : W - 60);
        const fx = clamp(x, 40, WORLD_W - 40);
        const y = clampSpawnY(fx, player.y + (Math.random() - 0.5) * 500);
        fishes.push(makeFish(id, fx, y));
        need--;
        continue;
      }

      const side = Math.random() < 0.5 ? -1 : 1;
      const dir = side > 0 ? -1 : 1;
      // probe11 实测开场帧无鱼群的原因就是锚点在屏外 70px（成员再后拖 45-210px），
      // 所以锚点内移到屏内边缘（camera.x+120 / camera.x+W-120）：成员后拖后仍在屏内可见，
      // 与用户截图「右上角鱼群在屏内」一致；侧外入场不再靠等几秒游进屏。
      const anchorX = clamp(camera.x + (side < 0 ? 120 : W - 120), 40, WORLD_W - 40);
      const [yMin, yMax] = zoneYRange();
      const anchorY = clampSpawnY(anchorX, player.y + (Math.random() - 0.5) * 260);
      const schoolId = Math.floor(1000 + Math.random() * 900000);
      const count = Math.min(need, 4 + Math.floor(Math.random() * 3));
      for (let i = 0; i < count; i++) {
        const offX = i === 0 ? 0 : -dir * (45 + Math.random() * 165) + (Math.random() - 0.5) * 85;
        const offY = i === 0 ? 0 : (Math.random() - 0.5) * 115;
        const fx = clamp(anchorX + offX, 40, WORLD_W - 40);
        const fy = clampSpawnY(fx, anchorY + offY);
        const fish = makeFish(id, fx, fy);
        fish.vx = dir * (48 + Math.random() * 38);
        fish.schoolId = schoolId;
        fish.schoolOffX = offX;
        fish.schoolOffY = offY;
        fish.schoolLeader = i === 0;
        fishes.push(fish);
      }
      need -= count;
    }
  }
  function makeFish(id: string, x: number, y: number): FishEntity {
    const def = deps.data.fish[id];
    const w = SIZE_BY_RARITY[def.rarity] || 60; // 兜底取最常见档（60），旧 120 会把未知稀有鱼顶到主角宽
    return {
      /* 高度按源图 60x36 的纵横比取整：w 取 60 的整数倍时 h 恰为 36 的同倍数；
       * 新定标表（60/84/108/120）里 60 与 120 是整数倍、84/108 取最近像素高的兜底 rounded，
       * 保证不会画出小数高度（旧表小数宽曾让鱼身混入细线）。 */
      id, x, y, w, h: Math.round(w * 36 / 60),
      vx: (Math.random() < 0.5 ? -1 : 1) * (30 + Math.random() * 40),
      vy: 0,
      hp: def.rarity >= 3 ? 2 : 1,
      hpMax: def.rarity >= 3 ? 2 : 1,
      /* 动画状态（第31-45条）：animTime 以「速变帧率」累积，替代恒定12fps；
       * tilt 转向侧倾，flashT 受击闪白倒计时，inflateT 河豚鼓胀量，
       * inkT 鱿鱼喷墨倒计时，wakeT 麻醉醒来眩晕计时，netT 罩网计时。 */
      animTime: Math.random() * 10, tilt: 0, turnT: 0, flashT: 0, // 动画相位（秒·速率累积，drawSprite fps=8 时有效选帧帧率=速率×8；模型路径内部 12fps 时为速率×12）
      inflateT: 0, inkT: 0, wakeT: 0, netT: 0, fleeT: 0, jetCd: 0,
      struggleT: 0, prevVx: 0, schoolPh: Math.random() * 6.28,
      schoolId: -1, schoolOffX: 0, schoolOffY: 0, schoolLeader: false,
      behavior: def.behavior,
      t: Math.random() * 10,
      state: 'roam', stateT: 0,
      isBoss: false, isMinion: false,
      /* 朝向约定：所有鱼源图一律头朝左（见 HANDWRITTEN_ART.md）。
       * flip=true 表示水平镜像，即头朝右前进时才用。本字段以前写反了
       * （vx>=0 时 flip=true 让向右游的鱼头朝左），现与戴夫一同纠正；
       * 初始值按 vx 符号给，与每帧的 f.flip = f.vx > 0 保持同一极性，
       * 保证 vx=0 时（悬停）也不闪烁。 */
      flip: false,
    };
  }

  /* 野游鲨（#135/#137/#155/#157/#158）：原作图02是大白鲨贴平台上方自左向右巡游的常驻威胁，
   * 不是 Boss 遭遇战。野游位由此函数生成：不走 makeBoss（无血条/阶段/死亡结算/召唤），
   * 自左屏外贴台面顶入场（鲨在左、玩家在右时从左入场，方向与位置成对），沿台沿直线巡逻，
   * 靠近玩家只做 dash 原生短冲（无召唤、无 slam、无 dying 演出）。体型按 PATROL_SHARK_W=240
   * （屏宽 1/5、人鲨约 3:1 的 240px 档）而与 Boss 位 540 分开记账（#136）。宝箱安全区：生成点
   * 距宝箱不足 CHEST_SAFE_R 时本轮不放（#138）。离开玩家附近 1.6 屏由既有回收删去后计时重放。 */
  function spawnGreatWhitePatrol(): void {
    if (mode !== 'normal' || greatWhitePatrol) return;
    if (!deps.data.fish.greatwhite) return;
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = clamp(camera.x + (side < 0 ? -140 : W + 140), 60, WORLD_W - 60);
    let y = clamp(player.y + (Math.random() - 0.5) * 240, SURFACE_Y + 120, SURFACE_Y + 220 * PX_PER_M + 80);
    // 贴台面顶入场：先把 y 落到该横坐标台面顶上方 120（间隙无台时保持玩家深度附近），水面下限兜底（#157）。
    const topAtSpawn = terrainY(x);
    if (isFinite(topAtSpawn)) y = Math.min(y, Math.max(SURFACE_Y + 120, topAtSpawn - 120));
    if (nearChestSafe(x, y)) return;
    const shark = makeFish('greatwhite', x, y);
    shark.w = PATROL_SHARK_W;
    shark.h = Math.round(shark.w * 36 / 60);
    shark.vx = side < 0 ? 95 : -95;
    shark.vy = 0;
    shark.hp = shark.hpMax = 12;
    shark.behavior = 'dash';
    shark.state = 'roam';
    shark.stateT = 0;
    shark.patrolShark = true;
    shark.flip = shark.vx > 0;
    greatWhitePatrol = shark;
    fishes.push(shark);
  }

  /* 鱼群剪影层（#150/#152）：远景残影只画小鱼轮廓，不可命中、不计数、不入编队。
   * 生成走固定带位：每带 5~6 条按种子散布（浅带多、深带少，与实体密度同向），位移只做横游加
   * 绕屏回收，y 锚在带内水体上沿留白区（不贴台面，避免与世界层台地重叠误读）。 */
  function buildSilhouettes(): SilhouetteFish[] {
    const out: SilhouetteFish[] = [];
    let sd = 0x2f6e8a51 >>> 0;
    const srnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    const bands: Array<{ depth: string; from: number; to: number; n: number; w: number }> = [
      { depth: 'shallow', from: 0, to: 220, n: 6, w: 36 },
      { depth: 'mid', from: 230, to: 550, n: 5, w: 32 },
      { depth: 'deep', from: 570, to: 940, n: 3, w: 28 },
    ];
    for (const b of bands) {
      for (let i = 0; i < b.n; i++) {
        const depthM = b.from + srnd() * (b.to - b.from);
        out.push({
          x: srnd() * WORLD_W,
          y: SURFACE_Y + depthM * PX_PER_M,
          w: b.w,
          vx: (srnd() < 0.5 ? -1 : 1) * (18 + srnd() * 22),
          ph: srnd() * 6.28,
          species: 'sardine',
          depth: b.depth,
        });
      }
    }
    return out;
  }
  /** 剪影位移：只更新横游与绕屏，不读 terrainY、不进任何命中判定（#152 与实体编队分开）。 */
  function updateSilhouettes(dt: number): void {
    for (const s of silhouettes) {
      s.x += s.vx * dt;
      s.y += Math.sin(elapsed * 0.7 + s.ph) * 6 * dt;
      if (s.x < -60) s.x += WORLD_W + 120;
      if (s.x > WORLD_W + 60) s.x -= WORLD_W + 120;
    }
  }

  function makeBoss(id: string, x: number, y: number): FishEntity {
    const cfg = BOSSES[id];
    const w = BOSS_SIZE[id];
    return {
      id, x, y, w, h: Math.round(w * 36 / 60),
      vx: 0, vy: 0, hp: cfg.hp, hpMax: cfg.hp,
      behavior: 'dash', t: 0,
      state: 'enter', stateT: 0,
      /* Boss 从右侧入场向左冲，源图头朝左、不需要镜像，故 flip=false。
       * 旧值 true 会让入场时的 Boss 头朝右、与冲刺方向相反，现一并纠正。 */
      isBoss: true, isMinion: false, flip: false,
      /* Boss 动画状态（第46-49条）：introT 入场进度，animTime 变速帧钟，
       * flashT 受击闪白，phaseFxT 阶段转换发光计时，dyingT 死亡倒下计时。 */
      animTime: 0, flashT: 0, introRoared: false, phaseFxT: 0, dyingT: 0,
      summonTimer: cfg.summonEvery,
      /* 多阶段 Boss 的进度：cfg.phases 是总阶段数，phase 从 1 开始。
       * 每阶段有独立血条（hp/hpMax 按阶段重置），打完当前阶段不是死亡，
       * 而是进下一阶段并加速、召唤更密。phases=1 时这两个字段没有实际作用。 */
      phases: cfg.phases || 1,
      phase: 1,
    };
  }

  function clamp(v: number, a: number, b: number): number { return v < a ? a : (v > b ? b : v); }
  /** 水草掩体判定（#144）：玩家在任一水草实例（kelp/seagrass/broadleaf）横向 90px、纵向高 150px 遮蔽带内即算藏身。
   *  仅鲨索敌读取（dash roam 冲锋门），纯布景其余情况不挡游、不挡叉。 */
  function playerSheltered(): boolean {
    if (!player) return false;
    for (const inst of reefField) {
      if (inst.kind !== 'kelp' && inst.kind !== 'seagrass' && inst.kind !== 'broadleaf') continue;
      if (Math.abs(player.x - inst.x) < 90 && player.y > inst.y - 150 && player.y < inst.y + 30) return true;
    }
    return false;
  }

  /* ================= 工具：无人机 / 拍照 =================
   *
   * 两个工具都挂在潜水场景里，用 F / C 切换，再按一次收回徒手。
   * 解锁判定：无人机看村庄任务 q2 是否完成（deps.data.tools.drone.unlock），相机永久可用。
   * 没解锁就只弹提示。
   */

  /** 工具是否已解锁。缺字段一律当未解锁，不抛错。 */
  function toolUnlocked(name: string): boolean {
    if (!S) return false;
    if (name === 'camera') return true;                       // 相机初始就有
    if (name === 'drone') {
      const q = (S.quests && S.quests.done) ? S.quests.done : {};
      const unlock = (deps.data.tools && deps.data.tools.drone)
        ? deps.data.tools.drone.unlock : 'q2';
      return !!q[unlock as string];                                      // 村庄任务完成即解锁
    }
    return false;
  }

  /** 切换工具：已激活就收回，没解锁就提示。 */
  function toggleTool(name: string): void {
    if (finished || !player) return;
    if (TOOL_KEYS.indexOf(name) < 0) return;
    if (activeTool === name) {
      activeTool = null;
      if (player.anim) player.anim.toolT = 0.52;   // 工具切换收拔动画起点（第28条）
      uiToast('收回' + toolName(name), 'info');
      return;
    }
    if (!toolUnlocked(name)) {
        uiToast(toolName(name) + '尚未解锁：' + toolLockHint(name), 'bad');
      return;
    }
    activeTool = name;
    if (player.anim) player.anim.toolT = 0.52;   // 新工具弹出：绘制层在此期间绕腰旋转收拔
    photoT = 0; photoTarget = null;
    if (name === 'drone') { dronePos.x = player.x; dronePos.y = player.y - 40; dronePos.t = 0; }
    uiToast(toolName(name) + ' 已启用', 'good');
  }

  function toolName(name: string): string {
    const t = (deps.data.tools) ? deps.data.tools[name] : null;
    return (t && t.name) ? t.name : name;
  }

  function toolLockHint(name: string): string {
    if (name === 'drone') return '在鲛人村完成柯布拉的任务';
    return '';
  }

  /**
   * updateTools — 每帧推进工具状态。
   *
   * 无人机：跟随玩家移动，左键射出捕获网把命中的鱼直接记三星活捉；
   *         无人机不消耗氧气，但收回后鱼叉冷却照常。
   * 拍照：C 键进取景模式，镜头对准鱼时取景框变绿，按空格拍下来进 S.photos。
   */
  function updateTools(dt: number): void {
    if (activeTool === 'drone') {
      dronePos.t += dt;
      // 无人机悬停在玩家斜上方，缓慢跟随
      dronePos.x += (player.x + 60 - dronePos.x) * dampK(dt, 3);
      dronePos.y += (player.y - 70 - dronePos.y) * dampK(dt, 3);
      /* 无人机尾迹（第25条）：螺旋桨下不断漏出小气泡，工具在场就有来路。 */
      if (Math.random() < dt * (droneFxT > 0 ? 22 : 9)) {
        bubbles.push({ x: dronePos.x + (Math.random() - 0.5) * 22, y: dronePos.y + 8, r: 1.4 + Math.random() * 2, vy: 30 + Math.random() * 24, life: 1.65, seed: Math.random() * 6.28 });
      }
      if (keys['Space'] && dronePos.t > 0.4) {
        dronePos.t = 0;
        droneCapture();
      }
    } else if (activeTool === 'camera') {
      photoT += dt;
      /* 先判定演示拍摄点：点位在 220px 内时优先锁定点位而不是鱼，
       * 这样取景框变绿确实意味着能拍到计入集齐奖励的目标。 */
      photoSpotTarget = null;
      photoTarget = null;
      const spots = (deps.data && Array.isArray(deps.data.demoPhotoSpots)) ? deps.data.demoPhotoSpots : [];
      let spotBest = 220;
      for (const sp of spots) {
        const d = Math.hypot(sp.x - player.x, sp.y - player.y);
        if (d < spotBest) { spotBest = d; photoSpotTarget = sp; }
      }
      if (!photoSpotTarget) {
        // 找镜头附近最近的鱼当取景目标
        let best = 220;
        for (const f of fishes) {
          if (f.isMinion) continue;
          const dx = f.x - player.x, dy = f.y - player.y;
          const d = Math.hypot(dx, dy);
          if (d < best) { best = d; photoTarget = f; }
        }
      }
      if (keys['Space'] && photoT > 0.3) { photoT = 0; takePhoto(); }
    }
  }

  /** 无人机捕获：命中的鱼直接算三星活捉，进冰柜与图鉴。 */
  function droneCapture(): void {
    let hit: FishEntity | null = null;
    for (const f of fishes) {
      if (f.isBoss || f.dead) continue;
      const dx = f.x - dronePos.x, dy = f.y - dronePos.y;
      if (Math.hypot(dx, dy) < 70) { hit = f; break; }
    }
    if (!hit) {
      uiToast('无人机空网', 'info');
      return;
    }
    /* 捕获失败（载重/冰柜已满）时鱼仍留在场上，让玩家看到它被放走，
     * 而不是无人机先把鱼删掉再假装放生。 */
    capGhostKind = 'drone';
    if (!capture(hit, 3)) { capGhostKind = 'bag'; return; }
    fishes = fishes.filter(f => f !== hit);
    burst(dronePos.x, dronePos.y, '#7ce495', 14);
    /* 无人机卷吸上浮（第25条）：capture 已记账，这里把捕获影标记为 drone 型，
     * 绘制层让影子缩小旋转着升向水面（无人机从上方卷走目标的来路）；droneFxT
     * 期间 updateTools 持续在机身下漏气泡尾迹。 */
    droneFxT = 0.9;
    sfxPlay('catch');
  }

  /** 拍照：先记演示拍摄点，再记鱼类照片。
   * 鱼类照片写成 {fishId, day, count} 对象：新档从此有明确形状，
   * 旧档的数字形状在 normalizePhotoEntry 里兼容读取，照片册不会把次数误显示为星级。 */
  function normalizePhotoEntry(v: any): { fishId: string | null; day: number; count: number } {
    if (v && typeof v === 'object') {
      return { fishId: v.fishId || null, day: Math.round(Number(v.day) || 0), count: Math.max(1, Math.round(Number(v.count) || 1)) };
    }
    const n = Math.round(Number(v) || 0);
    return { fishId: null, day: 0, count: Math.max(0, n) };
  }
  function takePhoto(): void {
    /* 演示拍摄点优先入账到独立字段，避免污染鱼类照片册的计数口径。 */
    if (photoSpotTarget) {
      if (!S.demoPhotos || typeof S.demoPhotos !== 'object') S.demoPhotos = {};
      const prev: any = S.demoPhotos[photoSpotTarget.id];
      const prevCount = prev && typeof prev === 'object' ? Math.round(Number(prev.count) || 0) : Math.round(Number(prev) || 0);
      const firstSpot = !prev;
      S.demoPhotos[photoSpotTarget.id] = { day: S.day || 1, count: prevCount + 1 };
      burst(player.x, player.y, '#ffcf5c', 12);
      /* 拍照仪式（第26条）：闪光 + 右下角相纸预览，绘制在 drawToolOverlay。 */
      photoFlashT = 0.45; photoPreview = { id: null, t: 1.65 };
      sfxPlay('ding');
        uiToast(firstSpot ? '演示拍摄点入册：' + photoSpotTarget.name : '又拍了演示拍摄点：' + photoSpotTarget.name, firstSpot ? 'good' : 'info');
      return;
    }
    if (!photoTarget) {
      uiToast('取景框里没有鱼', 'info');
      return;
    }
    const id = photoTarget.id;
    if (!S.photos) S.photos = {};
    const prevEntry = normalizePhotoEntry(S.photos[id]);
    const first = !S.photos[id];
    S.photos[id] = { fishId: id, day: S.day || 1, count: prevEntry.count + 1 };
    burst(player.x, player.y, '#ffcf5c', 12);
    /* 拍照仪式（第26条）：闪光 + 相纸预览（相纸上印被拍鱼的小影）。 */
    photoFlashT = 0.45; photoPreview = { id, t: 1.65 };
    sfxPlay('ding');
    const fname = (deps.data.fish[id]) ? deps.data.fish[id].name : id;
      uiToast(first ? '新照片入册：' + fname : '又拍了' + fname, first ? 'good' : 'info');
  }

  /* ---- 鱼叉 ---- */
  let cooldownT = 0;
  function fireHarpoon(): void {
    if (finished || !player) return;
    /* 射空空响（第29条）：冷却中再次开火不静默吞掉，给短促空摆（dryT）+
     * 叉尖小气泡，明确提示「还在装填」。冷却数值本身不变。 */
    if (cooldownT > 0) {
      const paDry = player.anim || (player.anim = freshPlayerAnim());
      paDry.dryT = 0.38;
      bubbles.push({ x: player.x + player.facing * 30, y: player.y + 4, r: 2, vy: 22, life: 1.05, seed: Math.random() * 6.28 });
      return;
    }
    const d = derived();
    cooldownT = d.cooldown;
    const wx = mouse.x + camera.x, wy = mouse.y + camera.y;
    const dx = wx - player.x, dy = wy - player.y;
    const len = Math.hypot(dx, dy) || 1;
    const w = curWeapon();
    /* spread（霰弹枪）：在瞄准方向扇开多发 projectiles，各发带角度偏移。
     * 旧版字段声明了 spread 却只发一发，等于用步枪的价钱买鱼叉的效果。 */
    const n = (w.spread && w.spread > 1) ? Math.floor(w.spread) : 1;
    const vx0 = dx / len * PLAYER.harpoonSpeed;
    const vy0 = dy / len * PLAYER.harpoonSpeed;
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : (i - (n - 1) / 2) * 0.16;
      const cos = Math.cos(off), sin = Math.sin(off);
      harpoons.push({
        x: player.x, y: player.y,
        vx: vx0 * cos - vy0 * sin,
        vy: vx0 * sin + vy0 * cos,
        pierce: d.pierce, t: 0,
        type: w.type || 'harpoon',
        stars: w.stars || 2,
        dmg: w.dmg == null ? 1 : w.dmg,
        splash: !!w.splash,   // 榴弹：命中或到期时在落点炸开范围伤害
      });
    }
    player.facing = dx >= 0 ? 1 : -1;
    /* 后坐与枪口（第22条）：枪械后座位移与火光比鱼叉大；鱼叉只给短促后推与气泡。
     * 近战（第21条）仍走原发射物命中管线（伤害/冷却口径不变），只额外记录挥砍弧光
     * 与涡旋粒子，弧光在 render 中按瞄准角画出 0.25s 残影。 */
    {
      const pa4 = player.anim || (player.anim = freshPlayerAnim());
      const aimA = Math.atan2(dy, dx);
      const isGun = w.type === 'gun';
      pa4.recoilT = isGun ? 0.33 : 0.18;
      pa4.recoilX = -Math.cos(aimA) * (isGun ? 26 : 10);
      pa4.recoilY = -Math.sin(aimA) * (isGun ? 13 : 5);
      muzzleFx.push({ x: player.x + Math.cos(aimA) * 36, y: player.y + Math.sin(aimA) * 36, a: aimA, t: 0, kind: w.type || 'harpoon' });
      if (w.type === 'melee') {
        meleeArcs.push({ x: player.x, y: player.y, a: aimA, t: 0 });
        burst(player.x + Math.cos(aimA) * 44, player.y + Math.sin(aimA) * 44, '#9fe8ff', 6);
      }
      if (isGun) burst(player.x + Math.cos(aimA) * 40, player.y + Math.sin(aimA) * 40, '#ffb347', 5);
    }
    sfxPlay('shoot');
  }

  /* 榴弹范围伤害：在落点半径内所有鱼/Boss 吃一次完整伤害（旧版 splash 字段
   * 无人读取，榴弹实际与步枪无异）。被炸死的鱼按发射物的星级入账捕获。 */
  function splashDamage(x: number, y: number, dmg: number, stars: number): void {
    for (const f of fishes) {
      if (f.dead) continue;
      const rr = (f.w + f.h) / 4 + 70;
      if (Math.hypot(f.x - x, f.y - y) < rr) {
        if (f.isBoss) damageBoss(f, dmg);
        else {
          f.hp -= dmg;
          f.flashT = 0.3;   // 受伤闪白（第36条通用于爆炸命中）
          if (f.hp <= 0 && capture(f, stars || 1)) f.dead = true;
        }
      }
    }
    burst(x, y, '#ff9a3d', 18);
    sfxPlay('hit');
  }

  /* 本次下潜的材料增量：main.js 结算时把它喂给 Village.checkQuest 的 mat 条件。
   * 只记增量不记总量，否则每次结算都会把历史库存重复计进任务进度。 */
  let diveMats: Record<string, number> = {};
  function addMaterial(id: string, n: number): void {
    if (!S.materials) S.materials = {};
    S.materials[id] = (S.materials[id] || 0) + n;
    diveMats[id] = (diveMats[id] || 0) + n;
  }

  /* ---- 捕获：按武器星级记录，中大型鱼剥皮得鱼肉+鱼卵，掉落材料 ---- */
  function capture(fish: FishEntity, stars: number): boolean {
    const def = deps.data.fish[fish.id];
    const star = stars || 2;
    /* 图鉴结构：{ count, bestStars }。
     * 这里对 S.codex / S.icebox / S.fishEggs / S.materials 都做兜底：
     * 调用方（验收脚本、旧档）可能给一个缺字段的裸状态，直接下标访问会抛
     * TypeError 把整帧打断。缺字段就当场建一个空对象，不影响正常游玩。 */
    if (!S.codex) S.codex = {};
    if (!S.icebox) S.icebox = {};
    if (!S.fishEggs) S.fishEggs = {};
    if (!S.materials) S.materials = {};
    const c = S.codex[fish.id];
    /* 旧档里 codex 值可能还是数字（v1 结构），先归一成 {count,bestStars}。
     * 注意必须把归一后的对象重新读回 ce：上一版写成
     *   const c = S.codex[id] || {...}; if (typeof c === 'number') S.codex[id] = {...};
     *   const ce = S.codex[id];
     * 看似没问题，但只要 codex 里存过数字，ce 拿到的就是被替换前的引用，
     * 下一行 ce.count 直接抛 TypeError 把整帧打断。 */
    /* 载重与冰柜检查必须在写图鉴之前：放走的鱼没有真正捕获，不能入册。
     * 旧版先无条件写图鉴、再查载重，导致载满后被放走的鱼照样计数、照样
     * 触发新鱼种入册提示，图鉴与冰柜从此对不上账。 */
    const d = derived();
    if ((S.carryWeight || 0) >= d.carryCap) {
      uiToast('载重已满，这条鱼放走了', 'bad');
      return false;
    }
    const iceCap = (deps.data.meta && deps.data.meta.iceboxCap) || 20;
    let iceTotal = 0;
    for (const k in S.icebox) iceTotal += (Number(S.icebox[k]) || 0);
    if (iceTotal >= iceCap) {
      uiToast('冰柜已满，这条鱼放走了', 'bad');
      return false;
    }
    const ce = (c && typeof c === 'object') ? c : { count: 0, bestStars: 0 };
    S.codex[fish.id] = ce;
    ce.count = (ce.count || 0) + 1;
    ce.bestStars = Math.max(ce.bestStars || 0, star);
    if (ce.count === 1) {
      uiToast('新鱼种入册：' + def.name, 'good');
    }
    S.carryWeight = Math.min(d.carryCap, (S.carryWeight || 0) + (def.rarity >= 3 ? 3 : 1));
    // 中大型鱼（rarity>=3）剥皮得鱼肉 + 鱼卵；否则整条进冰柜
    if (def.rarity >= 3) {
      S.icebox[fish.id] = (S.icebox[fish.id] || 0) + 1;
      if (Math.random() < 0.5) {
        S.fishEggs[fish.id] = (S.fishEggs[fish.id] || 0) + 1;
        uiToast('剥皮得到鱼卵 ×1', 'info');
      }
      const mats = (deps.data.materials) ? deps.data.materials : {};
      if (mats.meat && Math.random() < 0.6) {
        addMaterial('meat', 1);
      }
    } else {
      S.icebox[fish.id] = (S.icebox[fish.id] || 0) + 1;
    }
    caught[fish.id] = (caught[fish.id] || 0) + 1;
    caughtMax[fish.id] = Math.max(caughtMax[fish.id] || 0, star);
    S.stats.totalCaught = (S.stats.totalCaught || 0) + 1;
    sfxPlay('catch');
    burst(fish.x, fish.y, '#ffd166', 10);
    /* 鱼被卷吸入包（第50条）：入账瞬间在原位留一枚捕获影，render 中缩小旋转飞向
     * 玩家背包位置（无人机捕获时 kind='drone' 改为升向水面，见 droneCapture）。 */
    capGhosts.push({ id: fish.id, x: fish.x, y: fish.y, w: fish.w, h: fish.h, t: 0, dur: 0.83, kind: capGhostKind, ox: fish.x, oy: fish.y });
    capGhostKind = 'bag';
    /* #92 奖励飞入 HUD：DOM 节点从捕获点（换算到1280x720屏幕逻辑坐标）沿弧线飞向载重落点，
     * 落点逐颗弹入星级。与上行 canvas 捕获影互补：影子飞向玩家，DOM 图标飞向 HUD。 */
    if (deps.ui && deps.ui.rewardFly) {
      deps.ui.rewardFly({
        from: { x: fish.x - camera.x, y: fish.y - camera.y },
        icon: (def as unknown as { icon?: string }).icon || ('fish:' + fish.id),
        text: '+1',
        stars: star
      });
    }
    if (star === 3) {
      uiToast('三星活捉：' + def.name + '！', 'good');
    }
    // 截图式捕获卡（左上黄黑斜切卡）：Rank 取鱼种 rarity、星级取本次捕获星级、
    // 重量按 rarity 出公斤数（与冰柜/载重口径同源：rarity>=3 记 3kg、其余 1kg）、
    // NEW 角标只在图鉴首次入册时出现（ce.count===1 已在上文判定）。
    if (deps.ui && deps.ui.captureCard) {
      const kg = def.rarity >= 3 ? '3 公斤' : '1 公斤';
      try {
        deps.ui.captureCard({
          fishId: fish.id, name: def.name, rank: def.rarity, stars: star,
          kgText: kg, isNew: ce.count === 1,
        });
      } catch { /* 捕获卡失败不影响结算 */ }
    }
    return true;
  }

  /* ---- 水下采集：靠近海底采集物按 E/自动得材料 ---- */
  /* 浅坑卷轴与金碎片收集（#139/#140/#145）：单次下潜各拾一次的暖色收集物，拾取后只留坑位与碎片光点熄灭；
   * 奖励走既有 material/cash 口径（金碎片给 scrap 演示材料，卷轴给材料加现金），数值属演示校准。
   * 状态只活在本次下潜变量里，不写存档（与宝箱 opened 同生命周期）。 */
  let pitCollected = false;
  let goldGot: Record<number, boolean> = {};
  function collectSpread(): void {
    if (!player) return;
    /* 坑与碎片锚点读指定石块顶（platformTopAt），同列多块时贴各自石块面，不是全列最浅面——
     * 760 号碎片挂在低 ledge 500 面上，若读最浅块 270 会把拾取点挂到塔顶空气里够不着。*/
    const pitTop = platformTopAt(PIT_ROLL_X);
    if (!pitCollected && isFinite(pitTop) && Math.hypot(player.x - PIT_ROLL_X, player.y - (pitTop - 10)) < 64) {
      pitCollected = true;
      addMaterial('scrap', 2);
      diveCash += 1500;
      uiToast('拾得发光卷轴：金属碎片 ×2，1500 円！', 'good');
      burst(PIT_ROLL_X, pitTop - 12, '#ffd84d', 12);
    }
    for (const gx4 of GOLD_SHARD_XS) {
      if (goldGot[gx4]) continue;
      const gTop = platformTopAt(gx4);
      if (!isFinite(gTop)) continue;
      if (Math.hypot(player.x - gx4, player.y - (gTop - 10)) < 56) {
        goldGot[gx4] = true;
        addMaterial('scrap', 1);
        uiToast('拾得金色碎片！', 'good');
        burst(gx4, gTop - 10, '#ffd84d', 8);
      }
    }
  }
  function collectNearby(): void {
    // 采集物在 spawnChests 里一起生成；这里按距离判定
    for (const c of chests) {
      if (!c.opened && Math.hypot(player.x - c.x, player.y - c.y) < 70) openChest(c);
    }
    collectSpread();
  }

  function burst(x: number, y: number, color: string, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 160;
      particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.75 + Math.random() * 0.6, color, r: 2 + Math.random() * 3 });
    }
  }

  /* ---- 宝箱 ----
   * 落点 y=platformTopAt-24（指定石块顶，与最浅块无关）；宝箱位由 CHEST_SPOTS 种子表定点
   * （1114→桥 ledge 980-1240 顶 390、3052→深塔 2830-3170 顶 1000，在表覆盖内）；
   * 与 buildReefField 避让守卫共用同一组坐标，保证安全区砂面留空（#31）。 */
  function spawnChests(): void {
    const n = 1 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      // 与 CHEST_SPOTS 避让守卫共用种子位（第1个宝箱必在 spots[0]，第2个在 spots[1]）。
      const spot = CHEST_SPOTS[i % CHEST_SPOTS.length];
      const cx = spot ? spot.x : 200 + Math.random() * (WORLD_W - 400);
      const cTop = platformTopAt(cx);
      chests.push({
        x: cx,
        y: (isFinite(cTop) ? cTop : 600) - 24,
        opened: false, t: Math.random() * 5,
      });
    }
  }
  function openChest(c: ChestEntity): void {
    c.opened = true;
    /* 宝箱开启（第57条）：光柱特效 + 金币粒子先行上浮，奖励仍由下方原逻辑即时入账，
     * 光柱在 render 中画 1.4s 后消散；箱盖弹跳由绘制层 openT 相位表现。 */
    c.openT = 0;
    chestBeams.push({ x: c.x, y: c.y, t: 0 });
    for (let i = 0; i < 12; i++) {
      particles.push({ x: c.x + (Math.random() - 0.5) * 30, y: c.y - 8, vx: (Math.random() - 0.5) * 50, vy: -60 - Math.random() * 80, life: 1.35 + Math.random() * 0.6, color: '#ffcf5c', r: 2 + Math.random() * 2.6, drag: 1.4 });
    }
    sfxPlay('coin');
    /* 奖励四路（#143）：40% 现金 / 20% 材料 / 20% 稀有鱼 / 20% 护符或满氧为演示校准，
     * 原作宝箱是武器拾取点语义；武器点奖励表待核原作后重表（跨文件规格见回执），勿把演示表升原作事实。 */
    const am = amulets();
    const roll = Math.random();
    if (roll < 0.4) {
      const cash = 2000 + Math.floor(Math.random() * 6000 / 100) * 100;
      const got = Math.round(cash * (1 + am.cash));
      diveCash += got;
      uiToast('宝箱里藏着 ' + got + ' 円！', 'good');
    } else if (roll < 0.6) {
      // 材料：贝壳/碎片/矿物（受采集护符加成）
      const mats = (deps.data.materials) ? Object.keys(deps.data.materials) : ['shell'];
      const mid = mats[Math.floor(Math.random() * mats.length)];
      const n = 1 + Math.floor(Math.random() * (1 + am.collect));
      addMaterial(mid, n);
      uiToast('宝箱开出材料 ×' + n + '！', 'good');
    } else if (roll < 0.8) {
      // 稀有鱼：从当前深度带往上找 r>=3 的鱼种
      const zone = zoneAtDepth(depthOf(player.y));
      const pool = Object.keys(deps.data.fish).filter(id => {
        const f = deps.data.fish[id];
        return !f.boss && f.rarity >= 3 && f.zone === zone.id;
      });
      const id = pool.length ? pool[Math.floor(Math.random() * pool.length)] : 'coelacanth';
      /* 图鉴条目必须新建后写回存档再改计数：旧写法新建的对象只存在于
       * 局部变量里，随后读回的仍是 undefined，新鱼种开宝箱必崩。 */
      if (!S.codex) S.codex = {};
      if (!S.icebox) S.icebox = {};
      let ce: any = S.codex[id];
      if (typeof ce === 'number') ce = { count: ce, bestStars: 1 };
      else if (!ce || typeof ce !== 'object') ce = { count: 0, bestStars: 0 };
      S.codex[id] = ce;
      ce.count = (ce.count || 0) + 1;
      ce.bestStars = Math.max(ce.bestStars || 0, 2);
      S.icebox[id] = (S.icebox[id] || 0) + 1;
      caught[id] = (caught[id] || 0) + 1;
      uiToast('宝箱开出稀有鱼：' + deps.data.fish[id].name + '！', 'good');
    } else {
      /* 护符获取：此前 owned 只能靠调试种子写入，面板里八件护符永远「未获得」。
       * 氧气箱分支里一半概率改为赠送一件未拥有的护符（直接入 owned，不自动装备）；
       * 全部集齐后回落为氧气补给。 */
      if (!S.amulets) S.amulets = { owned: [], equipped: [] };
      if (!Array.isArray(S.amulets.owned)) S.amulets.owned = [];
      const pool = ((deps.data.amulets) || [])
        .map(a => a.id).filter(aid => S.amulets.owned.indexOf(aid) < 0);
      if (pool.length && Math.random() < 0.5) {
        const aid = pool[Math.floor(Math.random() * pool.length)];
        S.amulets.owned.push(aid);
        const def = deps.data.amulets.find(a => a.id === aid);
        uiToast('宝箱开出护符：' + (def ? def.name : aid) + '！去护符面板装备', 'good');
      } else {
        player.oxygen = player.oxygenMax;
        uiToast('宝箱是氧气补给！氧气全满', 'info');
      }
    }
    burst(c.x, c.y, '#ffcf5c', 14);
  }

  /* ---- Boss AI：enter → roam(选招式) → telegraph → charge/summon/slam ---- */
  function updateBoss(b: FishEntity, dt: number): void {
    const cfg = BOSSES[b.id];
    b.t += dt;
    b.stateT += dt;
    /* Boss 变速帧钟（第31条同口径，类别周期约 1.17 秒）：roam 一轮约 1.56 秒、
     * charge 约 0.93 秒、slam 约 1.17 秒、telegraph 放慢、rage/dying 近停。 */
    {
      const br = { enter: 0.75, roam: 0.75, telegraph: 0.25, charge: 1.25, summon: 0.4, slam: 1, rage: 0.06, dying: 0.03 }[b.state] || 0.75;
      b.animTime = (b.animTime || 0) + dt * br;
      b.flashT = Math.max(0, (b.flashT || 0) - dt);
      b.phaseFxT = Math.max(0, (b.phaseFxT || 0) - dt);
    }
    /* 阶段倍率：进入第 2/3 阶段后游动与冲锋都更快，招式更密。
     * b.speedMul 由 nextBossPhase() 设置，单阶段 Boss 一直是 1。 */
    const spdMul = b.speedMul || 1;
    const dx = player.x - b.x, dy = player.y - b.y;
    const dist = Math.hypot(dx, dy) || 1;

    switch (b.state) {
      case 'rage':
        /* 换阶段硬直：原地涨气 1.1s，玩家有窗口回氧气，Boss 不攻击 */
        burst(b.x, b.y, '#ffcf5c', 2);
        if (b.stateT > 1.1) { b.state = 'roam'; b.stateT = 0; }
        break;
      case 'enter':
        // 从右侧入场，走到玩家斜上方悬停
        /* Boss 入场登场（第46条）：入场 0.25s 时吼叫气泡冲击波 + 一次震屏，
         * 血条滑入由 drawBossBar 的入场进度表现；破雾近似为气泡环扩散。 */
        if (!b.introRoared && b.stateT > 0.25) {
          b.introRoared = true;
          shakeT = Math.max(shakeT, 0.35);
          for (let i = 0; i < 16; i++) {
            const aa = i / 16 * Math.PI * 2;
            bubbles.push({ x: b.x + Math.cos(aa) * b.w * 0.4, y: b.y + Math.sin(aa) * b.h * 0.4, r: 2.5 + Math.random() * 3, vy: 26 + Math.random() * 30, life: 2.4, seed: Math.random() * 6.28 });
          }
        }
        b.x += (player.x + 420 - b.x) * dt * 1.2;
        b.y += (player.y - 120 - b.y) * dt * 1.2;
        if (Math.abs(b.x - (player.x + 420)) < 30) { b.state = 'roam'; b.stateT = 0; }
        break;
      case 'roam': {
        // 绕着玩家缓慢游动，等待出招窗口
        const ang = Math.atan2(dy, dx) + Math.PI;   // 保持在玩家对面
        b.x += Math.cos(ang + Math.PI / 2) * cfg.speed * spdMul * dt;
        b.y += Math.sin(ang + Math.PI / 2) * cfg.speed * 0.6 * spdMul * dt + Math.sin(b.t * 1.2) * 12 * dt;
        b.y = clamp(b.y, SURFACE_Y + 80, WORLD_H - FLOOR_H - 80);
        clampToPlatformTop(b, b.h / 2 + 4);
        b.summonTimer -= dt;
        if (b.stateT > 2.2 / spdMul) {
          const r = Math.random();
          if (b.summonTimer <= 0 && r < 0.35) { b.state = 'summon'; }
          else if (r < 0.75) { b.state = 'telegraph'; b.telegraphKind = 'charge'; }
          else { b.state = 'telegraph'; b.telegraphKind = 'slam'; }
          b.stateT = 0;
        }
        break;
      }
      case 'telegraph':
        // 蓄力 0.7s，身体发亮提示玩家闪避
        if (b.stateT > 0.7) {
          if (b.telegraphKind === 'charge') {
            b.state = 'charge'; b.stateT = 0;
            const len = dist || 1;
            b.chargeVx = dx / len * cfg.chargeSpeed * spdMul;
            b.chargeVy = dy / len * cfg.chargeSpeed * spdMul;
            sfxPlay('boss');
          } else {
            b.state = 'slam'; b.stateT = 0;
            sfxPlay('splash');
          }
        }
        break;
      case 'charge':
        b.x += b.chargeVx * dt;
        b.y += b.chargeVy * dt;
        b.x = clamp(b.x, 60, WORLD_W - 60);
        b.y = clamp(b.y, SURFACE_Y + 60, WORLD_H - FLOOR_H - 60);
        clampToPlatformTop(b, b.h / 2 + 4);
        /* 冲锋接触伤害：旧版 charge 只是位移，迎面撞上 Boss 不掉血，冲锋变成
         * 纯表演。contactDamage 在 BOSSES 表里写了却从未使用，现按接触半径结算
         * （damagePlayer 的无敌帧会节流连续冲撞）。 */
        if (Math.hypot(player.x - b.x, player.y - b.y) < (b.w + b.h) / 4 + 36) {
          damagePlayer(cfg.contactDamage || 1);
        }
        if (b.stateT > 0.9) { b.state = 'roam'; b.stateT = 0; }
        break;
      case 'summon':
        if (b.stateT > 0.5 && !b.summoned) {
          b.summoned = true;
          for (let i = 0; i < 3; i++) {
            const id = cfg.summonIds[i % cfg.summonIds.length];
            const f = makeFish(id, b.x + (Math.random() - 0.5) * 200, b.y + (Math.random() - 0.5) * 160);
            f.isMinion = true;
            fishes.push(f);
          }
          uiToast(cfg.intro + ' 召唤了手下！', 'bad');
        }
        if (b.stateT > 1.2) { b.state = 'roam'; b.stateT = 0; b.summoned = false; b.summonTimer = Math.max(2, cfg.summonEvery - (b.phase - 1) * 1.5); }
        break;
      case 'dying':
        /* Boss 死亡倒下（第49条）：本体在 drawFish 中翻转沉底，此处只推进计时与缓沉；
         * 气泡持续涌出，1.65s 后由 finalizeBossDefeat 走原掉落结算路径（<2s，保持在测试等待内）。 */
        b.y += 18 * dt;
        b.x += (b.flip ? 1 : -1) * 8 * dt;
        if (Math.random() < dt * 14) {
          bubbles.push({ x: b.x + (Math.random() - 0.5) * b.w * 0.7, y: b.y - b.h * 0.3, r: 2 + Math.random() * 3.4, vy: 40 + Math.random() * 40, life: 2.7, seed: Math.random() * 6.28 });
        }
        if (b.stateT > 1.65) finalizeBossDefeat(b);
        break;
      case 'slam':
        // 跃起后砸向海底，产生冲击波（用粒子表现，靠近海底的玩家扣血）
        if (b.stateT < 0.5) {
          b.y -= 260 * dt;
        } else if (b.stateT < 0.8) {
          b.y += 700 * dt;
        } else if (!b.slammed) {
          b.slammed = true;
          shakeT = 0.5;
          const slamTop = terrainY(b.x);
          burst(b.x, isFinite(slamTop) ? slamTop : b.y + 80, '#8ecae6', 24);
          const playerTop = terrainY(player.x);
          if ((!isFinite(playerTop) || player.y > playerTop - 220) && deps.ui) {
            // 冲击波：玩家在海底附近才受伤（无台水道里贴近落点同样受伤）
            damagePlayer(1);
          }
        }
        if (b.stateT > 1.6) { b.state = 'roam'; b.stateT = 0; b.slammed = false; }
        break;
    }
    /* 源图头朝左：Boss 朝玩家（dx 方向）运动时，dx>0 即向右冲才需要镜像。
     * 旧极性与普通鱼一致地写反了，现统一为「向右为正才翻转」。 */
    b.flip = dx > 0;
  }

  function damageBoss(b: FishEntity, dmg: number): void {
    if (b.state === 'dying') return;   // 死亡倒下期间不再结算伤害（第49条）
    b.flashT = 0.45;                   // 受伤闪白（第36条）
    b.hp -= dmg;
    burst(b.x, b.y, '#ff6b6b', 8);
    sfxPlay('hit');
    if (b.hp > 0) return;

    /* 血条见底时分两种情况：还有下一阶段就换阶段继续打，否则才算击败。
     * 之前这里直接 defeatBoss()，导致配置里 phases: 3 的巨奇虾一阶段就死，
     * 多阶段形同虚设。 */
    if (b.phase < (b.phases || 1)) {
      nextBossPhase(b);
      return;
    }
    defeatBoss(b);
  }

  /**
   * nextBossPhase — 多阶段 Boss 进入下一阶段。
   *
   * 每阶段重置血条，同时提速、缩短召唤间隔，让玩家明确感觉到「更难了」。
   * 阶段切换给一个短暂无敌（state='rage'），避免玩家把伤害灌进下一阶段。
   */
  function nextBossPhase(b: FishEntity): void {
    const cfg = BOSSES[b.id];
    b.phase += 1;
    b.hp = b.hpMax = Math.max(8, Math.round(cfg.hp * (1 - (b.phase - 1) * 0.15)));
    b.speedMul = 1 + (b.phase - 1) * 0.35;
    b.summonTimer = Math.max(2, (cfg.summonEvery || 6) - (b.phase - 1) * 1.5);
    b.state = 'rage';
    b.stateT = 0;
    /* Boss 阶段转换（第47条）：在原 rage 硬直上叠加发光金环、震屏与一圈金色气泡，
     * 绘制层据 phaseFxT 给本体涨光与眩晕星（第48条窗口同步可读）。 */
    b.phaseFxT = 1.65;
    shakeT = Math.max(shakeT, 0.45);
    burst(b.x, b.y, '#ffcf5c', 22);
    for (let i = 0; i < 14; i++) {
      const aa = i / 14 * Math.PI * 2;
      particles.push({ x: b.x + Math.cos(aa) * b.w * 0.42, y: b.y + Math.sin(aa) * b.h * 0.42, vx: Math.cos(aa) * 60, vy: Math.sin(aa) * 60 - 30, life: 1.2, color: '#ffe9a3', r: 3, drag: 1.5 });
    }
    sfxPlay('boss');
      uiToast(cfg.intro + ' 进入第 ' + b.phase + ' 阶段！', 'bad');
  }

  /* Boss 死亡倒下（第49条）：先进入 dying 慢镜头阶段（翻转沉底、气泡涌出、震屏），
   * 计时播完后才由 finalizeBossDefeat 走原有掉落入账与 finish——入账口径一字未改，
   * 只是把结算推迟到动画结束（updateBoss 的 dying 分支负责计时推进）。 */
  function defeatBoss(b: FishEntity): void {
    if (b.state === 'dying') return;
    b.state = 'dying';
    b.stateT = 0;
    shakeT = Math.max(shakeT, 0.55);
    burst(b.x, b.y, '#ffcf5c', 24);
    burst(b.x, b.y, '#bfe9ff', 16);
  }
  function finalizeBossDefeat(b: FishEntity): void {
    const cfg = BOSSES[b.id];
    fishes = fishes.filter(f => f !== b);
    boss = null;
    // Boss 掉落直接进图鉴与冰柜（不受容量限制，这是战斗奖励）
    /* 必须新建后写回存档：旧写法 bce 读回的是替换前的 undefined，
     * 首次击杀掉落鱼种不在图鉴里的 Boss（帝王蟹/巨齿鲨）必抛 TypeError，
     * 且异常发生在 finish() 之前，表现为潜水永不结束的软锁。 */
    if (!S.codex) S.codex = {};
    if (!S.icebox) S.icebox = {};
    let bce: any = S.codex[cfg.lootFish];
    if (typeof bce === 'number') bce = { count: bce, bestStars: 1 };
    else if (!bce || typeof bce !== 'object') bce = { count: 0, bestStars: 0 };
    S.codex[cfg.lootFish] = bce;
    bce.count = (bce.count || 0) + 1;
    bce.bestStars = Math.max(bce.bestStars || 0, 2);
    /* 冰柜容量口径与 capture() 统一（旧版注释称「不受容量限制」，会把上限冲破，
     * 且与 farm.js iceFish 上轮刚统一的口径冲突）：图鉴计数是战斗成就，照常入册；
     * 鱼体超出冰柜余量时入柜部分进柜、超出部分按表价折现进 diveCash 并提示玩家，
     * 既不静默丢弃战利品，也不让冰柜突破 deps.data.meta.iceboxCap。 */
    const iceCap = (deps.data.meta && deps.data.meta.iceboxCap) || 20;
    let iceTotal = 0;
    for (const k in S.icebox) iceTotal += (Number(S.icebox[k]) || 0);
    const room = Math.max(0, iceCap - iceTotal);
    const intoBox = Math.min(cfg.lootCount, room);
    const overflow = cfg.lootCount - intoBox;
    if (intoBox > 0) S.icebox[cfg.lootFish] = (S.icebox[cfg.lootFish] || 0) + intoBox;
    caught[cfg.lootFish] = (caught[cfg.lootFish] || 0) + cfg.lootCount;
    if (overflow > 0) {
      const fishPrice = (deps.data.fish[cfg.lootFish] && deps.data.fish[cfg.lootFish].price) || 0;
      const am = amulets();
      diveCash += Math.round(fishPrice * overflow * (1 + am.cash));
        uiToast('冰柜已满，' + overflow + ' 条战利品无法入柜，按价折现 ' + Math.round(fishPrice * overflow * (1 + am.cash)) + ' 円', 'info');
    }
    const am = amulets();
    diveCash += Math.round(cfg.lootCash * (1 + am.cash));
    sfxPlay('win');
      uiToast(deps.data.texts.bossDown + ' 获得 ' + deps.data.fish[cfg.lootFish].name + ' 与 ' + cfg.lootCash + ' 円！', 'good');
    finish(false);
  }

  /* ---- 玩家受伤 ---- */
  function damagePlayer(dmg: number): void {
    if (player.invuln > 0 || finished) return;
    const pa2 = player.anim || (player.anim = freshPlayerAnim());
    if (pa2.deadT > 0) return;   // 已经在死亡上浮结算中，不重复触发
    player.hp -= dmg;
    player.invuln = PLAYER.invulnTime;
    /* 受击击退与翻滚（第8条）：横向冲量朝背离朝向方向，绘制层据 hurtT 滚一圈回正；
     * 无敌闪烁仍由 invuln 既有逻辑负责，本处只补位移与姿态。 */
    pa2.hurtT = 0.68;
    pa2.impX = -player.facing * 190;
    pa2.impY = -50;
    shakeT = 0.3;
    sfxPlay('hurt');
    burst(player.x, player.y, '#ff6b6b', 8);
    if (player.hp <= 0) {
      player.hp = 0;
      uiToast(deps.data.texts.hpOut, 'bad');
      /* 死亡上浮结算（第14条）：先进入仰面漂浮上浮的动画状态，由
       * updatePlayerAnim 在计时播完后调用 finish(true)，而非本帧瞬切结算场景。
       * 氧尽扣血走到这里同样适用：oxygenTimer 只负责把血扣到零，不直接 finish。 */
      pa2.deadT = 1.9;
      burst(player.x, player.y - 16, '#bfe9ff', 10);
    }
  }

  /* ---- 结束本次下潜 ---- */
  function finish(dead: boolean): void {
    if (finished) return;
    finished = true;
    /* 出水上船收尾（第16条）：非死亡且玩家在水面附近时，在船边水面炸开涟漪水花，
     * 绘制层随后据出水收尾秒时钟做向上攀爬偏移。update 在 finished 后停摆，
     * 因此偏移进度按 render 的真实秒差分累积时钟推进（render 仍由主循环调用到场景切换为止）。
     * 旧 exitTick/renderTick 帧计数已删除，改存 exitClock 起点并在 render 中按秒差推进。 */
    if (!dead && player && player.anim && player.y < SURFACE_Y + 220) {
      player.anim.exitClock = renderClock;
      spawnRipple(player.x, SURFACE_Y + 2, 70);
      burst(player.x, SURFACE_Y + 2, '#dff6ff', 10);
    }
    /* 渔获估值按本次最高星级折算：一星（击杀）0.8 倍、二星（鱼叉）原价、
     * 三星（活捉）1.5 倍。旧版 total 只按表价×条数，星级只进图鉴不进估值，
     * 玩家为三星活捉多花的功夫在结算屏上看不见回报。 */
    const STAR_PRICE = { 1: 0.8, 2: 1, 3: 1.5 };
    const caughtList = Object.keys(caught).map(id => ({
      id, name: deps.data.fish[id].name, price: deps.data.fish[id].price, count: caught[id],
      stars: caughtMax[id] || ((S.codex && S.codex[id] && S.codex[id].bestStars) || 1),
    }));
    const total = caughtList.reduce((s, c) => s + c.price * c.count * (STAR_PRICE[c.stars] || 1), 0);
    result = {
      caught: caughtList,
      total,
      cash: diveCash,
      oxygenLeft: Math.ceil(player.oxygen),
      hpLeft: player.hp,
      dead,
      bossKilled: mode === 'boss' && !boss ? true : false,
      mats: diveMats,
      time: elapsed,
    };
    /* 上岸卸货：载重清零，Hub 上显示的背负量回到空载（与 start() 的归零成对）。 */
    if (S) S.carryWeight = 0;
    unbindListeners();
  }

  /* 玩家主动结束本次潜水（潜水 HUD「结束潜水」按钮）：与死亡、Boss 击败共用
   * finish(false) 结算路径，渔获照常保留并进入结算屏；玩家不必游回水面，
   * 也不会被困在水里直到氧气耗尽。此前只有死亡/Boss 击败会 finish，玩家
   * 没有正常出口（水面停留只回复氧气，不结束潜水）。
   * 守卫说明：finished 或尚未建场（!player）时直接返回，绝不能像 stop() 那样
   * 置 finished=true 却没有 result，否则主控 onDiveDone 读到 null 后软锁在潜水状态；
   * 死亡上浮动画期间（deadT>0）同样返回，因为约 1.9 秒后既有流程会以 finish(true)
   * 结算死亡，此时点击按钮不应当把死亡改写成带渔获的存活结算。 */
  function endDive(): void {
    if (finished || !player) return;
    if (player.anim && player.anim.deadT > 0) return;
    finish(false);
  }

  /* 外部强制中止（调试/验收用）：也走 finish，保证 result 一定非空，
     main.js 的 onDiveDone 不会拿到 null。 */
  function stop(): void {
    if (!finished && player) finish(false);
    else { finished = true; unbindListeners(); }
  }

  /* ================= 主循环接口 ================= */

  function start(opts: DiveStartOpts): void {
    S = opts.S as GameState & Record<string, any>; // 只存引用本身，不复制对象：后续只改字段（契约）
    /* 调用方给的 S 可能缺字段（验收脚本传裸状态、旧档没迁移完）。
     * 这里一次性补齐 diving 要写的所有容器，后面就不用到处判空。 */
    if (S) {
      if (!S.codex) S.codex = {};
      if (!S.icebox) S.icebox = {};
      if (!S.fishEggs) S.fishEggs = {};
      if (!S.materials) S.materials = {};
      if (!S.photos) S.photos = {};
      if (!S.demoPhotos || typeof S.demoPhotos !== 'object') S.demoPhotos = {};
      if (!S.achievements || typeof S.achievements !== 'object') S.achievements = { claimed: {} };
      if (!S.achievements.claimed || typeof S.achievements.claimed !== 'object') S.achievements.claimed = {};
      if (!S.stats) S.stats = {} as GameState['stats'];
      if (!S.upgrades) S.upgrades = {} as GameState['upgrades'];
      if (!S.weapons) S.weapons = {};
      if (!S.amulets) S.amulets = { owned: [], equipped: [] };
      if (!S.miniGames) S.miniGames = { best: {}, unlocked: {} } as GameState['miniGames'];
      /* 载重是单次下潜的背负量，每次出海都从零开始。旧版只在字段为空时
       * 置零、全仓没有任何归零点，累计捕获约 15–30 条之后此后每条鱼都会
       * 被「载重已满」放走，潜水循环永久停摆；finish() 上岸时也会清零。 */
      S.carryWeight = 0;
    }
    mode = opts.mode || 'normal';
    bossId = opts.bossId || null;
    fishes = []; harpoons = []; chests = []; particles = []; bubbles = [];
    caught = {}; diveCash = 0; diveMats = {}; caughtMax = {};
    elapsed = 0; oxygenTimer = 0; spawnCooldown = 0;
    pitCollected = false; goldGot = {}; silhouettes = buildSilhouettes();
    greatWhitePatrolT = 18; greatWhitePatrol = null;
    finished = false; result = null; boss = null;
    keys = {}; mouse = { x: W / 2, y: H / 2, down: false };
    cooldownT = 0; shakeT = 0;
    /* 动画层每次下潜重置（第1-62条）：队列与横幅都不跨潜水残留。 */
    animT = 0; renderClock = 0; lastRenderMs = 0;
    reefField = buildReefField(); slopeField = buildSlopeField(); foreField = buildForeField(); ripples = []; capGhosts = []; meleeArcs = []; muzzleFx = [];
    sparkFx = []; chestBeams = []; zoneBanner = { id: null, text: '', t: 0 };
    lastZoneId = null; ropeState = null; droneFxT = 0;
    photoFlashT = 0; photoPreview = null; spawnSnow();
    /* 工具状态每次下潜重置：上一潜开着无人机不应带进来。
     * 相机与潜艇按解锁状态给默认激活（潜艇解锁即默认开，符合"升级后一直用"的直觉）。 */
    activeTool = null;
    photoT = 0; photoTarget = null; photoSpotTarget = null;
    dronePos = { x: SPAWN_X, y: SURFACE_Y + 20, t: 0 };

    const d = derived();
    player = {
      x: SPAWN_X, y: SURFACE_Y + 60,
      vx: 0, vy: 0,
      facing: 1,
      hp: 3, hpMax: 3, // 演示刻度（#374）：3 心上限，原作心数表未逐级登记
      oxygen: d.oxygenMax, oxygenMax: d.oxygenMax,
      invuln: 0,
      anim: freshPlayerAnim(),
    };
    player.anim.entryT = 1.65;  // 入场跳水计时（第15条，原 1.1s×1.5），由 updatePlayerAnim 推进
    /* 相机必须先落到出生视野再刷鱼：spawnWave 以 camera.x 取屏内/屏外锚点，
     * 旧写法这里把 camera 留在 (0,0)、第一帧 update 才追到玩家，出生在左边界时
     * 两者恰好都是 0 所以看不出问题；出生点迁到地图中心（SPAWN_X=1920）后
     * 鱼会全刷在世界左缘、开场视野空无一条。这里与 update 的跟随同一个 clamp 口径。 */
    camFx = clamp(player.x - W / 2, 0, WORLD_W - W);
    camFy = clamp(player.y - H / 2, 0, WORLD_H - H);
    camera = { x: Math.round(camFx), y: Math.round(camFy) };

    if (mode === 'boss') {
      const b = makeBoss(bossId as string, WORLD_W - 500, 600);
      boss = b;
      fishes.push(b);
      sfxPlay('boss');
      uiToast(deps.data.texts.bossIntro + BOSSES[bossId as string].intro, 'bad');
    } else {
      spawnChests();
      spawnWave();
    }
    bindListeners();
  }

  function update(dt: number): void {
    if (finished || !player) return;
    elapsed += dt;
    cooldownT = Math.max(0, cooldownT - dt);
    shakeT = Math.max(0, shakeT - dt);
    player.invuln = Math.max(0, player.invuln - dt);

    const d = derived();

    /* --- 玩家移动 --- */
    let ax = 0, ay = 0;
    if (keys['KeyA'] || keys['ArrowLeft']) ax -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) ax += 1;
    if (keys['KeyW'] || keys['ArrowUp']) ay -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) ay += 1;
    const il = Math.hypot(ax, ay) || 1;
    /* 章鱼手镯（dash 护符）：按住 Shift 冲刺。旧版 derived 里算了 dash 标志
     * 但移动代码从未读取，护符说明写在面板上、没有任何实际冲刺。 */
    const dashMul = (d.dash && (keys['ShiftLeft'] || keys['ShiftRight'])) ? 1.7 : 1;
    /* 加速/减速惯性（第4条）：速度用指数平滑靠近原目标值——稳态仍是
     * d.speed/dashMul 原数值（游速与冲刺倍率不变），只是启停有了重量感，
     * 松开按键后以 exp 衰减滑行。死亡上浮期间目标速度归零（第14条）。 */
    const pa = player.anim || (player.anim = freshPlayerAnim());
    let tvx = ax / il * d.speed * dashMul;
    let tvy = ay / il * d.speed * 0.85 * dashMul;
    if (pa.deadT > 0) { tvx = 0; tvy = 0; }
    const accelK = dampK(dt, (ax || ay) ? 9 : 6);
    player.vx += (tvx - player.vx) * accelK;
    player.vy += (tvy - player.vy) * accelK;
    /* 受击击退冲量（第8条）：damagePlayer 写入 impX/impY，在此指数衰减地叠加位移，
     * 与原震屏 shakeT 叠加而非替代；冲量衰减后不影响稳态速度数值。 */
    if (pa.impX || pa.impY) {
      player.x += pa.impX * dt; player.y += pa.impY * dt;
      const decay = Math.exp(-5 * dt);
      pa.impX *= decay; pa.impY *= decay;
      if (Math.abs(pa.impX) < 2) pa.impX = 0;
      if (Math.abs(pa.impY) < 2) pa.impY = 0;
    }
    /* 捕获拉扯拖拽（第20条）：绳索期内大体型鱼把玩家轻拉向自己，
     * 拉力随鱼剩余血量减弱；位移量级很小（每秒数十像素），不触碰原速度数值。 */
    if (ropeState && ropeState.fish && !ropeState.fish.dead && !ropeState.fish.asleep) {
      const rf = ropeState.fish;
      const rdx = rf.x - player.x, rdy = rf.y - player.y;
      const rdist = Math.hypot(rdx, rdy) || 1;
      if (rdist < 640) {
        const hpFrac = rf.hpMax > 0 ? clamp(rf.hp / rf.hpMax, 0, 1) : 1;
        const pull = (rf.w >= 240 ? 64 : 40) * (0.35 + 0.65 * hpFrac);
        player.x += rdx / rdist * pull * dt;
        player.y += rdy / rdist * pull * dt;
        /* 收绳拖鱼（第19条后半）：同一根绳也把鱼轻拉向玩家，大鱼抗拉系数更高，
         * 血量越低挣扎越弱、被拖得越明显；位移在鱼更新前结算，不与巡游速度叠加失控。 */
        if (!rf.isBoss) {
          const fishPull = (rf.w >= 240 ? 26 : 52) * (1.1 - hpFrac * 0.6);
          rf.x -= rdx / rdist * fishPull * dt;
          rf.y -= rdy / rdist * fishPull * dt;
          clampToPlatformTop(rf, rf.h / 2 + 4);
        }
      }
    }
    const preX = player.x + player.vx * dt, preY = player.y + player.vy * dt;
    player.x = clamp(preX, 30, WORLD_W - 30);
    // 平台挡路：中心若已进入某平台的 solid 区（台面之下、崖壁厚度内），压回台面之上并清向下速度；
    // 不在任何平台范围内时下方是开阔水体，可以自由下潜游到下一层平台——这正是截图里
    // 平台间能穿游的通道。深度仍由最终 y 经 depthOf 计算，地形只挡人、不决定深度。
    player.y = clamp(preY, SURFACE_CLAMP_TOP, WORLD_H - FLOOR_H - 20);
    /* 台面顶面拦截（#探针12/13）：先按插值顶面拦截位置，再清仍在向台面推的 vy。
     *
     * 旧实现是「先用 platformSolidAt(ent.y) 判 solid 再 clampToPlatformTop 压回位」，
     * platformSolidAt 的下界是 y>=top（台面顶线），而 clamp 的落点是 top-margin（顶上 20px）。
     * 玩家从上方潜入时，某一帧会先落在 [top, top+60] 里被压回 top-20，随后又被
     * 速度平滑追 target 重新拉大 vy 并推进下一帧，直到再次进 solid 才被压回 top-20。
     * 两个稳态之间就形成 y 在 top-20 与 top+vy*dt 间往复的锯齿（probe12 实测 x=300 处
     * y 321~339 锯齿，对应 top=299 时的 279 与 299 两端），深度 HUD 随之 77~84m 跳变。
     *
     * 这次改为先算该 x 的顶面，凡中心已到或越过顶面（player.y >= top-margin）就直接
     * 钳到 top-margin 且 vy 清零，不再等待 y 进入 solid 带才拦截——拦截面就是落点面，
     * 玩家贴住顶面滑行时 y 每帧都落在同一点，vy 被按住不再重新加速，锯齿消失。
     * 代价是玩家中心在 top-margin 以下、顶面之上 1px 的「悬停带」被吃掉（逻辑上
     * 贴地滑行是期望行为，绘制层 floor 倾斜仍按 onFloor 判定，不受影响）。
     * 过渡带内 terrainY 是斜面，拦截点随 x 沿斜面平滑滑动，与沙帽视觉面同源。 */
    {
      /* 离散礁塔口径（图 01/02/07）：拦截面只认「脚下这一块」石台顶——同列多块时取玩家当前 y 下方最近的那块，
       * 不是该列最浅块。旧单链母线 terrainY 恒有限时最浅块就是唯一块；现在桥下穿游的玩家在桥面下方 230px，
       * 若按最浅块拦截会被桥面顶住、桥下水道消失。所以先按当前 y 找下方最近块，找不到（间隙水道）就不拦。*/
      const belowPf = platformBelowAt(player.x, player.y);
      if (belowPf) {
        const limNow = belowPf.ty - PLAYER_TERRAIN_MARGIN;
        if (player.y >= limNow) {
          player.y = limNow;
          if (player.vy > 0) player.vy = 0;
        }
      }
    }
    /* 碰撞挤压回弹（第13条）：被边界 clamp 且仍在向边界推时触发挤压计时，
     * 绘制层做短促缩放回弹，并间歇冒小气泡，区分「撞墙」与「到底」声光。 */
    if ((Math.abs(preX - player.x) > 0.5 || Math.abs(preY - player.y) > 0.5) && pa.bumpCd <= 0) {
      pa.bumpT = 0.33; pa.bumpCd = 0.6;
      bubbles.push({ x: player.x + (Math.random() - 0.5) * 40, y: player.y - 18, r: 2, vy: 30, life: 1.8, seed: Math.random() * 6.28 });
    }
    if (ax !== 0) player.facing = ax > 0 ? 1 : -1;
    updatePlayerAnim(dt, d, ax, ay, dashMul);

    /* --- 氧气 --- */
    const atSurface = player.y <= SURFACE_Y + 26;
    if (atSurface) {
      player.oxygen = Math.min(player.oxygenMax, player.oxygen + PLAYER.surfaceRegen * dt);
    } else {
      player.oxygen -= dt * (d.consumeMul || 1);
      if (player.oxygen <= 0) {
        player.oxygen = 0;
        /* 鲛人手镯宽限：氧气归零后先耗宽限计时，耗尽才开始每秒扣血。
         * 氧气恢复到正数时在下面的分支里重置宽限。 */
        if (d.sharkGrace > 0 && (player._graceT || 0) < d.sharkGrace) {
          player._graceT = (player._graceT || 0) + dt;
        } else {
          oxygenTimer += dt;
          if (oxygenTimer >= 1) { oxygenTimer = 0; damagePlayer(1); }
        }
        if (Math.floor(elapsed) % 5 === 0) {
          // 氧尽提示节流（演示，#370）：空转占位——原作无此 toast，WARNING 横幅（EffectsLayer）为唯一告急级反馈，
          // 此处保留节流帧界供后续横幅节流共用，不新增 toast 双通道。
        }
      } else if (player.oxygen < 15 && !player._warned) {
        player._graceT = 0;
        player._warned = true;
        /* 氧气告急唯一通道是投影层 WARNING 横幅（#46/#369）：crit 比例已在门面写入
         * warningShow/warningText，这里不再发 toast 双通道。 */
      } else if (player.oxygen >= 15) {
        player._graceT = 0;
      }
    }
    if (player.oxygen > 30) player._warned = false;

    /* --- 相机跟随 ---
     * 相机取整：世界层用 translate(-camera) 偏移，若 camera 带小数，
     * 所有精灵的实际落点都会带小数、重新出现像素缝。所以这里直接把
     * 相机坐标取整，实测无效的 drawSprite 内部取整不必再补（双重保险
     * 无害，但真正的整数落点靠的是 camera 整数 + drawSprite 内部取整）。 */
    /* 镜头滞后跟随（第17条）：相机以指数平滑追赶玩家并带速度前视偏移，
     * 落点仍取整到整数逻辑像素（像素缝约束不变）；冲刺时前视自动放大。 */
    {
      const lookX = clamp(player.vx * 0.22, -120, 120), lookY = clamp(player.vy * 0.14, -70, 70);
      const tx2 = clamp(player.x - W / 2 + lookX, 0, WORLD_W - W);
      const ty2 = clamp(player.y - H / 2 + lookY, 0, WORLD_H - H);
      camFx += (tx2 - camFx) * dampK(dt, 2.7);
      camFy += (ty2 - camFy) * dampK(dt, 3);
      camera.x = Math.round(camFx);
      camera.y = Math.round(camFy);
    }

    /* --- 刷鱼与回收 --- */
    if (mode === 'normal') {
      spawnCooldown -= dt;
      if (spawnCooldown <= 0) { spawnWave(); spawnCooldown = 1.2; }
      if (!greatWhitePatrol || greatWhitePatrol.dead || fishes.indexOf(greatWhitePatrol) < 0) {
        greatWhitePatrol = null;
        greatWhitePatrolT -= dt;
        if (greatWhitePatrolT <= 0) {
          spawnGreatWhitePatrol();
          greatWhitePatrolT = 18 + Math.random() * 14;
        }
      }
      fishes = fishes.filter(f => {
        if (f.isBoss) return true;
        return Math.abs(f.x - player.x) < W * 1.6 && Math.abs(f.y - player.y) < H * 1.6;
      });
    }

    /* --- 鱼更新 --- */
    for (const f of fishes) {
      f.t += dt;
      if (f.isBoss) { updateBoss(f, dt); continue; }
      const def = deps.data.fish[f.id];
      const speedMul = f.isMinion ? 1.3 : 1;
      /* 鱼动画计时统一衰减（第31-41条共用）：闪白/侧倾/逃窜/喷墨/挣扎/眩晕。 */
      f.flashT = Math.max(0, (f.flashT || 0) - dt); // 受击闪白倒计时（秒）
      f.turnT = Math.max(0, (f.turnT || 0) - dt);
      f.fleeT = Math.max(0, (f.fleeT || 0) - dt);
      f.inkT = Math.max(0, (f.inkT || 0) - dt);
      f.jetCd = Math.max(0, (f.jetCd || 0) - dt);
      f.struggleT = Math.max(0, (f.struggleT || 0) - dt);
      f.wakeT = Math.max(0, (f.wakeT || 0) - dt);
      if (f.netT > 0) f.netT = Math.max(0, f.netT - dt);

      /* 昏睡中的鱼停在原地、不造成接触伤害；玩家游近即三星活捉，
       * 10 秒没人来则醒来继续巡游（生命保底 1 点，醒来不会立刻死）。 */
      if (f.asleep) {
        f.sleepT = (f.sleepT || 10) - dt;
        const rrA = (f.w + f.h) / 4;
        if (Math.hypot(player.x - f.x, player.y - f.y) < rrA + 24) {
          if (capture(f, 3)) f.dead = true;
        } else if (f.sleepT <= 0) {
          f.asleep = false;
          /* 麻醉后漂浮（第37条）：醒来先进 1.2s 眩晕窗口（drawFish 中旋圈+慢漂），
           * 而非立刻恢复全速巡游；窗口内 swim 位移乘 0.3（见 swim 分支）。 */
          f.wakeT = 1.2;   // 眩晕窗口时长保持原值（玩法节奏），仅旋圈帧钟放缓
        }
        f.animTime = (f.animTime || 0) + dt * 0.03;   // 昏睡近停帧（hover 近停）
        continue;
      }

      if (f.behavior === 'swim') {
        const pdxS = f.x - player.x, pdyS = f.y - player.y;
        const pdistS = Math.hypot(pdxS, pdyS) || 1;
        /* 受惊逃窜（第35条）：玩家进入感知圈时沿远离方向加速游走、摆尾帧率飙升（帧钟见下方）；
         * 加速上限为原速的 1.55 倍 + 尾随衰减，不改变鱼种基础速度档位。 */
        if (pdistS < 190 && !f.isMinion) f.fleeT = 0.6;   // 逃窜状态时长属玩法节奏，保持原值；仅帧钟 flee 加速倍率放缓
        if (f.fleeT > 0) {
          const fleeSpeed = Math.abs(f.vx) * 1.55 + 60;
          f.vx += ((pdxS / pdistS) * fleeSpeed - f.vx) * dampK(dt, 3);
        }
        /* 鱿鱼喷射后退（第41条）：玩家靠近时周期喷墨并向远离方向倒射，
         * 墨迹为紫色粒子云（绘制在 particles 通用层），本体在 drawFish 中拉伸。 */
        if ((f.id === 'squid' || f.id === 'vampiresquid') && pdistS < 280 && f.jetCd <= 0) {
          f.jetCd = 2.4; f.inkT = 0.83;   // 喷墨冷却属玩法节奏保持原值；墨迹拉伸/粒子寿命为视觉延长
          f.vx = (pdxS / pdistS) * 175;
          f.turnT = 0.52;
          for (let i = 0; i < 9; i++) {
            particles.push({ x: f.x - Math.sign(f.vx || 1) * f.w * 0.42, y: f.y + (Math.random() - 0.5) * 20, vx: -Math.sign(f.vx || 1) * (30 + Math.random() * 50), vy: (Math.random() - 0.5) * 40, life: 1.35 + Math.random() * 0.75, color: '#6d3ba3', r: 3.5 + Math.random() * 4, drag: 2 });
          }
        }
        const wakeMul = f.wakeT > 0 ? 0.3 : 1;
        f.x += f.vx * speedMul * wakeMul * dt;
        f.y += Math.sin(f.t * 1.2 + f.w) * 18 * dt * wakeMul;
        if (f.x < 40 || f.x > WORLD_W - 40) { f.vx *= -1; f.turnT = 0.52; }
        if (Math.random() < 0.003 * dt * 60) { f.vx *= -1; f.turnT = 0.52; } // 每秒转向概率恒定（≈18%/s），不再每帧 0.3%
      } else if (f.behavior === 'hover') {
        f.x += Math.sin(f.t * 0.42) * 22 * dt;   // hover 漂移角频率约六成：0.7->0.42、1.4->0.84 rad/s
        f.y += Math.sin(f.t * 0.84) * 30 * dt;
        if ((def as unknown as { id?: string }).id === 'jellyfish' || f.id === 'jellyfish') f.y += Math.sin(f.t * 1.8) * 10 * dt; // 水母位移 3->1.8 rad/s（本体脉冲同见 drawFish）
        /* 河豚鼓胀（第40条）：玩家靠近时 inflateT 趋向 1，绘制层等比胀成球并立刺；
         * 无鼓胀专用帧组，用 scale 近似（见 drawFish 注释）。离开后数秒回缩。 */
        if (f.id === 'pufferfish') {
          const pdH = Math.hypot(player.x - f.x, player.y - f.y);
          const targetInf = pdH < 175 ? 1 : 0;
          f.inflateT = (f.inflateT || 0) + (targetInf - (f.inflateT || 0)) * dampK(dt, targetInf ? 3.6 : 0.72);
        }
      } else if (f.behavior === 'dash') {
        // 巡游慢、靠近玩家后冲刺
        const dist = Math.hypot(player.x - f.x, player.y - f.y);
        if (f.state === 'roam') {
          f.x += f.vx * 0.4 * dt;
          f.y += Math.sin(f.t * 0.6) * 14 * dt;
          if (f.patrolShark) {
            // 野游鲨台沿直线巡逻（#158）：向脚下那块石台顶上方 120 收拢，不绕玩家圆周。
            // 间隙水道处无台可锚，保持当前深度自由游过桥洞（图 01 鲨在塔间水道巡游）。
            const sharkPf = platformBelowAt(f.x, f.y);
            if (sharkPf) f.y += ((sharkPf.ty - 120) - f.y) * dampK(dt, 1.2);
          }
          // 水草掩体（#144）：玩家藏在 kelp/seagrass/broadleaf 任一片后方 120px 内时，鲨索敌窗收窄到 180px，
          // 草后仍有大鲨时延迟冲锋（演示校准半径，无原作帧据）；其余鱼行为不受掩体影响。
          const sheltered = !!(f.patrolShark && playerSheltered());
          if (!sheltered && dist < 430 && Math.abs(player.y - f.y) < 260) {
            /* dash 冲刺预备（第34条）：先进入 0.5s windup——后缩减速、绘制层缩身蓄力、
             * 鳃盖提示——再按原 340 冲刺速度与冲程出招；预备段不位移冲锋，
             * 给玩家可读的闪避窗口（冲刺数值 340 本身不变，只延长视觉前摇）。 */
            f.state = 'windup'; f.stateT = 0;
          }
        } else if (f.state === 'windup') {
          f.x += f.vx * 0.08 * dt;
          f.stateT += dt;
          if (f.stateT > 0.5) {
            f.state = 'charge'; f.stateT = 0;   // 蓄力时长属玩法节奏保持原值；仅蓄力帧钟/鳃盖提示放缓
            const len = dist || 1;
            f.cvxB = (player.x - f.x) / len * 340;
            f.cvyB = (player.y - f.y) / len * 340;
          }
        } else {
          f.x += f.cvxB * dt; f.y += f.cvyB * dt;
          f.stateT += dt;
          if (f.stateT > 0.8) { f.state = 'roam'; f.stateT = 0; }
        }
        if (f.x < 40 || f.x > WORLD_W - 40) f.vx *= -1;
      }
      /* 鱼群跟随与鮟鱇诱饵牵引：同群 swim 鱼先算群心，再按生成时保存的
       * 队形偏移跟随。群心只吸收本群未死亡、未昏睡成员，捕获一只后其余
       * 鱼仍会绕新群心收拢；旧存量没有 schoolId 时退回最近同种邻居，避免
       * 召唤物或测试桩鱼因为缺少编队字段而突然散开。 */
      if (f.behavior === 'swim' && !f.isBoss && f.wakeT <= 0) {
        let txp: number | null = null;
        let typ: number | null = null;
        if (f.schoolId && f.schoolId > 0) {
          let cx = 0, cy = 0, n = 0;
          for (const o of fishes) {
            if (o === f || o.isBoss || o.schoolId !== f.schoolId || o.dead || o.asleep) continue;
            cx += o.x; cy += o.y; n++;
          }
          if (n > 0) {
            cx /= n; cy /= n;
            txp = cx + (f.schoolOffX || 0);
            typ = cy + (f.schoolOffY || 0);
          }
        } else {
          let leader: FishEntity | null = null, ld2 = 1e9;
          for (const o of fishes) {
            if (o === f || o.isBoss || o.id !== f.id || o.dead || o.asleep) continue;
            const dd2 = Math.hypot(o.x - f.x, o.y - f.y);
            if (dd2 < ld2) { ld2 = dd2; leader = o; }
          }
          if (leader && ld2 < 340 && ld2 > 70) {
            txp = leader.x + Math.sin(f.schoolPh) * 38;
            typ = leader.y + Math.cos(f.schoolPh * 1.3) * 22;
          }
        }
        if (txp != null && typ != null) {
          f.x += (txp - f.x) * dampK(dt, 0.9) * 0.4;
          f.y += (typ - f.y) * dampK(dt, 0.9) * 0.4;
        }
        if (f.id !== 'anglerfish') {
          for (const o of fishes) {
            if (o.id === 'anglerfish' && Math.hypot(o.x - f.x, o.y - f.y) < 210) {
              f.x += (o.x - f.x) * dampK(dt, 0.8) * 0.22;
              f.y += ((o.y + o.h * 0.62) - f.y) * dampK(dt, 0.8) * 0.22;
              break;
            }
          }
        }
      }
      /* 转向侧倾（第32条）：turnT 窗口内身体 roll 到一侧再回正，配合 swim 分支的
       * 反转登记形成 U 形转弯的读感；dash 冲锋中不侧倾（cvxB 方向为准）。 */
      {
        let tt = 0;
        if (f.turnT > 0 && f.behavior !== 'dash') {
          const prog2 = 1 - f.turnT / 0.52;
          tt = Math.sin(clamp(prog2, 0, 1) * Math.PI) * 0.5 * (f.vx >= 0 ? -1 : 1);
        }
        f.tilt = (f.tilt || 0) + (tt - (f.tilt || 0)) * dampK(dt, 6);
      }
      /* 游速-帧钟联动（第31条）+ hover 脉冲推进（第33条）：animTime 是变速帧钟（dt×速率累积），
       * 一轮秒数 = 类别周期 ÷ 速率（鱼约 1.17 秒、水母 2.0 秒、海马约 0.67 秒）；休闲节奏目标见文件头速率表。
       * hover 分物种：水母钟体慢脉冲、鮟鱇只摆尾微动、海马背鳍扇动近似中速，其余 hover 近停；
       * 静止鱼帧钟近乎停滞。 */
      {
        let arate = 0.35;
        if (f.behavior === 'hover') {
          if (f.id === 'jellyfish') arate = 0.57;       // 水母：2.0/0.57≈3.5 秒一轮，与程序化钟体脉冲（sin×1.8，3.49 秒）同周期，避免双相位错位
          else if (f.id && f.id.indexOf('seahorse') >= 0) arate = 0.7;  // 海马：0.67/0.7≈0.95 秒一轮背鳍扇动
          else if (f.id === 'anglerfish') arate = 0.15; // 鮟鱇：近停摆尾
          else arate = 0.08;                            // 其余悬停：近停
        } else if (f.behavior === 'dash') {
          arate = f.state === 'charge' ? 1.25 : (f.state === 'windup' ? 0.2 : 0.35); // 冲锋一轮约 0.93 秒、蓄力放慢、巡游约 3.3 秒
        } else {
          arate = 0.4 + clamp(Math.abs(f.vx) / 110, 0, 1.5) * 0.3;  // 巡游一轮约 1.4-2.9 秒
          if (f.fleeT > 0) arate *= 1.4;                              // 受惊逃窜上浮（瞬时反馈可略快）
        }
        if (f.wakeT > 0) arate = 0.6;   // 眩晕旋圈时帧钟中速（第37条）
        if ((f.id === 'squid' || f.id === 'vampiresquid') && f.inkT > 0) arate *= 1.3;
        f.animTime = (f.animTime || 0) + dt * arate;
      }
      // 深度带约束：不游出本海域太深
      const zone = zoneById(def.zone)!;
      const yMin = SURFACE_Y + zone.from * PX_PER_M;
      const yMax = SURFACE_Y + Math.min(zone.to, 940) * PX_PER_M;
      f.y = clamp(f.y, Math.max(SURFACE_Y + 40, yMin - 60), Math.min(WORLD_H - FLOOR_H - 40, yMax + 60));
      // 平台挡鱼：鱼中心半身探进平台 solid 区时压回台面，缝隙通道里则自由游动（与玩家同口径）。
      clampToPlatformTop(f, f.h / 2 + 4);
      /* 源图头朝左（HANDWRITTEN_ART.md）：向右游（vx>0）才镜像。
       * 旧写法 vx>=0 把方向写反了，向右游的鱼头朝左、看起来像倒着游，
       * 现与戴夫（facing>0 时镜像）统一为同一极性；悬停鱼 vx≈0 时取
       * false（头朝左原图），不会闪烁。 */
      /* 通用转向登记（第32条）：速度符号真实翻转且仍有速度时补一段侧倾窗口，
       * 覆盖 dash/roam 等未逐处登记 turnT 的路径。 */
      if (Math.abs(f.vx) > 25 && f.prevVx && Math.sign(f.vx) !== Math.sign(f.prevVx)) f.turnT = 0.52;
      f.prevVx = f.vx;
      f.flip = f.vx > 0;

      /* 接触伤害 */
      const rr = (f.w + f.h) / 4;
      if (Math.hypot(player.x - f.x, player.y - f.y) < rr + 20) {
        if (def.damage > 0) damagePlayer(def.damage);
      }
    }

    /* --- 鱼叉更新与命中 --- */
    for (const hp of harpoons) {
      hp.x += hp.vx * dt; hp.y += hp.vy * dt; hp.t += dt;
      // 地形命中判定面取命中那块石台顶 hitPf.ty（与视觉石块面同源），桥下叉打桥面会被那块桥的顶挡住、不穿桥。
      // 同一帧先判定鱼命中、后处理地形熄火：鱼贴台沿游动时叉尖可能同帧越过顶面，
      // 若先熄火就会吞掉本可命中的鱼；若鱼未命中，则叉仍在顶面处熄火。
      const hitPf = platformSolidAt(hp.x, hp.y);
      const terrainHitNow = !hp.dead && hitPf !== null;
      for (const f of fishes) {
        const rr = (f.w + f.h) / 4 + PLAYER.harpoonRadius;
        if (Math.hypot(hp.x - f.x, hp.y - f.y) < rr) {
          if (hp.splash) { splashDamage(hp.x, hp.y, hp.dmg == null ? 1 : hp.dmg, hp.stars || 1); hp.dead = true; break; }
          if (f.isBoss) {
            const isCaptureWeapon = hp.type === 'sleep' || hp.type === 'net';
            if (!isCaptureWeapon) { damageBoss(f, hp.dmg == null ? 1 : hp.dmg); ropeState = { fish: f, t: 0.7 }; }
            if (hp.pierce > 0) hp.pierce--; else hp.dead = true;
          } else {
            f.hp -= (hp.dmg == null ? 1 : hp.dmg);
            /* 受伤表现（第36条）+ 捕获挣扎拉扯（第19/20条）：大体型/高稀有鱼命中后
             * 建立 0.7s 绳索状态——render 画绷直震颤的绳，update 把玩家轻拉向鱼；
             * 普通小鱼只给短促挣扎抖动（struggleT 在 drawFish 中偏移绘制）。 */
            f.flashT = 0.45;
            f.struggleT = f.w >= 240 ? 1.05 : 0.52;
            if (f.w >= 240 || (deps.data.fish[f.id] && deps.data.fish[f.id].rarity >= 3)) ropeState = { fish: f, t: 0.7 };
            burst(f.x, f.y, '#8ecae6', 5);
            sfxPlay('hit');
            // 睡眠/网武器是非致命活捉手段：命中只让鱼昏睡并保底 1 点生命，
            // 玩家靠近后在 update 的昏睡分支里以三星捕获。旧版命中当帧就把
            // 鱼标记死亡并过滤，玩家按提示游过去时鱼已经消失，三星活捉只剩无人机一条路。
            const captureType = (hp.type === 'sleep' || hp.type === 'net');
            let captured = false;
            if (captureType) {
              f.hp = Math.max(1, f.hp);
              f.asleep = true;
              f.sleepT = 10;
              /* 网枪罩网/麻醉渐变（第23/24条）：netT 让绘制层先撑大网罩再收紧扑腾，
               * sleepT 倒计时条画在鱼头顶；两者都只是麻醉/罩网状态的视觉层。 */
              f.netT = hp.type === 'net' ? 10 : 0;
              f.wakeT = 0;
              uiToast('鱼昏睡了，靠近活捉！', 'info');
            } else if (f.hp <= 0) {
              captured = !!capture(f, hp.stars || 2);
            }
            f.dead = !captureType && f.hp <= 0 && captured;
            /* 死亡翻肚（第38条）：击杀但未能入账（载重/冰柜满）时在原位留一枚翻肚影
             * 缓漂 1.7s；成功入账的鱼走第50条飞包影，两者互斥避免同鱼双影。 */
            if (!captureType && f.hp <= 0 && !captured) {
              capGhosts.push({ id: f.id, x: f.x, y: f.y, w: f.w, h: f.h, t: 0, dur: 1.7, kind: 'corpse', ox: f.x, oy: f.y });
            }
            if (hp.pierce > 0) hp.pierce--; else hp.dead = true;
          }
          if (hp.dead) break;
        }
      }
      if (terrainHitNow && !hp.dead && hitPf) {
        hp.y = hitPf.ty;
        if (hp.splash) { splashDamage(hp.x, hp.y, hp.dmg == null ? 1 : hp.dmg, hp.stars || 1); hp.dead = true; }
        else { sparkFx.push({ x: hp.x, y: hp.y, a: Math.atan2(hp.vy, hp.vx), t: 0 }); burst(hp.x, hp.y, '#ffb347', 5); hp.dead = true; }
      }
      /* 榴弹打空（飞出世界/超时）也要在最后位置炸开，否则玩家对着空水域开火
       * 白白浪费冷却；普通发射物到期只是消失。 */
      if (hp.x < 0 || hp.x > WORLD_W || hp.y < 0 || hp.y > WORLD_H || hp.t > 1.4) {
        /* 叉命中石头火花（第30条）：发射物在海底/世界边界/水面附近耗尽时迸火花并留回弹线影；
         * 开阔水域超时不给火花，避免无材质依据的误报。 */
        const nearPf = platformSolidAt(hp.x, hp.y + 46);
        if (!hp.splash && !hp.dead && ((nearPf && hp.y > nearPf.ty - 46) || hp.x < 36 || hp.x > WORLD_W - 36 || hp.y < SURFACE_Y + 12)) {
          sparkFx.push({ x: hp.x, y: hp.y, a: Math.atan2(hp.vy, hp.vx), t: 0 });
          burst(hp.x, hp.y, '#ffb347', 5);
        }
        if (hp.splash && !hp.dead) splashDamage(hp.x, hp.y, hp.dmg == null ? 1 : hp.dmg, hp.stars || 1);
        hp.dead = true;
      }
    }
    harpoons = harpoons.filter(h => !h.dead);
    fishes = fishes.filter(f => !f.dead);

    /* --- 工具（无人机 / 拍照 / 潜艇）--- */
    updateTools(dt);

    /* --- 宝箱 --- */
    for (const c of chests) {
      c.t += dt;
      if (c.openT != null) c.openT += dt;
      if (!c.opened && Math.hypot(player.x - c.x, player.y - c.y) < 70) openChest(c);
    }

    /* --- 粒子与气泡 --- */
    updateFx(dt);
    for (const p of particles) {
      /* drag（可选）：沉积物/墨迹/金币用阻力减速，否则沿用原重力上浮口径。 */
      if (p.drag) { const dk = Math.exp(-p.drag * dt); p.vx *= dk; p.vy *= dk; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt; p.life -= dt;
    }
    particles = particles.filter(p => p.life > 0);
    if (Math.random() < 0.2 * dt * 60) {   // 环境气泡补给：原每帧 20% 改为每秒恒定概率（≈12 次/秒期望）
      bubbles.push({ x: camera.x + Math.random() * W, y: camera.y + H + 10, r: 2 + Math.random() * 4, vy: 30 + Math.random() * 40, life: 9 });
    }
    for (const b of bubbles) {
      /* 上升气泡摆动（第55条）：水流横推 + 正弦侧摆，越接近水面加速越快，
       * 抵达水面线时破裂成涟漪（spawnRipple）并消亡。 */
      b.x += (currentAt(b.y) * 0.5 + Math.sin(animT * 1.8 + (b.seed || 0)) * 15) * dt;
      if (b.y < SURFACE_Y + 130) b.vy += 55 * dt;
      b.y -= b.vy * dt; b.life -= dt;
      if (b.y < SURFACE_Y + 4 && b.life > 0) { spawnRipple(b.x, SURFACE_Y + 2, 13 + b.r * 3); b.life = 0; }
    }
    bubbles = bubbles.filter(b => b.life > 0 && b.y > camera.y - 20);
  }


  /* ================= 动画绘制层（第1-62条的表现渲染） =================
   * 每个 draw 函数只画、不改玩法数值；状态由 update 侧动画机推进。
   * 无专用帧组的条目在此用「旋转/缩放/位移/变速帧裁切」近似，逐处注释说明原因。 */

  /* drawPlayer — 戴夫本体（第1-18、22、28、29条）：
   * 漂浮/死亡上浮/入场跳水均无专用帧组，以仰倾+升沉/翻转不变速近停帧近似：
   * 水面漂浮 -0.95rad 仰身 + 波浪正弦升沉；死亡上浮翻到仰面（PI*0.92）缓升；
   * 入场跳水用正弦抛物线偏移从船边弧入水面，0.55 进度由状态机炸开水花。
   * 漂浮旋转必须随 facing 反号：drawSprite 用 scale(-1) 镜像朝向，
   * rotate 却在镜像之前以屏幕坐标施加；旧写法 rot += -0.95 与 facing
   * 无关，朝右时是仰面、朝左时头朝下扎水。改 sign = facing 的
   * rot += -0.95*facing。逻辑钳位保持 SURFACE_Y-30（顶部常量），
   * 漂浮视觉高度由本节 FLOAT_DRAW_DY 的绘制下沉定，不碰逻辑坐标。
   * 漂浮时还要关掉速度倾斜与负重下沉：入水时 vy 尚为 -900 级别，
   * 倾斜叠加在 -0.95 上会把朝左的仰角顶向 -1.25rad（头朝下扎水）、
   * 朝右顶到 -0.65（竖直出水）；探针实测朝左黄带 y212-217 正是
   * 扎水姿（内容顶端已水下、无换气露出）。漂浮是水面状态，姿态
   * 只由仰倾+升沉决定，不吃水中速度/负重倾斜。 */
  function drawPlayer(ctx: CanvasRenderingContext2D): void {
    const a = player.anim || (player.anim = freshPlayerAnim());
    if (player.invuln > 0 && Math.floor(player.invuln * 6) % 2 === 0) return;   // 无敌闪烁（第8条）：闪烁频率 10Hz 阶梯已降至 6/s（invuln 秒值本身不变）
    /* 冲刺速度线（第7条）：本体拉伸 6%（下方 scale），身后三道短线随 dashT 淡出。 */
    if (a.dashT > 0) {
      ctx.strokeStyle = 'rgba(190,235,255,' + (0.55 * a.dashT / 0.45).toFixed(2) + ')';
      ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(player.x - player.facing * 78, player.y + i * 20);
        ctx.lineTo(player.x - player.facing * 38, player.y + i * 20);
        ctx.stroke();
      }
    }
    let dx = 0, dy = 0, rot = 0, sx = 1, sy = 1;
    if (a.entryT > 0) {
      const prog = clamp(1 - a.entryT / 1.65, 0, 1);
      dy += -Math.sin(prog * Math.PI) * 66;
      dx += -(1 - prog) * 46 * player.facing;
      rot += -player.facing * 0.5 * (1 - prog);
    }
    if (a.exitClock != null && a.exitClock >= 0) {
      const prog = clamp((renderClock - a.exitClock) / 0.75, 0, 1);   // 出水收尾按真实秒推进（0.75s≈原 45 帧@60fps）
      dy += -prog * 44;
      dx += clamp(SPAWN_X - player.x, -160, 160) * prog * 0.35;
    }
    if (a.state === 'surface-float') {
      rot += -0.95 * player.facing;
      /* 绘制下沉只在绘制层（FLOAT_DRAW_DY）：按中心距钳位顶的接近度插值，
       * 刚进入漂浮带（y≈166）时为 0、顶到钳位线（y=110）时全量 67，
       * 上浮途中连续不跳变；逻辑坐标与回氧判定完全不经此偏移。 */
      const sinkK = clamp((SURFACE_Y + 26 - player.y) / 56, 0, 1);
      dy += FLOAT_DRAW_DY * sinkK + Math.sin(animT * 1.3) * 4;
    }
    if (a.state === 'hover') { dy += Math.sin(animT * 0.78) * 3; const br = 1 + Math.sin(animT * 0.78) * 0.02; sx *= br; sy *= br; }
    if (a.deadT > 0) rot += Math.PI * 0.92 * clamp(1 - a.deadT / 1.9, 0, 1);
    if (a.hurtT > 0) {
      const hp3 = 1 - a.hurtT / 0.68;
      rot += Math.PI * 2 * (1 - Math.pow(1 - hp3, 2)) * player.facing;
    }
    /* 速度倾斜（第4条）+ 负重下沉（第11条）：纵向速度决定俯仰，负重越大下沉倾角越大。
     * 漂浮时不叠加（见上方头注）：入水速度倾斜会把仰角顶过头。 */
    const isFloating = a.state === 'surface-float';
    if (!isFloating) {
      rot += clamp(player.vy / 900, -0.38, 0.38) * 0.8;
      rot += 0.24 * (a.carryRatio || 0);
    }
    if (a.turnT > 0) {
      const sq = Math.sin((1 - a.turnT / 0.27) * Math.PI);
      sx *= 1 - 0.22 * sq; sy *= 1 + 0.1 * sq;
    }
    if (a.toolT > 0) rot += Math.sin((1 - a.toolT / 0.52) * Math.PI) * 0.7 * player.facing;
    if (a.bumpT > 0) { const bp = a.bumpT / 0.33; sx *= 1 - 0.12 * bp; sy *= 1 + 0.08 * bp; }
    if (a.state === 'floor') {
      sy *= 0.92; rot += 0.12;
      /* 站立回望（#146）：贴台面时若有鲨在屏，绘制层把头身朝鲨侧偏转（lookAtShark 由 updatePlayerAnim 更新）；
       * 无专用回望帧组，以偏转+停帧近似，帧组到位后只替换此处偏转来源。 */
      if (a.lookAtShark) rot += a.lookAtShark * 0.3 * player.facing;
    }
    if (a.dashT > 0) sx *= 1.06;
    if (a.recoilT > 0) { const rk = clamp(a.recoilT / 0.33, 0, 1); dx += (a.recoilX || 0) * rk; dy += (a.recoilY || 0) * rk; }
    if (a.dryT > 0) rot += Math.sin((0.38 - a.dryT) * 36) * 0.06;
    if (a.splashT > 0) rot += 0.35 * (a.splashT / 0.38) * player.facing;
    ctx.save();
    ctx.translate(Math.round(player.x + dx), Math.round(player.y + dy));
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    /* 渲染管线统一（方案 a）：上方旋转与 sx/sy 拉伸（含冲刺 1.06 倍、转向挤压、
     * 悬停呼吸、落地压扁）保留在本地 ctx 上，deps.actors.drawCharacter 的 opts 没有
     * sx/sy 拉伸口、无法等价表达，故只经 deps.actors.frame 取帧再走与 drawSprite
     * 相同的像素绘制；取不到帧时回退 drawSprite（其内已接 deps.actors.frame →
     * SVG 变体 → deps.actors 统一占位），不丢 WebGL 不可用时的 SVG 回退。 */
    const daveFlip = player.facing > 0;
    let daveCv: HTMLCanvasElement | null = null;
    if (deps.actors && typeof deps.actors.frame === 'function') {
      try { daveCv = deps.actors.frame('chars:dave_diving', 120, 96, a.frameTime == null ? elapsed : a.frameTime); } catch (e) { daveCv = null; }
    }
    if (daveCv) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (daveFlip) ctx.scale(-1, 1);
      const drewPx = (deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, daveCv, 0, 0, daveCv.width, daveCv.height, -60, -48, 120, 96));
      if (!drewPx) ctx.drawImage(daveCv, -60, -48, 120, 96);
      ctx.restore();
    } else {
      drawSprite(ctx, 'chars:dave_diving', 0, 0, 120, 96, daveFlip, a.frameTime, 8);
    }
    ctx.restore();
  }

  /* drawFish — 鱼类与 Boss 本体（第31-49条）：
   * 物种近似一览（均无新帧组，靠变换+特效）：水母脉冲缩放（33）、河豚等比胀大+立刺（40）、
   * 鱿鱼喷墨拉伸（41）、鮟鱇头灯光点（42）、灯笼鱼腹部光点行（43）、
   * 海马直立旋转 -1.15rad+高频帧（44，翻转时反号）、皇带鱼正弦剪切波浪（45）。 */
  function drawFish(ctx: CanvasRenderingContext2D, f: FishEntity): void {
    const headDir = f.flip ? 1 : -1;
    let sx = 1, sy = 1, rot = f.tilt || 0, ox = 0, oy = 0;
    const inf = f.inflateT || 0;
    if (f.id === 'jellyfish') { const pu = 1 + Math.sin(f.t * 1.8) * 0.13; sx *= pu; sy *= 2 - pu; }
    if (inf > 0.02) { const sc = 1 + 0.5 * inf; sx *= sc; sy *= sc; }
    if ((f.id === 'squid' || f.id === 'vampiresquid') && f.inkT > 0) sx *= 1.18;
    if (f.id && f.id.indexOf('seahorse') >= 0) rot += f.flip ? -1.15 : 1.15;
    if (f.asleep) { rot += 0.45; sy *= 0.94; oy += 3; }
    if (f.wakeT > 0) rot += (1 - f.wakeT / 1.2) * Math.PI * 1.4;
    if (f.struggleT > 0) ox += Math.sin(f.t * 16) * 3.5 * clamp(f.struggleT / 1.05, 0, 1); // 挣扎抖动：ω=16（周期约 0.39 秒），原 24 的高频持续抖动读成震颤
    if (f.behavior === 'dash' && f.state === 'windup') { sx *= 0.9; sy *= 0.94; rot += -headDir * 0.18; }
    if (f.behavior === 'dash' && f.state === 'charge') sx *= 1.08;
    if (f.isBoss) {
      if (f.state === 'enter') { const ep = clamp((f.stateT || 0) / 1.2, 0, 1); sx *= 0.86 + 0.14 * ep; sy *= 0.86 + 0.14 * ep; }
      if (f.state === 'telegraph') { const tp = clamp((f.stateT || 0) / 0.7, 0, 1); sx *= 1 - 0.07 * tp; sy *= 1 - 0.05 * tp; }
      if (f.state === 'rage') { const pu2 = 1 + Math.sin(f.t * 6) * 0.05; sx *= pu2; sy *= pu2; rot += 0.3; }
      if (f.state === 'dying') {
        const dp = clamp((f.stateT || 0) / 1.65, 0, 1);
        rot += dp * Math.PI * 0.9 * (f.flip ? -1 : 1);
      }
    }
    ctx.save();
    ctx.translate(f.x + ox, f.y + oy);
    if (f.id === 'oarfish') ctx.transform(1, Math.sin(f.t * 3.3) * 0.22, 0, 1, 0, 0);
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    if (f.isBoss && f.phaseFxT > 0) {
      ctx.globalAlpha = clamp(f.phaseFxT / 1.65, 0, 1) * 0.35;
      ctx.fillStyle = '#ffcf5c';
      ctx.beginPath(); ctx.ellipse(0, 0, f.w * 0.62, f.h * 0.78, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (f.isBoss && f.state === 'rage') {
      /* 眩晕破防窗口（第48条）：rage 硬直即破防窗口，头顶三颗旋星 + 上方低头姿态（rot+0.3）让窗口可读。 */
      ctx.fillStyle = '#ffe9a3';
      for (let i = 0; i < 3; i++) {
        const aa = (f.animTime || 0) * 3 + i * 2.09;
        ctx.beginPath();
        ctx.arc(Math.cos(aa) * f.w * 0.28, -f.h * 0.72 + Math.sin(aa) * 9, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (f.isBoss && f.state === 'telegraph' && Math.floor(f.t * 4) % 2 === 0) ctx.globalAlpha = 0.6; // 蓄力闪烁从 0.33 秒一轮放慢到 0.5 秒，仍是明确的攻击预警但不再频闪
    if (f.isBoss && f.state === 'dying') ctx.globalAlpha = 1 - clamp((f.stateT || 0) / 1.65, 0, 1) * 0.35;
    drawSprite(ctx, 'fish:' + f.id, 0, 0, f.w, f.h, f.flip, f.animTime != null ? f.animTime : elapsed, 8);
    ctx.globalAlpha = 1;
    /* 鲨背常驻红瞄准点（#137，原作图02鱼背红点）：Boss 位 greatwhite 与野游鲨同挂常驻小红点；
     * Boss 蓄力提示仍走 windup/telegraph 分支，两者分开不混读。 */
    if (f.id === 'greatwhite' && (f.isBoss || f.patrolShark)) {
      ctx.fillStyle = '#e53935';
      ctx.beginPath();
      ctx.arc(-f.w * 0.05, -f.h * 0.42, SHARK_TARGET_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(-f.w * 0.05, -f.h * 0.42, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (f.flashT > 0) {
      ctx.globalAlpha = clamp(f.flashT / 0.45, 0, 1) * 0.75;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(0, 0, f.w * 0.42, f.h * 0.42, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (f.behavior === 'dash' && f.state === 'windup') {
      /* 鳃盖张开（第34条）：蓄力期在头部后侧画一道张开的鳃盖弧线，随蓄力进度张得更开。 */
      const gp = clamp((f.stateT || 0) / 0.5, 0, 1);
      ctx.strokeStyle = 'rgba(255,120,120,' + (0.4 + gp * 0.5).toFixed(2) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(headDir * f.w * 0.18, 0, f.h * (0.28 + gp * 0.18), headDir > 0 ? 2.4 : -0.7, headDir > 0 ? 3.9 : 0.7);
      ctx.stroke();
    }
    if (f.id === 'pufferfish' && inf > 0.35) {
      ctx.strokeStyle = 'rgba(255,233,163,' + inf.toFixed(2) + ')';
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const aa = i / 10 * Math.PI * 2 + f.t * 0.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(aa) * f.w * 0.3, Math.sin(aa) * f.h * 0.3);
        ctx.lineTo(Math.cos(aa) * f.w * 0.52, Math.sin(aa) * f.h * 0.52);
        ctx.stroke();
      }
    }
    if (f.netT > 0) {
      /* 罩网（第23条）：先由小胀大覆盖鱼身、再收紧并随扑腾微颤；网丝用椭圆+十字线近似。 */
      const np = clamp(1 - f.netT / 10, 0, 1);
      const rs = np < 0.15 ? 0.3 + (np / 0.15) * 0.9 : 1.2 - 0.25 * ((np - 0.15) / 0.85) + Math.sin(f.t * 5.4) * 0.035;
      ctx.strokeStyle = 'rgba(160,240,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, f.w * 0.55 * rs, f.h * 0.62 * rs, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-f.w * 0.55 * rs, 0); ctx.lineTo(f.w * 0.55 * rs, 0);
      ctx.moveTo(0, -f.h * 0.62 * rs); ctx.lineTo(0, f.h * 0.62 * rs);
      ctx.stroke();
    }
    if (f.id === 'lanternfish') {
      for (let i = 0; i < 5; i++) {
        const al2 = 0.3 + 0.7 * Math.max(0, Math.sin(f.t * 2.4 - i * 1.2));
        ctx.fillStyle = 'rgba(160,255,214,' + al2.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(-f.w * 0.3 + i * f.w * 0.15, f.h * 0.26, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (f.id === 'anglerfish') {
      const lx = headDir * f.w * 0.36, ly = -f.h * 0.52 + Math.sin(f.t * 1.32) * f.h * 0.08;
      ctx.strokeStyle = 'rgba(180,220,255,0.7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(headDir * f.w * 0.2, -f.h * 0.3); ctx.lineTo(lx, ly); ctx.stroke();
      const pulse = 0.55 + 0.3 * Math.sin(f.t * 1.8);
      const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, 20);
      lg.addColorStop(0, 'rgba(220,245,255,' + pulse.toFixed(2) + ')');
      lg.addColorStop(1, 'rgba(220,245,255,0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.arc(lx, ly, 20, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (f.asleep) {
      /* 麻醉倒计时（第24条）：头顶细条随 sleepT 见底，配合既有 💤 标记读出渐变状态。 */
      const bw2 = 44, ratio = clamp((f.sleepT || 0) / 10, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(f.x - bw2 / 2, f.y - f.h / 2 - 22, bw2, 5);
      ctx.fillStyle = '#9fe8ff';
      ctx.fillRect(f.x - bw2 / 2, f.y - f.h / 2 - 22, bw2 * ratio, 5);
    }
  }

  /* drawGhosts — 捕获飞包影与死亡翻肚影（第38/50条）与无人机卷吸影（第25条）。 */
  function drawGhosts(ctx: CanvasRenderingContext2D): void {
    for (const g of capGhosts) {
      const prog = clamp(g.t / g.dur, 0, 1);
      const ease = prog * prog * (3 - 2 * prog);
      let gx = g.ox, gy = g.oy, sc = 1, rot = 0, alpha = 1;
      if (g.kind === 'bag' && player) {
        gx = g.ox + (player.x + 26 - g.ox) * ease;
        gy = g.oy + (player.y - 6 - g.oy) * ease - Math.sin(prog * Math.PI) * 42;
        sc = 1 - prog * 0.82; rot = prog * Math.PI * 2;
      } else if (g.kind === 'drone') {
        gy = g.oy - prog * 260; sc = 1 - prog * 0.55; rot = prog * Math.PI * 1.5;
      } else if (g.kind === 'corpse') {
        gx = g.ox + prog * 16; gy = g.oy - prog * 26 + Math.sin(g.t * 1.8) * 3;
        rot = ease * Math.PI; alpha = 1 - prog * 0.55;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(gx, gy);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      drawSprite(ctx, 'fish:' + g.id, 0, 0, g.w, g.h, prog > 0.5, elapsed, 8);
      ctx.restore();
    }
  }

  /* drawFxLayer — 涟漪/近战弧光/枪口火光/火花（第2/21/22/30条），队列由 updateFx 推进。 */
  function drawFxLayer(ctx: CanvasRenderingContext2D): void {
    for (const r of ripples) {
      const prog = clamp(r.t / r.dur, 0, 1);
      ctx.globalAlpha = (1 - prog) * 0.7;
      ctx.strokeStyle = '#dff6ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, Math.max(1, r.maxR * prog), Math.max(1, r.maxR * prog * 0.32), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const m of meleeArcs) {
      const prog = clamp(m.t / 0.45, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - prog) * 0.9;
      ctx.translate(m.x, m.y);
      ctx.rotate(m.a);
      ctx.strokeStyle = '#bff1ff'; ctx.lineWidth = 11;
      ctx.beginPath(); ctx.arc(0, 0, 76, -0.95, 0.95); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 76, -0.7, 0.7); ctx.stroke();
      ctx.restore();
    }
    for (const m of muzzleFx) {
      const prog = clamp(m.t / 0.27, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - prog);
      ctx.translate(m.x, m.y);
      ctx.rotate(m.a);
      if (m.kind === 'gun') {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const rr2 = i % 2 === 0 ? 30 * (1 - prog * 0.4) : 13;
          const aa2 = i / 8 * Math.PI * 2;
          if (i === 0) ctx.moveTo(Math.cos(aa2) * rr2, Math.sin(aa2) * rr2);
          else ctx.lineTo(Math.cos(aa2) * rr2, Math.sin(aa2) * rr2);
        }
        ctx.closePath(); ctx.fill();
      } else {
        ctx.strokeStyle = '#bfe9ff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 7 + prog * 9, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    for (const sm of sparkFx) {
      const prog = clamp(sm.t / 0.5, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - prog) * 0.9;
      ctx.translate(sm.x, sm.y);
      ctx.rotate(sm.a + Math.PI);
      ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(16 + prog * 8, i * 9);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /* drawForeground — 前景/礁层（潜水重做）：海底礁石随沙线错落、逐件服从深度带——
   * 浅海珊瑚礁（鹿角/脑/桌珊瑚、海葵、海绵）与宽叶海带；中海沉船带海扇与岩柱；
   * 深海发光珊瑚、发光藻、管虫与石像，全部低照度染深且发光件豁免。此前海草用
   * Canvas 线条手画的假海带与手绘鲸落/沉船剪影已删除（形态统一走 reef_* 独立模型），
   * 热泉裂口也不再手画椭圆裂口——气泡柱生成口径（updateFx 三处裂口）不变，裂口由
   * vent 独立模型本体与底座表达。绘制走 deps.model.modelFrame：脚底锚点在 (x,y)，
   * 帧相位逐件错峰；取不到模型帧时不画占位怪块（老 SVG 也没有 reef_*，宁缺勿丑）。 */
  function drawForeground(ctx: CanvasRenderingContext2D, field: ReefInstance[] = reefField): void {
    if (!deps.model || !deps.model.modelFrame) return;
    const swayNow = animT;
    for (const inst of field) {
      // 可见窗剔除：只画相机横向 ±220px 与纵向 ±240px 内的实例
      if (inst.x < camera.x - 220 || inst.x > camera.x + W + 220) continue;
      if (inst.y < camera.y - 240 || inst.y > camera.y + H + 240) continue;
      const phase = (inst.phase + swayNow / 12) % 1;
      let cv: HTMLCanvasElement | null = null;
      const modelKey = inst.kind === 'slopeTerrace' ? 'scene:reef_slope_terrace'
        : inst.kind === 'slopeForeground' ? 'scene:reef_slope_foreground'
        : inst.kind === 'slopeColumn' ? 'scene:reef_slope_column'
        : 'scene:reef_' + inst.kind;
      try { cv = deps.model.modelFrame(modelKey, inst.w, inst.h, phase); } catch (e) { cv = null; }
      if (!cv) continue;
      const dx = Math.round(inst.x - inst.w / 2);
      const sink = inst.platformTop === false ? Math.round(inst.h * 0.42) : 0;
      const dy = Math.round(inst.y - inst.h + sink);
      ctx.save();
      if (inst.kind === 'fan' || inst.kind === 'anemone' || inst.kind === 'tubesponge' || inst.kind === 'kelp' || inst.kind === 'seagrass' || inst.kind === 'broadleaf' || inst.kind === 'tubeworms' || inst.kind === 'glowalgae' || inst.kind === 'glowcoral') {
        // 摇摆系物种才加水流微倾，与模型内摆动叠加成两层律动（幅度 ≤0.03rad 不脱位）
        const tilt = Math.sin(swayNow * 0.7 + inst.seed) * 0.03 + currentAt(inst.y) * 0.0004;
        ctx.translate(Math.round(inst.x), Math.round(inst.y));
        ctx.rotate(tilt);
        ctx.translate(-Math.round(inst.x), -Math.round(inst.y));
      }
      if (inst.depthShade > 0.02 && inst.kind !== 'glowcoral' && inst.kind !== 'glowalgae') {
        ctx.filter = 'brightness(' + (1 - inst.depthShade * 0.45).toFixed(2) + ') saturate(' + (1 - inst.depthShade * 0.3).toFixed(2) + ')';
      }
      let drewPx = false;
      if (inst.flip) {
        ctx.save();
        ctx.translate(dx + inst.w, dy);
        ctx.scale(-1, 1);
        drewPx = !!(deps.model.drawPixelated && deps.model.drawPixelated(ctx, cv, 0, 0, cv.width, cv.height, 0, 0, inst.w, inst.h));
        if (!drewPx) ctx.drawImage(cv, 0, 0, inst.w, inst.h);
        ctx.restore();
      } else {
        drewPx = !!(deps.model.drawPixelated && deps.model.drawPixelated(ctx, cv, 0, 0, cv.width, cv.height, dx, dy, inst.w, inst.h));
        if (!drewPx) ctx.drawImage(cv, dx, dy, inst.w, inst.h);
      }
      ctx.restore();
    }
  }

  /* drawZoneBanner — 区域横幅（第53条的横幅部分）：深度带切换时在顶部滑入停留淡出。 */
  function drawZoneBanner(ctx: CanvasRenderingContext2D): void {
    if (!zoneBanner.text || zoneBanner.t <= 0) return;
    const age = 3.2 - zoneBanner.t;
    const fadeIn = clamp(age / 0.45, 0, 1);
    const fadeOut = clamp(zoneBanner.t / 0.6, 0, 1);
    const alpha = Math.min(fadeIn, fadeOut);
    const slide = (1 - fadeIn) * -54;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = 'bold 25px sans-serif';
    const tw = ctx.measureText(zoneBanner.text).width + 44;
    const bx3 = W / 2 - tw / 2, by3 = 136 + slide;
    ctx.fillStyle = 'rgba(4,26,44,0.62)';
    roundRect(ctx, bx3, by3, tw, 42, 21);
    ctx.fill();
    ctx.fillStyle = '#bfe9ff';
    ctx.textAlign = 'center';
    ctx.fillText(zoneBanner.text, W / 2, by3 + 30);
    ctx.textAlign = 'left';
    ctx.restore();
  }

  /* drawPhotoFx — 拍照闪光与相纸预览（第26条）：闪光白幕 + 右下角相纸（鱼类小影），由 takePhoto 触发。 */
  /* 时序登记（#382）：闪光白幕在 render 末段、深蓝雾与手电锥之后同帧叠印，
   * 闪光瞬间锥光被白幕盖住属预期（相机快门帧）；锥/雾时序不因此改动，登记待办合帧核对。 */
  function drawPhotoFx(ctx: CanvasRenderingContext2D): void {
    if (photoFlashT > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + (photoFlashT / 0.45 * 0.8).toFixed(2) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (photoPreview) {
      const pw = 124, ph = 96, px5 = W - pw - 18, py5 = H - ph - 18;
      ctx.fillStyle = 'rgba(250,248,240,0.95)';
      ctx.fillRect(px5, py5, pw, ph);
      ctx.strokeStyle = 'rgba(20,40,60,0.6)'; ctx.lineWidth = 2;
      ctx.strokeRect(px5, py5, pw, ph);
      if (photoPreview.id) {
        drawSprite(ctx, 'fish:' + photoPreview.id, px5 + pw / 2, py5 + ph / 2 - 4, 88, 54, false, elapsed, 8);
      } else {
        ctx.fillStyle = '#336';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('演示拍摄点', px5 + pw / 2, py5 + ph / 2 + 4);
        ctx.textAlign = 'left';
      }
    }
  }

  /* ================= 渲染 ================= */

  function render(ctx: CanvasRenderingContext2D): void {
    if (!player) return;
    /* render 侧真实秒时钟：用 performance.now 差分累积（与 update 的 dt 同口径求和），
     * 供 finish 后 update 停摆时的出水收尾推进，不再用帧计数 /45。 */
    const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
    if (lastRenderMs > 0 && nowMs > lastRenderMs) renderClock += Math.min(0.1, (nowMs - lastRenderMs) / 1000);
    lastRenderMs = nowMs;
    const depth = depthOf(player.y);
    const zone = zoneAtDepth(depth);

    ctx.save();
    if (shakeT > 0) {
      ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
    }

    /* --- 背景：按深度带选图，边界 60m 内交叉淡化 --- */
    drawBackground(ctx, zone, depth);

    /* --- 世界层（相机偏移） --- */
    ctx.save();
    ctx.translate(-camera.x, -camera.y);

    // 世界礁塔层：每块石头按 kind 分工拼装。参考原图01/02/07，石台不是浮空灰盒，而是：
    // 1) 顶部先画厚沙面，沙面带前缘与可见厚度，珊瑚坐沙面，宝箱与金碎片坐沙面；
    // 2) 沙面下拆 2-4 层错缝石层，每层横向错位、颜色渐暗，层与层之间留深缝；
    // 3) tower/step 的层数按 depth 增减，ledge 最多 2 层薄板，step 1-2 层，tower 3-4 层；
    // 4) 底部收成倒梯台脚，不拉直成矩形底边，塔与塔之间仍留真实水道间隙。
    // 模型帧只作石面纹理来源时必须按单层尺寸取帧并落在对应层内；取不到帧时仍用分层色面兜底，避免整块灰板。
    {
      const vx0 = Math.max(0, camera.x - 40);
      const vx1 = Math.min(WORLD_W, camera.x + W + 40);
      // 后景塔群：用真实模型帧画塔身轮廓，只负责纵深，不设碰撞。层位固定在世界坐标，
      // 但横向用 0.72、纵向用 0.82 视差换算，让它随相机滑动但慢于近景石台。
      // 每座只画台顶沙面、上/下两层石身和底脚；颜色由 fog 混水色，越深越蓝、透明度越低。
      {
        const bgDepth = depthOf(player.y);
        const bgFog = clamp(bgDepth / 950, 0, 1);
        const bgTowers: Array<[number, number, number, number, number]> = [
          // [cx, ty, w, depth, miniCount]
          [430, 230, 330, 260, 4], [1040, 170, 360, 300, 5], [1680, 250, 390, 340, 5],
          [2380, 210, 340, 310, 4], [3060, 280, 380, 360, 5], [3650, 190, 320, 300, 4],
        ];
        const bgParX = 0.72, bgParY = 0.82;
        for (let bi = 0; bi < bgTowers.length; bi++) {
          const [bcx, bty, bw2, bdepth, miniCount] = bgTowers[bi];
          const bx = bcx + camera.x * (1 - bgParX);
          const by = bty + camera.y * (1 - bgParY);
          if (bx + bw2 < vx0 - 120 || bx - bw2 > vx1 + 120 || by + bdepth < camera.y - 120 || by > camera.y + H + 160) continue;
          const left2 = bx - bw2 / 2, right2 = bx + bw2 / 2;
          const fogA2 = 0.26 - bgFog * 0.08;
          ctx.save();
          ctx.globalAlpha = fogA2;
          // 远景石身打底：蓝灰梯形，只给轮廓，不抢近景实色。
          ctx.beginPath();
          ctx.moveTo(left2, by + 16);
          ctx.lineTo(right2, by + 16);
          ctx.lineTo(right2 - bw2 * 0.12, by + bdepth);
          ctx.lineTo(left2 + bw2 * 0.18, by + bdepth);
          ctx.closePath();
          ctx.fillStyle = 'rgb(' + Math.round(38 + (12 - 38) * bgFog) + ',' + Math.round(96 + (38 - 96) * bgFog) + ',' + Math.round(126 + (62 - 126) * bgFog) + ')';
          ctx.fill();
          // 远景台顶只留一条很薄的亮带，不画内部横格，避免远处再出现抽屉层。
          ctx.beginPath();
          ctx.rect(left2 - 3, by, bw2 + 6, 10);
          ctx.fillStyle = 'rgb(' + Math.round(224 + (152 - 224) * bgFog) + ',' + Math.round(214 + (142 - 214) * bgFog) + ',' + Math.round(186 + (106 - 186) * bgFog) + ')';
          ctx.fill();
          // 远景只画两条淡石缝，靠雾色分层，不再叠小矩形。
          ctx.fillStyle = 'rgba(10,40,62,0.20)';
          ctx.fillRect(left2 + bw2 * 0.12, by + bdepth * 0.38, bw2 * 0.52, 5);
          ctx.fillRect(left2 + bw2 * 0.28, by + bdepth * 0.66, bw2 * 0.44, 5);
          ctx.restore();
          void miniCount;
        }
      }
      for (let pfi = 0; pfi < PLATFORMS.length; pfi++) {
        const pf = PLATFORMS[pfi];
        const l = pf.cx - pf.w / 2, r = pf.cx + pf.w / 2;
        if (r < vx0 || l > vx1) continue;
        const cl = l, cr = r;
        const pfFog = clamp((pf.ty - SURFACE_Y) / (WORLD_H - SURFACE_Y), 0, 1);
        const topY = pf.ty;
        const botY = pf.ty + pf.depth;
        // 视觉石身下探：碰撞仍只认 ty+depth 的浅带，绘制把塔身向下接长到至少 180px，
        // 这样石台不再像浮在水里的梯形板，而像从下方礁体里长出来的台面。
        // ledge 是桥板，底边就是通道口，保持原底不接长，否则会把桥洞堵死。
        const visBotY = pf.kind === 'ledge' ? botY : Math.max(botY, pf.ty + 180);
        const inset = Math.min(90, Math.max(24, pf.w * 0.18));
        const capThick = pf.kind === 'ledge' ? 16 : 22;
        const capCol = 'rgb(' + (238 + Math.round((154 - 238) * pfFog)) + ',' + (228 + Math.round((142 - 228) * pfFog)) + ',' + (196 + Math.round((108 - 196) * pfFog)) + ')';
        const capEdgeCol = 'rgb(' + (206 + Math.round((132 - 206) * pfFog)) + ',' + (188 + Math.round((116 - 188) * pfFog)) + ',' + (152 + Math.round((88 - 152) * pfFog)) + ')';
        // 石层拆分：tower 读 4 层、step 读 2 层、ledge 读 2 层薄板。层高下限保证浅塔也不会只剩一块灰板。
        const rawLayers = pf.kind === 'tower' ? Math.round(pf.depth / 70) : pf.kind === 'step' ? 2 : 2;
        const layerCount = Math.max(2, Math.min(4, rawLayers));
        const bodyTop = topY + capThick;
        const bodyH = Math.max(34, visBotY - bodyTop);
        const layerH = bodyH / layerCount;
        // 1) 石身轮廓打底：每层分别收脚，整塔不是一个等宽矩形。
        for (let li = 0; li < layerCount; li++) {
          const ly0 = bodyTop + li * layerH;
          const ly1 = li === layerCount - 1 ? visBotY : ly0 + layerH;
          const t0 = li / layerCount, t1 = (li + 1) / layerCount;
          const lx0 = cl + inset * (0.10 + t0 * 0.10) + (li % 2 ? -10 : 8);
          const lx1 = cr - inset * (0.04 + t0 * 0.08) + (li % 2 ? 8 : -12);
          const rx1 = cr - inset * (0.12 + t1 * 0.16) + (li % 2 ? -8 : 10);
          const rx0 = cl + inset * (0.28 + t1 * 0.10) + (li % 2 ? 10 : -8);
          const shadeK = 1 - li * 0.10 - pfFog * 0.22;
          const baseR = Math.round(102 * shadeK), baseG = Math.round(142 * shadeK), baseB = Math.round(156 * shadeK);
          ctx.beginPath();
          ctx.moveTo(Math.max(cl, lx0), ly0);
          ctx.lineTo(Math.min(cr, lx1), ly0);
          ctx.lineTo(Math.max(cl, rx1), ly1);
          ctx.lineTo(Math.min(cr, rx0), ly1);
          ctx.closePath();
          ctx.fillStyle = 'rgb(' + baseR + ',' + baseG + ',' + baseB + ')';
          ctx.fill();
          ctx.strokeStyle = 'rgba(8,30,46,0.42)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          // 左侧压暗只占本层左半，右侧留亮面，避免整面被一块阴影吞掉。
          ctx.beginPath();
          ctx.moveTo(Math.max(cl, lx0), ly0);
          ctx.lineTo(Math.max(cl, lx0) + (Math.min(cr, lx1) - Math.max(cl, lx0)) * 0.34, ly0);
          ctx.lineTo(Math.max(cl, rx0) + (Math.min(cr, rx1) - Math.max(cl, rx0)) * 0.28, ly1);
          ctx.lineTo(Math.max(cl, rx0), ly1);
          ctx.closePath();
          ctx.fillStyle = 'rgba(10,28,42,' + (0.15 + pfFog * 0.12 + li * 0.02).toFixed(2) + ')';
          ctx.fill();
        }
        // 2) 石面：整层只铺一块多边形石面（不再逐块小矩形），只画层内横向的石缝与竖深线。
        //    石缝是贴在多边形内部的暗线，不另起一块小石面，所以塔身不会碎成抽屉格。
        for (let li = 0; li < layerCount; li++) {
          const ly0 = bodyTop + li * layerH;
          const ly1 = li === layerCount - 1 ? visBotY : ly0 + layerH;
          const t0 = li / layerCount, t1 = (li + 1) / layerCount;
          const lx0 = Math.max(cl, cl + inset * (0.10 + t0 * 0.10) + (li % 2 ? -10 : 8));
          const lx1 = Math.min(cr, cr - inset * (0.04 + t0 * 0.08) + (li % 2 ? 8 : -12));
          const rx1 = Math.max(cl, cr - inset * (0.12 + t1 * 0.16) + (li % 2 ? -8 : 10));
          const rx0 = Math.min(cr, cl + inset * (0.28 + t1 * 0.10) + (li % 2 ? 10 : -8));
          const layerW = Math.max(60, lx1 - lx0);
          const rTop = Math.round(84 * (1 - li * 0.06 - pfFog * 0.16));
          const gTop = Math.round(122 * (1 - li * 0.06 - pfFog * 0.16));
          const bTop = Math.round(138 * (1 - li * 0.06 - pfFog * 0.16));
          const rBot = Math.round(rTop * 0.72), gBot = Math.round(gTop * 0.72), bBot = Math.round(bTop * 0.74);
          const lg = ctx.createLinearGradient(0, ly0, 0, ly1);
          lg.addColorStop(0, 'rgb(' + rTop + ',' + gTop + ',' + bTop + ')');
          lg.addColorStop(1, 'rgb(' + rBot + ',' + gBot + ',' + bBot + ')');
          ctx.beginPath();
          ctx.moveTo(lx0, ly0);
          ctx.lineTo(lx1, ly0);
          ctx.lineTo(rx1, ly1);
          ctx.lineTo(rx0, ly1);
          ctx.closePath();
          ctx.fillStyle = lg;
          ctx.fill();
          // 上沿亮边（沙面下第一道光）只画在本层顶部 4px，读出石台的向光面与背光面是两回事。
          ctx.fillStyle = 'rgba(255,250,230,' + (0.22 - pfFog * 0.08 - li * 0.03).toFixed(2) + ')';
          ctx.fillRect(lx0, ly0, lx1 - lx0, 4);
          ctx.strokeStyle = 'rgba(6,26,40,0.35)';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          // 层内竖深线：2-3 条短暗线，只画到层高 60%，不贯穿整层，避免再次读成格子。
          const seamN = layerW < 200 ? 2 : 3;
          ctx.strokeStyle = 'rgba(8,30,46,' + (0.26 + pfFog * 0.08).toFixed(2) + ')';
          ctx.lineWidth = 2;
          for (let si = 1; si < seamN; si++) {
            const sxS = lx0 + (layerW * si) / seamN + (((pfi * 37 + li * 17 + si * 91) % 23) - 11);
            const topOff = 0;
            ctx.beginPath();
            ctx.moveTo(sxS, ly0 + topOff + 6);
            ctx.lineTo(sxS - 5, ly0 + (ly1 - ly0) * 0.62);
            ctx.stroke();
          }
          // 左侧体积暗面只压本层左 30%，右侧留亮，避免整层一侧被吞黑。
          ctx.beginPath();
          ctx.moveTo(lx0, ly0);
          ctx.lineTo(lx0 + layerW * 0.30, ly0);
          ctx.lineTo(rx0 + (rx1 - rx0) * 0.24, ly1);
          ctx.lineTo(rx0, ly1);
          ctx.closePath();
          ctx.fillStyle = 'rgba(10,28,44,' + (0.10 + pfFog * 0.10).toFixed(2) + ')';
          ctx.fill();
        }
        // 5) 沙面：先画厚沙带，再画前缘亮边，最后叠沙纹切片。沙面厚度要看得见，珊瑚才有地方坐。
        ctx.beginPath();
        ctx.rect(cl, topY, cr - cl, capThick);
        ctx.fillStyle = capCol;
        ctx.fill();
        ctx.fillStyle = capEdgeCol;
        ctx.fillRect(cl, topY + capThick - 5, cr - cl, 5);
        ctx.fillStyle = 'rgba(255,248,220,0.55)';
        ctx.fillRect(cl, topY, cr - cl, 3);
        if (deps.model && deps.model.modelFrame) {
          try {
            const scv = deps.model.modelFrame('scene:reef_slope_surface', 640, 360, pfi * 0.37);
            if (scv) {
              ctx.save();
              ctx.beginPath();
              ctx.rect(cl, topY, cr - cl, capThick);
              ctx.clip();
              ctx.globalAlpha = 0.55;
              const drewPx2 = !!(deps.model.drawPixelated && deps.model.drawPixelated(ctx, scv, 0, 0, scv.width, scv.height, cl, topY, cr - cl, capThick));
              if (!drewPx2) ctx.drawImage(scv, cl, topY, cr - cl, capThick);
              ctx.restore();
            }
          } catch { /* 取帧失败保留实色沙面 */ }
        }
      }
      // 浅坑与卷轴（#139/#140）：发光方形浅坑贴台面（PIT_ROLL_X 踏面顶），坑沿亮边加内光源，
      // 坑内黄卷轴随呼吸发光；与金碎片同组暖色跳点（#145）。交互物本体见下方 collectSpread 判定。
      {
        const pitY = platformTopAt(PIT_ROLL_X);
        if (!isFinite(pitY)) { /* 坑位无台则不画（表改错时坑消失但不崩） */ } else
        if (PIT_ROLL_X > vx0 - 260 && PIT_ROLL_X < vx1 + 260) {
          const breathe = 0.72 + Math.sin(elapsed * 2.1) * 0.28;
          ctx.save();
          ctx.fillStyle = 'rgba(20,16,8,0.55)';
          ctx.fillRect(PIT_ROLL_X - 52, pitY - 8, 104, 10);
          ctx.strokeStyle = 'rgba(255,207,92,' + (0.35 + breathe * 0.45).toFixed(2) + ')';
          ctx.lineWidth = 2;
          ctx.strokeRect(PIT_ROLL_X - 52, pitY - 8, 104, 10);
          const scG2 = ctx.createRadialGradient(PIT_ROLL_X, pitY - 6, 2, PIT_ROLL_X, pitY - 6, 86);
          scG2.addColorStop(0, 'rgba(255,230,150,' + (0.3 * breathe).toFixed(2) + ')');
          scG2.addColorStop(1, 'rgba(255,230,150,0)');
          ctx.fillStyle = scG2;
          ctx.fillRect(PIT_ROLL_X - 86, pitY - 92, 172, 100);
          // 卷轴本体：黄卷方形物（程序化色块，不引用未登记资产键）
          ctx.fillStyle = '#ffd84d';
          ctx.fillRect(PIT_ROLL_X - 11, pitY - 20, 22, 12);
          ctx.fillStyle = '#c9a227';
          ctx.fillRect(PIT_ROLL_X - 11, pitY - 20, 22, 3);
          ctx.fillRect(PIT_ROLL_X - 2, pitY - 20, 4, 12);
          ctx.restore();
        }
        // 金碎片（#145）：暖色小点散在各自石块台面，与浅坑同组引导视线；拾取判定在 collectSpread。
        for (const gx3 of GOLD_SHARD_XS) {
          if (gx3 < vx0 - 40 || gx3 > vx1 + 40) continue;
          const gTop3 = platformTopAt(gx3);
          if (!isFinite(gTop3)) continue;
          const gy3 = gTop3 - 10 + Math.sin(elapsed * 1.7 + gx3 * 0.01) * 2;
          ctx.save();
          ctx.fillStyle = 'rgba(255,216,77,0.9)';
          ctx.beginPath();
          ctx.moveTo(gx3, gy3 - 8);
          ctx.lineTo(gx3 + 7, gy3);
          ctx.lineTo(gx3, gy3 + 8);
          ctx.lineTo(gx3 - 7, gy3);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      // 台面下美化层：贴每块平台崖壁的礁物（脚点落在平台台面下带），在平台块之后、薄沙带位置绘制，
      // 这样礁物看起来是嵌在崖壁剖面里的；取不到模型帧时 drawForeground 自动跳过。
      drawForeground(ctx, slopeField);
    }

    /* 礁层（reefField）：坡面上的普通礁物画在鱼与玩家之前——它们在海底平面上，
     * 玩家/鱼在它们前面游过（与玩家贴坡同平面时以前景层 foreField 分前后）。
     * 旧版整层画在最后，所有鱼和玩家无论游到哪都被礁盖住。 */
    drawForeground(ctx);

    /* 鱼群剪影层（#150）：画在世界层之前（远景残影），只画轮廓不挂武器标记；
     * 浅带 alpha 高、深带低，与按带密度同向（浅密深疏由生成数决定，此处只控单体透明度）。 */
    for (const s of silhouettes) {
      if (s.x < camera.x - 80 || s.x > camera.x + W + 80 || s.y < camera.y - 80 || s.y > camera.y + H + 80) continue;
      const sa = s.depth === 'shallow' ? 0.32 : (s.depth === 'mid' ? 0.22 : 0.14);
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.translate(Math.round(s.x), Math.round(s.y + Math.sin(elapsed * 0.9 + s.ph) * 3));
      if (s.vx > 0) ctx.scale(-1, 1);
      ctx.fillStyle = '#0e2c42';
      ctx.beginPath();
      ctx.ellipse(0, 0, s.w / 2, s.w * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-s.w / 2, 0);
      ctx.lineTo(-s.w / 2 - s.w * 0.28, -s.w * 0.16);
      ctx.lineTo(-s.w / 2 - s.w * 0.28, s.w * 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 水面与船
    drawSurface(ctx);

    /* 海洋雪远层（第54条）：layer<0.7 的远雪在鱼与玩家之前（背景水体中的微粒）；
     * 近层（>=0.7）改在玩家之后画（镜头前的漂浮粒），旧版所有层都在玩家之前，
     * 近雪的遮挡关系不成立。坐标由 updateFx 绕相机环绕，层值只决定透明度与先后。 */
    drawSnowLayer(ctx, 0.7, false);

    // 鱼（本体变换与物种表现全部在 drawFish；第31-49条）
    for (const f of fishes) {
      drawFish(ctx, f);
      /* 昏睡标记：鱼群里只有这一条能活捉，头顶 💤 让玩家能找到它 */
      if (f.asleep) {
        ctx.font = '20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('💤', f.x, f.y - f.h / 2 - 8);
        ctx.textAlign = 'left';
      }
      // Boss 血条
      if (f.isBoss) drawBossBar(ctx, f);
    }
    // 宝箱（第57/58条）：未开脉冲呼吸光圈提示可交互；已开的箱保留在场并做盖弹跳沉降。
    for (const c of chests) {
      if (c.opened) {
        const settle = clamp((c.openT || 0) / 0.75, 0, 1);
        const lidSkip = -Math.sin(settle * Math.PI) * 5;
        ctx.globalAlpha = 0.9;
        drawSprite(ctx, 'ui:icon_chest', c.x, c.y + lidSkip + 3, 56, 56, false, elapsed, 8);
        ctx.globalAlpha = 1;
        continue;
      }
      const distToChest = Math.hypot(player.x - c.x, player.y - c.y);
      /* 小框（#141，图07 箱盖半开上方带箭头小框，只比箱宽一点、靠近才现）：
       * 远离 (>=260) 只留极微光呼吸环；靠近时在箱上方挂小框加下箭头，随距离渐入。
       * 框宽比箱体(56) 略宽取 72（演示校准，原作只登记「只比箱宽一点」）。 */
      const nearK = clamp(1 - (distToChest - 120) / 140, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(c.t * 1.8);
      if (nearK <= 0.02) {
        ctx.strokeStyle = 'rgba(255,207,92,' + (0.06 + pulse * 0.05).toFixed(2) + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + 4, 26, 9, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.globalAlpha = nearK;
        const bw4 = 72, bh4 = 26, bx4 = c.x - bw4 / 2, by4 = c.y - 58 + Math.sin(c.t * 2.2) * 2;
        ctx.fillStyle = 'rgba(242,238,220,0.95)';
        ctx.beginPath();
        ctx.moveTo(bx4 + 6, by4);
        ctx.lineTo(bx4 + bw4 - 6, by4);
        ctx.lineTo(bx4 + bw4, by4 + 6);
        ctx.lineTo(bx4 + bw4, by4 + bh4 - 6);
        ctx.lineTo(bx4 + bw4 - 6, by4 + bh4);
        ctx.lineTo(bx4 + 6, by4 + bh4);
        ctx.lineTo(bx4, by4 + bh4 - 6);
        ctx.lineTo(bx4, by4 + 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#5a4632';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#5a4632';
        ctx.beginPath();
        ctx.moveTo(c.x - 7, by4 + bh4);
        ctx.lineTo(c.x + 7, by4 + bh4);
        ctx.lineTo(c.x, by4 + bh4 + 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      const bob = Math.sin(c.t * 1.2) * 3;
      drawSprite(ctx, 'ui:icon_chest', c.x, c.y + bob, 56, 56, false, elapsed, 8);
    }
    /* 宝箱光柱（第57条，演示演出 #386）：开启后 1.9s 金色光柱冲天 + 奖励粒子（粒子在 openChest 生成）；
     * 1.9s 为自创开箱演出时长，无原作帧据，原作开箱反馈以武器拾取口径为准（见 #143）。 */
    for (const b3 of chestBeams) {
      const prog = clamp(b3.t / 1.9, 0, 1);
      const gradB = ctx.createLinearGradient(0, b3.y - 150, 0, b3.y);
      gradB.addColorStop(0, 'rgba(255,207,92,0)');
      gradB.addColorStop(1, 'rgba(255,207,92,' + ((1 - prog) * 0.5).toFixed(2) + ')');
      ctx.fillStyle = gradB;
      ctx.fillRect(b3.x - 19, b3.y - 150, 38, 150);
    }

    /* 宝箱挪到鱼之后画：中层鱼游过宝箱区域时被宝箱挡住（宝箱立在海底平面上），
     * 旧版画在鱼之前，鱼会压上宝箱正面。玩家仍在其后画，贴底游过时从宝箱前掠过。 */
    drawGhosts(ctx);

    // 鱼叉（第19/22条）：枪械曳光更长更亮；每发发射物身后拖一条绳索曲线，
    // 绳的垂度随与玩家的距离变化，飞行中带微颤——绳画在发射物之下、玩家之上。
    for (const hp of harpoons) {
      const hx2 = player.x + player.facing * 16, hy2 = player.y + 8;
      const mx2 = (hx2 + hp.x) / 2, my2 = (hy2 + hp.y) / 2;
      const ddx = hp.x - hx2, ddy = hp.y - hy2;
      const dlen = Math.hypot(ddx, ddy) || 1;
      const slack = clamp(1 - dlen / 760, 0.12, 1);
      const tremble = Math.sin(animT * 10.8 + hp.t * 15.6) * (2 + slack * 3);
      ctx.strokeStyle = 'rgba(232,224,196,0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(hx2, hy2);
      ctx.quadraticCurveTo(mx2 - ddy / dlen * tremble, my2 + slack * 11 + ddx / dlen * tremble, hp.x, hp.y);
      ctx.stroke();
    }
    /* 命中拉扯绳（第19条后半/第20条）：绳索期内画绷直且高频震颤的 taut 绳，
     * 与飞行中的松垂绳形成「命中绷直」的明确读法；拖拽位移在 update 中结算。 */
    if (ropeState && ropeState.fish && !ropeState.fish.dead) {
      const rf2 = ropeState.fish;
      const hx3 = player.x + player.facing * 16, hy3 = player.y + 8;
      const ddx3 = rf2.x - hx3, ddy3 = rf2.y - hy3;
      const dl3 = Math.hypot(ddx3, ddy3) || 1;
      const tr3 = Math.sin(animT * 18) * 2.6; // 绷紧绳颤 ω=18，在 12–19 的瞬时反馈区间内（原 26 偏高频）
      ctx.strokeStyle = 'rgba(255,217,160,0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(hx3, hy3);
      ctx.quadraticCurveTo((hx3 + rf2.x) / 2 - ddy3 / dl3 * tr3, (hy3 + rf2.y) / 2 + ddx3 / dl3 * tr3, rf2.x, rf2.y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 4;
    for (const hp of harpoons) {
      const a = Math.atan2(hp.vy, hp.vx);
      const tail = hp.type === 'gun' ? 30 : 18;
      const nose = hp.type === 'gun' ? 20 : 10;
      ctx.beginPath();
      ctx.moveTo(hp.x - Math.cos(a) * tail, hp.y - Math.sin(a) * tail);
      ctx.lineTo(hp.x + Math.cos(a) * nose, hp.y + Math.sin(a) * nose);
      ctx.stroke();
    }

    // 玩家（受伤闪烁）
    /* 戴夫源图（dave_diving 240x192，网格 120x96）头朝左、鱼叉在左（见 ASSETS.md 角色说明），
     * 所以向右（facing>0）时才镜像。旧写法 facing<0 把极性写反了：
     * 按右键向右游时戴夫头朝左（倒着游），现纠正为 facing>0。
     * 导出放大到 240x192（网格 120x96，原 60x48），游戏仍按 120x96 逻辑尺寸绘制并缩小采样，
     * 消除原 60x48 网格的糊团；逻辑尺寸不变，所以玩法、碰撞与鱼体比例都不变。 */
    drawPlayer(ctx);
    drawSurfaceWave(ctx);
    drawSnowLayer(ctx, 0.7, true);
    drawFxLayer(ctx);
    // 世界前景岩层：在玩家之后绘制，所以前景岩会从镜头前掠过、短暂遮住玩家一角——
    // 这是原作贴礁壁游的纵深信号；取不到模型整层跳过。

    // 粒子
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 气泡
    ctx.strokeStyle = 'rgba(200,235,255,0.5)';
    ctx.lineWidth = 1.5;
    for (const b of bubbles) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    drawForeground(ctx, foreField);
    ctx.restore(); // 世界层结束

    /* 单层蓝雾（#25）：原作深度靠蓝通道变淡，不靠全屏压暗——远景留蓝剪影、近景台地才有细节。
     * 故只保留一层随深度加深的蓝雾（上限 0.45 而非旧黑幕 0.93×0.55），深海远景台地仍可读出剪影而非被压没；
     * 旧第二层径向黑幕与整体压暗 0.55 已删（与 #214 低氧暗角退役同口径：告急只走 WARNING 横幅）。
     * 手电光锥（#394，演示校准参数）仍在雾上以 screen 补亮：锥半角 0.46rad、半径 lightRadius×1.4 为手调值，无原作帧据。 */
    {
      const fogA = clamp(depth / 950, 0, 1) * 0.45;
      if (fogA > 0.02) {
        const fg = ctx.createLinearGradient(0, 0, 0, H);
        // 蓝通道雾（非黑）：顶部略浅、底部略深，远景岩体随雾变淡变蓝而非变黑。
        fg.addColorStop(0, 'rgba(24,86,128,' + (fogA * 0.7).toFixed(3) + ')');
        fg.addColorStop(1, 'rgba(14,58,94,' + fogA.toFixed(3) + ')');
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, W, H);
      }
      const darkK = clamp((depth - 480) / 320, 0, 1) - derived().lightPower;
      if (darkK > 0.08) {
        const px = player.x - camera.x, py = player.y - camera.y;
        const r = derived().lightRadius;
        const pa5 = player.anim;
        const ang5 = pa5 ? pa5.torchAng : (player.facing > 0 ? 0 : Math.PI);
        const breathe2 = 1 + Math.sin(elapsed * 1.38) * 0.04;
        const coneL = r * 1.4 * breathe2;
        const cg = ctx.createRadialGradient(px, py, 8, px, py, coneL);
        cg.addColorStop(0, 'rgba(255,244,190,0.34)');
        cg.addColorStop(1, 'rgba(255,244,190,0)');
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.arc(px, py, coneL, ang5 - 0.46, ang5 + 0.46); // 锥半角 0.46rad（演示校准，见上注）
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    /* 低氧反馈（#214/#215 退役暗角）：canvas 不再画边缘暗角——crit 只走 EffectsLayer 的 WARNING 横幅独占告急级，
     * 与 ui-facade 的 crit 通道同口径；本层暗角与横幅双通道同帧播是旧双播，已删（#132 同案）。 */
    void 0;

    ctx.restore(); // shake

    /* --- Boss 模式顶部提示 --- */
    if (mode === 'boss' && boss) {
      ctx.fillStyle = 'rgba(255,107,107,0.9)';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('— ' + BOSSES[boss.id].intro + ' —', W / 2, 96);
      /* 多阶段 Boss 显示当前阶段，让玩家知道还剩几管血 */
      if ((boss.phases || 1) > 1) {
        ctx.fillStyle = '#ffcf5c';
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText('第 ' + boss.phase + ' / ' + boss.phases + ' 阶段', W / 2, 118);
      }
      ctx.textAlign = 'left';
    }

    /* --- 工具画面层：无人机 / 拍照取景框 --- */
    drawToolOverlay(ctx);
    drawZoneBanner(ctx);
    drawPhotoFx(ctx);
  }

  /**
   * drawToolOverlay — 画当前工具的视觉反馈。
   *
   * 无人机画一个跟随的方块加连线；拍照模式画取景框，取景到鱼时变绿，
   * 让玩家知道按空格能拍。潜艇只在 HUD 上体现，不额外画东西。
   */
  function drawToolOverlay(ctx: CanvasRenderingContext2D): void {
    if (!player) return;

    if (activeTool === 'drone') {
      const dx = dronePos.x - camera.x, dy = dronePos.y - camera.y;
      ctx.strokeStyle = 'rgba(124,228,149,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(player.x - camera.x, player.y - camera.y);
      ctx.lineTo(dx, dy);
      ctx.stroke();
      // 机臂 + 机身 + 捕获网范围
      ctx.fillStyle = '#3fa9d9';
      ctx.fillRect(dx - 14, dy - 4, 28, 8);
      ctx.fillStyle = '#1b4f72';
      ctx.fillRect(dx - 7, dy - 7, 14, 14);
      ctx.strokeStyle = 'rgba(124,228,149,0.35)';
      ctx.beginPath();
      ctx.arc(dx, dy, 70, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (activeTool === 'camera') {
      const lockedSpot = !!photoSpotTarget;
      const locked = lockedSpot || !!photoTarget;
      /* 取景框收拢（第26条）：进入相机模式最初 0.3s 框体由小放大到位，随后闪光/相纸见 drawPhotoFx。 */
      const conv = 0.82 + 0.18 * clamp(photoT / 0.45, 0, 1);
      const cx = W / 2, cy = H / 2, bw = 300 * conv, bh = 200 * conv;
      ctx.strokeStyle = locked ? '#7ce495' : 'rgba(220,238,247,0.55)';
      ctx.lineWidth = 3;
      // 四角取景框
      const corner = 34;
      ctx.beginPath();
      ctx.moveTo(cx - bw / 2, cy - bh / 2 + corner); ctx.lineTo(cx - bw / 2, cy - bh / 2); ctx.lineTo(cx - bw / 2 + corner, cy - bh / 2);
      ctx.moveTo(cx + bw / 2 - corner, cy - bh / 2); ctx.lineTo(cx + bw / 2, cy - bh / 2); ctx.lineTo(cx + bw / 2, cy - bh / 2 + corner);
      ctx.moveTo(cx + bw / 2, cy + bh / 2 - corner); ctx.lineTo(cx + bw / 2, cy + bh / 2); ctx.lineTo(cx + bw / 2 - corner, cy + bh / 2);
      ctx.moveTo(cx - bw / 2 + corner, cy + bh / 2); ctx.lineTo(cx - bw / 2, cy + bh / 2); ctx.lineTo(cx - bw / 2, cy + bh / 2 - corner);
      ctx.stroke();
      ctx.fillStyle = locked ? '#7ce495' : 'rgba(220,238,247,0.7)';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lockedSpot ? '空格拍摄演示点位' : (locked ? '空格拍照' : '对准鱼或演示拍摄点…'), cx, cy + bh / 2 + 24);
      ctx.textAlign = 'left';
    }
  }

  function drawBackground(ctx: CanvasRenderingContext2D, zone: GameData['zones'][number], depth: number): void {
    // 潜水背景不调用固定取景整屏拼装图，因为远层坡带铺到底部会盖住世界平台并产生大面积平色。
    // 这里只画水色渐变和远景垂岩剪影，所以真正的台地、礁物和前景岩都由世界层模型绘制，画面也能和碰撞面同源对齐。
    void zone;
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    if (depth < 220) {
      grad.addColorStop(0, '#3cc0ec');
      grad.addColorStop(0.55, '#2fa9dd');
      grad.addColorStop(1, '#2399ca');
    } else if (depth < 560) {
      grad.addColorStop(0, '#1d6f9d');
      grad.addColorStop(1, '#0e4668');
    } else {
      grad.addColorStop(0, '#0a2e48');
      grad.addColorStop(1, '#041523');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  /* 水面波浪：双频叠加的正弦剖面。drawSurface 的水面带填充、水线高光与
   * 焦散三处共用同一剖面（同相位），避免边缘各画各的错位；幅度合计约 ±9px，
   * 不改 SURFACE_Y 水力学钳位（氧气回复线仍按 player.y 判定，与视觉波浪无关）。 */
  function surfaceWaveY(x: number): number {
    return SURFACE_Y + Math.sin(x * 0.02 + elapsed * 1.2) * 5 + Math.sin(x * 0.008 - elapsed * 0.7) * 4;
  }
  /* 水面上方天空的单向飘云：向左漂移绕屏轮播（与养鱼场、据点同方向），积云由
   * 两排圆叠形（下排冷灰阴影面、上排纯白）。屏上位置由 elapsed、相位常数与
   * camera.x 视差确定性算出；drawSurface 里裁到水面以上条带内再画，不写状态。 */
  const SURFACE_CLOUDS: Array<[number, number, number, number]> = [ // [相位, 高出水面 px, 体量, 速度 px/s]
    [150, 92, 0.8, 13],
    [540, 62, 0.58, 18],
    [910, 112, 0.7, 11],
    [1250, 74, 0.54, 16],
  ];
  const SURFACE_CLOUD_PUFFS: Array<[number, number, number]> = [ // [dx, dy, r]，相对团心
    [-32, 7, 19], [-11, 0, 26], [12, 2, 24], [31, 8, 16],
    [-19, -9, 18], [1, -14, 22], [19, -8, 15], [4, -24, 13],
  ];
  function drawPuffCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
    ctx.fillStyle = 'rgba(178,206,228,0.5)';
    for (const [dx, dy, r] of SURFACE_CLOUD_PUFFS) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + (dy + 7) * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [dx, dy, r] of SURFACE_CLOUD_PUFFS) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  /* 海洋雪分层（#381 相关，演示校准）：threshold=0.7 为分界——near=true（玩家前画）取 layer<0.7 近层，
   * near=false（世界前画）取 layer>=0.7 远层；数值无原作据，仅为景深可读（远雪大而稀、近雪小而密的错位由层值决定）。 */
  function drawSnowLayer(ctx: CanvasRenderingContext2D, threshold: number, near: boolean): void {
    for (const sn of snow) {
      if (near ? sn.layer < threshold : sn.layer >= threshold) continue;
      if (sn.x < camera.x - 20 || sn.x > camera.x + W + 20 || sn.y < camera.y - 20 || sn.y > camera.y + H + 20) continue;
      ctx.fillStyle = 'rgba(240,250,255,' + (0.16 + sn.layer * 0.3).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(sn.x, sn.y, sn.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  /* 水面波浪带：从 drawSurface 拆出，画在玩家之后。戴夫出入水时波浪线压过其
   * 身体，水下与水面上部分的读法才成立（旧版整段水面都在玩家之前）。 */
  function drawSurfaceWave(ctx: CanvasRenderingContext2D): void {
    // 水面波浪面：上缘沿双频波浪剖面、高光线贴上缘，下方 46px 渐变罩住所描的浪面，
    // 使水面成为有起伏的实体而非一条平直线（剖面与焦散同源，见 surfaceWaveY）。
    {
      ctx.beginPath();
      for (let x = camera.x; x <= camera.x + W; x += 8) {
        const y = surfaceWaveY(x);
        if (x === camera.x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineTo(camera.x + W, SURFACE_Y + 46);
      ctx.lineTo(camera.x, SURFACE_Y + 46);
      ctx.closePath();
      const wg = ctx.createLinearGradient(0, SURFACE_Y - 10, 0, SURFACE_Y + 46);
      wg.addColorStop(0, 'rgba(210,245,255,0.5)');
      wg.addColorStop(0.35, 'rgba(140,220,245,0.22)');
      wg.addColorStop(1, 'rgba(90,180,220,0)');
      ctx.fillStyle = wg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = camera.x; x <= camera.x + W; x += 8) {
        const y = surfaceWaveY(x);
        if (x === camera.x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  function drawSurface(ctx: CanvasRenderingContext2D): void {
    // 水面上方的天空与船
    const skyTop = camera.y;
    if (skyTop < SURFACE_Y) {
      const g = ctx.createLinearGradient(0, skyTop, 0, SURFACE_Y);
      g.addColorStop(0, '#aee7f5');
      g.addColorStop(1, '#7fd4e8');
      ctx.fillStyle = g;
      ctx.fillRect(camera.x, skyTop, W, SURFACE_Y - skyTop);
      // 太阳
      ctx.fillStyle = 'rgba(255,240,180,0.9)';
      ctx.beginPath();
      ctx.arc(camera.x + 1050, skyTop + 40, 34, 0, Math.PI * 2);
      ctx.fill();
      /* 单向飘云：太阳之后画（前景云遮太阳自然），并裁到水面以上条带避免压进水面 */
      ctx.save();
      ctx.beginPath();
      ctx.rect(camera.x, skyTop, W, SURFACE_Y - skyTop);
      ctx.clip();
      const cloudTile = W + 360;
      for (const [phase, above, cs, spd] of SURFACE_CLOUDS) {
        const sx = (((phase - elapsed * spd - camera.x * 0.5) % cloudTile) + cloudTile) % cloudTile - 180;
        drawPuffCloud(ctx, camera.x + sx, SURFACE_Y - above, cs);
      }
      ctx.restore();
    }
    /* 船锚在出生点 SPAWN_X（地图水平中心）：入场相机 = SPAWN_X - W/2，所以船和角色
     * 都落在画面正中。船仍是世界物体，玩家向左右游开时会随相机平移出画，不是屏幕贴图。
     * 只画运行时模型帧，取不到帧时跳过船体只留水面倒影与锚链线条。 */
    let boatCv: HTMLCanvasElement | null = null;
    if (deps.model && deps.model.modelFrame) {
      try { boatCv = deps.model.modelFrame('scene:boat', 200, 130, elapsed); } catch (e) { boatCv = null; }
    }
    const bx = SPAWN_X, by = SURFACE_Y - 60 + Math.sin(elapsed * 2.5) * 6; // 程序化升沉 ω=2.5 与船模型浮沉周期（约 2.5 秒）同周期，原 0.9 与模型 0.67 秒双速错位
    if (boatCv) {
      /* 源图 400x260 以 260x170（0.65 倍）非整数绘制船身会有细线；
       * 改为 200x130（0.5 倍）并取整落点，代价是小一号，但像素干净整齐。
       * 0.65→0.5 的视觉差异在水面船上不明显（船在画面上沿，本就是背景）。 */
      ctx.imageSmoothingEnabled = false;
      /* 船体水面摇曳（第60条）：船身绕吃水线小幅滚转（相位错开既有 bob），
       * 下方画模糊倒影椭圆与一截摆动锚链；船图多帧切片绘制口径保持不变。 */
      const boatRot = Math.sin(elapsed * 2.5 + 0.6) * 0.045; // 与上方升沉同角频率、相位错开 0.6
      ctx.save();
      ctx.translate(bx, by + 52);
      ctx.rotate(boatRot);
      ctx.translate(-bx, -(by + 52));
      const drewBoatPx = !!(deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, boatCv, 0, 0, boatCv.width, boatCv.height, Math.round(bx - 100), Math.round(by - 65), 200, 130));
      if (!drewBoatPx) ctx.drawImage(boatCv, Math.round(bx - 100), Math.round(by - 65), 200, 130);
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(20,60,90,0.22)';
    ctx.beginPath();
    ctx.ellipse(bx, SURFACE_Y + 12, 118, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,70,80,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + 74, by + 54);
    ctx.quadraticCurveTo(bx + 88 + Math.sin(elapsed * 1.14) * 6, by + 76, bx + 92 + Math.sin(elapsed * 1.14 + 0.7) * 8, SURFACE_Y + 16);
    ctx.stroke();
  }

  function drawBossBar(ctx: CanvasRenderingContext2D, b: FishEntity): void {
    const bw = 300, bh = 14;
    /* 入场滑入（第46条）：enter 阶段血条从下方 46px 处滑入到位，alpha 同步淡入。 */
    const introP = b.state === 'enter' ? clamp((b.stateT || 0) / 1.2, 0, 1) : 1;
    ctx.globalAlpha = introP;
    const x = b.x - bw / 2, y = b.y - b.h / 2 - 30 - (1 - introP) * 46;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, x - 2, y - 2, bw + 4, bh + 4, 6);
    ctx.fill();
    ctx.fillStyle = '#e53935';
    const ratio = Math.max(0, b.hp / b.hpMax);
    roundRect(ctx, x, y, bw * ratio, bh, 5);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /* ================= 对外接口 ================= */
  return {
    start,
    update,
    render,
    onKey(e: KeyboardEvent): void {
      /* 与 onKeyDown 同一条规则：相机模式空格只记快门意图，不发射鱼叉。
       * 对外接口也会被主循环和验收脚本调用，只修监听路径仍会留一条后门。 */
      if (e.code === 'Space') {
        if (activeTool !== 'camera') fireHarpoon();
        keys['Space'] = true;
        e.preventDefault(); return;
      }
      if (e.code === 'KeyF') { toggleTool('drone'); e.preventDefault(); return; }
      if (e.code === 'KeyC') { toggleTool('camera'); e.preventDefault(); return; }
    },
    /* 调试/验收：直接切换工具，绕过键盘事件 */
    useTool(name: string): void { toggleTool(name); },
    get activeTool() { return activeTool; },
    onKeyUp(e: KeyboardEvent): void { if (e && e.code) keys[e.code] = false; },
    onClick(x: number, y: number): void {
      mouse.x = x; mouse.y = y;
      /* 与 onDown 同规则：相机模式点击只记快门意图，不发射鱼叉。 */
      if (activeTool === 'camera') { keys['Space'] = true; return; }
      fireHarpoon();
    },
    get finished() { return finished; },
    get result() { return result; },
    /* 调试/验收：暴露当前状态机节点与内部快照。
     * boss 字段让验收脚本能确认「鱼叉真的打中了 Boss、阶段真的推进了」，
     * 否则只能看到 hudData 里的相位数字，分不清是没打中还是逻辑没生效。 */
    get debugState() {
      return {
        mode, bossId, elapsed, finished,
        boss: boss ? {
          id: boss.id, hp: boss.hp, hpMax: boss.hpMax,
          phase: boss.phase, phases: boss.phases || 1,
          x: Math.round(boss.x), y: Math.round(boss.y), state: boss.state,
        } : null,
        harpoons: harpoons.length,
        fishes: fishes.length,
        player: player ? { x: Math.round(player.x), y: Math.round(player.y) } : null,
        camera: { x: camera.x, y: camera.y },
        fishList: fishes.filter(f => !f.isBoss).map(f => ({ id: f.id, hp: f.hp, dead: !!f.dead, asleep: !!f.asleep, x: Math.round(f.x), y: Math.round(f.y) })),
      };
    },
    /* HUD 数据快照：main.js 每帧喂给 deps.ui.hud('dive', ...) */
    get hudData() {
      if (!player) return null;
      const d = derived();
      const w = curWeapon();
      return {
        oxygen: player.oxygen, oxygenMax: player.oxygenMax,
        hp: player.hp, hpMax: player.hpMax,
        depth: Math.round(depthOf(player.y)),
        ice: Object.values(S.icebox).reduce((a, b) => a + b, 0),
        iceMax: deps.data.meta.iceboxCap,
        carry: Math.round(S.carryWeight), carryCap: d.carryCap,
        weapon: (deps.data.weapons && deps.data.weapons[S.equippedWeapon]) ? deps.data.weapons[S.equippedWeapon].name : '鱼叉',
        materials: S.materials || {},
        time: Math.max(0, 180 - elapsed),   // 软参考倒计时（无硬时限）：归零后 HUD 改显已下潜时长
        elapsed: Math.round(elapsed),        // 本次下潜已用秒数（HUD 归零后接棒显示）
        zone: zoneAtDepth(depthOf(player.y)).name,
        /* 工具状态：HUD 显示当前开着什么，验收脚本也读这个字段断言 */
        tool: activeTool,
        photos: Object.keys(S.photos || {}).length,
        photoEntries: Object.keys(S.photos || {}).length,
        photoShots: Object.keys(S.photos || {}).reduce(function (acc, k) {
          const v = (S.photos || {})[k];
          const n = v && typeof v === 'object' ? Math.round(Number(v.count) || 0) : Math.round(Number(v) || 0);
          return acc + Math.max(0, n);
        }, 0),
        demoPhotos: Object.keys(S.demoPhotos || {}).length,
        demoPhotoSpots: Array.isArray(deps.data.demoPhotoSpots) ? deps.data.demoPhotoSpots.length : 0,
        photoSpotId: photoSpotTarget ? photoSpotTarget.id : null,
        photoFishId: photoTarget ? photoTarget.id : null,
        bossPhase: boss ? boss.phase : 0,
        bossPhases: boss ? (boss.phases || 1) : 0,
        // 截图 HUD 扩展：武器栏需要类型与等级，左下深度盘需要原始浮点深度（facade 再格式化）
        weaponKind: (curWeapon() && (curWeapon() as any).type) ? String((curWeapon() as any).type) : 'harpoon',
        weaponLevel: (() => { try { const w = curWeapon() as any; return w && w.level ? Number(w.level) : 1; } catch { return 1; } })(),
        isBoss: !!boss,
        bossName: boss ? String((deps.data.fish[boss.id] && deps.data.fish[boss.id].name) || boss.id) : '',
        depthFloat: depthOf(player.y),
      } as unknown as DiveHudData;
    },
    endDive,
    stop,
  } satisfies DivingApi;
}
