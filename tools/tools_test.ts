/**
 * tools_test.ts — 验潜水里的三个工具与多阶段 Boss 真的能跑。
 *
 * 这几个系统之前只在 data.js 里有词条、village.js 里有解锁判定，
 * diving.js 里没有实现：无人机、拍照、潜艇全是空的，
 * 而 phases: 3 的巨奇虾写了配置却没人读，一阶段就死。
 * 这个脚本直接驱动 Diving 模块，断言工具切换、捕获、拍照、阶段推进都生效。
 *
 * 用法：node tools/tools_test.ts
 */
import { GAME_URL, sleep, launchSession } from './cdp.ts';

const s = await launchSession({ profile: '/tmp/dave-tools', label: 'tools' });
try {
  const send = s.send;
  const evalPage = s.ev;
  const check = s.check;
  await s.navigate(GAME_URL);
  await s.ready('!!(window.Diving && window.Save && window.DATA)', 10000, '模块加载');

  /* ---------- 1. 无人机：解锁后才能开，开了能捕获 ---------- */
  const droneLocked = await evalPage(`(function(){
    var S = Save.defaultState();
    Diving.start({ S: S });
    Diving.useTool('drone');
    return Diving.activeTool;
  })()`);
  check('未解锁时无人机开不起来', droneLocked !== 'drone', 'activeTool=' + droneLocked);

  const droneWorks = await evalPage(`(function(){
    var S = Save.defaultState();
    S.quests.done = { q2: 1 };            // 完成柯布拉任务解锁无人机
    Diving.start({ S: S });
    Diving.useTool('drone');
    if (Diving.activeTool !== 'drone') return 'no-toggle';
    // 跑几帧，确认无人机跟随逻辑不抛错
    for (var i = 0; i < 120; i++) Diving.update(1/60);
    return Diving.hudData.tool;
  })()`);
  check('解锁后无人机可用且 update 不抛错', droneWorks === 'drone', 'tool=' + droneWorks);

  /* ---------- 2. 拍照：取景到鱼能拍下来，空格只快门不误开火 ---------- */
  // 新开一局后第一批鱼都刷在镜头 120px 之外，鱼靠随机速度游向玩家，
  // 1.5 秒内不一定进入 220px 的取景范围（实测约 1/10 的空拍概率），
  // 所以这里给几次重试的机会；要验证的是「拍到会入册」，不是「一次必中」。
  // 同时断言相机模式下派发 Space 后鱼叉数量为 0，证明快门与开火已经分离，
  // 并断言新照片是 {fishId, day, count} 对象而不是旧的数字次数。
  const photoWorks = await evalPage(`(function(){
    for (var attempt = 0; attempt < 6; attempt++) {
      var S = Save.defaultState();
      Diving.start({ S: S });
      Diving.useTool('camera');
      if (Diving.activeTool !== 'camera') return { err: 'no-toggle' };
      /* 出生点迁到地图中心后，第一批鱼刷在屏幕两侧（离玩家约 500px），旧版
       * 「按住空格 1.5 秒等鱼自己游进 220px 取景框」已不可靠；先朝最近的鱼游，
       * 快门仍按住，取景框一旦变绿就拍下。 */
      var fl = (Diving.debugState.fishList || []).filter(function (f) { return f && !f.dead; });
      if (!fl.length) return { err: 'no-fish' };
      var p0 = Diving.debugState.player;
      var best = fl[0], bd = Infinity;
      for (var k = 0; k < fl.length; k++) {
        var d0 = Math.hypot(fl[k].x - p0.x, fl[k].y - p0.y);
        if (d0 < bd) { bd = d0; best = fl[k]; }
      }
      var keyX = best.x >= p0.x ? 'KeyD' : 'KeyA';
      var keyY = best.y >= p0.y ? 'KeyS' : 'KeyW';
      window.dispatchEvent(new KeyboardEvent('keydown', { code: keyX }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: keyY }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      // 两倍地图第一批鱼离画面更远（刷鱼锚点按屏外 120px，地图中心出生后最近鱼可达 800px+）：
      // 按欧氏距离估帧数并留余量，避免旧 300 帧在新图里够不着鱼就空拍。
      var distFish = Math.hypot(best.x - p0.x, best.y - p0.y);
      var maxFrames = Math.max(300, Math.ceil(distFish / 2.6) * 3);
      for (var i = 0; i < maxFrames; i++) {
        Diving.update(1/60);
        if (Diving.hudData.photos > 0) break;
      }
      window.dispatchEvent(new KeyboardEvent('keyup', { code: keyX }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: keyY }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
      if (Diving.hudData.photos > 0) {
        var key0 = Object.keys(S.photos || {})[0];
        var entry0 = key0 ? S.photos[key0] : null;
        return {
          kinds: Diving.hudData.photos, shots: Diving.hudData.photoShots, harpoons: Diving.debugState.harpoons,
          entry: entry0, hasFish: !!(entry0 && entry0.fishId),
        };
      }
    }
    return { err: 'empty' };
  })()`);
  check('拍照模式能拍下水下生物且对象形状入册', !!(photoWorks && Number(photoWorks.kinds) > 0 && photoWorks.hasFish === true),
    JSON.stringify(photoWorks));
  check('相机模式下按空格只快门不开火', !!(photoWorks && photoWorks.harpoons === 0), 'harpoons=' + (photoWorks && photoWorks.harpoons));

  /* ---------- 2b. 演示拍摄点：靠近浅海点位拍照写入独立字段 ---------- */
  // 路径测试固定鱼群，避免随机攻击将玩家击退到取景范围外。单次同步执行后恢复随机源。
  const demoSpotWorks = await evalPage(`(function(){
    const original = Math.random;
    let seed = 42;
    Math.random = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    try {
      var S = Save.defaultState();
      Diving.start({ S: S });
      Diving.useTool('camera');
      var spots = (typeof DATA !== 'undefined' && DATA.demoPhotoSpots) || [];
      if (!spots.length) return { err: 'no-spots' };
      var sp = spots[0];
      /* 两倍地图后出生到首个点位距离与方向都变了，不能再按住单个方向硬走：
       * 每帧读活坐标按符号选键双向驱动，直到进入 220px 半径；帧预算按
       * 欧氏距离除以巡航速度估算并留三倍余量。 */
      var dist0 = Math.hypot(sp.x - Diving.debugState.player.x, sp.y - Diving.debugState.player.y);
      var maxFrames = Math.max(600, Math.ceil(dist0 / 3.2) * 3);
      var held = {};
      function setKey(code, on) {
        if (!!held[code] === on) return;
        held[code] = on;
        window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: code }));
      }
      for (var f = 0; f < maxFrames; f++) {
        var pl = Diving.debugState.player;
        setKey('KeyA', pl.x > sp.x + 30);
        setKey('KeyD', pl.x < sp.x - 30);
        // 先沿水面游过塔群，在拍摄点上方下潜。
        const targetY = Math.abs(pl.x - sp.x) > 50 ? 140 : sp.y;
        setKey('KeyW', pl.y > targetY + 20);
        setKey('KeyS', pl.y < targetY - 20);
        Diving.update(1 / 60);
        if (Diving.hudData.photoSpotId === sp.id) break;
      }
      setKey('KeyA', false); setKey('KeyD', false); setKey('KeyW', false); setKey('KeyS', false);
      var inRange = Diving.hudData.photoSpotId === sp.id;
      var p = Diving.debugState.player;
      if (inRange) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
        for (var j = 0; j < 30; j++) Diving.update(1/60);
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
      }
      return {
        inRange: inRange, spotId: Diving.hudData.photoSpotId, player: p,
        demo: S.demoPhotos, photos: Diving.hudData.photos, hp: Diving.hudData.hp, finished: Diving.finished,
      };
    } finally { Math.random = original; }
  })()`);
  check('演示拍摄点靠近后可拍照入册', !!(demoSpotWorks && !demoSpotWorks.finished && demoSpotWorks.inRange && demoSpotWorks.demo && demoSpotWorks.demo[demoSpotWorks.spotId]),
    JSON.stringify(demoSpotWorks));

  /* ---------- 3. 潜艇旧工具：按原作删除后不得再被激活 ---------- */
  const subRemoved = await evalPage(`(function(){
    var S = Save.defaultState();
    S.upgrades.sub = 1; // 旧档残留字段只能被忽略，不能重新解锁已删除的工具
    Diving.start({ S: S });
    Diving.useTool('sub');
    for (var i = 0; i < 120; i++) Diving.update(1/60);
    return Diving.activeTool;
  })()`);
  check('旧潜艇工具已删除且 update 不抛错', subRemoved !== 'sub', 'activeTool=' + subRemoved);

  /* ---------- 4. 多阶段 Boss：巨奇虾要打三次 ---------- */
  const phaseWorks = await evalPage(`(function(){
    var S = Save.defaultState();
    Diving.start({ S: { ...S, upgrades: S.upgrades } });
    // 直接进 Boss 战，用 debugState 观察阶段推进
    Diving.start({ S: S, mode: 'boss', bossId: 'giantaniso' });
    var h = Diving.hudData;
    return { phase: h.bossPhase, phases: h.bossPhases };
  })()`);
  check('巨奇虾配置为 3 阶段', phaseWorks && phaseWorks.phases === 3,
    JSON.stringify(phaseWorks));

  const phaseAdvance = await evalPage(`(function(){
    var S = Save.defaultState();
    /* 本段只验「血条打空后推进阶段」，不验走位。用满级狙击枪快速打空第一阶段：
     * 阶段 3 给 Boss 冲锋加上了接触伤害后，站桩用鱼叉磨 24 点血必先被撞死
     * （玩家 3 点血、巨奇虾接触伤害 2 点），那是走位问题不是阶段逻辑问题。 */
    S.upgrades.harpoon = 5;
    S.weapons = { snipe: { level: 5, owned: true } };
    S.equippedWeapon = 'snipe';
    Diving.start({ S: S, mode: 'boss', bossId: 'giantaniso' });
    var seen = [];
    /* 鱼叉朝鼠标方向射，所以每帧都要把准星挪到 Boss 身上，
     * 否则一直朝屏幕中心打，永远打不中会乱游的 Boss。
     * Diving.onClick(x,y) 同时完成「设准星」和「开火」，正合适。 */
    /* 每帧朝 Boss 世界坐标开火。鱼叉飞行要时间，所以循环给足 3000 帧
     * （约 50 秒游戏时间），足够把 24 血打到见底并观察阶段切换。 */
    for (var round = 0; round < 3000 && !Diving.finished; round++) {
      Diving.update(1/60);
      var b = Diving.debugState.boss;
      if (b) {
        Diving.onClick(b.x, b.y);
        var ph = b.phase;
        if (seen[seen.length - 1] !== ph) seen.push(ph);
      }
    }
    var bEnd = Diving.debugState.boss;
    if (bEnd && seen[seen.length - 1] !== bEnd.phase) seen.push(bEnd.phase);
    return { seen: seen, finished: Diving.finished, endHp: bEnd ? bEnd.hp : null };
  })()`);
  const seen = (phaseAdvance && phaseAdvance.seen) || [];
  check('打空血条会推进阶段而不是直接死',
    seen.length >= 2,
    'observed=' + JSON.stringify(seen) + ' endHp=' + (phaseAdvance && phaseAdvance.endHp));

  /* ---------- 4b. 首次击杀 Boss 的掉落结算不能崩 ----------
   * defeatBoss 旧版对图鉴里不存在的掉落鱼种新建对象却不写回存档，
   * bce.count 对 undefined 自增必抛 TypeError，且异常在 finish() 之前
   * 发生，表现为潜水永不结束的软锁。上面的阶段推进测试可能在玩家
   * 先死时就以 finished 退出、根本走不到 defeatBoss，所以这里单独验
   * 一次「空图鉴新档真的把帝王蟹打死」：满级鱼叉缩短击杀时间窗。 */
  const bossKill = await evalPage(`(function(){
    var S = Save.defaultState();
    S.upgrades = { harpoon: 5, tank: 5, fins: 1, light: 5, carry: 1 };
    Diving.start({ S: S, mode: 'boss', bossId: 'kingcrab' });
    var err = null;
    try {
      for (var i = 0; i < 6000 && !Diving.finished; i++) {
        Diving.update(1/60);
        var b = Diving.debugState.boss;
        if (b) Diving.onClick(b.x, b.y);
      }
    } catch (e) { err = String(e); }
    return {
      err: err,
      finished: Diving.finished,
      bossKilled: !!(Diving.result && Diving.result.bossKilled),
      codex: S.codex['kingcrab'] || null,
      ice: S.icebox['kingcrab'] || 0,
    };
  })()`);
  check('首次击杀帝王蟹不抛错、正常结算且掉落入图鉴',
    !!(bossKill && !bossKill.err && bossKill.bossKilled && bossKill.codex && bossKill.codex.count >= 1 && bossKill.ice >= 1),
    JSON.stringify(bossKill));

  /* ---------- 4c. 冰柜满时打死 Boss：不破上限、超出折现 ----------
   * defeatBoss 此前无条件灌入冰柜（注释称不受容量限制），冰柜满时
   * lootCount 会把总条数冲过 DATA.meta.iceboxCap。现口径：图鉴照常计数，
   * 入柜取余量，超出部分按表价折现进 diveCash（result.cash）。 */
  const bossFullBox = await evalPage(`(function(){
    var S = Save.defaultState();
    S.upgrades = { harpoon: 5, tank: 5, fins: 1, light: 5, carry: 1 };
    S.icebox = { sardine: 20 };   // 冰柜已满（上限 20）
    Diving.start({ S: S, mode: 'boss', bossId: 'kingcrab' });
    var err = null;
    try {
      for (var i = 0; i < 6000 && !Diving.finished; i++) {
        Diving.update(1/60);
        var b = Diving.debugState.boss;
        if (b) Diving.onClick(b.x, b.y);
      }
    } catch (e) { err = String(e); }
    var iceTotal = Object.keys(S.icebox).reduce(function (a, k) { return a + (S.icebox[k] || 0); }, 0);
    return {
      err: err,
      bossKilled: !!(Diving.result && Diving.result.bossKilled),
      codex: S.codex['kingcrab'] || null,
      iceKing: S.icebox['kingcrab'] || 0,
      iceTotal: iceTotal,
      cash: Diving.result ? Diving.result.cash : null,
    };
  })()`);
  /* 帝王蟹 lootCash=30000、lootCount=1、表价 20000：满柜时整条折现，
   * result.cash 应为 30000 + 20000 = 50000，图鉴计数 1，冰柜仍 20 条。 */
  check('冰柜满时Boss掉落不破上限且超出折现',
    !!(bossFullBox && !bossFullBox.err && bossFullBox.bossKilled &&
      bossFullBox.codex && bossFullBox.codex.count >= 1 &&
      bossFullBox.iceKing === 0 && bossFullBox.iceTotal === 20 &&
      bossFullBox.cash === 50000),
    JSON.stringify(bossFullBox));

  /* ---------- 5. 裸状态不能崩 ----------
   * 之前 capture() 里对 codex 数字值做归一时，重新读的引用还是替换前的那个，
   * ce.count 直接抛 TypeError 把整帧打断。调用方传一个缺字段的裸状态
   * 就能触发，所以这里专门验一次。 */
  const bareState = await evalPage(`(function(){
    var S = { codex: { sardine: 3 }, icebox: null };   // 故意给残缺状态
    try {
      Diving.start({ S: S });
      for (var i = 0; i < 240; i++) Diving.update(1/60);
      return 'ok';
    } catch (e) { return 'ERR: ' + String(e); }
  })()`);
  check('残缺存档跑起来不抛错', bareState === 'ok', String(bareState));

  /* ---------- 5b. 睡眠/网武器不得对 Boss 造成幻影伤害 ----------
   * 武器表里这两把武器的 dmg 都是 0；旧版发射时用 `w.dmg || 1` 把 0 洗成 1，
   * 而且命中 Boss 时先走伤害分支、后面才判断捕获武器，所以睡眠飞镖或网枪
   * 本应活捉普通鱼，却能一发一发磨掉 Boss 血条。修复后对 Boss 只消耗发射物，
   * 不扣血、不触发阶段，也不能让 Boss 入睡。 */
  const sleepBoss = await evalPage(`(function(){
    var S = Save.defaultState();
    S.weapons = { sleepdart: { level: 1, owned: true } };
    S.equippedWeapon = 'sleepdart';
    Diving.start({ S: S, mode: 'boss', bossId: 'kingcrab' });
    var before = Diving.debugState.boss;
    var hpBefore = before ? before.hp : null;
    var fired = 0;
    for (var i = 0; i < 240 && !Diving.finished; i++) {
      Diving.update(1/60);
      var b = Diving.debugState.boss;
      if (b && i % 30 === 0) { Diving.onClick(b.x, b.y); fired++; }
    }
    var after = Diving.debugState.boss;
    return {
      fired: fired,
      hpBefore: hpBefore,
      hpAfter: after ? after.hp : null,
      phase: after ? after.phase : null,
      finished: Diving.finished,
    };
  })()`);
  check('睡眠武器命中 Boss 不扣血也不推进阶段',
    !!(sleepBoss && sleepBoss.fired > 0 && sleepBoss.hpAfter === sleepBoss.hpBefore && sleepBoss.phase === 1),
    JSON.stringify(sleepBoss));

  /* ---------- 5c. 鲨鱼牙项链增伤必须进入发射伤害 ----------
   * 护符表声明 sharkfang 增加 15% 伤害；旧版derived()虽然算出damage，
   * 但是curWeapon()从未读取，所以项链只是面板展示。步枪Lv.1基础伤害为2，
   * 装备鲨鱼牙后应为2.3；这里通过真实开火后Boss掉血量观察，而不是只读配置。 */
  const fangDamage = await evalPage(`(function(){
    var S = Save.defaultState();
    S.weapons = { rifle: { level: 1, owned: true } };
    S.equippedWeapon = 'rifle';
    S.amulets = { owned: ['sharkfang'], equipped: ['sharkfang'] };
    Diving.start({ S: S, mode: 'boss', bossId: 'kingcrab' });
    var before = Diving.debugState.boss;
    var hpBefore = before ? before.hp : null;
    var fired = false;
    var dealt = null;
    // 瞄准口径须与冰柜那条一致：onClick 收的是画布（屏幕）坐标，实体坐标减相机；
    // 直接拿世界坐标开火会把弹道送到屏幕外（玩家在 (300,200)、Boss 在 (3340,600)）。
    // 且 Boss 会游离，须追踪开火并等命中回执（hp 下降超过 0.01 才算这发入账），
    // 这样 2.3 的期望只绑伤害公式，不绑出生点与游速。
    for (var i = 0; i < 900 && !Diving.finished; i++) {
      Diving.update(1/60);
      var ds = Diving.debugState;
      var b = ds.boss;
      if (!b) continue;
      if (dealt == null && hpBefore != null && (hpBefore - b.hp) > 0.01) dealt = hpBefore - b.hp;
      if (dealt != null) break;
      var p = ds.player;
      if (p && Math.hypot(b.x - p.x, b.y - p.y) < 700 && i % 30 === 0) {
        Diving.onClick(b.x - ds.camera.x, b.y - ds.camera.y);
        fired = true;
      }
    }
    var after = Diving.debugState.boss;
    return {
      fired: fired,
      hpBefore: hpBefore,
      hpAfter: after ? after.hp : null,
      dealt: dealt,
    };
  })()`);
  check('鲨鱼牙项链让步枪单发伤害从2变为2.3',
    !!(fangDamage && fangDamage.fired && fangDamage.dealt != null && Math.abs(fangDamage.dealt - 2.3) < 0.01),
    JSON.stringify(fangDamage));

  /* ---------- 5d. 冰柜已满时被打死的鱼应留在场上 ----------
   * capture() 在冰柜或载重已满时返回false并提示放生；旧版普通命中忽略
   * 返回值并无条件删除鱼，所以提示说放走了、鱼却从场景中消失。修复后
   * 只有capture成功才写f.dead。测试用满冰柜状态对沙丁鱼持续开火，并检查
   * 至少一条普通鱼已经hp<=0但仍在fishList中且没有被标记为dead。
   *
   * 确定性收敛（2026-12-10）：旧写法每帧只挑列表里第一条沙丁鱼瞄准，
   * 而鱼叉有开火冷却且只按瞄准点直飞——第一条鱼常在屏幕外或在飞行
   * 时间内游离弹道，于是整轮 fired=0 假失败（旧版原写法同病）。现改为
   * 每帧选离玩家最近的屏内沙丁鱼、按其当前坐标开火，一发不中下一帧
   * 立刻换最近目标，保持真实开火路径（onClick→fireHarpoon→命中判定）
   * 不变，只把「等哪条鱼游进准星」的随机等待换成确定性追踪。 */
  const fullCapture = await evalPage(`(function(){
    var S = Save.defaultState();
    S.icebox = { sardine: 20 };
    S.carryWeight = 0;
    Diving.start({ S: S, mode: 'normal' });
    // 目标鱼种不限定沙丁鱼：spawnWave 按稀有度加权选种，一潜可能整场刷不出沙丁鱼
    // （探针实测 fired=0 时场上 14 条里没有一条沙丁鱼）。本条要证的是「冰柜满时
    // 致死命中不写 dead」，与鱼种无关，故选屏内最近的活鱼开火。
    var sawDeadHp = false;
    var sawAliveAfterHit = false;
    var fired = 0;
    var offscreenSkipped = 0;
    var maxDeadButPresent = 0;
    var pushedFrames = 0;
    // 确定性收敛：开场鱼群锚点在屏内边缘但成员后拖 45-210px，整批可能仍在屏外（实测
    // fired=0 整轮假失败）。不再等随机游入——从第 0 帧起每帧都朝最近沙丁鱼发真实方向键
    // 把玩家推过去，鱼一进屏内立刻开火；推进与开火同走真实输入路径（键盘位移/onClick）。
    for (var i = 0; i < 2400 && !Diving.finished && !sawAliveAfterHit; i++) {
      Diving.update(1/60);
      var d = Diving.debugState;
      var list = d.fishList || [];
      var present = 0;
      for (var j = 0; j < list.length; j++) {
        if (list[j].hp <= 0) sawDeadHp = true;
        if (list[j].hp <= 0 && !list[j].dead) { sawAliveAfterHit = true; present++; }
      }
      if (present > maxDeadButPresent) maxDeadButPresent = present;
      if (sawAliveAfterHit) break;
      /* 选离玩家最近的屏内活鱼开火：鱼叉速度 900px/s，目标横移远小于弹道追踪
       * 误差；冷却约 0.4~0.9s，2400 帧足够数十发。 */
      var px = d.player ? d.player.x : 0, py = d.player ? d.player.y : 0;
      var best = null, bestDist = 1e9;
      for (var k = 0; k < list.length; k++) {
        var f = list[k];
        if (f.hp <= 0) continue;
        var sx = f.x - d.camera.x, sy = f.y - d.camera.y;
        if (!(sx >= 0 && sx < 1280 && sy >= 0 && sy < 720)) { offscreenSkipped++; continue; }
        var dist = Math.hypot(f.x - px, f.y - py);
        if (dist < bestDist) { bestDist = dist; best = { sx: sx, sy: sy }; }
      }
      if (best) { Diving.onClick(best.sx, best.sy); fired++; }
      else {
        /* 把玩家推向最近的（可能在屏外的）活鱼：方向键是真实输入路径
         * （窗口 keydown 监听 → onKeyDown 置 keys[code] → update 位移），不是改坐标。
         * 公开接口 Diving.onKey 只处理 Space/F/C、不登记方向键，故不能用它推进。 */
        var near = null, nearDist = 1e9;
        for (var m = 0; m < list.length; m++) {
          var ff = list[m];
          if (ff.hp <= 0) continue;
          var dd = Math.hypot(ff.x - px, ff.y - py);
          if (dd < nearDist) { nearDist = dd; near = ff; }
        }
        if (near) {
          pushedFrames++;
          var mk = (code) => window.dispatchEvent(new KeyboardEvent('keydown', { code: code, key: code === 'KeyA' ? 'a' : code === 'KeyD' ? 'd' : code === 'KeyW' ? 'w' : 's', bubbles: true }));
          var uk = (code) => window.dispatchEvent(new KeyboardEvent('keyup', { code: code, key: code === 'KeyA' ? 'a' : code === 'KeyD' ? 'd' : code === 'KeyW' ? 'w' : 's', bubbles: true }));
          if (near.x > px + 20) { mk('KeyD'); } else if (near.x < px - 20) { mk('KeyA'); } else { uk('KeyD'); uk('KeyA'); }
          if (near.y > py + 20) { mk('KeyS'); } else if (near.y < py - 20) { mk('KeyW'); } else { uk('KeyS'); uk('KeyW'); }
        }
      }
    }
    ['KeyA', 'KeyD', 'KeyW', 'KeyS'].forEach(function (c) {
      window.dispatchEvent(new KeyboardEvent('keyup', { code: c, key: c === 'KeyA' ? 'a' : c === 'KeyD' ? 'd' : c === 'KeyW' ? 'w' : 's', bubbles: true }));
    });
    var finalList = Diving.debugState.fishList || [];
    var deadButPresent = 0;
    for (var n = 0; n < finalList.length; n++) if (finalList[n].hp <= 0 && !finalList[n].dead) deadButPresent++;
    return {
      sawDeadHp: sawDeadHp,
      sawAliveAfterHit: sawAliveAfterHit,
      deadButPresent: deadButPresent,
      maxDeadButPresent: maxDeadButPresent,
      fired: fired,
      hitCount: offscreenSkipped + pushedFrames,
      fishCount: finalList.length,
      codexSardine: S.codex && S.codex.sardine ? S.codex.sardine.count : null,
      iceTotal: Object.keys(S.icebox).reduce(function (sum, k) { return sum + (S.icebox[k] || 0); }, 0),
    };
  })()`);
  check('冰柜已满时被击杀的鱼不会被捕获删除',
    !!(fullCapture && fullCapture.sawDeadHp && fullCapture.sawAliveAfterHit && fullCapture.iceTotal === 20),
    JSON.stringify(fullCapture));

  /* ---------- 5e. 生存线等级夹紧：旧档超限值不能继续放大氧气上限 ----------
   * 氧气上限不在 debugState 里，而在真实 HUD 数据通道 hudData 中，所以这里读取
   * hudData.oxygenMax，并比较满级种子与超限种子，避免测试读取不存在的调试字段。 */
  const clampedSurvival = await evalPage(`(function(){
    function probe(levels){
      var S = Save.defaultState();
      S.day = 1;
      S.cash = 0;
      S.upgrades = Object.assign({}, levels);
      S.weapons = { harpoon: { level: 1, owned: true } };
      S.equippedWeapon = 'harpoon';
      S.amulets = { owned: [], equipped: [] };
      Diving.start({ S: S, mode: 'normal' });
      var hud = Diving.hudData || {};
      return { oxygenMax: hud.oxygenMax, carryCap: hud.carryCap };
    }
    var maxed = probe({ harpoon: 5, tank: 5, fins: 5, light: 5, carry: 5 });
    var over = probe({ harpoon: 99, tank: 99, fins: 99, light: 99, carry: 99 });
    return { maxed: maxed, over: over };
  })()`);
  check('生存线超限等级被夹紧到五级口径',
    !!(clampedSurvival && clampedSurvival.maxed.oxygenMax === 260 && clampedSurvival.over.oxygenMax === 260 &&
      clampedSurvival.maxed.carryCap === clampedSurvival.over.carryCap),
    JSON.stringify(clampedSurvival));

  /* ---------- 6. 截图留证 ---------- */
  await evalPage(`(function(){
    var S = Save.defaultState();
    S.quests.done = { q2: 1 };
    Diving.start({ S: S, mode: 'boss', bossId: 'giantaniso' });
    for (var i = 0; i < 180; i++) Diving.update(1/60);
    Diving.useTool('drone');
    for (var j = 0; j < 60; j++) Diving.update(1/60);
    var c = document.getElementById('game-canvas');
    var ctx = c.getContext('2d');
    Diving.render(ctx);
  })()`);
  await s.shot('tools_boss_phase');

  s.finish('TOOLS DONE');
} catch (e) {
  console.error('FAIL', String(e));
  process.exitCode = 1;
} finally {
  await s.close();
}
