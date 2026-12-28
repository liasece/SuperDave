import type { GameState } from '../../../support/types.ts';
import type { PlotInfo, LandPlotKind, PlotEntry, PondEntry, PondFishEntry } from '../contracts.ts';
import { LAND_PLOTS, MAX_POND_LEVEL, PLOT_COUNT } from './config.ts';
import { demoNutrientFor } from './nutrients.ts';
import type { FarmQueries } from './queries.ts';

/* 存档结构规整：跨日推进、收获与场景操作共用同一套字段口径。
   旧档缺字段时按既有演示值补齐，已存字段只做合法性钳制，不改语义。
   这里只碰传入的存档对象，不读外部、不碰场景、不持久化。 */

/** 星级数组规整（#294）：只保留 1..3 的整数，长度对齐计数，缺位补 1 星。 */
function normalizeStars(raw: unknown, count: number, queries: FarmQueries): number[] {
  const out: number[] = [];
  const arr = Array.isArray(raw) ? raw : [];
  for (let k = 0; k < count; k++) {
    const v = Math.round(queries.num(arr[k], 1));
    out.push(v < 1 ? 1 : v > 3 ? 3 : v);
  }
  return out;
}

export function ensureFishStars(e: PondFishEntry, queries: FarmQueries) {
  e.stars = normalizeStars(e.stars, Math.max(0, Math.floor(queries.num(e.adults, 0))), queries);
  e.eggStars = normalizeStars(e.eggStars, Math.max(0, Math.floor(queries.num(e.eggs, 0))), queries);
}

/* 繁殖子代星级演示链（#294/#295）：二星父母可繁三星，其余取父母最高星。
   这不是概率公式——三星更易得的概率分布未核到，登记待核，不臆造。 */
export function bredStar(e: PondFishEntry, queries: FarmQueries): number {
  ensureFishStars(e, queries);
  const a = e.stars && e.stars.length ? e.stars[0] : 1;
  const b = e.stars && e.stars.length > 1 ? e.stars[1] : 1;
  const mx = Math.max(a, b);
  return mx >= 2 ? 3 : mx;
}

function newPond(i: number): PondEntry {
  return { unlocked: i === 0, level: 1, fish: {} };
}

/* 池塘条目对外统一成 { eggs, adults }；同时兼容早期可能写成的数字或
   { count } / { n } 形态，避免旧数据把玩法卡死。 */
function normalizePond(pondIn: unknown, i: number, queries: FarmQueries): PondEntry {
  const pond = (pondIn && typeof pondIn === 'object' && !Array.isArray(pondIn) ? pondIn : newPond(i)) as PondEntry;
  if (typeof pond.unlocked !== 'boolean') pond.unlocked = i === 0;
  pond.level = queries.clamp(Math.round(queries.num(pond.level, 1)), 1, MAX_POND_LEVEL);
  if (!pond.fish || typeof pond.fish !== 'object' || Array.isArray(pond.fish)) pond.fish = {};
  // 旧档可能超过当前池塘容量，收获时仍可卖出。以满级容量限制单种星级数组的分配长度。
  const limit = queries.pondCap(i, { ...pond, level: MAX_POND_LEVEL });
  for (const id of Object.keys(pond.fish)) {
    const e = pond.fish[id] as unknown;
    let eggs = 0, adults = 0;
    let rawStars: unknown, rawEggStars: unknown;
    if (typeof e === 'number') {
      adults = Math.max(0, Math.floor(queries.num(e, 0)));
    } else if (e && typeof e === 'object') {
      const eo = e as Record<string, unknown>;
      eggs = Math.max(0, Math.floor(queries.num(eo.eggs, queries.num(eo.egg, 0))));
      adults = Math.max(0, Math.floor(queries.num(eo.adults, queries.num(eo.count, queries.num(eo.n, 0)))));
      rawStars = eo.stars;
      rawEggStars = eo.eggStars;
    }
    adults = Math.min(adults, limit);
    eggs = Math.min(eggs, limit - adults);
    if (eggs <= 0 && adults <= 0) delete pond.fish[id];
    else {
      pond.fish[id] = {
        eggs,
        adults,
        stars: normalizeStars(rawStars, adults, queries),
        eggStars: normalizeStars(rawEggStars, eggs, queries),
      };
    }
  }
  return pond;
}

/* 地块：stage 是生长阶段的事实来源。只有 stage 缺失的旧数据才按
   plantedDay 倒推一次，之后完全由跨日推进逐天 +1，保证「催熟」
   和「睡觉」走同一条路径。 */
function normalizePlot(plotIn: unknown, s: GameState, idx: number | undefined, queries: FarmQueries): PlotEntry {
  /* kind/nutrient 是可选字段（#97/#287）：旧档缺字段时 kind 按 land 布局表
   * 下标补默认、nutrient 按演示值补；已存字段只做合法性钳制，不改语义。 */
  const finishKindNutrient = (plot: PlotEntry) => {
    const kinds: LandPlotKind[] = ['paddy', 'hydro', 'dry', 'gravel'];
    if (!plot.kind || kinds.indexOf(plot.kind) < 0) {
      plot.kind = idx != null && LAND_PLOTS[idx] ? LAND_PLOTS[idx].kind : 'dry';
    }
    if (typeof plot.nutrient !== 'number' || !isFinite(plot.nutrient)) {
      plot.nutrient = demoNutrientFor(idx != null ? idx : 0, typeof plot.crop === 'string' ? plot.crop : null);
    }
    plot.nutrient = queries.clamp(plot.nutrient, 0, 1);
    return plot;
  };
  if (!plotIn || typeof plotIn !== 'object' || Array.isArray(plotIn)) return finishKindNutrient({ crop: null, plantedDay: s.day, stage: 0 });
  const plot = plotIn as PlotEntry;
  if (typeof plot.crop !== 'string' || !queries.cropDef(plot.crop)) {
    plot.crop = null;
    plot.stage = 0;
    if (typeof plot.plantedDay !== 'number' || !isFinite(plot.plantedDay)) plot.plantedDay = s.day;
    return finishKindNutrient(plot);
  }
  const def = queries.cropDef(plot.crop);
  const days = Math.max(1, Math.round(queries.num(def && def.days, 1)));
  if (typeof plot.stage !== 'number' || !isFinite(plot.stage)) {
    const since = typeof plot.plantedDay === 'number' && isFinite(plot.plantedDay) ? plot.plantedDay : s.day;
    plot.stage = queries.clamp(s.day - since, 0, days);
  }
  plot.stage = queries.clamp(Math.round(queries.num(plot.stage, 0)), 0, days);
  if (typeof plot.plantedDay !== 'number' || !isFinite(plot.plantedDay)) plot.plantedDay = s.day - plot.stage;
  return finishKindNutrient(plot);
}

/* 把任意存档补齐成农场可用的结构：缺字段就建，池塘数量按 DATA.farmPonds
   补齐（旧档池塘数量可能少于配置，以数据表为准）。 */
export function ensureFarmState(s: GameState | null, queries: FarmQueries): GameState | null {
  if (!s || typeof s !== 'object') return null;
  s.day = Math.max(1, Math.round(queries.num(s.day, 1)));
  s.cash = queries.num(s.cash, 0);
  if (!s.fishEggs || typeof s.fishEggs !== 'object') s.fishEggs = {};
  if (!s.materials || typeof s.materials !== 'object') s.materials = {};
  if (!s.icebox || typeof s.icebox !== 'object') s.icebox = {};
  if (!s.farm || typeof s.farm !== 'object') s.farm = { ponds: [], plots: [] };
  const stock = s.farm;

  const pondDefs = queries.farmPondDefs();
  if (!Array.isArray(stock.ponds)) stock.ponds = [];
  for (let i = 0; i < pondDefs.length; i++) stock.ponds[i] = normalizePond(stock.ponds[i], i, queries);

  if (!Array.isArray(stock.plots)) stock.plots = [];
  while (stock.plots.length < PLOT_COUNT) stock.plots.push({ crop: null, plantedDay: s.day, stage: 0 });
  for (let i = 0; i < stock.plots.length; i++) stock.plots[i] = normalizePlot(stock.plots[i], s, i, queries);
  return s;
}

/* 成熟作物的结算口径：一键收获与单块收获共用同一套现金与材料入账规则。 */
export function collectMatureCrop(
  s: GameState,
  info: PlotInfo,
  queries: FarmQueries,
): { price: number; matId: string | null } {
  const price = Math.max(0, queries.num(info.def && info.def.price, 0));
  s.cash += price;
  const matId = queries.cropMaterial(info.cropId);
  if (matId) s.materials[matId] = Math.max(0, queries.num(s.materials[matId], 0)) + 1;
  return { price, matId };
}
