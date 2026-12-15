import { randomSequence } from '../../../support/random.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { CompletedEntry, VillageState } from '../contracts.ts';
import { WORLD_W, WALK_BOTTOM } from '../model/config.ts';
import { completionText } from '../../../progression/quest-text.ts';
import type { VillageSession } from '../model/session.ts';

export function createVillageFeedback(village: VillageSession, deps: Pick<GamePorts, 'save' | 'sfx' | 'ui'>) {
  const noise = randomSequence(13);

  function sfx(name: string) {
    deps.sfx.play(name);
  }

  function persist(st: VillageState | null) {
    if (st) deps.save.save(st);
  }

  function toast(message: string, type = 'info') {
    deps.ui.toast(message, type);
  }

  function showDialog(lines: Array<{ name?: string; text?: string }>) {
    if (deps.ui.dialog) {
      deps.ui.dialog(lines);
      return true;
    }
    if (lines[0]) toast((lines[0].name || '') + '：' + (lines[0].text || ''));
    return false;
  }

  function announce(state: VillageState, entry: CompletedEntry) {
    const text = completionText(entry);
    toast(text, 'good');
    sfx('perfect');
    // 潜水结算也会结算任务。只有当前访问的存档可以改变村庄内的特效和访问记录。
    if (state !== village.save || !village.started || village.finished) return;
    village.visitCompleted.push(entry);
    village.banner = {
      text,
      life: 5.1,
      age: 0,
      color: '#ffd166',
    };
    if (village.player) {
      village.questBeam = { x: village.player.x, y: village.player.y, age: 0, life: 1.65 };
      burst(village.player.x, village.player.y - 60, '#ffd166', 18);
      burst(village.player.x, village.player.y - 40, '#fff3c4', 10);
    }
  }

  function updateBubbles(dt: number) {
    for (const b of village.bubbles) {
      b.y -= b.vy * dt;
      b.x += Math.sin(village.t * 0.8 + b.phase) * 6 * dt;
      if (b.y < 200) {
        b.y = WALK_BOTTOM + noise() * 40;
        b.x = noise() * WORLD_W;
      }
    }
  }

  function updateParticles(dt: number) {
    for (const p of village.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt;
    }
    village.particles = village.particles.filter(function (p) {
      return p.life > 0;
    });
  }

  function burst(x: number, y: number, color: string, n: number) {
    for (let i = 0; i < n; i++) {
      const a = noise() * Math.PI * 2;
      const sp = 40 + noise() * 150;
      village.particles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 60,
        life: 0.75 + noise() * 0.9,
        color: color,
        size: 2 + noise() * 4,
      });
    }
  }

  function seedBubbles() {
    village.bubbles = [];
    for (let i = 0; i < 26; i++) {
      village.bubbles.push({
        x: noise() * WORLD_W,
        y: 240 + noise() * (WALK_BOTTOM - 200),
        r: 1.5 + noise() * 3.5,
        vy: 14 + noise() * 30,
        phase: noise() * Math.PI * 2,
      });
    }
  }

  return {
    announce,
    sfx,
    toast,
    persist,
    burst,
    updateBubbles,
    updateParticles,
    seedBubbles,
    showDialog,
  };
}

export type VillageFeedback = ReturnType<typeof createVillageFeedback>;
