import { landSurvey, finishVoyageNight } from './voyage.ts';
import { BOSS_FLAGS } from './unlocks.ts';
import type { DiveResult, NightResult, GameState, GameData } from '../support/types.ts';
import { isRecord } from '../support/values.ts';
import { ensureRestaurantSlice } from '../data/restaurant-state.ts';

export function nextBossDue(S: GameState): string | null {
  if (S.bossAttemptDay === S.day) return null;
  if (S.voyage) {
    const index = S.voyage.log.length + 1;
    const visits = [[4,'kingcrab'], [10,'giantsquid'], [18,'giantaniso'], [27,'megalodon'], [37,'greatwhite']] as const;
    // 新海区的挑战优先，错过的首领仍可在后续航次遇见。
    for (const [leg,id] of [...visits].reverse()) {
      const flag = BOSS_FLAGS[id];
      if (index >= leg && flag && !S[flag]) return id;
    }
    return null;
  }
  if (
    S.day >= 2 &&
    !S.bossGiantSquid &&
    !(S.story && Array.isArray(S.story.completedChapters) && S.story.completedChapters.indexOf(1) >= 0)
  )
    return 'giantsquid';
  if (S.day >= 2 && !S.bossKingcrab) return 'kingcrab';
  if (S.day >= 4 && !S.bossGiantAniso) return 'giantaniso';
  if (S.day >= 5 && !S.bossMegalodon) return 'megalodon';
  if (S.day >= 7 && !S.bossGreatWhite) return 'greatwhite';
  return null;
}

// 这里只列出一次潜水有权改动的持久字段。两端使用同一份清单，避免奖励漏存或覆盖外部设置。
function diveInventory(S: GameState) {
  const { icebox, codex, materials, fishEggs, photos, demoPhotos, amulets, stats } = S;
  return { icebox, codex, materials, fishEggs, photos, demoPhotos, amulets, stats };
}

export function beginDive(S: GameState): GameState {
  // 用与存档相同的序列化方式复制这些字段，兼容单文件版支持的早期浏览器。
  const inventory: ReturnType<typeof diveInventory> = JSON.parse(JSON.stringify(diveInventory(S)));
  inventory.stats.dives++;
  return { ...S, ...inventory, carryWeight: 0 };
}

// 死亡只撤销本次渔获。上岸现金优先还债，只有余款才进钱包。
export function settleDive(S: GameState, r: DiveResult, working: GameState) {
  const currentBoss = r.bossId;
  if (currentBoss) S.bossAttemptDay = S.day;
  else S.dayDives = (S.dayDives || 0) + 1;
  S.phase = 'afternoon';
  landSurvey(S, r);
  Object.assign(S, diveInventory(working), { carryWeight: 0 });
  if (r.dead) {
    for (const c of r.caught) {
      S.icebox[c.id] = Math.max(0, (S.icebox[c.id] || 0) - c.count);
    }
  }
  if (r.cash > 0) {
    const diveToDebt = Math.min(Math.max(0, S.debt), r.cash);
    S.debt -= diveToDebt;
    S.cash += r.cash - diveToDebt;
  }

  if (currentBoss && !r.dead && r.bossKilled) {
    const flag = BOSS_FLAGS[currentBoss];
    if (flag) S[flag] = 1;
  }
  if (r.dead) return null;
  const fish: Record<string, number> = {};
  for (const catchItem of r.caught) fish[catchItem.id] = (fish[catchItem.id] || 0) + catchItem.count;
  const boss: Record<string, number> = {};
  if (currentBoss && r.bossKilled) boss[currentBoss] = 1;
  return { fish, mat: r.mats || {}, boss };
}

export function settleNight(S: GameState, result: NightResult, meta: GameData['meta']) {
  const { icebox, reviews, ...nr } = result;
  S.icebox = { ...icebox };
  const shop = ensureRestaurantSlice(S);
  shop.goodReviews += reviews;
  shop.cookingFire += nr.perfect;
  shop.menu.portions = {};
  shop.menu.slots.fill(null);
  const debtBefore = S.debt;
  const total = (nr.revenue || 0) + (nr.tips || 0);
  const toDebt = Math.min(Math.max(0, S.debt), total, Math.round((total * 0.7) / 100) * 100);
  const keep = total - toDebt;
  S.cash += keep;
  S.debt = Math.max(0, S.debt - toDebt);
  S.phase = 'night';
  const voyage = finishVoyageNight(S, result);
  if (!isRecord(S.stats)) S.stats = { totalCaught: 0, totalRevenue: 0, bestNight: 0, dives: 0 };
  S.stats.totalRevenue += total;
  S.stats.bestNight = Math.max(S.stats.bestNight || 0, total);

  let interest = 0;
  if (S.debt > 0) {
    interest = meta.dailyInterest;
    S.debt += interest;
  }

  return {
    ...nr,
    day: S.day,
    debtBefore,
    toDebt,
    keep,
    interest,
    debtLeft: Math.max(0, S.debt),
    voyage,
  };
}
