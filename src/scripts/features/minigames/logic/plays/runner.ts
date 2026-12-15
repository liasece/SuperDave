import type { Play, PlayContext, RunnerState } from '../../model/plays.ts';
import { W, H } from '../../model/config.ts';

export function createRunner({ round, endGame, rewardFly }: PlayContext): Play<'jump'> {
  const state: RunnerState = { control: 'jump', player: { x: 200, y: H - 160, vy: 0, onGround: true },
    obstacles: [], coins: [], spawnT: 0, coinT: 0, dist: 0, speed: 380, walkT: 0 };

  function update(dt: number) {
    const p = state.player;
    p.vy += 1400 * dt; p.y += p.vy * dt;
    if (p.y >= H - 160) { p.y = H - 160; p.vy = 0; p.onGround = true; }
    /* walkT 只在地面累进：沿用原 t*(st.speed/380) 的速率口径，但改为按
     * 真实帧步长 dt 累积——速度随时间变化（st.speed 每秒 +8）时相位才
     * 连续，空中则冻结当前相位，落地后在同一相位续跑而不跳变。 */
    if (p.onGround) state.walkT = (state.walkT || 0) + dt * (state.speed / 380);
    state.dist += state.speed * dt; state.speed += 8 * dt;
    state.spawnT -= dt; state.coinT -= dt;
    if (state.spawnT <= 0) { state.obstacles.push({ x: W + 40, w: 40 + round.random() * 30, h: 50 + round.random() * 60 }); state.spawnT = 0.9 + round.random() * 0.7; }
    if (state.coinT <= 0) { state.coins.push({ x: W + 40, y: H - 220 - round.random() * 120 }); state.coinT = 0.6 + round.random() * 0.5; }
    for (const o of state.obstacles) o.x -= state.speed * dt;
    for (const c of state.coins) c.x -= state.speed * dt;
    state.obstacles = state.obstacles.filter(o => o.x > -80);
    state.coins = state.coins.filter(c => c.x > -40);
    // 碰撞
    for (const o of state.obstacles) {
      if (p.x + 30 > o.x && p.x < o.x + o.w && p.y + 40 > H - 160 - o.h + 40) { endGame(false); return; }
    }
    for (const c of state.coins) {
      if (Math.abs(c.x - p.x) < 40 && Math.abs(c.y - p.y) < 50) {
        c.dead = true; round.score += 10;
        rewardFly(c.x, c.y);
      }
    }
    state.coins = state.coins.filter(c => !c.dead);
    round.score = Math.max(round.score, Math.floor(state.dist / 10));
    if (state.dist > 6000) endGame(true);
  }

  return {
    state, update,
    key(code) {
      if (code !== 'Space' || !state.player.onGround) return false;
      state.player.vy = -520;
      state.player.onGround = false;
      return true;
    },
    debug() {
      const { x, y, vy, onGround } = state.player;
      return { player: { x: Math.round(x), y: Math.round(y), vy: Math.round(vy), onGround } };
    },
  };
}
