import type { GameState, GameStateId } from './types.ts';

// 对外保留原有调试接口，内部按用途注入更小的能力集合。
export interface CompatGameFacade {
  /** 只读状态机节点（getter）。 */
  readonly state: GameStateId;
  /** 只读存档引用（getter；字段可直接改，整体赋值会抛错） */
  readonly S: GameState | null;
  jump(target: string, fromDebugNav?: boolean): void;
  goHub(): void;
  drawPixelated(
    ctx: CanvasRenderingContext2D,
    im: CanvasImageSource,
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
