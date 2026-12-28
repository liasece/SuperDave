/** 直接通过玩法入口验证隔离、存档归属和结算。此套件不加载 Vue、画布和模型。 */
import assert from 'node:assert/strict';
import { createSceneHost } from '../src/scripts/runtime/scene-host.ts';
import { beginDive, settleDive, settleNight } from '../src/scripts/progression/settlement.ts';
import { createQuestRules } from '../src/scripts/progression/quests.ts';
import { migrate } from '../src/scripts/data/migrate.ts';
import { harbourView, sellFish } from '../src/scripts/progression/harbour.ts';
import { DATA } from '../src/scripts/data/game-data.ts';
import { createSave } from '../src/scripts/platform/save.ts';
import { createDivingRenderer } from '../src/scripts/features/diving/view/renderer.ts';
import { createDivingGame } from '../src/scripts/features/diving/game.ts';
import { advanceFarmDay, farmDayMessage } from '../src/scripts/features/farm/day.ts';
import { createFarmGame } from '../src/scripts/features/farm/game.ts';
import { createHubGame } from '../src/scripts/features/hub/game.ts';
import { createMinigamesGame } from '../src/scripts/features/minigames/game.ts';
import { createRestaurantGame } from '../src/scripts/features/restaurant/game.ts';
import { createVillageGame } from '../src/scripts/features/village/game.ts';
import { claimCodexCards } from '../src/scripts/progression/codex.ts';
import { arcadeUnlocked, hasDrone } from '../src/scripts/progression/unlocks.ts';
import type { GamePorts } from '../src/scripts/support/ports.ts';

const { defaultState } = createSave({ startDebt: DATA.meta.startDebt });
let current = defaultState();
const ports: GamePorts = {
  data: DATA,
  getState: () => current,
  save: { save() {} },
  sfx: { play() {} },
  ui: { toast() {} },
};

{
  // 不加载任何场景实例也能接任务、累计进度和发奖。
  const tasks = createQuestRules(DATA);
  const state = defaultState();
  const another = defaultState();
  assert.equal(tasks.acceptQuest(state, 'q1').status, 'accepted');
  assert.equal(tasks.acceptQuest(state, 'q1').status, 'active');
  const progress = { fish: { sardine: 5 } };
  tasks.checkQuest(state, progress);
  assert.equal(state.quests.active.q1.prog?.['fish:sardine'], 5);
  const done = tasks.checkQuest(state, progress);
  assert.ok(done.some(entry => entry.id === 'q1'));
  const cash = state.cash;
  assert.equal(tasks.acceptQuest(state, 'q1').status, 'done');
  assert.equal(tasks.checkQuest(state, progress).length, 0);
  assert.equal(state.cash, cash);
  assert.deepEqual(another, defaultState());
  const fresh = defaultState();
  const flags = tasks.checkQuest(fresh, {
    fish: ['sardine', { id: 'sardine', count: 2 }],
    mat: { id: 'shell', n: 5 },
    zone: [{ zone: 'deep' }],
  });
  assert.deepEqual(flags.map(entry => entry.id), ['q3', 'q4']);
  assert.equal(fresh.quests.active.q1.prog?.['fish:sardine'], 3, '奖励引发的信任度复查不能重复累计渔获');
  fresh.village.trust = 4;
  const unlocked = tasks.checkQuest(fresh, { fish: ['csv_seahorse', 'dwarf_seahorse', 'lined_seahorse', 'p_seahorse'] });
  assert.deepEqual(unlocked.map(entry => entry.id), ['q7', 'q5']);
  assert.ok(fresh.miniGames.unlocked.arcade);
}

{
  const progress = defaultState();
  progress.icebox.sardine = 2;
  progress.codex.sardine = { count: 2, bestStars: 1 };
  const before = structuredClone(progress);
  const draft = beginDive(progress);
  const { api, dive } = createDivingGame(ports);
  api.start({ S: draft });
  draft.icebox.sardine++;
  draft.codex.sardine.count++;
  dive.caught.sardine = 1;
  assert.deepEqual(progress, before, '工作状态必须隔离嵌套库存与图鉴');
  dive.player.anim.deadT = .1;
  api.leaveDive();
  assert.equal(api.result?.dead, true, '死亡动画中回据点仍按死亡结算');
  assert.equal(settleDive(progress, api.result!, api.workingState), null);
  assert.equal(progress.icebox.sardine, 2);
  assert.equal(progress.stats.dives, 1);
}

{
  // 同一场景可以在旧帧收尾之前重新进入。只允许新一局的结束回调生效一次。
  const calls: string[] = [];
  const stage = (name: string) => ({
    scene: {
      finished: false,
      start() { calls.push(name + ':start'); this.finished = false; },
      stop() { calls.push(name + ':stop'); },
      releaseInput() { calls.push(name + ':release'); },
      onKey() { calls.push(name + ':key'); },
      onClick() {},
      update() { this.finished = true; },
      render() { calls.push(name + ':render'); },
    },
    complete() { calls.push(name + ':complete'); },
  });
  const host = createSceneHost({
    hub: stage('hub'), dive: stage('dive'), restaurant: stage('restaurant'), 'boat-night': stage('boat'),
    village: stage('village'), farm: stage('farm'), minigame: stage('mini'),
  }, { releaseScene() {}, clearUi() {}, syncDebugNav() {}, showPaused() {} });
  const args = { S: defaultState() };
  host.enter('hub', args);
  host.controls()?.onKey({ code: 'Space' });
  const stale = host.runFrame({} as CanvasRenderingContext2D, .01);
  assert.equal(host.controls(), null);
  host.enter('hub', args);
  stale?.();
  const complete = host.runFrame({} as CanvasRenderingContext2D, .01);
  complete?.();
  complete?.();
  host.show('results');
  assert.equal(host.controls(), null);
  assert.deepEqual(calls, ['hub:start', 'hub:key', 'hub:render', 'hub:release', 'hub:stop',
    'hub:start', 'hub:render', 'hub:complete', 'hub:release', 'hub:stop']);
}

{
  const first = createDivingGame(ports).api;
  const second = createDivingGame(ports).api;
  first.start({ S: defaultState() });
  second.start({ S: defaultState() });
  const player = second.debugState.player;
  assert.ok(player);
  const origin = player.x;
  first.onKey({ code: 'KeyD' });
  for (let i = 0; i < 12; i++) first.update(1 / 60);
  const moved = first.debugState.player;
  assert.ok(moved && moved.x > origin);
  assert.equal(second.debugState.player?.x, origin);
  first.stop();
  assert.equal(second.finished, false);
}

{
  // 只替换外设，运行完整的震动绘制和下一步开箱逻辑。暂停重绘不能消耗玩法随机数。
  const context = new Proxy({ measureText: () => ({ width: 1 }) }, {
    get(target, key) { return Reflect.get(target, key) ?? (() => ({ addColorStop() {} })); },
  }) as unknown as CanvasRenderingContext2D;
  const drawing = {
    actors: { frame: () => null, drawPlaceholder() {} },
    model: { modelFrame: () => null, modelHas: () => false },
  } as unknown as Parameters<typeof createDivingRenderer>[2];
  function openChest(seed: number, renders: number) {
    const old = Math.random;
    try {
      Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
      const state = defaultState();
      const { api, dive, queries } = createDivingGame(ports);
      api.start({ S: state });
      const render = createDivingRenderer(dive, queries, drawing);
      dive.shakeT = .3;
      dive.player.x = dive.chests[0].x;
      dive.player.y = dive.chests[0].y;
      const prior = seed;
      for (let i = 0; i < renders; i++) render(context);
      assert.equal(seed, prior, '绘制改变了玩法的随机序列');
      api.update(1/60);
      assert.ok(dive.chests[0].opened);
      return { cash: dive.diveCash, state, oxygen: dive.player.oxygen };
    } finally {
      Math.random = old;
    }
  }
  for (let seed = 1; seed <= 16; seed++) {
    const outcome = openChest(seed, 0);
    for (const frames of [1, 2]) assert.deepEqual(openChest(seed, frames), outcome, '开箱结果受重绘影响');
  }
}

{
  const state = defaultState();
  state.day = 2;
  state.farm.plots.push({ crop: 'kelp2', stage: 0, plantedDay: 1 });
  assert.equal(advanceFarmDay(state, DATA).grown, 1);
  assert.equal(state.farm.plots[0]?.stage, 1);
  const snapshot = structuredClone(state);
  const duplicate = advanceFarmDay(state, DATA);
  assert.equal(duplicate.grown, 0);
  assert.equal(farmDayMessage(duplicate), '');
  assert.deepEqual(state, snapshot, '同一天重新执行不能重复生长');
  state.day++;
  assert.equal(advanceFarmDay(state, DATA).matured, 1);
  assert.equal(state.farm.plots[0]?.stage, 2);
}

{
  const farm = createFarmGame(ports).api;
  const previous = current;
  farm.start();
  farm.update(1 / 60);
  farm.stop();
  const snapshot = structuredClone(previous);
  current = defaultState();
  current.day = 8;
  assert.equal(farm.advanceDay().day, current.day);
  assert.deepEqual(previous, snapshot, '离场后跨日不能推进上一个存档');
  farm.start();
  assert.equal(farm.finished, false);
  farm.stop();
}

{
  let greetings = 0;
  const village = createVillageGame({ ...ports, ui: { ...ports.ui, dialog() { greetings++; } } }).api;
  const visiting = defaultState();
  village.start({ S: visiting });
  const state = defaultState();
  const progress = { fish: { sardine: 10 }, boss: { kingcrab: 1 } };
  const completed = village.checkQuest(state, progress);
  assert.ok(completed.some((q) => q.id === 'q1'));
  assert.ok(hasDrone(state, DATA));
  assert.equal(hasDrone(visiting, DATA), false);
  assert.deepEqual(village.debugState.visitCompleted, []);
  const cash = state.cash;
  village.checkQuest(state, progress);
  assert.equal(state.cash, cash, '再次检查已完成任务不能重复发钱');
  state.village.trust = 5;
  assert.ok(arcadeUnlocked(state));
  village.stop();
  village.start({ S: visiting });
  assert.equal(greetings, 1);
  village.stop();
  village.start({ S: defaultState() });
  assert.equal(greetings, 2, '不同存档的欢迎对话不能相互影响');
  village.stop();
}

{
  const actions: string[] = [];
  const hub = createHubGame(ports, (action) => actions.push(action.a)).api;
  current.cash = 100000;
  hub.start();
  hub.openPanelById('amulets');
  assert.ok(hub.debugPanel?.rows.every((row) => row.disabled && !row.action));
  hub.openPanelById('shop');
  hub.onKey({ code: 'Digit1' });
  hub.onKey({ code: 'Escape' });
  hub.onKey({ code: 'Escape' });
  assert.equal(hub.finished, true);
  assert.deepEqual(actions, []);
  assert.equal(current.cash, 100000 - DATA.upgrades[Object.keys(DATA.upgrades)[0]].prices[1]);
  assert.equal(hub.result, null);
}

{
  const games = createMinigamesGame(ports).api;
  for (const { id, control } of DATA.minigames) {
    const state = defaultState();
    state.miniGames.seahorseRegistry.registered = ['csv_seahorse'];
    games.start({ S: state, id });
    assert.equal(games.finished, false, id);
    const before = games.debugState;
    assert.equal(before.control, control);
    assert.equal(!!before.player, control === 'jump');
    assert.equal(!!before.cards, control === 'flip');
    assert.equal(!!before.race, control === 'mash');
    games.onKey({ code: 'Space' });
    games.onKeyUp({ code: 'Space' });
    games.onClick(150, 200);
    games.update(1 / 60);
    if (control === 'jump') assert.ok((games.debugState.player?.vy ?? 0) < 0);
    if (control === 'mash') assert.equal(games.debugState.race?.mash, 1);
    games.stop();
    assert.equal(games.result?.id, id);
  }
}

{
  const games = createMinigamesGame(ports).api;
  const state = defaultState();
  games.start({ S: state, id: 'cards' });
  const first = games.debugState.cards![0];
  const second = games.debugState.cards!.find(card => card.icon !== first.icon)!;
  games.onClick(first.x + 3, first.y + 3);
  games.onClick(second.x + 3, second.y + 3);
  const flipped = () => games.debugState.cards!.filter(card => card.flipped).length;
  games.update(0);
  assert.equal(flipped(), 2, '暂停不能让翻牌计时前进');
  games.update(.97);
  assert.equal(flipped(), 2);
  games.update(.02);
  assert.equal(flipped(), 0, '等待结束后应翻回两张牌');
  games.stop();
  games.start({ S: state, id: 'cards' });
  games.update(1);
  assert.equal(flipped(), 0);
  games.stop();
}

{
  const games = createMinigamesGame(ports).api;
  const state = defaultState();
  state.miniGames.seahorseRegistry.registered = ['csv_seahorse'];
  games.start({ S: state, id: 'seahorse' });
  games.onKey({ code: 'Space' });
  assert.equal(games.debugState.race?.mash, 1);
  games.stop();
  assert.equal(state.miniGames.seahorseRegistry.bonusGranted, false);
  games.start({ S: state, id: 'seahorse' });
  assert.equal(games.debugState.race?.mash, 0);
}

{
  const state = defaultState();
  state.icebox.sardine = 5;
  const restaurant = createRestaurantGame(ports).api;
  restaurant.start(state);
  restaurant.openBusiness();
  restaurant.workingState!.icebox.sardine--;
  restaurant.forceEnd();
  const result = restaurant.nightResult;
  assert.ok(result);
  assert.equal(state.icebox.sardine, 5);
  restaurant.forceEnd();
  assert.equal(restaurant.nightResult, result, '熄灯期间再次打烊不能再次生成结算');
  assert.equal(restaurant.finished, false, '重复关闭不能跳过熄灯动画');
  settleNight(state, result, DATA.meta);
  assert.equal(state.icebox.sardine, 4);
}

{
  const restaurant = createRestaurantGame(ports).api;
  restaurant.start(defaultState());
  restaurant.openBusiness();
  restaurant.update(1 / 60);
  restaurant.stop();
  assert.equal(restaurant.nightResult, null, '离场不能触发打烊结算');
  restaurant.start(defaultState());
  assert.equal(restaurant.phase, 'pending');
  assert.equal(restaurant.finished, false);
}

{
  const state = defaultState();
  for (const [id, def] of Object.entries(DATA.fish)) {
    if (def.zone === 'shallow') state.codex[id] = { count: 1, bestStars: 1 };
  }
  assert.equal(claimCodexCards(state, DATA.fish).length, 1);
  const cash = state.cash;
  assert.ok(cash > 0);
  assert.equal(claimCodexCards(state, DATA.fish).length, 0);
  assert.equal(state.cash, cash);
}

{
  // 旧档保留其他有效字段，即使冰柜受损或统计项缺失也能继续下潜、卖鱼和结算。
  const old = JSON.parse('{"day":3,"upgrades":{"tank":2},"stats":{"bestNight":500},"icebox":null,"cash":"30"}');
  const state = migrate(old, defaultState());
  assert.deepEqual(harbourView(state, DATA).stock, []);
  const draft = beginDive(state);
  draft.icebox.sardine = 1;
  const { api } = createDivingGame(ports);
  api.start({ S: draft });
  api.leaveDive();
  settleDive(state, api.result!, draft);
  sellFish(state, 'sardine', DATA, false);
  assert.equal(state.cash, 30 + DATA.fish.sardine.price);
  assert.equal(state.stats.dives, 1);
  assert.equal(state.stats.bestNight, 500);
  assert.equal(state.upgrades.tank, 2);
}

{
  const state = defaultState();
  state.farm.ponds[0].fish.sardine = { eggs: 0, adults: 2, stars: [2, 2] };
  assert.equal(advanceFarmDay(state, DATA).bred, 1);
  state.day++;
  assert.equal(advanceFarmDay(state, DATA).hatched, 1);
  assert.deepEqual(state.farm.ponds[0].fish.sardine.stars, [2, 2, 3], '繁殖星级应保留至孵化');
}

{
  // 同一帧多发弹丸命中同一个目标，也只能登记一次。
  const state = defaultState();
  const { api, dive } = createDivingGame(ports);
  api.start({ S: state });
  const fish = dive.fishes[0];
  Object.assign(fish, { x: dive.player.x, y: dive.player.y, hp: 1, id: 'sardine' });
  dive.fishes = [fish];
  dive.spawnCooldown = 1;
  api.onClick(680, 200);
  dive.harpoons.push({ ...dive.harpoons[0] });
  api.update(1 / 120);
  assert.equal(state.icebox.sardine, 1);
  assert.equal(state.stats.totalCaught, 1);
}

{
  const state = defaultState();
  const messages: string[] = [];
  const { api, dive } = createDivingGame({ ...ports, ui: { toast(msg) { messages.push(msg); } } });
  state.icebox.sardine = DATA.meta.iceboxCap;
  api.start({ S: state });
  const fish = dive.fishes[0];
  Object.assign(fish, { x: dive.player.x, y: dive.player.y, asleep: true, sleepT: .1 });
  for (let i = 0; i < 12; i++) api.update(1 / 60);
  assert.equal(messages.filter(m => m.includes('冰柜已满')).length, 1, '满仓时接近同一目标只提示一次');
  assert.equal(fish.asleep, false, '放生后仍应醒来');
}

{
  const state = defaultState();
  state.quests.done.q2 = true;
  const { api, dive } = createDivingGame(ports);
  api.start({ S: state });
  api.useTool('drone');
  api.onKey({ code: 'Space' });
  api.onKeyUp({ code: 'Space' });
  assert.equal(dive.harpoons.length, 0, '使用无人机不会同时开火');
  dive.dronePos.t = .5;
  const fish = dive.fishes[0];
  Object.assign(fish, { x: dive.dronePos.x, y: dive.dronePos.y, id: 'sardine' });
  dive.fishes = [fish];
  dive.spawnCooldown = 1;
  api.update(1 / 60);
  assert.equal(state.codex.sardine?.bestStars, 3, '短按也能触发无人机');
}

{
  const { round, api } = createMinigamesGame(ports);
  api.start({ S: defaultState(), id: 'space' });
  const game = round.play?.state;
  assert.ok(game?.control === 'shoot');
  game.enemies.push({ x: game.px, y: game.py - 30, vy: 0, species: 'sardine' });
  api.onKey({ code: 'Space' });
  api.onKey({ code: 'Space' });
  api.update(1 / 60);
  assert.equal(round.score, 20, '同一目标不能重复得分');
}

{
  const state = defaultState();
  const { shop, api } = createRestaurantGame(ports);
  api.start(state);
  api.openBusiness();
  shop.night.reputation = 1;
  for (const seat of [0, 1]) {
    shop.night.seatDirty[seat] = true;
    shop.night.dirtyTimer[seat] = .01;
  }
  api.update(.02);
  assert.equal(api.nightResult?.badReviews, 1);
  assert.equal(api.debugState.badReviews, api.nightResult.badReviews, '打烊后同帧剩余超时不能改变结算');
}

console.log('六个玩法的独立运行、跨存档隔离和重复结算检查通过。');
