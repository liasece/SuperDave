// 两套兼容入口共享同一份界面投影、计时器与场景清理顺序。
import { markRaw } from 'vue';
import { uiProjection, defaultRestaurantChrome } from '../stores/ui-projection';
import { isRecord as isObj } from '../support/values.ts';
import { genericHudSpec } from './generic-hud.ts';
import { createDiveHud } from './dive-hud.ts';
import { createEffects } from './effects.ts';
import type { CompatUiFacade, CompatUi2Facade } from '../support/globals';
import type { GameData, GameState } from '../support/types';
import type { ActorsApi, ModelFramePort } from '../support/ports';
import { createDialog } from './ui-dialog';
import { createPanels, type PanelActions } from './ui-panels';
import type { UiIconDeps } from './ui-icon';
export interface UiFacadeDeps {
  data: GameData;
  loadSave(): GameState | null;
  playSound(name: string): void;
  actors: ActorsApi;
  model: ModelFramePort;
  getState: () => GameState | null;
  claimCards(state: GameState): string[];
}

export interface UiFacades {
  UI: CompatUiFacade;
  UI2: CompatUi2Facade;
  iconDeps: UiIconDeps;
  advanceDialog(): void;
  panels: PanelActions;
  play(name: string): void;
  handleDialogKey(e: KeyboardEvent): boolean;
  resetForInit(): void;
  clearSceneScopedUi(): void;
}

export function createUiFacades(deps: UiFacadeDeps): UiFacades {
  const iconDeps: UiIconDeps = {
    actors: deps.actors,
    model: deps.model,
  };

  let debugNavOpenTimer: ReturnType<typeof setTimeout> | null = null;
  const effects = createEffects();
  const { toast, zoneBanner, sceneFade, feedbackBurst, rewardFly } = effects;
  const diveHud = createDiveHud(deps.data, modelHas, zoneBanner);
  const play = (name: string): void => {
    try {
      deps.playSound(name);
    } catch {
      /* 音效失败不影响界面流程。 */
    }
  };

  const { showDialog, advanceDialog, hideDialog, handleDialogKey } = createDialog(play);
  const panels = createPanels(play);

  function modelHas(key: string): boolean {
    try {
      return !!deps.model.modelHas(key);
    } catch {
      return false;
    }
  }

  function hasSave(): boolean {
    return !!deps.loadSave();
  }
  // 只有用户显式选择继续、返回或重新开始时，才能触发结算的后继流程。
  function clearSceneScopedUi(): void {
    effects.clearScene();
    panels.clear();
    hideDialog();
    diveHud.reset();
    uiProjection.genericHudVisible = false;
    uiProjection.genericHudEntries = [];
    uiProjection.genericHudHint = '';
    uiProjection.harbour = null;
    uiProjection.restaurantChrome = defaultRestaurantChrome();
    uiProjection.captureCard = null;
    uiProjection.vignetteOn = false;
  }

  const UI: CompatUiFacade = {
    init() {
      resetForInit();
      uiProjection.title.hasSave = hasSave();
    },
    hud: diveHud.hud,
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

    showTitle(cb) {
      uiProjection.title.hasSave = hasSave();
      panels.showTitle(cb);
    },
    showPixelSettings: panels.showPixelSettings,
    confirmReset: panels.confirmReset,

    showCodex(S) {
      const state = isObj(S) ? (S as unknown as GameState) : deps.getState();
      if (state) for (const message of deps.claimCards(state)) toast(message, 'good');
      panels.open('codex');
      uiProjection.panel.S = state && markRaw(state);
    },

    showResults(data, cb) {
      panels.open('results', cb);
      uiProjection.results = { data: isObj(data) ? data : {} };
    },

    showNight(data, cb) {
      panels.open('night', cb);
      uiProjection.night = { data: isObj(data) ? data : {} };
    },

    showEnding(win, data, cb) {
      panels.open('ending', cb);
      uiProjection.ending = { win, data: isObj(data) ? data : {} };
      play(win ? 'win' : 'lose');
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
      hideDialog();
      uiProjection.genericHudVisible = false;
      uiProjection.genericHudEntries = [];
      uiProjection.genericHudHint = '';
      effects.clearToasts();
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
    zoneBanner,
    sceneFade,
    blackout: sceneFade,
    rewardFly,
    feedbackBurst,
    dialog(lines: unknown, cb?: (arg?: unknown) => void): void {
      showDialog('ui2', lines, cb);
    },

    showPhotoAlbum(S: unknown): void {
      panels.open('photoAlbum');
      uiProjection.photoAlbum = { S: isObj(S) ? markRaw(S) : S };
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

    captureCard: UI.captureCard,
    hideAll: clearSceneScopedUi,
  };

  function resetForInit(): void {
    if (debugNavOpenTimer) clearTimeout(debugNavOpenTimer);
    debugNavOpenTimer = null;
    clearSceneScopedUi();
    effects.resetFade();
  }

  return {
    UI,
    UI2,
    iconDeps,
    advanceDialog,
    panels: panels.actions,
    handleDialogKey,
    play,
    resetForInit,
    clearSceneScopedUi,
  };
}
