import { roundRandom } from '../../../support/random.ts';
import type { GameState, NightResult } from '../../../support/types.ts';
import type { NormRecipe, NightState } from '../contracts.ts';

export function createRestaurantSession() {
  return {
    ...roundRandom(0),
    save: null as GameState | null, // 筹备期读取当前存档，营业时改用当晚的库存和菜单
    recipes: [] as NormRecipe[], // 归一化后的配方表（按入店时的库存确定时令菜）
    night: null! as NightState, // 当晚运行时状态，start 时整体重建；未 start 前为 null（render/update 已判空，内部函数只在 start 后被调用）
    status: { finished: false, nightResult: null as NightResult | null },
  };
}

export type RestaurantSession = Omit<ReturnType<typeof createRestaurantSession>, 'save'> & {
  save: Pick<GameState, 'day' | 'icebox' | 'restaurant' | 'voyage'> | null;
};
