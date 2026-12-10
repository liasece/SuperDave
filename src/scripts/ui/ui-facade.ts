/**
 * Vue 界面门面工厂 — 旧 UI/UI2 的命令式入口与响应式投影之间的唯一桥梁。
 *
 * 为什么不让 Vue 组件直接响应业务调用：主控和场景仍按旧签名调用
 * UI/UI2 方法，门面在这里把数据写入统一投影、维护回调与动画计时，
 * 组件只读取投影渲染。这样逻辑层不需要知道 Vue 的存在，
 * 也能避免重新引入命令式 DOM 树和跨模块全局查找。
 *
 * 两个 HUD 体系保持分工：UI.hud 只处理潜水专属 HUD，UI2.hud 只处理
 * 通用 HUD，二者同时写入投影但互不覆盖。zoneBanner、sceneFade、
 * rewardFly 与 feedbackBurst 则与旧实现一样共用 UI 一套实现，
 * UI2 侧只转发到同一批函数，避免横幅去重与动画计时出现两份状态。
 */
import { defaultRestaurantChrome, nextFeedbackId, nextFlyId, nextToastId, uiProjection } from '../stores/ui-projection';
import type { HudEntry } from '../stores/ui-projection';
import type { CompatUiFacade, CompatUi2Facade } from '../support/globals';
import type { GameData, GameState } from '../support/types';
import type { SaveApi } from '../data/save';
import type { SfxApi } from '../data/sfx';
import type { ActorsApi, ModelFramePort } from '../support/ports';
import type { Model3DApi } from '../render3d/model3d';
import { clamp, fmtTime, num, pickNum, yen } from './ui-format';
import { advanceDialog, bindUiDialogKeyboard, hideDialog, resetDialogForInit, showDialog } from './ui-dialog';
import {
  clearAllPanelHandlers,
  invokeConfirmAction,
  invokeFullClose,
  invokeModalClose,
  getPixelValue,
  invokePixelPick,
  invokeTitleAction,
  setConfirmAction,
  setFullCloseHandler,
  setMenuActionHandler,
  setModalCloseHandler,
  setPixelPick,
  setRestaurantTabHandler,
  setTitleAction,
} from './ui-panels';
import type { UiIconDeps } from './ui-icon';
import type { DiveHudState } from '../stores/ui-projection';

/* 潜水 HUD 六字段（#46/#59/#175/#208）已并入 stores/ui-projection 的 DiveHudState
 * 单一事实源（oxygenRatio/warningShow/warningText/weaponIcon/slotMain/slotAuxiliary），
 * 本导出仅保留 DiveHudVue/EffectsLayer 既有 diveHudExt 消费点不改签名。 */
export type DiveHudExtState = DiveHudState;
export function diveHudExt(): DiveHudExtState {
  return uiProjection.diveHud;
}

/* 硬编码调试开关：允许用 ?debugHud=1 打开顶部调试条做数值对照（通过 DiveHud 自行读取）。 */
export const DIVE_HUD_DEBUG: boolean = (() => {
  try {
    return new URLSearchParams(window.location.search).get('debugHud') === '1';
  } catch {
    return false;
  }
})();

export interface UiFacadeDeps {
  data: GameData;
  save: SaveApi;
  sfx: SfxApi;
  actors: ActorsApi;
  model: ModelFramePort;
  model3d: Model3DApi | null;
  getState?: () => GameState | null;
  onDebugNavGo?: (id: string, name: string) => void;
}

export interface UiFacades {
  UI: CompatUiFacade;
  UI2: CompatUi2Facade;
  iconDeps: UiIconDeps;
  advanceDialog(): void;
  hideDialog(): void;
  resetForInit(): void;
  /**
   * 清除全部「场景作用域」UI（停留在当前场景才有效的那一层）：面板、双 HUD、
   * 对话框、餐厅外壳、捕获卡、区域横幅、奖励飞入与反馈爆发。
   * 场景切换时由主控统一在转场入口调用一次，目的地 UI 在调用之后再显式建立；
   * 全局 UI（toast、sceneFade、调试栏、顶栏开关）不在清理范围内。
   */
  clearSceneScopedUi(): void;
}

const MODE_LABEL: Record<string, string> = {
  dive: '潜水', farm: '养鱼场', pond: '养鱼场',
  kelp: '海藻农场', village: '鲛人村', minigame: '迷你游戏', mini: '迷你游戏',
  restaurant: '营业中', shop: '商店', hub: '据点', photo: '拍照模式',
  camera: '拍照模式', drone: '无人机', boat: '船上',
};

const MODE_ICON: Record<string, string> = {
  dive: 'ui:icon_oxygen',
  farm: 'ui:icon_chest', pond: 'ui:icon_chest', kelp: 'ui:icon_chest',
  village: 'ui:icon_key', minigame: 'ui:icon_star', mini: 'ui:icon_star',
  restaurant: 'ui:icon_restaurant', shop: 'ui:icon_shop', hub: 'ui:icon_boat',
  photo: 'ui:icon_star', camera: 'ui:icon_star', drone: 'ui:icon_bubble',
};

const PHASE_NAME: Record<string, string> = {
  morning: '早上', afternoon: '下午', night: '夜晚',
};

export const DEBUG_NAV_ENTRIES = [
  { id: 'title', name: '标题', ico: '🏠' },
  { id: 'hub', name: '据点', ico: '🏪' },
  { id: 'dive', name: '潜水', ico: '🤿' },
  { id: 'boss', name: 'Boss', ico: '🦀' },
  { id: 'restaurant', name: '餐厅', ico: '🍣' },
  { id: 'farm', name: '养鱼场', ico: '🐟' },
  { id: 'kelp', name: '海藻场', ico: '🌿' },
  { id: 'village', name: '鲛人村', ico: '🏘️' },
  { id: 'minigame', name: '迷你游戏', ico: '🎮' },
  { id: 'shop', name: '商店', ico: '🛒' },
  { id: 'codex', name: '图鉴', ico: '📖' },
  { id: 'weapons', name: '武器', ico: '🔫' },
  { id: 'amulets', name: '护符', ico: '📿' },
  { id: 'materials', name: '材料', ico: '💎' },
  { id: 'quests', name: '任务', ico: '📜' },
  { id: 'camera', name: '相机', ico: '📷' },
  { id: 'drone', name: '无人机', ico: '🛸' },
  { id: 'photos', name: '照片册', ico: '🖼️' },
  { id: 'sleep', name: '睡觉', ico: '😴' },
] as const;

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function codexCount(v: unknown): number {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  if (isObj(v)) return Number(v.count) || 0;
  return 0;
}

function codexStars(v: unknown): number {
  return isObj(v) ? Number(v.bestStars) || 0 : 0;
}

export function createUiFacades(deps: UiFacadeDeps): UiFacades {
  const iconDeps: UiIconDeps = {
    actors: deps.actors,
    model: deps.model,
    model3d: deps.model3d,
  };

  let lastBannerName = '';
  let lastBannerAt = 0;
  let lastBannerDepth = 0;
  let bannerRollToken = 0;
  let bannerTimer: ReturnType<typeof setTimeout> | null = null;
  let fadeTimer: ReturnType<typeof setTimeout> | null = null;
  let debugNavOpenTimer: ReturnType<typeof setTimeout> | null = null;
  let lastZone = '';

  const play = (name: string): void => {
    try {
      deps.sfx.play(name);
    } catch {
      /* 音效失败不影响界面流程。 */
    }
  };

  bindUiDialogKeyboard(play);

  function modelHas(key: string): boolean {
    try {
      return !!deps.model.modelHas(key);
    } catch {
      return false;
    }
  }

  function hasSave(): boolean {
    try {
      if (deps.save.load()) return true;
    } catch {
      /* 存档解析失败按无存档处理。 */
    }
    try {
      return !!localStorage.getItem('dave_demo_save_v2') || !!localStorage.getItem('dave_demo_save_v1');
    } catch {
      return false;
    }
  }

  function genericHudSpec(mode: string, raw: unknown): HudEntry[] {
    const d = isObj(raw) ? raw : {};
    const spec: HudEntry[] = [];
    const m = String(mode || '');
    const label = d.title != null ? String(d.title) : (MODE_LABEL[m] || m);
    if (label) {
      spec.push({
        key: 'mode', kind: 'text', icon: MODE_ICON[m] || 'ui:icon_bubble',
        text: label, fill: 0, valueText: '', hp: 0, hpMax: 0, low: false, critical: false, full: false,
      });
    }

    const oxygen = pickNum(d, ['oxygen', 'o2', 'air']);
    const oxygenMax = pickNum(d, ['oxygenMax', 'o2Max', 'airMax']);
    if (oxygen != null || oxygenMax != null) {
      const om = oxygenMax != null && oxygenMax > 0 ? oxygenMax : 100;
      const ov = oxygen != null ? oxygen : om;
      spec.push({
        key: 'oxygen', kind: 'bar', icon: 'ui:icon_oxygen',
        text: Math.round(ov) + ' 秒',
        fill: clamp(ov / om, 0, 1),
        valueText: Math.round(ov) + ' 秒',
        hp: 0, hpMax: 0,
        low: om > 0 && ov / om <= 0.25,
        critical: om > 0 && ov / om <= 0.15,
        full: false,
      });
    }

    const hp = pickNum(d, ['hp', 'health']);
    const hpMax = pickNum(d, ['hpMax', 'maxHp', 'healthMax']);
    if (hp != null || hpMax != null) {
      const hm = hpMax != null && hpMax > 0 ? Math.round(hpMax) : 3;
      spec.push({
        key: 'hp', kind: 'hearts', icon: '',
        text: '', fill: 0, valueText: '',
        hp: clamp(Math.round(hp == null ? hm : hp), 0, hm), hpMax: hm,
        low: false, critical: false, full: false,
      });
    }

    if (typeof d.depth === 'number' && Number.isFinite(d.depth)) {
      spec.push({
        key: 'depth', kind: 'text', icon: 'ui:icon_boat',
        text: '深度 ' + Math.max(0, Math.round(d.depth)) + 'm',
        fill: 0, valueText: '', hp: 0, hpMax: 0, low: false, critical: false, full: false,
      });
    }

    if (d.zone != null && String(d.zone)) {
      spec.push({
        key: 'zone', kind: 'text', icon: '',
        text: String(d.zone), fill: 0, valueText: '', hp: 0, hpMax: 0,
        low: false, critical: false, full: false,
      });
    }

    const cash = pickNum(d, ['cash', 'money']);
    if (cash != null) {
      spec.push({
        key: 'cash', kind: 'text', icon: 'ui:icon_money',
        text: '现金 ' + yen(cash), fill: 0, valueText: '', hp: 0, hpMax: 0,
        low: false, critical: false, full: false,
      });
    }

    const carryW = pickNum(d, ['carryWeight', 'carry', 'weight', 'load']);
    const carryC = pickNum(d, ['carryCap', 'weightMax', 'loadMax']);
    if (carryW != null || carryC != null) {
      const cw = carryW == null ? 0 : Math.round(carryW);
      const cc = carryC == null ? 30 : Math.round(carryC);
      spec.push({
        key: 'carry', kind: 'text', icon: 'ui:icon_chest',
        text: '载重 ' + cw + '/' + cc + 'kg',
        fill: 0, valueText: '', hp: 0, hpMax: 0,
        low: false, critical: false, full: cc > 0 && cw >= cc,
      });
    }

    const day = pickNum(d, ['day']);
    if (day != null) {
      const phaseName = d.phase != null ? PHASE_NAME[String(d.phase)] : undefined;
      const ph = phaseName ? ' · ' + phaseName : '';
      spec.push({
        key: 'day', kind: 'text', icon: 'ui:icon_timer',
        text: '第 ' + Math.round(day) + ' 天' + ph,
        fill: 0, valueText: '', hp: 0, hpMax: 0, low: false, critical: false, full: false,
      });
    }

    const t = pickNum(d, ['time', 'timeLeft', 'timer', 'left']);
    if (t != null) {
      spec.push({
        key: 'time', kind: 'text', icon: 'ui:icon_timer',
        text: fmtTime(t), fill: 0, valueText: '', hp: 0, hpMax: 0,
        low: false, critical: false, full: false,
      });
    }

    const trust = pickNum(d, ['trust']);
    if (trust != null) {
      spec.push({
        key: 'trust', kind: 'text', icon: 'ui:icon_key',
        text: '信任 ' + Math.round(trust), fill: 0, valueText: '', hp: 0, hpMax: 0,
        low: false, critical: false, full: false,
      });
    }

    const score = pickNum(d, ['score', 'points']);
    if (score != null) {
      spec.push({
        key: 'score', kind: 'text', icon: 'ui:icon_star',
        text: '得分 ' + String(Math.round(score)).replace(/\B(?=(\d{3})+(?!\d))/g, ','),
        fill: 0, valueText: '', hp: 0, hpMax: 0, low: false, critical: false, full: false,
      });
    }

    const combo = pickNum(d, ['combo']);
    if (combo != null) {
      spec.push({
        key: 'combo', kind: 'text', icon: '',
        text: '连击 ×' + Math.round(combo), fill: 0, valueText: '', hp: 0, hpMax: 0,
        low: false, critical: false, full: false,
      });
    }

    if (d.stage != null && String(d.stage)) {
      spec.push({
        key: 'stage', kind: 'text', icon: '',
        text: String(d.stage), fill: 0, valueText: '', hp: 0, hpMax: 0,
        low: false, critical: false, full: false,
      });
    }

    const items = Array.isArray(d.items) ? d.items : [];
    items.forEach((rawItem, i) => {
      const it = isObj(rawItem) ? rawItem : {};
      const entry: HudEntry = {
        key: 'x' + i,
        kind: 'text',
        icon: typeof it.icon === 'string' ? it.icon : '',
        text: it.text != null ? String(it.text) : '',
        fill: 0, valueText: '', hp: 0, hpMax: 0,
        low: false, critical: false, full: false,
      };
      if (isObj(it.bar)) {
        const bMax = num(it.bar.max, 1) || 1;
        const bVal = clamp(num(it.bar.v, 0), 0, bMax);
        entry.kind = 'bar';
        entry.fill = clamp(bVal / bMax, 0, 1);
        entry.valueText = entry.text;
        entry.low = it.bar.low != null ? !!it.bar.low : bVal / bMax <= 0.25;
        entry.critical = it.bar.critical != null ? !!it.bar.critical : bVal / bMax <= 0.15;
      }
      spec.push(entry);
    });

    return spec;
  }

  function closeModalSilently(): void {
    uiProjection.panel.id = null;
    uiProjection.panel.S = null;
    uiProjection.results = null;
    uiProjection.night = null;
    uiProjection.photoAlbum = null;
    uiProjection.menu = null;
    invokeModalClose(null);
  }

  function closeFullSilently(): void {
    if (uiProjection.panel.id === 'title' || uiProjection.panel.id === 'ending') {
      uiProjection.panel.id = null;
      uiProjection.panel.S = null;
    }
    uiProjection.ending = null;
    invokeFullClose(null);
  }

  /**
   * 场景作用域 UI 的唯一关闭入口（架构收口点）。
   *
   * 以前每个转场点各自记得关自己那一份 UI（goHub 关餐厅外壳、hideAllScreens
   * 关面板与潜水 HUD、onNightDone 关餐厅外壳……），漏写一处就有一层 UI
   * 穿过场景切换存活下来，例如在餐厅点潜水时营业外壳（RestaurantChrome）
   * 仍留在潜水画面上。现在显隐归属写死在这里一处：主控的每次转场先调用
   * 本函数，目的地 UI 再在之后显式建立（syncRestaurantChrome、showResults、
   * 每帧 hud 喂数等），任何新增的场景级界面状态必须先登记进本函数。
   * toast 与 sceneFade 是跨场景通道（转场后的反馈、转场黑场本身），故意保留；
   * 面板关闭回调统一以 null 静默触发（只有 back/continue/restart 等显式动作
   * 才回调宿主），转场不会误触结算后继流程。
   */
  function clearSceneScopedUi(): void {
    closeModalSilently();
    closeFullSilently();
    hideDialog();
    uiProjection.diveHud.visible = false;
    uiProjection.genericHudVisible = false;
    uiProjection.genericHudEntries = [];
    uiProjection.genericHudHint = '';
    /* 餐厅外壳是本次事故的残留层：reset 时整片回默认态（visible=false），
     * 重新进餐厅由 syncRestaurantChrome 整体覆写，不靠逐字段记着关。 */
    uiProjection.restaurantChrome = defaultRestaurantChrome();
    uiProjection.captureCard = null;
    uiProjection.zoneBanner.show = false;
    bannerRollToken += 1;
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = null;
    lastBannerName = '';
    lastBannerAt = 0;
    lastBannerDepth = 0;
    lastZone = '';
    uiProjection.vignetteOn = false;
    uiProjection.pixel = null;
    setPixelPick(null, getPixelValue());
    uiProjection.confirmResetOpen = false;
    setConfirmAction(null);
    uiProjection.feedbacks.splice(0, uiProjection.feedbacks.length);
    uiProjection.rewardFlies.splice(0, uiProjection.rewardFlies.length);
  }

  function openModal(id: Exclude<typeof uiProjection.panel.id, null>): void {
    closeModalSilently();
    uiProjection.panel.id = id;
  }

  function toast(text: string, type?: string): void {
    const t = type === 'good' || type === 'bad' ? type : 'info';
    const id = nextToastId();
    uiProjection.toasts.push({ id, text: text != null ? String(text) : '', type: t, shown: false });
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
    const show = (): void => {
      const item = uiProjection.toasts.find((x) => x.id === id);
      if (item) item.shown = true;
    };
    if (raf) raf(() => raf(show));
    else show();
    setTimeout(() => {
      const item = uiProjection.toasts.find((x) => x.id === id);
      if (item) item.shown = false;
      setTimeout(() => {
        const idx = uiProjection.toasts.findIndex((x) => x.id === id);
        if (idx >= 0) uiProjection.toasts.splice(idx, 1);
      }, 380);
    }, 2800);
  }

  function clearToasts(): void {
    uiProjection.toasts.splice(0, uiProjection.toasts.length);
  }

  function zoneBanner(name: string, sub?: string): void {
    if (name == null || String(name) === '') return;
    const n = String(name);
    const now = Date.now();
    if (n === lastBannerName && now - lastBannerAt < 4200) return;
    lastBannerName = n;
    lastBannerAt = now;
    uiProjection.zoneBanner.name = n;
    uiProjection.zoneBanner.sub = sub != null ? String(sub) : '';
    uiProjection.zoneBanner.show = true;
    uiProjection.zoneBanner.key += 1;

    bannerRollToken += 1;
    const token = bannerRollToken;
    const m = sub != null ? String(sub).match(/^(.*?)(\d+)(\D*)$/) : null;
    if (m) {
      const target = Number.parseInt(m[2], 10);
      const from = lastBannerDepth;
      lastBannerDepth = target;
      if (target !== from) {
        const t0 = Date.now();
        const step = (): void => {
          if (token !== bannerRollToken) return;
          const k = Math.min(1, (Date.now() - t0) / 900);
          const eased = 1 - Math.pow(1 - k, 3);
          uiProjection.zoneBanner.sub = m[1] + Math.round(from + (target - from) * eased) + m[3];
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }

    if (bannerTimer) clearTimeout(bannerTimer);
    /* 演示时长 4.35 秒（#211/#395）：与捕获卡 4.2 秒同长易叠层，正式版应缩至约 1.6 秒
     * 或与捕获卡互斥排队；当前互斥由 EffectsLayer 的渲染优先级承担（捕获卡优先时
     * 压住 zone 横幅），确认策略前先标注演示值，不抢跑改短。 */
    bannerTimer = setTimeout(() => {
      uiProjection.zoneBanner.show = false;
    }, 4350);
  }

  function sceneFade(): void {
    uiProjection.sceneFade.active = true;
    uiProjection.sceneFade.key += 1;
    if (fadeTimer) clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => {
      uiProjection.sceneFade.active = false;
    }, 1150); // 与 CSS scene-fade 1.1s 总时长对齐（原 800ms 会在淡出段中途切断动画）
  }

  function feedbackBurst(win: boolean, text?: string): void {
    const id = nextFeedbackId();
    uiProjection.feedbacks.push({
      id,
      win: !!win,
      text: text != null ? String(text) : win ? '★ 成功！' : '✕ 失败',
    });
    setTimeout(() => {
      const idx = uiProjection.feedbacks.findIndex((x) => x.id === id);
      if (idx >= 0) uiProjection.feedbacks.splice(idx, 1);
    }, 1850); // 与 CSS mini-feedback 1.8s 总时长对齐，避免在淡出段中途消失
  }

  function rewardFly(opts?: unknown): void {
    const o = isObj(opts) ? opts : {};
    const fromRaw = isObj(o.from) ? o.from : null;
    const toRaw = isObj(o.to) ? o.to : null;
    const from = fromRaw && Number.isFinite(Number(fromRaw.x)) && Number.isFinite(Number(fromRaw.y))
      ? { x: Number(fromRaw.x), y: Number(fromRaw.y) }
      : { x: 640, y: 360 };
    const toEl = (o.toEl as HTMLElement | null | undefined) ?? null;
    const bumpEl = (o.bumpEl as HTMLElement | null | undefined) ?? null;
    const to = toRaw && Number.isFinite(Number(toRaw.x)) && Number.isFinite(Number(toRaw.y))
      ? { x: Number(toRaw.x), y: Number(toRaw.y) }
      : { x: 100, y: 40 };
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const arc = Math.min(160, Math.max(40, Math.abs(dx) * 0.3));
    const stars = clamp(Math.round(Number(o.stars) || 0), 0, 5);
    const id = nextFlyId();
    uiProjection.rewardFlies.push({
      id,
      fromX: from.x,
      fromY: from.y,
      toX: to.x,
      toY: to.y,
      arc,
      icon: typeof o.icon === 'string' ? o.icon : '',
      text: o.text != null ? String(o.text) : '',
      stars,
      toEl: toEl ?? null,
      bumpEl: bumpEl ?? null,
    });
    /* 兜底清理只对齐到飞行时长（WAAPI 1000ms + 宽限）：落点回弹由 EffectsLayer
     * 的 finish 独占触发，此处不再重复加 hud-bump——原两边各弹一次会在 1400ms 再跳一下。 */
    setTimeout(() => {
      const idx = uiProjection.rewardFlies.findIndex((x) => x.id === id);
      if (idx >= 0) uiProjection.rewardFlies.splice(idx, 1);
    }, 1050);
  }

  function claimCodexCardsInUi(S: GameState | null): void {
    if (!S) return;
    const fishes = Object.entries(deps.data.fish || {}).map(([id, f]) => ({
      id,
      name: f.name,
      zone: String(f.zone || ''),
      boss: !!f.boss,
      seahorse: !!f.seahorse,
      price: Number(f.price) || 0,
      desc: f.desc || '',
    }));
    const codex = isObj(S.codex) ? S.codex : {};
    const CARD_BONUS: Record<string, number> = { shallow: 5000, mid: 12000, deep: 25000 };
    const ZONE_NAMES: Record<string, string> = { shallow: '浅海', mid: '中海', deep: '深海' };
    const claimed = isObj(S.cards?.claimed) ? S.cards.claimed : {};
    for (const zid of ['shallow', 'mid', 'deep']) {
      const pool = fishes.filter((f) => f.zone === zid && !f.boss && !f.seahorse);
      if (!pool.length) continue;
      const done = pool.every((f) => codexCount(codex[f.id]) > 0);
      if (done && !claimed[zid]) {
        claimed[zid] = 1;
        if (Number.isFinite(Number(S.cash))) S.cash += CARD_BONUS[zid];
        try {
          deps.save.save(S);
        } catch {
          /* 存档失败不阻断图鉴显示。 */
        }
        toast('Marinca 卡册凑齐：' + (ZONE_NAMES[zid] || zid) + '分区奖励 ' + yen(CARD_BONUS[zid]) + '！', 'good');
      }
    }
    if (!S.cards) S.cards = { claimed };
    else S.cards.claimed = claimed;
  }

  const UI: CompatUiFacade = {
    init(): void {
      resetDialogForInit();
      clearAllPanelHandlers();
      /* 场景作用域清理统一走 clearSceneScopedUi（唯一入口），此处只补 init
       * 独有的黑场计时复位，不再逐字段手写一遍关闭清单。 */
      clearSceneScopedUi();
      if (fadeTimer) clearTimeout(fadeTimer);
      fadeTimer = null;
      uiProjection.sceneFade.active = false;
      uiProjection.title.hasSave = hasSave();
    },

    hud(mode: string, data?: unknown): void {
      if (mode !== 'dive') {
        uiProjection.diveHud.visible = false;
        uiProjection.vignetteOn = false;
        lastZone = '';
        return;
      }
      const d = isObj(data) ? data : {};
      const o2Max = Number(d.oxygenMax) > 0 ? Number(d.oxygenMax) : 100;
      const o2 = clamp(Number(d.oxygen) || 0, 0, o2Max);
      const ratio = o2Max > 0 ? o2 / o2Max : 1;
      /* 演示阈值（无原作据，#217）：low/crit 是投影侧分档标记，盘色另由 ratio 连续插值，
       * 正式阈值须待 systems 氧气机制核定后替换这里这一处。 */
      const low = ratio <= 0.25;
      const crit = ratio <= 0.15;
      const hpMax = Number(d.hpMax) > 0 ? Number(d.hpMax) : 3;
      const hp = clamp(Math.round(Number(d.hp) || 0), 0, hpMax);
      const iceMax = Number(d.iceMax) > 0 ? Number(d.iceMax) : 20;
      const carryRaw = d.carry != null ? d.carry : d.carryWeight;
      const carryW = Number(carryRaw);
      const carryC = Number(d.carryCap);
      const hasCarry = Number.isFinite(carryW) || Number.isFinite(carryC);
      /* 载重一位小数：与深度同精度（#188）；上限缺省时投影保持 0，由 DiveHud 以机制值 185 兜底（#189）。 */
      const cw = Number.isFinite(carryW) ? Math.max(0, carryW) : 0;
      const cc = Number.isFinite(carryC) && carryC > 0 ? carryC : 0;
      const zone = d.zone != null ? String(d.zone) : '';
      const tool = d.tool != null ? String(d.tool) : '';
      const tdef = tool ? deps.data.tools?.[tool] : undefined;

      /* results 整组关停（#209）：结算面板打开时连同捕获卡与横幅投影一起清掉，
       * 不再靠「主控停喂数据」隐含控制整组潜水 HUD 的生命周期。 */
      if (uiProjection.results !== null || uiProjection.panel.id === 'results') {
        uiProjection.diveHud.visible = false;
        uiProjection.captureCard = null;
        uiProjection.zoneBanner.show = false;
        uiProjection.vignetteOn = false;
        return;
      }
      uiProjection.diveHud.visible = true;
      uiProjection.diveHud.oxygen = o2;
      uiProjection.diveHud.oxygenMax = o2Max;
      /* oxygenRatio 是盘色插值与等级投影共用的唯一比例源（#59）：ring 只读这一份，
       * 不再各处拿氧气绝对值重算，氧气瓶升级改变上限也不会让颜色口径漂移。 */
      diveHudExt().oxygenRatio = ratio;
      uiProjection.diveHud.oxygenLow = low;
      uiProjection.diveHud.oxygenCrit = crit;
      /* vignetteOn 保留写入但不再作为告急通道（#214）：EffectsLayer 已退役暗角元素，
       * crit 的唯一告急级反馈是 WARNING 横幅；这里继续写 false 是为了让旧的暗角
       * 消费方（如有仓库外代码）不会读到残留的 true。 */
      uiProjection.vignetteOn = false;
      /* crit 横幅投影（#46/#203）：show 直接吃 crit 判定，text 是可复用换字接口——
       * 缺氧场景默认填「氧气不足！」；需要其它警告时由喂数侧改 text 即可，
       * 不要绕过这里另做一套告急通道。 */
      diveHudExt().warningShow = crit;
      diveHudExt().warningText = '氧气不足！';
      uiProjection.diveHud.hp = hp;
      uiProjection.diveHud.hpMax = hpMax;
      uiProjection.diveHud.depth = Math.max(0, Math.round(Number(d.depth) || 0));
      uiProjection.diveHud.ice = Math.round(Number(d.ice) || 0);
      uiProjection.diveHud.iceMax = iceMax;
      uiProjection.diveHud.hasCarry = hasCarry;
      uiProjection.diveHud.carryText = hasCarry ? '载重 ' + cw.toFixed(1) + '/' + cc.toFixed(1) + '公斤' : '';
      uiProjection.diveHud.carryFull = hasCarry && cc > 0 && cw >= cc;
      uiProjection.diveHud.timeDim = !(Number(d.time) > 0);
      uiProjection.diveHud.timeText = Number(d.time) > 0
        ? fmtTime(d.time)
        : '已下潜 ' + fmtTime(Number(d.elapsed) || 0);
      uiProjection.diveHud.zone = zone;
      uiProjection.diveHud.tool = tool;
      uiProjection.diveHud.toolName = tool ? (tdef?.name ? String(tdef.name) : tool) : '';
      uiProjection.diveHud.toolIcon = tool && tdef?.icon && modelHas(tdef.icon) ? tdef.icon : '';
      const depthFloatRaw = d.depthFloat != null ? Number(d.depthFloat) : Number(d.depth);
      const depthFloat = Number.isFinite(depthFloatRaw) ? Math.max(0, depthFloatRaw) : Math.max(0, Number(d.depth) || 0);
      uiProjection.diveHud.depthText = depthFloat.toFixed(1);
      uiProjection.diveHud.depthZoneLabel = depthFloat < 220 ? 'Normal Depth' : depthFloat < 560 ? 'Mid Depth' : 'Deep Depth';
      uiProjection.diveHud.carryWeight = cw;
      uiProjection.diveHud.carryCap = cc;
      uiProjection.diveHud.weaponName = d.weapon != null ? String(d.weapon) : '';
      const wv = d.weaponLevel != null ? Number(d.weaponLevel) : 1;
      uiProjection.diveHud.weaponLevel = Number.isFinite(wv) && wv > 0 ? Math.round(wv) : 1;
      uiProjection.diveHud.weaponKind = d.weaponKind != null ? String(d.weaponKind) : 'harpoon';
      /* 三槽语义投影（#175/#176/#181/#182/#183）：武器池真实切换（Tab/R 输入）归水下域
       * diving.ts，本体不在我的所有权内；这里只把当前武器类型收进 slot 三态——
       * auxiliary 是鱼叉槽（灰）、main 是当前主武器（橙黄）、空槽由副位无工具时判定。
       * 副武器位图标优先取武器表 icon（模型帧），取不到时投影为空由组件渲染青蓝空槽。 */
      /* weaponKind 是武器表里的 type（harpoon/melee/sleep/net/gun），不是武器 id（harpoon/knife/sleepdart…），
       * 所以图标要按 type 在武器库里反查，不能直接拿 kind 当键查表。 */
      const wdef = uiProjection.diveHud.weaponKind
        ? Object.values(deps.data.weapons || {}).find((w) => w.type === uiProjection.diveHud.weaponKind)
        : undefined;
      diveHudExt().weaponIcon = wdef?.icon && modelHas(wdef.icon) ? wdef.icon : '';
      diveHudExt().slotMain = uiProjection.diveHud.weaponKind;
      diveHudExt().slotAuxiliary = tool ? tool : '';
      uiProjection.diveHud.isBoss = !!d.isBoss;
      uiProjection.diveHud.bossName = d.bossName != null ? String(d.bossName) : '';

      if (zone && zone !== lastZone) {
        lastZone = zone;
        zoneBanner(zone, '深度 ' + depthFloat.toFixed(1) + '米');
      } else if (!zone) {
        lastZone = '';
      }
    },

    dialog(lines: unknown, cb?: (arg?: unknown) => void): void {
      showDialog('ui', lines, cb);
    },

    toast,
    zoneBanner,
    sceneFade,
    blackout: sceneFade,
    rewardFly,
    feedbackBurst,
    captureCard(card: { fishId: string; name: string; rank: number; stars: number; kgText: string; isNew: boolean }): void {
      /* 捕获卡策略（#52/#396）：当前为演示策略——连点直接覆盖并刷新计时，退场 4.2 秒。
       * 原作多卡排队/覆盖策略未确认（图 07 只见一帧），确认前不做队列实现，
       * 但覆盖口径集中写在这一处，确认后只需改这里与 DiveHud 的计时常量。 */
      uiProjection.captureCard = {
        fishId: String(card.fishId || ''),
        name: String(card.name || ''),
        rank: Math.max(0, Math.round(Number(card.rank) || 0)),
        stars: Math.max(0, Math.min(3, Math.round(Number(card.stars) || 0))),
        kgText: String(card.kgText || ''),
        isNew: !!card.isNew,
        key: Date.now(),
      };
    },

    showTitle(cb?: (action: string) => void): void {
      closeModalSilently();
      closeFullSilently();
      uiProjection.title.hasSave = hasSave();
      uiProjection.panel.id = 'title';
      setTitleAction(typeof cb === 'function' ? cb : null);
      setFullCloseHandler((id) => {
        if (id === 'new' || id === 'continue' || id === 'reset') invokeTitleAction(id);
      });
    },

    showPixelSettings(opts: { value: number; sizes?: number[]; fromEl?: HTMLElement | null; onPick: (n: number) => void }): void {
      const sizes = opts?.sizes && opts.sizes.length ? [...opts.sizes] : [-4, -3, -2, -0.5, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];
      const value = typeof opts?.value === 'number' ? opts.value : 1.3;
      uiProjection.pixel = { value, sizes };
      uiProjection.panel.id = 'pixel';
      setPixelPick(typeof opts?.onPick === 'function' ? opts.onPick : null, value);
      setModalCloseHandler(() => {
        uiProjection.pixel = null;
        if (uiProjection.panel.id === 'pixel') uiProjection.panel.id = null;
      });
    },

    confirmReset(cb?: () => void): void {
      uiProjection.confirmResetOpen = true;
      setConfirmAction(typeof cb === 'function' ? cb : null);
    },

    showCodex(S: unknown): void {
      const state = isObj(S) ? (S as unknown as GameState) : deps.getState?.() ?? null;
      claimCodexCardsInUi(state);
      // 修复旧版坑：归一化时丢了 seahorse 字段，导致海马错误进卡册池。
      openModal('codex');
      uiProjection.panel.S = state;
      setModalCloseHandler(() => {
        uiProjection.panel.S = null;
      });
    },

    showResults(data: unknown, cb?: () => void): void {
      openModal('results');
      uiProjection.results = { data: isObj(data) ? data : {} };
      setModalCloseHandler((id) => {
        uiProjection.results = null;
        if (id === 'back' && typeof cb === 'function') cb();
      });
    },

    showNight(data: unknown, cb?: () => void): void {
      const raw = isObj(data) ? data : {};
      const revenue = Number(raw.revenue) || 0;
      const tips = Number(raw.tips) || 0;
      let before: number | null = null;
      if (typeof raw.debt === 'number' && Number.isFinite(raw.debt)) before = raw.debt;
      else if (typeof raw.debtBefore === 'number' && Number.isFinite(raw.debtBefore)) before = raw.debtBefore;
      let after: number | null = null;
      if (typeof raw.debtAfter === 'number' && Number.isFinite(raw.debtAfter)) after = raw.debtAfter;
      // 修复自动启动夜晚种子与正式结算字段不一致的问题：种子曾传
      // toDebt/keep/debtLeft，旧面板不认这些字段，所以改在门面归一化。
      if (before == null && typeof raw.toDebt === 'number' && Number.isFinite(raw.toDebt)) {
        before = raw.toDebt;
      }
      if (before == null) {
        try {
          const loaded = deps.save.load();
          if (loaded && typeof loaded.debt === 'number') before = loaded.debt;
          else {
            const live = deps.getState?.();
            if (live && typeof live.debt === 'number') before = live.debt;
          }
        } catch {
          before = null;
        }
      }
      if (before != null && after == null) {
        after = Math.max(0, before - (revenue + tips));
      }
      const normalized: Record<string, unknown> = { ...raw, revenue, tips };
      if (before != null) {
        normalized.debt = before;
        normalized.debtAfter = Math.max(0, after ?? 0);
      }
      openModal('night');
      uiProjection.night = { data: normalized };
      setModalCloseHandler((id) => {
        uiProjection.night = null;
        if (id === 'continue' && typeof cb === 'function') cb();
      });
    },

    showEnding(win: boolean, data?: unknown, cb?: () => void): void {
      closeModalSilently();
      uiProjection.panel.id = 'ending';
      uiProjection.ending = { win: !!win, data: isObj(data) ? data : {} };
      play(win ? 'win' : 'lose');
      setFullCloseHandler((id) => {
        uiProjection.ending = null;
        uiProjection.panel.id = null;
        if (id === 'restart' && typeof cb === 'function') cb();
      });
    },

    hideAllScreens(): void {
      /* 「全屏皆隐」与转场清理是同一件事，统一委托唯一入口，避免两处清单漂移
       * （以前 hideAllScreens 不关餐厅外壳，正是调试跳转残留营业 UI 的漏口）。 */
      clearSceneScopedUi();
      uiProjection.title.hasSave = hasSave();
    },
  };

  const UI2: CompatUi2Facade = {
    init(): void {
      resetDialogForInit();
      uiProjection.genericHudVisible = false;
      uiProjection.genericHudEntries = [];
      uiProjection.genericHudHint = '';
      clearToasts();
      if (uiProjection.panel.id === 'photoAlbum') {
        uiProjection.panel.id = null;
        uiProjection.photoAlbum = null;
      }
      uiProjection.debugNav.current = uiProjection.debugNav.current || '';
      uiProjection.debugNav.open = false;
    },

    hud(mode: string, data?: unknown): void {
      const m = String(mode || '');
      if (!m || m === 'none' || m === 'off' || m === 'false') {
        UI2.hideHud();
        return;
      }
      const snap = isObj(data) ? data : {};
      uiProjection.genericHudEntries = genericHudSpec(m, snap);
      uiProjection.genericHudVisible = true;
      uiProjection.genericHudHint = snap.hint != null ? String(snap.hint) : '';
    },

    hideHud(): void {
      uiProjection.genericHudVisible = false;
      uiProjection.genericHudHint = '';
    },

    toast,
    zoneBanner: (name, sub) => zoneBanner(name, sub),
    sceneFade: () => sceneFade(),
    blackout: () => sceneFade(),
    rewardFly: (opts) => rewardFly(opts),
    feedbackBurst: (win, text) => feedbackBurst(win, text),

    dialog(lines: unknown, cb?: (arg?: unknown) => void): void {
      showDialog('ui2', lines, cb);
    },

    showPhotoAlbum(S: unknown): void {
      openModal('photoAlbum');
      uiProjection.photoAlbum = { S };
      setModalCloseHandler(() => {
        uiProjection.photoAlbum = null;
      });
    },

    syncDebugNav(stateId: string, opts?: { open?: boolean }): void {
      uiProjection.debugNav.current = stateId != null ? String(stateId) : '';
      if (debugNavOpenTimer) {
        clearTimeout(debugNavOpenTimer);
        debugNavOpenTimer = null;
      }
      if (opts?.open) {
        uiProjection.debugNav.open = true;
        debugNavOpenTimer = setTimeout(() => {
          uiProjection.debugNav.open = false;
        }, 2700);
      }
    },

    captureCard(card: { fishId: string; name: string; rank: number; stars: number; kgText: string; isNew: boolean }): void {
      /* 与 UI.hud 同一份覆盖策略（见 UI.captureCard 注释），UI2 侧只转发不另立规则。 */
      uiProjection.captureCard = {
        fishId: String(card.fishId || ''), name: String(card.name || ''),
        rank: Math.max(0, Math.round(Number(card.rank) || 0)),
        stars: Math.max(0, Math.min(3, Math.round(Number(card.stars) || 0))),
        kgText: String(card.kgText || ''), isNew: !!card.isNew, key: Date.now(),
      };
    },
    hideAll(): void {
      /* 与 UI.hideAllScreens 同一收口：先清全部场景作用域 UI，再额外清
       * toast（UI2 侧历史语义），两边不会再各漏一半。 */
      clearSceneScopedUi();
      clearToasts();
    },
  };

  function resetForInit(): void {
    resetDialogForInit();
    clearAllPanelHandlers();
    /* 清理清单统一走 clearSceneScopedUi（唯一入口，含餐厅外壳与捕获卡等
     * 以前 init 路径漏掉的层）；init 只额外复位黑场并清 toast。 */
    clearSceneScopedUi();
    uiProjection.sceneFade.active = false;
    clearToasts();
  }

  return {
    UI,
    UI2,
    iconDeps,
    advanceDialog,
    hideDialog,
    resetForInit,
    clearSceneScopedUi,
  };
}

export function closePanelsFromVue(): void {
  uiProjection.panel.id = null;
  uiProjection.panel.S = null;
  uiProjection.results = null;
  uiProjection.night = null;
  uiProjection.photoAlbum = null;
  uiProjection.menu = null;
  invokeModalClose(null);
}

export function closeTitleFromVue(action: string): void {
  uiProjection.panel.id = null;
  uiProjection.panel.S = null;
  invokeTitleAction(action);
}

export function closeEndingFromVue(): void {
  uiProjection.ending = null;
  uiProjection.panel.id = null;
  uiProjection.panel.S = null;
  invokeFullClose('restart');
}

export function closeConfirmFromVue(confirmed: boolean): void {
  uiProjection.confirmResetOpen = false;
  if (confirmed) invokeConfirmAction();
  else setConfirmAction(null);
}

export function pickPixelFromVue(n: number): void {
  invokePixelPick(n);
  /* invokePixelPick 已把调用方的归一化结果同步进 pixelValue（setPixelSize 回写），
   * 这里再读回来覆盖，确保输入 0.05 这类被归一化回 1 的值在面板与顶栏都显示实际粒度而不是输入的原始数。 */
  const applied = Math.round(getPixelValue() * 100) / 100;
  if (uiProjection.pixel) uiProjection.pixel.value = applied;
}

export function closePixelFromVue(): void {
  const value = uiProjection.pixel?.value ?? 1.3;
  uiProjection.pixel = null;
  if (uiProjection.panel.id === 'pixel') uiProjection.panel.id = null;
  setPixelPick(null, value);
  invokeModalClose(null);
}

export function goDebugNavFromVue(id: string, name: string, sfx: (name: string) => void, go?: (id: string, name: string) => void): void {
  uiProjection.debugNav.open = false;
  try {
    sfx('menu');
  } catch {
    /* 声音失败不阻断调试跳转。 */
  }
  if (go) go(id, name);
  else if (typeof window !== 'undefined') {
    const game = (window as unknown as { Game?: { jump?: (id: string, fromDebugNav?: boolean) => void } }).Game;
    if (game && typeof game.jump === 'function') game.jump(id, true);
    else {
      const fn = (window as unknown as { UI?: { toast?: (t: string, ty?: string) => void } }).UI?.toast;
      if (fn) fn('暂时无法跳转到「' + (name || id) + '」', 'info');
    }
  }
}
