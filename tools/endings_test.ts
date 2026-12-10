/**
 * endings_test.ts — 结局、Boss 排程与存档迁移的定向断言。
 *
 * 对应 docs/status-report-2026-12-10.html §7.5 的 P1 测试缺口。此前验收
 * 只证明玩家能进入各系统，没有任何脚本证明：
 *   1. 债务在夜晚结算后归零时真的显示胜利结局；
 *   2. 第 10 天仍有债务时真的显示失败结局；
 *   3. afterResults 会按天数与击败旗标把玩家送往对应 Boss；
 *   4. migrate() 能把 v1 图鉴和缺失字段逐项升级，且真实「继续游戏」入口生效。
 *
 * 夜晚不等待 90 秒：脚本按照 flow_test 已验证的方法先塞入冰柜食材，再用
 * Restaurant.forceEnd() 走真实 endNight()。随后点击真实结算按钮，让
 * main.js 的 onNightDone/afterNight 作出判定，避免直接调用 showEnding
 * 冒充胜负逻辑。Boss 路由通过真实「回船」结果按钮进入 afterResults。
 * migrate 则通过 localStorage 中的 v1 存档和标题屏「继续游戏」按钮驱动。
 *
 * 用法：node tools/endings_test.ts
 */
import { GAME_URL, sleep, launchSession } from './cdp.ts';

const s = await launchSession({ port: 9337, profile: '/tmp/dave-endings', label: 'endings', collectConsoleErrors: true, ignoreErrorPattern: /Script error|message handler/ });
try {
  const evalPage = s.evStrict;
  const check = s.check;
  const waitFor = s.waitFor;
  const send = s.send;
  await s.navigate(GAME_URL + '?autostart=hub');
  await s.waitFor(`!!(window.Game && Game.S && Game.state === 'hub')`, 8000);

async function clickDialogThrough(maxClicks = 30) {
  for (let i = 0; i < maxClicks; i++) {
    const clicked = await evalPage(`(function(){
      var box = document.querySelector('.dialog-box');
      if (!box || box.offsetParent === null) return false;
      box.click();
      return true;
    })()`);
    if (!clicked) break;
    await sleep(120);
  }
}

async function runNightAndSettle() {
  await evalPage(`(function(){
    var S = Game.S;
    S.icebox.sardine = Math.max(S.icebox.sardine || 0, 10);
    S.icebox.mackerel = Math.max(S.icebox.mackerel || 0, 10);
    S.icebox.clownfish = Math.max(S.icebox.clownfish || 0, 5);
  })()`);

  await evalPage(`Restaurant.start(Game.S)`);
  // Game.jump('restaurant') 会复用同一入口；直接 start 可避免 Hub 浮层残留时
  // 游戏状态停在 Hub 而不是 restaurant（测试中此前实测过该路径）。
  await evalPage(`(function(){
    if (Game.state !== 'restaurant') Game.jump('restaurant');
  })()`);
  await waitFor(`Game.state === 'restaurant' && !!window.Restaurant`, 5000);
  // start 入场是 pending：先经调试直达口进营业，再走真实 forceEnd 收摊。
  await evalPage(`Restaurant.openNow()`);
  await evalPage(`Restaurant.forceEnd()`);
  await waitFor(`Game.state === 'night' && !!document.querySelector('.modal .btn')`, 5000);

  const settle = await evalPage(`(function(){
    var before = { day: Game.S.day, cash: Game.S.cash, debt: Game.S.debt };
    var btns = Array.prototype.slice.call(document.querySelectorAll('.modal .btn'));
    var btn = btns.find(function (b) { return b.textContent.trim() === '继续'; }) || btns[0];
    if (btn) btn.click();
    return before;
  })()`);
  await sleep(500);
  return settle;
}


  /* ---------- 1. 债务归零显示胜利结局 ---------- */
  await evalPage(`(function(){
    var S = Game.S;
    S.day = 3;
    S.debt = 0;
    S.cash = 0;
    S.stats = { totalCaught: 7, totalRevenue: 0, bestNight: 0, dives: 1 };
  })()`);
  await runNightAndSettle();
  await clickDialogThrough();
  await waitFor(`!!document.querySelector('.ending-title')`, 5000);
  const victory = await evalPage(`(function(){
    var title = document.querySelector('.ending-title');
    return {
      state: Game.state,
      title: title ? title.textContent.trim() : '',
      text: document.body.innerText,
      debt: Game.S.debt,
    };
  })()`);
  check(
    '夜晚结算债务归零后显示胜利结局',
    victory.state === 'ending' &&
      victory.title.indexOf('债务还清') >= 0 &&
      victory.text.indexOf('总捕获') >= 0 &&
      victory.debt <= 0,
    JSON.stringify(victory).slice(0, 260),
  );

  /* ---------- 2. 第 10 天仍有债务显示失败结局 ---------- */
  await s.reload();
  await waitFor(`!!(window.Game && Game.S && Game.state === 'hub')`, 8000);
  await evalPage(`(function(){
    var S = Game.S;
    S.day = DATA.meta.maxDays;
    S.debt = DATA.meta.dailyInterest;
    S.cash = 0;
    S.icebox = {};
  })()`);
  await runNightAndSettle();
  await clickDialogThrough();
  await waitFor(`!!document.querySelector('.ending-title')`, 5000);
  const defeat = await evalPage(`(function(){
    var title = document.querySelector('.ending-title');
    return {
      state: Game.state,
      title: title ? title.textContent.trim() : '',
      text: document.body.innerText,
      day: Game.S.day,
      debt: Game.S.debt,
    };
  })()`);
  check(
    '第 10 天夜晚结算后仍有债务时显示失败结局',
    defeat.state === 'ending' &&
      defeat.title === '游戏结束' &&
      defeat.text.indexOf('天数用尽') >= 0 &&
      defeat.day === 10 &&
      defeat.debt > 0,
    JSON.stringify(defeat).slice(0, 260),
  );

  /* ---------- 3. Boss 排程路由 ---------- */
  await s.reload();
  await waitFor(`!!(window.Game && Game.S && Game.state === 'hub')`, 8000);

  const bossCases = [
    {
      name: '第一章未完成时结果页优先导向大王鱿鱼',
      setup: `S.day = 2; S.bossGiantSquid = 0; S.story = { chapter: 0, completedChapters: [] };`,
      bossId: 'giantsquid',
      dialogName: '大王鱿鱼',
    },
    {
      name: '第 2 天未击败帝王蟹时结果页导向帝王蟹',
      setup: `S.day = 2; S.bossGiantSquid = 1; S.bossKingcrab = 0;`,
      bossId: 'kingcrab',
      dialogName: '帝王蟹',
    },
    {
      name: '第 4 天帝王蟹已击败时结果页导向巨奇虾',
      setup: `S.day = 4; S.bossGiantSquid = 1; S.bossKingcrab = 1; S.bossGiantAniso = 0;`,
      bossId: 'giantaniso',
      dialogName: '巨奇虾',
    },
    {
      name: '第 5 天前两只 Boss 已击败时结果页导向巨齿鲨',
      setup: `S.day = 5; S.bossGiantSquid = 1; S.bossKingcrab = 1; S.bossGiantAniso = 1; S.bossMegalodon = 0;`,
      bossId: 'megalodon',
      dialogName: '巨齿鲨',
    },
    {
      name: '第 7 天前三只 Boss 已击败时结果页导向大白鲨',
      setup: `S.day = 7; S.bossGiantSquid = 1; S.bossKingcrab = 1; S.bossGiantAniso = 1; S.bossMegalodon = 1; S.bossGreatWhite = 0;`,
      bossId: 'greatwhite',
      dialogName: '大白鲨',
    },
  ];

  for (const bossCase of bossCases) {
    await evalPage(`(function(){ var S = Game.S; ${bossCase.setup} })()`);
    // Game.jump 只会开启普通潜水；从 Results 退出后才由 afterResults 路由。
    // 直接启动下一潜的普通模式，再用真实「回船」按钮进入 results。
    await evalPage(`Diving.start({ S: Game.S, mode: 'normal' })`);
    await evalPage(`(function(){
      if (Game.state !== 'dive') Game.jump('dive');
    })()`);
    await waitFor(`Game.state === 'dive'`, 5000);
    await evalPage(`Diving.stop()`);
    await waitFor(`Game.state === 'results'`, 5000);
    await evalPage(`(function(){
      var btns = Array.prototype.slice.call(document.querySelectorAll('.modal .btn'));
      var btn = btns.find(function (b) { return b.textContent.trim() === '回船'; }) || btns[0];
      if (btn) btn.click();
    })()`);
    await sleep(350);
    // Boss 开场对话必须先真实出现再被点掉：巨奇虾与大白鲨的对话键
    // 此前在 data.js 中缺失，afterResults 会以空数组直接进入 Boss 潜水，
    // 路由本身不会失败，只有把「对话框真的出现」钉成断言才能守住这条线。
    const bossDialogSeen = await waitFor(`!!document.querySelector('.dialog-box')`, 3000).catch(() => false);
    check(
      bossCase.dialogName + ' 开场对话真实出现',
      bossDialogSeen === true,
      'bossId=' + bossCase.bossId,
    );
    await clickDialogThrough();
    // 轮询到「状态、mode 与 boss.id 同时满足」为止；只等 state==='dive' 会在
    // 普通潜水尚未切换前提前返回，快照随即读到中间态造成假失败。
    const bossDebug: any = await waitFor(`(function(){
      if (!window.Game || !window.Diving || Game.state !== 'dive') return false;
      var d = Diving.debugState;
      return (d && d.mode === 'boss' && d.boss && d.boss.id === '${bossCase.bossId}')
        ? { state: Game.state, mode: d.mode, bossId: d.boss.id }
        : false;
    })()`, 6000);
    check(
      bossCase.name,
      !!(bossDebug && bossDebug.state === 'dive' && bossDebug.mode === 'boss' && bossDebug.bossId === bossCase.bossId),
      JSON.stringify(bossDebug),
    );
    await evalPage(`Diving.stop()`);
    await waitFor(`Game.state === 'results'`, 5000);
    await evalPage(`(function(){
      var btns = Array.prototype.slice.call(document.querySelectorAll('.modal .btn'));
      var btn = btns.find(function (b) { return b.textContent.trim() === '回船'; }) || btns[0];
      if (btn) btn.click();
    })()`);
    await sleep(300);
    await clickDialogThrough();
    await waitFor(`Game.state === 'restaurant' || Game.state === 'night'`, 5000).catch(() => {});
    await evalPage(`Game.goHub()`);
    await sleep(300);
  }

  /* ---------- 4. v1 存档经真实「继续游戏」逐字段迁移 ---------- */
  // 必须先导航到无 autostart 的标题屏；?autostart=hub 会用默认状态覆盖 S，
  // 而且标题屏的「继续游戏」按钮也根本不会出现。
  await s.navigate(GAME_URL);
  await waitFor(`!!(window.Save && window.Game)`, 8000);
  await evalPage(`(function(){
    localStorage.removeItem('dave_demo_save_v2');
    localStorage.setItem('dave_demo_save_v1', JSON.stringify({
      version: 1,
      day: 7,
      cash: 12345,
      debt: 23456,
      icebox: { sardine: 4 },
      upgrades: { harpoon: 3, tank: 2, fins: 2, light: 1 },
      codex: {
        sardine: 5,
        clownfish: { count: 2, bestStars: 3 },
        squid: { count: 0 },
      },
      stats: { totalCaught: 9, totalRevenue: 1000, bestNight: 100, dives: 4 },
    }));
    location.reload();
  })()`);
  await waitFor(`!!document.querySelector('.title-buttons .btn')`, 8000);
  await evalPage(`(function(){
    var btns = Array.prototype.slice.call(document.querySelectorAll('.title-buttons .btn'));
    var btn = btns.find(function (b) { return b.textContent.indexOf('继续') >= 0; });
    if (btn) btn.click();
  })()`);
  await clickDialogThrough();
  const migration = await evalPage(`(function(){
    var S = Game.S;
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('dave_demo_save_v2')); } catch (e) {}
    return {
      exists: !!S,
      version: S && S.version,
      day: S && S.day,
      cash: S && S.cash,
      debt: S && S.debt,
      carryWeight: S && S.carryWeight,
      carryCap: S && S.carryCap,
      carryUpgrade: S && S.upgrades && S.upgrades.carry,
      weapons: S && S.weapons,
      equippedWeapon: S && S.equippedWeapon,
      amulets: S && S.amulets,
      materials: S && S.materials,
      fishEggs: S && S.fishEggs,
      farm: S && S.farm,
      village: S && S.village,
      story: S && S.story,
      quests: S && S.quests,
      miniGames: S && S.miniGames,
      photos: S && S.photos,
      bossGreatWhite: S && S.bossGreatWhite,
      bossGiantSquid: S && S.bossGiantSquid,
      stats: S && S.stats,
      settings: S && S.settings,
      codex: S && S.codex,
      savedVersion: saved && saved.version,
      savedCodex: saved && saved.codex,
    };
  })()`);
  const expectedFarmPonds = 6;
  check(
    'v1 存档经继续游戏迁移为 v2 且旧字段不丢失',
    !!migration &&
      migration.version === 2 &&
      migration.day === 7 &&
      migration.cash === 12345 &&
      migration.debt === 23456 &&
      migration.carryWeight === 0 &&
      migration.carryCap === 30 &&
      migration.carryUpgrade === 1 &&
      migration.weapons &&
      migration.weapons.harpoon &&
      migration.weapons.harpoon.level === 1 &&
      migration.equippedWeapon === 'harpoon' &&
      migration.amulets &&
      Array.isArray(migration.amulets.owned) &&
      migration.materials &&
      migration.fishEggs &&
      migration.farm &&
      Array.isArray(migration.farm.ponds) &&
      migration.farm.ponds.length === expectedFarmPonds &&
      migration.village &&
      migration.story &&
      migration.story.chapter === 0 &&
      Array.isArray(migration.story.completedChapters) &&
      migration.quests &&
      migration.miniGames &&
      migration.photos &&
      migration.bossGreatWhite === 0 &&
      migration.bossGiantSquid === 0 &&
      migration.stats.totalCaught === 9 &&
      migration.settings &&
      /* fixture 没有 settings：从没设置过声音时默认静音，见 Save.defaultState */
      migration.settings.sound === false &&
      migration.codex.sardine.count === 5 &&
      migration.codex.sardine.bestStars === 1 &&
      migration.codex.clownfish.count === 2 &&
      migration.codex.clownfish.bestStars === 3 &&
      migration.codex.squid.count === 0 &&
      migration.codex.squid.bestStars === 1 &&
      migration.savedVersion === 2 &&
      migration.savedCodex &&
      migration.savedCodex.sardine.count === 5,
    JSON.stringify(migration).slice(0, 800),
  );

  // 损坏的当前存档应被 Save.load() 拒绝，并回落到默认状态而不是抛错整页。
  const corrupt = await evalPage(`(function(){
    localStorage.setItem('dave_demo_save_v2', '{broken-json');
    localStorage.removeItem('dave_demo_save_v1');
    var loaded = window.Save.load();
    return { loadedIsNull: loaded === null };
  })()`);
  check('损坏的 v2 存档被 load 拒绝而不抛错', !!(corrupt && corrupt.loadedIsNull), JSON.stringify(corrupt));

  s.finish('ENDINGS DONE');
} catch (e) {
  console.error('FAIL', String(e));
  process.exitCode = 1;
} finally {
  await s.close();
}
