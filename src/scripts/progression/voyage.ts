import { trustOf, refreshUnlocks } from './unlocks.ts';
import type { GameState, Voyage, DiveResult, NightResult } from '../support/types.ts';
import { newVoyage, LEGS, LEG_COUNT, voyageLeg } from '../data/voyages.ts';

export function fieldCount(v: { log: readonly number[]; landed: Record<string,number>; portraits: readonly string[] }, caught: Record<string, number> = {}, photos: readonly string[] = []) {
  const leg = LEGS[v.log.length];
  if (!leg) return 0;
  switch (leg.goal) {
    case 'special': return (v.landed[leg.fish] || 0) + (caught[leg.fish] || 0);
    case 'portrait': return new Set([...v.portraits, ...photos]).size;
    case 'variety': return new Set([...Object.keys(v.landed), ...Object.keys(caught)]).size;
    case 'catch': return [...Object.values(v.landed), ...Object.values(caught)].reduce((a,b) => a+b,0);
  }
}

// 退出、遇险和挑战首领都不能清空上一次已带回港口的进度。
export function landSurvey(s: GameState, result: DiveResult) {
  const v = s.voyage;
  if (!v || !voyageLeg(s) || result.dead || result.bossId) return;
  for (const item of result.caught) v.landed[item.id] = (v.landed[item.id] || 0) + item.count;
  if (!result.survey) return;
  v.portraits = [...new Set([...v.portraits, ...result.survey.portraits])];
  v.stops = Math.max(v.stops, result.survey.stops);
}

export function stamps(v: Voyage) {
  const l = LEGS[v.log.length];
  if (!l) return 0;
  return (v.stops >= l.route.length ? 1 : 0) | (fieldCount(v) >= l.count ? 2 : 0) | (v.serviceBest >= l.quota ? 4 : 0);
}

export function stars(mask: number) {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);
}

export function finishVoyageNight(s: GameState, r: NightResult) {
  const v = s.voyage, l = voyageLeg(s);
  if (!v || !l) return;
  const service = { signature: r.signature || 0, tea: r.teaServed || 0, tables: r.tableCleaned || 0, tips: r.tips,
    sales: r.tips + r.revenue, perfect: r.perfect, reviews: r.reviews }[l.service];
  v.serviceBest = Math.max(service, v.serviceBest);
  const mask = stamps(v);
  const passed = stars(mask) >= 2 && r.reviews > 0;
  const index = v.log.length;
  const bonus = passed ? 3500 + Math.floor(index / LEG_COUNT) * 1500 + (mask === 7 ? 3500 : 0) : 0;
  const coins = passed ? 100 : 0;
  const trust = passed && (index + 1) % 5 === 0 ? 1 : 0;
  if (passed) {
    s.cash += bonus;
    s.miniGames.fishmanCoin = (Number(s.miniGames.fishmanCoin) || 0) + coins;
    if (trust) {
      s.village.trust = trustOf(s) + trust;
      refreshUnlocks(s);
    }
    s.voyage = newVoyage([...v.log, mask], v.projects);
  }
  return { index, mask, bonus, coins, trust, passed, serviceBest: v.serviceBest, customers: r.reviews };
}
