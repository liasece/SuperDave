/**
 * panels_test.ts — 逐个打开功能面板，截图确认画面与新图标正常。
 *
 * 与 flow_test.ts 的分工：flow_test 验的是「玩法能不能走完」，这里验的是
 * 「面板画面对不对」。所以每个面板单独开一页、单独截一张图。
 *
 * 面板一律通过 ?autostart=<面板名> 打开，而不是在页面里调 UI2.showXxx：
 * autostart 是 main.js 里的真实入口，boot 时会先建好存档 S 再开面板，
 * 而 Game.S 只有 getter，外部赋值会直接抛错。
 * 据点场景化（2026-12-10）后这些面板是 HubScene 内的 canvas 面板，
 * 不再有 DOM .overlay/按钮，所以可见性改验 HubScene.debugPanel，
 * 研发/强化改点 canvas 行（HubScene.onClick）。
 *
 * 用法：node tools/panels_test.ts
 */
import { GAME_URL, sleep, launchSession } from './cdp.ts';

const s = await launchSession({ profile: '/tmp/dave-panels', label: 'panels' });
try {
  const evalPage = s.ev;
  const errors = s.errors;
  const PANELS = ['weapons', 'amulets', 'materials', 'quests', 'codex'];

  for (const name of PANELS) {
    await s.navigate(GAME_URL + '?autostart=' + name);

    // 等 boot 完成：Game / UI / UI2 / Save 都挂上 window
    let ready = false;
    for (let i = 0; i < 40; i++) {
      ready = await evalPage('!!(window.Game && window.UI && window.UI2 && window.Save)');
      if (ready) break;
      await sleep(150);
    }
    if (!ready) { errors.push(name + ': boot 超时'); s.failed++; continue; }

    // 等据点场景面板开出来（autostart 有 300ms 延迟 + 渲染帧）。
    // 旧 DOM .overlay 已下线；场景面板看 debugPanel 有没有行。
    let visible = false;
    for (let i = 0; i < 30; i++) {
      visible = await evalPage('!!(window.HubScene && HubScene.debugPanel && HubScene.debugPanel.rows.length)');
      if (visible) break;
      await sleep(200);
    }

    // 面板里有没有真的行（图标/条目都画在 canvas 上），只判断状态不够。
    const content = await evalPage(
      '(window.HubScene && HubScene.debugPanel) ? HubScene.debugPanel.rows.length : 0');

    await s.shot('panel_' + name);

    console.log(`panel ${name}: ${visible ? 'visible' : 'NOT visible'}, 内容节点 ${content || 0}`);
    if (!visible || !content) s.failed++;
  }

  /* ---------- 武器库的研发与强化要真的生效 ----------
   * 面板画得出来不代表按钮有用：之前 openWeapons 的回调只处理装备，
   * 研发和强化点下去什么也不发生。这里走真实按钮点击来断言。 */
  await s.navigate(GAME_URL + '?autostart=hub');
  /* 等到 Hub 面板真的开出来再动手。autostart 有 300ms 延迟，
   * 只等 Game.S 就绪就往下走的话，此时 Hub 还没开，随后的 weapons 面板
   * 会和 Hub 叠在一起，选按钮时选中 Hub 里的按钮。 */
  for (let i = 0; i < 40; i++) {
    const hubReady = await evalPage('!!(window.Game && Game.S && Game.state === "hub" && window.HubScene)');
    if (hubReady) break;
    await sleep(150);
  }
  await evalPage('UI2.hideAll()');
  await sleep(200);
  // 先给足材料与现金，再开面板，否则按钮会按空库存置灰。
  // jump 前必须 hideAll：面板同一时刻只保留一个，残留的旧面板会让
  // querySelectorAll 选到上一个面板里的按钮，点下去作用在旧库存上。
  await evalPage(`(function(){ var S = Game.S; S.cash = 100000; S.materials.shell = 10; S.materials.scrap = 30; })()`);
  await evalPage(`UI2.hideAll(); Game.jump('weapons')`);
  await s.waitFor("!!(window.HubScene && HubScene.debugPanel && HubScene.debugPanel.rows && HubScene.debugPanel.rows.length)", 5000);

  // 按真实行表点第一条可用研发行（canvas 面板没有 DOM 按钮）。
  // 行坐标由 debugPanel 的行序推导：面板行起点 y = 88+96+lines*22，行高 56。
  const cashBefore = await evalPage('Game.S.cash');
  await evalPage(`(function(){
    var p = HubScene.debugPanel;
    if (!p) return 'no-panel';
    for (var vi = 0; vi < p.visible.length; vi++) {
      var r = p.visible[vi];
      if (r.action && r.action.a === 'research' && !r.disabled) {
        HubScene.onClick(640, r.y);
        return 'clicked visible row ' + r.i + ' y=' + r.y;
      }
    }
    return 'no-visible-research-row scroll=' + p.scroll;
  })()`);
  await s.waitFor('Object.keys(Game.S.weapons).length >= 2', 5000);
  const researched = await evalPage('Object.keys(Game.S.weapons).length');
  const cashAfter = await evalPage('Game.S.cash');
  const okResearch = cashAfter < cashBefore && researched >= 2;
  console.log(`武器研发: ${okResearch ? 'OK' : 'FAIL'} — 武器数 ${researched}, 现金 ${cashBefore}→${cashAfter}`);
  if (!okResearch) s.failed++;

  await evalPage(`UI2.hideAll(); Game.jump('weapons')`);
  await s.waitFor("!!(window.HubScene && HubScene.debugPanel && HubScene.debugPanel.visible && HubScene.debugPanel.visible.length)", 5000);
  const lvBefore = await evalPage('JSON.stringify(Game.S.weapons)');
  await evalPage(`(function(){
    var p = HubScene.debugPanel;
    if (!p) return 'no-panel';
    for (var vi = 0; vi < p.visible.length; vi++) {
      var r = p.visible[vi];
      if (r.action && r.action.a === 'upgrade' && !r.disabled) {
        HubScene.onClick(640, r.y);
        return 'clicked visible row ' + r.i + ' y=' + r.y;
      }
    }
    return 'no-visible-upgrade-row scroll=' + p.scroll;
    return 'no-upgrade-row';
  })()`);
  await sleep(600);
  const lvAfter = await evalPage('JSON.stringify(Game.S.weapons)');
  const okUpgrade = lvAfter !== lvBefore;
  console.log(`武器强化: ${okUpgrade ? 'OK' : 'FAIL'} — ${lvBefore} → ${lvAfter}`);
  if (!okUpgrade) s.failed++;

  /* ---------- Marinca 卡片册：凑齐一个海域分区发一次奖励 ----------
   * 卡册挂在图鉴顶部，打开图鉴时按 codex 结算：浅海普通鱼种全部捕获过一次
   * 即凑齐该册，奖励进现金并登记 S.cards.claimed；再开图鉴不得二次发放。 */
  await evalPage(`(function(){
    var S = Game.S;
    Object.keys(DATA.fish).forEach(function (id) {
      var f = DATA.fish[id];
      if (f.zone === 'shallow' && !f.boss) S.codex[id] = { count: 1, bestStars: 2 };
    });
  })()`);
  const cardCashBefore = await evalPage('Game.S.cash');
  // 图鉴发奖在据点书屋点「翻看完整图鉴」时结算（opencodex → claimCodexCards），
  // 然后再开 DOM 图鉴。canvas 行只有一条 opencodex。
  await evalPage(`UI2.hideAll && UI2.hideAll(); Game.jump('codex')`);
  await s.waitFor("!!(window.HubScene && HubScene.debugPanel && HubScene.debugPanel.rows && HubScene.debugPanel.rows.length)", 5000);
  await evalPage(`(function(){
    var p = HubScene.debugPanel;
    if (!p) return 'no-panel';
    for (var i = 0; i < p.rows.length; i++) {
      if (p.rows[i].action && p.rows[i].action.a === 'opencodex') {
        var vis = p.visible.filter(function(v){ return v.action && v.action.a === 'opencodex'; })[0];
        if (vis) HubScene.onClick(640, vis.y);
        return 'clicked opencodex row ' + i;
      }
    }
    return 'no-opencodex-row';
  })()`);
  await sleep(500);
  const cardCashAfter = await evalPage('Game.S.cash');
  const cardClaimed = await evalPage('JSON.stringify(Game.S.cards || {})');
  const okCard = cardCashAfter === cardCashBefore + 5000 && cardClaimed.indexOf('shallow') >= 0;
  console.log(`卡册凑齐发奖: ${okCard ? 'OK' : 'FAIL'} — 现金 ${cardCashBefore}→${cardCashAfter}, cards=${cardClaimed}`);
  if (!okCard) s.failed++;

  await evalPage(`UI2.hideAll && UI2.hideAll(); Game.jump('codex')`);
  await sleep(700);
  await evalPage(`(function(){
    var p = HubScene.debugPanel;
    if (!p) return;
    for (var i = 0; i < p.rows.length; i++) {
      if (p.rows[i].action && p.rows[i].action.a === 'opencodex') {
        var vis = p.visible.filter(function(v){ return v.action && v.action.a === 'opencodex'; })[0];
        if (vis) HubScene.onClick(640, vis.y);
        return;
      }
    }
  })()`);
  await sleep(500);
  const cardCashAgain = await evalPage('Game.S.cash');
  const okCardOnce = cardCashAgain === cardCashAfter;
  console.log(`卡册奖励只发一次: ${okCardOnce ? 'OK' : 'FAIL'} — 现金 ${cardCashAfter}→${cardCashAgain}`);
  if (!okCardOnce) s.failed++;

  /* ---------- 护符第三槽：演示口径直接开放 3 槽，第四件必须拒绝 ----------
   * 槽位上限单点登记在 DATA.amuletSlots；面板 slice、标题与禁用条件，
   * 以及 main.js 装备拒绝条件必须四处同口径。走真实面板行点击装备三件，
   * 再点第四件断言 equipped 仍为 3 且面板标题为 3/3。 */
  await evalPage(`(function(){
    var S = Game.S;
    S.amulets = { owned: ['dolphin','sharkfang','ecopouch','goldshell'], equipped: [] };
    UI2.hideAll(); Game.jump('amulets');
  })()`);
  await s.waitFor("!!(window.HubScene && HubScene.debugPanel && HubScene.debugPanel.rows && HubScene.debugPanel.rows.length)", 5000);
  const equipResult = await evalPage(`(function(){
    var p = HubScene.debugPanel;
    if (!p) return { err: 'no-panel' };
    var clicked = [];
    ['dolphin','sharkfang','ecopouch'].forEach(function(id){
      var panel = HubScene.debugPanel;
      if (!panel) return;
      for (var vi = 0; vi < panel.visible.length; vi++) {
        var r = panel.visible[vi];
        if (r.action && r.action.a === 'equip' && r.action.id === id && !r.disabled) {
          HubScene.onClick(640, r.y);
          clicked.push(id);
          break;
        }
      }
    });
    return { clicked: clicked, equipped: Game.S.amulets.equipped.slice(),
      title: HubScene.debugPanel ? String(HubScene.debugPanel.type || '') : '' };
  })()`);
  await sleep(500);
  // 装备成功后面板会重建；重开一次再读行禁用状态，避免读到点击前的旧行快照。
  await evalPage(`UI2.hideAll(); Game.jump('amulets')`);
  await s.waitFor("!!(window.HubScene && HubScene.debugPanel && HubScene.debugPanel.rows && HubScene.debugPanel.rows.length)", 5000);
  const afterEquip = await evalPage(`(function(){
    var p = HubScene.debugPanel;
    var fourthDisabled = null;
    if (p) {
      for (var i = 0; i < p.rows.length; i++) {
        if (p.rows[i].action && p.rows[i].action.a === 'equip' && p.rows[i].action.id === 'goldshell') fourthDisabled = !!p.rows[i].disabled;
      }
    }
    return { equipped: Game.S.amulets.equipped.slice(), fourthDisabled: fourthDisabled,
      slots: DATA.amuletSlots };
  })()`);
  const okThirdSlot = equipResult && equipResult.clicked && equipResult.clicked.length === 3 &&
    afterEquip && afterEquip.equipped.length === 3 && afterEquip.fourthDisabled === true && afterEquip.slots === 3;
  console.log(`护符第三槽: ${okThirdSlot ? 'OK' : 'FAIL'} — ${JSON.stringify({ clicked: equipResult && equipResult.clicked, afterEquip })}`);
  if (!okThirdSlot) s.failed++;

  // 商店交易当场生效。随后关闭面板并退出据点，帧末处理去向时不得重复扣款。
  const purchase = await evalPage(`(() => {
    Game.S.cash = 100000;
    Game.S.upgrades.tank = 1;
    Game.jump('shop');
    const row = HubScene.debugPanel.visible.find(r => r.action?.a === 'buy' && r.action.id === 'tank');
    if (!row || row.disabled) throw Error('找不到可购买的氧气瓶升级');
    const expected = Game.S.cash - DATA.upgrades.tank.prices[1];
    HubScene.onClick(640, row.y);
    const receipt = { expected, cash: Game.S.cash, level: Game.S.upgrades.tank };
    HubScene.onKey({ code: 'Escape' });
    HubScene.onKey({ code: 'Escape' });
    return { ...receipt, left: HubScene.finished };
  })()`);
  await s.waitFor("Game.state === 'hub' && !HubScene.finished", 5000);
  const balance = await evalPage('({ cash: Game.S.cash, level: Game.S.upgrades.tank })');
  s.check('升级在点击时结算一次，离场后余额与等级不变',
    purchase.left && purchase.level === 2 && purchase.cash === purchase.expected &&
    balance.level === 2 && balance.cash === purchase.expected, JSON.stringify({ purchase, balance }));

  s.finish('PANELS DONE');
} catch (e) {
  console.error('FAIL', String(e));
  process.exitCode = 1;
} finally {
  await s.close();
}
