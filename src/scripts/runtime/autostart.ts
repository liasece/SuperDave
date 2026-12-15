import { num } from '../support/values.ts';
import type { GameState } from '../support/types.ts';

export function seedAutostart(S: GameState, which: string): void {
  if (which === 'weapons') {
    S.weapons.rifle = { level: 1, owned: true };
    S.weapons.shotgun = { level: 2, owned: true };
    S.equippedWeapon = 'shotgun';
  } else if (which === 'amulets') {
    S.amulets.owned = ['dolphin', 'sharkfang', 'ecopouch', 'goldshell'];
    S.amulets.equipped = ['dolphin', 'sharkfang', 'ecopouch'];
  } else if (which === 'materials') {
    S.materials.shell = 4;
    S.materials.iron = 2;
    S.materials.scrap = 1;
    S.fishEggs.sardine = 3;
  } else if (which === 'farm') {
    const pond = S.farm?.ponds?.[0];
    if (pond) {
      pond.unlocked = true;
      pond.fish = {
        sardine: { eggs: 0, adults: 2 },
        clownfish: { eggs: 0, adults: 1 },
      };
    }
  } else if (which === 'kelp') {
    if (S.farm && Array.isArray(S.farm.plots)) {
      const day = Math.max(1, num(S.day, 1));
      S.farm.plots[0] = { crop: 'kelp', plantedDay: day, stage: 1 };
      S.farm.plots[1] = { crop: 'kelp2', plantedDay: day, stage: 2 };
      S.farm.plots[2] = { crop: 'seagrape', plantedDay: day, stage: 1 };
      S.farm.plots[3] = { crop: 'coral', plantedDay: day, stage: 3 };
    }
  } else if (which === 'codex') {
    S.codex.sardine = { count: 7, bestStars: 3 };
    S.codex.clownfish = { count: 2, bestStars: 2 };
    S.codex.lobster = { count: 1, bestStars: 1 };
  }
}
