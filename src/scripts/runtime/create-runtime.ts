/**
 * runtime 组合根 — 唯一装配点与兼容全局出口。
 *
 * 职责边界按 OPC 原则收口：本文件创建 Save、SFX、Model3D、Actors、UI 门面、
 * 六个场景和 Game 主控，并把它们注入彼此；场景与 UI 只通过端口协作，不读取 window 全局。
 * 兼容面 A1–A16 从同一批实现对象统一挂出，保证 CDP 探针看到的对象与玩法实际使用的对象一致。
 * Vue 只渲染 UI 投影，本文件不 import Vue；`src/main.ts` 在组合根返回后负责挂载 App。
 */
import * as THREE from 'three';
import { createApp, markRaw } from 'vue';
import App from '../../App.vue';
import { MODEL_SPECS } from 'virtual:model-specs';
import { DATA } from '../data/game-data';
import { createSave, ensureRestaurantSlice } from '../data/save';
import { createSfx } from '../data/sfx';
import { createActors } from '../render3d/actors';
import { createModel3D, type ModelSpecs } from '../render3d/model3d';
import { MODEL_BUILDERS } from '../render3d/model-registry';
import { createBoatNight } from '../scenes/boatnight';
import { createDiving } from '../scenes/diving';
import { createFarm } from '../scenes/farm';
import { createHubScene } from '../scenes/hubscene';
import { createMinigames } from '../scenes/minigames';
import { createRestaurant } from '../scenes/restaurant';
import { createVillage } from '../scenes/village';
import type { ModelFramePort, SceneDeps } from '../support/ports';
import type { GameState, GameStateId } from '../support/types';
import type { CompatGameFacade } from '../support/globals';
import { createUiFacades } from '../ui/ui-facade';
import { uiProjection, restaurantTabsForMode, type MenuConfirmPayload } from '../stores/ui-projection';
import { setMenuActionHandler, setRestaurantTabHandler } from '../ui/ui-panels';

const W = 1280;
const H = 720;
/* 像素倍数锁表（全局管线域 #2/#119/#130/#326/#336，裁定见 docs/CustomDesign/gap500-rulings.md）：
 * 玩家面板只暴露正整数档，默认回整数倍口径 2——任意小数与负数超采样不再是正式画质档。
 * 负数超采样与半档仅保留为调试值：normalizePixelSize 仍接受 (<0 或含 0.5 的存档值)，
 * 但 PIXEL_SIZES（面板按钮源）只含正整数，PixelSettingsPanel 不会再把负档画给玩家。 */
const PIXEL_SIZES = [1, 2, 3, 4, 5] as const;
const PIXEL_DEFAULT = 2;
type PixelSize = (typeof PIXEL_SIZES)[number];
/** 调试档位白名单：负数超采样与半档只允许经存档恢复或调试注入进来，面板按钮永不列出。
 *  这份表同时是 HANDWRITTEN「整数倍」纪律的运行时对应物：正式档全部为正整数。 */
const PIXEL_DEBUG_SIZES: readonly number[] = [-4, -3, -2, -0.5, 0.5, 1.5, 2.5, 3.5];

/** 像素粒度展示：整数不带小数点，小数去掉尾随零（0.50 显示为 0.5），与按钮和顶栏共用同一口径。 */
function formatPixelSize(n: number): string {
  return String(Number(n.toFixed(2)));
}
type KeyLike = { code?: string; key?: string; preventDefault?: () => void };

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function toRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function toArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function num(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function str(value: unknown, fallback = ''): string {
  return value == null ? fallback : String(value);
}

/**
 * createRuntime — 组装全部单例并启动应用。
 *
 * 启动顺序有意固定：先建立没有 DOM 副作用的 Save/SFX/ModelPort，
 * 再创建 Actors 与 UI 门面，因为 Actors 需要活的 Model3D 对象而不是快照；
 * 然后创建六个场景并统一注入同一份 SceneDeps；最后才注册兼容全局、挂载 Vue、
 * 初始化画布并进入标题或 autostart。任何一步提前挂全局都会让探针读到未装配对象。
 */
export function createRuntime(): CompatGameFacade {
  let S: GameState | null = null;
  let state: GameStateId = 'boot';
  let canvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let lastT = 0;
  let idleT = 0;
  let currentBoss: string | null = null;
  let pendingHubPanel: string | null = null;
  let paused = false;
  let timeScale = 1;
  let soundChoice: boolean | null = null;
  let pixelChoice: number | null = null;
  let pixelSize: number = PIXEL_DEFAULT;
  let frameStarted = false;
  let inputBound = false;

  const save = createSave({ startDebt: DATA.meta.startDebt });
  const sfx = createSfx();

  /* ================= 像素粒度通道（旧 drawPixelated 等价移植） ================= */
  const pixelCache = new Map<string, HTMLCanvasElement>();

  function pixelEnabled(): boolean {
    return pixelSize !== 1;
  }
  /* 默认粒度 2（正整数倍锁表口径）不等于 1，所以默认就走 drawPixelated 通道；
   * 选回 1 时才回原始分辨率直绘。g<2 的小图保护与负数超采样分支见 drawPixelated。
   * 历史存档里若有 1.3 等旧小数或负档，normalizePixelSize 会按就近整数收敛（负档原样保留为调试值）。 */

  /** 同步顶栏像素数字：pixelSize 是普通闭包变量，Vue 的 computed 读不到它，
   *  所以每次粒度变化都必须把展示文本写进 uiProjection.topBar，顶栏按钮才反应得过来。 */
  function syncPixelTopBar(): void {
    uiProjection.topBar.pixelText = `▦ 像素 ${formatPixelSize(pixelSize)}`;
  }

  function getPixelCanvas(w: number, h: number): HTMLCanvasElement {
    const width = Math.max(1, Math.round(w));
    const height = Math.max(1, Math.round(h));
    const key = `${width}x${height}`;
    let cv = pixelCache.get(key);
    if (!cv) {
      cv = document.createElement('canvas');
      cv.width = width;
      cv.height = height;
      pixelCache.set(key, cv);
      if (pixelCache.size > 256) pixelCache.clear();
    }
    return cv;
  }

  function drawPixelated(
    targetCtx: CanvasRenderingContext2D,
    im: CanvasImageSource | HTMLCanvasElement | HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): boolean {
    const sourceWidth = (im as HTMLImageElement).naturalWidth || (im as HTMLCanvasElement).width || 0;
    if (!pixelEnabled() || !im || !sourceWidth) return false;
    const g = pixelSize;
    const DW = Math.round(dw);
    const DH = Math.round(dh);
    if (g > 1 && (DW < g * 2 || DH < g * 2)) return false;
    if (DW < 2 || DH < 2) return false;
    const gw = g > 0 ? Math.max(1, Math.ceil(DW / g)) : Math.min(4096, Math.ceil(DW * (-g)));
    const gh = g > 0 ? Math.max(1, Math.ceil(DH / g)) : Math.min(4096, Math.ceil(DH * (-g)));
    const tmp = getPixelCanvas(gw, gh);
    const c2 = tmp.getContext('2d');
    if (!c2) return false;
    c2.clearRect(0, 0, gw, gh);
    c2.imageSmoothingEnabled = true;
    if (sw != null) c2.drawImage(im, sx, sy, sw, sh, 0, 0, gw, gh);
    else c2.drawImage(im, 0, 0, gw, gh);
    targetCtx.save();
    targetCtx.imageSmoothingEnabled = false;
    targetCtx.drawImage(tmp, 0, 0, gw, gh, Math.round(dx), Math.round(dy), DW, DH);
    targetCtx.restore();
    return true;
  }

  /**
   * 像素粒度归一化（整数倍锁表，#2/#119/#336）：
   * - 正式档：只接受正整数 1..5，面板按钮源 PIXEL_SIZES 与此一致；
   * - 历史小数存档（如旧默认 1.3、面板曾放开的 1.5/2.5）：就近收敛到正整数，
   *   避免旧档位继续把同屏像素格大小拉得不齐；
   * - 负数超采样（-4..-0.5）与半档百分位：只当调试值保留原样收口，不进面板按钮，
   *   存档恢复时仍生效，但玩家无法从面板再选到它（#130/#326）；
   * - 0 与 ≤0.1 的正数无绘制意义，统一回默认值 2；>5 的正数钳到 5（正式表上限），
   *   负数超出 -4 同样回默认值，保留两位小数避免浮点尾巴进存档显示。
   */
  function normalizePixelSize(n: number): number {
    if (!Number.isFinite(n)) return PIXEL_DEFAULT;
    const v = Math.round(n * 100) / 100;
    if (v < 0) {
      if (v < -4) return PIXEL_DEFAULT;
      return v;
    }
    if (v <= 0.1) return PIXEL_DEFAULT;
    /* 半档调试值（0.5/1.5/2.5/3.5）原样保留，便于调试对照；其余正数收敛为整数档。 */
    if (PIXEL_DEBUG_SIZES.includes(v)) return v;
    return Math.min(5, Math.max(1, Math.round(v)));
  }

  function applyPixelSize(n: number): void {
    pixelSize = normalizePixelSize(n);
    pixelCache.clear();
    syncPixelTopBar();
  }

  function setPixelSize(n: number): void {
    pixelChoice = normalizePixelSize(n);
    applyPixelSize(pixelChoice);
    if (S) {
      if (!isRecord(S.settings)) S.settings = { sound: false };
      S.settings.pixelSize = pixelSize;
      save.save(S);
    }
  }

  /* ================= Model3D 与模型帧口 ================= */
  const specs = MODEL_SPECS as ModelSpecs;
  const model3d = createModel3D(specs);

  const modelPort: ModelFramePort = {
    modelFrame(key: string, w: number, h: number, tSec?: number, anim?: string): HTMLCanvasElement | null {
      try {
        return model3d.frameAtSec(key, tSec ?? 0, w, h, anim);
      } catch {
        return null;
      }
    },
    modelHas(key: string): boolean {
      try {
        return !!model3d.has(key);
      } catch {
        return false;
      }
    },
    modelAnchorPx(key: string, anchorName: string, w: number, h: number) {
      try {
        return model3d.anchorPx(key, anchorName, w, h);
      } catch {
        return null;
      }
    },
    drawPixelated,
  };

  const actors = createActors({
    model: modelPort,
    model3d,
  });

  /* ================= 声音与设置 ================= */
  function applySoundEnabled(on: boolean): void {
    sfx.setEnabled(on);
    uiProjection.topBar.soundOn = !!on;
    if (S) {
      if (!isRecord(S.settings)) S.settings = { sound: false };
      S.settings.sound = !!on;
    }
  }

  function setSoundEnabled(on: boolean): void {
    soundChoice = !!on;
    applySoundEnabled(on);
    if (S) save.save(S);
  }

  function applySettings(): void {
    if (!S) return;
    if (!isRecord(S.settings)) S.settings = { sound: false };
    const stored = typeof S.settings.sound === 'boolean' ? S.settings.sound : false;
    const on = soundChoice !== null ? soundChoice : stored;
    applySoundEnabled(on);
    soundChoice = null;
    const storedPx = typeof S.settings.pixelSize === 'number' && Number.isFinite(S.settings.pixelSize)
      ? normalizePixelSize(S.settings.pixelSize)
      : null;
    applyPixelSize(pixelChoice !== null ? pixelChoice : (storedPx !== null ? storedPx : PIXEL_DEFAULT));
    pixelChoice = null;
  }

  /* ================= UI 门面与场景注入 ================= */
  const uiFacades = createUiFacades({
    data: DATA,
    save,
    sfx,
    actors,
    model: modelPort,
    model3d,
    getState: () => S,
    onDebugNavGo: (id: string) => jumpTo(id, true),
  });
  const UI = uiFacades.UI;
  const UI2 = uiFacades.UI2;

  const sceneUi = {
    toast: (text: string, type?: string) => UI.toast(text, type),
    zoneBanner: (name: string, sub?: string) => UI.zoneBanner(name, sub),
    rewardFly: (opts?: unknown) => UI.rewardFly(opts),
    feedbackBurst: (win: boolean, text?: string) => UI.feedbackBurst(win, text),
    // 捕获卡转发：Diving.capture() 本来只经 deps.ui.captureCard 喂画面，
    // 组合根漏转发时端口判空会静默跳过，落账与图鉴照常但左上黄卡永远不出现（probe13 实测）。
    captureCard: (card: { fishId: string; name: string; rank: number; stars: number; kgText: string; isNew: boolean }) => UI.captureCard(card),
  };

  const sceneDeps: SceneDeps = {
    data: DATA,
    save,
    sfx,
    actors,
    ui: sceneUi,
    model: modelPort,
    getState: () => S,
  };

  const BoatNight = createBoatNight(sceneDeps);
  const Diving = createDiving(sceneDeps);
  const Restaurant = createRestaurant(sceneDeps);
  /* 菜单宿主接线（菜单域 #85/#277）：餐厅菜单入口、面板动作与五宫格点格都收口到组合根。
   * openMenuPanel 在函数声明提升后仍可直接引用，因为调用发生在运行时点击时。 */
  Restaurant.setMenuHook(() => openMenuPanel());
  setMenuActionHandler((action, payload) => {
    if (!payload || typeof payload !== 'object') return;
    const p = payload as MenuConfirmPayload;
    if (action === 'confirm' || action === 'autoSupply') syncMenuPayload(p);
    else if (action === 'startService') startServiceFromMenu(p);
    else if (action === 'discardPool') syncMenuPayload({ ...p, discardOnly: true });
  });
  setRestaurantTabHandler((tabId: string) => {
    if (tabId === 'menu') openMenuPanel();
    else UI.toast('该功能尚未开放', 'info');
  });
  const Farm = createFarm(sceneDeps);
  const Village = createVillage(sceneDeps);
  const Minigames = createMinigames(sceneDeps);
  const HubScene = createHubScene(sceneDeps);

  function syncDebugNav(id: string): void {
    try {
      UI2.syncDebugNav(id);
    } catch {
      /* 调试栏失败不阻断主流程。 */
    }
  }

  function sceneFade(): void {
    try {
      UI.sceneFade();
    } catch {
      /* 无 UI 时跳过黑场。 */
    }
  }

  /* ================= 存档迁移（旧 migrate 逐字段移植） ================= */
  function migrate(old: GameState): GameState {
    const base = save.defaultState();
    const s = Object.assign({}, base, old) as GameState;
    s.version = 2;
    if ((s as Record<string, unknown>).phase == null) s.phase = 'morning';
    if ((s as Record<string, unknown>).carryWeight == null) s.carryWeight = 0;
    if (typeof s.carryCap !== 'number') s.carryCap = 30;
    if (!s.upgrades?.carry) {
      if (!isRecord(s.upgrades)) s.upgrades = { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 };
      s.upgrades.carry = 1;
    }
    if (!isRecord(s.weapons)) s.weapons = { harpoon: { level: 1, owned: true } };
    if (!s.equippedWeapon) s.equippedWeapon = 'harpoon';
    if (!isRecord(s.amulets)) s.amulets = { owned: [], equipped: [] };
    if (!Array.isArray(s.amulets.owned)) s.amulets.owned = [];
    if (!Array.isArray(s.amulets.equipped)) s.amulets.equipped = [];
    if (!isRecord(s.materials)) s.materials = {};
    if (!isRecord(s.fishEggs)) s.fishEggs = {};
    if (!isRecord(s.farm)) s.farm = { ponds: [], plots: [] };
    if (!Array.isArray(s.farm.ponds)) s.farm.ponds = [];
    if (!Array.isArray(s.farm.plots)) s.farm.plots = [];
    if (!isRecord(s.village)) s.village = { trust: 0, unlocked: false };
    if (!isRecord(s.story)) s.story = { chapter: 0, completedChapters: [] };
    if (!Array.isArray(s.story.completedChapters)) s.story.completedChapters = [];
    s.story.completedChapters = s.story.completedChapters
      .map((n) => Math.max(0, Math.round(num(n, 0))))
      .filter((n, i, arr) => arr.indexOf(n) === i);
    s.story.chapter = Math.max(0, Math.round(num(s.story.chapter, 0)));
    if (!('bossGiantSquid' in s)) (s as unknown as Record<string, unknown>).bossGiantSquid = 0;
    if (!s.bossGiantSquid && s.story.completedChapters.indexOf(1) >= 0) {
      s.story.completedChapters = s.story.completedChapters.filter((n) => n !== 1);
      if (s.story.chapter === 1) s.story.chapter = 0;
    }
    if (!isRecord(s.quests)) s.quests = { active: {}, done: {} };
    if (!isRecord(s.quests.active)) s.quests.active = {};
    if (!isRecord(s.quests.done)) s.quests.done = {};
    if (!isRecord(s.miniGames)) {
      s.miniGames = { best: {}, unlocked: {}, fishmanCoin: 0, daily: {}, seahorseRegistry: { registered: [], bonusGranted: false } };
    }
    if (!isRecord(s.miniGames.best)) s.miniGames.best = {};
    if (!isRecord(s.miniGames.unlocked)) s.miniGames.unlocked = {};
    if (!Number.isFinite(num(s.miniGames.fishmanCoin, NaN))) s.miniGames.fishmanCoin = 0;
    if (!isRecord(s.miniGames.daily)) s.miniGames.daily = {};
    if (!isRecord(s.miniGames.seahorseRegistry)) s.miniGames.seahorseRegistry = { registered: [], bonusGranted: false };
    if (!Array.isArray(s.miniGames.seahorseRegistry.registered)) s.miniGames.seahorseRegistry.registered = [];
    if (typeof s.miniGames.seahorseRegistry.bonusGranted !== 'boolean') s.miniGames.seahorseRegistry.bonusGranted = false;
    if (!isRecord(s.photos)) s.photos = {};
    if (!isRecord(s.demoPhotos)) s.demoPhotos = {};
    if (!isRecord(s.achievements)) s.achievements = { claimed: {} };
    if (!isRecord(s.achievements.claimed)) s.achievements.claimed = {};
    if (isRecord(s.codex)) {
      const nc: GameState['codex'] = {};
      for (const k of Object.keys(s.codex)) {
        const v = s.codex[k] as unknown;
        if (typeof v === 'number') nc[k] = { count: v, bestStars: 1 };
        else {
          const rec = toRecord(v);
          nc[k] = { count: num(rec.count, 0), bestStars: num(rec.bestStars, 1) };
        }
      }
      s.codex = nc;
    } else {
      s.codex = {};
    }
    if (!s.bossGiantAniso) s.bossGiantAniso = 0;
    if (!('bossGreatWhite' in s)) (s as unknown as Record<string, unknown>).bossGreatWhite = 0;
    if (!isRecord(s.stats)) s.stats = { totalCaught: 0, totalRevenue: 0, bestNight: 0, dives: 0 };
    if (!isRecord(s.settings)) s.settings = { sound: false };
    if (typeof s.settings.sound !== 'boolean') s.settings.sound = false;
    ensureRestaurantSlice(s);
    return s;
  }

  /* ================= 日常流程 ================= */
  function dayStart(): void {
    if (!S) return;
    if (S.day > DATA.meta.maxDays) {
      UI.dialog(DATA.dialogs.defeat || [], () => showEnding(false, '天数用尽，债务仍未还清'));
      return;
    }
    UI.dialog(DATA.dialogs.dayStart || [], () => goHub());
  }

  function onTitleAction(action: string): void {
    if (action === 'new') {
      S = save.defaultState();
      save.save(S);
      applySettings();
      UI.dialog(DATA.dialogs.intro || [], () => dayStart());
    } else if (action === 'continue') {
      const loaded = save.load();
      if (!loaded) {
        UI.toast('没有存档，开始新游戏', 'info');
        S = save.defaultState();
        save.save(S);
        applySettings();
        UI.dialog(DATA.dialogs.intro || [], () => dayStart());
        return;
      }
      S = migrate(loaded);
      applySettings();
      dayStart();
    } else if (action === 'reset') {
      save.reset();
      uiProjection.title.hasSave = false;
      UI.toast('存档已重置', 'info');
    }
  }

  function showTitleOnly(): void {
    transitionTo('title');
    UI.showTitle(onTitleAction);
  }

  function capitalize(id: string): string {
    return id.charAt(0).toUpperCase() + id.slice(1);
  }

  function nextBossDue(): string | null {
    if (!S) return null;
    if (S.day >= 2 && !S.bossGiantSquid && !(S.story && Array.isArray(S.story.completedChapters) && S.story.completedChapters.indexOf(1) >= 0)) return 'giantsquid';
    if (S.day >= 2 && !S.bossKingcrab) return 'kingcrab';
    if (S.day >= 4 && !S.bossGiantAniso) return 'giantaniso';
    if (S.day >= 5 && !S.bossMegalodon) return 'megalodon';
    if (S.day >= 7 && !S.bossGreatWhite) return 'greatwhite';
    return null;
  }

  function afterResults(): void {
    const due = nextBossDue();
    if (due) {
      currentBoss = due;
      UI.dialog(DATA.dialogs[`boss${capitalize(due)}`] || [], () => startDive({ mode: 'boss', bossId: due }));
    } else {
      currentBoss = null;
      goNight();
    }
  }

  function onDiveDone(): void {
    if (!S) return;
    const r = Diving.result;
    if (!r) return;
    if (r.dead) {
      for (const c of r.caught) {
        S.icebox[c.id] = Math.max(0, (S.icebox[c.id] || 0) - c.count);
      }
    }
    if (r.cash > 0) {
      const diveToDebt = Math.min(Math.max(0, S.debt), r.cash);
      S.debt -= diveToDebt;
      S.cash += r.cash - diveToDebt;
    }
    save.save(S);

    if (currentBoss && !r.dead && r.bossKilled) {
      if (currentBoss === 'kingcrab') S.bossKingcrab = 1;
      if (currentBoss === 'megalodon') S.bossMegalodon = 1;
      if (currentBoss === 'giantaniso') S.bossGiantAniso = 1;
      if (currentBoss === 'greatwhite') S.bossGreatWhite = 1;
      if (currentBoss === 'giantsquid') S.bossGiantSquid = 1;
      save.save(S);
    }

    if (!r.dead) {
      try {
        const fishMap: Record<string, number> = {};
        for (const c of r.caught) fishMap[c.id] = (fishMap[c.id] || 0) + c.count;
        const bossMap: Record<string, number> = {};
        if (currentBoss && r.bossKilled) bossMap[currentBoss] = 1;
        Village.checkQuest(S, { fish: fishMap, mat: r.mats || {}, boss: bossMap });
      } catch {
        /* 村庄任务喂入失败不阻断潜水结算。 */
      }
    }

    /* 经统一转场进结算：停潜水并清掉这一潜水留下的专属界面（潜水 HUD、
     * 捕获卡、区域横幅）后再开结算面板，不再靠 facade 里「results 开着就
     * 停喂」的特判兜底整组生命周期。 */
    transitionTo('results');
    UI.showResults(r, () => afterResults());
  }

  /* 夜营业 pending 落点（#487）：三入口统一收口于此变量——插图只演不管去向，
   * 到点由 finishBoatNight 按 pending 消费；kind 仅本文件内枚举，无存档字段。 */
  type NightPending = { kind: 'restaurant' } | { kind: 'hub' } | null;
  let nightPending: Exclude<NightPending, null> | null = null;

  /** 同步店面外壳投影：好评条读本晚场景计数（结账时回写存档），横幅与五宫格按阶段写整片。 */
  function syncRestaurantChrome(mode: 'pending' | 'service' | 'locked'): void {
    if (!S) {
      uiProjection.restaurantChrome.visible = false;
      return;
    }
    const slice = ensureRestaurantSlice(S);
    const service = mode === 'service';
    const inService = state === 'restaurant' && mode === 'service';
    uiProjection.restaurantChrome = {
      visible: true,
      mode,
      cash: Math.max(0, Math.round(num(S.cash, 0))),
      goodReviews: inService ? Restaurant.debugState.goodReviews : slice.goodReviews,
      goodReviewTarget: slice.goodReviewTarget,
      cookstaLevel: slice.cookstaLevel,
      cookingFire: slice.cookingFire,
      cookstaBubbleLit: slice.cookingFire > 0 && slice.researchedRecipeIds.length < DATA.recipes.length,
      // 横幅与黄钮只在 pending 出现；营业中不渲染，避免与餐厅画布的制作按钮区重叠。
      // 今日菜单的入口在营业中改走五宫格「菜单」格（lit），语义不变、位置不重复。
      bannerVisible: mode === 'pending',
      bannerText: '开始营业',
      tabs: restaurantTabsForMode(mode, (id) => {
        if (id === 'menu') return slice.menu.seenNewRecipeIds.length === 0 && slice.menu.slots.some((slot) => slot != null);
        if (id === 'research') return slice.cookingFire > 0;
        return false;
      }),
    };
  }

  function openMenuPanel(): void {
    if (!S) return;
    ensureRestaurantSlice(S);
    // markRaw：S 是存档不是界面状态；被深度代理后面板的任一派生计算都会把整棵存档树
    // 订阅进来，与宿主回写同一引用叠成无限重渲染（点「营业」卡死的真凶）。见 ui-projection 文件头。
    uiProjection.panel.id = 'menu';
    uiProjection.panel.S = markRaw(S);
    syncRestaurantChrome(state === 'restaurant' ? (Restaurant.debugState.phase === 'open' ? 'service' : 'pending') : 'pending');
  }

  function syncMenuPayload(payload: MenuConfirmPayload): void {
    if (!S) return;
    const slice = ensureRestaurantSlice(S);
    slice.menu.slots = [...payload.slots];
    slice.menu.portions = payload.discardOnly ? {} : { ...payload.portions };
    slice.menu.autoSupply = payload.autoSupply;
    save.save(S);
    syncRestaurantChrome(state === 'restaurant' ? (Restaurant.debugState.phase === 'open' ? 'service' : 'pending') : 'pending');
  }

  function startServiceFromMenu(payload: MenuConfirmPayload): void {
    syncMenuPayload(payload);
    uiProjection.panel.id = null;
    uiProjection.panel.S = null;
    uiProjection.menu = null;
    if (state === 'restaurant') {
      Restaurant.openBusiness();
      syncRestaurantChrome('service');
    }
  }

  /** 旧 goNight 直启餐厅（调试直达专用，见 finishBoatNight 注）：切夜营业图09待机起点。 */
  function startRestaurantNight(): void {
    if (!S) ensureDebugState();
    if (!S) return;
    ensureRestaurantSlice(S);
    transitionTo('restaurant');
    Restaurant.start(S);
    /* 外壳在转场清理之后整体建立：先起场景再写投影，pending 态横幅与
     * 五宫格随即出现，不会与上一场景的任何界面同框。 */
    syncRestaurantChrome('pending');
  }

  /** 夜海插图收尾（#500）：boat-night 底淡出毕后按 pending 落餐厅图09待机（同机位淡入）；
   * pending 为空时兜底直启餐厅，保证旧存档与漏设入口永不卡死在插图上。 */
  function finishBoatNight(): void {
    const p = nightPending;
    nightPending = null;
    if (p && p.kind === 'hub') {
      goHub();
      return;
    }
    startRestaurantNight();
  }

  function goNight(): void {
    if (!S) ensureDebugState();
    if (!S) return;
    /* 三入口统一收口（#499）：潜水结算 afterResults / goto restaurant / autoStart
     * 均经此函数进 boat-night 插图 → pending 落餐厅，不再直启。
     * 例外仅调试直达（autoStart restaurant / jumpTo fromDebugNav）：
     * 验收截图需要直达餐厅起点不被 2.4 秒插图挡住，故那两处改走
     * startRestaurantNight 并在调用点注明——见 autoStart 与 jumpTo。 */
    nightPending = { kind: 'restaurant' };
    /* 夜海插图承接夜营业切场（GameStateId 的 'boat-night'，见 types.ts）：
     * 经统一转场进入，上一场景界面先清干净，黑场随后盖住插图起点。 */
    transitionTo('boat-night');
    sceneFade();
    BoatNight.start({ S, pending: nightPending });
  }

  function showEnding(win: boolean, reason: string | null): void {
    if (!S) return;
    transitionTo('ending');
    const data = win
      ? {
          totalCaught: S.stats.totalCaught || 0,
          totalRevenue: S.stats.totalRevenue || 0,
          bestNight: S.stats.bestNight || 0,
          days: S.day,
        }
      : { reason };
    UI.showEnding(win, data, () => {
      save.reset();
      location.reload();
    });
    try {
      sfx.play(win ? 'win' : 'lose');
    } catch {
      /* 结局音效失败不阻断结局屏。 */
    }
  }

  function afterNight(): void {
    if (!S) return;
    if (S.debt <= 0) {
      UI.dialog(DATA.dialogs.victory || [], () => showEnding(true, null));
      return;
    }
    if (S.day >= DATA.meta.maxDays) {
      UI.dialog(DATA.dialogs.defeat || [], () => showEnding(false, '天数用尽，债务仍未还清'));
      return;
    }
    goHub();
  }

  function onNightDone(): void {
    if (!S) return;
    const nr = Restaurant.nightResult || { revenue: 0, tips: 0, dishes: 0, perfect: 0, angry: 0 };
    // 好评回写存档：头部账号条跨晚累计只读切片，本晚增量在此落盘，
    // 场景内计数只是当晚会话值，不冒充存档字段。
    ensureRestaurantSlice(S).goodReviews += Restaurant.debugState.goodReviews;
    const total = (nr.revenue || 0) + (nr.tips || 0);
    const toDebt = Math.round((total * 0.7) / 100) * 100;
    const keep = total - toDebt;
    S.cash += keep;
    S.debt -= toDebt;
    if (!isRecord(S.stats)) S.stats = { totalCaught: 0, totalRevenue: 0, bestNight: 0, dives: 0 };
    S.stats.totalRevenue += total;
    S.stats.bestNight = Math.max(S.stats.bestNight || 0, total);

    let interest = 0;
    if (S.debt > 0) {
      interest = DATA.meta.dailyInterest;
      S.debt += interest;
    }
    save.save(S);

    /* 经统一转场进夜晚结算：餐厅外壳、菜单面板等营业界面在整个转场入口
     * 一次清掉，不再靠本函数单独记得关 visible（以前漏关正是残留的来源）。 */
    transitionTo('night');
    UI.showNight(
      {
        revenue: nr.revenue,
        tips: nr.tips,
        dishes: nr.dishes,
        perfect: nr.perfect,
        angry: nr.angry,
        day: S.day,
        toDebt,
        keep,
        interest,
        debtLeft: Math.max(0, S.debt),
      },
      () => afterNight(),
    );
  }

  /* 日推进（#488/#485 分工）：睡牌 0.85 秒 Z 罩 + 本函数仍保留为日常推进唯一口，
   * 夜营业推进独占 boat-night 插图（goNight），两条路径互不混用；与原作「插图
   * 无控件」不冲突，因为本路径的控件在据点睡牌面板上、推进演员是睡觉罩而非插图。 */
  function sleepNextDay(): void {
    if (!S) return;
    S.day += 1;
    try {
      Farm.advanceDay(S);
    } catch {
      /* 农场推进失败时仍按新的一天继续。 */
    }
    save.save(S);
    /* 睡觉推进先落到 boot 空状态（idle 海面）再演 dayStart 对话：从据点睡牌
     * 与调试直跳共用同一条路，上一场景的界面在对话出现之前已清干净。 */
    transitionTo('boot');
    sceneFade();
    dayStart();
  }

  /* ================= 据点动作结算（旧 dispatchHubActions 等价移植） ================= */
  function weaponName(id: string): string {
    const w = DATA.weapons?.[id];
    return w?.name ? w.name : id;
  }

  function matsEnough(req: Array<{ mat: string; n: number }> | undefined): boolean {
    if (!req || !req.length) return true;
    const mats = S?.materials || {};
    for (const r of req) {
      if ((mats[r.mat] || 0) < r.n) return false;
    }
    return true;
  }

  function spendMats(req: Array<{ mat: string; n: number }> | undefined): void {
    if (!S) return;
    const mats = S.materials || {};
    for (const r of req || []) mats[r.mat] = Math.max(0, (mats[r.mat] || 0) - r.n);
    S.materials = mats;
  }

  function researchWeapon(id: string): void {
    if (!S) return;
    if (S.weapons?.[id]?.owned) {
      UI.toast('已经研发过这把武器', 'info');
      return;
    }
    const rec = DATA.weaponResearch?.find((r) => r.id === id);
    if (!rec) {
      UI.toast('没有这把武器的研发配方', 'bad');
      return;
    }
    const cost = rec.cost || 0;
    if (S.cash < cost) {
      UI.toast(`现金不足，需要 ${cost} 円`, 'bad');
      return;
    }
    if (!matsEnough(rec.req)) {
      UI.toast('材料不足', 'bad');
      return;
    }
    S.cash -= cost;
    spendMats(rec.req);
    if (!isRecord(S.weapons)) S.weapons = {};
    S.weapons[id] = { level: 1, owned: true };
    save.save(S);
    UI.toast(`研发成功：${weaponName(id)}`, 'good');
  }

  function upgradeWeapon(id: string): void {
    if (!S) return;
    const w = S.weapons?.[id];
    if (!w?.owned) {
      UI.toast('还没研发这把武器', 'bad');
      return;
    }
    const maxLv = 5;
    w.level = Math.min(maxLv, Math.max(1, Math.round(num(w.level, 1))));
    if (w.level >= maxLv) {
      UI.toast('已经满级', 'info');
      return;
    }
    const need = 2 + w.level;
    const mats = S.materials || {};
    if ((mats.scrap || 0) < need) {
      UI.toast(`金属碎片不足，需要 ${need} 个`, 'bad');
      return;
    }
    mats.scrap -= need;
    S.materials = mats;
    w.level = (w.level || 1) + 1;
    if (id === 'harpoon') {
      if (!isRecord(S.upgrades)) S.upgrades = { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 };
      S.upgrades.harpoon = Math.max(num(S.upgrades.harpoon, 1), w.level);
    }
    save.save(S);
    UI.toast(`${weaponName(id)} 强化到 Lv.${w.level}`, 'good');
  }

  function hubBuy(key: string): void {
    if (!S) return;
    const up = DATA.upgrades?.[key];
    if (!up) {
      UI.toast('没有这条升级线', 'bad');
      return;
    }
    if (!isRecord(S.upgrades)) S.upgrades = { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 };
    let cur = Math.round(num(S.upgrades[key], 1));
    if (!Number.isFinite(cur) || cur < 1) cur = 1;
    if (cur >= up.max) {
      UI.toast('已经是满级了', 'info');
      return;
    }
    const price = Array.isArray(up.prices) ? up.prices[cur] : 0;
    if (typeof price !== 'number' || S.cash < price) {
      UI.toast(`现金不足，需要 ${price} 円`, 'bad');
      return;
    }
    cur = Math.min(cur, up.max - 1);
    S.cash -= price;
    S.upgrades[key] = cur + 1;
    if (key === 'harpoon') {
      if (!isRecord(S.weapons)) S.weapons = {};
      if (!isRecord(S.weapons.harpoon)) S.weapons.harpoon = { level: cur + 1, owned: true };
      S.weapons.harpoon.level = cur + 1;
      S.weapons.harpoon.owned = true;
    }
    try {
      sfx.play('buy');
    } catch {
      /* 购买音效失败不影响结算。 */
    }
    UI.toast(`${up.name} 升级到 Lv.${cur + 1}！`, 'good');
    save.save(S);
  }

  function hubEquipAmulet(id: string): void {
    if (!S) return;
    if (!isRecord(S.amulets)) S.amulets = { owned: [], equipped: [] };
    if (!Array.isArray(S.amulets.owned)) S.amulets.owned = [];
    if (!Array.isArray(S.amulets.equipped)) S.amulets.equipped = [];
    if (S.amulets.equipped.indexOf(id) >= 0) return;
    const slots = DATA.amuletSlots && Number.isFinite(num(DATA.amuletSlots, NaN)) && num(DATA.amuletSlots, 0) > 0 ? Math.round(DATA.amuletSlots) : 3;
    if (S.amulets.equipped.length >= slots) {
      UI.toast('护符槽位已满，先卸下一件', 'bad');
      return;
    }
    S.amulets.equipped.push(id);
    if (S.amulets.owned.indexOf(id) < 0) S.amulets.owned.push(id);
    save.save(S);
    UI.toast(`已装备护符（槽位 ${S.amulets.equipped.length}/${slots}）`, 'good');
  }

  function hubUnequipAmulet(id: string): void {
    if (!S) return;
    if (!isRecord(S.amulets) || !Array.isArray(S.amulets.equipped)) return;
    S.amulets.equipped = S.amulets.equipped.filter((a) => a !== id);
    save.save(S);
    UI.toast('已卸下护符', 'info');
  }

  function hubSellMaterial(id: string): void {
    if (!S) return;
    const def = DATA.materials?.[id] || null;
    const price = def ? num(def.price, 0) : 0;
    if (!isRecord(S.materials) || !(S.materials[id] > 0) || price <= 0) {
      UI.toast('没有可卖出的该材料', 'bad');
      return;
    }
    S.materials[id] -= 1;
    S.cash += price;
    save.save(S);
    UI.toast(`卖出 ${def?.name || id}，收入 ${price} 円`, 'good');
  }

  function hubAcceptQuest(id: string): void {
    if (!S) return;
    try {
      Village.acceptQuest(S, id);
    } catch {
      UI.toast('村庄模块未加载，暂时接不了委托', 'bad');
    }
  }

  function hubClaimQuest(id: string): void {
    if (!S) return;
    let claimed = false;
    try {
      const done = Village.checkQuest(S, {}) || [];
      claimed = done.some((q) => {
        const rec = toRecord(q);
        return str(rec.id) === id || q === (id as unknown);
      });
    } catch {
      claimed = false;
    }
    if (claimed) UI.toast('领奖完成：委托已结算', 'good');
    else UI.toast('条件还没满足，先去攒攒进度', 'info');
  }

  function claimCodexCards(): void {
    if (!S) return;
    const fishes = Array.isArray(DATA.fish)
      ? DATA.fish
      : isRecord(DATA.fish)
        ? Object.keys(DATA.fish).map((id) => ({ id, ...DATA.fish[id] }))
        : [];
    const codex = isRecord(S.codex) ? S.codex : {};
    const countOf = (v: unknown): number => (v == null ? 0 : typeof v === 'number' ? v : num(toRecord(v).count, 0));
    const rewards: Record<string, number> = { shallow: 5000, mid: 12000, deep: 25000 };
    if (!isRecord(S.cards)) S.cards = { claimed: {} };
    if (!isRecord(S.cards.claimed)) S.cards.claimed = {};
    for (const zid of Object.keys(rewards)) {
      const pool = fishes.filter((f) => {
        const rec = toRecord(f);
        return rec && String(rec.zone) === zid && !rec.boss && !rec.seahorse;
      });
      const done = pool.length > 0 && pool.every((f) => countOf(codex[str(toRecord(f).id)]) > 0);
      if (done && !S.cards.claimed[zid]) {
        S.cards.claimed[zid] = 1;
        S.cash += rewards[zid];
        UI.toast(`图鉴卡册凑齐：${zid} 奖励 ${rewards[zid]} 円！`, 'good');
      }
    }
    save.save(S);
  }

  function claimDemoPhotos(): void {
    if (!S) return;
    if (!isRecord(S.achievements)) S.achievements = { claimed: {} };
    if (!isRecord(S.achievements.claimed)) S.achievements.claimed = {};
    if (S.achievements.claimed.demoPhotoTrio) {
      UI.toast('演示拍摄点奖励已经领取过了', 'info');
      return;
    }
    const spots = Array.isArray(DATA.demoPhotoSpots) ? DATA.demoPhotoSpots : [];
    const seen = isRecord(S.demoPhotos) ? S.demoPhotos : {};
    const missing = spots.filter((sp) => !seen[sp.id]);
    if (!spots.length || missing.length) {
      UI.toast(`还差 ${missing.length} 处演示拍摄点没有拍到`, 'bad');
      return;
    }
    const reward = Math.max(0, Math.round(num(DATA.demoPhotoReward, 10000)));
    S.cash = (num(S.cash, 0)) + reward;
    S.achievements.claimed.demoPhotoTrio = 1;
    save.save(S);
    UI.toast(`演示拍摄点集齐奖励 ${reward} 円！`, 'good');
  }

  function registerSeahorse(id: string): void {
    if (!S || !id) return;
    if (!isRecord(S.miniGames)) S.miniGames = { best: {}, unlocked: {}, fishmanCoin: 0, daily: {}, seahorseRegistry: { registered: [], bonusGranted: false } };
    if (!isRecord(S.miniGames.seahorseRegistry)) S.miniGames.seahorseRegistry = { registered: [], bonusGranted: false };
    if (!Array.isArray(S.miniGames.seahorseRegistry.registered)) S.miniGames.seahorseRegistry.registered = [];
    const table = Array.isArray(DATA.seahorses) ? DATA.seahorses : [];
    const def = table.find((h) => String(h.id) === String(id));
    if (!def) {
      UI.toast('没有这匹海马可以登记', 'bad');
      return;
    }
    if (S.miniGames.seahorseRegistry.registered.indexOf(id) >= 0) {
      UI.toast(`${def.name} 已经登记过了`, 'info');
      return;
    }
    S.miniGames.seahorseRegistry.registered.push(id);
    save.save(S);
    UI.toast(`${def.name} 已登记，可以参加海马赛跑`, 'good');
  }

  function dispatchHubActions(actions: unknown): void {
    if (!Array.isArray(actions)) return;
    for (const raw of actions) {
      const act = toRecord(raw);
      const a = str(act.a);
      const id = str(act.id);
      if (!a) continue;
      if (a === 'buy') hubBuy(id);
      else if (a === 'research') researchWeapon(id);
      else if (a === 'upgrade') upgradeWeapon(id);
      else if (a === 'equipw') {
        const ownedWeapon = S?.weapons?.[id];
        if (!ownedWeapon?.owned) UI.toast('还没研发这把武器', 'bad');
        else if (S) {
          S.equippedWeapon = id;
          save.save(S);
          UI.toast(`装备 ${weaponName(id)}`, 'good');
        }
      } else if (a === 'equip') hubEquipAmulet(id);
      else if (a === 'unequip') hubUnequipAmulet(id);
      else if (a === 'sell') hubSellMaterial(id);
      else if (a === 'accept') hubAcceptQuest(id);
      else if (a === 'claim') hubClaimQuest(id);
      else if (a === 'opencodex') {
        claimCodexCards();
        if (S) UI.showCodex(S);
      } else if (a === 'claimDemoPhotos') claimDemoPhotos();
      else if (a === 'registerSeahorse') registerSeahorse(id);
      else if (a === 'diveCamera') {
        startDive({ mode: 'normal' });
        try {
          Diving.useTool('camera');
        } catch {
          /* 工具启用失败不阻断潜水。 */
        }
      } else if (a === 'openAlbum') {
        if (S) UI2.showPhotoAlbum(S);
        else UI.toast('照片册未加载', 'bad');
      } else if (a === 'play') startMinigame(id);
    }
  }

  /* ================= 场景启动与跳转 ================= */
  function startDive(opts?: { mode?: string; bossId?: string | null }): void {
    if (!S) ensureDebugState();
    if (!S) return;
    /* 从任何来源（据点码头、Boss 对话、无人机、调试栏）进潜水都先经统一
     * 转场：上一场景停场且界面清净，餐厅营业外壳不会再漂进潜水画面。 */
    transitionTo('dive', opts?.mode === 'boss' ? 'boss' : 'dive');
    sceneFade();
    if (!isRecord(S.stats)) S.stats = { totalCaught: 0, totalRevenue: 0, bestNight: 0, dives: 0 };
    S.stats.dives = (S.stats.dives || 0) + 1;
    Diving.start({ S, mode: opts?.mode, bossId: opts?.bossId });
  }

  /* 陆地入口契约（与农场域约定，见回执）：mode 透传 land 进 Farm.start；
   * 农场域认了 'land' 后据点陆地农场建筑 goto 'landfarm' 即落到本函数，
   * 未认之前 Farm 以 'fish' 兜底（farm.ts start 的 kelp 二选一），永不空白。 */
  function startFarm(mode: string): void {
    if (!S) ensureDebugState();
    if (!S) return;
    transitionTo('farm', mode === 'kelp' ? 'kelp' : 'farm'); // land 与 fish 同调试栏位，无独立调试项
    Farm.start({ S, mode });
  }

  function startVillage(): void {
    if (!S) ensureDebugState();
    if (!S) return;
    transitionTo('village');
    Village.start({ S });
  }

  function startMinigame(id: string): void {
    if (!S) ensureDebugState();
    if (!S) return;
    transitionTo('minigame');
    Minigames.start({ S, id });
  }

  function startDroneDive(): void {
    if (!S) ensureDebugState();
    if (!S) return;
    let unlocked = false;
    try {
      unlocked = Village.hasDrone(S);
    } catch {
      unlocked = !!(S.quests?.done?.q2);
    }
    if (!unlocked) {
      UI.toast('无人机未解锁：在鲛人村完成柯布拉的委托后获得（任务 q2）', 'bad');
      return;
    }
    startDive({ mode: 'normal' });
    try {
      Diving.useTool('drone');
    } catch {
      /* 无人机工具启用失败不阻断潜水。 */
    }
  }

  function goHub(): void {
    if (!S) ensureDebugState();
    if (!S) return;
    /* 餐厅外壳、菜单面板与潜水 HUD 都在统一转场里清，不再逐项手写关闭
     * （以前这三行只覆盖了回据点这一条路，其它出路全漏）。 */
    transitionTo('hub');
    HubScene.start({ S });
    HubScene.setActionHandler((actions) => dispatchHubActions(actions));
    if (pendingHubPanel) {
      try {
        HubScene.openPanelById(pendingHubPanel);
      } catch {
        /* 面板打开失败时仍停留在据点。 */
      }
      pendingHubPanel = null;
    }
    save.save(S);
  }

  function goHubSpot(panelId: string): void {
    pendingHubPanel = panelId;
    goHub();
  }

  /* 停掉指定状态对应的画布场景（界面清理之外、转场前半段的另一半）。
   * restaurant 没有 stop：forceEnd 是「开始打烊熄灯」，调试跳走时只冻结当晚
   * 结果便弃场，重新进店由 Restaurant.start 整体重建；其余场景的 stop 均可
   * 幂等重复调用（帧循环收尾已先调过一次时再调一次无害）。 */
  function stopScene(prev: GameStateId): void {
    try {
      if (prev === 'dive') Diving.stop();
      else if (prev === 'hub') HubScene.stop();
      else if (prev === 'farm') Farm.stop();
      else if (prev === 'village') Village.stop();
      else if (prev === 'minigame') Minigames.stop();
      else if (prev === 'boat-night') BoatNight.stop();
      else if (prev === 'restaurant') Restaurant.forceEnd();
    } catch {
      /* 停场失败不阻断转场。 */
    }
  }

  /**
   * 场景切换的唯一入口（架构收口点）：停上一场景 → 清上一场景的全部界面 →
   * 清暂停 → 落新状态 → 同步调试栏。目的地 UI 一律在本函数返回后显式建立
   * （进餐厅先 Restaurant.start 再 syncRestaurantChrome，结算/夜晚/结局/标题
   * 在本函数后调 show* 打开自己的面板），所以每个转场点都不允许再手写
   * state = 与零散的 hide 调用——以前每处手写一份关闭清单，漏一份就有一层
   * UI 穿过切换残留到新场景（如餐厅营业外壳漂进潜水画面）。
   * 同状态转场也走这里：先停后清再由调用方重新 start，等价于原地重启该场景。
   * debugId 与 next 不同时只有两种：boss 潜水标 'boss'、海藻农场标 'kelp'。
   */
  function transitionTo(next: GameStateId, debugId: string = next): void {
    const prev = state;
    stopScene(prev);
    uiFacades.clearSceneScopedUi();
    clearPause();
    state = next;
    syncDebugNav(debugId);
  }

  function ensureDebugState(): void {
    if (S) return;
    try {
      S = save.defaultState();
      applySettings();
    } catch {
      /* Save 不可用时由各启动分支兜底。 */
    }
  }

  function jumpTo(target: string, fromDebugNav?: boolean): void {
    if (fromDebugNav) {
      ensureDebugState();
      currentBoss = null;
    }
    /* 调试跳转不再自带一套「先清屏再切场」的旁路：下面每个 case 都落到
     * 会调 transitionTo 的 start 与 go 系列入口，停场、清界面、清暂停与
     * 正常流程共用同一条路。旧旁路的问题是它调用的 hideAllScreens 根本不认识
     * 餐厅外壳这一层，所以在餐厅点调试栏潜水时营业 UI 必残留。
     * 例外：无人机未解锁时 startDroneDive 在转场前就返回，当前场景因此
     * 不会被拆掉——这与「跳转失败不破坏现状」一致，是有意语义。 */
    switch (target) {
      case 'dive': startDive({ mode: 'normal' }); break;
      case 'boss': startDive({ mode: 'boss', bossId: 'kingcrab' }); break;
      case 'farm': startFarm('fish'); break;
      case 'kelp': startFarm('kelp'); break;
      case 'landfarm': startFarm('land'); break;
      case 'village': startVillage(); break;
      case 'minigame': goHubSpot('minigames'); break;
      /* 调试直达跳过插图（#487 例外）：fromDebugNav=true 时验收需要一次到位看到
       * 餐厅图09待机起点，2.4 秒插图会挡截图判定；玩家正常路径（hub 进店、
       * 潜水结算）一律走 goNight 经 boat-night。本注即跳过依据，不回退成常态。 */
      case 'restaurant': if (fromDebugNav) { if (!S) ensureDebugState(); if (S) startRestaurantNight(); } else goNight(); break;
      case 'boat-night': goNight(); break;
      case 'shop': goHubSpot('shop'); break;
      case 'codex': goHubSpot('codex'); break;
      case 'weapons': goHubSpot('weapons'); break;
      case 'amulets': goHubSpot('amulets'); break;
      case 'materials': goHubSpot('materials'); break;
      case 'quests': goHubSpot('quests'); break;
      case 'submarine': startDive({ mode: 'normal' }); break;
      case 'camera': goHubSpot('camera'); break;
      case 'drone': startDroneDive(); break;
      case 'photos': goHubSpot('photos'); break;
      case 'sleep': sleepNextDay(); break;
      case 'hub': goHub(); break;
      case 'title': showTitleOnly(); break;
      default: goHub(); break;
    }
    try {
      UI2.syncDebugNav(target, { open: true });
    } catch {
      /* 调试栏同步失败不阻断跳转。 */
    }
  }

  /* ================= autostart 种子（旧 seedAutostart/autoStart 逐条移植） ================= */
  function seedAutostart(which: string): void {
    if (!S) return;
    if (which === 'weapons') {
      S.weapons.rifle = { level: 1, owned: true };
      S.weapons.shotgun = { level: 2, owned: true };
      S.equippedWeapon = 'shotgun';
    } else if (which === 'amulets') {
      S.amulets.owned = ['dolphin', 'sharkfang', 'ecopouch', 'goldshell'];
      S.amulets.equipped = ['dolphin', 'sharkfang', 'ecopouch'];
    } else if (which === 'materials') {
      S.materials.shell = 4;
      S.materials.iron = 2;
      S.materials.scrap = 1;
      S.fishEggs.sardine = 3;
    } else if (which === 'farm') {
      const pond = S.farm?.ponds?.[0];
      if (pond) {
        pond.unlocked = true;
        pond.fish = {
          sardine: { eggs: 0, adults: 2 },
          clownfish: { eggs: 0, adults: 1 },
        };
      }
    } else if (which === 'kelp') {
      if (S.farm && Array.isArray(S.farm.plots)) {
        const day = Math.max(1, num(S.day, 1));
        S.farm.plots[0] = { crop: 'kelp', plantedDay: day, stage: 1 };
        S.farm.plots[1] = { crop: 'kelp2', plantedDay: day, stage: 2 };
        S.farm.plots[2] = { crop: 'seagrape', plantedDay: day, stage: 1 };
        S.farm.plots[3] = { crop: 'coral', plantedDay: day, stage: 3 };
      }
    } else if (which === 'codex') {
      S.codex.sardine = { count: 7, bestStars: 3 };
      S.codex.clownfish = { count: 2, bestStars: 2 };
      S.codex.lobster = { count: 1, bestStars: 1 };
    }
  }

  function autoStart(which: string): void {
    if (which === 'dive') startDive({ mode: 'normal' });
    else if (which === 'boss') startDive({ mode: 'boss', bossId: 'kingcrab' });
    /* 调试直达跳过插图：?autostart=restaurant 是探针/截图直达营业起点的专用通道，
     * 须一次到位并直接进营业（openNow），玩家路径不经此处；想看待机图可用
     * ?autostart=boat-night 的 pending 落点。 */
    else if (which === 'restaurant') { startRestaurantNight(); Restaurant.openNow(); syncRestaurantChrome('service'); }
    else if (which === 'boat-night') goNight();
    else if (which === 'shop') goHubSpot('shop');
    else if (which === 'codex') goHubSpot('codex');
    else if (which === 'hub') goHub();
    else if (which === 'weapons') goHubSpot('weapons');
    else if (which === 'amulets') goHubSpot('amulets');
    else if (which === 'materials') goHubSpot('materials');
    else if (which === 'quests') goHubSpot('quests');
    else if (which === 'farm') startFarm('fish');
    else if (which === 'kelp') startFarm('kelp');
    else if (which === 'village') startVillage();
    else if (which === 'minigame') startMinigame('leah');
    else if (which === 'night') {
      /* autostart 直开面板也要先落状态：与 onNightDone 同路经转场，状态值
       * 与界面归属一致，画面停在 boot 期间的 idle 海面上作背景。 */
      transitionTo('night');
      UI.showNight(
        { revenue: 12400, tips: 3200, dishes: 9, perfect: 3, angry: 1, day: S?.day, toDebt: 10920, keep: 4680, interest: 5000, debtLeft: 494080 },
        () => undefined,
      );
    } else if (which === 'results') {
      transitionTo('results');
      UI.showResults(
        {
          caught: [
            { id: 'sardine', name: '沙丁鱼', price: 120, count: 6 },
            { id: 'clownfish', name: '小丑鱼', price: 350, count: 2 },
            { id: 'lobster', name: '龙虾', price: 2200, count: 1 },
          ],
          total: 3620,
          cash: 0,
          oxygenLeft: 42,
          hpLeft: 3,
          dead: false,
          time: 95,
        },
        () => undefined,
      );
    }
  }

  /* ================= 画布、尺寸与输入 ================= */
  function setupHiDPI(): void {
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  function resize(): void {
    const root = document.getElementById('game-root');
    if (!root) return;
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    root.style.transform = `translate(-50%, -50%) scale(${s})`;
  }

  function canvasPos(e: MouseEvent): { x: number; y: number } {
    if (!canvas) return { x: 0, y: 0 };
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (W / r.width),
      y: (e.clientY - r.top) * (H / r.height),
    };
  }

  /* ================= 暂停 ================= */
  const PAUSABLE_STATES: GameStateId[] = ['dive', 'restaurant', 'farm', 'village', 'minigame', 'hub'];

  function isPaused(): boolean {
    return paused;
  }

  function syncPausedTopBar(): void {
    uiProjection.topBar.paused = paused;
  }

  function setPaused(on: boolean): void {
    if (on) {
      if (!PAUSABLE_STATES.includes(state)) return;
      paused = true;
      syncPausedTopBar();
      return;
    }
    paused = false;
    syncPausedTopBar();
  }

  function togglePause(): void {
    setPaused(!paused);
  }

  function clearPause(): void {
    paused = false;
    timeScale = 1;
    syncPausedTopBar();
  }

  function bindGlobalInput(): void {
    if (inputBound) return;
    inputBound = true;
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.code === 'KeyP' && !e.repeat) {
        togglePause();
        return;
      }
      if (state === 'boat-night') BoatNight.onKey(e);
      else if (state === 'restaurant') Restaurant.onKey(e);
      else if (state === 'farm') Farm.onKey(e as unknown as KeyLike);
      else if (state === 'village') Village.onKey(e as unknown as KeyLike);
      else if (state === 'minigame') Minigames.onKey(e);
    });
    if (canvas) {
      canvas.addEventListener('click', (e: MouseEvent) => {
        const p = canvasPos(e);
        if (state === 'restaurant') Restaurant.onClick(p.x, p.y);
        else if (state === 'farm') Farm.onClick(p.x, p.y);
        else if (state === 'village') Village.onClick(p.x, p.y);
        else if (state === 'minigame') Minigames.onClick(p.x, p.y);
        else if (state === 'dive') Diving.onClick(p.x, p.y);
      });
    }
  }

  /* ================= 主循环 ================= */
  function drawIdleSea(): void {
    if (!ctx) return;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a3d5c');
    g.addColorStop(1, '#02141f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(140,210,240,0.25)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 14; i += 1) {
      const y = H - ((idleT * 40 + i * 90) % (H + 80));
      const x = (i * 173 + Math.sin(idleT * 1 + i) * 30) % W;
      ctx.beginPath();
      ctx.arc(x, y, 4 + (i % 5) * 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawHubScene(): void {
    if (!ctx) return;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a3d5c');
    g.addColorStop(1, '#02141f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(20,50,75,0.9)';
    ctx.fillRect(W / 2 - 220, H - 260, 440, 180);
    ctx.fillStyle = 'rgba(255,207,92,0.85)';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🐟 蓝洞寿司店 · 据点', W / 2, H - 200);
    ctx.textAlign = 'left';
  }

  function frame(t: number): void {
    requestAnimationFrame(frame);
    if (!ctx) return;
    const dt = Math.min(0.05, lastT ? (t - lastT) / 1000 : 0.016);
    lastT = t;
    idleT += dt;
    const target = paused ? 0 : 1;
    const step = dt / 0.55;
    if (timeScale < target) timeScale = Math.min(target, timeScale + step);
    else if (timeScale > target) timeScale = Math.max(target, timeScale - step);
    const sdt = dt * timeScale;

    if (state === 'dive') {
      Diving.update(sdt);
      Diving.render(ctx);
      UI.hud('dive', Diving.hudData);
      if (Diving.finished) onDiveDone();
    } else if (state === 'boat-night') {
      BoatNight.update(sdt);
      BoatNight.render(ctx);
      if (BoatNight.finished) finishBoatNight();
    } else if (state === 'restaurant') {
      // 阶段同步：画布黄钮直开（onClick 调 openBusiness）不经组合根，
      // 外壳阶段只在事件点写，这里每帧以场景 phase 为准收口一次——
      // pending→open 时切 service（横幅随之消失），open 时顺带镜像当晚好评计数。
      const phase = Restaurant.debugState.phase;
      if (phase === 'open' && uiProjection.restaurantChrome.mode !== 'service') {
        syncRestaurantChrome('service');
      }
      if (uiProjection.restaurantChrome.visible && uiProjection.restaurantChrome.mode === 'service') {
        uiProjection.restaurantChrome.goodReviews = Restaurant.debugState.goodReviews;
      }
      Restaurant.update(sdt);
      Restaurant.render(ctx);
      if (Restaurant.finished) onNightDone();
    } else if (state === 'farm') {
      Farm.update(sdt);
      Farm.render(ctx);
      if (Farm.finished) {
        Farm.stop();
        goHub();
      }
    } else if (state === 'village') {
      Village.update(sdt);
      Village.render(ctx);
      if (Village.finished) {
        const goto = Village.result?.goto;
        Village.stop();
        if (goto?.minigame) startMinigame(goto.minigame);
        else goHub();
      }
    } else if (state === 'minigame') {
      Minigames.update(sdt);
      Minigames.render(ctx);
      if (Minigames.finished) {
        Minigames.stop();
        goHub();
      }
    } else if (state === 'title' || state === 'boot') {
      drawIdleSea();
    } else if (state === 'hub') {
      HubScene.update(sdt);
      HubScene.render(ctx);
      if (HubScene.finished) {
        const r = HubScene.result || {};
        if (Array.isArray(r.actions) && r.actions.length) dispatchHubActions(r.actions);
        HubScene.stop();
        if (r.goto === 'sleep') {
          /* 落 boot 状态与界面清理在 sleepNextDay 的转场里统一处理，
           * 这里不再手写 state = 'boot' 让它绕过转场入口。 */
          sleepNextDay();
        } else if (r.goto) jumpTo(r.goto);
        else goHub();
      }
    }
    // results/night/ending：canvas 保留上一帧画面当背景，不重绘。
  }

  function startFrameLoop(): void {
    if (frameStarted) return;
    frameStarted = true;
    requestAnimationFrame(frame);
  }

  /* ================= 兼容全局与 Game 门面 ================= */
  const Game: CompatGameFacade = {
    get state(): string {
      return state;
    },
    get S(): GameState | null {
      return S;
    },
    jump(target: string, fromDebugNav?: boolean): void {
      jumpTo(target, !!fromDebugNav);
    },
    goHub(): void {
      goHub();
    },
    drawPixelated: (targetCtx, im, sx, sy, sw, sh, dx, dy, dw, dh) => drawPixelated(targetCtx, im, sx, sy, sw, sh, dx, dy, dw, dh),
    pixelSize(): number {
      return pixelSize;
    },
    modelFrame(key: string, w: number, h: number, tSec?: number, anim?: string): HTMLCanvasElement | null {
      return modelPort.modelFrame(key, w, h, tSec, anim);
    },
    modelHas(key: string): boolean {
      return modelPort.modelHas(key);
    },
    setPixelSize(n: number): void {
      setPixelSize(n);
    },
    boot(): void {
      boot();
    },
  };

  function registerGlobals(): void {
    window.Game = Game;
    window.UI = UI;
    window.UI2 = UI2;
    window.Save = save;
    window.DATA = DATA;
    window.MODEL_SPECS = specs as unknown as Record<string, unknown>;
    window.THREE = THREE;
    window.__MODEL3D__ = MODEL_BUILDERS;
    window.Model3D = model3d;
    window.Actors = actors;
    window.SFX = sfx;
    window.Diving = Diving;
    window.Restaurant = Restaurant;
    window.Farm = Farm;
    window.Village = Village;
    window.Minigames = Minigames;
    window.HubScene = HubScene;
    window.BoatNight = BoatNight;
  }

  /* ================= Vue 挂载（由组合根创建应用，main.ts 只调用 createRuntime） ================= */
  function mountVue(): void {
    const app = createApp(App, {
      deps: uiFacades.iconDeps,
      data: DATA,
      onAdvanceDialog: () => uiFacades.advanceDialog(),
      onPlaySfx: (name: string) => {
        try {
          sfx.play(name);
        } catch {
          /* 声音失败不阻断界面。 */
        }
      },
      /* 顶栏三个开关都读 uiProjection.topBar 而不是这里的普通闭包：像素粒度、音效与暂停
       * 都是 let 变量，Vue 的 computed 跟踪不到它们，必须由状态写入方同步到响应式投影。 */
      soundOn: () => uiProjection.topBar.soundOn,
      onToggleSound: () => {
        const on = !(sfx.enabled === true);
        setSoundEnabled(on);
      },
      pixelLabel: () => uiProjection.topBar.pixelText,
      onOpenPixelSettings: (event: MouseEvent) => {
        UI.showPixelSettings({
          value: pixelSize,
          sizes: [...PIXEL_SIZES],
          fromEl: event.currentTarget as HTMLElement | null,
          onPick: (n: number) => setPixelSize(n),
        });
      },
      onDebugNav: (id: string) => jumpTo(id, true),
      paused: () => uiProjection.topBar.paused,
      onResume: () => setPaused(false),
      onPauseHub: () => {
        /* 清暂停在 goHub 的转场里统一处理，本回调只表达「回据点」。 */
        goHub();
      },
      /* 潜水 HUD「结束潜水」按钮：先清暂停（否则 timeScale 停在 0 时主控帧会一直读到
       * 已结束的潜水却不推进结算显示，与回据点按钮同一处理），再让潜水场景以
       * finish(false) 收尾；主循环下一帧检测到 finished 后走 onDiveDone 进结算屏。 */
      onEndDive: () => {
        clearPause();
        Diving.endDive();
      },
      onMenuConfirm: (payload: MenuConfirmPayload) => syncMenuPayload(payload),
      onMenuStartService: (payload: MenuConfirmPayload) => startServiceFromMenu(payload),
      onRestaurantTab: (tabId: string) => {
        if (tabId === 'menu') {
          openMenuPanel();
          return;
        }
        UI.toast('该功能尚未开放', 'info');
      },
    });
    app.mount('#ui-layer');
  }

  /* ================= 启动 ================= */
  function boot(): void {
    canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
    ctx = canvas?.getContext('2d') || null;
    setupHiDPI();
    uiFacades.resetForInit();
    const savedPeek = save.load();
    if (savedPeek && isRecord(savedPeek.settings) && typeof savedPeek.settings.sound === 'boolean') {
      sfx.setEnabled(savedPeek.settings.sound);
      uiProjection.topBar.soundOn = savedPeek.settings.sound;
    }
    /* 标题页还没建 S 就先用存档里的粒度点亮顶栏，否则玩家在标题屏开像素设置改的粒度
     * 会被随后 applySettings 用默认档的 settings.pixelSize（undefined）覆盖回去；
     * applySettings 只认 S.settings 一份，此处把 peek 到的粒度预置为 pixelChoice，
     * 等 onTitleAction 新建默认档时也能优先保留玩家选过的粒度。 */
    if (savedPeek && isRecord(savedPeek.settings) && typeof savedPeek.settings.pixelSize === 'number' && Number.isFinite(savedPeek.settings.pixelSize)) {
      pixelChoice = normalizePixelSize(savedPeek.settings.pixelSize);
      applyPixelSize(pixelChoice);
    }
    bindGlobalInput();
    resize();
    window.addEventListener('resize', resize);

    /* 启动即落在 title 状态并与所有转场共用同一入口：resetForInit 只清
     * 投影，transitionTo 负责定状态与同步调试栏，showTitle 在其后打开。 */
    transitionTo('title');
    const params = new URLSearchParams(location.search);
    const auto = params.get('autostart');
    if (auto) {
      S = save.defaultState();
      applySettings();
      seedAutostart(auto);
      window.setTimeout(() => autoStart(auto), 300);
    } else {
      UI.showTitle(onTitleAction);
    }
    startFrameLoop();
  }

  registerGlobals();
  mountVue();
  boot();

  return Game;
}
