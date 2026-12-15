/**
 * chars.ts — 角色聚合入口（兼容 models.ts 既有引用）：实现分拆在 diver.ts（侧身潜水戴夫）与 person.ts（正面站立基型），2026-12-11 拆分以便并行细化。
 */
export { buildDiver } from './diver.ts';
export { buildWalk } from './walk.ts';
export { buildCasualWalk } from './casual.ts'; // 日常便装行走戴夫（2026-12-11 新建，与装备行走版 walk 并存）
export { buildPerson } from './person.ts';
export { buildBack } from './back.ts'; // 俯视背面（陆地农场）：正面骨架转 π，见 back.ts
