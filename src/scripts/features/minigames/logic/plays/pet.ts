import type { Play, PlayContext, PetState } from '../../model/plays.ts';
import { clamp } from '../../../../support/values.ts';

export function createPet({ round, endGame }: PlayContext): Play<'feed'> {
  const state: PetState = { control: 'feed', hunger: 60, happy: 60, energy: 60, ticks: 0 };

  function feed(code: string) {
    if (code === 'Digit1') { state.hunger = clamp(state.hunger + 20, 0, 100); state.happy = clamp(state.happy + 5, 0, 100); }
    if (code === 'Digit2') { state.happy = clamp(state.happy + 20, 0, 100); state.energy = clamp(state.energy - 5, 0, 100); }
    if (code === 'Digit3') { state.energy = clamp(state.energy + 25, 0, 100); }
    round.score += 5;
  }

  function update(dt: number) {
    state.ticks += dt;
    state.hunger = clamp(state.hunger - 4 * dt, 0, 100);
    state.happy = clamp(state.happy - 3 * dt, 0, 100);
    state.energy = clamp(state.energy - 3 * dt, 0, 100);
    /* 分数取「喂食攒分」与「三维状态平均」的较高者：旧版每帧直接赋值覆盖，
     * feed() 里 +5 的喂食奖励下一帧就被状态平均值冲掉，喂得再勤也不涨分。 */
    round.score = Math.max(round.score, Math.floor((state.hunger + state.happy + state.energy) / 3));
    if (state.ticks > 40) endGame(true);
  }

  return {
    state, update,
    key(code) {
      if (!['Digit1', 'Digit2', 'Digit3'].includes(code)) return false;
      feed(code);
      return true;
    },
  };
}
