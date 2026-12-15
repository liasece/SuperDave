import type { Play, PlayContext, CrabState } from '../../model/plays.ts';
import { clamp } from '../../../../support/values.ts';
import { syncMover } from '../../model/plays.ts';
import { W, H } from '../../model/config.ts';

export function createCrab({ round, endGame, toast }: PlayContext): Play<'dodge'> {
  const state: CrabState = { control: 'dodge', px: W / 2, drops: [], spawnT: 0, time: 0, dust: [],
    pearl: { x: 80 + round.random() * (W - 160), found: false }, lastX: W / 2, offsetX: 0, facing: 1 };

  function update(dt: number) {
    state.time += dt;
    if (round.keys['ArrowLeft'] || round.keys['KeyA']) state.px -= 380 * dt;
    if (round.keys['ArrowRight'] || round.keys['KeyD']) state.px += 380 * dt;
    state.px = clamp(state.px, 40, W - 40);
    syncMover(state);
    for (const dust of state.dust) dust.t += dt;
    state.dust = state.dust.filter(dust => dust.t < .5);
    state.spawnT -= dt;
    if (state.spawnT <= 0) { state.drops.push({ x: 60 + round.random() * (W - 120), y: -30, vy: 200 + round.random() * 120 }); state.spawnT = 0.5; }
    for (const d of state.drops) d.y += d.vy * dt;
    state.drops = state.drops.filter(d => d.y < H + 30);
    for (const d of state.drops) if (Math.abs(d.x - state.px) < 36 && d.y > H - 90) { endGame(false); return; }
    if (state.time >= 30) { endGame(false); return; }
    round.score = Math.max(round.score, Math.floor(state.time * 10));
  }

  function dodgeDig() {
    if (!state.pearl || state.pearl.found) return;
    state.dust.push({ x: state.px, y: H - 92, t: 0 });
    if (Math.abs(state.px - state.pearl.x) < 42) {
      state.pearl.found = true;
      round.score += 200;
      toast('翻到珍珠了！', 'good');
      endGame(true);
    } else {
      round.score = Math.max(0, round.score - 5);
    }
  }

  return {
    state, update,
    key(code) {
      if (code !== 'Space') return false;
      dodgeDig();
      return true;
    },
    click(x) { state.px = clamp(x, 40, W - 40); },
    debug() {
      return { pearl: { x: Math.round(state.pearl.x), found: state.pearl.found, px: Math.round(state.px) } };
    },
  };
}
