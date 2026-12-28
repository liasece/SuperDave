import type { Play, PlayContext, ShooterState } from '../../model/plays.ts';
import { clamp } from '../../../../support/values.ts';
import { syncMover } from '../../model/plays.ts';
import { W, H } from '../../model/config.ts';

export function createShooter({ round, endGame }: PlayContext): Play<'shoot'> {
  const state: ShooterState = { control: 'shoot', px: W / 2, py: H - 100, bullets: [], enemies: [],
    spawnT: 0, lastX: W / 2, offsetX: 0, facing: 1 };

  function update(dt: number) {
    if (round.keys['ArrowLeft'] || round.keys['KeyA']) state.px -= 400 * dt;
    if (round.keys['ArrowRight'] || round.keys['KeyD']) state.px += 400 * dt;
    state.px = clamp(state.px, 40, W - 40);
    syncMover(state);
    state.spawnT -= dt;
    if (state.spawnT <= 0) {
      // species 只决定绘制模型，不进判定：命中盒固定 ±30、撞机盒固定 ±40。
      const species = ['sardine', 'clownfish', 'pufferfish', 'mackerel', 'jellyfish'];
      state.enemies.push({ x: 100 + round.random() * (W - 200), y: -40, vy: 120 + round.random() * 80, species: species[Math.floor(round.effect() * species.length)] });
      state.spawnT = 0.7;
    }
    for (const b of state.bullets) b.y += b.vy * dt;
    for (const e of state.enemies) e.y += e.vy * dt;
    state.bullets = state.bullets.filter(b => b.y > -20);
    state.enemies = state.enemies.filter(e => e.y < H + 40);
    // 子弹和目标在同一帧也只能消耗一次，统一在遍历后移除。
    for (const b of state.bullets) for (const e of state.enemies) {
      if (!e.dead && Math.abs(b.x - e.x) < 30 && Math.abs(b.y - e.y) < 30) {
        e.dead = b.dead = true;
        round.score += 20;
        break;
      }
    }
    state.bullets = state.bullets.filter(b => !b.dead);
    state.enemies = state.enemies.filter(e => !e.dead);
    // 玩家被撞到
    for (const e of state.enemies) if (Math.abs(e.x - state.px) < 40 && Math.abs(e.y - state.py) < 40) { endGame(false); return; }
    if (round.score >= 400) endGame(true);
  }

  return {
    state, update,
    key(code) {
      if (code !== 'Space') return false;
      state.bullets.push({ x: state.px, y: state.py - 20, vy: -700 });
      return true;
    },
  };
}
