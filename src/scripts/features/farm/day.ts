import type { GameData, GameState } from '../../support/types.ts';
import type { AdvanceSummary } from './contracts.ts';
import { createFarmQueries } from './model/queries.ts';
import { bredStar, ensureFarmState, ensureFishStars } from './model/save-state.ts';

// 日期由运行端先推进。这里不读取场景，不写持久存储，也不重复处理已推进的日期。
export function advanceFarmDay(s: GameState, data: GameData): AdvanceSummary {
  const queries = createFarmQueries({ data });
  const { farmPondDefs, pondCap, pondTotal, fishFitsPond, num, clamp, plotInfo } = queries;
  const summ: AdvanceSummary = { hatched: 0, bred: 0, grown: 0, matured: 0, eggsBacklog: 0, day: s.day };
  if (s.farm?.lastAdvanceDay === s.day) return summ;
  ensureFarmState(s, queries);
  const stock = s.farm;
  summ.day = s.day;

  /* ---- 养鱼场：鱼卵 → 成鱼；同种两条成鱼繁殖 ---- */
  const pondDefs = farmPondDefs();
  for (let i = 0; i < pondDefs.length; i++) {
    const pond = stock.ponds[i];
    if (!pond || !pond.unlocked) continue;
    const cap = pondCap(i, pond);
    for (const id of Object.keys(pond.fish)) {
      const e = pond.fish[id];
      if (!e) continue;
      ensureFishStars(e, queries);
      if (e.eggs > 0) {
        /* 孵化：鱼卵星级队列出队给新成鱼，队列缺位的旧卵按 1 星演示值（#294/#295）。 */
        const hatchedStars = e.eggStars ? e.eggStars.slice(0, e.eggs) : [];
        e.adults += e.eggs;
        summ.hatched += e.eggs;
        e.eggs = 0;
        e.eggStars = [];
        e.stars = (e.stars || []).concat(hatchedStars);
        ensureFishStars(e, queries);
      }
      /* 只有与池塘深度匹配的鱼种才会繁殖；塞错深度的旧数据仍能卖出。
       * 子代星级走 bredStar 演示链（二星可繁三星）；鱼卵出现概率与三星
       * 更易得的分布未核到，登记待核（#295），此处不编概率公式。 */
      if (e.adults >= 2 && fishFitsPond(id, i)) {
        const free = Math.max(0, cap - pondTotal(pond));
        const want = Math.floor(e.adults / 2);
        const add = Math.min(free, want);
        if (add > 0) {
          // bredStar 会按当前数量补足旧档缺失的星级，不能提前给新卵补上一星。
          const cs = bredStar(e, queries);
          e.eggs += add;
          summ.bred += add;
          e.eggStars = (e.eggStars || []).concat(Array.from({ length: add }, () => cs));
        } else if (free === 0) {
          /* 池塘挤满时，最多 2 枚繁殖卵转入鱼卵库存，同种库存上限 9，
             防止挂机刷卵把经济打穿。 */
          const eggs = Math.max(0, num(s.fishEggs[id], 0));
          const backlog = Math.min(want, 2, Math.max(0, 9 - eggs));
          if (backlog > 0) {
            s.fishEggs[id] = eggs + backlog;
            summ.eggsBacklog += backlog;
          }
        }
      }
    }
  }

  /* ---- 海藻农场：每块地 stage +1，到 days 即成熟 ----
   * 登记（#468/#472）：advanceDay「过一天」语义骨架保留；原作按时段生长
   * （3/4/5/6 时段六作物、上午/下午播种错峰浪费一时段）需 game-data 作物表
   * 改时段字段 + 本处按时段推进，属跨文件规格，未核定版前不臆改。 */
  for (const plot of stock.plots) {
    const info = plotInfo(plot);
    if (!info || info.mature || !plot) continue;
    plot.stage = clamp(info.stage + 1, 0, info.days);
    summ.grown++;
    if (plot.stage >= info.days) summ.matured++;
  }

  stock.lastAdvanceDay = s.day;
  return summ;
}

export function farmDayMessage(summary: AdvanceSummary): string {
  const messages: string[] = [];
  if (summary.hatched) messages.push('成鱼 ' + summary.hatched + ' 条');
  if (summary.bred) messages.push('新卵 ' + summary.bred + ' 枚');
  if (summary.eggsBacklog) messages.push('卵库 +' + summary.eggsBacklog);
  if (summary.grown) messages.push('作物生长 ' + summary.grown + ' 块');
  return messages.length ? '农场过了一天：' + messages.join('，') : '';
}
