/** 验证结算、读档、输入归属和启动入口。交互用真正的界面，备料和做菜时钟使用测试入口。 */
import assert from 'node:assert/strict';
import { GAME_URL, launchSession } from './cdp.ts';

const s = await launchSession({ profile: '/tmp/dave-lifecycle', label: 'lifecycle', collectConsoleErrors: true });
const ev = s.evStrict;
async function click(selector: string) {
  const element = 'document.querySelector(' + JSON.stringify(selector) + ')';
  await s.ready('!!' + element, 7000, selector);
  await ev(element + '.click()');
}
async function pauseAndLeave() {
  await s.key('keyDown', 'KeyP', 80);
  await s.key('keyUp', 'KeyP', 80);
  await click('.pause-panel .btn-ghost');
}

const serveOne = `(() => {
  for (let i = 0; i < 1800; i++) {
    const d = Restaurant.debugState;
    if (d.goodReviews === 1) return Restaurant.serviceStatus.revenue;
    if (d.cook) {
      if (Math.abs(d.cook.t - d.cook.zoneCenter) < .012) Restaurant.onKey({ key: ' ' });
    } else {
      const guest = d.customers.find(c => c.state === 'waiting' && !c.committed);
      if (guest) Restaurant.onKey({ key: String(guest.orderRecipe + 1) });
    }
    Restaurant.update(1/60);
  }
  throw Error('顾客没有完成付款');
})()`;

try {
  let normal;
  for (const route of ['normal', 'settings', 'pause', 'closing', 'debug']) {
    await s.navigate(GAME_URL + '?autostart=hub&route=' + route);
    await s.ready("Game.state === 'hub'", 15000);
    await ev(`(() => {
      Save.reset();
      Game.S.settings = { sound: false };
      Object.assign(Game.S.icebox, { clownfish: 3, squid: 3 });
      const original = Math.random;
      try {
        Math.random = () => .48;
        Game.jump('restaurant', true);
      } finally { Math.random = original; }
    })()`);
    await click('.rc-banner');
    await click('[data-recipe="sashimi"]');
    await click('.mp-actions .btn-primary');
    const before = await ev('Save.load()');
    const rawSave = await ev('localStorage.getItem(Save.KEY)');
    const revenue = await ev(serveOne);
    assert.ok(revenue > 0);
    assert.equal(await ev('Game.S.icebox.squid'), 2, '营业中应看到本局剩余食材');
    assert.deepEqual(await ev('Save.load()'), before);
    if (route === 'normal' || route === 'closing') await click('.rc-close');
    if (route === 'settings') {
      await click('#pixel-size-toggle');
      await s.ready("!!document.querySelector('#pixel-size-input')", 5000);
      await ev(`Array.from(document.querySelector('#pixel-size-input').closest('.modal').querySelectorAll('button'))
        .find(b => b.textContent.trim() === '2').click()`);
      assert.equal(await ev('localStorage.getItem(Save.KEY)'), rawSave, '设置不得改写进度存档');
      before.settings.pixelSize = 2;
    } else if (route === 'debug') {
      await ev("Game.jump('hub', true)");
    } else if (route === 'normal') {
      await ev('for (let i=0; i<151; i++) Restaurant.update(1/60)');
      await s.ready("Game.state === 'night'", 6000);
    } else {
      await pauseAndLeave();
      await s.ready("Game.state === 'hub'", 6000);
    }
    const saved = await ev('Save.load()');
    if (route === 'normal') {
      assert.equal(saved.stats.totalRevenue, revenue);
      assert.equal(saved.restaurant.goodReviews, 1);
      assert.equal(saved.icebox.squid, 2);
      assert.equal(saved.icebox.clownfish, 2);
      normal = saved;
    }
    assert.deepEqual(saved, route === 'settings' || route === 'debug' ? before : normal, route);
    await s.navigate(GAME_URL + '?reload=' + route);
    await click('.title-buttons button:nth-child(2):enabled');
    for (let i = 0; i < 25 && !(await ev("Game.state === 'hub'")); i++) {
      await ev("document.querySelector('.dialog-box')?.click()");
      await s.sleep(90);
    }
    await s.ready("Game.state === 'hub'", 6000);
    assert.deepEqual(await ev('[Game.S.icebox,Game.S.stats,Game.S.cash,Game.S.debt,Game.S.restaurant.goodReviews]'),
      [saved.icebox, saved.stats, saved.cash, saved.debt, saved.restaurant.goodReviews], '读档后应还原 ' + route);
  }

  const stable = await ev('Save.load()');
  await ev(`(() => {
    const temporary = Save.defaultState();
    temporary.icebox.sardine = 200;
    Diving.start({ S: temporary });
    Diving.endDive();
  })()`);
  await ev('new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
  assert.deepEqual(await ev('Save.load()'), stable, '临时存档的结算不能覆盖当前玩家');
  await ev("Game.goHub()");
  assert.deepEqual(await ev('Game.S.icebox'), stable.icebox);

  await ev("Game.jump('dive'); Game.S.icebox.sardine = 88; Game.setPixelSize(3)");
  assert.deepEqual(await ev('Save.load().icebox'), stable.icebox, '潜水中改显示不应提前提交渔获');
  await ev("Game.jump('hub', true)");
  assert.deepEqual(await ev('Game.S.icebox'), stable.icebox, '调试跳转应丢弃潜水工作状态');
  await ev("Diving.start({ S: Game.S }); Game.S.icebox.sardine = 7");
  await pauseAndLeave();
  await s.ready("Game.state === 'hub'", 6000);
  assert.deepEqual(await ev('[Save.load().icebox.sardine, Save.load().stats.dives]'), [7, stable.stats.dives + 1]);
  await ev("Game.jump('restaurant', true)");
  const pending = await ev('Save.load()');
  await pauseAndLeave();
  assert.deepEqual(await ev('Save.load()'), pending, '尚未开店时回据点不计利息');
  assert.deepEqual(await ev(`(() => {
    Game.S.miniGames.seahorseRegistry.registered = ['csv_seahorse'];
    Minigames.start({ S: Game.S, id: 'seahorse' });
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    return [Game.state, Minigames.debugState.race.mash];
  })()`), ['minigame', 1], '直接启动的场景必须同时拥有输入和画面');
  await ev("Game.goHub()");
  assert.deepEqual(await ev(`(() => {
    const write = Save.save.bind(Save), days = [];
    Save.save = state => { days.push(state.day); write(state); };
    try { Game.jump('sleep'); return days; } finally { Save.save = write; }
  })()`), [2], '跨日只持久化一次');

  await ev("Game.jump('dive'); document.querySelector('#sound-toggle').focus()");
  await s.tapKey('Space', 32);
  assert.deepEqual(await ev('[SFX.enabled, Diving.debugState.harpoons]'), [true, 0], '空格只激活焦点按钮');
  const point = await ev(`(() => {
    const r = document.querySelector('#sound-toggle').getBoundingClientRect();
    return { x: r.left + r.width/2, y: r.top + r.height/2 };
  })()`);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await s.send('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 });
  }
  await s.keyDown('KeyM', 77);
  assert.deepEqual(await ev('[SFX.enabled, Diving.debugState.chartOpen]'), [false, true]);
  await s.tapKey('KeyP', 80);
  assert.equal(await ev('Diving.debugState.chartOpen'), false, '暂停应当释放持续按键');
  await s.keyUp('KeyM', 77);
  await s.tapKey('KeyP', 80);
  await s.tapKey('Space', 32);
  assert.equal(await ev('SFX.enabled'), false, '鼠标点击后空格应回到游戏');

  for (const [entry, next] of [['results', 'boat-night'], ['night', 'hub']]) {
    await s.navigate(GAME_URL + '?autostart=' + entry);
    await s.ready(`Game.state === '${entry}'`, 10000);
    await click('.modal .btn-primary');
    await s.ready(`Game.state === '${next}'`, 10000, '直达结算后仍可继续');
  }
  await s.navigate(GAME_URL + '?autostart=unknown');
  await s.ready("!!document.querySelector('.title-buttons')", 10000, '无效直达参数回到标题');
  assert.deepEqual(s.errors, []);
  console.log('餐厅与潜水离场、显示设置、读档、临时存档、场景激活与跨日保存通过');
} finally {
  await s.close();
}
