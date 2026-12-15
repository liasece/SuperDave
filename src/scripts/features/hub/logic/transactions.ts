import type { GamePorts } from '../../../support/ports.ts';
import type { GameState } from '../../../support/types.ts';
import { isRecord, num } from '../../../support/values.ts';
import type { HubTransaction } from '../contracts.ts';

export function performTransaction(
  S: GameState,
  { a, id = '' }: HubTransaction,
  { data: DATA, save, ui: UI, sfx }: Pick<GamePorts, 'data' | 'save' | 'ui' | 'sfx'>,
) {
  function weaponName(id: string): string {
    const w = DATA.weapons?.[id];
    return w?.name ? w.name : id;
  }

  function matsEnough(req: Array<{ mat: string; n: number }> | undefined): boolean {
    if (!req || !req.length) return true;
    const mats = S?.materials || {};
    for (const r of req) {
      if ((mats[r.mat] || 0) < r.n) return false;
    }
    return true;
  }

  function spendMats(req: Array<{ mat: string; n: number }> | undefined): void {
    const mats = S.materials || {};
    for (const r of req || []) mats[r.mat] = Math.max(0, (mats[r.mat] || 0) - r.n);
    S.materials = mats;
  }

  function researchWeapon(id: string): void {
    if (S.weapons?.[id]?.owned) {
      UI.toast('已经研发过这把武器', 'info');
      return;
    }
    const rec = DATA.weaponResearch?.find((r) => r.id === id);
    if (!rec) {
      UI.toast('没有这把武器的研发配方', 'bad');
      return;
    }
    const cost = rec.cost || 0;
    if (S.cash < cost) {
      UI.toast(`现金不足，需要 ${cost} 円`, 'bad');
      return;
    }
    if (!matsEnough(rec.req)) {
      UI.toast('材料不足', 'bad');
      return;
    }
    S.cash -= cost;
    spendMats(rec.req);
    if (!isRecord(S.weapons)) S.weapons = {};
    S.weapons[id] = { level: 1, owned: true };
    save.save(S);
    UI.toast(`研发成功：${weaponName(id)}`, 'good');
  }

  function upgradeWeapon(id: string): void {
    const w = S.weapons?.[id];
    if (!w?.owned) {
      UI.toast('还没研发这把武器', 'bad');
      return;
    }
    const maxLv = 5;
    w.level = Math.min(maxLv, Math.max(1, Math.round(num(w.level, 1))));
    if (w.level >= maxLv) {
      UI.toast('已经满级', 'info');
      return;
    }
    const need = 2 + w.level;
    const mats = S.materials || {};
    if ((mats.scrap || 0) < need) {
      UI.toast(`金属碎片不足，需要 ${need} 个`, 'bad');
      return;
    }
    mats.scrap -= need;
    S.materials = mats;
    w.level = (w.level || 1) + 1;
    if (id === 'harpoon') {
      if (!isRecord(S.upgrades)) S.upgrades = { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 };
      S.upgrades.harpoon = Math.max(num(S.upgrades.harpoon, 1), w.level);
    }
    save.save(S);
    UI.toast(`${weaponName(id)} 强化到 Lv.${w.level}`, 'good');
  }

  function hubBuy(key: string): void {
    const up = DATA.upgrades?.[key];
    if (!up) {
      UI.toast('没有这条升级线', 'bad');
      return;
    }
    if (!isRecord(S.upgrades)) S.upgrades = { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 };
    let cur = Math.round(num(S.upgrades[key], 1));
    if (!Number.isFinite(cur) || cur < 1) cur = 1;
    if (cur >= up.max) {
      UI.toast('已经是满级了', 'info');
      return;
    }
    const price = Array.isArray(up.prices) ? up.prices[cur] : 0;
    if (typeof price !== 'number' || S.cash < price) {
      UI.toast(`现金不足，需要 ${price} 円`, 'bad');
      return;
    }
    cur = Math.min(cur, up.max - 1);
    S.cash -= price;
    S.upgrades[key] = cur + 1;
    if (key === 'harpoon') {
      if (!isRecord(S.weapons)) S.weapons = {};
      if (!isRecord(S.weapons.harpoon)) S.weapons.harpoon = { level: cur + 1, owned: true };
      S.weapons.harpoon.level = cur + 1;
      S.weapons.harpoon.owned = true;
    }
    try {
      sfx.play('buy');
    } catch {
      /* 购买音效失败不影响结算。 */
    }
    UI.toast(`${up.name} 升级到 Lv.${cur + 1}！`, 'good');
    save.save(S);
  }

  function hubEquipAmulet(id: string): void {
    if (!isRecord(S.amulets)) S.amulets = { owned: [], equipped: [] };
    if (!Array.isArray(S.amulets.owned)) S.amulets.owned = [];
    if (!Array.isArray(S.amulets.equipped)) S.amulets.equipped = [];
    if (S.amulets.equipped.indexOf(id) >= 0) return;
    const slots =
      DATA.amuletSlots && Number.isFinite(num(DATA.amuletSlots, NaN)) && num(DATA.amuletSlots, 0) > 0
        ? Math.round(DATA.amuletSlots)
        : 3;
    if (S.amulets.equipped.length >= slots) {
      UI.toast('护符槽位已满，先卸下一件', 'bad');
      return;
    }
    S.amulets.equipped.push(id);
    if (S.amulets.owned.indexOf(id) < 0) S.amulets.owned.push(id);
    save.save(S);
    UI.toast(`已装备护符（槽位 ${S.amulets.equipped.length}/${slots}）`, 'good');
  }

  function hubUnequipAmulet(id: string): void {
    if (!isRecord(S.amulets) || !Array.isArray(S.amulets.equipped)) return;
    S.amulets.equipped = S.amulets.equipped.filter((a) => a !== id);
    save.save(S);
    UI.toast('已卸下护符', 'info');
  }

  function hubSellMaterial(id: string): void {
    const def = DATA.materials?.[id] || null;
    const price = def ? num(def.price, 0) : 0;
    if (!isRecord(S.materials) || !(S.materials[id] > 0) || price <= 0) {
      UI.toast('没有可卖出的该材料', 'bad');
      return;
    }
    S.materials[id] -= 1;
    S.cash += price;
    save.save(S);
    UI.toast(`卖出 ${def?.name || id}，收入 ${price} 円`, 'good');
  }

  function claimDemoPhotos(): void {
    if (!isRecord(S.achievements)) S.achievements = { claimed: {} };
    if (!isRecord(S.achievements.claimed)) S.achievements.claimed = {};
    if (S.achievements.claimed.demoPhotoTrio) {
      UI.toast('演示拍摄点奖励已经领取过了', 'info');
      return;
    }
    const spots = Array.isArray(DATA.demoPhotoSpots) ? DATA.demoPhotoSpots : [];
    const seen = isRecord(S.demoPhotos) ? S.demoPhotos : {};
    const missing = spots.filter((sp) => !seen[sp.id]);
    if (!spots.length || missing.length) {
      UI.toast(`还差 ${missing.length} 处演示拍摄点没有拍到`, 'bad');
      return;
    }
    const reward = Math.max(0, Math.round(num(DATA.demoPhotoReward, 10000)));
    S.cash = num(S.cash, 0) + reward;
    S.achievements.claimed.demoPhotoTrio = 1;
    save.save(S);
    UI.toast(`演示拍摄点集齐奖励 ${reward} 円！`, 'good');
  }

  function registerSeahorse(id: string): void {
    if (!S || !id) return;
    if (!isRecord(S.miniGames))
      S.miniGames = { best: {}, unlocked: {}, fishmanCoin: 0, daily: {}, seahorseRegistry: { registered: [], bonusGranted: false } };
    if (!isRecord(S.miniGames.seahorseRegistry)) S.miniGames.seahorseRegistry = { registered: [], bonusGranted: false };
    if (!Array.isArray(S.miniGames.seahorseRegistry.registered)) S.miniGames.seahorseRegistry.registered = [];
    const table = Array.isArray(DATA.seahorses) ? DATA.seahorses : [];
    const def = table.find((h) => String(h.id) === String(id));
    if (!def || !DATA.fish[id]?.seahorse || !S.codex?.[id]) {
      UI.toast('请先捕获这匹海马', 'bad');
      return;
    }
    if (S.miniGames.seahorseRegistry.registered.indexOf(id) >= 0) {
      UI.toast(`${def.name} 已经登记过了`, 'info');
      return;
    }
    S.miniGames.seahorseRegistry.registered.push(id);
    save.save(S);
    UI.toast(`${def.name} 已登记，可以参加海马赛跑`, 'good');
  }

  if (a === 'buy') hubBuy(id);
  else if (a === 'research') researchWeapon(id);
  else if (a === 'upgrade') upgradeWeapon(id);
  else if (a === 'equipw') {
    const ownedWeapon = S?.weapons?.[id];
    if (!ownedWeapon?.owned) UI.toast('还没研发这把武器', 'bad');
    else if (S) {
      S.equippedWeapon = id;
      save.save(S);
      UI.toast(`装备 ${weaponName(id)}`, 'good');
    }
  } else if (a === 'equip') hubEquipAmulet(id);
  else if (a === 'unequip') hubUnequipAmulet(id);
  else if (a === 'sell') hubSellMaterial(id);
  else if (a === 'claimDemoPhotos') claimDemoPhotos();
  else if (a === 'registerSeahorse') registerSeahorse(id);
}
