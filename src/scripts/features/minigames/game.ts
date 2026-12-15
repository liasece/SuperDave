import type { KeyInput } from '../../support/input.ts';
import type { GamePorts } from '../../support/ports.ts';
import { roundRandom } from '../../support/random.ts';
import type { MinigameControl, MinigamesGame } from './contracts.ts';
import type { Play, PlayContext } from './model/plays.ts';
import { createMinigamesQueries } from './model/queries.ts';
import { createMinigamesSession } from './model/session.ts';
import { createMinigamesSettlement } from './logic/settlement.ts';
import { createRunner } from './logic/plays/runner.ts';
import { createPet } from './logic/plays/pet.ts';
import { createShooter } from './logic/plays/shooter.ts';
import { createTooth } from './logic/plays/tooth.ts';
import { createCrab } from './logic/plays/crab.ts';
import { createCards } from './logic/plays/cards.ts';
import { createRace } from './logic/plays/race.ts';

const games: { [C in MinigameControl]: (ctx: PlayContext) => Play<C> } = {
  jump: createRunner,
  feed: createPet,
  shoot: createShooter,
  tap: createTooth,
  dodge: createCrab,
  flip: createCards,
  mash: createRace,
};

export function createMinigamesGame(deps: Pick<GamePorts, 'data' | 'save' | 'ui'>) {
  const round = createMinigamesSession();
  const queries = createMinigamesQueries(round, deps);
  const { ensureMiniState, placeBet, endGame, toast } = createMinigamesSettlement(round, deps, queries);

  const start: MinigamesGame['start'] = ({ S, id = 'leah' }) => {
    Object.assign(round, createMinigamesSession(), roundRandom(), { save: S, id });
    const def = queries.gameDef();
    const registered = ensureMiniState()?.seahorseRegistry.registered ?? [];
    if (def?.requiresSeahorseRegistration && !registered.length) {
      round.finished = true;
      round.result = { id, score: 0, win: false, bet: 0, payout: 0, wonCoin: 0, reason: 'not-registered' };
      toast('先在游戏厅登记一匹海马，再来参加海马赛跑', 'bad');
      return;
    }
    const create = games[def?.control ?? 'jump'];
    round.play = create({
      round, endGame, toast, data: deps.data, registered,
      rewardFly(x, y) { deps.ui.rewardFly?.({ from: { x, y }, text: '+10' }); },
    });
    placeBet(id);
  };

  function onKey(e: KeyInput) {
    if (round.finished) return;
    round.keys[e.code] = true;
    if (round.play?.key?.(e.code)) e.preventDefault?.();
  }

  const api: MinigamesGame = {
    start, onKey,
    update(dt) {
      if (round.finished || !round.play) return;
      round.t += dt;
      round.cntT = Math.min(1.58, round.cntT + Math.max(0, dt));
      round.play.update(dt);
    },
    onKeyUp(e) { round.keys[e.code] = false; },
    releaseInput() { round.keys = {}; },
    onClick(x, y) { if (!round.finished) round.play?.click?.(x, y); },
    stop() { if (!round.finished && round.play) endGame(false); },
    get finished() { return round.finished; },
    get result() { return round.result; },
    get hudData() {
      return { id: round.id, control: round.play?.state.control ?? null, score: round.score, over: round.finished };
    },
    get debugState() {
      const mg = round.save?.miniGames;
      const daily = mg?.daily?.[String(round.save?.day ?? 1)]?.[round.id ?? ''];
      const registry = mg?.seahorseRegistry;
      return {
        id: round.id, control: round.play?.state.control ?? null, finished: round.finished, score: round.score,
        bet: round.bet, payout: round.result?.payout ?? 0, wonCoin: round.result?.wonCoin ?? 0,
        fishmanCoin: mg?.fishmanCoin ?? 0,
        daily: { wins: daily?.wins ?? 0, coinsWon: daily?.coinsWon ?? 0 },
        seahorseRegistry: { registered: [...(registry?.registered ?? [])], bonusGranted: !!registry?.bonusGranted },
        player: null, cards: null, activeSeahorse: null, tooth: null, pearl: null, race: null,
        ...round.play?.debug?.(),
      };
    },
  };

  return { api, round, queries };
}
