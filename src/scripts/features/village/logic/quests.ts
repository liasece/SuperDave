import type { GameState } from '../../../support/types.ts';
import type { QuestCtx, QuestRules } from '../../../progression/quests.ts';
import { acceptanceNotice } from '../../../progression/quest-text.ts';
import type { VillageFeedback } from './feedback.ts';

export function createVillageQuests(rules: QuestRules, feedback: VillageFeedback) {
  function ensureState(target: GameState | null) {
    const st = rules.ensureState(target);
    if (!st) return null;
    if (!st.weapons || typeof st.weapons !== 'object') st.weapons = { harpoon: { level: 1, owned: true } };
    if (!st.materials || typeof st.materials !== 'object') st.materials = {};
    if (!st.upgrades || typeof st.upgrades !== 'object') st.upgrades = { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 } as GameState['upgrades'];
    if (!st.stats || typeof st.stats !== 'object') st.stats = { totalCaught: 0, totalRevenue: 0, bestNight: 0, dives: 0 };
    if (!st.settings || typeof st.settings !== 'object') st.settings = { sound: false };
    if (typeof st.settings.sound !== 'boolean') st.settings.sound = false;
    return st;
  }

  function checkQuest(state: GameState | null, ctx?: QuestCtx) {
    if (!state) return [];
    const completed = rules.checkQuest(state, ctx);
    for (const entry of completed) feedback.announce(state, entry);
    return completed;
  }

  function acceptQuest(state: GameState, id: string) {
    const result = rules.acceptQuest(state, id);
    if (result.status === 'accepted') {
      feedback.persist(state);
      feedback.sfx('menu');
    }
    feedback.toast(...acceptanceNotice(result));
  }

  return { ensureState, checkQuest, acceptQuest, refreshUnlocks: rules.refreshUnlocks, autoAcceptMain: rules.autoAcceptMain };
}

export type VillageQuests = ReturnType<typeof createVillageQuests>;
