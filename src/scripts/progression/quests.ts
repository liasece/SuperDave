import type { GameState, GameData, QuestDef } from '../support/types.ts';
import { isRecord, num } from '../support/values.ts';
import { BOSS_FLAGS, refreshUnlocks, isDone, trustOf } from './unlocks.ts';

export interface CompletedEntry {
  id: string;
  name: string;
  type: string;
  reward: QuestDef['reward'];
  unlocks: string[];
}

type CountEntry = { id: string; n?: number; count?: number } | { zone: string; n?: number; count?: number };
type Counts = string | CountEntry | Record<string, number> | readonly (string | CountEntry)[];
export interface QuestCtx {
  fish?: Counts;
  mat?: Counts;
  boss?: Counts;
  zone?: Counts;
}

// 旧入口允许传单个标识、数量表或明细列表。先归并一次，各任务再按标识读取相同的数量。
function counts(input?: Counts) {
  const result = new Map<string, number>();
  function add(id: string, quantity: number) {
    result.set(id, (result.get(id) ?? 0) + Math.max(0, quantity));
  }
  if (typeof input === 'string') add(input, 1);
  else if (Array.isArray(input)) {
    for (const entry of input) {
      if (typeof entry === 'string') add(entry, 1);
      else if (isRecord(entry)) {
        const id = entry.id ?? entry.zone;
        if (typeof id === 'string') add(id, num(entry.n ?? entry.count, 1));
      }
    }
  } else if (isRecord(input)) {
    const id = 'id' in input ? input.id : input.zone;
    if (typeof id === 'string') add(id, Math.max(1, num(input.n ?? input.count, 1)));
    else for (const [name, value] of Object.entries(input)) add(name, num(value));
  }
  return result;
}

export interface QuestNeed {
  kind: keyof QuestCtx | 'trust';
  id: string;
  n: number;
}

export type Acceptance = { status: 'accepted' | 'active' | 'done' | 'missing'; name: string };

// 所有任务入口都使用调用方指定的存档。进度、奖励和解锁只依赖配置与本次提交的事实。
export function createQuestRules(definitions: GameData) {
  function getQuests(): QuestDef[] {
    return Array.isArray(definitions.quests) ? definitions.quests : [];
  }

  function questById(id: string): QuestDef | null {
    for (const q of getQuests()) if (q && q.id === id) return q;
    return null;
  }

  function isActive(st: GameState | null | undefined, id: string) {
    return !!(st && st.quests && st.quests.active && st.quests.active[id]);
  }

  function progKey(nd: QuestNeed) {
    return nd.kind + ':' + nd.id;
  }

  function questNeeds({ req }: QuestDef): QuestNeed[] {
    if (!req) return [];
    const list: QuestNeed[] = [];
    const n = 'n' in req ? Math.max(1, num(req.n, 1)) : 1;
    if ('fish' in req) list.push({ kind: 'fish', id: req.fish, n });
    // 四种海马独立计数，重复捕获同一种不能代替另一种。
    if ('fishes' in req) {
      for (const id of req.fishes) if (id) list.push({ kind: 'fish', id, n: 1 });
    }
    if ('mat' in req) list.push({ kind: 'mat', id: req.mat, n });
    if ('boss' in req) list.push({ kind: 'boss', id: req.boss, n });
    if ('zone' in req) list.push({ kind: 'zone', id: req.zone, n });
    if ('trust' in req) list.push({ kind: 'trust', id: '', n: Math.max(0, num(req.trust)) });
    return list;
  }

  function needValue(st: GameState, q: QuestDef, nd: QuestNeed) {
    if (nd.kind === 'trust') return trustOf(st);
    const e = isActive(st, q.id) ? st.quests.active[q.id] : null;
    return e && e.prog ? num(e.prog[progKey(nd)], 0) : 0;
  }

  function ensureState(st: GameState | null) {
    if (!st || typeof st !== 'object') return null;

    if (!st.village || typeof st.village !== 'object') st.village = { trust: 0, unlocked: false };
    if (!isFinite(Number(st.village.trust))) st.village.trust = 0;
    else st.village.trust = Number(st.village.trust);
    st.village.unlocked = !!st.village.unlocked;

    if (!st.quests || typeof st.quests !== 'object') st.quests = { active: {}, done: {} };
    if (!st.quests.active || typeof st.quests.active !== 'object') st.quests.active = {};
    if (!st.quests.done || typeof st.quests.done !== 'object') st.quests.done = {};

    if (!st.story || typeof st.story !== 'object') st.story = { chapter: 0, completedChapters: [] };
    if (!Array.isArray(st.story.completedChapters)) st.story.completedChapters = [];
    st.story.chapter = isFinite(Number(st.story.chapter)) ? Math.max(0, Math.round(Number(st.story.chapter))) : 0;

    if (!st.miniGames || typeof st.miniGames !== 'object') st.miniGames = { best: {}, unlocked: {} } as GameState['miniGames'];
    if (!st.miniGames.best || typeof st.miniGames.best !== 'object') st.miniGames.best = {};
    if (!st.miniGames.unlocked || typeof st.miniGames.unlocked !== 'object') st.miniGames.unlocked = {};

    if (!Number.isFinite(st.cash)) st.cash = 0;
    return st;
  }

  /* 进度条目形状固定为 { prog: { 'fish:sardine': 3 } }。旧数据可能是数字，
   * 这里就地归一化，避免读档后出现 undefined 运算。 */
  function activeEntry(st: GameState, id: string) {
    if (!st.quests.active) st.quests.active = {};
    let e = st.quests.active[id] as { prog?: unknown } | undefined;
    if (!e || typeof e !== 'object') e = { prog: {} };
    if (typeof e.prog === 'number') e.prog = { _: e.prog };
    if (!e.prog || typeof e.prog !== 'object') e.prog = {};
    st.quests.active[id] = e as GameState['quests']['active'][string];
    return e as { prog: Record<string, number> };
  }

  function addProgress(st: GameState, q: QuestDef, nd: QuestNeed, inc: number) {
    const e = activeEntry(st, q.id);
    const k = progKey(nd);
    e.prog[k] = num(e.prog[k], 0) + inc;
    return e.prog[k];
  }

  function progressFrom(ctx: QuestCtx) {
    const fish = counts(ctx.fish);
    const zone = counts(ctx.zone);
    // 调用方已明确汇总海域时，不能再把同一批渔获重复折算为海域进度。
    if (ctx.zone == null) {
      for (const [id, n] of fish) {
        const area = definitions.fish[id]?.zone;
        if (area) zone.set(area, (zone.get(area) ?? 0) + n);
      }
    }
    return { fish, zone, mat: counts(ctx.mat), boss: counts(ctx.boss) };
  }

  /* 奖励里的 unlock 字段含义见 FULL_SPEC §2（存档节下的解锁语义）：
   *   'village' → 点亮 S.village.unlocked
   *   'minigame'/'arcade' → 游戏厅开门（S.miniGames.unlocked.arcade）
   *   'drone' → 由 quests.done 派生（DATA.tools.drone.unlock = 'q2'），不另写字段
   * 未知解锁键不猜测落点，只把名字回传，避免污染别的模块的存档区。 */
  function markUnlock(st: GameState, key: string) {
    if (!key) return false;
    if (key === 'village') { st.village.unlocked = true; return true; }
    if (key === 'minigame' || key === 'arcade') {
      st.miniGames.unlocked.arcade = true;
      return true;
    }
    if (key === 'drone') return true;
    return false;
  }

  /* 完成任务：写 done、发奖励、刷新解锁、返回给 checkQuest 的结果条目。
   * 所有写操作都经过 ensureState 之后的 S，调用方传临时 S 也不会炸。 */
  function completeQuest(st: GameState, q: QuestDef, out: CompletedEntry[]) {
    if (!st || !q || !q.id || isDone(st, q.id)) return null;
    st.quests.done[q.id] = true;
    if (st.quests.active) delete st.quests.active[q.id];

    const reward = q.reward || ({ cash: 0, trust: 0 } as QuestDef['reward']);
    if (reward.cash) st.cash = num(st.cash, 0) + num(reward.cash, 0);
    if (reward.trust) st.village.trust = trustOf(st) + num(reward.trust, 0);
    if (q.chapterComplete != null) {
      if (!st.story || typeof st.story !== 'object') st.story = { chapter: 0, completedChapters: [] };
      if (!Array.isArray(st.story.completedChapters)) st.story.completedChapters = [];
      const doneChapter = Math.max(0, Math.round(num(q.chapterComplete, 0)));
      st.story.completedChapters.push(doneChapter);
      st.story.chapter = Math.max(num(st.story.chapter, 0), doneChapter);
    }

    const unlocks: string[] = [];
    if (reward.unlock) {
      for (const key of ([] as string[]).concat(reward.unlock)) {
        markUnlock(st, key);
        unlocks.push(key);
      }
    }
    refreshUnlocks(st);

    const entry: CompletedEntry = {
      id: q.id,
      name: q.name || q.id,
      type: q.type || 'side',
      reward: reward,
      unlocks: unlocks,
    };
    out.push(entry);
    return entry;
  }

  function checkQuest(target: GameState | null, ctx?: QuestCtx): CompletedEntry[] {
    const st = ensureState(target);
    if (!st) return [];
    const out: CompletedEntry[] = [];
    const pending = getQuests()
      .filter(q => q?.id && !isDone(st, q.id))
      .map(q => ({ q, needs: questNeeds(q) }))
      .filter(entry => entry.needs.length > 0);

    // 每次输入只累计一次。首领已被击败的旧档也能在领取任务时补记进度。
    if (ctx) {
      const progress = progressFrom(ctx);
      for (const { q, needs } of pending) {
        for (const need of needs) {
          if (need.kind === 'trust') continue;
          const flag = need.kind === 'boss' && BOSS_FLAGS[need.id];
          const n = progress[need.kind].get(need.id) || (flag && st[flag] > 0 ? 1 : 0);
          if (n > 0) addProgress(st, q, need, n);
        }
      }
    }

    // 一项奖励可能提升信任并达成其他任务。只有新完成的任务才会触发复查。
    let previous: number;
    do {
      previous = out.length;
      for (const { q, needs } of pending) {
        if (!isDone(st, q.id) && needs.every(need => needValue(st, q, need) >= need.n)) {
          completeQuest(st, q, out);
        }
      }
    } while (out.length > previous);
    return out;
  }

  /* 主线任务自动接取：玩家第一次进村之前可能已经打完了 Boss，
   * 若坚持「必须先接任务才算进度」，任务就会永远卡在可接状态。
   * 支线仍保留手动接取（但 checkQuest 对未接取的支线也宽容计数）。 */
  function autoAcceptMain(st: GameState) {
    for (const q of getQuests()) {
      if (!q || !q.id || q.type !== 'main') continue;
      if (isDone(st, q.id) || isActive(st, q.id)) continue;
      activeEntry(st, q.id);
    }
  }

  function acceptQuest(target: GameState, id: string): Acceptance {
    const quest = questById(id);
    if (!quest) return { status: 'missing', name: id };
    const name = quest.name || id;
    const st = ensureState(target)!;
    if (isDone(st, id)) return { status: 'done', name };
    if (isActive(st, id)) return { status: 'active', name };
    activeEntry(st, id);
    refreshUnlocks(st);
    return { status: 'accepted', name };
  }

  return {
    getQuests, questById, isActive, questNeeds, needValue,
    ensureState, refreshUnlocks, checkQuest, acceptQuest, autoAcceptMain,
  };
}

export type QuestRules = ReturnType<typeof createQuestRules>;
