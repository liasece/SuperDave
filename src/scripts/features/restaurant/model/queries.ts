import { clamp } from '../../../support/values.ts';
import type { NormRecipe, Customer } from '../contracts.ts';
import { CONFIG } from './config.ts';
import type { RestaurantSession } from './session.ts';

export function createRestaurantQueries(shop: RestaurantSession) {
  function dayNumber() {
    if (shop.save?.voyage) return 1 + Math.floor(shop.save.voyage.log.length / 4);
    return shop.save && typeof shop.save.day === 'number' && shop.save.day > 0 ? shop.save.day : 1;
  }

  function isPending(): boolean {
    return !!shop.night && shop.night.phase === 'pending';
  }

  function roundToHundred(v: number) {
    return Math.round(v / CONFIG.PRICE_ROUND) * CONFIG.PRICE_ROUND;
  }

  function sushiIconKey(recipeId: string) {
    return shop.recipes.find(r => r.id === recipeId)?.icon ?? 'ui:sushi_' + recipeId;
  }

  function iceboxCount(fishId: string) {
    if (!shop.save || !shop.save.icebox) return 0;
    var n = shop.save.icebox[fishId];
    return typeof n === 'number' && n > 0 ? n : 0;
  }

  // 空菜单沿用自动配菜。明确选过菜时，即使已售罄也不能偷偷换成另一道菜。
  function remaining(recipe: NormRecipe): number {
    const menu = shop.save?.restaurant?.menu;
    if (!menu?.slots.some(Boolean)) return Infinity;
    if (!menu.slots.includes(recipe.id)) return 0;
    return menu.autoSupply ? Infinity : menu.portions[recipe.id] || 0;
  }

  function hasFish(recipe: NormRecipe): boolean {
    return remaining(recipe) > 0 && recipe.fishCost.every((f) => iceboxCount(f.id) >= f.n);
  }

  // 找一份料理该端给谁：在等位、未被预定、点的是同种寿司的客人里挑耐心最低（最急）的
  function findTarget(recipeId: string) {
    var best: Customer | null = null;
    for (var i = 0; i < shop.night.customers.length; i++) {
      var c = shop.night.customers[i];
      if (c.state !== 'waiting' || c.committed) continue;
      var r = shop.recipes[c.orderRecipe];
      if (!r || r.id !== recipeId) continue;
      if (!best || c.patience < best.patience) best = c;
    }
    return best;
  }

  return {
    findTarget,
    hasFish,
    remaining,
    iceboxCount,
    dayNumber,
    clamp,
    roundToHundred,
    isPending,
    sushiIconKey,
  };
}

export type RestaurantQueries = ReturnType<typeof createRestaurantQueries>;
