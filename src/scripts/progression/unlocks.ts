import type { GameData, GameState } from '../support/types.ts';
import { num } from '../support/values.ts';

type ArcadeProgress = Pick<GameState, 'village' | 'quests'> & { miniGames: Pick<GameState['miniGames'], 'unlocked'> };
export const ARCADE_TRUST = 5;
export const VILLAGE_TRUST = 2;

/* Boss 任务到存档 flag 的映射：checkQuest 在拿不到 ctx 时，用存档里的
 * 击败标记兜底，保证「打赢 Boss → 任务完成」不会因为调用方漏传 ctx 而丢。 */
const flags = {
  kingcrab: 'bossKingcrab',
  megalodon: 'bossMegalodon',
  giantaniso: 'bossGiantAniso',
  greatwhite: 'bossGreatWhite',
  giantsquid: 'bossGiantSquid',
} as const;
export const BOSS_FLAGS: Readonly<Partial<Record<string, typeof flags[keyof typeof flags]>>> = flags;

export function trustOf(state: Pick<GameState, 'village'> | null | undefined) {
  return Math.max(0, Math.round(num(state?.village?.trust)));
}

// 委托和航季里程碑共享开放条件。已开放的村庄不因旧档缺少信任度而关闭。
export function refreshUnlocks(st: GameState | null) {
  if (st?.village && trustOf(st) >= VILLAGE_TRUST) st.village.unlocked = true;
}

export function isDone(state: Pick<GameState, 'quests'> | null | undefined, quest: string) {
  return !!state?.quests?.done?.[quest];
}

// 存档只记录任务进度。所有入口都根据同一条任务配置判断工具能否使用。
export function droneQuestId(data: GameData) {
  return data.tools?.drone?.unlock || 'q2';
}

export function hasDrone(state: Pick<GameState, 'quests'> | null | undefined, data: GameData) {
  return isDone(state, droneQuestId(data));
}

export function arcadeUnlocked(state: ArcadeProgress | null | undefined) {
  return !!state?.miniGames?.unlocked?.arcade || isDone(state, 'q5') || trustOf(state) >= ARCADE_TRUST;
}
