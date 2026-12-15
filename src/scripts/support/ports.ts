import type { GameState, GameData } from './types';
// 画面直接读取当前帧，不复制对象。嵌套数组、集合和存档都只读，随机数等函数由逻辑独占。
export type SceneView<T> =
  T extends ReadonlySet<infer V> ? ReadonlySet<SceneView<V>> :
  T extends ReadonlyMap<infer K, infer V> ? ReadonlyMap<K, SceneView<V>> :
  T extends readonly (infer E)[] ? readonly SceneView<E>[] :
  T extends object ? { readonly [K in keyof T as NonNullable<T[K]> extends (...args: never[]) => unknown ? never : K]: SceneView<T[K]> } :
  T;

/** 统一绘制管道口（旧 actors.js 的 window.Actors 面）。 */
export interface DrawOpts {
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  tSec?: number;
  /** 启用姿态切换交叉淡化：姿态签名（pose+anim+flip）变化时以 150ms 交叉淡化柔和切换，未传时直接切换。 */
  transition?: boolean;
  /** 同一角色多处绘制时隔离混合状态的键（默认用 charId；如餐厅戴夫两处调用须传同一键共享同一混合状态）。 */
  transKey?: string;
  /** 本模型上选哪一段动画（walk/stand…）：只在所选状态模型内生效，绝不跨模型。未声明时用该模型首段。 */
  anim?: string;
  /** 角色状态名（diving/daily/gear/chef…）：多状态人物据此选状态模型，与 pose 组合查 character-config 唯一表。 */
  state?: string;
  flip?: boolean;
  rot?: number;
  /**
   * 前倾挤压率（0~1）：按 cos(前倾角) 只压纵向、不改横向宽度，模拟平面
   * 餐品/牌面向观众俯视倾斜（桌面餐盘、立牌）。1 或未传表示不挤压；
   * 与 rot 的平面旋转叠加时先转后压。占位块不跟随挤压，保证标签可读。
   */
  squashY?: number;
  alpha?: number;
  /** 默认走像素粒度通道；显式 false 才平滑（高清帧/图标）。 */
  pixel?: boolean;
  shadow?: boolean;
  anchor?: 'topleft' | 'center' | 'feet' | string;
  [key: string]: unknown;
}

export interface ActorsApi {
  /** compat 派生视图（由 character-config 同表派生）：场景代码不得直读取型，只走 drawCharacter/characterFrame。 */
  KEYS: Record<string, Record<string, string>>;
  /** 通用模型帧通道（鱼/场景件/图标用）；角色取帧走 characterFrame，不得直写 chars: 键。 */
  frame(key: string, w: number, h: number, tSec?: number, anim?: string): HTMLCanvasElement | null;
  /** 角色取帧唯一口：人物+姿态(+状态) 查唯一配置表得 (model, anim)。 */
  characterFrame(charId: string, pose: string | null, w: number, h: number, tSec?: number, state?: string): HTMLCanvasElement | null;
  draw(ctx: CanvasRenderingContext2D, key: string, o?: DrawOpts): boolean;
  drawCharacter(ctx: CanvasRenderingContext2D, charId: string, pose: string | null, o?: DrawOpts): boolean;
  drawIcon(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, size: number, tSec?: number, flip?: boolean): boolean;
  portraitKeyForName(name: string | null | undefined): string | null;
  portraitUrl(keyOrName: string | null | undefined, size?: number): string | null;
  drawPlaceholder(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, label?: string | null): void;
}

/** 界面反馈口：场景只发 toast / 横幅 / 奖励飞入 / 完局反馈，不碰界面 DOM 结构。 */
export interface UiFeedbackPort {
  toast(text: string, type?: string): void;
  dialog?(lines: Array<{ name?: string; text?: string }>): void;
  zoneBanner?(name: string, sub?: string): void;
  rewardFly?(opts?: unknown): void;
  feedbackBurst?(win: boolean, text?: string): void;
  captureCard?(card: { fishId: string; name: string; rank: number; stars: number; kgText: string; isNew: boolean }): void;
}

/** 模型帧口：离屏渲染取帧（无 WebGL 或无规格时返回 null，由调用方落占位）。 */
export interface ModelFramePort {
  modelFrame(key: string, w: number, h: number, tSec?: number, anim?: string): HTMLCanvasElement | null;
  modelHas(key: string): boolean;
  /** 牌面锚点换算：模型坐标锚点 → w×h 画布像素（与取帧同一取景）。
   *  本地桩环境可不实现，调用方须判空后回落手绘牌面。 */
  modelAnchorPx?(key: string, anchorName: string, w: number, h: number): { cx: number; cy: number; w?: number; h?: number } | null;
  drawPixelated(
    ctx: CanvasRenderingContext2D,
    im: CanvasImageSource | HTMLCanvasElement | HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): boolean;
}

// 存档与音效只暴露玩法需要的操作。读档、重置和设备开关由运行端持有。
export interface GamePorts {
  data: GameData;
  save: { save(state: GameState): void };
  sfx: { play(name: string): void };
  ui: UiFeedbackPort;
  getState(): GameState | null;
}

export interface DrawingPorts {
  data: GameData;
  actors: ActorsApi;
  model: ModelFramePort;
}
