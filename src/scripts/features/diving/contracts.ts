import type { KeyInput } from '../../support/input.ts';
import type { DiveHudData, DiveHudView, DiveResult, GameState } from '../../support/types.ts';

/** Boss 配置行（BOSSES 表的字段面；数值与旧版逐字一致）。 */
export interface BossConfig {
  hp: number;
  speed: number;
  chargeSpeed: number;
  summonEvery: number;
  phases: number;
  summonIds: string[];
  contactDamage: number;
  lootFish: string;
  lootCount: number;
  lootCash: number;
  intro: string;
}

/** 戴夫动画状态（只属本次下潜的一份 player 对象，绝不写进存档 S）。 */
export interface PlayerAnim {
  state: string;
  stateT: number;
  frameTime: number;
  tilt: number;
  prevFacing: number;
  turnT: number;
  hurtT: number;
  impX: number;
  impY: number;
  dashT: number;
  recoilT: number;
  recoilX: number;
  recoilY: number;
  dryT: number;
  toolT: number;
  bumpT: number;
  bumpCd: number;
  breathT: number;
  bregT: number;
  dustT: number;
  splashT: number;
  entryT: number;
  entrySplash: boolean;
  exiting: boolean;
  deadT: number;
  wasSurface: boolean;
  wasFloor: boolean;
  surfCd: number;
  torchAng: number;
  carryRatio: number;
  /** 站立回望（#146）：贴台面且鲨在屏时向鲨侧头转向的幅度 0..1（演示校准，无原作帧据，仅姿态近似）。 */
  lookAtShark: number;
}

export interface PlayerEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  hp: number;
  hpMax: number;
  oxygen: number;
  oxygenMax: number;
  invuln: number;
  anim: PlayerAnim;
  _warned?: boolean;
  _graceT?: number;
}

interface FishBody {
  id: string;
  habitat?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  hp: number;
  hpMax: number;
  behavior: string;
  t: number;
  state: string;
  stateT: number;
  isMinion: boolean;
  flip: boolean;
  animTime: number;
  flashT: number;
  dead?: boolean;
  asleep?: boolean;
  sleepT?: number;
  netT: number;
  tilt: number;
  turnT: number;
  inflateT: number;
  inkT: number;
  wakeT: number;
  fleeT: number;
  struggleT: number;
}

export interface SwimmingFish extends FishBody {
  isBoss: false;
  jetCd: number;
  prevVx: number;
  schoolPh: number;
  schoolId: number;
  schoolOffX: number;
  schoolOffY: number;
  schoolLeader: boolean;
  patrolShark?: boolean;
  cvxB: number;
  cvyB: number;
}

export interface BossEntity extends FishBody {
  isBoss: true;
  introRoared: boolean;
  phaseFxT: number;
  dyingT: number;
  summonTimer: number;
  phases: number;
  phase: number;
  telegraphKind?: 'charge' | 'slam';
  chargeVx: number;
  chargeVy: number;
  speedMul?: number;
  summoned?: boolean;
  slammed?: boolean;
}

export type FishEntity = SwimmingFish | BossEntity;

export interface HarpoonEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  pierce: number;
  t: number;
  type: string;
  stars: number;
  dmg: number;
  splash: boolean;
  dead?: boolean;
}

/** 鱼群剪影：远景残影只做位移与绘制，不带 hp/行为状态（#150）。 */
export interface SilhouetteFish {
  x: number;
  y: number;
  w: number;
  vx: number;
  ph: number;
  species: string;
  depth: string;
}

export interface ChestEntity {
  x: number;
  y: number;
  opened: boolean;
  t: number;
  openT?: number;
}

export interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  r: number;
  drag?: number;
}

export interface BubbleEntity {
  x: number;
  y: number;
  r: number;
  vy: number;
  life: number;
  seed?: number;
}

export interface CapGhostEntity {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  t: number;
  dur: number;
  kind: string;
  ox: number;
  oy: number;
}

/** start(opts) 入参：S 为存档引用（只改字段不替换引用），mode/bossId 与旧版一致。 */
export interface DiveStartOpts {
  S: GameState;
  mode?: string;
  bossId?: string | null;
}

/** debugState 的字段面（与旧版 getter 逐字一致，测试按字段断言）。 */
export interface DiveDebugState {
  mode: string;
  bossId: string | null;
  elapsed: number;
  discovered: number;
  visited: number[];
  stops: number;
  portraits: string[];
  chartOpen: boolean;
  cash: number;
  finished: boolean;
  boss: {
    id: string;
    hp: number;
    hpMax: number;
    phase: number;
    phases: number;
    x: number;
    y: number;
    state: string;
  } | null;
  harpoons: number;
  fishes: number;
  player: { x: number; y: number; vx: number; vy: number } | null;
  camera: { x: number; y: number };
  fishList: Array<{ id: string; hp: number; dead: boolean; asleep: boolean; x: number; y: number }>;
}

/** 玩法对外提供状态快照。场景装配完成后再附加绘制入口。 */
export interface DivingGame {
  readonly workingState: GameState;
  leaveDive(): void;
  start(opts: DiveStartOpts): void;
  update(dt: number): void;
  onMove(x: number, y: number): void;
  onDown(x: number, y: number): void;
  onUp(): void;
  releaseInput(): void;
  onKey(e: KeyInput): void;
  onKeyUp(e: KeyInput): void;
  onClick(x: number, y: number): void;
  useTool(name: string): void;
  readonly activeTool: string | null;
  readonly finished: boolean;
  readonly result: DiveResult | null;
  readonly debugState: DiveDebugState;
  readonly hudView: DiveHudView | null;
  readonly hudData: DiveHudData | null;
  /** 玩家主动结束本次潜水（潜水 HUD 按钮）：走 finish(false) 结算并保留渔获。
   *  与 stop() 的区别是语义：stop() 是调试/验收的外部强制中止，endDive() 是玩家正常游玩入口；
   *  两者最终都落到 finish(false)，因此不会出现两套结算结果。 */
  endDive(): void;
  stop(): void;
}
