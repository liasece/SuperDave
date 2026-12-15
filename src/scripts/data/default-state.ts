import type { GameState } from '../support/types.ts';
import { defaultRestaurantSlice } from './restaurant-state.ts';

export function defaultGameState(startDebt: number): GameState {
  return {
    version: 2,
    day: 1,
    phase: 'morning', // morning | afternoon | night
    cash: 0,
    debt: startDebt,
    icebox: {}, // { fishId: count } 餐厅食材
    carryWeight: 0, // 本次潜水当前背负重量
    carryCap: 30, // 当前载重上限（受装载箱 + 护符影响）
    upgrades: { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 },
    weapons: { harpoon: { level: 1, owned: true } },
    equippedWeapon: 'harpoon',
    amulets: { owned: [], equipped: [] },
    materials: {},
    fishEggs: {},
    farm: {
      ponds: [
        { unlocked: true, level: 1, fish: {} },
        { unlocked: false, level: 1, fish: {} },
        { unlocked: false, level: 1, fish: {} },
        { unlocked: false, level: 1, fish: {} },
        { unlocked: false, level: 1, fish: {} },
        { unlocked: false, level: 1, fish: {} },
      ],
      plots: [],
    },
    village: { trust: 0, unlocked: false },
    story: { chapter: 0, completedChapters: [] },
    quests: { active: {}, done: {} },
    miniGames: { best: {}, unlocked: {}, fishmanCoin: 0, daily: {}, seahorseRegistry: { registered: [], bonusGranted: false } },
    photos: {},
    demoPhotos: {},
    achievements: { claimed: {} },
    codex: {}, // { fishId: { count, bestStars } }
    bossKingcrab: 0,
    bossMegalodon: 0,
    bossGiantAniso: 0,
    bossGreatWhite: 0,
    bossGiantSquid: 0,
    stats: { totalCaught: 0, totalRevenue: 0, bestNight: 0, dives: 0 },
    // 菜单与经营切片（可选新字段，追加不递增 version；旧档由 ensureRestaurantSlice 补齐）
    restaurant: defaultRestaurantSlice(),
    settings: { sound: false }, // 声音只在本次运行生效，旧存档仍保留这个字段。
  };
}
