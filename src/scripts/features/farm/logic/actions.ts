import { collectMatureCrop } from '../model/save-state.ts';
import { randomSequence } from '../../../support/random.ts';
import type { GamePorts } from '../../../support/ports.ts';
import { iceCapacity } from '../../../data/market.ts';
import type { GameState } from '../../../support/types.ts';
import type { PickerRowData } from '../contracts.ts';
import { MAX_POND_LEVEL, CROP_COLOR } from '../model/config.ts';
import type { FarmLayout } from '../model/layout.ts';
import type { FarmQueries } from '../model/queries.ts';
import type { FarmSession } from '../model/session.ts';
import type { FarmGrowth } from './growth.ts';

export function createFarmActions(
  farm: FarmSession,
  deps: Pick<GamePorts, 'data' | 'sfx' | 'ui'>,
  queries: FarmQueries,
  growth: FarmGrowth,
  layout: FarmLayout,
) {
  const noise = randomSequence(15);
  const {
    cropDef,
    pondDef,
    num,
    pondTotal,
    pondCap,
    fishName,
    plotAt,
    fishPrice,
    fmt,
    pondUpgradeCost,
    plotInfo,
  } = queries;
  const { persist } = growth;
  const { kelpCardCenter } = layout;

  function fxBurst(x: number, y: number, color: string, n: number, opt?: { sp0?: number; sp1?: number; up?: number; grav?: number; life0?: number; life1?: number; r0?: number; r1?: number }) {
    const o = opt || {};
    for (let i = 0; i < n; i++) {
      const a = noise() * Math.PI * 2;
      const sp = (o.sp0 || 20) + noise() * (o.sp1 || 90);
      farm.fx.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (o.up || 40),
        grav: o.grav != null ? o.grav : 160,
        life: (o.life0 || 0.56) + noise() * (o.life1 || 0.7),
        color, r: (o.r0 || 2) + noise() * (o.r1 || 3),
      });
    }
  }

  /* 收获飞包（#85）：从地块中心拔起、放大一拍后沿弧线飞向左上背包区，
   * 到达即消失。icon 缺图时画色块包，纯表现不回写任何计数。 */
  function flyCrop(cx: number, cy: number, cropId: string) {
    const def = cropDef(cropId);
    farm.flyers.push({
      x0: cx, y0: cy, age: 0, life: 1.05,
      cropId, icon: def && def.icon ? def.icon : '',
      color: CROP_COLOR[cropId] || '#63c76a',
    });
  }

  /* ---- 动作分发 ---- */
  function doAction(id: string, s: GameState) {
    switch (id) {
      case 'unlock': unlockPond(farm.sel.fish, s); break;
      case 'eggs': farm.picker = 'egg'; break;
      case 'sell': sellFish(s); break;
      case 'ice': iceFish(s); break;
      case 'upgrade': upgradePond(farm.sel.fish, s); break;
      case 'plant': farm.picker = 'seed'; break;
      case 'cropHarvest': harvestPlot(farm.sel.kelp, s); break;
      case 'cropClear': clearPlot(farm.sel.kelp, s); break;
      default: break;
    }
  }

  function unlockPond(i: number, s: GameState) {
    const def = pondDef(i);
    const pond = s.farm.ponds[i];
    if (!def || !pond || pond.unlocked) return;
    const cost = Math.max(0, num(def.unlockCost, 0));
    if (num(s.cash, 0) < cost) { deps.ui.toast('现金不够解锁池塘', 'bad'); return; }
    s.cash -= cost;
    pond.unlocked = true;
    farm.session.spent += cost;
    persist(s);
    deps.sfx.play('buy');
    deps.ui.toast('解锁池塘 ' + (i + 1) + '！', 'good');
  }

  function placeEgg(data: PickerRowData, s: GameState) {
    const id = data.id;
    const owned = Math.max(0, num(s.fishEggs && s.fishEggs[id], 0));
    if (owned <= 0) { deps.ui.toast('没有这种鱼卵，可以先购买', 'bad'); return; }
    const pond = s.farm.ponds[farm.sel.fish];
    if (!pond || !pond.unlocked) { deps.ui.toast('池塘未解锁', 'bad'); return; }
    if (pondTotal(pond) >= pondCap(farm.sel.fish, pond)) { deps.ui.toast('池塘已满', 'bad'); return; }
    s.fishEggs[id] = owned - 1;
    if (s.fishEggs[id] <= 0) delete s.fishEggs[id];
    if (!pond.fish[id]) pond.fish[id] = { eggs: 0, adults: 0 };
    pond.fish[id].eggs += 1;
    persist(s);
    deps.sfx.play('buy');
    deps.ui.toast('放入鱼卵：' + fishName(id), 'good');
    farm.picker = null;
    /* #87 喂食近似：放卵即在本塘触发一次聚拢脉冲，塘鱼在接下来 3 秒
     * 向塘中心收拢（drawPondFish 读取），不新增独立「喂食」按钮与数值。 */
    farm.feedPulse = { pond: farm.sel.fish, age: 0 };
  }

  function buyEgg(data: PickerRowData, s: GameState) {
    const id = data.id;
    const cost = Math.max(0, num(data.cost, 0));
    if (num(s.cash, 0) < cost) { deps.ui.toast('现金不够买鱼卵', 'bad'); return; }
    s.cash -= cost;
    farm.session.spent += cost;
    s.fishEggs[id] = Math.max(0, num(s.fishEggs[id], 0)) + 1;
    persist(s);
    deps.sfx.play('buy');
    deps.ui.toast('购买鱼卵：' + fishName(id), 'good');
  }

  function plantSeed(data: PickerRowData, s: GameState) {
    const id = data.id;
    const cost = Math.max(0, num(data.cost, 0));
    if (num(s.cash, 0) < cost) { deps.ui.toast('现金不够买种子', 'bad'); return; }
    const plot = plotAt(s, farm.sel.kelp);
    if (!plot) { deps.ui.toast('地块数据缺失', 'bad'); return; }
    if (plot.crop) { deps.ui.toast('这块地已经种了', 'bad'); return; }
    s.cash -= cost;
    farm.session.spent += cost;
    s.farm.plots[farm.sel.kelp] = { ...plot, crop: id, plantedDay: s.day, stage: 0 };
    persist(s);
    deps.sfx.play('buy');
    deps.ui.toast('播种：' + data.name, 'good');
    farm.picker = null;
    /* #84 播种抛撒：种子从床面上方抛入地块中心、土壤溅起，嫩芽随
     * drawCrop 的生长比例从最小档开始（stage 本身已写 0，不改语义）。 */
    spawnScatter(farm.sel.kelp, id);
  }

  function spawnScatter(plotIdx: number, cropId: string) {
    const c = kelpCardCenter(plotIdx);
    const col = CROP_COLOR[cropId] || '#63c76a';
    for (let k = 0; k < 14; k++) {
      farm.fx.push({
        x: c.x + (noise() - 0.5) * 30, y: c.y - 30 - noise() * 40,
        vx: (noise() - 0.5) * 90, vy: -20 - noise() * 60,
        grav: 420, life: 0.63 + noise() * 0.49,
        color: col, r: 2 + noise() * 2,
        seed: true,
      });
    }
    fxBurst(c.x, c.y + 34, '#8a6a48', 10, { sp0: 30, sp1: 80, up: 70, grav: 320, life0: 0.49, life1: 0.56 });
  }

  function sellFish(s: GameState) {
    const pond = s.farm.ponds[farm.sel.fish];
    if (!pond || !pond.unlocked) return;
    let sold = 0, gain = 0;
    for (const id of Object.keys(pond.fish)) {
      const e = pond.fish[id];
      if (!e || e.adults <= 0) continue;
      const price = fishPrice(id);
      gain += price * e.adults;
      sold += e.adults;
      e.adults = 0;
      if (e.adults <= 0 && e.eggs <= 0) delete pond.fish[id];
    }
    if (sold <= 0) { deps.ui.toast('池塘没有成鱼可卖', 'info'); return; }
    s.cash += gain;
    farm.session.cashGain += gain;
    farm.session.fishSold += sold;
    persist(s);
    deps.sfx.play('coin');
    deps.ui.toast('卖出成鱼 ' + sold + ' 条，入账 ' + fmt(gain) + ' 円', 'good');
  }

  function iceFish(s: GameState) {
    const pond = s.farm.ponds[farm.sel.fish];
    if (!pond || !pond.unlocked) return;
    // 成鱼与潜水捕获共用升级后的冰柜，剩余的鱼继续留在池中。
    if (!s.icebox) s.icebox = {};
    const cap = iceCapacity(s, deps.data);
    const inBox = Object.keys(s.icebox).reduce((a, k) => a + Math.max(0, num(s.icebox[k], 0)), 0);
    let room = Math.max(0, cap - inBox);
    let sent = 0;
    for (const id of Object.keys(pond.fish)) {
      if (room <= 0) break;
      const e = pond.fish[id];
      if (!e || e.adults <= 0) continue;
      const move = Math.min(e.adults, room);
      s.icebox[id] = Math.max(0, num(s.icebox[id], 0)) + move;
      e.adults -= move;
      room -= move;
      sent += move;
      if (e.adults <= 0 && e.eggs <= 0) delete pond.fish[id];
    }
    if (sent <= 0) {
      deps.ui.toast(inBox >= cap ? '冰柜已满（' + cap + ' 条上限），先去餐厅消耗库存' : '池塘没有成鱼可送', 'info');
      return;
    }
    farm.session.fishSent += sent;
    persist(s);
    deps.sfx.play('coin');
    deps.ui.toast('送餐厅 ' + sent + ' 条成鱼', 'good');
  }

  function upgradePond(i: number, s: GameState) {
    const pond = s.farm.ponds[i];
    if (!pond || !pond.unlocked) return;
    const lvl = Math.max(1, num(pond.level, 1));
    if (lvl >= MAX_POND_LEVEL) { deps.ui.toast('池塘已满级', 'info'); return; }
    const cost = pondUpgradeCost(i, lvl);
    if (num(s.cash, 0) < cost) { deps.ui.toast('现金不够扩建', 'bad'); return; }
    s.cash -= cost;
    farm.session.spent += cost;
    pond.level = lvl + 1;
    persist(s);
    deps.sfx.play('buy');
    deps.ui.toast('池塘扩建到 Lv.' + (lvl + 1) + '！', 'good');
  }

  function harvestPlot(i: number, s: GameState) {
    const plot = plotAt(s, i);
    const info = plotInfo(plot);
    if (!info || !info.mature) { deps.ui.toast('作物还没成熟', 'info'); return; }
    const { price } = collectMatureCrop(s, info, queries);
    /* #85 拔起飞包必须在清空地块前记住作物与中心（清空后残影仍可画），
     * 结算数值不变，只多一份表现残影。 */
    const flyCropId = info.cropId;
    farm.session.cashGain += price;
    farm.session.crops += 1;
    s.farm.plots[i] = { ...plot, crop: null, plantedDay: s.day, stage: 0 };
    persist(s);
    deps.sfx.play('coin');
    deps.ui.toast('收获 ' + info.name + '，入账 ' + fmt(price) + ' 円', 'good');
    const c = kelpCardCenter(i);
    flyCrop(c.x, c.y + 20, flyCropId);
    fxBurst(c.x, c.y + 20, '#b7f0c0', 12, { sp0: 20, sp1: 70, up: 90, grav: 120, life0: 0.56, life1: 0.7 });
  }

  function clearPlot(i: number, s: GameState) {
    const plot = plotAt(s, i);
    if (!plot || !plot.crop) { deps.ui.toast('这块地是空的', 'info'); return; }
    const oldCrop = plot.crop;
    s.farm.plots[i] = { ...plot, crop: null, plantedDay: s.day, stage: 0 };
    persist(s);
    deps.ui.toast('铲除作物', 'info');
    /* #86 铲除：根系翻出尘土——土褐大粒向外翻飞，作物色小粒混入；
     * 表现残影止于尘土，不另画飞包，与收获区分。 */
    const c = kelpCardCenter(i);
    fxBurst(c.x, c.y + 30, '#8a6a48', 16, { sp0: 40, sp1: 110, up: 110, grav: 380, life0: 0.56, life1: 0.7, r0: 2, r1: 4 });
    fxBurst(c.x, c.y + 20, CROP_COLOR[oldCrop] || '#63c76a', 8, { sp0: 20, sp1: 60, up: 70, grav: 300, life0: 0.49, life1: 0.56 });
  }

  return { buyEgg, placeEgg, plantSeed, doAction };
}

export type FarmActions = ReturnType<typeof createFarmActions>;
