import { restoreVoyage } from './voyages.ts';
import type { GameState } from '../support/types.ts';
import { isRecord, toRecord, num } from '../support/values.ts';
import { ensureRestaurantSlice } from './restaurant-state.ts';

// 存档中的数量会直接参与加法。迁移时统一转换，防止读到字符串后卖鱼、付款变成拼接。
function count(value: unknown, fallback = 0): number {
  const n = num(value ?? fallback, fallback);
  return Number.isSafeInteger(n) && n >= 0 ? n : fallback;
}

function inventory(value: unknown) {
  return Object.fromEntries(Object.entries(toRecord(value)).map(([id, n]) => [id, count(n)]));
}

// 以当前默认存档补齐旧版本。兼容读取与载入后真正进入一天是两个独立步骤。
export function migrate(old: GameState, base: GameState): GameState {
  const s = { ...base, ...old };
  s.version = 2;
  if (s.voyage && Array.isArray(s.voyage.log)) s.voyage = restoreVoyage(s.voyage);
  else delete s.voyage;
  s.day = count(s.day) || base.day;
  s.dayDives = count(s.dayDives);
  if (s.phase !== 'night' && s.phase !== 'afternoon') s.phase = 'morning';
  s.cash = count(s.cash, base.cash);
  s.debt = count(s.debt, base.debt);
  s.icebox = inventory(s.icebox);
  s.carryWeight = count(s.carryWeight);
  s.carryCap = count(s.carryCap) || base.carryCap;
  s.upgrades = { ...base.upgrades, ...inventory(s.upgrades) };
  for (const key of Object.keys(base.upgrades)) s.upgrades[key] ||= base.upgrades[key];
  if (!isRecord(s.weapons)) s.weapons = { harpoon: { level: 1, owned: true } };
  if (!s.equippedWeapon) s.equippedWeapon = 'harpoon';
  if (!isRecord(s.amulets)) s.amulets = { owned: [], equipped: [] };
  if (!Array.isArray(s.amulets.owned)) s.amulets.owned = [];
  if (!Array.isArray(s.amulets.equipped)) s.amulets.equipped = [];
  s.materials = inventory(s.materials);
  s.fishEggs = inventory(s.fishEggs);
  if (!isRecord(s.farm)) s.farm = { ponds: [], plots: [] };
  if (!Array.isArray(s.farm.ponds)) s.farm.ponds = [];
  if (!Array.isArray(s.farm.plots)) s.farm.plots = [];
  if (!isRecord(s.village)) s.village = { trust: 0, unlocked: false };
  if (!isRecord(s.story)) s.story = { chapter: 0, completedChapters: [] };
  if (!Array.isArray(s.story.completedChapters)) s.story.completedChapters = [];
  s.story.completedChapters = s.story.completedChapters
    .map((n) => Math.max(0, Math.round(num(n, 0))))
    .filter((n, i, arr) => arr.indexOf(n) === i);
  s.story.chapter = Math.max(0, Math.round(num(s.story.chapter, 0)));
  if (!('bossGiantSquid' in s)) (s as unknown as Record<string, unknown>).bossGiantSquid = 0;
  if (!s.bossGiantSquid && s.story.completedChapters.indexOf(1) >= 0) {
    s.story.completedChapters = s.story.completedChapters.filter((n) => n !== 1);
    if (s.story.chapter === 1) s.story.chapter = 0;
  }
  if (!isRecord(s.quests)) s.quests = { active: {}, done: {} };
  if (!isRecord(s.quests.active)) s.quests.active = {};
  if (!isRecord(s.quests.done)) s.quests.done = {};
  if (!isRecord(s.miniGames)) {
    s.miniGames = { best: {}, unlocked: {}, fishmanCoin: 0, daily: {}, seahorseRegistry: { registered: [], bonusGranted: false } };
  }
  if (!isRecord(s.miniGames.best)) s.miniGames.best = {};
  if (!isRecord(s.miniGames.unlocked)) s.miniGames.unlocked = {};
  s.miniGames.fishmanCoin = count(s.miniGames.fishmanCoin);
  if (!isRecord(s.miniGames.daily)) s.miniGames.daily = {};
  if (!isRecord(s.miniGames.seahorseRegistry)) s.miniGames.seahorseRegistry = { registered: [], bonusGranted: false };
  if (!Array.isArray(s.miniGames.seahorseRegistry.registered)) s.miniGames.seahorseRegistry.registered = [];
  if (typeof s.miniGames.seahorseRegistry.bonusGranted !== 'boolean') s.miniGames.seahorseRegistry.bonusGranted = false;
  if (!isRecord(s.photos)) s.photos = {};
  if (!isRecord(s.demoPhotos)) s.demoPhotos = {};
  if (!isRecord(s.achievements)) s.achievements = { claimed: {} };
  if (!isRecord(s.achievements.claimed)) s.achievements.claimed = {};
  if (isRecord(s.codex)) {
    const nc: GameState['codex'] = {};
    for (const k of Object.keys(s.codex)) {
      const v = s.codex[k] as unknown;
      if (typeof v === 'number') nc[k] = { count: v, bestStars: 1 };
      else {
        const rec = toRecord(v);
        nc[k] = { count: num(rec.count, 0), bestStars: num(rec.bestStars, 1) };
      }
    }
    s.codex = nc;
  } else {
    s.codex = {};
  }
  if (!s.bossGiantAniso) s.bossGiantAniso = 0;
  if (!('bossGreatWhite' in s)) (s as unknown as Record<string, unknown>).bossGreatWhite = 0;
  s.stats = { ...base.stats, ...inventory(s.stats) };
  if (!isRecord(s.settings)) s.settings = { sound: false };
  if (typeof s.settings.sound !== 'boolean') s.settings.sound = false;
  ensureRestaurantSlice(s);
  return s;
}
