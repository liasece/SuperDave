import { LINES } from '../model/config.ts';
import type { VillageQueries } from '../model/queries.ts';
import type { VillageSession } from '../model/session.ts';
import type { VillageFeedback } from './feedback.ts';
import type { VillageQuests } from './quests.ts';

export function createVillageVisit(
  village: VillageSession,
  quests: VillageQuests,
  queries: VillageQueries,
  feedback: VillageFeedback,
) {
  const { ensureState } = quests;
  const { trustOf, num, hasDrone } = queries;
  const { persist, toast } = feedback;

  function closePanel() {
    village.panel = null;
    village.dialogBubble = null;
  }

  function finish(reason: string) {
    if (village.finished) return;
    village.finished = true;
    village.started = false;
    closePanel();

    const st = ensureState(village.save);
    village.result = {
      trust: st ? trustOf(st) : 0,
      completedQuests: village.visitCompleted.map(function (q) { return q.id; }),
      completed: village.visitCompleted.slice(),
      cash: st ? num(st.cash, 0) : 0,
      unlocked: st ? !!(st.village && st.village.unlocked) : false,
      drone: st ? hasDrone(st) : false,
      goto: village.pendingGoto,
      reason: reason || 'leave',
    };
    persist(st);
    if (reason === 'leave') toast(LINES.exitConfirm, 'info');
  }

  return { finish, closePanel };
}

export type VillageVisit = ReturnType<typeof createVillageVisit>;
