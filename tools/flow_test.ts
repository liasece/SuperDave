/* flow_test.ts — CDP 完整游玩流程测试：
 * 标题屏 → 新游戏 → 跳过对话 → Hub → 潜水（移动/发射）→ 结算 → 回船
 * → 餐厅（做菜判定）→ 打烊结算 → 日终菜单 → 商店 → 睡觉 → 第 2 天。
 * 每一步截图，并且用 check() 对中间状态与关键数值逐项断言：状态机、HUD、
 * 出菜数与夜晚结算后的债务/现金都必须落在真实路径上，任何一步卡住或
 * 数值不对都会让进程以非零码退出，而不是只打日志假装通过。 */
import { GAME_URL, sleep, launchSession } from './cdp.ts';

const s = await launchSession({ profile: '/tmp/dave-cdp-flow', label: 'flow' });
try {
  const ev = s.evQuiet;
  const check = s.check;
  const waitFor = s.waitFor;
  const key = s.key;
  const shot = (name) => s.shot('flow_' + name);
  await s.navigate(GAME_URL);
  await s.ready("!!document.querySelector('.title-screen')", 10000, '标题屏出现');
  // 利息数值取页面内真实表，避免测试把经济常数写死后与调参漂移。
  let DATA_META_INTEREST = 5000;
  {
    const iv = await s.ev("typeof DATA !== 'undefined' && DATA.meta ? DATA.meta.dailyInterest : 5000");
    if (typeof iv === 'number') DATA_META_INTEREST = iv;
  }

  // 1. 标题屏 → 新游戏
  const titleSeen = await ev(`!!document.querySelector('.title-screen')`);
  check('标题屏真实出现', titleSeen === true);
  await ev(`document.querySelector('.title-buttons .btn').click()`);
  await sleep(800);
  await shot('01_dialog');
  const introSeen = await ev(`!!document.querySelector('.dialog-box')`);
  check('新游戏进入 intro 对话', introSeen === true);

  // 2. 连点跳过 intro 对话（每行需 2 击：先完成打字动画再推进）
  for (let i = 0; i < 16; i++) {
    await ev(`document.querySelector('.dialog-box') && document.querySelector('.dialog-box').click()`);
    await sleep(250);
  }
  await waitFor(`Game.state === 'hub' && Game.S && Game.S.day === 1`, 8000);
  const afterIntro = await ev(`Game.state`);
  check('intro 对话结束后进入 Hub（day=1）', afterIntro === 'hub' && await ev(`Game.S.day`) === 1, 'state=' + afterIntro);
  await shot('02_hub');

  // 2b. Hub 导航：走进南埠码头按 E 出海（据点已场景化，不再有 DOM 卡片）。
  // 玩家在南埠码头的交互半径内出生。
  console.log('hub scene:', await ev(`!!(window.HubScene && Game.state === 'hub')`));
  await key('keyDown', 'KeyE', 69); await key('keyUp', 'KeyE', 69);
  await sleep(300);
  const diveState = await waitFor(`Game.state === 'dive'`, 5000);
  check('Hub「出海潜水」进入 dive', diveState === true, 'state=' + await ev(`Game.state`));
  await shot('02b_dive_start');

  // 3. 潜水：向下移动 + 发射鱼叉
  await key('keyDown', 'KeyS', 83);
  await sleep(1500);
  await key('keyUp', 'KeyS', 83);
  for (let i = 0; i < 5; i++) { await key('keyDown', 'Space', 32); await key('keyUp', 'Space', 32); await sleep(250); }
  await sleep(500);
  const hud = await ev(`Diving.hudData`);
  console.log('dive hud:', JSON.stringify(hud));
  check(
    '潜水 HUD 数值真实（深度前进、氧气消耗）',
    !!hud && hud.depth > 0 && hud.oxygen < hud.oxygenMax,
    hud ? ('depth=' + hud.depth + ' oxygen=' + Math.round(hud.oxygen) + '/' + Math.round(hud.oxygenMax)) : 'null',
  );
  await shot('03_dive_mid');

  // 4. 等潜水自然结束（氧气耗尽或超时）——为节省时间直接调 Diving.stop 触发结算
  await ev(`Diving.stop()`);
  await sleep(800);
  const resultsState = await waitFor(`Game.state === 'results'`, 5000);
  check('Diving.stop 后进入 results', resultsState === true, 'state=' + await ev(`Game.state`));
  await shot('04_results');

  // 5. 回船 → 可能进 Boss 对话（第 1 天不会）→ 餐厅
  await ev(`document.querySelector('.modal .btn') && document.querySelector('.modal .btn').click()`);
  await sleep(1200);
  const restaurantState = await waitFor(`Game.state === 'restaurant'`, 5000);
  check('results「回船」后进入 restaurant（第 1 天无 Boss 路由）', restaurantState === true, 'state=' + await ev(`Game.state`));
  await shot('05_restaurant');
  await ev(`document.querySelector('.rc-start').click()`);
  const opened = await waitFor(`Restaurant.debugState.phase === 'open'`, 5000);
  check('餐厅点击营业按钮后进入营业', opened === true, 'phase=' + await ev('Restaurant.debugState.phase'));

  // 6. 餐厅：等客人入座 → 立即按客人订单开工 → 读指针踩金区完成判定
  //    注意：必须先塞冰柜再等入座（塞鱼本身不花时间），且开工要快（客人耐心约 16~30s）
  await ev(`(function(){ var ib = Game.S.icebox; ib.sardine=10; ib.mackerel=10; ib.clownfish=5; ib.squid=5; ib.yellowtail=5; ib.crab=5; ib.lobster=3; ib.octopus=3; ib.anglerfish=3; return 'ok'; })()`);
  // 客人按游戏时钟进店。并发渲染时一帧可能耗时很久，用实际更新推进到入座，
  // 让倒茶和烹饪始终针对同一位客人。订单、座位和耐心仍由营业逻辑产生。
  const waitingSeat = await s.evStrict(`(() => {
    for (let frame = 0; frame < 900; frame++) {
      const c = Restaurant.debugState.customers.find(c => c.state === 'waiting');
      if (c) return { orderRecipe: c.orderRecipe, seat: c.seat, x: c.x, teaNeed: c.teaNeed, teaTimer: c.teaTimer };
      Restaurant.update(1/60);
    }
    throw new Error('营业 15 秒后仍没有客人入座');
  })()`);
  const order = String(waitingSeat.orderRecipe);
  console.log('waiting order index:', order, 'seat:', JSON.stringify(waitingSeat));
  // 等待气泡点击倒茶：无判定占用时点气泡中心（debugState.bubbleY+32，俯视车道行）应完成倒茶且不改金钱，
  // teaServed 只计一次；随后照常开工判定，证明服务动作不干扰做菜主路径。
  if (waitingSeat) {
    const teaBefore = await ev(`Restaurant.debugState.teaServed`);
    await ev(`Restaurant.onClick(${waitingSeat.x}, Restaurant.debugState.bubbleY + 32)`); // 气泡中心行读快照（与显示同源），不再抄旧正面行 444
    await sleep(200);
    const teaAfterState = await ev(`(function(){ var ds = Restaurant.debugState; var c = ds.customers.find(function(x){ return x.seat === ${waitingSeat.seat}; }); return { teaDone: c ? !!c.teaDone : null, teaNeed: c ? !!c.teaNeed : null, served: ds.teaServed, revenue: ds.revenue, tips: ds.tips, badReviews: ds.badReviews }; })()`);
    check(
      '等待气泡点击倒茶完成且不改金钱',
      !!teaAfterState && teaAfterState.teaDone === true && teaAfterState.teaNeed === false &&
        teaAfterState.served === (teaBefore || 0) + 1 && teaAfterState.revenue === 0 && teaAfterState.tips === 0,
      JSON.stringify(teaAfterState),
    );
    await shot('05b_tea');
  }
  if (order >= '0' && order <= '3') {
    await key('keyDown', 'Digit' + (parseInt(order) + 1), 49 + parseInt(order));
    await key('keyUp', 'Digit' + (parseInt(order) + 1), 49 + parseInt(order));
  }
  await sleep(400);
  const cookStarted = await waitFor(`Restaurant.debugState.cook !== null`, 5000);
  check('订单开火成功（cook 非空）', cookStarted === true, 'order=' + order);
  await shot('06_cook_judge');
  // 分开读取和发送按键会把浏览器往返延迟算进判定，快指针在两次调用间可能已离开金区。
  // 在同一游戏帧内观察和按键。游戏仍自行决定得分、段数、客人状态和出菜结果。
  const judged = await s.evStrict(`(() => {
    let presses = 0;
    for (let frame = 0; frame < 720; frame++) {
      const cook = Restaurant.debugState.cook;
      if (!cook) break;
      if (Math.abs(cook.t - cook.zoneCenter) <= .04) {
        for (const type of ['keydown','keyup']) {
          window.dispatchEvent(new KeyboardEvent(type,{ code:'Space',key:' ',cancelable:true }));
        }
        presses++;
      }
      Restaurant.update(1/120);
    }
    return { presses, dishes:Restaurant.debugState.dishes };
  })()`);
  check('两段火候各按一次空格',judged.presses === 2,JSON.stringify(judged));
  const dishesServed = judged.dishes;
  console.log('dishes served:', dishesServed);
  check('至少完成一道菜的判定并出菜', dishesServed >= 1, 'dishes=' + dishesServed);
  await shot('07_cook_done');

  // 清桌闭环：等已吃完的客人离屏让座位变脏，在无判定占用时点击脏盘应只计数并释放座位。
  let dirtySeat: any = null;
  for (let i = 0; i < 60; i++) {
    const snap = await ev(`(function(){ var ds = Restaurant.debugState; var d = ds.seats.find(function(x){ return x.dirty; }); return d ? { seat: d.seat, cook: !!ds.cook, cleaned: ds.tableCleaned, rep: ds.reputation } : null; })()`);
    if (snap && snap.seat != null) { dirtySeat = snap; break; }
    // 等待期间若有新客仍有耐心且无判定，继续用加分判定把流程推到吃完离店，避免空等整晚。
    const extraCook = await ev(`(function(){
      var ds = Restaurant.debugState;
      if (ds.cook) { Restaurant.onClick(640, 444); return 'judge'; }
      var w = ds.customers.find(function(x){ return x.state === 'waiting'; });
      if (w) { Restaurant.onClick(w.x, Restaurant.debugState.bubbleY + 32); Restaurant.onKey({ key: String(w.orderRecipe + 1), preventDefault: function(){} }); return 'cook' + w.orderRecipe; } // 气泡行读快照同上
      return 'idle';
    })()`);
    void extraCook;
    await sleep(500);
  }
  if (dirtySeat) {
    // 判定占用时计时暂停不可被清桌点击绕过；等空闲后立即点击同一座位并验证释放与计数。
    let freeBefore: any = null;
    for (let i = 0; i < 40; i++) {
      const snap = await ev(`(function(){ var ds = Restaurant.debugState; var s = ds.seats[${dirtySeat.seat}]; return { cook: !!ds.cook, dirty: !!s.dirty, busy: !!s.busy, cleaned: ds.tableCleaned, rep: ds.reputation, bad: ds.badReviews }; })()`);
      if (!snap.cook && snap.dirty) { freeBefore = snap; break; }
      if (!snap.dirty) break;
      if (snap.cook) await ev(`Restaurant.onClick(640, 444)`);
      await sleep(400);
    }
    if (freeBefore) {
      /* 座位坐标只读 debugState.seatXs（场景唯一坐标源），不再抄第二份旧表；
       * 点击与读取放在同一次同步求值里：座位释放后生成器最快重试就可能把新客
       * 放进同一座位（busy 重新变真），隔帧采样会把这条合法生产路径误报成未释放。
       * 真正的契约是点击当帧 dirty 清除、座位释放、计数加一且声誉不变。 */
      const seatX = await ev(`Restaurant.debugState.seatXs[${dirtySeat.seat}]`);
      // 清桌落点行读快照盘位行 dirtyPlateY（台面行），不再抄旧前面板行 528。
      const afterClean = await ev(`Restaurant.onClick(${seatX}, Restaurant.debugState.dirtyPlateY + 8); (function(){ var ds = Restaurant.debugState; var s = ds.seats[${dirtySeat.seat}]; return { dirty: !!s.dirty, busy: !!s.busy, cleaned: ds.tableCleaned, rep: ds.reputation, bad: ds.badReviews }; })()`);
      await sleep(300);
      check(
        '吃完离店脏桌可点击清理且不改声誉',
        afterClean && afterClean.dirty === false && afterClean.busy === false &&
          afterClean.cleaned === freeBefore.cleaned + 1 && afterClean.rep === freeBefore.rep && afterClean.bad === freeBefore.bad,
        JSON.stringify({ freeBefore, afterClean }),
      );
      await shot('07b_table_cleaned');
    } else {
      check('吃完离店脏桌可点击清理且不改声誉', false, 'dirty seat expired before free click: ' + JSON.stringify(dirtySeat));
    }
  } else {
    check('吃完离店脏桌可点击清理且不改声誉', false, 'no dirty seat appeared after dishes');
  }

  // 7. 强制打烊（走正常 endNight，保证 nightResult 完整）
  await ev(`Restaurant.forceEnd()`);
  const nightState = await waitFor(`Game.state === 'night'`, 5000);
  const nightResult = await ev(`Restaurant.nightResult`);
  check(
    'forceEnd 后进入 night 且 nightResult 非空',
    nightState === true && !!nightResult && nightResult.dishes >= 1,
    JSON.stringify(nightResult),
  );
  // 面板动画结束后的金额应与存档相同，不能把本晚还款额当成还款前的总债务。
  const showsDebt = await waitFor(`[...document.querySelectorAll('.result-price')].some(el =>
    el.textContent.includes('还款后 ' + Math.max(0, Game.S.debt).toLocaleString('en-US') + '円'))`, 6000);
  const shown = await ev(`[...document.querySelectorAll('.result-price')].map(el => el.textContent)`);
  check('打烊面板显示实际结算后的债务', showsDebt === true, JSON.stringify(shown));
  await shot('08_night_settle');

  // 8. 打烊结算 → 继续。普通夜晚结算后 afterNight 直接进入 Hub，而不是
  // dayEnd；dayEnd 只在商店关闭后出现。先钉死真实落点，避免测试误用
  // `[data-act="shop"]` 这种只存在于 dayEnd 的入口。
  await ev(`document.querySelector('.modal .btn') && document.querySelector('.modal .btn').click()`);
  // onNightDone 先按 70% 冲债务、30% 留零花，再加每日利息 5000。所以第 1 天
  // 只赚 2000 时债务净值是 500000-1400+5000=503600，比初始还高——这是真实
  // 结算口径，不能按「债务必须小于 50 万」断言。精确核对三笔账目是否同时成立。
  const dayEndState = await waitFor(`Game.state === 'hub'`, 5000);
  const afterNight = await ev(`({ day: Game.S.day, cash: Game.S.cash, debt: Game.S.debt, stats: Game.S.stats, night: Restaurant.nightResult })`);
  const nightTotal = afterNight && afterNight.night ? (afterNight.night.revenue + afterNight.night.tips) : -1;
  const expectedDebt = 500000 - Math.round(nightTotal * 0.7 / 100) * 100 + DATA_META_INTEREST;
  check(
    '夜晚结算后回 Hub 且债务与营收按真实口径入账',
    dayEndState === true && !!afterNight && afterNight.stats.totalRevenue === nightTotal &&
      afterNight.cash === (nightTotal - Math.round(nightTotal * 0.7 / 100) * 100) &&
      afterNight.debt === expectedDebt,
    JSON.stringify(afterNight) + ' expectedDebt=' + expectedDebt,
  );
  await shot('09_hub_after_night');

  // 9. 商店：走进据点商店按 E 开柜台面板，在场景面板里买氧气瓶。
  // 据点商店与旧 DOM 商店共用同一结算（hubBuy：扣 prices[cur]、升等级并落盘）。
  await ev(`(function(){ var S = Game.S; })()`);
  const hubShopClicked = await ev(`(function(){
    if (typeof HubScene === 'undefined' || !HubScene.openPanelById) return false;
    Game.goHub();
    return HubScene.openPanelById('shop');
  })()`);
  check('据点商店面板可以打开', hubShopClicked === true);
  await sleep(800);
  await shot('10_shop');
  const shopSeen = await ev(`!!document.querySelector('canvas') && Game.state === 'hub'`);
  check('据点商店打开后仍在 hub 场景内', shopSeen === true);
  // 先记录真实价格并给足现金，再在场景面板里点氧气瓶行购买。
  const buy = await ev(`(function(){
    var S = Game.S;
    S.cash = 100000;
    S.upgrades.tank = 1;
    var price = DATA.upgrades.tank.prices[1];
    return { price: price, before: S.cash, levelBefore: S.upgrades.tank };
  })()`);
  await ev(`HubScene.openPanelById('shop')`);
  await sleep(400);
  // 商店面板有 1 行说明文字，所以第 2 行氧气瓶的逻辑中心是
  // y = 88 + 96 + 1*22 + 1*56 + 24 = 286，x 取面板行中部 640。
  // HubScene.onClick 接收的就是逻辑坐标，所以直接调它等价于真实点击。
  const clicked = await ev(`(function(){
    if (typeof HubScene === 'undefined' || !HubScene.onClick) return 'no-onClick';
    HubScene.onClick(640, 286);
    return 'clicked-tank-row';
  })()`);
  console.log('shop buy click:', clicked);
  const afterBuy = await waitFor(`Game.S.upgrades.tank === 2`, 3000).then(async (ok) => {
    const v = await ev(`({ cash: Game.S.cash, level: Game.S.upgrades.tank })`);
    return ok ? v : v;
  });
  check(
    '商店真实购买：扣价与升级同时发生',
    !!buy && !!afterBuy && afterBuy.level === 2 && afterBuy.cash === 100000 - buy.price,
    JSON.stringify({ buy: buy, afterBuy: afterBuy }).slice(0, 300),
  );
  // 据点商店关面板后回到可走状态（不是旧 dayEnd 浮层），状态仍为 hub。
  await key('keyDown', 'KeyE', 69); await key('keyUp', 'KeyE', 69);
  await sleep(500);
  const dayEndAgain = await ev(`Game.state`);
  check('商店关面板后仍在据点场景', dayEndAgain === 'hub', 'state=' + dayEndAgain);
  // 睡觉牌在据点西头 x=120，玩家买完东西时被传送在商店门口（x=560），
  // 离睡觉牌 440px、远超交互半径，所以「原地按 E」只会重开商店面板。
  // 先点面板外空白关面板，再用 openPanelById('sleep') 把玩家放到牌前
  // 并走它的 goto（等价于走到牌前按 E），最后点完 dayStart 对话。
  const dayBefore = await ev(`Game.S.day`);
  await ev(`HubScene.onClick(30, 30)`);
  await sleep(300);
  await ev(`(function(){
    if (typeof HubScene !== 'undefined' && HubScene.openPanelById) HubScene.openPanelById('sleep');
  })()`);
  await sleep(800);
  console.log('after sleep goto day=', await ev(`Game.S.day`), 'panel=', await ev(`!!(window.HubScene && HubScene.panelOpen)`));
  const dayStartDialogSeen = await waitFor(`!!document.querySelector('.dialog-box')`, 3000);
  check('睡觉后打开 dayStart 对话', dayStartDialogSeen === true);
  // 对话推进监听在外层 wrap 上，点内层 box 也会冒泡触发；
  // 打字机每行需点两次（先显示整句、再下一条），两行共约需 4 次点击。
  let dialogGone = false;
  for (let i = 0; i < 10; i++) {
    const still = await ev(`!!document.querySelector('.dialog-box')`);
    if (!still) { dialogGone = true; break; }
    await ev(`(function(){
      var box = document.querySelector('.dialog-box');
      var wrap = box && box.parentElement;
      if (wrap) wrap.click(); else if (box) box.click();
    })()`);
    await sleep(300);
  }
  await waitFor(`Game.state === 'hub' && !document.querySelector('.dialog-box')`, 8000);
  console.log('dialog closed:', dialogGone, 'dayBefore:', dayBefore);
  const nextDay = await ev(`({ day: Game.S.day, state: Game.state })`);
  // 睡一次应从 dayBefore 恰好 +1（真实 sleepNextDay 只 day++ 一次）。
  // 若大于 +1 说明测试路径重复触发了睡觉牌，按失败报。
  check(
    '睡觉进入下一天并经 dayStart 对话回到 Hub',
    !!nextDay && nextDay.day === dayBefore + 1 && nextDay.state === 'hub',
    JSON.stringify(nextDay) + ' dayBefore=' + dayBefore,
  );

  s.finish('FLOW DONE');
} catch (e) {
  console.error('FAIL', String(e));
  process.exitCode = 1;
} finally {
  await s.close();
}
