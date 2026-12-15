import type { KeyInput, WheelInput } from '../../support/input.ts';
import type { GameState } from '../../support/types.ts';

/* ---- 本地形状（与旧版运行期数据逐字段对齐） ---- */
export type HubTransaction = {
  a: 'buy' | 'research' | 'upgrade' | 'equipw' | 'equip' | 'unequip' | 'sell' | 'claimDemoPhotos' | 'registerSeahorse';
  id?: string;
};

export type HubNavigation = {
  a: 'accept' | 'claim' | 'opencodex' | 'openAlbum' | 'diveCamera' | 'play';
  id?: string;
};

export type PanelAction = HubTransaction | HubNavigation | { a: 'sleep' };

export interface PanelRow {
  label: string;
  desc?: string;
  action: PanelAction | null;
  disabled: boolean;
}

export interface PanelState {
  type: string;
  title: string;
  subtitle: string;
  lines: string[];
  rows: PanelRow[];
  footer: string;
}

export interface HudData {
  mode: string;
  day: number;
  cash: number;
  debt: number;
  phase: string;
  trust: number;
  trustMax: number;
  unlocked: boolean;
  drone: boolean;
  near: string | null;
  panel: string | null;
  arcade: boolean;
  questsDone: number;
  questsTotal: number;
  chapter: number;
  completedChapters: number[];
  goto: string | null;
}

export interface DebugPanel {
  type: string | null;
  scroll: number;
  rows: Array<{ label: string; action: PanelAction | null; disabled: boolean }>;
  visible: Array<{ i: number; label: string; action: PanelAction | null; disabled: boolean; y: number }>;
}

export interface HubResult {
  goto?: string;
  gotoId?: string;
  [key: string]: unknown;
}

export interface HubGame {
  start(opts?: { S?: GameState | null }): void;
  update(dt: number): void;
  onKeyUp(e: KeyInput): void;
  onMove(x: number, y: number): void;
  releaseInput(): void;
  onWheel(e: WheelInput): void;
  onKey(e: KeyInput): void;
  onClick(x: number, y: number): void;
  stop(): void;
  hudData(): HudData | null;
  openPanelById(id: string): boolean;
  readonly finished: boolean;
  readonly result: HubResult | null;
  readonly panelOpen: boolean;
  readonly debugPanel: DebugPanel | null;
}

/* ---- 模块状态（全部在工厂闭包里，外部只能经接口面读写） ---- */
export interface PlayerShape {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  moving: boolean;
  speed: number;
  walkT: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

export interface Bubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  phase: number;
}
