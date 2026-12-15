import { harbourView } from '../progression/harbour.ts';
import * as THREE from 'three';
import { createApp } from 'vue';
import App from '../../App.vue';
import { DATA } from '../data/game-data.ts';
import { createSave } from '../platform/save.ts';
import { createSfx } from '../platform/sfx.ts';
import { MODEL_BUILDERS } from '../render3d/model-registry.ts';
import { claimCodexCards } from '../progression/codex.ts';
import type { GameState } from '../support/types.ts';
import type { CompatGameFacade } from '../support/globals.ts';
import { uiProjection } from '../stores/ui-projection.ts';
import { createUiFacades } from '../ui/ui-facade.ts';
import { createDisplay, PIXEL_SIZES } from './display.ts';
import { createDining } from './dining.ts';
import { createGameFlow } from './game-flow.ts';
import { createScenes } from './scenes.ts';
import { createDebugScenes } from './debug-scenes.ts';
import { createSceneHost } from './scene-host.ts';
import { bindBrowser, drawIdleSea, startFrames } from './browser.ts';

export function createRuntime(): CompatGameFacade {
  const session = { current: null as GameState | null };
  const getState = () => session.current;
  const save = createSave({ startDebt: DATA.meta.startDebt });
  // 兼容入口可以传入测试存档，只有运行端持有的正式存档可以写入玩家进度。
  const checkpoint = {
    save(state: GameState) {
      if (state === session.current) save.save(state);
    },
  };
  const sfx = createSfx();
  const display = createDisplay(save, sfx, getState, (): void => host.invalidate());
  const { actors, model3d, modelPort: model, specs } = display;
  const ui = createUiFacades({
    data: DATA,
    actors,
    model,
    getState,
    loadSave: () => save.load(),
    playSound: (name) => sfx.play(name),
    claimCards(state) {
      const awards = claimCodexCards(state, DATA.fish);
      if (awards.length) checkpoint.save(state);
      return awards;
    },
  });
  const { UI, UI2 } = ui;
  const ports = { data: DATA, save: checkpoint, getState, sfx, ui: UI };
  const scenes = createScenes({ ...ports, actors, model }, (action) => {
    if (!host.preview) flow.onHubAction(action);
  });
  const { Diving, Restaurant, Farm, Village, Minigames, HubScene, BoatNight } = scenes;
  // 面板和验收脚本可以读取本局库存。存档、跨日与导航只使用已经提交的进度。
  function visibleState(): GameState | null {
    if (host.state === 'restaurant') return Restaurant.workingState;
    if (host.state === 'dive') return Diving.workingState;
    return getState();
  }
  const dining = createDining({ ...ports, getState: visibleState }, Restaurant, (): boolean => host.state === 'restaurant');

  const host = createSceneHost(
    {
      dive: {
        scene: Diving,
        canPause: true,
        complete: (): void => flow.onDiveDone(),
        syncHud: () => UI.hud('dive', Diving.hudView),
      },
      hub: {
        scene: HubScene, canPause: true, complete: (): void => flow.onHubDone(),
        syncHud() {
          if (HubScene.panelOpen || HubScene.finished) uiProjection.harbour = null;
          else if (!uiProjection.harbour && session.current) uiProjection.harbour = harbourView(session.current, DATA);
        },
      },
      farm: { scene: Farm, canPause: true, complete: (): void => flow.goHub() },
      village: { scene: Village, canPause: true, complete: (): void => flow.onVillageDone() },
      minigame: { scene: Minigames, canPause: true, complete: (): void => flow.goHub() },
      restaurant: {
        scene: Restaurant,
        canPause: true,
        complete: (): void => flow.onNightDone(),
        syncHud: dining.updateStatus,
      },
      'boat-night': { scene: BoatNight, complete: (): void => flow.startRestaurantNight() },
    },
    {
      clearUi: ui.clearSceneScopedUi,
      releaseScene: display.releaseScene,
      syncDebugNav: (id) => UI2.syncDebugNav(id),
      showPaused: (paused) => {
        uiProjection.topBar.paused = paused;
      },
    },
  );

  const flow = createGameFlow({
    session,
    scenes,
    UI,
    UI2,
    save,
    data: DATA,
    applySettings: display.applySettings,
    navigation: host,
    playSound: ui.play,
    syncRestaurantChrome: dining.syncRestaurantChrome,
    setTitleSaveAvailable: (value) => {
      uiProjection.title.hasSave = value;
    },
    restart: () => location.reload(),
  });

  const Game: CompatGameFacade = {
    get state() {
      return host.state;
    },
    get S() {
      return visibleState();
    },
    jump: flow.jumpTo,
    goHub: flow.goHub,
    drawPixelated: model.drawPixelated,
    pixelSize: display.pixelSize,
    setPixelSize: display.setPixelSize,
    modelFrame: model.modelFrame,
    modelHas: model.modelHas,
    boot,
  };

  // 外部验收使用实际运行的同一批实例。内部代码不通过全局名称查找能力。
  Object.assign(window, {
    Game,
    UI,
    UI2,
    DATA,
    Save: save,
    SFX: sfx,
    Actors: actors,
    Model3D: model3d,
    THREE,
    MODEL_SPECS: specs,
    __MODEL3D__: MODEL_BUILDERS,
    ...createDebugScenes(scenes, host.enter, getState),
  });

  let redrawHarbour = false;
  const app = createApp(App, {
    deps: ui.iconDeps,
    data: DATA,
    onAdvanceDialog: ui.advanceDialog,
    panels: ui.panels,
    onPlaySfx: ui.play,
    soundOn: () => uiProjection.topBar.soundOn,
    onToggleSound: () => display.setSoundEnabled(!sfx.enabled),
    pixelLabel: () => uiProjection.topBar.pixelText,
    onOpenPixelSettings: (event: MouseEvent) =>
      UI.showPixelSettings({
        value: display.pixelSize(),
        sizes: [...PIXEL_SIZES],
        fromEl: event.currentTarget as HTMLElement | null,
        onPick: display.setPixelSize,
      }),
    onDebugNav: (id: string) => flow.jumpTo(id, true),
    onTravel: (target: string, id?: string) => {
      if (host.paused || host.preview || !session.current) return;
      if (host.state === 'restaurant' && (Restaurant.phase !== 'pending' || target !== 'hub')) return;
      if (host.state === 'night' && (target !== 'sleep' || uiProjection.night?.data.finale)) return;
      if (!['hub','results','night','restaurant'].includes(host.state)) return;
      flow.travel(target, id);
      if (host.state === 'hub' && !HubScene.panelOpen) {
        uiProjection.harbour = harbourView(session.current, DATA);
        // 交易会改变场景顶栏的现金。面板暂停时仅重绘这一帧，避免前后两份金额不同。
        redrawHarbour = uiProjection.panel.id === 'harbour';
      }
    },
    paused: () => uiProjection.topBar.paused,
    onResume: () => host.setPaused(false),
    onPauseHub: () => host.preview ? flow.goHub() : flow.leaveFromPause(host.state),
    onEndDive: () => {
      if (host.state !== 'dive') return;
      host.resume();
      Diving.endDive();
    },
    onMenuConfirm: dining.syncMenuPayload,
    onMenuStartService: dining.startServiceFromMenu,
    onRestaurantTab: dining.restaurantTab,
    onDiningSetting: dining.changeDiningSetting,
    onRecipeSeen: dining.markRecipeSeen,
    onCook: (index: number) => {
      if (host.state === 'restaurant' && !host.paused && !uiProjection.panel.id) Restaurant.startCook(index);
    },
  });
  app.mount('#ui-layer');

  let dispose: (() => void) | undefined;
  function boot() {
    dispose?.();
    ui.resetForInit();
    display.loadTitleSettings();
    const browser = bindBrowser({
      controls: host.controls,
      handleDialogKey: ui.handleDialogKey,
      paused: () => host.paused,
      blocked: () => !!uiProjection.panel.id && uiProjection.panel.id !== 'title',
      togglePause: () => host.setPaused(!host.paused),
      invalidate: host.invalidate,
      suppressContextMenu: () => host.state === 'village' || host.state === 'dive',
    });
    const auto = new URLSearchParams(location.search).get('autostart');
    let timer: number | undefined;
    if (auto) {
      host.show('title');
      flow.prepareAutostart(auto);
      timer = window.setTimeout(() => {
        if (host.state === 'title') flow.autoStart(auto);
      }, 300);
    } else flow.showTitleOnly();

    const stopFrames = startFrames((dt, elapsed) => {
      const panel = uiProjection.panel.id;
      const refresh = panel === 'harbour' && redrawHarbour;
      if (panel && panel !== 'title' && !refresh) return;
      redrawHarbour = false;
      const step = refresh ? 0 : host.advanceTime(dt);
      if (step === null) return;
      if (host.state === 'boot' || host.state === 'title') {
        drawIdleSea(browser.ctx, elapsed);
        return;
      }
      // 结算和结局保留上一帧。模型读回必须在清理上一场景的资源之前配对完成。
      if (host.state === 'night' || host.state === 'results' || host.state === 'ending') return;
      model3d.beginFrame();
      let complete: (() => void) | null;
      try {
        complete = host.runFrame(browser.ctx, step);
      } finally {
        model3d.finishFrame(step > 0);
      }
      complete?.();
    });
    dispose = () => {
      window.clearTimeout(timer);
      stopFrames();
      browser.dispose();
    };
  }
  boot();
  return Game;
}
