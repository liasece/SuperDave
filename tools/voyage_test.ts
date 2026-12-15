/** 从空档开始跑完航季。路线规划只读取礁体和浮标，游泳、拍照、出餐和清桌均走玩法输入。
 * 统计只累计两种玩法实际更新的时间。售罄就打烊，港内操作、读档和转场都不计时。
 */
import assert from 'node:assert/strict';
import { DATA } from '../src/scripts/data/game-data.ts';
import { newVoyage, LEGS, LEG_COUNT, REGIONS, PROJECTS } from '../src/scripts/data/voyages.ts';
import { availableMeals, iceCapacity, specialRecipe } from '../src/scripts/data/market.ts';
import { createDivingGame } from '../src/scripts/features/diving/game.ts';
import { createRestaurantGame } from '../src/scripts/features/restaurant/game.ts';
import { advanceFarmDay } from '../src/scripts/features/farm/day.ts';
import { performTransaction } from '../src/scripts/features/hub/logic/transactions.ts';
import { createSave } from '../src/scripts/platform/save.ts';
import { migrate } from '../src/scripts/data/migrate.ts';
import { nextBossDue, beginDive, settleDive, settleNight } from '../src/scripts/progression/settlement.ts';
import { buildProject, canDive, completed, repay, sellFish } from '../src/scripts/progression/harbour.ts';
import { createQuestRules } from '../src/scripts/progression/quests.ts';
import { randomSequence } from '../src/scripts/support/random.ts';
import type { GameState, NightResult } from '../src/scripts/support/types.ts';

import { navigateReef, serveDinner } from './voyage-player.ts';

const ports = { data: DATA, save: {save() {}}, ui: {toast() {}}, sfx: {play() {}} };
const quests = createQuestRules(DATA);
const {defaultState} = createSave({ startDebt: DATA.meta.startDebt });
function playDive(s: GameState) {
  const {api} = createDivingGame(ports);
  api.start({S: beginDive(s)});
  const time = navigateReef(api,s.voyage!.log.length);
  assert.ok(api.result, '返港后没有生成渔获清单');
  const progress = settleDive(s,api.result,api.workingState);
  if (progress) quests.checkQuest(s,progress);
  return {time,dead:api.result.dead, stops:api.debugState.stops, count:api.result.caught.reduce((a,c)=>a+c.count,0)};
}

function playNight(s: GameState) {
  const {api} = createRestaurantGame(ports);
  api.start(s);
  api.openBusiness();
  const time = serveDinner(api,!!process.env.VOYAGE_RELAXED);
  assert.ok(api.nightResult,'打烊后未生成账单');
  const r=api.nightResult;
  const receipt=settleNight(s,r,DATA.meta);
  assert.equal(receipt.toDebt + receipt.keep,r.tips+r.revenue);
  assert.ok(s.debt>=0 && s.cash>=0);
  return {time, customers:r.reviews, signature:r.signature, sales:r.revenue+r.tips, mask:receipt.voyage?.mask, bonus:receipt.voyage?.bonus};
}

// 这些边界案例单独创建存档。下面的全程试跑不预置任务进度、库存、现金或装备。
function verifyRules() {
  const legacy = defaultState();
  assert.equal(migrate(legacy,defaultState()).voyage, undefined);
  const s = defaultState();
  s.voyage = newVoyage();
  for (const [id,fish] of Object.entries(DATA.fish)) {
    if (fish.boss || fish.seahorse) continue;
    s.icebox = {[id]:1};
    assert.ok(availableMeals(s,DATA).length, '单条鱼不能上桌 ' + id);
    assert.equal(sellFish(s,id,DATA,true),fish.price);
    assert.equal(sellFish(s,id,DATA,true),0);
  }
  const empty: NightResult = {icebox:{},reviews:0,revenue:0,tips:0,dishes:0,perfect:0,angry:0};
  s.voyage.stops=LEGS[0].route.length;
  s.voyage.landed.sardine=5;
  const startCash=s.cash;
  assert.equal(settleNight(s,empty,DATA.meta).voyage?.passed,false);
  assert.equal(s.cash,startCash);
  assert.ok(!canDive(s));
  const tomorrow=migrate(JSON.parse(JSON.stringify(s)),defaultState());
  assert.deepEqual(tomorrow.voyage,s.voyage);
  tomorrow.day++;
  tomorrow.phase='morning';
  tomorrow.debt=200;
  const receipt=settleNight(tomorrow,{...empty,reviews:1,revenue:1000,dishes:1},DATA.meta);
  assert.equal(receipt.voyage?.mask,3);
  assert.equal(receipt.toDebt,200);
  assert.equal(receipt.keep,800);
  assert.equal(receipt.interest,0);
  assert.equal(tomorrow.voyage!.log.length,1);
  assert.equal(completed(tomorrow),false);

  const h=defaultState();
  h.cash=1500000;
  h.voyage=newVoyage([7,7,7]);
  const bossId=nextBossDue(h);
  assert.equal(bossId,'kingcrab');
  const boss=createDivingGame(ports).api;
  boss.start({S:beginDive(h),mode:'boss',bossId});
  boss.endDive();
  assert.ok(boss.result);
  settleDive(h,boss.result,boss.workingState);
  assert.equal(nextBossDue(h),null);
  assert.equal(h.dayDives || 0,0);
  h.day++;
  assert.equal(nextBossDue(h),bossId);
  assert.equal(buildProject(h,'freezer'),0);
  h.voyage=newVoyage(Array(10).fill(7));
  const cap=iceCapacity(h,DATA);
  const cost=buildProject(h,'freezer');
  assert.ok(cost>0);
  assert.equal(buildProject(h,'freezer'),0);
  assert.equal(h.cash,1500000-cost);
  assert.equal(iceCapacity(migrate(JSON.parse(JSON.stringify(h)),defaultState()),DATA),cap+10);
  h.dayDives=2;
  assert.equal(canDive(h),false);
  performTransaction(h,{a:'registerSeahorse',id:'csv_seahorse'},ports);
  assert.deepEqual(h.miniGames.seahorseRegistry.registered,[]);
  h.codex.csv_seahorse={bestStars:2,count:1};
  for (let i=0;i<2;i++) performTransaction(h,{a:'registerSeahorse',id:'csv_seahorse'},ports);
  assert.deepEqual(h.miniGames.seahorseRegistry.registered,['csv_seahorse']);
}

function run() {
  assert.equal(LEGS.length, REGIONS.length*LEG_COUNT);
  for (const l of LEGS) assert.ok(specialRecipe(l.fish,DATA));
  let s=defaultState();
  s.voyage=newVoyage();
  for (const q of DATA.quests) if (q.type==='main') quests.acceptQuest(s,q.id);
  const log: Array<{dive:number; dinner:number; deaths:number; customers:number; fish:number}> = [];
  while (s.voyage && s.voyage.log.length < LEGS.length && s.day<=60) {
    const n=s.voyage.log.length;
    const leg=LEGS[n];
    const dives=[playDive(s)];
    if (canDive(s) && (dives[0].dead || dives[0].stops < leg.route.length)) dives.push(playDive(s));
    const stops=s.voyage.stops;
    const night=playNight(s);
    if (night.bonus) {
      assert.ok(night.customers>0);
      assert.equal(s.voyage.log.length,n+1);
    } else assert.equal(s.voyage.log.length,n);
    const row={ day:s.day, n:n+1, name:leg.name, stops, route:leg.route.length, dives:dives.length,
      deaths:dives.filter(d=>d.dead).length, fish:dives.filter(d=>!d.dead).reduce((a,b)=>a+b.count,0),
      ...night, dive:dives.reduce((a,b)=>a+b.time,0), dinner:night.time, cash:s.cash, debt:s.debt, projects:s.voyage.projects.length };
    log.push(row);
    if (process.env.VOYAGE_LOG) console.log(JSON.stringify(row));
    if (completed(s)) break;
    s=migrate(JSON.parse(JSON.stringify(s)),defaultState());
    s.day++;
    s.dayDives=0;
    s.phase='morning';
    advanceFarmDay(s, DATA);
    for (const id of Object.keys(s.icebox)) sellFish(s,id,DATA,true);
    for (const id of ['carry','harpoon','tank','fins','light']) performTransaction(s,{a:'buy',id},ports);
    if (process.env.VOYAGE_PROJECTS) for (const p of PROJECTS) buildProject(s,p.id);
    if (s.voyage!.log.length===LEGS.length) repay(s);
  }
  const sum=(key:'dive'|'dinner'|'deaths'|'customers'|'fish')=>Math.round(log.reduce((a,b)=>a+b[key],0));
  console.log('航季',s.voyage?.log.length,'天数',log.length,'潜水',sum('dive'),'营业',sum('dinner'),
    '合计秒数',sum('dive')+sum('dinner'),'遇险',sum('deaths'),'结账',sum('customers'),'带回',sum('fish'),'债务',s.debt);
  assert.ok(completed(s),'航季未通关');
  assert.equal(s.miniGames.fishmanCoin,LEGS.length * 100);
  assert.ok(s.village.unlocked && s.village.trust >= 8);
  if (process.env.VOYAGE_PROJECTS) assert.equal(s.voyage!.projects.length,PROJECTS.length);
  assert.ok(sum('dive') + sum('dinner') >= 3600, '完整调查和营业不足一小时');
}

verifyRules();
const oldRandom=Math.random;
try {
  Math.random=randomSequence(Number(process.env.VOYAGE_SEED || 1927));
  run();
} finally { Math.random=oldRandom; }
