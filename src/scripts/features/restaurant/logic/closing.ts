import { CONFIG } from '../model/config.ts';
import type { RestaurantSession } from '../model/session.ts';

export function createRestaurantClosing(shop: RestaurantSession) {
  // 熄灯动画和暂停退出都读取同一份结果。开工后浪费的食材照扣，尚未付款的顾客不计收入。
  function endNight(): void {
    const { night, status } = shop;
    if (!night || status.finished || status.nightResult || night.phase !== 'open') return;
    night.closing = true;
    night.closingTimer = CONFIG.CLOSED_LAMP_DURATION;
    night.closedOverlayAlpha = 0;
    status.nightResult = {
      revenue: night.revenue,
      tips: night.tips,
      dishes: night.dishes,
      perfect: night.perfect,
      angry: night.angry,
      badReviews: night.badReviews,
      expectMiss: night.expectMiss,
      signature: night.signature,
      teaServed: night.teaServed,
      tableCleaned: night.tableCleaned,
      tableTimeout: night.tableTimeout,
      reputation: night.reputation,
      reviews: night.goodReviews,
      icebox: { ...shop.save?.icebox },
    };
  }

  return { endNight };
}

export type RestaurantClosing = ReturnType<typeof createRestaurantClosing>;
