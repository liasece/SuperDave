import type { GameState } from '../support/types.ts';
import type { RestaurantSlice } from '../support/restaurant.ts';

export function defaultRestaurantSlice(): RestaurantSlice {
  return {
    counterFinish: 'wood',
    teaAssistant: false,
    employees: [],
    tastinessBest: {},
    cookstaLevel: 1,
    cookingFire: 0,
    goodReviews: 0,
    goodReviewTarget: null,
    researchedRecipeIds: [],
    branchUnlocked: false,
    menu: {
      slots: [null, null, null, null, null],
      portions: {},
      autoSupply: false,
      openedRecipeIds: [],
      seenNewRecipeIds: [],
      obtainedAt: {},
    },
  };
}

/** 旧档补齐入口：S 上没有或残缺 restaurant 整片时填默认值，已有合法值逐项保留。
 *  供组合根 migrate、菜单面板打开时调用；不改 icebox 等既有字段。 */
export function ensureRestaurantSlice(S: GameState): RestaurantSlice {
  const raw = (S as unknown as Record<string, unknown>).restaurant;
  const base = defaultRestaurantSlice();
  if (!raw || typeof raw !== 'object') {
    (S as unknown as Record<string, unknown>).restaurant = base;
    return base;
  }
  const r = raw as Record<string, unknown>;
  const menuRaw = r.menu && typeof r.menu === 'object' ? (r.menu as Record<string, unknown>) : {};
  const merged: RestaurantSlice = {
    counterFinish: r.counterFinish === 'teal' || r.counterFinish === 'plum' ? r.counterFinish : 'wood',
    teaAssistant: r.teaAssistant === true,
    employees: Array.isArray(r.employees) ? (r.employees as RestaurantSlice['employees']) : base.employees,
    tastinessBest:
      r.tastinessBest && typeof r.tastinessBest === 'object' ? (r.tastinessBest as Record<string, number>) : base.tastinessBest,
    cookstaLevel: typeof r.cookstaLevel === 'number' && r.cookstaLevel >= 1 ? r.cookstaLevel : base.cookstaLevel,
    cookingFire: typeof r.cookingFire === 'number' && r.cookingFire > 0 ? r.cookingFire : 0,
    goodReviews: typeof r.goodReviews === 'number' && r.goodReviews > 0 ? r.goodReviews : 0,
    goodReviewTarget: typeof r.goodReviewTarget === 'number' ? r.goodReviewTarget : null,
    researchedRecipeIds: Array.isArray(r.researchedRecipeIds) ? (r.researchedRecipeIds as string[]) : base.researchedRecipeIds,
    branchUnlocked: r.branchUnlocked === true,
    menu: {
      slots: Array.isArray(menuRaw.slots) ? (menuRaw.slots as Array<string | null>) : base.menu.slots,
      portions:
        menuRaw.portions && typeof menuRaw.portions === 'object' ? (menuRaw.portions as Record<string, number>) : base.menu.portions,
      autoSupply: menuRaw.autoSupply === true,
      openedRecipeIds: Array.isArray(menuRaw.openedRecipeIds) ? (menuRaw.openedRecipeIds as string[]) : base.menu.openedRecipeIds,
      seenNewRecipeIds: Array.isArray(menuRaw.seenNewRecipeIds) ? (menuRaw.seenNewRecipeIds as string[]) : base.menu.seenNewRecipeIds,
      obtainedAt:
        menuRaw.obtainedAt && typeof menuRaw.obtainedAt === 'object'
          ? (menuRaw.obtainedAt as Record<string, number>)
          : base.menu.obtainedAt,
    },
  };
  (S as unknown as Record<string, unknown>).restaurant = merged;
  return merged;
}
