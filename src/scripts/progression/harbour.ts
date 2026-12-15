import type { GameState, GameData } from '../support/types.ts';
import { voyageLeg, LEGS, PROJECTS, goalLabel, supperLabel } from '../data/voyages.ts';
import { availableMeals, iceCapacity, marketPrice } from '../data/market.ts';
import { fieldCount, stamps } from './voyage.ts';
import { nextBossDue } from './settlement.ts';

export function targets(s: GameState, data: GameData) {
  const v = s.voyage, leg = voyageLeg(s);
  if (!v || !leg) return [];
  const mask = stamps(v);
  return [
    { text: '调查浮标 ' + v.stops + '/' + leg.route.length, done: !!(mask & 1) },
    { text: goalLabel(leg, data.fish[leg.fish].name) + ' ' + fieldCount(v) + '/' + leg.count, done: !!(mask & 2) },
    { text: supperLabel(leg), done: !!(mask & 4) },
  ];
}

export function completed(s: GameState) {
  return s.debt <= 0 && (!s.voyage || s.voyage.log.length === LEGS.length);
}

export function harbourView(s: GameState, data: GameData) {
  const stock = Object.entries(s.icebox).filter(([,n]) => n>0);
  const onboard = stock.reduce((sum,[,n]) => sum+n,0);
  const limit = iceCapacity(s, data);
  const meals = availableMeals(s, data).map(r => r.name);
  const due = nextBossDue(s);
  const voyage = s.voyage;
  return {
    day: s.day, phase: s.phase, debt: s.debt, cash: s.cash, limit, onboard,
    canDive: canDive(s), meals, targets: targets(s,data),
    boss: due ? data.fish[due].name : '',
    log: voyage ? [...voyage.log] : null,
    projects: voyage ? [...voyage.projects] : [], coins: s.miniGames.fishmanCoin || 0,
    stock: stock.map(([id,n]) => ({
      id, count: n, name: data.fish[id]?.name || id, price: marketPrice(id, data),
    })),
  };
}

// 正常流程留一次补给机会。再下水不会刷新宝箱和海底金币。
export function canDive(s: GameState) {
  return s.phase !== 'night' && (s.dayDives || 0) < 2;
}

export function sellFish(s: GameState, id: string, data: GameData, all: boolean) {
  const qty = s.icebox[id], price = marketPrice(id, data);
  if (!(qty > 0 && price > 0)) return 0;
  const n = all ? qty : 1;
  s.icebox[id] -= n;
  s.cash += n * price;
  return n * price;
}

export function buildProject(s: GameState, id: string) {
  const project = PROJECTS.find(p => p.id === id);
  const v = s.voyage;
  if (!project || !v || v.log.length < project.after || v.projects.includes(id) || s.cash < project.cost) return 0;
  s.cash -= project.cost;
  v.projects.push(id);
  return project.cost;
}

export function repay(s: GameState) {
  const amount = Math.max(0, Math.min(s.cash, s.debt));
  s.cash -= amount;
  s.debt -= amount;
  return amount;
}
