import type { Play, PlayContext, RaceState } from '../../model/plays.ts';
import { W } from '../../model/config.ts';

export function createRace({ round, endGame, registered, data }: PlayContext): Play<'mash'> {
  const activeSeahorse = registered[registered.length - 1] ?? null;
  const horse = data.seahorses?.find(h => h.id === activeSeahorse);
  const rank = Math.min(4, Math.max(1, Math.round(Number(horse?.rank) || 1)));
  const state: RaceState = { control: 'mash', mash: 0, pos: 0, hurdleT: 2, hurdle: null, slide: 0, time: 0,
    rank, speedMult: 1 + .15 * (rank - 1), activeSeahorse, seahorseFinished: false };

  function update(dt: number) {
    state.time += dt;
    /* 名次系数只乘连打推进项；连打衰减改按时间等价换算，避免刷新率改变名次手感。
     * 拦杆仍以固定 400px/s 接近，不随名次加速，否则高名次反而更难跨栏。 */

    state.pos += state.mash * 3 * state.speedMult * Math.max(0, Number(dt) || 0);
    state.mash *= Math.pow(0.9, Math.max(0, Number(dt) || 0) * 60);
    state.hurdleT -= dt;
    if (state.hurdleT <= 0 && !state.hurdle) { state.hurdle = { x: W + 60 }; state.hurdleT = 2.5; }
    if (state.hurdle) {
      state.hurdle.x -= 400 * dt;
      if (state.hurdle.x < 200 && state.hurdle.x > 120) {
        if (round.keys['ArrowDown'] || round.keys['KeyS']) { state.slide = 0.3; state.hurdle = null; round.score += 20; }
        else if (state.hurdle.x < 160) { state.seahorseFinished = true; endGame(false); return; }
      }
      if (state.hurdle && state.hurdle.x < -60) state.hurdle = null;
    }
    state.slide = Math.max(0, state.slide - dt);
    round.score = Math.max(round.score, Math.floor(state.pos / 10));
    if (state.pos > 3000) { state.seahorseFinished = true; endGame(true); }
  }

  return {
    state, update,
    key(code) {
      if (code !== 'Space') return false;
      state.mash++;
      return true;
    },
    debug() {
      const { pos, mash, rank, speedMult, activeSeahorse, seahorseFinished } = state;
      return { activeSeahorse, race: {
        pos: Math.round(pos), mash: Math.round(mash), rank,
        speedMult: Math.round(speedMult * 100) / 100, finished: seahorseFinished,
      } };
    },
  };
}
