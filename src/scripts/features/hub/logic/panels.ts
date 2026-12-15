import { ARCADE_TRUST } from '../../../progression/unlocks.ts';
import type { GamePorts } from '../../../support/ports.ts';
import { canDive } from '../../../progression/harbour.ts';
import type { PanelRow, PanelState } from '../contracts.ts';
import type { HubQueries } from '../model/queries.ts';
import type { HubSession } from '../model/session.ts';

export function createHubPanels(hub: HubSession, deps: Pick<GamePorts, 'data'>, queries: HubQueries) {
  const { dataTable, clamp, num, fmt, isDone, trustOf, arcadeUnlocked } = queries;

  function panelRowsShop() {
    const st = hub.save;
    const rows: PanelRow[] = [];
    const d = dataTable();
    const ups = d.upgrades || {};
    const su = st?.upgrades;
    for (const key of Object.keys(ups)) {
      const def = ups[key];
      const lv = clamp(Math.round(num(su?.[key], 1)), 0, (def && def.max) || 5);
      const maxed = def && lv >= def.max;
      let price: number | null = null;
      if (!maxed && def && Array.isArray(def.prices)) price = num(def.prices[lv], num(def.prices[lv - 1], 0));
      const afford = st && price != null && num(st.cash, 0) >= price;
      rows.push({
        label: (def && def.name ? def.name : key) + ' Lv.' + lv,
        desc: maxed ? '已满级' : ('升级 ' + fmt(price) + ' 円 · ' + (def && def.descs && def.descs[lv] ? def.descs[lv] : '')),
        disabled: maxed || !afford,
        action: maxed ? null : { a: 'buy', id: key },
      });
    }
    return {
      title: '装备商店',
      subtitle: '现金 ' + fmt(st && st.cash) + ' 円 · 选择要升级的装备',
      lines: ['出海前买好装备，下次潜水就能使用。', '装载箱每升一级，背包增加 15 公斤载重，冰柜增加 5 条容量。'],
      rows: rows,
      footer: '现金不足时可以先到鱼市卖鱼。',
      type: 'shop',
    } as PanelState;
  }

  function panelRowsWeapons() {
    const st = hub.save;
    const d = dataTable();
    const weapons = d.weapons || {};
    const researchList = Array.isArray(d.weaponResearch) ? d.weaponResearch : [];
    const research = researchList.find(function (r) { return r && r.id != null; }) ? Object.fromEntries(researchList.filter(function (r) { return r && r.id != null; }).map(function (r) { return [String(r.id), r]; })) : {};
    const ids = Object.keys(weapons);
    const rows: PanelRow[] = [];
    const lines: string[] = ['在工坊研发新武器、强化它，再装备出海。'];

    for (const id of ids) {
      const def = weapons[id];
      const owned = st && st.weapons && st.weapons[id] && st.weapons[id].owned;
      const lv = st && st.weapons && st.weapons[id] ? num(st.weapons[id].level, 1) : 0;
      const equipped = st && st.equippedWeapon === id;
      const res = research[id];
      if (!owned) {
        const mats = st && st.materials && typeof st.materials === 'object' ? st.materials : {};
        const matsEnough = !res || !(res.req || []).some(function (r) { return num(mats[r.mat], 0) < num(r.n, 0); });
        const canResearch = res && num(st && st.cash, 0) >= num(res.cost, 0) && matsEnough;
        rows.push({
          label: (def && def.name ? def.name : id) + (res ? '' : '（无法研发）'),
          desc: res ? ('研发 ' + fmt(res.cost) + ' 円 · 需要 ' + (res.req || []).map(function (r) { return r.mat + '×' + r.n; }).join('、')) : '暂无研发图纸',
          disabled: !canResearch,
          action: canResearch ? { a: 'research', id: id } : null,
        });
      } else {
        const upg = (d.upgrades || {})[id];
        const maxed = upg && lv >= (upg.max || 5);
        rows.push({
          label: (def && def.name ? def.name : id) + ' Lv.' + lv + (equipped ? '（装备中）' : ''),
          desc: maxed ? '已满级' : '强化到 Lv.' + (lv + 1),
          disabled: !!maxed,
          action: maxed ? null : { a: 'upgrade', id: id },
        });
        if (!equipped) {
          rows.push({
            label: '装备 ' + (def && def.name ? def.name : id),
            desc: '当前装备：' + (st && st.equippedWeapon ? st.equippedWeapon : 'harpoon'),
            disabled: false,
            action: { a: 'equipw', id: id },
          });
        }
      }
    }
    void lines;
    return { title: '武器工坊', subtitle: '现金 ' + fmt(st && st.cash) + ' 円', lines: lines, rows: rows, footer: '强化等级计入潜水武器；装备切换即时生效。', type: 'weapons' } as PanelState;
  }

  function panelRowsAmulets() {
    const st = hub.save;
    const d = dataTable();
    const amulets = Array.isArray(d.amulets) ? d.amulets : [];
    const owned = st && st.amulets && Array.isArray(st.amulets.owned) ? st.amulets.owned : [];
    const equipped = st && st.amulets && Array.isArray(st.amulets.equipped) ? st.amulets.equipped : [];
    const slots = (deps.data && deps.data.amuletSlots && isFinite(Number(deps.data.amuletSlots)) && Number(deps.data.amuletSlots) > 0) ? Math.round(Number(deps.data.amuletSlots)) : 3;
    const rows: PanelRow[] = [];
    for (const def of amulets) {
      if (!def || !def.id) continue;
      const has = owned.indexOf(def.id) >= 0;
      const eq = equipped.indexOf(def.id) >= 0;
      if (!has) {
        // 数据表没有护符售价。这里只展示未拥有的护符，避免把护符编号当成装备升级线。
        rows.push({ label: def.name || def.id, desc: (def.desc || '') + ' · 未拥有', disabled: true, action: null });
      } else if (eq) {
        rows.push({ label: (def.name || def.id) + '（装备中）', desc: def.desc || '', disabled: false, action: { a: 'unequip', id: def.id } });
      } else {
        rows.push({ label: def.name || def.id, desc: def.desc || '', disabled: equipped.length >= slots, action: { a: 'equip', id: def.id } });
      }
    }
    return {
      title: '护符摊', subtitle: '已装备 ' + equipped.length + '/' + slots + ' · 现金 ' + fmt(st && st.cash) + ' 円',
      lines: ['背包里的护符可以手动装备到至多 ' + slots + ' 个栏位。'],
      rows: rows, footer: '装备栏已满时先卸下一件，再装备新的。', type: 'amulets',
    } as PanelState;
  }

  function panelRowsMaterials() {
    const st = hub.save;
    const d = dataTable();
    const mats = d.materials || {};
    const bag = st && st.materials ? st.materials : {};
    const rows: PanelRow[] = [];
    const empty = Object.keys(bag).every(function (k) { return num(bag[k], 0) <= 0; });
    for (const id of Object.keys(mats)) {
      const n = num(bag[id], 0);
      if (n <= 0) continue;
      const def = mats[id];
      rows.push({
        label: (def && def.name ? def.name : id) + ' ×' + n,
        desc: '单价 ' + fmt(def && def.price) + ' 円 · 共 ' + fmt((def && def.price ? def.price : 0) * n) + ' 円',
        disabled: false,
        action: { a: 'sell', id: id },
      });
    }
    if (empty) rows.push({ label: '背包空空', desc: '先去海里采集，再回来卖给材料行', disabled: true, action: null });
    return { title: '材料行', subtitle: '点任意材料全部卖掉（逐行处理）', lines: ['选择一行可以卖出该材料的全部库存。'], rows: rows, footer: '材料也能用来研发和升级装备，请先留好需要的数量。', type: 'materials' } as PanelState;
  }

  function panelRowsCodex() {
    const st = hub.save;
    const d = dataTable();
    const fish = d.fish || {};
    const coded = st && st.codex ? st.codex : {};
    const lines: string[] = [];
    const rows: PanelRow[] = [];
    const ownedFish = Object.keys(fish).filter(function (id) {
      const c = (coded as unknown as Record<string, unknown>)[id];
      return c != null;
    });
    lines.push('已记录 ' + ownedFish.length + ' 种鱼（共 ' + Object.keys(fish).length + ' 种）。');
    lines.push('在潜水后结算会自动把新鱼种写进图鉴。');
    rows.push({ label: '图鉴记录', desc: ownedFish.length + ' 种已记录', disabled: false, action: { a: 'opencodex' } });
    return { title: '图鉴书屋', subtitle: '已记录 ' + ownedFish.length + ' 种', lines: lines, rows: rows, footer: '打开图鉴时会自动领取已集齐的卡册奖励。', type: 'codex' } as PanelState;
  }

  function panelRowsQuests() {
    const st = hub.save;
    const d = dataTable();
    const quests = Array.isArray(d.quests) ? d.quests : [];
    const rows: PanelRow[] = [];
    const lines: string[] = [];
    let doneN = 0;
    for (const q of quests) {
      if (!q || !q.id) continue;
      const done = isDone(st, q.id);
      const active = !!(st && st.quests && st.quests.active && st.quests.active[q.id]);
      if (done) doneN++;
      rows.push({
        label: (q.name || q.id) + (done ? ' ✓' : active ? '（进行中）' : ''),
        desc: q.desc || '',
        disabled: done || active,
        action: done || active ? null : { a: 'accept', id: q.id },
      });
    }
    lines.push('已完成 ' + doneN + '/' + quests.length + ' 个委托。');
    if (!quests.length) lines.push('任务数据缺失，任务板暂时空白。');
    return { title: '任务板', subtitle: '信任度 ' + trustOf(st), lines: lines, rows: rows, footer: '成功返航会自动结算。完成委托可以增加村庄信任。', type: 'quests' } as PanelState;
  }

  function panelRowsCamera() {
    const st = hub.save;

    const rows: PanelRow[] = [];
    const lines: string[] = [];
    const inAlbum = Object.keys(st?.photos || {}).length;
    lines.push('按 C 切换相机。取景框变绿后按空格拍摄，返港后照片自动入册。');
    lines.push('鱼类照片和拍摄点分别记录。拍齐三处景点后，可以来这里领奖。');
    const demoPhotos = st && st.demoPhotos && typeof st.demoPhotos === 'object' ? st.demoPhotos : {};
    const spotDefs = deps.data && Array.isArray(deps.data.demoPhotoSpots) ? deps.data.demoPhotoSpots : [];
    const spotDone = spotDefs.filter(function (sp) { return !!(demoPhotos as Record<string, unknown>)[sp.id]; }).length;
    const demoClaimed = !!(st && st.achievements && st.achievements.claimed && st.achievements.claimed.demoPhotoTrio);
    rows.push({
      label: '领取拍摄点奖励',
      desc: demoClaimed ? '已经领取过了' : (spotDefs.length && spotDone >= spotDefs.length ? '三处已拍齐，可以领取' : '还差 ' + Math.max(0, spotDefs.length - spotDone) + ' 处'),
      disabled: demoClaimed || !spotDefs.length || spotDone < spotDefs.length,
      action: { a: 'claimDemoPhotos' },
    });
    rows.push({ label: '查看照片册', desc: inAlbum + ' 种鱼类已入册', disabled: false, action: { a: 'openAlbum' } });
    const ready = !!st && canDive(st);
    rows.push({ label: '带相机出海', desc: ready ? '相机在下潜后自动开启' : '今天的潜水已结束，明早可以出海', disabled: !ready, action: { a: 'diveCamera' } });
    return { title: '相机馆', subtitle: '鱼类 ' + inAlbum + ' 种 · 拍摄点 ' + spotDone + '/' + spotDefs.length,
      lines, rows, footer: spotDefs.map(sp => (demoPhotos[sp.id] ? '✓ ' : '○ ') + sp.name).join('　'), type: 'camera' } as PanelState;
  }

  function panelRowsMinigames() {
    const st = hub.save;
    const d = dataTable();
    const gamesRaw = Array.isArray(d.minigames) ? d.minigames : [];
    const games = gamesRaw.slice(0, 7);
    const open = arcadeUnlocked(st);
    const rows: PanelRow[] = [];
    const lines: string[] = [open ? '游戏厅营业中，选一台机柜开玩。' : '信任度到 ' + ARCADE_TRUST + ' 才能进游戏厅（看门老龟的规矩）。'];
    for (const g of games) {
      if (!g || !g.id) continue;
      const best = st && st.miniGames && st.miniGames.best ? st.miniGames.best[g.id] : null;
      rows.push({
        label: (g.name || g.id) + (best != null ? ' · 最高 ' + best : ''),
        desc: g.desc || '',
        disabled: !open,
        action: open ? { a: 'play', id: g.id } : null,
      });
    }
    const registered = st?.miniGames?.seahorseRegistry?.registered || [];
    lines.push('鲛人币 ' + (st?.miniGames?.fishmanCoin || 0) + '　参赛海马 ' + registered.length + ' 匹');
    for (const horse of d.seahorses || []) {
      if (!d.fish[horse.id]?.seahorse) continue;
      const owned = !!st?.codex?.[horse.id];
      const done = registered.includes(horse.id);
      rows.push({ label: '登记' + horse.name, desc: done ? '已登记' : owned ? '按捕获图鉴登记，不消耗食材' : '先在浅海捕获一匹',
        disabled: !owned || done, action: { a: 'registerSeahorse', id: horse.id } });
    }
    return { title: '游戏厅', subtitle: open ? '营业中' : '信任度不足（' + trustOf(st) + '/' + ARCADE_TRUST + '）', lines: lines, rows: rows, footer: '向下滚动可以登记海马。航季中完成航次可获得鲛人币，接委托可提升信任度。', type: 'minigames' } as PanelState;
  }

  function panelRowsSleep() {
    const ready = hub.save?.phase === 'night';
    return {
      title: '睡觉牌', subtitle: '回到房里睡一觉',
      lines: ['夜里打烊以后就能休息。睡醒时鱼卵会孵化，农作物也会生长。'],
      rows: [{ label: '睡觉，推进一天', desc: ready ? '醒来后开始新的一天' : '请先到寿司店打烊', disabled: !ready, action: { a: 'sleep' } }] as PanelRow[],
      footer: '出海前记得先卖材料、补装备。', type: 'sleep',
    } as PanelState;
  }

  function buildPanel(type: string): PanelState | null {
    const builders: Record<string, () => PanelState> = {
      shop: panelRowsShop,
      weapons: panelRowsWeapons,
      amulets: panelRowsAmulets,
      materials: panelRowsMaterials,
      codex: panelRowsCodex,
      quests: panelRowsQuests,
      camera: panelRowsCamera,
      minigames: panelRowsMinigames,
      sleep: panelRowsSleep,
    };
    const fn = builders[type];
    return fn ? fn() : null;
  }

  return { buildPanel };
}

export type HubPanels = ReturnType<typeof createHubPanels>;
