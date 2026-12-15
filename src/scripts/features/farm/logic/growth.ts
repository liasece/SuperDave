import type { GamePorts } from '../../../support/ports.ts';
import type { GameState } from '../../../support/types.ts';
import type { HarvestOut } from '../contracts.ts';
import { KEEP_BREEDERS } from '../model/config.ts';
import { collectMatureCrop, ensureFarmState, ensureFishStars } from '../model/save-state.ts';
import type { FarmQueries } from '../model/queries.ts';
import type { FarmSession } from '../model/session.ts';

export function createFarmGrowth(
  farm: FarmSession,
  deps: Pick<GamePorts, 'getState' | 'save' | 'sfx' | 'ui'>,
  queries: FarmQueries,
) {
  const { num, plotInfo, fishPrice, fishName, fmt } = queries;

  function ensureState(s: GameState | null) {
    return ensureFarmState(s, queries);
  }

  // 离场后可能已经更换存档，旧场景不能继续拥有玩家的进度。
  function resolveS(): GameState | null {
    return !farm.finished && farm.save ? farm.save : deps.getState();
  }

  /* 一键收获：
   * - 所有成熟作物 → 现金 + 对应材料，地块清空；
   * - 所有池塘成鱼，每种保留 keep 条做种，多出来的卖成现金；
   * - 仍保有繁殖对（≥2 条）的鱼种顺手留 1 枚鱼卵（同种上限 5），
   *   写回 S.fishEggs，方便填新池塘。
   * 返回汇总，主控可以直接拿去做结算展示。 */
  function harvest(state?: GameState | null, opts?: { keep?: number }): HarvestOut {
    const s = ensureState(state || resolveS());
    const out: HarvestOut = { crops: [], fish: [], cash: 0, materials: {}, eggs: 0, day: s ? s.day : 0 };
    if (!s) {
      deps.ui.toast('没有存档，无法收获', 'bad');
      return out;
    }
    const stock = s.farm;
    const keep = Math.max(0, Math.round(num(opts && opts.keep, KEEP_BREEDERS)));

    /* ---- 成熟作物 ---- */
    for (let i = 0; i < stock.plots.length; i++) {
      const plot = stock.plots[i];
      const info = plotInfo(plot);
      if (!info || !info.mature) continue;
      const { price, matId } = collectMatureCrop(s, info, queries);
      out.cash += price;
      out.crops.push({ id: info.cropId, name: info.name, price });
      if (matId) {
        out.materials[matId] = (out.materials[matId] || 0) + 1;
      }
      stock.plots[i] = { crop: null, plantedDay: s.day, stage: 0, kind: plot ? plot.kind : undefined, nutrient: plot ? plot.nutrient : undefined };
    }

    /* ---- 成鱼：留种后卖钱 ---- */
    for (let i = 0; i < stock.ponds.length; i++) {
      const pond = stock.ponds[i];
      if (!pond || !pond.unlocked) continue;
      for (const id of Object.keys(pond.fish)) {
        const e = pond.fish[id];
        if (!e) continue;
        if (e.adults <= keep) continue;
        const n = e.adults - keep;
        const price = fishPrice(id);
        e.adults = keep;
        ensureFishStars(e, queries);
        if (e.stars) e.stars.length = keep; // 留种星级保留在前 keep 条（#294）
        s.cash += price * n;
        out.cash += price * n;
        out.fish.push({ id, name: fishName(id), count: n, price });
        if (e.adults >= 2) {
          const stock = Math.max(0, num(s.fishEggs[id], 0));
          if (stock < 5) {
            s.fishEggs[id] = stock + 1;
            out.eggs += 1;
          }
        }
        if (e.adults <= 0 && e.eggs <= 0) delete pond.fish[id];
      }
    }

    farm.session.cashGain += out.cash;
    farm.session.crops += out.crops.length;
    const fishCount = out.fish.reduce((a, f) => a + f.count, 0);
    farm.session.fishSold += fishCount;
    farm.session.eggs += out.eggs;
    for (const k of Object.keys(out.materials)) farm.session.materials += out.materials[k];
    persist(s);
    farm.lastHarvest = out;

    if (out.crops.length || fishCount || out.eggs) {
      const bits: string[] = [];
      if (out.crops.length) bits.push(out.crops.length + ' 株作物');
      if (fishCount) bits.push(fishCount + ' 条成鱼');
      if (out.eggs) bits.push(out.eggs + ' 枚鱼卵');
      deps.ui.toast('收获 ' + bits.join('、') + '，入账 ' + fmt(out.cash) + ' 円', 'good');
    } else {
      deps.ui.toast('没有可收获的东西：作物没熟，成鱼每种至少留 ' + keep + ' 条做种', 'info');
    }
    if (out.cash > 0) deps.sfx.play('coin');
    return out;
  }

  function persist(s?: GameState | null) {
    const target = s || resolveS();
    if (!target || target.__farmTemp) return;
    try {
      if (deps.save && typeof deps.save.save === 'function') deps.save.save(target);
    } catch (e) { /* 存档写入失败不影响本局游玩 */ }
  }

  return { ensureState, resolveS, harvest, persist };
}

export type FarmGrowth = ReturnType<typeof createFarmGrowth>;
