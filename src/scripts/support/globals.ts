/**
 * 兼容注册表（A1–A14）与窗口全局类型声明。
 *
 * 为什么需要这份注册表：CDP 验收套件与旧模块都以 window 全局互调
 * （window.Game.state、window.S = ...、页面内求值字符串里的裸标识符）。
 * 重构换引擎（ESM + Vue）时这些名字必须原样成立，否则套件会在第一步
 * 就找不到对象。下面 A1–A16 是冻结面的登记表，R3/R4 迁移时逐项核对，
 * 新增兼容面必须先登记再实现。
 *
 * 约定：每个兼容全局在 runtime/registerGlobals 装配时统一挂出，
 * 模块内部禁止散落 window.X = 赋值（组合根唯一出口）。
 */

export interface CompatGameFacade {
  /** 只读状态机节点（getter）。 */
  readonly state: string;
  /** 只读存档引用（getter；字段可直接改，整体赋值会抛错） */
  readonly S: CompatSaveState | null;
  jump(target: string, fromDebugNav?: boolean): void;
  goHub(): void;
  drawPixelated(
    ctx: CanvasRenderingContext2D,
    im: CanvasImageSource2048,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): boolean;
  pixelSize(): number;
  modelFrame(key: string, w: number, h: number, tSec?: number): HTMLCanvasElement | null;
  modelHas(key: string): boolean;
  setPixelSize(n: number): void;
  boot(): void;
}

/** 旧代码里 Game.drawPixelated 第一参是 2D 上下文，图片源类型此处收敛为浏览器可绘制源。 */
export type CanvasImageSource2048 =
  | HTMLImageElement
  | HTMLCanvasElement
  | HTMLVideoElement
  | ImageBitmap;

/** 与 types.GameState 互指，避免循环引用时只声明存档面需要的结构。 */
export type CompatSaveState = import('./types').GameState;

export interface CompatUiFacade {
  init(root?: HTMLElement | null): void;
  hud(mode: string, data?: unknown): void;
  toast(text: string, type?: string): void;
  dialog(lines: unknown, cb?: (arg?: unknown) => void): void;
  zoneBanner(name: string, sub?: string): void;
  sceneFade(): void;
  blackout(): void;
  rewardFly(opts?: unknown): void;
  feedbackBurst(win: boolean, text?: string): void;
  captureCard(card: { fishId: string; name: string; rank: number; stars: number; kgText: string; isNew: boolean }): void;
  showTitle(cb?: (action: string) => void): void;
  showPixelSettings(opts: { value: number; sizes?: number[]; fromEl?: HTMLElement | null; onPick: (n: number) => void }): void;
  confirmReset(cb?: () => void): void;
  showCodex(S: unknown): void;
  showResults(data: unknown, cb?: () => void): void;
  showNight(data: unknown, cb?: () => void): void;
  showEnding(win: boolean, data?: unknown, cb?: () => void): void;
  hideAllScreens(): void;
}

export interface CompatUi2Facade {
  init(root?: HTMLElement | null): void;
  hud(mode: string, data?: unknown): void;
  toast(text: string, type?: string): void;
  dialog(lines: unknown, cb?: (arg?: unknown) => void): void;
  hideAll(): void;
  hideHud(): void;
  showPhotoAlbum(S: unknown): void;
  syncDebugNav(stateId: string, opts?: { open?: boolean }): void;
  zoneBanner(name: string, sub?: string): void;
  sceneFade(): void;
  blackout(): void;
  rewardFly(opts?: unknown): void;
  feedbackBurst(win: boolean, text?: string): void;
  captureCard(card: { fishId: string; name: string; rank: number; stars: number; kgText: string; isNew: boolean }): void;
}

declare global {
  interface Window {
    /** A1/A2 主控门面 */
    Game: CompatGameFacade;
    UI: CompatUiFacade;
    UI2: CompatUi2Facade;
    Save: import('../data/save').SaveApi;
    DATA: import('./types').GameData;
    MODEL_SPECS: Record<string, unknown>;
    /** A5 三维运行时（npm three 命名空间，__MODEL3D__ 不再挂 全局） */
    THREE: typeof import('three');
    /** A6 模型构建器集合（window 兼容名，single_test REQUIRED 检查） */
    __MODEL3D__: unknown;
    Model3D: import('../render3d/model3d').Model3DApi;
    Actors: unknown;
    SFX: import('../data/sfx').SfxApi;
    Diving: unknown;
    Restaurant: unknown;
    Farm: unknown;
    Village: unknown;
    Minigames: unknown;
    HubScene: unknown;
    BoatNight: unknown;
  }
}

/**
 * A1–A14 冻结登记（迁移核对用，运行时不读取本表）。
 * A1  window.Game（state/S/jump/goHub/drawPixelated/pixelSize/modelFrame/modelHas/setPixelSize/boot）
 * A2  window.UI / UI2 方法面（签名见上两接口，回调语义以 ui/ui2 规格为准）
 * A3  window.Save（KEY/LEGACY_KEYS/defaultState/load/save/reset）
 * A4  window.DATA（全部表键，含 dialogs/texts/weapons 等）
 * A5  window.THREE（npm three 命名空间）
 * A6  window.__MODEL3D__ / MODEL_SPECS / Model3D
 * A7  window.Actors（KEYS/frame/draw/drawCharacter/drawIcon/portraitKeyForName/portraitUrl/drawPlaceholder）
 * A8  window.SFX（ctx/enabled/setEnabled/play）
 * A9  六场景模块（Diving/Restaurant/Farm/Village/Minigames/HubScene 的 start/update/render/finished/result/hudData/onKey/onClick）
 * A10 存档键 dave_demo_save_v2 / v1 + version=2
 * A11 ?autostart= 种子参数（16 值，含 boss/weapons/amulets/materials/quests/kelp）
 * A12 #game-root transform 缩放 / #game-canvas id / canvas 逻辑坐标 1280x720
 * A13 #ui-layer 元素存在（Vue 挂载点，兼容旧 init(root) 语义）
 * A14 CDP 页面内求值可达的裸标识符（Diving.debugState、HubScene.debugPanel 等字段面不变）
 */
export const COMPAT_REGISTRY = [
  'A1 window.Game',
  'A2 window.UI/UI2',
  'A3 window.Save',
  'A4 window.DATA',
  'A5 window.THREE',
  'A6 window.__MODEL3D__/MODEL_SPECS/Model3D',
  'A7 window.Actors',
  'A8 window.SFX',
  'A9 六场景模块',
  'A10 存档键 v1/v2 + version=2',
  'A11 ?autostart= 种子',
  'A12 #game-root/#game-canvas 契约',
  'A13 #ui-layer 挂载点',
  'A14 debugState/debugPanel/hudData 字段面',
] as const;

export type CompatId = (typeof COMPAT_REGISTRY)[number];
