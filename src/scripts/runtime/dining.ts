import { specialRecipe } from '../data/market.ts';
import { voyageLeg, supperNames } from '../data/voyages.ts';
import { stamps, stars } from '../progression/voyage.ts';
import { markRaw } from 'vue';
import { ensureRestaurantSlice } from '../data/restaurant-state.ts';
import { num } from '../support/values.ts';
import type { RestaurantGame } from '../features/restaurant/contracts.ts';
import type { GamePorts } from '../support/ports.ts';
import { uiProjection, restaurantTabsForMode, type MenuConfirmPayload } from '../stores/ui-projection';

export function createDining(
  { data: DATA, save, getState }: Pick<GamePorts, 'data' | 'save' | 'getState'>,
  Restaurant: Pick<RestaurantGame, 'phase' | 'menuRecipes' | 'serviceStatus' | 'openBusiness' | 'forceEnd'>,
  isActive: () => boolean,
) {
  function syncRestaurantChrome(mode: 'pending' | 'service' | 'locked'): void {
    const S = getState();
    if (!S) {
      uiProjection.restaurantChrome.visible = false;
      return;
    }
    const slice = ensureRestaurantSlice(S);

    const l = voyageLeg(S);
    uiProjection.restaurantChrome = {
      recipes: markRaw(Restaurant.menuRecipes),
      goal: l ? { label: l.service === 'signature' ? ((specialRecipe(l.fish, DATA)?.name || '招牌菜') + '结账') : supperNames[l.service], key: l.service, quota: l.quota, best: S.voyage?.serviceBest || 0 } : undefined,
      voyageReady: S.voyage && stars(stamps(S.voyage)) >= 2,
      visible: true,
      mode,
      cash: Math.max(0, Math.round(num(S.cash, 0))),
      day: S.day,
      status: Restaurant.serviceStatus,
      tool: null,
      goodReviews: slice.goodReviews,
      goodReviewTarget: slice.goodReviewTarget,
      cookstaLevel: slice.cookstaLevel,
      cookingFire: slice.cookingFire,
      cookstaBubbleLit: slice.cookingFire > 0 && Restaurant.menuRecipes.some(r => !slice.researchedRecipeIds.includes(r.id)),
      // 横幅与黄钮只在 pending 出现；营业中不渲染，避免与餐厅画布的制作按钮区重叠。
      // 今日菜单的入口在营业中改走五宫格「菜单」格（lit），语义不变、位置不重复。
      bannerVisible: mode === 'pending',
      bannerText: '编排菜单',
      tabs: restaurantTabsForMode(mode, (id) => {
        if (id === 'menu') return slice.menu.seenNewRecipeIds.length === 0 && slice.menu.slots.some((slot) => slot != null);
        if (id === 'research') return slice.cookingFire > 0;
        return false;
      }),
    };
  }

  function restaurantTab(id: string): void {
    const S = getState();
    if (!S || !isActive() || Restaurant.serviceStatus.closing) return;
    if (id === 'open') {
      Restaurant.openBusiness();
      syncRestaurantChrome('service');
      return;
    }
    if (id === 'close') {
      Restaurant.forceEnd();
      return;
    }
    if (id === 'menu') {
      openMenuPanel();
      return;
    }
    const tab = uiProjection.restaurantChrome.tabs.find((t) => t.id === id);
    if (!tab || tab.visual === 'locked') return;
    uiProjection.restaurantChrome.tool = tab.id;
    uiProjection.panel.S = markRaw(S);
    uiProjection.panel.id = 'dining';
  }

  function changeDiningSetting(value: string): void {
    const S = getState();
    if (!S || !isActive() || uiProjection.panel.id !== 'dining' || uiProjection.restaurantChrome.mode !== 'pending') return;
    const slice = ensureRestaurantSlice(S);
    const tool = uiProjection.restaurantChrome.tool;
    if (tool === 'staff') slice.teaAssistant = !slice.teaAssistant;
    else if (tool === 'decor' && (value === 'wood' || value === 'plum' || value === 'teal')) slice.counterFinish = value;
    else if (
      tool === 'research' &&
      slice.cookingFire > 0 &&
      !slice.researchedRecipeIds.includes(value) &&
      Restaurant.menuRecipes.some((r) => r.id === value)
    ) {
      slice.cookingFire--;
      slice.researchedRecipeIds.push(value);
    } else return;
    save.save(S);
    uiProjection.panel.id = null;
    uiProjection.panel.S = null;
    syncRestaurantChrome('pending');
  }

  function openMenuPanel(): void {
    const S = getState();
    if (!S) return;
    ensureRestaurantSlice(S);
    // markRaw：S 是存档不是界面状态；被深度代理后面板的任一派生计算都会把整棵存档树
    // 订阅进来，与宿主回写同一引用叠成无限重渲染（点「营业」卡死的真凶）。见 ui-projection 文件头。
    uiProjection.panel.id = 'menu';
    uiProjection.panel.S = markRaw(S);
    syncRestaurantChrome(isActive() ? (Restaurant.phase === 'open' ? 'service' : 'pending') : 'pending');
  }

  function syncMenuPayload(payload: MenuConfirmPayload): void {
    const S = getState();
    if (!S || !isActive() || Restaurant.phase !== 'pending') return;
    const slice = ensureRestaurantSlice(S);
    slice.menu.slots = [...payload.slots];
    slice.menu.portions = payload.discardOnly ? {} : { ...payload.portions };
    slice.menu.autoSupply = payload.autoSupply;
    save.save(S);
    syncRestaurantChrome('pending');
  }

  function startServiceFromMenu(payload: MenuConfirmPayload): void {
    if (!isActive() || Restaurant.phase !== 'pending') return;
    syncMenuPayload(payload);
    uiProjection.panel.id = null;
    uiProjection.panel.S = null;
    if (isActive()) {
      Restaurant.openBusiness();
      syncRestaurantChrome('service');
    }
  }

  function markRecipeSeen(id: string) {
    const menu = getState()?.restaurant?.menu;
    if (!isActive() || !menu || !Restaurant.menuRecipes.some((r) => r.id === id)) return;
    if (!menu.seenNewRecipeIds.includes(id)) menu.seenNewRecipeIds.push(id);
    if (!menu.openedRecipeIds.includes(id)) menu.openedRecipeIds.push(id);
    menu.obtainedAt[id] ??= Math.max(0, ...Object.values(menu.obtainedAt)) + 1;
  }

  function updateStatus() {
    const chrome = uiProjection.restaurantChrome;
    if (chrome.visible && chrome.status) Object.assign(chrome.status, Restaurant.serviceStatus);
  }

  return {
    syncRestaurantChrome,
    restaurantTab,
    changeDiningSetting,
    syncMenuPayload,
    startServiceFromMenu,
    markRecipeSeen,
    updateStatus,
  };
}
