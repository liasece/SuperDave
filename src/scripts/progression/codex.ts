import type { GameState, GameData } from '../support/types.ts';

const bonuses = { shallow: 5000, mid: 12000, deep: 25000 };
const names: Record<string, string> = { shallow: '浅海', mid: '中海', deep: '深海' };

// 玩家可以从据点或兼容入口打开图鉴。同一分区只在首次凑齐时入账。
export function claimCodexCards(state: GameState, fish: GameData['fish']) {
  const awards: string[] = [];
  const entries = Object.entries(fish);
  for (const [zone, bonus] of Object.entries(bonuses)) {
    if (state.cards?.claimed?.[zone]) continue;
    const pool = entries.filter(([, f]) => f.zone === zone && !f.boss && !f.seahorse);
    if (
      !pool.length ||
      !pool.every(([id]) => {
        const entry = state.codex?.[id];
        return (typeof entry === 'number' ? entry : entry?.count) > 0;
      })
    )
      continue;
    state.cards ??= { claimed: {} };
    state.cards.claimed ??= {};
    state.cards.claimed[zone] = 1;
    state.cash += bonus;
    awards.push('Marinca 卡册凑齐：' + names[zone] + '分区奖励 ' + bonus.toLocaleString('zh-CN') + ' 円！');
  }
  return awards;
}
