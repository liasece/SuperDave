import type { KeyInput } from '../../support/input.ts';
import type { CompletedEntry, QuestCtx } from '../../progression/quests.ts';
export type { CompletedEntry, QuestCtx, QuestNeed } from '../../progression/quests.ts';
import type { GameState } from '../../support/types.ts';

/* ---- 本地形状（与旧版运行期数据逐字段对齐） ---- */
export interface NpcSpot {
  id: string;
  /** 人物 id（drawCharacter 的 charId）：来自 DATA.villagers[].char，面板与
   *  小屋逻辑仍按 id 走，所以 id 与 char 必须分开存、不得再用 id 冒充人物。 */
  char?: string;
  kind: string;
  name: string;
  role: string;
  desc: string;
  x: number;
  y: number;
}

export interface PanelAction {
  a: string;
  id?: string;
  name?: string;
}

export interface PanelRow {
  label: string;
  tag?: string;
  tagColor?: string;
  desc?: string;
  right?: string;
  disabled: boolean;
  action: PanelAction | null;
}

export interface PanelState {
  type: string;
  npcId: string | null;
  title: string;
  subtitle: string;
  lines: string[];
  rows: PanelRow[];
  footer: string;
}

export interface HitRect {
  x: number;
  y: number;
  w: number;
  h: number;
  action: PanelAction;
}

export interface PlayerState {
  x: number;
  y: number;
  facing: number;
  walk: number;
  moving: boolean;
  _px: number;
  _py: number;
}

export interface VillageResult {
  trust: number;
  completedQuests: string[];
  completed: CompletedEntry[];
  cash: number;
  unlocked: boolean;
  drone: boolean;
  goto: { minigame: string } | null;
  reason: string;
}

export type VillageState = GameState;

export interface VillageGame {
  start(opts?: { S?: GameState | null }): void;
  update(dt: number): void;
  onKeyUp(e: KeyInput): void;
  onMove(x: number, y: number): void;
  releaseInput(): void;
  onKey(e: KeyInput): void;
  onClick(x: number, y: number): void;
  stop(): void;
  readonly finished: boolean;
  readonly result: VillageResult | null;
  readonly hudData: {
    trust: number;
    trustMax: number;
    trustNext: number;
    unlocked: boolean;
    questsTotal: number;
    questsDone: number;
    cash: number;
    day: number;
    chapter: number;
    completedChapters: number[];
    drone: boolean;
    arcade: boolean;
    near: string | null;
    panel: string | null;
    finished: boolean;
  };
  readonly debugState: {
    started: boolean;
    finished: boolean;
    trust: number;
    unlocked: boolean;
    panel: string | null;
    near: string | null;
    player: { x: number; y: number } | null;
    npcs: Array<{ id: string; name: string; x: number }>;
    visitCompleted: string[];
  };
  checkQuest(targetS?: GameState | null, ctx?: QuestCtx): CompletedEntry[];
  acceptQuest(stIn: GameState | null | undefined, id: string): void;
  hasDrone(st?: GameState | null): boolean;
}

/* ---- 鲛人村组件拼装表（2026-12-11 场景重构，唯一的摆放真源）----
 * 建筑、灯笼、洞窟背景、地面与道具已拆为独立 3D 单模（建造器在
 * tools/render3d/model/village-buildings.ts、village-lanterns.ts、
 * village-backdrop.ts，经 village-parts.ts 的 buildVillagePart 分发，
 * 清单条目在 tools/render3d/render.ts，键 scene:village_* / scene:bg_village）。
 * 每件组件原点贴地、正面朝相机；本表给出世界坐标 x、接地线 baseY、视觉高 h，
 * 宽由各模型实测包围盒宽高比 aspect 推出。拼合时按「远景小屋 → NPC 小屋 →
 * 游戏厅/村口门 → 村牌 → 灯笼 → 墙边道具」的画家顺序落位，前景道具
 * （FRONT_PROPS）在角色之后画，压出纵深。招牌文字由 Canvas 叠加在模型
 * 空白 plank 上，位置口径与模型侧一致（均按建筑高度比例、从地面算）：
 * 小屋牌心 51%、游戏厅招牌框 84% 与状态带 62%、村口门悬牌 68%、村牌大牌 70%。 */
export interface VillagePiece {
  key: string; // 模型键（scene:village_*）
  x: number; // 世界横坐标（组件中心）
  baseY: number; // 接地线（画家纵深，越小越远）
  h: number; // 视觉高（px）
  aspect: number; // 模型宽÷高（实测包围盒）
  flip?: boolean; // 水平镜像（同模型复用时换一边、也错开摆动相位）
  phase?: number; // 动画相位偏移（秒，只取 0 / 0.5 两档免得缓存膨胀）
}

export interface Bubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  phase: number;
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
