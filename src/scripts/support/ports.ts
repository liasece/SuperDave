/**
 * 场景端口 — 逻辑层与 UI / 资产层之间的冻结接口面（R3）。
 *
 * 为什么需要端口文件：如果六个场景直接引用 window.UI、window.Game 等
 * 全局，调用关系就只能靠运行观察发现，新旧链路迁移时也无从静态核对。
 * 因此这里把场景真正用到的能力面显式声明为接口，由组合根把实现注入
 * 每个场景的工厂；场景只依赖端口与 DATA / Actors 管道，不 import Vue，
 * 不读裸全局标识符。compat 全局（A1–A14）由组合根统一从同一批实现
 * 挂出，保证页面内求值与测试脚本看到的对象和场景实际调用的对象一致。
 */
import type { GameState, GameData } from './types';
import type { SaveApi } from '../data/save';
import type { SfxApi } from '../data/sfx';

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
  KEYS: Record<string, Record<string, string>>;
  frame(key: string, w: number, h: number, tSec?: number, anim?: string): HTMLCanvasElement | null;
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

/** 每个场景工厂统一接收的依赖包（组合根注入；场景不得自行读 window 全局补齐）。 */
export interface SceneDeps {
  data: GameData;
  save: SaveApi;
  sfx: SfxApi;
  actors: ActorsApi;
  ui: UiFeedbackPort & { captureCard?: UiFeedbackPort['captureCard'] };
  model: ModelFramePort;
  /** 当前存档引用（主控持有；场景 start 时以显式参数为准，此处仅供无参查询）。 */
  getState(): GameState | null;
}
