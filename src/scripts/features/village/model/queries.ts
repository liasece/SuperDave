import type { QuestRules } from '../../../progression/quests.ts';
import { clamp, num } from '../../../support/values.ts';
import { arcadeUnlocked, droneQuestId, hasDrone as droneUnlocked, isDone, trustOf } from '../../../progression/unlocks.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { GameData, QuestDef, VillagerDef } from '../../../support/types.ts';
import type { NpcSpot, QuestNeed, VillageState } from '../contracts.ts';
import { WALK_TOP, WALK_BOTTOM, CONFIG, UPGRADE_COST, ARCADE, EXIT, FALLBACK_VILLAGERS } from './config.ts';
import type { VillageSession } from './session.ts';

export function createVillageQueries(village: VillageSession, deps: Pick<GamePorts, 'data'>, rules: QuestRules) {
  const { getQuests, questById, isActive, questNeeds, needValue } = rules;
  const data = (): GameData => deps.data;

  function getVillagers(): VillagerDef[] {
    const d = data();
    if (Array.isArray(d.villagers) && d.villagers.length) return d.villagers;
    return FALLBACK_VILLAGERS;
  }

  function getMinigames() {
    const d = data();
    return Array.isArray(d.minigames) ? d.minigames : [];
  }

  function fishName(id: string) {
    const f = (data().fish || {})[id];
    return f && f.name ? f.name : String(id || '鱼');
  }

  function matName(id: string) {
    const m = (data().materials || {})[id];
    return m && m.name ? m.name : String(id || '材料');
  }

  function weaponDef(id: string) {
    const w = (data().weapons || {})[id];
    if (w) return w;
    const up = (data().upgrades || {})[id];
    return up || null;
  }

  function toolDef(id: string) {
    return (data().tools || {})[id] || null;
  }

  function hasDrone(st?: Pick<VillageState, 'quests'> | null) {
    return droneUnlocked(st ?? village.save, deps.data);
  }

  function smithUnlocked(st: VillageState | null | undefined) {
    return !!st && (!!(st.village && st.village.unlocked) || trustOf(st) >= CONFIG.smithTrust);
  }

  function allSpots(): NpcSpot[] {
    return village.npcs.concat([ARCADE, EXIT]);
  }

  function nearSpot(): NpcSpot | null {
    if (!village.player) return null;
    let best: NpcSpot | null = null;
    let bestD = Infinity;
    for (const spot of allSpots()) {
      const d = Math.hypot(spot.x - village.player.x, (spot.y - village.player.y) * 0.7);
      if (d <= CONFIG.interactRange && d < bestD) {
        best = spot;
        bestD = d;
      }
    }
    return best;
  }

  function npcById(id: string): NpcSpot | null {
    for (const n of village.npcs) if (n.id === id) return n;
    return null;
  }

  /* 面板里的进度文案，例如「捕获沙丁鱼 3/10」「信任度 5/5」。 */
  function needText(st: VillageState, q: QuestDef, nd: QuestNeed) {
    const cur = Math.min(nd.n, Math.round(needValue(st, q, nd)));
    if (nd.kind === 'fish') return '捕获' + fishName(nd.id) + ' ' + cur + '/' + nd.n;
    if (nd.kind === 'mat') return '采集' + matName(nd.id) + ' ' + cur + '/' + nd.n;
    if (nd.kind === 'boss') return '击败' + bossName(nd.id) + ' ' + cur + '/' + nd.n;
    if (nd.kind === 'zone') return zoneName(nd.id) + '捕获 ' + cur + '/' + nd.n;
    if (nd.kind === 'trust') return '信任度 ' + cur + '/' + nd.n;
    return cur + '/' + nd.n;
  }

  function bossName(id: string) {
    const d = data();
    const b = (((d as unknown as Record<string, unknown>).bosses as Record<string, { intro?: string }> | undefined) || {})[id];
    if (b) return String(id) === 'kingcrab' ? '巨镰帝王蟹' : String(id) === 'megalodon' ? '巨齿鲨' : b.intro || id;
    const f = (d.fish || {})[id];
    return f && f.name ? f.name : String(id);
  }

  function zoneName(id: string) {
    const d = data();
    const z = Array.isArray(d.zones)
      ? d.zones.find(function (x) {
          return x && x.id === id;
        })
      : null;
    return z && z.name ? z.name : String(id);
  }

  function upgradeCost(level: number) {
    return UPGRADE_COST[clamp(level - 1, 0, UPGRADE_COST.length - 1)];
  }

  function costText(cost: typeof UPGRADE_COST[number] | null) {
    if (!cost) return '';
    const mats = Object.keys(cost.mats || {}).map(function (k) {
      return matName(k) + '×' + cost.mats[k];
    });
    const cash = Number(cost.cash || 0).toLocaleString() + ' 円';
    return mats.length ? cash + ' + ' + mats.join('、') : cash;
  }

  function weaponLevel(st: VillageState, id: string) {
    const w = st && st.weapons ? st.weapons[id] : null;
    let lv = w && isFinite(Number(w.level)) ? Number(w.level) : 1;
    if (id === 'harpoon' && st && st.upgrades) lv = Math.max(lv, num(st.upgrades.harpoon, 1));
    return clamp(Math.round(lv), 1, CONFIG.weaponMaxLevel);
  }

  /* 角色绘制 drawNpc/drawPlayer 已并入 drawWorldSortedVillage 同表排序，
   * 不再有独立的角色层（旧 drawEntities 只排角色之间、建筑不参与）。 */
  function depthScale(y: number) {
    const raw = (y - WALK_TOP) / Math.max(1, WALK_BOTTOM - WALK_TOP);
    return 0.86 + clamp(raw, 0, 1) * 0.22;
  }

  function npcMark(npc: NpcSpot) {
    const st = village.save;
    if (!st) return false;
    if (npc.id === 'elder') {
      return getQuests().some(function (q) {
        return q && q.id && !isDone(st, q.id);
      });
    }
    if (npc.id === 'kobura') return hasDrone(st) && !village.panel;
    if (npc.id === 'smith') return smithUnlocked(st);
    return false;
  }

  return {
    trustOf,
    num,
    data,
    isDone,
    getQuests,
    questNeeds,
    needValue,
    getVillagers,
    npcById,
    needText,
    isActive,
    smithUnlocked,
    weaponLevel,
    weaponDef,
    upgradeCost,
    costText,
    toolDef,
    hasDrone,
    droneQuest: () => questById(droneQuestId(deps.data)),
    arcadeUnlocked,
    getMinigames,
    matName,
    nearSpot,
    allSpots,
    clamp,
    depthScale,
    npcMark,
  };
}

export type VillageQueries = ReturnType<typeof createVillageQueries>;
