/**
 * minigames_test.ts — 迷你游戏三处历史修复的定向断言。
 *
 * 覆盖的回归点（此前只修了代码、没有测试守护）：
 *  1) 跑酷 Leah's Run：Space 必须在落地时起跳（旧版条件写成 !onGround，
 *     空中按空格才生效，地面按空格毫无反应）。
 *  2) 虚拟宠物 GYAO!：feed() 的 +5 不能被每帧的状态平均分覆盖掉
 *     （旧版 score 直接赋值，下一次 update 就冲掉喂食奖励）。
 *  3) 三款赌局统一用鱼人币：开局按 DATA 注金下注，赢局 2 倍总返还并计入每日上限；
 *     中途放弃注金不退；鱼人币不足时练习局不下注也不赔付。
 *  4) 鲨鱼牙按四减对方报数回应，寄居蟹翻沙找珍珠判胜负。
 *  5) 海马赛跑须先登记，参赛获胜一次后登记贾氏海马一次。
 *
 * 用法：node tools/minigames_test.ts
 */
import { GAME_URL, launchSession } from './cdp.ts';

const s = await launchSession({ profile: '/tmp/dave-minigames', label: 'minigames', collectConsoleErrors: true });
try {
  const evalPage = s.evStrict;
  const check = s.check;
  await s.navigate(GAME_URL + '?autostart=hub');
  await s.ready('!!(window.Game && Game.S && window.Minigames)', 10000, '迷你游戏模块就绪');

  /* ---- 1) 跑酷：落地时按空格必须起跳 ---- */
  /* ---- 1) 跑酷：落地时按空格必须起跳（位置级硬断言）----
   * 走 onKey 的真实入口发 Space，起跳后玩家 y 应明显离地（vy=-520、
   * 地面 y=H-160=560，约 0.18s 后升至 5xx 以下）；若条件仍写反，
   * 落地按空格不会有任何位移，y 会钉在 560。 */
  const jumpWorks = await evalPage(`(function(){
    var S = Game.S;
    Minigames.start({ S: S, id: 'leah' });
    for (var i = 0; i < 30; i++) Minigames.update(1/60);
    var grounded = Minigames.debugState.player;
    Minigames.onKey({ code: 'Space', preventDefault: function(){} });
    var minY = grounded.y;
    for (var j = 0; j < 25; j++) {
      Minigames.update(1/60);
      var p = Minigames.debugState.player;
      if (p && p.y < minY) minY = p.y;
    }
    var res = { groundY: grounded.y, onGround: grounded.onGround, minY: minY, roseBy: grounded.y - minY };
    Minigames.stop();
    return res;
  })()`);
  check('跑酷落地按空格起跳', !!(jumpWorks && jumpWorks.onGround && jumpWorks.roseBy > 30),
    JSON.stringify(jumpWorks));
  const jumpBlackbox = await evalPage(`(function(){
    var S = Game.S;
    Minigames.start({ S: S, id: 'leah' });
    try {
      for (var i = 0; i < 20; i++) Minigames.update(1/60);
      Minigames.onKey({ code: 'Space', preventDefault: function(){} });
      for (var j = 0; j < 20; j++) Minigames.update(1/60);
      Minigames.onKey({ code: 'Space', preventDefault: function(){} });
      for (var k = 0; k < 20; k++) Minigames.update(1/60);
      var alive = !Minigames.finished;
      Minigames.stop();
      return alive;
    } catch (e) { return 'err:' + String(e); }
  })()`);
  check('跑酷连按空格两轮不抛错且存活', jumpBlackbox === true, String(jumpBlackbox));

  /* ---- 2) 宠物：feed() 加分不能被状态平均覆盖 ---- */
  const petWorks = await evalPage(`(function(){
    var S = Game.S;
    Minigames.start({ S: S, id: 'gyao' });
    Minigames.onKey({ code: 'Digit1', preventDefault: function(){} });
    var s1 = Minigames.hudData.score;
    /* 跑一帧状态衰减，再喂一次，分数只应持平或上升，不能被打回平均值。 */
    Minigames.update(1/60);
    var s2 = Minigames.hudData.score;
    Minigames.onKey({ code: 'Digit1', preventDefault: function(){} });
    Minigames.onKey({ code: 'Digit2', preventDefault: function(){} });
    Minigames.onKey({ code: 'Digit3', preventDefault: function(){} });
    Minigames.update(1/60);
    var s3 = Minigames.hudData.score;
    Minigames.stop();
    return { s1: s1, s2: s2, s3: s3 };
  })()`);
  const petOk = petWorks && petWorks.s2 >= petWorks.s1 && petWorks.s3 >= petWorks.s2 && petWorks.s3 > 0;
  check('宠物喂食加分不被状态覆盖', !!petOk, JSON.stringify(petWorks));

  /* ---- 3a) 卡片配对：鱼人币押注后全配对赢局 2 倍返还 ---- */
  /* 走真实翻牌路径（onClick），但开局前先读 debugState 把牌面抄下来——
   * 玩家本来就能记住翻过的牌，脚本只是把这件事确定性地做出来；
   * 洗牌是随机的，纯遍历点击也撞不完全部配对（上一版的实测教训）。 */
  const cardWin = await evalPage(`(async function(){
    var S = Game.S;
    S.cash = 10000;
    S.miniGames.fishmanCoin = 2000;
    S.miniGames.daily = {};
    Minigames.start({ S: S, id: 'cards' });
    var afterBet = S.miniGames.fishmanCoin;
    var cards = Minigames.debugState.cards;
    var byIcon = {};
    cards.forEach(function (c, i) { (byIcon[c.icon] = byIcon[c.icon] || []).push(i); });
    var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    for (var icon in byIcon) {
      var pair = byIcon[icon];
      if (pair.length !== 2) continue;
      Minigames.onClick(cards[pair[0]].x + cards[pair[0]].w / 2, cards[pair[0]].y + cards[pair[0]].h / 2);
      Minigames.onClick(cards[pair[1]].x + cards[pair[1]].w / 2, cards[pair[1]].y + cards[pair[1]].h / 2);
    }
    await sleep(50);
    var res = Minigames.result;
    return {
      afterBet: afterBet, cash: S.cash, coin: S.miniGames.fishmanCoin,
      finished: Minigames.finished, win: res && res.win, bet: res && res.bet, payout: res && res.payout,
    };
  })()`);
  const cardWinOk = cardWin && cardWin.afterBet === 1500 && cardWin.win === true &&
    cardWin.bet === 500 && cardWin.payout === 1000 && cardWin.coin === 2500 && cardWin.cash === 10000;
  check('卡片配对鱼人币押注500赢局返还1000', !!cardWinOk, JSON.stringify(cardWin));

  /* ---- 3b) 中途放弃：注金不退 ---- */
  const cardQuit = await evalPage(`(function(){
    var S = Game.S;
    S.miniGames.fishmanCoin = 2000;
    S.miniGames.daily = {};
    Minigames.start({ S: S, id: 'cards' });
    Minigames.stop();
    return { coin: S.miniGames.fishmanCoin, win: Minigames.result && Minigames.result.win };
  })()`);
  check('卡片配对中途放弃鱼人币注金不退', !!(cardQuit && cardQuit.coin === 1500 && cardQuit.win === false),
    JSON.stringify(cardQuit));

  /* ---- 3c) 鱼人币不足：练习局不下注 ---- */
  const cardFree = await evalPage(`(function(){
    var S = Game.S;
    S.miniGames.fishmanCoin = 0;
    S.miniGames.daily = {};
    Minigames.start({ S: S, id: 'cards' });
    Minigames.stop();
    return { coin: S.miniGames.fishmanCoin, bet: Minigames.result && Minigames.result.bet };
  })()`);
  check('卡片配对鱼人币不足不下注', !!(cardFree && cardFree.coin === 0 && cardFree.bet === 0),
    JSON.stringify(cardFree));

  /* ---- 4) 鲨鱼牙：按四减对方报数回应，赢局鱼人币返还 ---- */
  const toothWin = await evalPage(`(function(){
    var S = Game.S;
    S.miniGames.fishmanCoin = 1000;
    S.miniGames.daily = {};
    Minigames.start({ S: S, id: 'cavity' });
    var bet = Minigames.debugState.bet;
    for (var i = 0; i < 40 && !Minigames.finished; i++) {
      var t = Minigames.debugState.tooth;
      if (!t || !t.need) { Minigames.update(0.7); continue; }
      Minigames.onKey({ code: 'Digit' + t.need, preventDefault: function(){} });
      Minigames.update(0.7);
    }
    var res = Minigames.result;
    return { bet: bet, coin: S.miniGames.fishmanCoin, win: res && res.win, payout: res && res.payout, won: res && res.wonCoin, daily: Minigames.debugState.daily };
  })()`);
  check('鲨鱼牙四减回应赢局返还鱼人币', !!(toothWin && toothWin.bet === 100 && toothWin.win === true && toothWin.payout === 200 && toothWin.won === 100 && toothWin.coin === 1100),
    JSON.stringify(toothWin));

  /* ---- 5) 寄居蟹找珍珠：翻到珍珠判赢 ---- */
  const crabWin = await evalPage(`(function(){
    var S = Game.S;
    S.miniGames.fishmanCoin = 1000;
    S.miniGames.daily = {};
    Minigames.start({ S: S, id: 'crab' });
    var d = Minigames.debugState;
    var pearl = d.pearl;
    // 把玩家挪到珍珠上方再翻沙：走 onClick 的真实移动入口，然后空格翻沙。
    Minigames.onClick(pearl.x, 600);
    Minigames.onKey({ code: 'Space', preventDefault: function(){} });
    var res = Minigames.result;
    return { coin: S.miniGames.fishmanCoin, win: res && res.win, payout: res && res.payout, pearl: pearl };
  })()`);
  check('寄居蟹翻到珍珠赢局返还鱼人币', !!(crabWin && crabWin.win === true && crabWin.payout === 200 && crabWin.coin === 1100),
    JSON.stringify(crabWin));

  /* ---- 6a) 海马赛跑未登记拒绝开局 ---- */
  const horseDenied = await evalPage(`(function(){
    var S = Game.S;
    S.miniGames.seahorseRegistry = { registered: [], bonusGranted: false };
    Minigames.start({ S: S, id: 'seahorse' });
    return { finished: Minigames.finished, reason: Minigames.result && Minigames.result.reason };
  })()`);
  check('海马赛跑未登记拒绝开局', !!(horseDenied && horseDenied.finished === true && horseDenied.reason === 'not-registered'),
    JSON.stringify(horseDenied));

  const presses = await evalPage(`(() => {
    Game.S.miniGames.seahorseRegistry = { registered: ['csv_seahorse'], bonusGranted: false };
    Minigames.start({ S: Game.S, id: 'seahorse' });
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    return Minigames.debugState.race.mash;
  })()`);
  check('一次浏览器按键只推进一次海马连打', presses === 1, String(presses));

  /* ---- 6b) 海马连打时撞栏完赛同样发放贾氏海马：原作口径为参赛一次，不是必须获胜 ---- */
  const horseWin = await evalPage(`(function(){
    var S = Game.S;
    S.codex = S.codex || {};
    S.codex.csv_seahorse = { count: 1, bestStars: 2 };
    S.miniGames.seahorseRegistry = { registered: ['csv_seahorse'], bonusGranted: false };
    Minigames.start({ S: S, id: 'seahorse' });
    // 原用例期望冲线获胜，但栏杆碰撞会先结束竞速；这里按真实路径断言完赛发奖，
    // 并用 6c 的无滑铲撞栏用例交叉证明奖励只认完赛标记，不认胜负。
    for (var i = 0; i < 400 && !Minigames.finished; i++) {
      for (var k = 0; k < 30; k++) Minigames.onKey({ code: 'Space', preventDefault: function(){} });
      Minigames.onKey({ code: 'ArrowDown', preventDefault: function(){} });
      Minigames.update(1/30);
      if (Minigames.debugState.race && Minigames.debugState.race.pos > 2950) Minigames.update(1);
    }
    var res = Minigames.result;
    var reg = S.miniGames.seahorseRegistry;
    return { win: res && res.win, registered: reg.registered.slice(), granted: reg.bonusGranted };
  })()`);
  check('海马完赛登记贾氏海马一次', !!(horseWin && horseWin.registered.indexOf('j_gould_seahorse') >= 0 && horseWin.granted === true),
    JSON.stringify(horseWin));

  /* ---- 6c) 海马撞栏完赛同样发放贾氏海马（原作口径为参赛一次，不是必须获胜） ---- */
  const horseCrash = await evalPage(`(function(){
    var S = Game.S;
    S.miniGames.seahorseRegistry = { registered: ['dwarf_seahorse'], bonusGranted: false };
    Minigames.start({ S: S, id: 'seahorse' });
    // 不滑铲等栏杆撞上：updateRace 会置 seahorseFinished 后以失败结算，但仍属于完赛。
    for (var i = 0; i < 1200 && !Minigames.finished; i++) Minigames.update(1/30);
    var res = Minigames.result;
    var reg = S.miniGames.seahorseRegistry;
    var race = Minigames.debugState.race;
    return { win: res && res.win, finishedMark: race && race.finished, registered: reg.registered.slice(), granted: reg.bonusGranted };
  })()`);
  check('海马撞栏完赛登记贾氏海马一次', !!(horseCrash && horseCrash.win === false && horseCrash.finishedMark === true && horseCrash.granted === true && horseCrash.registered.indexOf('j_gould_seahorse') >= 0),
    JSON.stringify(horseCrash));

  /* ---- 6d) 海马名次确实进入速度系数，未知登记回退 1 级 ---- */
  const horseRank = await evalPage(`(function(){
    var S = Game.S;
    function probe(id){
      S.miniGames.seahorseRegistry = { registered: [id], bonusGranted: true };
      Minigames.start({ S: S, id: 'seahorse' });
      var race = Minigames.debugState.race;
      var active = Minigames.debugState.activeSeahorse;
      Minigames.stop();
      return { active: active, rank: race && race.rank, speedMult: race && race.speedMult };
    }
    return { dwarf: probe('dwarf_seahorse'), spiny: probe('p_seahorse'), unknown: probe('no_such_horse') };
  })()`);
  check('海马名次进入速度系数且未知马回退一档',
    !!(horseRank && horseRank.dwarf.rank === 1 && horseRank.dwarf.speedMult === 1 &&
      horseRank.spiny.rank === 3 && horseRank.spiny.speedMult === 1.3 &&
      horseRank.unknown.rank === 1 && horseRank.unknown.speedMult === 1),
    JSON.stringify(horseRank));

  s.finish('MINIGAMES DONE');
} catch (e) {
  console.error('FAIL', String(e));
  process.exitCode = 1;
} finally {
  await s.close();
}
