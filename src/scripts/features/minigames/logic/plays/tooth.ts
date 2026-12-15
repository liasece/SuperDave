import type { Play, PlayContext, ToothState } from '../../model/plays.ts';

export function createTooth({ round, endGame, toast }: PlayContext): Play<'tap'> {
  const state: ToothState = { control: 'tap', roundsTotal: 16, round: 0, enemyNum: 0, phase: 'wait', stateT: 1 };

  function nextToothRound() {
    state.enemyNum = 1 + Math.floor(round.random() * 3);
    state.phase = 'player'; state.stateT = 3;
  }

  function tap(code: string) {
    if (state.phase !== 'player') return;
    const need = 4 - state.enemyNum;
    const pressed = code === 'Digit1' ? 1 : code === 'Digit2' ? 2 : code === 'Digit3' ? 3 : code === 'Digit4' ? 4 : 0;
    if (!pressed) return;
    if (pressed === need) {
      round.score += 15;
      state.round++;
      state.phase = 'wait'; state.stateT = 0.6;
      toast('回应正确：' + need + ' = 4 − ' + state.enemyNum, 'good');
    } else {
      round.score = Math.max(0, round.score - 5);
      toast('对手报了 ' + state.enemyNum + '，你应该按 ' + need, 'bad');
      endGame(false);
    }
    if (state.round >= state.roundsTotal) endGame(true);
  }

  function update(dt: number) {
    if (state.phase === 'wait') {
      state.stateT -= dt;
      if (state.stateT <= 0) {
        if (state.round >= state.roundsTotal) { endGame(true); return; }
        nextToothRound();
      }
      return;
    }
    if (state.phase === 'player') {
      state.stateT -= dt;
      if (state.stateT <= 0) { toast('数牙超时了', 'bad'); endGame(false); }
    }
  }

  return {
    state, update,
    key(code) {
      if (!/^Digit[1-4]$/.test(code)) return false;
      tap(code);
      return true;
    },
    debug() {
      const { enemyNum, round, roundsTotal } = state;
      return { tooth: { enemyNum, round, roundsTotal, need: enemyNum ? 4 - enemyNum : 0 } };
    },
  };
}
