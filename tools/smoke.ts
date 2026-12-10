/**
 * smoke.ts — Node 冒烟测试：直接导入 TypeScript 模块验证接线。
 *
 * 旧 smoke 靠拼接多个全局脚本加 stub DOM 跑主控；新链路已经是
 * 工厂注入的模块，所以这里用真实 DATA/Save/Sfx 组装最小 SceneDeps，
 * 再创建 Diving 工厂跑初始帧与 Boss 模式。浏览器套件负责完整玩法
 * 路径，这里只负责在不开浏览器的环境下先拦住导入期与数据完整性错误。
 */
import { DATA } from '../src/scripts/data/game-data.ts';
import { createSave } from '../src/scripts/data/save.ts';
import { createSfx } from '../src/scripts/data/sfx.ts';
import { createDiving } from '../src/scripts/scenes/diving.ts';
import type { SceneDeps } from '../src/scripts/support/ports.ts';

// 最小 localStorage 垫片：Save 只用 get/set/remove 三件套。
const store = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage;

// Diving 启动时会绑定 window 监听并查找画布元素；逻辑帧推进不渲染，
// 所以这里用最小垫片满足这些依赖，而不是伪造完整画面环境。
const fakeCanvas = {
  width: 1280, height: 720,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  getContext: () => null,
  style: {},
};
(globalThis as unknown as { window: unknown }).window = {
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  innerWidth: 1280, innerHeight: 720,
};
(globalThis as unknown as { document: unknown }).document = {
  getElementById: () => fakeCanvas,
  createElement: () => fakeCanvas,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
};

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? 'OK' : 'FAIL'} ${label}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
}

// ---- 数据完整性 ----
const fishIds = Object.keys(DATA.fish);
let badFish = '';
for (const id of fishIds) {
  const f = DATA.fish[id];
  if (!f.name || !f.price || !f.zone || !f.rarity) badFish = id;
  if (!['swim', 'hover', 'dash'].includes(f.behavior)) badFish = id;
  if (!DATA.zones.some((z) => z.id === f.zone)) badFish = id;
}
check('DATA 鱼表完整', !badFish && fishIds.length > 0, `${fishIds.length} 种鱼${badFish ? '，首个坏条目 ' + badFish : ''}`);

let badRecipe = '';
for (const r of DATA.recipes) {
  for (const c of r.fishCost) if (!DATA.fish[c.id]) badRecipe = `${r.id}:${c.id}`;
}
check('DATA 菜谱引用完整', !badRecipe, badRecipe);

let badUpgrade = '';
for (const [k, u] of Object.entries(DATA.upgrades)) {
  if (!Array.isArray(u.prices) || u.prices.length !== u.max) badUpgrade = k;
}
check('DATA 升级线价格表完整', !badUpgrade, badUpgrade);
check('DATA 入口债务', DATA.meta.startDebt === 500000, String(DATA.meta.startDebt));

// ---- Save 往返与旧键 ----
const save = createSave({ startDebt: DATA.meta.startDebt });
const state = save.defaultState();
save.save(state);
const back = save.load();
check('Save 往返', !!back && back.debt === 500000 && back.day === 1);

save.reset();
globalThis.localStorage.setItem('dave_demo_save_v1', JSON.stringify({ version: 1, day: 7, debt: 123, upgrades: { harpoon: 1 } }));
const legacy = save.load();
save.reset();
check('Save 读旧键', !!legacy && legacy.day === 7);
check('Save reset 清旧键', globalThis.localStorage.getItem('dave_demo_save_v1') == null);
save.save(state);

// ---- Diving 工厂接线（无渲染，只推进逻辑帧） ----
const deps: SceneDeps = {
  data: DATA,
  save,
  sfx: createSfx(),
  actors: {
    KEYS: {},
    frame: () => null,
    draw: () => false,
    drawCharacter: () => false,
    drawIcon: () => false,
    portraitKeyForName: () => null,
    portraitUrl: () => null,
    drawPlaceholder: () => undefined,
  },
  ui: { toast: () => undefined },
  model: {
    modelFrame: () => null,
    modelHas: () => false,
    drawPixelated: () => false,
  },
  getState: () => state,
};

try {
  const diving = createDiving(deps);
  check('Diving 工厂创建', typeof diving.start === 'function' && typeof diving.update === 'function');
  diving.start({ S: state, mode: 'normal' });
  for (let i = 0; i < 120; i++) diving.update(1 / 60);
  const hud = diving.hudData;
  check('Diving 普通模式推进 120 帧', !!hud && hud.depth >= 0, hud ? `depth=${hud.depth} oxygen=${Math.round(hud.oxygen)}` : 'hud=null');
} catch (e) {
  check('Diving 普通模式推进', false, e instanceof Error ? e.message : String(e));
}

try {
  const bossDive = createDiving(deps);
  bossDive.start({ S: state, mode: 'boss', bossId: 'kingcrab' });
  for (let i = 0; i < 60 * 10; i++) bossDive.update(1 / 60);
  const dbg = bossDive.debugState;
  check('Diving Boss 模式推进', dbg.mode === 'boss' && dbg.bossId === 'kingcrab', `mode=${dbg.mode} bossId=${dbg.bossId}`);
} catch (e) {
  check('Diving Boss 模式推进', false, e instanceof Error ? e.message : String(e));
}

if (failures > 0) {
  console.log(`SMOKE FAILURES: ${failures}`);
  process.exitCode = 1;
} else {
  console.log('SMOKE DONE');
}
