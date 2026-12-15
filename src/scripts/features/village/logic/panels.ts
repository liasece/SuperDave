import type { GameState } from '../../../support/types.ts';
import type { NpcSpot, PanelAction, VillageState } from '../contracts.ts';
import { CONFIG, LINES } from '../model/config.ts';
import type { VillageQueries } from '../model/queries.ts';
import type { VillageSession } from '../model/session.ts';
import type { VillageFeedback } from './feedback.ts';
import type { VillageQuests } from './quests.ts';
import type { VillageVisit } from './visit.ts';

export function createVillagePanels(
  village: VillageSession,
  visit: VillageVisit,
  quests: VillageQuests,
  feedback: VillageFeedback,
  queries: VillageQueries,
) {
  const { finish, closePanel } = visit;
  const { ensureState, refreshUnlocks, checkQuest } = quests;
  const { sfx, toast, persist, burst } = feedback;
  const {
    npcById,
    getQuests,
    isDone,
    trustOf,
    questNeeds,
    needText,
    isActive,
    smithUnlocked,
    weaponLevel,
    weaponDef,
    upgradeCost,
    costText,
    num,
    toolDef,
    hasDrone,
    droneQuest,
    arcadeUnlocked,
    getMinigames,
    matName,
  } = queries;

  function openHotspot(spot: NpcSpot) {
    if (!spot) return;
    if (spot.kind === 'exit') { finish('leave'); return; }
    if (spot.kind === 'arcade') { openPanel('arcade'); return; }
    openPanelForNpc(spot);
  }

  function openPanelForNpc(npc: NpcSpot) {
    if (!npc) return;
    if (npc.id === 'smith') { openPanel('smith', npc.id); return; }
    if (npc.id === 'kobura') { openPanel('kobura', npc.id); return; }
    if (npc.id === 'elder') { openPanel('quest', npc.id); return; }
    openPanel('chat', npc.id);
  }

  function openPanel(type: string, npcId?: string) {
    village.panelTypeT = 0;
    village.panel = {
      type: type,
      npcId: npcId || null,
      title: '',
      subtitle: '',
      lines: [],
      rows: [],
      footer: '',
    };
    /* 打开面板时同步一次任务与解锁：玩家可能在别处完成了任务（例如刚打完
     * Boss 回村），任务板应当立刻反映最新状态，而不是等下一次 checkQuest。 */
    const st = ensureState(village.save);
    if (st) {
      refreshUnlocks(st);
      checkQuest(st, {});
    }
    rebuildPanel();
    /* #78：把面板首行说明同步复制到 NPC 头顶气泡，气泡逐字长出；
     * expires 只是兜底上限，正常由 closePanel 立即清掉，不会残留到下一次对话。 */
    const firstLine = village.panel && village.panel.lines && village.panel.lines[0] ? String(village.panel.lines[0]) : '';
    village.dialogBubble = (npcId && firstLine) ? { npcId: npcId, text: firstLine.slice(0, 42), bornAt: village.t, expires: village.t + 45 } : null;
    sfx('menu');
  }

  function rebuildPanel() {
    if (!village.panel) return;
    const st = ensureState(village.save);
    village.panel.lines = [];
    village.panel.rows = [];
    village.panel.footer = '';
    village.panel.subtitle = '';

    if (!st) return;

    if (village.panel.type === 'quest') {
      buildQuestPanel(st);
    } else if (village.panel.type === 'smith') {
      buildSmithPanel(st);
    } else if (village.panel.type === 'kobura') {
      buildKoburaPanel(st);
    } else if (village.panel.type === 'arcade') {
      buildArcadePanel(st);
    } else if (village.panel.type === 'help') {
      buildHelpPanel();
    } else {
      buildChatPanel(st);
    }
  }

  function buildQuestPanel(st: VillageState) {
    const elder = npcById('elder');
    const total = getQuests().length;
    const doneCount = getQuests().filter(function (q) { return q && q.id && isDone(st, q.id); }).length;
    village.panel!.title = '村长 · 村庄委托';
    village.panel!.subtitle = '信任度 ' + trustOf(st) + ' · 已完成 ' + doneCount + '/' + total;
    village.panel!.lines.push(elder && elder.desc ? elder.desc : LINES.elderIntro);

    const list = getQuests().filter(function (q) { return q && q.id && !isDone(st, q.id); });
    list.sort(function (a, b) {
      const am = a.type === 'main' ? 0 : 1;
      const bm = b.type === 'main' ? 0 : 1;
      return am - bm;
    });

    for (const q of list) {
      const needs = questNeeds(q);
      const progress = needs.map(function (nd) { return needText(st, q, nd); }).join(' · ');
      const active = isActive(st, q.id);
      village.panel!.rows.push({
        label: q.name || q.id,
        tag: q.type === 'main' ? '主线' : '支线',
        tagColor: q.type === 'main' ? '#ffd166' : '#8fd3e8',
        desc: (q.desc || '') + (progress ? '　' + progress : ''),
        right: active ? '进行中' : '接取',
        disabled: active,
        action: { a: 'accept', id: q.id },
      });
    }

    if (!village.panel!.rows.length) {
      village.panel!.lines.push(getQuests().length ? LINES.noQuestMore : LINES.noQuestData);
    }
    village.panel!.footer = '完成委托立刻结算奖励：现金进钱包，信任度进 S.village.trust。';
  }

  function buildSmithPanel(st: VillageState) {
    const unlocked = smithUnlocked(st);
    village.panel!.title = '铁匠 · 武器强化';
    village.panel!.subtitle = unlocked ? '素材 + 现金，一级一级往上打' : '信任度不足';
    const smith = npcById('smith');
    village.panel!.lines.push(smith && smith.desc ? smith.desc : LINES.smithIntro);

    if (!unlocked) {
      village.panel!.lines.push('铁匠抬了抬眼皮：先让村里信得过你（信任度 ' + CONFIG.smithTrust + '），再谈打磨。');
      village.panel!.footer = '信任度到 ' + CONFIG.smithTrust + ' 后，强化台会自动开张。';
      return;
    }

    const owned = Object.keys(st.weapons || {}).filter(function (id) {
      return st.weapons[id] && st.weapons[id].owned !== false;
    });
    if (!owned.length) owned.push('harpoon');

    for (const id of owned) {
      const lvl = weaponLevel(st, id);
      const def = weaponDef(id);
      const maxed = lvl >= CONFIG.weaponMaxLevel;
      const cost = maxed ? null : upgradeCost(lvl);
      village.panel!.rows.push({
        label: (def && def.name ? def.name : id) + '　Lv.' + lvl + ' → ' + (maxed ? 'MAX' : 'Lv.' + (lvl + 1)),
        desc: maxed ? '已经打到顶了' : ('需要 ' + costText(cost) + '　持有现金 ' + num(st.cash, 0).toLocaleString() + ' 円'),
        right: maxed ? '满级' : '强化',
        disabled: maxed,
        action: { a: 'upgrade', id: id },
      });
    }
    village.panel!.footer = '鱼叉等级会同步到 S.upgrades.harpoon，潜水冷却立刻生效。';
  }

  function buildKoburaPanel(st: VillageState) {
    const drone = toolDef('drone');
    const droneDone = hasDrone(st);
    const quest = droneQuest();
    const active = !!quest && isActive(st, quest.id);

    village.panel!.title = '柯布拉 · 无人机工坊';
    village.panel!.subtitle = droneDone ? '无人机：已解锁' : '无人机：未解锁';
    village.panel!.lines.push(npcById('kobura') && npcById('kobura')!.desc ? npcById('kobura')!.desc : LINES.koburaIntro);

    village.panel!.rows.push({
      label: droneDone ? '无人机已交付' : '无人机还在装配',
      desc: drone && drone.desc ? drone.desc : '击败巨镰帝王蟹后交付（任务：第一次 Boss）',
      right: droneDone ? '已获得' : '未解锁',
      disabled: true,
      action: null,
    });

    if (!droneDone && quest) {
      village.panel!.rows.push({
        label: '任务：' + (quest.name || '第一次 Boss'),
        desc: quest.desc || '击败巨镰帝王蟹',
        tag: '主线',
        tagColor: '#ffd166',
        right: active ? '进行中' : '接取',
        disabled: active,
        action: { a: 'accept', id: quest.id },
      });
    }

    village.panel!.rows.push({
      label: '无人机怎么用',
      desc: '潜水时按 F 切换，左键射鱼、右键收物，活捉记三星',
      right: '知道了',
      disabled: false,
      action: { a: 'close' },
    });
    village.panel!.footer = droneDone ? '你已取得无人机。' : '完成「' + (quest?.name || '柯布拉的委托') + '」即可解锁无人机。';
  }

  function buildArcadePanel(st: VillageState) {
    const open = arcadeUnlocked(st);
    village.panel!.title = '游戏厅 · 迷你游戏入口';
    village.panel!.subtitle = open ? '营业中' : '未开放（信任度 ' + CONFIG.arcadeTrust + '）';
    village.panel!.lines.push(open ? LINES.arcadeOpen : LINES.arcadeLocked);

    const games = getMinigames();
    for (const g of games.slice(0, 6)) {
      village.panel!.rows.push({
        label: g.name || g.id,
        desc: g.desc || '',
        right: open ? '开玩' : '锁住',
        disabled: !open,
        action: open ? { a: 'minigame', id: g.id, name: g.name || g.id } : null,
      });
    }
    if (!games.length) village.panel!.lines.push('游戏机还没搬进村，等 Collect 版本更新。');
    if (games.length > 6) village.panel!.footer = '还有 ' + (games.length - 6) + ' 台机器，完整列表在 Hub 的迷你游戏界面。';
    else village.panel!.footer = '实际游玩请从 Hub 的「迷你游戏」进入；这里负责解锁与入口。';
  }

  function buildHelpPanel() {
    village.panel!.title = '鲛人村 · 玩法说明';
    village.panel!.subtitle = '方向键移动 · E 交互 · T 任务板';
    village.panel!.lines = LINES.help.slice();
    village.panel!.rows.push({ label: '回到村庄', desc: '', right: '关闭', disabled: false, action: { a: 'close' } });
    village.panel!.footer = '任务进度保存在 S.quests.active，完成标记在 S.quests.done。';
  }

  function buildChatPanel(st: VillageState) {
    const npc = village.panel && village.panel.npcId ? npcById(village.panel.npcId) : null;
    village.panel!.title = (npc ? npc.name : '村民') + ' · 闲聊';
    village.panel!.subtitle = npc && npc.role ? npc.role : '';
    village.panel!.lines.push((npc && npc.desc) || '村民冲你点了点头，又低头忙自己的事。');
    village.panel!.rows.push({ label: '离开', desc: '', right: '好', disabled: false, action: { a: 'close' } });
    village.panel!.footer = '信任度 ' + trustOf(st) + ' / ' + CONFIG.villageUnlockTrust + '（村庄开放门槛）';
  }

  function runAction(action: PanelAction | null) {
    if (!action || typeof action !== 'object') return;
    if (action.a === 'close') { closePanel(); return; }
    if (action.a === 'exit') { finish('leave'); return; }
    if (action.a === 'accept') { acceptQuest(action.id); return; }
    if (action.a === 'upgrade') { upgradeWeapon(action.id); return; }
    if (action.a === 'minigame') { openMinigame(action.id); return; }
    if (action.a === 'help') { openPanel('help'); return; }
  }

  function acceptQuest(id?: string, target: GameState | null = village.save) {
    const st = ensureState(target);
    if (!st || !id) return;
    quests.acceptQuest(st, id);
    if (target === village.save) rebuildPanel();
  }

  function upgradeWeapon(id?: string) {
    const st = ensureState(village.save);
    if (!st || !id) return;
    if (!smithUnlocked(st)) { toast('铁匠还没打算搭理你（信任度不足）', 'bad'); return; }
    const lvl = weaponLevel(st, id);
    if (lvl >= CONFIG.weaponMaxLevel) { toast('这件武器已经满级了', 'info'); return; }

    const cost = upgradeCost(lvl);
    if (num(st.cash, 0) < cost.cash) {
      toast('现金不足：还差 ' + Math.ceil(cost.cash - num(st.cash, 0)).toLocaleString() + ' 円', 'bad');
      return;
    }
    for (const k of Object.keys(cost.mats || {})) {
      const have = num(st.materials[k], 0);
      if (have < cost.mats[k]) {
        toast('材料不足：' + matName(k) + ' 还差 ' + Math.ceil(cost.mats[k] - have) + ' 个', 'bad');
        return;
      }
    }

    st.cash = num(st.cash, 0) - cost.cash;
    for (const k of Object.keys(cost.mats || {})) st.materials[k] = num(st.materials[k], 0) - cost.mats[k];
    if (!st.weapons[id] || typeof st.weapons[id] !== 'object') st.weapons[id] = { owned: true, level: 1 };
    st.weapons[id].owned = true;
    st.weapons[id].level = lvl + 1;
    /* 鱼叉是当前潜水玩法的实际武器：把等级镜像回 S.upgrades.harpoon，
     * 否则铁匠强化在潜水里看不出任何手感变化。 */
    if (id === 'harpoon' && st.upgrades) st.upgrades.harpoon = Math.max(num(st.upgrades.harpoon, 1), lvl + 1);

    const def = weaponDef(id);
    toast((def && def.name ? def.name : id) + ' 强化到 Lv.' + (lvl + 1) + '！', 'good');
    sfx('buy');
    persist(st);
    if (village.player) burst(village.player.x, village.player.y - 60, '#8fe3f6', 14);
    rebuildPanel();
  }

  function openMinigame(id?: string) {
    /* 游戏厅直达：旧版只弹一句「请走 Hub 入口」的提示，面板里的开玩按钮是个假门。
     * 现在把选择写进 pendingGoto 并结束村庄场景，主控读 Village.result.goto
     * 直接进 Minigames.start，村庄不再需要玩家自己绕回 Hub。 */
    const st = ensureState(village.save);
    if (!arcadeUnlocked(st)) {
      toast('游戏厅还没开门：先把村庄信任度提到 ' + CONFIG.arcadeTrust, 'bad');
      return;
    }
    village.pendingGoto = { minigame: id || '' };
    sfx('menu');
    finish('minigame');
  }

  return { runAction, openHotspot, openPanel, acceptQuest };
}

export type VillagePanels = ReturnType<typeof createVillagePanels>;
