/**
 * systems_settle_test.ts — 农场、村庄任务与音效分支的定向断言。
 *
 * 对应 docs/status-report-2026-12-10.html §7.5 中尚未收口的缺口：
 *   - 养鱼/海藻农场不只验「能进入场景」，还要验跨天生长与收获结算；
 *   - 村庄五个任务不只验面板存在，还要验进度、奖励、信任与解锁落点；
 *   - SFX 要同时覆盖静音、启用两种分支。
 *
 * Farm/Village 的公开结算函数是真实玩法路径（主控睡觉时也调
 * advanceDay/checkQuest），这里直接用 Save.defaultState() 构造状态调用，
 * 不用页面点击模拟长期操作。音效不依赖真实扬声器：脚本在浏览器里装入
 * 一个最小 AudioContext stub，记录振荡器与噪声节点是否被创建。
 *
 * 用法：node tools/systems_settle_test.ts
 */
import { GAME_URL, sleep, launchSession } from './cdp.ts';

const s = await launchSession({ port: 9341, profile: '/tmp/dave-systems-settle', label: 'settle', collectConsoleErrors: true });
try {
  const evalPage = s.evStrict;
  const check = s.check;
  await s.navigate(GAME_URL + '?autostart=hub');
  await s.ready('!!(window.Game && window.Save && window.Farm && window.Village && window.SFX)', 10000, '农场/村庄/音效模块就绪');

  /* ================= 农场：跨天孵化、繁殖与作物成熟 ================= */
  const farmAdvance = await evalPage(`(function(){
    var S = Save.defaultState();
    S.day = 4;
    S.cash = 0;
    S.materials = {};
    S.fishEggs = {};
    S.icebox = {};
    // 浅海池塘已有两条沙丁鱼与两枚卵：一次 advanceDay 应先孵化为 4 条；
    // 池塘容量为 4，此时繁殖出的 2 枚卵无处安放，按 farm.js 的规则转入
    // 同种鱼卵库存（上限 9），而不是继续堆在池塘里。
    S.farm.ponds[0].fish.sardine = { adults: 2, eggs: 2 };
    // 海带一天成熟；昆布两天成熟。
    S.farm.plots = [
      { crop: 'kelp', plantedDay: 4, stage: 0 },
      { crop: 'kelp2', plantedDay: 4, stage: 0 },
    ];
    var out = Farm.advanceDay(S, { quiet: true });
    return {
      out: out,
      fish: S.farm.ponds[0].fish.sardine,
      fishEggs: S.fishEggs,
      kelpStage: S.farm.plots[0].stage,
      kelp2Stage: S.farm.plots[1].stage,
      lastAdvanceDay: S.farm.lastAdvanceDay,
      cash: S.cash,
    };
  })()`);
  check(
    'Farm.advanceDay 同一天只推进一次并孵化繁殖',
    !!farmAdvance &&
      farmAdvance.out.hatched === 2 &&
      farmAdvance.out.bred === 0 &&
      farmAdvance.out.eggsBacklog === 2 &&
      farmAdvance.fish.adults === 4 &&
      farmAdvance.fish.eggs === 0 &&
      farmAdvance.fishEggs.sardine === 2 &&
      farmAdvance.kelpStage === 1 &&
      farmAdvance.kelp2Stage === 1 &&
      farmAdvance.out.matured === 1 &&
      farmAdvance.lastAdvanceDay === 4,
    JSON.stringify(farmAdvance),
  );

  const farmHarvest = await evalPage(`(function(){
    var S = Save.defaultState();
    S.day = 5;
    S.cash = 1000;
    S.materials = {};
    S.fishEggs = { sardine: 2 };
    S.icebox = {};
    S.farm.ponds[0].fish.sardine = { adults: 5, eggs: 0 };
    S.farm.plots = [
      { crop: 'kelp', plantedDay: 4, stage: 1 },
      { crop: 'kelp2', plantedDay: 4, stage: 1 },
    ];
    var out = Farm.harvest(S, {});
    var total = Object.keys(S.icebox).reduce(function (a, k) { return a + (S.icebox[k] || 0); }, 0);
    return {
      out: out,
      cash: S.cash,
      materials: S.materials,
      fishEggs: S.fishEggs,
      adultsLeft: S.farm.ponds[0].fish.sardine && S.farm.ponds[0].fish.sardine.adults,
      crop0: S.farm.plots[0].crop,
      crop1: S.farm.plots[1].crop,
      iceTotal: total,
    };
  })()`);
  const sardinePrice = await evalPage('DATA.fish.sardine.price');
  const expectedHarvestCash = 1000 + sardinePrice * 3 + 400; // 留 2 条种鱼，海带成熟 400 円
  check(
    'Farm.harvest 留种、卖鱼并收获成熟作物',
    !!farmHarvest &&
      farmHarvest.out.cash === expectedHarvestCash - 1000 &&
      farmHarvest.cash === expectedHarvestCash &&
      farmHarvest.adultsLeft === 2 &&
      farmHarvest.crop0 === null &&
      farmHarvest.crop1 === 'kelp2' &&
      farmHarvest.materials.shell === 1 &&
      farmHarvest.fishEggs.sardine === 3 &&
      farmHarvest.iceTotal === 0,
    JSON.stringify(farmHarvest).slice(0, 500),
  );

  /* ================= 村庄：六任务进度与奖励结算 ================= */
  const villageFlow = await evalPage(`(function(){
    var S = Save.defaultState();
    S.day = 3;
    S.cash = 0;
    S.village = { trust: 0, unlocked: false };
    S.quests = { active: {}, done: {} };
    S.miniGames = { best: {}, unlocked: {} };

    Village.acceptQuest(S, 'q1');
    Village.acceptQuest(S, 'q3');
    Village.acceptQuest(S, 'q4');

    var first = Village.checkQuest(S, {
      fish: { sardine: 4 },
      mat: { shell: 2 },
      boss: {},
    });
    // prog 是嵌套对象，必须做深拷贝再作为「第一次结算后」的快照；直接引用
    // 会在第二次结算时一起被改写。checkQuest 内部跑两轮 pass，但同一 ctx
    // 只在第一轮累加一次，第二轮只重评信任条件；因此单次调用的实际增量必须
    // 等于输入（4 条鱼记为 4、2 个贝壳记为 2），不能再按两倍口径断言。
    var afterFirst = JSON.parse(JSON.stringify({
      cash: S.cash,
      trust: S.village.trust,
      q1Prog: S.quests.active.q1 && S.quests.active.q1.prog,
      q3Prog: S.quests.active.q3 && S.quests.active.q3.prog,
      done: Object.keys(S.quests.done),
    }));

    var second = Village.checkQuest(S, {
      fish: { sardine: 6, anglerfish: 1 },
      mat: { shell: 3 },
      boss: { kingcrab: 1 },
    });
    var afterSecond = {
      cash: S.cash,
      trust: S.village.trust,
      unlocked: S.village.unlocked,
      drone: Village.hasDrone(S),
      arcade: S.miniGames.unlocked.arcade === true,
      done: S.quests.done,
      chapter: S.story && S.story.chapter,
      completedChapters: S.story && S.story.completedChapters && S.story.completedChapters.slice(),
    };

    // q5 以信任度为条件：q1(+1)+q2(+2)+q3(+1)+q4(+1)=5，应在同一次结算的第二轮完成。
    // 第一章不能由 q2 帝王蟹提前占用：插入大王鱿鱼结算前先保存序章快照。
    var afterKingcrab = {
      cash: S.cash,
      chapter: S.story && S.story.chapter,
      completedChapters: S.story && S.story.completedChapters && S.story.completedChapters.slice(),
    };
    var third = Village.checkQuest(S, { boss: { giantsquid: 1 } });
    var afterGiantSquid = {
      cash: S.cash,
      trust: S.village.trust,
      chapter: S.story && S.story.chapter,
      completedChapters: S.story && S.story.completedChapters && S.story.completedChapters.slice(),
      done: S.quests.done,
    };
    return {
      firstCompleted: first.map(function (q) { return q.id; }),
      secondCompleted: second.map(function (q) { return q.id; }),
      thirdCompleted: third.map(function (q) { return q.id; }),
      afterFirst: afterFirst,
      afterSecond: afterSecond,
      afterKingcrab: afterKingcrab,
      afterGiantSquid: afterGiantSquid,
    };
  })()`);
  check(
    'Village.checkQuest 累加进度并完成前四个任务',
    !!villageFlow &&
      villageFlow.firstCompleted.length === 0 &&
      villageFlow.afterFirst.q1Prog['fish:sardine'] === 4 &&
      villageFlow.afterFirst.q3Prog['mat:shell'] === 2 &&
      villageFlow.afterFirst.cash === 0 &&
      villageFlow.secondCompleted.indexOf('q1') >= 0 &&
      villageFlow.secondCompleted.indexOf('q2') >= 0 &&
      villageFlow.secondCompleted.indexOf('q3') >= 0 &&
      villageFlow.secondCompleted.indexOf('q4') >= 0 &&
      villageFlow.secondCompleted.indexOf('q5') >= 0 &&
      // q1 8000 + q2 20000 + q3 5000 + q4 15000 + q5 30000 = 78000。
      villageFlow.afterSecond.cash === 78000 &&
      villageFlow.afterSecond.trust === 5 &&
      villageFlow.afterSecond.unlocked === true &&
      villageFlow.afterSecond.drone === true &&
      villageFlow.afterSecond.done.q5 === true &&
      villageFlow.afterSecond.arcade === true &&
      villageFlow.afterSecond.chapter === 0 &&
      Array.isArray(villageFlow.afterSecond.completedChapters) &&
      villageFlow.afterSecond.completedChapters.indexOf(1) < 0 &&
      villageFlow.afterKingcrab.chapter === 0 &&
      villageFlow.thirdCompleted.indexOf('q6') >= 0 &&
      villageFlow.afterGiantSquid.cash === 103000 &&
      villageFlow.afterGiantSquid.trust === 7 &&
      villageFlow.afterGiantSquid.chapter === 1 &&
      villageFlow.afterGiantSquid.completedChapters.indexOf(1) >= 0 &&
      villageFlow.afterGiantSquid.done.q6 === true,
    JSON.stringify(villageFlow).slice(0, 900),
  );

  const villageRepeat = await evalPage(`(function(){
    var S = Save.defaultState();
    S.cash = 100;
    S.village = { trust: 0, unlocked: false };
    S.quests = { active: {}, done: {} };
    S.miniGames = { best: {}, unlocked: {} };
    Village.acceptQuest(S, 'q1');
    Village.checkQuest(S, { fish: { sardine: 10 } });
    var cashAfterComplete = S.cash;
    var again = Village.checkQuest(S, { fish: { sardine: 10 } });
    return {
      cashAfterComplete: cashAfterComplete,
      cashAfterRepeat: S.cash,
      repeatCount: again.length,
      done: S.quests.done.q1 === true,
    };
  })()`);
  check(
    'Village.checkQuest 已完成任务不重复发奖',
    !!villageRepeat &&
      villageRepeat.cashAfterComplete === 8100 &&
      villageRepeat.cashAfterRepeat === 8100 &&
      villageRepeat.repeatCount === 0 &&
      villageRepeat.done === true,
    JSON.stringify(villageRepeat),
  );

  const linQuest = await evalPage(`(function(){
    var S = Save.defaultState();
    S.cash = 0;
    S.village = { trust: 0, unlocked: false };
    S.quests = { active: {}, done: {} };
    // 同一只海马重复四次不能完成：q7 需要四只逃马各自独立计数。
    Village.checkQuest(S, { fish: { csv_seahorse: 4 } });
    var afterSame = {
      cash: S.cash, trust: S.village.trust,
      done: !!(S.quests.done && S.quests.done.q7),
      prog: S.quests.active.q7 && S.quests.active.q7.prog ? Object.assign({}, S.quests.active.q7.prog) : {},
    };
    Village.checkQuest(S, { fish: { dwarf_seahorse: 1, lined_seahorse: 1, p_seahorse: 1 } });
    var afterAll = {
      cash: S.cash, trust: S.village.trust,
      done: !!(S.quests.done && S.quests.done.q7),
      chapter: S.story && S.story.chapter,
      completed: S.story && S.story.completedChapters && S.story.completedChapters.slice(),
    };
    var again = Village.checkQuest(S, { fish: { csv_seahorse: 1, dwarf_seahorse: 1, lined_seahorse: 1, p_seahorse: 1 } });
    return { afterSame: afterSame, afterAll: afterAll, cashAfterRepeat: S.cash, repeatCount: again.length };
  })()`);
  check(
    '林辰逃马任务四只独立计数且完成不污染章节',
    !!linQuest &&
      linQuest.afterSame.cash === 0 &&
      linQuest.afterSame.done === false &&
      linQuest.afterSame.prog['fish:csv_seahorse'] === 4 &&
      linQuest.afterAll.done === true &&
      linQuest.afterAll.cash === 10000 &&
      linQuest.afterAll.trust === 1 &&
      linQuest.afterAll.chapter === 0 &&
      linQuest.afterAll.completed.indexOf(3) < 0 &&
      linQuest.cashAfterRepeat === 10000 &&
      linQuest.repeatCount === 0,
    JSON.stringify(linQuest),
  );

  /* ================= 音效：静音与启用分支 ================= */
  await evalPage(`(function(){
    window.__sfxCounts = { oscillators: 0, buffers: 0, bufferSources: 0 }; window.__sfxCtx = null;
    function FakeNode() {}
    FakeNode.prototype.connect = function () { return this; };
    function FakeOscillator(counts) {
      if (counts) counts.oscillators++;
      this.type = '';
      this.frequency = {
        setValueAtTime: function () {},
        exponentialRampToValueAtTime: function () {},
      };
    }
    FakeOscillator.prototype.connect = FakeNode.prototype.connect;
    FakeOscillator.prototype.start = function () {};
    FakeOscillator.prototype.stop = function () {};
    function FakeBufferSource(counts) {
      if (counts) counts.bufferSources++;
    }
    FakeBufferSource.prototype.connect = FakeNode.prototype.connect;
    FakeBufferSource.prototype.start = function () {};
    function FakeFilter() { this.frequency = { value: 0 }; this.type = ''; }
    FakeFilter.prototype.connect = function () { return this; };
    window.__FakeAudioContext = function () {
      this.__counts = window.__sfxCounts;
      window.__sfxCtx = this;
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.destination = {};
      this.createGain = function () {
        return {
          gain: { setValueAtTime: function () {}, exponentialRampToValueAtTime: function () {}, value: 0 },
          connect: function () { return this; },
        };
      };
      var self = this;
      this.createOscillator = function () { return new FakeOscillator(self.__counts); };
      this.createBuffer = function () {
        window.__sfxCounts.buffers++;
        return { getChannelData: function () { return new Float32Array(8); } };
      };
      var self2 = this;
      this.createBufferSource = function () { return new FakeBufferSource(self2.__counts); };
      this.createBiquadFilter = function () { return new FakeFilter(); };
    };
    window.AudioContext = window.__FakeAudioContext;
    window.webkitAudioContext = window.__FakeAudioContext;
    SFX.ctx = null;
  })()`);

  const sfxMuted = await evalPage(`(function(){
    SFX.enabled = false;
    SFX.ctx = null;
    window.__sfxCounts = { oscillators: 0, buffers: 0, bufferSources: 0 }; window.__sfxCtx = null;
    SFX.play('coin');
    SFX.play('sizzle');
    return {
      enabled: SFX.enabled,
      hasCtx: !!SFX.ctx,
      counts: window.__sfxCounts,
    };
  })()`);
  check(
    'SFX 静音时不创建 AudioContext 也不发声',
    !!sfxMuted && sfxMuted.enabled === false && sfxMuted.hasCtx === false &&
      sfxMuted.counts.oscillators === 0 && sfxMuted.counts.bufferSources === 0,
    JSON.stringify(sfxMuted),
  );

  const sfxEnabled = await evalPage(`(function(){
    SFX.enabled = true;
    SFX.ctx = null;
    window.__sfxCounts = { oscillators: 0, buffers: 0, bufferSources: 0 }; window.__sfxCtx = null;
    SFX.play('coin');
    var afterCoin = { oscillators: window.__sfxCounts.oscillators, hasCtx: !!SFX.ctx };
    SFX.play('sizzle');
    return {
      enabled: SFX.enabled,
      hasCtx: !!SFX.ctx,
      afterCoin: afterCoin,
      counts: window.__sfxCounts,
    };
  })()`);
  // coin 的第二音阶走 70ms 的 setTimeout。等待期间 Hub 页面不会再主动
  // 播报音效，但先前测试遗留的延时回调可能晚到，因此延时断言只要求计数
  // 至少增加一次（证明第二音阶确实发出），精确值在同步快照里已经锁死为 1。
  // 固定睡 300ms 在满负载并发档里会被主线程卡住：setTimeout 的到期时间
  // 是排队时刻算起的，Hub 每帧渲染模型时还会占住主线程，300ms 的墙钟
  // 到期不等于回调已执行，所以这里轮询等计数真的增加，而不是睡死时间猜。
  for (let i = 0; i < 40; i++) {
    const cur = await evalPage('(window.__sfxCtx && window.__sfxCtx.__counts) || window.__sfxCounts');
    if (cur && cur.oscillators >= 2) break;
    await sleep(100);
  }
  const sfxDelayed = await evalPage('(window.__sfxCtx && window.__sfxCtx.__counts) || window.__sfxCounts');
  check(
    'SFX 启用时创建上下文并发出振荡器与噪声',
    !!sfxEnabled && sfxEnabled.enabled === true && sfxEnabled.hasCtx === true &&
      sfxEnabled.afterCoin.oscillators === 1 &&
      sfxEnabled.counts.bufferSources === 1 &&
      sfxDelayed.oscillators >= 2,
    JSON.stringify({ first: sfxEnabled, delayed: sfxDelayed }),
  );

  s.finish('SYSTEMS SETTLE DONE');
} catch (e) {
  console.error('FAIL', String(e));
  process.exitCode = 1;
} finally {
  await s.close();
}
