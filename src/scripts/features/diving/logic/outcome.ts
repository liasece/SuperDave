import { iceCapacity } from '../../../data/market.ts';
import type { DivingEffects } from './effects.ts';
import { SURFACE_Y } from '../../../data/reef.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { OutcomeSession } from '../model/session.ts';

export function createDivingOutcome(dive: OutcomeSession, deps: Pick<GamePorts, 'data'>, effects: DivingEffects) {
  const { burst, spawnRipple } = effects;

  function iceboxSpace() {
    const stored = Object.values(dive.save.icebox).reduce((sum, count) => sum + (Number(count) || 0), 0);
    return Math.max(0, iceCapacity(dive.save, deps.data) - stored);
  }

  function addCash(amount: number) {
    dive.diveCash += amount;
  }

  function addMaterial(id: string, n: number): void {
    if (!dive.save.materials) dive.save.materials = {};
    dive.save.materials[id] = (dive.save.materials[id] || 0) + n;
    dive.diveMats[id] = (dive.diveMats[id] || 0) + n;
  }

  function drawAmulet() {
    const { amulets } = dive.save;
    if (!Array.isArray(amulets.owned)) amulets.owned = [];
    const pool = (deps.data.amulets ?? []).filter(item => !amulets.owned.includes(item.id));
    if (!pool.length || dive.random() >= 0.5) return null;
    const { id } = pool[Math.floor(dive.random() * pool.length)];
    amulets.owned.push(id);
    return id;
  }

  // 图鉴记录一次发现，结算按实际获得的条数统计。首领奖励可以部分入柜，其余折现。
  function recordFish(id: string, stars: number, count = 1, stored = count) {
    const old = dive.save.codex[id];
    const entry = typeof old === 'number' ? { count: old, bestStars: 1 } : old ?? { count: 0, bestStars: 0 };
    entry.count = (entry.count || 0) + 1;
    entry.bestStars = Math.max(entry.bestStars || 0, stars);
    dive.save.codex[id] = entry;
    if (stored > 0) dive.save.icebox[id] = (dive.save.icebox[id] || 0) + stored;
    dive.caught[id] = (dive.caught[id] || 0) + count;
    dive.caughtMax[id] = Math.max(dive.caughtMax[id] || 0, stars);
    return entry;
  }

  // 普通捕获先检查两种容量。宝箱和首领掉落不占背包重量，也不增加捕获次数。
  function storeCatch(id: string, stars: number, weight: number, capacity: number) {
    const { save } = dive;
    if (save.carryWeight + weight > capacity) return 'heavy';
    if (!iceboxSpace()) return 'full';
    const entry = recordFish(id, stars);
    save.carryWeight += weight;
    save.stats.totalCaught = (save.stats.totalCaught || 0) + 1;
    const rare = deps.data.fish[id].rarity >= 3;
    const egg = rare && dive.random() < 0.5;
    if (egg) save.fishEggs[id] = (save.fishEggs[id] || 0) + 1;
    if (rare && deps.data.materials?.meat && dive.random() < 0.6) addMaterial('meat', 1);
    return { entry, egg };
  }

  /* ---- 结束本次下潜 ---- */
  function finish(dead: boolean): void {
    if (dive.finished) return;
    dive.finished = true;
    if (!dead && dive.player && dive.player.anim && dive.player.y < SURFACE_Y + 220) {
      dive.player.anim.exiting = true;
      spawnRipple(dive.player.x, SURFACE_Y + 2, 70);
      burst(dive.player.x, SURFACE_Y + 2, '#dff6ff', 10);
    }
    /* 渔获估值按本次最高星级折算：一星（击杀）0.8 倍、二星（鱼叉）原价、
     * 三星（活捉）1.5 倍。旧版 total 只按表价×条数，星级只进图鉴不进估值，
     * 玩家为三星活捉多花的功夫在结算屏上看不见回报。 */
    const STAR_PRICE: Record<number, number> = { 1: 0.8, 2: 1, 3: 1.5 };
    const caughtList = Object.keys(dive.caught).map(id => ({
      id, name: deps.data.fish[id].name, price: deps.data.fish[id].price, count: dive.caught[id],
      stars: dive.caughtMax[id] || ((dive.save.codex && dive.save.codex[id] && dive.save.codex[id].bestStars) || 1),
    }));
    const total = caughtList.reduce((s, c) => s + c.price * c.count * (STAR_PRICE[c.stars] || 1), 0);
    dive.result = {
      caught: caughtList,
      survey: dive.mode === 'normal' && dive.save.voyage
        ? { stops: dive.survey.stops, portraits: [...dive.survey.portraits] } : undefined,
      total,
      cash: dive.diveCash,
      oxygenLeft: Math.ceil(dive.player.oxygen),
      hpLeft: dive.player.hp,
      dead,
      bossKilled: dive.mode === 'boss' && !dive.boss,
      bossId: dive.mode === 'boss' ? dive.bossId : null,
      mats: dive.diveMats,
      time: dive.elapsed,
    };
    /* 上岸卸货：载重清零，Hub 上显示的背负量回到空载（与 start() 的归零成对）。 */
    if (dive.save) dive.save.carryWeight = 0;
  }

  return { iceboxSpace, recordFish, storeCatch, addCash, addMaterial, drawAmulet, finish };
}

export type DivingOutcome = ReturnType<typeof createDivingOutcome>;
