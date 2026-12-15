import type { GameData } from '../../../support/types.ts';
import type { MinigameControl, MinigameDebugState } from '../contracts.ts';

/* 每种玩法自带一套私有状态：字段只服务于本玩法，别的玩法看不到也用不上。
 * control 是判别字段，渲染与调试读侧靠它把状态收窄到具体玩法。 */

/** 跑酷（jump）：玩家、障碍、金币与步态相位。 */
export interface RunnerState {
  control: 'jump';
  player: { x: number; y: number; vy: number; onGround: boolean };
  obstacles: Array<{ x: number; w: number; h: number }>;
  coins: Array<{ x: number; y: number; dead?: boolean }>;
  spawnT: number;
  coinT: number;
  dist: number;
  speed: number;
  /** 行走步态时钟（秒）：只在地面累进，供绘制取相位。 */
  walkT: number;
}

/** 虚拟宠物（feed）：三项状态值与存活时长。 */
export interface PetState {
  control: 'feed';
  hunger: number;
  happy: number;
  energy: number;
  ticks: number;
}

/** 射击（shoot）：飞船位置、子弹与来敌。 */
export interface ShooterState extends MoverState {
  control: 'shoot';
  py: number;
  bullets: Array<{ x: number; y: number; vy: number; dead?: boolean }>;
  enemies: Array<{ x: number; y: number; vy: number; species: string; dead?: boolean }>;
  spawnT: number;
}

/** 鲨鱼牙（tap）：报数回合与回应窗口。 */
export interface ToothState {
  control: 'tap';
  roundsTotal: number;
  round: number;
  enemyNum: number;
  phase: 'wait' | 'player';
  stateT: number;
}

/** 寄居蟹找珍珠（dodge）：位置、落物、藏珠点与沙尘。 */
export interface CrabState extends MoverState {
  control: 'dodge';
  drops: Array<{ x: number; y: number; vy: number }>;
  spawnT: number;
  time: number;
  pearl: { x: number; found: boolean };
  dust: Array<{ x: number; y: number; t: number }>;
}

/** 卡片配对（flip）：牌面与首次翻开的牌。 */
export interface CardsState {
  control: 'flip';
  cards: Array<{ icon: string; x: number; y: number; w: number; h: number; flipped: boolean; matched: boolean }>;
}

/** 海马赛跑（mash）：连打进度、拦杆与参赛海马。 */
export interface RaceState {
  control: 'mash';
  mash: number;
  pos: number;
  hurdleT: number;
  hurdle: { x: number } | null;
  slide: number;
  time: number;
  rank: number;
  speedMult: number;
  seahorseFinished: boolean;
  activeSeahorse: string | null;
}

/** control → 状态：判别联合的映射表，新增玩法在此登记一行。 */
export interface PlayStateMap {
  jump: RunnerState;
  feed: PetState;
  shoot: ShooterState;
  tap: ToothState;
  dodge: CrabState;
  flip: CardsState;
  mash: RaceState;
}

export type PlayState = PlayStateMap[MinigameControl];

/** 横向移动角色的姿态：位移偏移与朝向（射击倾角与寄居蟹朝向共用）。 */
export interface MoverState {
  px: number;
  lastX: number;
  offsetX: number;
  facing: number;
}

/** 结算本帧的位移姿态：偏移量与朝向在帧末回写，绘制只读不改。 */
export function syncMover(state: MoverState): void {
  const dx = state.px - state.lastX;
  state.lastX = state.px;
  state.offsetX = dx;
  if (Math.abs(dx) > 0.01) state.facing = Math.sign(dx);
}


export interface PlayContext {
  round: {
    score: number;
    readonly keys: Readonly<Record<string, boolean>>;
    random(): number;
    effect(): number;
  };
  data: Pick<GameData, 'seahorses'>;
  registered: readonly string[];
  endGame(win: boolean): void;
  toast(message: string, type?: string): void;
  rewardFly(x: number, y: number): void;
}

export type PlayDebug = Partial<Pick<MinigameDebugState,
  'player' | 'cards' | 'activeSeahorse' | 'tooth' | 'pearl' | 'race'
>>;

// 每个玩法的操作只闭包引用本局状态。画面只能取得 state。
export interface Play<C extends MinigameControl = MinigameControl> {
  state: PlayStateMap[C];
  update(dt: number): void;
  key?(code: string): boolean;
  click?(x: number, y: number): void;
  debug?(): PlayDebug;
}
