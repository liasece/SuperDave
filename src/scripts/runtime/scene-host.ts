import type { Scenes } from './scenes.ts';
import type { KeyInput, WheelInput } from '../support/input.ts';
import type { GameStateId } from '../support/types.ts';

export interface SceneControls {
  readonly finished: boolean;
  onKey(event: KeyInput): void;
  onKeyUp?(event: KeyInput): void;
  onClick(x: number, y: number): void;
  onMove?(x: number, y: number): void;
  onDown?(x: number, y: number): void;
  onUp?(): void;
  onWheel?(event: WheelInput): void;
  releaseInput?(): void;
}

// 按场景标识从各自的玩法契约推导启动参数。新增场景时须同时声明启动方式和帧末处理。
const names = {
  dive: 'Diving', hub: 'HubScene', restaurant: 'Restaurant', village: 'Village',
  farm: 'Farm', minigame: 'Minigames', 'boat-night': 'BoatNight',
} as const satisfies Record<Exclude<GameStateId, 'boot' | 'title' | 'results' | 'night' | 'ending'>, keyof Scenes>;

export type ActiveId = keyof typeof names;
type PageId = Exclude<GameStateId, ActiveId>;
type StartInput<K extends ActiveId> = Parameters<Scenes[(typeof names)[K]]['start']>[0];

interface Stage<K extends ActiveId = ActiveId> {
  scene: SceneControls & {
    start(input: StartInput<K>): void;
    stop(): void;
    update(dt: number): void;
    render(ctx: CanvasRenderingContext2D): void;
  };
  complete(): void;
  syncHud?(): void;
  canPause?: boolean;
}

type Stages = { [K in ActiveId]: Stage<K> };

export interface Navigation {
  enter<K extends ActiveId>(id: K, input: StartInput<K>, debugId?: string): void;
  show(page: PageId): void;
}

interface HostPorts {
  releaseScene(): void;
  clearUi(): void;
  syncDebugNav(id: string): void;
  showPaused(paused: boolean): void;
}

// 帧循环和跳转共用同一份场景清单。只有这里拥有停场、暂停与转场的顺序。
export function createSceneHost(stages: Stages, ports: HostPorts) {
  let state: GameStateId = 'boot';
  let paused = false;
  let timeScale = 1;
  let redraw = false;
  // 每次进入都是一次新的访问，重启同名场景也会使旧帧的待执行回调失效。
  let visit: { stage: Stage; completed: boolean; preview: boolean } | null = null;

  function setPaused(value: boolean) {
    if (value && !visit?.stage.canPause) return;
    // 暂停有一段减速过程，不能在面板后面继续按住移动或加速键。
    if (value && !paused) visit?.stage.scene.releaseInput?.();
    paused = value;
    ports.showPaused(value);
  }

  function resume() {
    setPaused(false);
    timeScale = 1;
  }

  function leave(next: GameStateId) {
    const previous = visit;
    visit = null;
    const release = previous && state !== next;
    state = 'boot';
    previous?.stage.scene.releaseInput?.();
    previous?.stage.scene.stop();
    if (release) ports.releaseScene();
    ports.clearUi();
    resume();
  }

  function show(page: PageId) {
    leave(page);
    state = page;
    ports.syncDebugNav(page);
  }

  function enter<K extends ActiveId>(id: K, input: StartInput<K>, debugId: string = id, preview = false) {
    leave(id);
    const stage: Stage<K> = stages[id];
    stage.scene.start(input);
    visit = { stage, completed: false, preview };
    state = id;
    ports.syncDebugNav(debugId);
  }

  function advanceTime(dt: number) {
    if (paused && timeScale === 0 && !redraw) return null;
    redraw = false;
    const step = dt / 0.55;
    timeScale = paused ? Math.max(0, timeScale - step) : Math.min(1, timeScale + step);
    return dt * timeScale;
  }

  function runFrame(ctx: CanvasRenderingContext2D, dt: number): (() => void) | null {
    const current = visit;
    if (!current || current.completed) return null;
    const { stage } = current;
    stage.scene.update(dt);
    if (visit !== current) return null;
    stage.scene.render(ctx);
    if (visit !== current) return null;
    stage.syncHud?.();
    if (!stage.scene.finished) return null;
    return () => {
      if (visit !== current || current.completed) return;
      current.completed = true;
      if (!current.preview) stage.complete();
    };
  }

  return {
    get state() {
      return state;
    },
    get paused() {
      return paused;
    },
    get preview() {
      return visit?.preview ?? false;
    },
    controls(): SceneControls | null {
      const scene = visit?.stage.scene;
      return scene && !scene.finished ? scene : null;
    },
    enter,
    show,
    advanceTime,
    runFrame,
    resume,
    setPaused,
    invalidate() {
      redraw = true;
    },
  };
}
