import type { SceneView } from '../../../support/ports.ts';
import type { FarmLayout as FarmControls } from '../contracts.ts';
import type { GameState } from '../../../support/types.ts';
import type { LandPlotKind, PlotEntry, ActionBtn, PanelLayout, PickerRowData, PickerRow, PickerLayout } from '../contracts.ts';
import {
  W,
  H,
  PLOT_COUNT,
  MAX_POND_LEVEL,
  WALK_TOP,
  WALK_BOTTOM,
  INTERACT_RANGE,
  INTERACT_FRONT,
  FISH_WORLD_W,
  FISH_FIRST_X,
  FISH_STEP_X,
  TANK_W,
  TANK_H,
  TANK_BOTTOM,
  KELP_WORLD_W,
  KELP_FIRST_X,
  KELP_STEP_X,
  BED_W,
  BED_H,
  BED_Y,
  LAND_WORLD_W,
  LAND_ORIGIN_X,
  LAND_ORIGIN_Y,
  LAND_TW,
  LAND_TH,
  LAND_PLOTS,
} from './config.ts';
import { demoNutrientFor } from './nutrients.ts';
import type { FarmQueries } from './queries.ts';
import type { FarmSession } from './session.ts';

export function createFarmLayout(farm: FarmSession, queries: FarmQueries) {
  const {
    clamp,
    farmPondDefs,
    pondDef,
    pondAt,
    num,
    fmt,
    pondAdults,
    pondUpgradeCost,
    plotAt,
    plotInfo,
    D,
    fishFitsPond,
    fishPrice,
    fishName,
    fishDef,
    pondDepth,
    eggCost,
    cropsTable,
    seedCost,
    zoneName,
  } = queries;

  /* 世界与目标几何：render 把世界层 translate(-camera.x) 后画，cards 存的都是
     世界坐标矩形；屏幕点击进 onClick 后先减 camera.x 再跟 cards 比，
     顶栏与面板是屏幕坐标、原样比。两套坐标在 buildLayout 里就分清楚，
     不会出现「看着能点、点不到」。 */
  function worldW() { return farm.mode === 'fish' ? FISH_WORLD_W : (farm.mode === 'land' ? LAND_WORLD_W : KELP_WORLD_W); }

  function pondCenterX(i: number) { return FISH_FIRST_X + i * FISH_STEP_X; }

  function plotCenterX(i: number) { return KELP_FIRST_X + i * KELP_STEP_X; }

  function depthScale(y: number) {
    /* land 俯视斜面是真纵深：人物尺寸恒定，伪缩放随视角改废止（#477）。
     * 鱼场/海藻横版带仍保留既有 depthScale（其视角未变）。 */
    if (farm.mode === 'land') return 1;
    const raw = (y - WALK_TOP) / Math.max(1, WALK_BOTTOM - WALK_TOP);
    return 0.86 + clamp(raw, 0, 1) * 0.22;
  }

  /* 目标中心点（世界坐标）：fx 爆发与飞包起点都从这里取，保证粒子生在水箱/床面。 */
  function pondCenter(i: number) { return { x: pondCenterX(i), y: TANK_BOTTOM - TANK_H / 2 }; }

  function plotCenter(i: number) { return { x: plotCenterX(i), y: BED_Y + BED_H / 2 }; }

  function targetCenter(i: number) { return farm.mode === 'fish' ? pondCenter(i) : (farm.mode === 'land' ? landPlotCenter(i) : plotCenter(i)); }

  /* ---- land 准等距换算（屏幕即世界，相机恒 0） ---- */
  function landIso(u: number, v: number) {
    return { x: LAND_ORIGIN_X + (u - v) * LAND_TW, y: LAND_ORIGIN_Y + (u + v) * LAND_TH };
  }

  function landPlotKind(plot: PlotEntry | null, i: number): LandPlotKind {
    if (plot && plot.kind) return plot.kind;
    const lay = LAND_PLOTS[i];
    return lay ? lay.kind : 'dry';
  }

  function landPlotNutrient(plot: PlotEntry | null, i: number): number {
    if (plot && typeof plot.nutrient === 'number' && isFinite(plot.nutrient)) return clamp(plot.nutrient, 0, 1);
    return demoNutrientFor(i, plot && plot.crop ? plot.crop : null);
  }

  function landPlotCenter(i: number) {
    const lay = LAND_PLOTS[i];
    if (!lay) return { x: 640, y: 400 };
    return landIso((lay.u0 + lay.u1) / 2, (lay.v0 + lay.v1) / 2);
  }

  function buildLayout(): FarmControls {
    const s = farm.save;
    const L: FarmControls = {
      switchMode: { x: 800, y: 26, w: 170, h: 44, label: farm.mode === 'fish' ? '去海藻农场' : '去养鱼场', kind: 'ghost', id: 'switchMode' },
      harvestAll: { x: 982, y: 26, w: 150, h: 44, label: '一键收获', kind: 'primary', id: 'harvestAll' },
      back: { x: 1144, y: 26, w: 100, h: 44, label: '返回', kind: 'ghost', id: 'back' },
      cards: [], actions: [], panel: null, picker: null,
    };

    if (farm.mode === 'fish') {
      const n = Math.min(6, farmPondDefs().length);
      for (let i = 0; i < n; i++) {
        const cx = pondCenterX(i);
        L.cards.push({ i, cx, x: cx - TANK_W / 2, y: TANK_BOTTOM - TANK_H, w: TANK_W, h: TANK_H });
      }
    } else if (farm.mode === 'land') {
      L.switchMode.label = '院落（单场）';
      L.switchMode.disabled = true;
      for (let i = 0; i < PLOT_COUNT; i++) {
        const lay = LAND_PLOTS[i];
        if (!lay) continue;
        const a = landIso(lay.u0, lay.v0), b = landIso(lay.u1, lay.v1);
        const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
        const minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
        L.cards.push({ i, cx: (minX + maxX) / 2, x: minX, y: minY, w: maxX - minX, h: maxY - minY });
      }
    } else {
      for (let i = 0; i < PLOT_COUNT; i++) {
        const cx = plotCenterX(i);
        L.cards.push({ i, cx, x: cx - BED_W / 2, y: BED_Y, w: BED_W, h: BED_H });
      }
    }

    /* 管理面板（E 键或点击目标打开）：动作定义仍走 actionDefs(s) 既有那套，
     * 这里只把落点从旧底部按钮条改成居中面板的行。sel 在开面板时已指向
     * 该目标，所以动作天然作用于当前面板对应的池塘/地块。 */
    if (farm.panelOpen) {
      const defs = actionDefs(s);
      const panelW = 640;
      const rowH = 54;
      const panelH = 118 + Math.max(1, defs.length) * rowH + 34;
      const panelX = (W - panelW) / 2;
      const panelY = clamp(Math.round((H - panelH) / 2), 96, Math.max(96, H - panelH - 20));
      const P: PanelLayout = {
        rect: { x: panelX, y: panelY, w: panelW, h: panelH },
        close: { x: panelX + panelW - 24 - 96, y: panelY + 16, w: 96, h: 36, label: '关闭', kind: 'ghost', id: 'close' },
        rows: [],
      };
      defs.forEach((b, k) => {
        b.x = panelX + 24; b.y = panelY + 104 + k * rowH; b.w = panelW - 48; b.h = 44;
        b.kind = b.kind || 'normal';
        P.rows.push(b);
      });
      L.panel = P;
      L.actions = P.rows.slice();
    }

    if (farm.picker) L.picker = buildPickerLayout(s);
    return L;
  }

  function actionDefs(s: SceneView<GameState> | null): ActionBtn[] {
    const list: ActionBtn[] = [];
    if (!s) return list;

    if (farm.mode === 'fish') {
      const def = pondDef(farm.sel.fish);
      const pond = pondAt(s, farm.sel.fish);
      if (!def) { list.push({ id: 'noop', label: '池塘数据缺失', kind: 'ghost', disabled: true, x: 0, y: 0, w: 0, h: 0 }); return list; }
      if (!pond || !pond.unlocked) {
        const cost = Math.max(0, num(def.unlockCost, 0));
        list.push({ id: 'unlock', label: '解锁 ' + fmt(cost) + ' 円', kind: 'primary', disabled: num(s.cash, 0) < cost, x: 0, y: 0, w: 0, h: 0 });
        return list;
      }
      const adults = pondAdults(pond);
      list.push({ id: 'eggs', label: '放鱼卵 / 买卵', kind: 'primary', x: 0, y: 0, w: 0, h: 0 });
      list.push({ id: 'sell', label: '卖成鱼 (' + adults + ')', disabled: adults <= 0, x: 0, y: 0, w: 0, h: 0 });
      list.push({ id: 'ice', label: '送餐厅 (' + adults + ')', disabled: adults <= 0, x: 0, y: 0, w: 0, h: 0 });
      const lvl = Math.max(1, num(pond.level, 1));
      if (lvl >= MAX_POND_LEVEL) {
        list.push({ id: 'upgrade', label: '池塘满级', kind: 'ghost', disabled: true, x: 0, y: 0, w: 0, h: 0 });
      } else {
        const uc = pondUpgradeCost(farm.sel.fish, lvl);
        list.push({ id: 'upgrade', label: '扩建 Lv.' + (lvl + 1) + ' · ' + fmt(uc), disabled: num(s.cash, 0) < uc, x: 0, y: 0, w: 0, h: 0 });
      }
      return list;
    }

    const plot = plotAt(s, farm.sel.kelp);
    const info = plotInfo(plot);
    if (!plot) {
      list.push({ id: 'noop', label: '地块数据缺失', kind: 'ghost', disabled: true, x: 0, y: 0, w: 0, h: 0 });
    } else if (!info) {
      list.push({ id: 'plant', label: '播种', kind: 'primary', x: 0, y: 0, w: 0, h: 0 });
    } else if (info.mature) {
      list.push({ id: 'cropHarvest', label: '收获 ' + info.name, kind: 'primary', x: 0, y: 0, w: 0, h: 0 });
      list.push({ id: 'cropClear', label: '铲除', kind: 'danger', x: 0, y: 0, w: 0, h: 0 });
    } else {
      list.push({ id: 'cropWait', label: '生长中 ' + info.stage + '/' + info.days + ' 天', kind: 'ghost', disabled: true, x: 0, y: 0, w: 0, h: 0 });
      list.push({ id: 'cropClear', label: '铲除', kind: 'danger', x: 0, y: 0, w: 0, h: 0 });
    }
    return list;
  }

  function buildPickerLayout(s: SceneView<GameState> | null): PickerLayout {
    const rows = farm.picker === 'egg' ? eggPickerRows(s) : seedPickerRows();
    const rowH = clamp(Math.floor((H - 220) / Math.max(1, rows.length)), 34, 58);
    const panelW = 800;
    const panelH = 106 + Math.max(1, rows.length) * rowH + 26;
    const panelX = (W - panelW) / 2;
    const panelY = clamp(Math.round((H - panelH) / 2), 44, Math.max(44, H - panelH - 24));
    const P: PickerLayout = {
      rect: { x: panelX, y: panelY, w: panelW, h: panelH },
      close: { x: panelX + panelW - 24 - 96, y: panelY + 18, w: 96, h: 36, label: '关闭', kind: 'ghost', id: 'close' },
      rows: [],
    };
    const bh = Math.max(26, Math.min(36, rowH - 12));
    for (let idx = 0; idx < rows.length; idx++) {
      const ry = panelY + 96 + idx * rowH;
      const by = ry + Math.round((rowH - 8 - bh) / 2);
      const row: PickerRow = {
        data: rows[idx],
        x: panelX + 24, y: ry, w: panelW - 48, h: rowH - 8,
      };
      if (farm.picker === 'egg') {
        row.place = { id: 'place', x: panelX + panelW - 24 - 116 - 10 - 140, y: by, w: 140, h: bh, label: '放入', kind: 'normal' };
        row.buy = { id: 'buy', x: panelX + panelW - 24 - 116, y: by, w: 116, h: bh, label: '购买', kind: 'primary' };
      } else {
        row.place = { id: 'place', x: panelX + panelW - 24 - 140, y: by, w: 140, h: bh, label: '播种', kind: 'primary' };
      }
      P.rows.push(row);
    }
    return P;
  }

  function eggPickerRows(s: SceneView<GameState> | null): PickerRowData[] {
    const out: PickerRowData[] = [];
    const fishTable = D().fish;
    if (!fishTable || typeof fishTable !== 'object') return out;
    const ids = Object.keys(fishTable).filter(id => fishFitsPond(id, farm.sel.fish));
    ids.sort((a, b) => fishPrice(a) - fishPrice(b));
    for (const id of ids) {
      const owned = Math.max(0, num(s && s.fishEggs && s.fishEggs[id], 0));
      out.push({
        id, kind: 'egg',
        name: fishName(id),
        zone: (fishDef(id) || { zone: undefined }).zone || pondDepth(farm.sel.fish),
        price: fishPrice(id),
        owned,
        cost: eggCost(id),
        detail: '持有鱼卵 ' + owned + ' 枚 · 成鱼售价 ' + fmt(fishPrice(id)) + ' 円',
      });
    }
    return out;
  }

  function seedPickerRows(): PickerRowData[] {
    const out: PickerRowData[] = [];
    for (const c of cropsTable()) {
      if (!c || !c.id) continue;
      const days = Math.max(1, Math.round(num(c.days, 1)));
      const price = Math.max(0, num(c.price, 0));
      out.push({
        id: c.id, kind: 'seed',
        name: c.name || c.id,
        days,
        price,
        cost: seedCost(c.id),
        detail: '种子 ' + fmt(seedCost(c.id)) + ' 円 · ' + days + ' 天成熟 · 收获 ' + fmt(price) + ' 円',
      });
    }
    return out;
  }

  function pickerTitle() {
    if (farm.picker === 'egg') return '选择鱼卵 · 池塘 ' + (farm.sel.fish + 1) + '（' + zoneName(pondDepth(farm.sel.fish)) + '）';
    return '选择作物 · 地块 ' + (farm.sel.kelp + 1);
  }

  function pickerHint() {
    if (farm.picker === 'egg') return '鱼卵放入后隔天长成成鱼；同种两条成鱼每天繁殖。没有鱼卵可以直接购买。';
    return '播种后按天数跨天生长，成熟后收获现金并附赠材料。';
  }

  /* 场景道具三维件（pump/crates/lamp，模型源分别位于 model/farm-parts/pump.ts、crates.ts 与 lamp.ts）：
   * 泵站在第一口塘左侧净空、杂物堆在最后一口塘右侧净空、灯柱两根分立两端，
   * 全部落在行走带后方（底边在 500 附近），图优先；取不到帧整件跳过，不画假块。
   * 灯柱（模型 0.9×2.2，原点包围盒中心、底边即地面点）按 52×127 绘制，海藻态换位置避 8 地块链。
   * 泵站（模型约 1.4×1.5）按 140×150，杂物堆（约 1.7×1.6）按 170×160。 */
  /* 世界层同表排序：水箱（底 500）/泵箱灯（底 500 或 520）/土床（底 590）按各自
   * 脚线，与玩家当前行走纵深同表升序绘制；前景草丛脚线 702 在最后压小腿。
   * 旧版固定 背景→设施→玩家，玩家永远是最后一件，海藻田里会站进土床。 */
  function visibleInFarm(cx: number, width: number) {
    // 留出水箱阴影、名牌和作物边缘。交互仍然使用完整的世界布局。
    return Math.abs(cx - farm.camera.x - W / 2) <= (W + width) / 2 + 32;
  }

  /* 最近可交互目标（池塘/地块）：按「玩家到目标矩形（横向跨度 × 行走带纵深）
   * 最近边」的距离取最近且在范围内者。与 village nearSpot 的半径判定相比，
   * 目标是大型设施（水箱宽 320、地块宽 240），用点到中心距离会让玩家明明
   * 贴着水箱正面也够不到中心，故改用边距：横向落入目标跨度内记 0，
   * 纵向按到目标底边（水箱底 y=500 / 床面下沿 y=590）的距离计，
   * 再叠 INTERACT_FRONT 的「站在跟前」容差。 */
  function nearTarget() {
    if (!farm.player) return -1;
    if (farm.mode === 'land') {
      let bestL = -1, bestDL = Infinity;
      for (let i = 0; i < PLOT_COUNT; i++) {
        const lay = LAND_PLOTS[i];
        if (!lay) continue;
        const inRect = farm.landU >= lay.u0 - 0.6 && farm.landU <= lay.u1 + 0.6 && farm.landV >= lay.v0 - 0.6 && farm.landV <= lay.v1 + 0.6;
        const c = landPlotCenter(i);
        const d = Math.hypot(landIso(farm.landU, farm.landV).x - c.x, landIso(farm.landU, farm.landV).y - c.y);
        if ((inRect || d <= 150) && d < bestDL) { bestDL = d; bestL = i; }
      }
      return bestL;
    }
    const n = farm.mode === 'fish' ? Math.min(6, farmPondDefs().length) : PLOT_COUNT;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const c = targetCenter(i);
      const halfW = farm.mode === 'fish' ? TANK_W / 2 : BED_W / 2;
      const baseY = farm.mode === 'fish' ? TANK_BOTTOM : BED_Y + BED_H;
      const dxEdge = Math.max(0, Math.abs(farm.player.x - c.x) - halfW);
      const dyEdge = Math.max(0, farm.player.y - baseY - INTERACT_FRONT);
      const d = Math.hypot(dxEdge, dyEdge);
      if (d <= INTERACT_RANGE && d < bestD) { best = i; bestD = d; }
    }
    return best;
  }

  /* 按地块下标算世界中心（与 drawKelpBeds/plotCenterX 同一公式）；
   * harvestPlot/clearPlot/spawnScatter 的粒子与飞包都从这里取起点，
   * 坐标是世界坐标，绘制时在 translate(-camera.x) 下对齐床面。 */
  function kelpCardCenter(i: number) {
    return farm.mode === 'land' ? landPlotCenter(i) : plotCenter(i);
  }

  return {
    buildLayout,
    worldW,
    depthScale,
    targetCenter,
    landIso,
    landPlotKind,
    landPlotCenter,
    landPlotNutrient,
    visibleInFarm,
    pondCenterX,
    plotCenterX,
    pickerTitle,
    pickerHint,
    nearTarget,
    kelpCardCenter,
  };
}

export type FarmLayout = ReturnType<typeof createFarmLayout>;
