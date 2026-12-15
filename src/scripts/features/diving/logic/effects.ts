import type { DivingSession } from '../model/session.ts';

export function createDivingEffects(dive: Pick<DivingSession, 'ripples' | 'particles' | 'effect'>) {
  function spawnRipple(x: number, y: number, maxR?: number): void {
    dive.ripples.push({ x, y, t: 0, dur: 1.05, maxR: maxR || 46 });
    if (dive.ripples.length > 40) dive.ripples.splice(0, dive.ripples.length - 40);
  }

  function burst(x: number, y: number, color: string, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = dive.effect() * Math.PI * 2;
      const sp = 60 + dive.effect() * 160;
      dive.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.75 + dive.effect() * 0.6, color, r: 2 + dive.effect() * 3 });
    }
  }

  return { spawnRipple, burst };
}

export type DivingEffects = ReturnType<typeof createDivingEffects>;
