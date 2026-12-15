/** 用真实菜单、营业和结束按钮走一晚。两种菜都有食材，只有一道允许出售。 */
import { GAME_URL, launchSession } from './cdp.ts';
import assert from 'node:assert/strict';

const s = await launchSession({ profile: '/tmp/dave-service', collectConsoleErrors: true });
try {
  const ev = s.evStrict;
  const click = async (selector: string) => {
    const target = 'document.querySelector(' + JSON.stringify(selector) + ')';
    assert.ok(await s.waitFor('!!' + target, 5000), selector);
    await ev(target + '.click()');
  };
  await s.navigate(GAME_URL + '?autostart=hub');
  await s.ready("Game.state === 'hub'", 15000);
  // 固定开局种子，使用实际的移动和捕获操作准备第一道菜。
  assert.deepEqual(await ev('Game.S.icebox'), {});
  const catchOfDay = await ev(`(() => {
    const original = Math.random;
    let seed = 81;
    try {
      Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
      Game.jump('dive',true);
      const box = Game.S.icebox;
      const hasMeal = () => box.sardine >= 2 && box.mackerel >= 1;
      for (let i = 0; i < 1200 && !hasMeal(); i++) {
        if (i % 10 === 0) {
          const {fishList, player, camera} = Diving.debugState;
          const dist = f => Math.hypot(f.x - player.x, f.y - player.y);
          const needed = f => f.id === 'sardine' && (box.sardine || 0) < 2 || f.id === 'mackerel' && !box.mackerel;
          const fish = fishList.filter(f => !f.dead && needed(f)).sort((a,b) => dist(a)-dist(b))[0];
          // 出生点两侧的鱼群会游远，测试也需要游向尚缺的食材。
          Diving.releaseInput();
          if (fish && dist(fish) > 300) {
            if (Math.abs(fish.x - player.x) > 60) Diving.onKey({ code: fish.x > player.x ? 'KeyD' : 'KeyA' });
            if (Math.abs(fish.y - player.y) > 60) Diving.onKey({ code: fish.y > player.y ? 'KeyS' : 'KeyW' });
          }
          if (fish && dist(fish) < 410) Diving.onClick(fish.x - camera.x, fish.y - camera.y);
        }
        Diving.update(1/60);
      }
      return {...box};
    } finally { Math.random = original; }
  })()`);
  assert.ok(catchOfDay.sardine >= 2 && catchOfDay.mackerel >= 1, JSON.stringify(catchOfDay));
  await click('.dive-end-btn');
  assert.ok(await s.waitFor("Game.state === 'results'"));
  await click('.modal .btn');
  await click('.rc-start');
  await ev('for(let i=0;i<600;i++) Restaurant.update(1/60)');
  await click('.rc-recipe.wanted[data-order="nigiri"]');
  assert.deepEqual(await ev('[Game.S.icebox.sardine || 0, Game.S.icebox.mackerel || 0]'),
    [catchOfDay.sardine - 2, catchOfDay.mackerel - 1], '首潜的渔获应可直接用于开店');
  console.log('空冰柜下潜、带回渔获并开工', catchOfDay);

  // 重载场景，单独检查多菜、限量和自动倒茶。
  await s.navigate(GAME_URL + '?autostart=hub&case=menu');
  await s.ready("Game.state === 'hub'", 15000);
  await ev(`Object.assign(Game.S.icebox, {sardine:10,mackerel:5,clownfish:3,squid:3});Game.jump('restaurant', true)`);
  await click('.rc-banner');
  await click('[data-recipe="sashimi"]');
  await click('.mp-cell[data-recipe="sashimi"]');
  await click('[aria-label="关闭菜单"]');
  assert.equal(await ev('Game.S.restaurant.menu.slots.filter(Boolean).length'), 0, '取消应放弃未确认的菜单');
  await click('.rc-tab[aria-label="员工"]');
  await click('.rc-sheet button:not(.rc-exit)');
  assert.ok(await ev('Game.S.restaurant.teaAssistant'));
  await click('.rc-tab[aria-label="装修"]');
  await click('.rc-sheet button:not(.rc-exit):enabled');
  assert.equal(await ev('Game.S.restaurant.counterFinish'), 'teal');
  await click('.rc-banner');
  await click('[data-recipe="sashimi"]');
  await click('[data-recipe="sashimi"]');
  await click('.mp-actions .btn-primary');
  assert.deepEqual(await ev('Game.S.restaurant.menu.slots.filter(Boolean)'), ['sashimi']);
  assert.equal(await ev('Restaurant.debugState.phase'), 'open');
  const orders = await ev(`(() => {
    for (let i=0;i<660;i++) Restaurant.update(1/60);
    return Restaurant.debugState.customers.map(c=>[c.orderRecipe,c.teaDone]);
  })()`);
  assert.deepEqual(orders, [[1,true]], '只准点一份，艾拉应完成倒茶');
  await click('.rc-tab[aria-label="食材"]');
  const before = await ev('Restaurant.debugState.customers[0].patience');
  await s.sleep(350);
  assert.equal(await ev('Restaurant.debugState.customers[0].patience'), before, '查库存应冻结服务时钟');
  await click('.rc-exit');
  await click('.rc-recipe.wanted[data-order="sashimi"]');
  assert.deepEqual(await ev('[Game.S.icebox.clownfish,Game.S.icebox.squid,Game.S.icebox.sardine,Game.S.restaurant.menu.portions.sashimi]'), [2,2,10,0]);
  await click('.rc-close');
  await ev('for(let i=0;i<151;i++) Restaurant.update(1/60)');
  assert.ok(await s.waitFor("Game.state !== 'restaurant'", 5500));
  assert.deepEqual(await ev('[Game.S.icebox.squid,Game.S.restaurant.menu.slots.filter(Boolean).length,Object.keys(Game.S.restaurant.menu.portions).length]'), [2,0,0]);
  // 固定订单和按键时机。只改变是否上茶，用逐桌差额检查一次性奖励和下一晚重置。
  await s.navigate(GAME_URL + '?autostart=restaurant&case=tea');
  await s.ready("Game.state === 'restaurant'", 15000);
  const trial = await ev(`(() => {
    const original = Math.random;
    function run(tea, stars=3, assistant=false) {
      // 两轮使用相同的开局种子。蒸汽独立取样，不应影响客人类型和火候。
      Math.random = () => .48;
      const state = structuredClone(Game.S);
      state.icebox = {sardine: 64, mackerel: 64};
      state.restaurant.teaAssistant = assistant;
      Restaurant.start(state);
      Restaurant.openNow();
      const result = [];
      for (let step=0; step<4800 && result.length<4; step++) {
        const d = Restaurant.debugState;
        if (d.goodReviews>result.length) {
          result.push({count:d.teaPairs, tips:d.tips});
        }
        if (d.cook) {
          const offset = d.cook.segment < stars-1 ? 0 : .07;
          if (Math.abs(d.cook.t - d.cook.zoneCenter + offset)<.012) Restaurant.onKey({key:' '});
        } else {
          for (const seat of d.seats) if (seat.dirty) Restaurant.onClick(seat.x,d.dirtyPlateY);
          const guest = d.customers.find(c=>c.state==='waiting'&&!c.committed);
          if (guest) {
            if (tea) Restaurant.onClick(guest.x,d.bubbleY+32);
            Restaurant.onKey({key:String(guest.orderRecipe+1)});
          }
        }
        Restaurant.update(1/60);
      }
      return result;
    }
    try {
      const served = run(true);
      const startOver = run(false);
      return {served, startOver, oneStar: run(true,1), twoStars: run(false,2,true)};
    } finally { Math.random = original; }
  })()`);
  assert.deepEqual(trial.served.map(x=>x.count), [1,2,3,3], JSON.stringify(trial));
  assert.deepEqual(trial.startOver.map(x=>x.count), [0,0,0,0], JSON.stringify(trial));
  assert.deepEqual(trial.oneStar.map(x=>x.count), [0,0,0,0], '一星料理即使上茶也不计入茶席');
  assert.deepEqual(trial.twoStars.map(x=>x.count), [1,2,3,3], '艾拉上茶后端出二星料理应计入茶席');
  assert.deepEqual(trial.served.map((x,i)=>x.tips-trial.startOver[i].tips), [0,0,600,600], JSON.stringify(trial));
  console.log('SERVICE DONE');
} finally {
  await s.close();
}
s.finish('餐厅经营通过');
