import { clamp } from '../../../support/values.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { MinigameDef } from '../../../support/types.ts';
import type { MinigamesSession } from './session.ts';

export function createMinigamesQueries(round: MinigamesSession, deps: Pick<GamePorts, 'data'>) {
  function gameDef(): MinigameDef | null {
    return deps.data && deps.data.minigames ? (deps.data.minigames.find((m) => m.id === round.id) ?? null) : null;
  }

  /* 赌局配置只从 DATA.minigames[].gamble 读取。旧实现在 start/endGame 里硬编码
   * 卡片配对押 2000円并按 S.cash 结算，鲨鱼牙与寄居蟹则完全不下注；
   * 现在三款赌局统一用鱼人币、2 倍总返还和每日上限，避免多处口径漂移。 */
  function gambleCfg(): NonNullable<MinigameDef['gamble']> | null {
    const def = gameDef();
    return def && def.gamble && typeof def.gamble === 'object' ? def.gamble : null;
  }

  return { gameDef, gambleCfg, clamp };
}

export type MinigamesQueries = ReturnType<typeof createMinigamesQueries>;
