import type { KeyInput } from '../../support/input.ts';
import type { GameState, MinigameDef } from '../../support/types.ts';

/** 一局结算（result getter；bet/payout/wonCoin 为赌局三元组，练习局为 0）。 */
export interface MinigameResult {
  id: string | null;
  score: number;
  win: boolean;
  bet: number;
  payout: number;
  wonCoin: number;
  reason?: string;
}

/** 玩法控制键：既是各玩法在存档数据里的 control 取值，也是状态联合的判别字段。 */
export type MinigameControl = MinigameDef['control'];

/** debugState 快照字段面（A16，与旧 getter 逐字段一致）。 */
export interface MinigameDebugState {
  id: string | null;
  control: MinigameControl | null;
  finished: boolean;
  score: number;
  player: { x: number; y: number; vy: number; onGround: boolean } | null;
  cards: Array<{ icon: string; x: number; y: number; w: number; h: number; flipped: boolean; matched: boolean }> | null;
  bet: number;
  payout: number;
  wonCoin: number;
  fishmanCoin: number;
  daily: { wins: number; coinsWon: number };
  seahorseRegistry: { registered: string[]; bonusGranted: boolean };
  activeSeahorse: string | null;
  tooth: { enemyNum: number; round: number; roundsTotal: number; need: number } | null;
  pearl: { x: number; found: boolean; px: number } | null;
  race: { pos: number; mash: number; rank: number; speedMult: number; finished: boolean } | null;
}

export interface MinigamesGame {
  start(opts: { S: GameState; id?: string }): void;
  update(dt: number): void;
  onKeyUp(e: KeyInput): void;
  releaseInput(): void;
  onKey(e: KeyInput): void;
  onClick(x: number, y: number): void;
  stop(): void;
  readonly finished: boolean;
  readonly result: MinigameResult | null;
  readonly hudData: { id: string | null; control: MinigameControl | null; score: number; over: boolean };
  readonly debugState: MinigameDebugState;
}
