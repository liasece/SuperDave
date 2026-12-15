import type { GameData, GameState, RecipeDef } from '../support/types.ts';
import { voyageLeg } from './voyages.ts';

// 厨房只有两个时令菜位。入店时确定，营业中不会因为扣料改变客人的订单或数字键。
const specials: Record<string, [string, number, keyof typeof angles]> = {
  sardine: ['银丝小卷', 600, 'maki'],
  mackerel: ['醋青花', 800, 'nigiri'],
  clownfish: ['珊瑚彩卷', 900, 'maki'],
  pufferfish: ['月轮薄切', 1100, 'sashimi'],
  jellyfish: ['冰花蜇丝', 800, 'sashimi'],
  crab: ['蟹肉手卷', 1200, 'maki'],
  yellowtail: ['炙鰤握', 1500, 'nigiri'],
  octopus: ['八腕花切', 1800, 'sashimi'],
  angelfish: ['金鳍小卷', 1300, 'maki'],
  moray: ['照烧鳝卷', 1900, 'maki'],
  squid: ['雪纹鱿鱼', 1500, 'nigiri'],
  bluetang: ['青潮卷', 1300, 'maki'],
  lobster: ['龙虾盛合', 2600, 'deluxe'],
  lanternfish: ['星灯握', 2200, 'nigiri'],
  oarfish: ['银带薄切', 3300, 'sashimi'],
  anglerfish: ['鮟鱇小宴', 2800, 'deluxe'],
  vampiresquid: ['紫苏蛸卷', 3100, 'maki'],
  coelacanth: ['古海盛合', 4200, 'deluxe'],
  fangtooth: ['深渊炙烧', 3000, 'nigiri'],
};
const angles = { nigiri: 20, sashimi: 18, maki: 22, deluxe: 16 };

export function specialRecipe(id: string, data: GameData): RecipeDef | undefined {
  const item = specials[id];
  const fish = data.fish[id];
  if (!item || !fish) return;
  const [name, basePrice, art] = item;
  return {
    name, basePrice, id: 'coast_' + id, icon: 'ui:sushi_' + art, tiltDeg: angles[art], spinDeg: -3,
    desc: '这道时令菜每份只用一条' + fish.name + '。', fishCost: [{ id, n: 1 }],
    difficulty: fish.zone === 'deep' ? 1.7 : fish.zone === 'mid' ? 1.35 : 1,
  };
}

export function kitchenRecipes(s: Pick<GameState,'icebox' | 'voyage' | 'restaurant'> | null, data: GameData) {
  const list = [...data.recipes];
  if (!s) return list;
  const preferred = voyageLeg(s)?.fish;
  const target = preferred && s.icebox[preferred] ? preferred : undefined;
  const selected = s.restaurant?.menu?.slots ?? [];
  const score = (id: string) => (selected.includes('coast_' + id) ? 10000 : 0)
    + (target === id ? 1000 : 0) + (s.icebox[id] || 0);
  const order = Object.keys(specials).filter(id => score(id) > 0).sort((a,b) => score(b) - score(a));
  for (const id of order.slice(0,2)) {
    const r = specialRecipe(id, data);
    if (r) list.push(r);
  }
  return list;
}

export function iceCapacity(s: {upgrades: { carry: number }; voyage?: {projects: readonly string[]}}, data: GameData) {
  return data.meta.iceboxCap + (s.voyage?.projects.includes('freezer') ? 10 : 0) + 5 * Math.max(0, Math.min(4, (s.upgrades?.carry || 1) - 1));
}

export function availableMeals(s: GameState, data: GameData) {
  return kitchenRecipes(s, data).filter(r => r.fishCost.every(f => (s.icebox[f.id] || 0) >= f.n));
}

// 鱼市收购价与图鉴基础价格一致。只有潜水时溢出的战利品享受护符的现金加成。
export function marketPrice(id: string, data: GameData) {
  return data.fish[id]?.price || 0;
}
