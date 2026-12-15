import { clamp } from '../../../support/values.ts';
import type { GamePorts, SceneView } from '../../../support/ports.ts';
import type { GameState, GameData, CropDef } from '../../../support/types.ts';
import type { PondEntry, PlotEntry, PlotInfo, RectLike } from '../contracts.ts';
import { FALLBACK_DATA, CROP_MATERIAL } from './config.ts';

export function createFarmQueries(deps: Pick<GamePorts, 'data'>) {
  function D(): GameData {
    try {
      if (deps.data) return deps.data;
    } catch (e) {
      /* 忽略 */
    }
    return FALLBACK_DATA;
  }

  function farmPondDefs() {
    const t = D().farmPonds;
    return Array.isArray(t) ? t : [];
  }

  function pondDef(i: number) {
    return farmPondDefs()[i] || null;
  }

  function cropsTable() {
    const t = D().crops;
    return Array.isArray(t) ? t : [];
  }

  function cropDef(id: string | null | undefined): CropDef | null {
    if (!id) return null;
    for (const c of cropsTable()) if (c && c.id === id) return c;
    return null;
  }

  function fishDef(id: string) {
    const t = D().fish;
    return t && t[id] ? t[id] : null;
  }

  function fishName(id: string) {
    const f = fishDef(id);
    return f ? f.name || id : '未知鱼';
  }

  function fishPrice(id: string) {
    const f = fishDef(id);
    return f ? Math.max(0, num(f.price, 0)) : 0;
  }

  function matDef(id: string) {
    const t = D().materials;
    return t && t[id] ? t[id] : null;
  }

  function num(v: unknown, dflt: number) {
    const n = typeof v === 'number' ? v : parseFloat(v as string);
    return isFinite(n) ? n : dflt;
  }

  /* 千分位：不依赖 toLocaleString 的区域设置，Node/浏览器输出一致 */
  function fmt(n: unknown) {
    const v = Math.round(num(n, 0));
    const neg = v < 0;
    const s = String(Math.abs(v));
    let out = '';
    for (let i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 === 0) out += ',';
      out += s.charAt(i);
    }
    return (neg ? '-' : '') + out;
  }

  function inRect(r: RectLike | null | undefined, x: number, y: number) {
    return !!r && x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;
  }

  function zoneName(id: string) {
    const zs = D().zones;
    if (Array.isArray(zs)) {
      for (const z of zs) if (z && z.id === id) return z.name || id;
    }
    return id === 'mid' ? '中海' : id === 'deep' ? '深海' : '浅海';
  }

  function pondAt(s: SceneView<GameState> | null, i: number) {
    return s?.farm?.ponds?.[i] ?? null;
  }

  function plotAt(s: SceneView<GameState> | null, i: number) {
    return s?.farm?.plots?.[i] ?? null;
  }

  function pondCap(i: number, pond: SceneView<PondEntry> | null) {
    const def = pondDef(i);
    const base = Math.max(1, num(def && def.cap, 4));
    const lvl = Math.max(1, num(pond && pond.level, 1));
    return base + (lvl - 1) * 2;
  }

  function pondTotal(pond: SceneView<PondEntry> | null) {
    let t = 0;
    if (!pond || !pond.fish) return 0;
    for (const id of Object.keys(pond.fish)) {
      const e = pond.fish[id];
      if (!e) continue;
      t += Math.max(0, num(e.eggs, 0)) + Math.max(0, num(e.adults, 0));
    }
    return t;
  }

  function pondAdults(pond: SceneView<PondEntry> | null) {
    let t = 0;
    if (!pond || !pond.fish) return 0;
    for (const id of Object.keys(pond.fish)) t += Math.max(0, num(pond.fish[id] && pond.fish[id].adults, 0));
    return t;
  }

  function pondDepth(i: number) {
    const def = pondDef(i);
    return def && def.depth ? def.depth : 'shallow';
  }

  function fishFitsPond(fishId: string, i: number) {
    const f = fishDef(fishId);
    if (!f || f.boss) return false;
    return !f.zone || f.zone === pondDepth(i);
  }

  function plotInfo(plot: PlotEntry | null): PlotInfo | null {
    if (!plot || typeof plot.crop !== 'string' || !plot.crop) return null;
    const def = cropDef(plot.crop);
    const days = Math.max(1, Math.round(num(def && def.days, 1)));
    const stage = clamp(Math.round(num(plot.stage, 0)), 0, days);
    return {
      cropId: plot.crop,
      def,
      name: def ? def.name || plot.crop : '未知作物',
      days,
      stage,
      mature: stage >= days,
      remain: Math.max(0, days - stage),
      ratio: clamp(stage / days, 0, 1),
    };
  }

  /* 经济数值：全部从 DATA 单价派生，改表就能改平衡 */
  function eggCost(fishId: string) {
    return Math.max(200, Math.round((fishPrice(fishId) * 0.6) / 100) * 100);
  }

  function seedCost(cropId: string) {
    const def = cropDef(cropId);
    return Math.max(50, Math.round((num(def && def.price, 0) * 0.2) / 100) * 100);
  }

  function pondUpgradeCost(i: number, level: number) {
    const def = pondDef(i);
    const base = Math.max(1000, num(def && def.unlockCost, 10000));
    return Math.round((base * 0.8 * Math.max(1, level)) / 100) * 100;
  }

  function cropMaterial(cropId: string) {
    const id = CROP_MATERIAL[cropId];
    return id && matDef(id) ? id : null;
  }

  function eggStock(s: SceneView<GameState> | null) {
    let t = 0;
    if (!s || !s.fishEggs) return 0;
    for (const k of Object.keys(s.fishEggs)) t += Math.max(0, num(s.fishEggs[k], 0));
    return t;
  }

  function pondFishSummary(pond: SceneView<PondEntry> | null) {
    const parts: string[] = [];
    let eggs = 0;
    if (pond && pond.fish) {
      for (const id of Object.keys(pond.fish)) {
        const e = pond.fish[id];
        if (!e) continue;
        eggs += Math.max(0, num(e.eggs, 0));
        const a = Math.max(0, num(e.adults, 0));
        if (a > 0) parts.push(fishName(id) + '×' + a);
      }
    }
    if (eggs > 0) parts.push('鱼卵×' + eggs);
    return parts.length ? parts.join(' · ') : '空池塘';
  }

  return {
    num,
    clamp,
    cropDef,
    farmPondDefs,
    pondCap,
    fishFitsPond,
    pondTotal,
    plotInfo,
    cropMaterial,
    fishPrice,
    fishName,
    fmt,
    pondDef,
    pondAt,
    pondAdults,
    pondUpgradeCost,
    plotAt,
    D,
    fishDef,
    pondDepth,
    eggCost,
    cropsTable,
    seedCost,
    zoneName,
    eggStock,
    pondFishSummary,
    inRect,
  };
}

export type FarmQueries = ReturnType<typeof createFarmQueries>;
