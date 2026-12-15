import type { KeyInput } from '../../support/input.ts';
import type { GameState, CropDef } from '../../support/types.ts';

// 场景、收获和跨日规则共用实际存档的数据结构。
export type FarmShape = GameState['farm'];
export type PondEntry = FarmShape['ponds'][number];
export type PondFishEntry = PondEntry['fish'][string];
export type PlotEntry = NonNullable<FarmShape['plots'][number]>;
export type LandPlotKind = NonNullable<PlotEntry['kind']>;

export interface PlotInfo {
  cropId: string;
  def: CropDef | null;
  name: string;
  days: number;
  stage: number;
  mature: boolean;
  remain: number;
  ratio: number;
}

export interface AdvanceSummary {
  hatched: number;
  bred: number;
  grown: number;
  matured: number;
  eggsBacklog: number;
  day: number;
}

export interface HarvestOut {
  crops: Array<{ id: string; name: string; price: number }>;
  fish: Array<{ id: string; name: string; count: number; price: number }>;
  cash: number;
  materials: Record<string, number>;
  eggs: number;
  day: number;
}

export interface FarmStopResult {
  mode: string;
  day: number;
  cashGain: number;
  crops: number;
  exited: boolean;
}

export interface FarmStartOpts {
  S?: GameState | null;
  mode?: string;
}

export interface RectLike {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ActionBtn extends RectLike {
  id: string;
  label: string;
  kind?: string;
  disabled?: boolean;
}

export interface FarmCard extends RectLike {
  i: number;
  cx: number;
}

export interface PanelLayout {
  rect: RectLike;
  close: ActionBtn;
  rows: ActionBtn[];
}

export interface PickerRowData {
  id: string;
  kind: 'egg' | 'seed';
  name: string;
  zone?: string;
  price: number;
  owned?: number;
  cost: number;
  days?: number;
  detail: string;
}

export interface PickerRow extends RectLike {
  data: PickerRowData;
  place?: ActionBtn;
  buy?: ActionBtn;
}

export interface PickerLayout {
  rect: RectLike;
  close: ActionBtn;
  rows: PickerRow[];
}

export interface FarmLayout {
  switchMode: ActionBtn;
  harvestAll: ActionBtn;
  back: ActionBtn;
  cards: FarmCard[];
  actions: ActionBtn[];
  panel: PanelLayout | null;
  picker: PickerLayout | null;
}

export interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grav: number;
  life: number;
  color: string;
  r: number;
  seed?: boolean;
}

export interface Flyer {
  x0: number;
  y0: number;
  age: number;
  life: number;
  cropId: string;
  icon: string;
  color: string;
}

export interface FarmGame {
  start(opts?: FarmStartOpts): void;
  update(dt: number): void;
  onKeyUp(e: KeyInput): void;
  onMove(x: number, y: number): void;
  releaseInput(): void;
  onKey(e: KeyInput): void;
  onClick(x: number, y: number): void;
  stop(): void;
  advanceDay(state?: GameState | null, opts?: { quiet?: boolean }): AdvanceSummary;
  harvest(state?: GameState | null, opts?: { keep?: number }): HarvestOut;
  readonly finished: boolean;
  readonly result: FarmStopResult | null;
  readonly hudData: { mode: string; day: number; cash: number } | null;
}
