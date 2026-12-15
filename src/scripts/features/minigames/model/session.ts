import { roundRandom } from '../../../support/random.ts';
import type { GameState } from '../../../support/types.ts';
import type { MinigameResult } from '../contracts.ts';
import type { Play } from './plays.ts';

export function createMinigamesSession() {
  return {
    ...roundRandom(0),
    save: null as GameState | null,
    id: null as string | null,
    play: null as Play | null,
    result: null as MinigameResult | null,
    finished: false,
    score: 0,
    bet: 0,
    t: 0,
    cntT: 0,
    keys: {} as Record<string, boolean>,
  };
}

export type MinigamesSession = ReturnType<typeof createMinigamesSession>;
