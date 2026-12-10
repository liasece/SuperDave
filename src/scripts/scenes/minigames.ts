/**
 * 迷你游戏场景 — 由旧 src/js/minigames.js 迁入，行为与数值逐条对齐。
 *
 * 七款小游戏（Leah 跑酷 / GYAO 宠物 / 太空射击 / 鲨鱼牙 / 寄居蟹找珍珠 /
 * 卡片配对 / 海马赛跑）共用一个入口：start({ S, id }) 按
 * deps.data.minigames 里对应 def 的 control 分发到 init*，update/render
 * 再按同一 control 分发；结束时把最高分写进 S.miniGames.best[id]，
 * 赌局统一用鱼人币结算（注金/2 倍返还/每日上限读 def.gamble）。
 * 海马赛跑开局先查登记册（S.miniGames.seahorseRegistry），没登记直接
 * 以 not-registered 结算；焦点在窗口时本模块自绑 keydown/keyup，
 * endGame 时解绑，stop() 走 endGame(false) 同路。
 *
 * 与旧版的差异只有依赖入口：DATA/UI/Save/Actors 改走 SceneDeps 注入
 * （deps.data / deps.ui / deps.save / deps.actors），存在性判断改为
 * 对 deps 方法的 typeof 检查；不再挂 window.Minigames（组合根按 A11
 * 统一登记）。每局私有状态 st 为宽松袋子，字段面以 debugState 为准。
 */
import type { SceneDeps } from '../support/ports';
import type { GameState, MinigameDef } from '../support/types';

/** 一局结算（result getter；bet/payout/wonCoin 为赌局三元组，练习局为 0）。 */
export interface MinigameResult {
  id: string | null;
  score: number;
  win: boolean;
  bet: number;
  payout: number;
  wonCoin: number;
  reason?: string;
}

/** 每局私有状态袋：七个 init* 各自写入自己那组字段，读侧按 control 分发。 */
export interface MiniSt {
  [key: string]: any;
}

/** debugState 快照字段面（A16，与旧 getter 逐字段一致）。 */
export interface MinigameDebugState {
  id: string | null;
  control: string | null;
  finished: boolean;
  score: number;
  player: { x: number; y: number; vy: number; onGround: boolean } | null;
  cards: Array<{ icon: string; x: number; y: number; w: number; h: number; flipped: boolean; matched: boolean }> | null;
  bet: number;
  payout: number;
  wonCoin: number;
  fishmanCoin: number;
  daily: { wins: number; coinsWon: number };
  seahorseRegistry: { registered: string[]; bonusGranted: boolean };
  activeSeahorse: string | null;
  tooth: { enemyNum: number; round: number; roundsTotal: number; need: number } | null;
  pearl: { x: number; found: boolean; px: number } | null;
  race: { pos: number; mash: number; rank: number; speedMult: number; finished: boolean } | null;
}

export interface MinigamesApi {
  start(opts: { S: GameState; id?: string }): void;
  update(dt: number): void;
  render(ctx: CanvasRenderingContext2D): void;
  onKey(e: KeyboardEvent): void;
  onClick(x: number, y: number): void;
  stop(): void;
  readonly finished: boolean;
  readonly result: MinigameResult | null;
  readonly hudData: { id: string | null; control: string | null; score: number; over: boolean };
  readonly debugState: MinigameDebugState;
}

export function createMinigames(deps: SceneDeps): MinigamesApi {
  const W = 1280, H = 720;

  let S: GameState | null = null;
  let id: string | null = null;             // 当前游戏 id
  let control: string | null = null;        // 当前游戏的控制类型
  let finished = false;
  let result: MinigameResult | null = null;
  let score = 0;
  let t = 0;                 // 本局计时
  let over = false;
  let keys: Record<string, boolean> = {};
  let listenersBound = false;

  /* 各游戏私有状态：一局一包，字段由七个 init* 按 control 写入，
   * 下标签名收口为宽松袋子（字段面以 debugState 为准，见文件头）。 */
  let st: MiniSt = {};

  /* 模型帧/SVG/占位三级管道统一走 window.Actors（actors.js）：
   * 本文件不再自带 drawSprite/img——此前那份拷贝零调用方、与统一管道
   * 双轨维护，现七款游戏全部直调 Actors 后删除，避免再度分叉。 */
  function toast(msg: string, type?: string) { if (deps.ui && typeof deps.ui.toast === 'function') deps.ui.toast(msg, type); }

  function clamp(v: number, a: number, b: number) { return v < a ? a : (v > b ? b : v); }

  /* ================= 启动 ================= */
  function gameDef(): MinigameDef | null {
    return (deps.data && deps.data.minigames) ? (deps.data.minigames.find(m => m.id === id) ?? null) : null;
  }
  /* 赌局配置只从 DATA.minigames[].gamble 读取。旧实现在 start/endGame 里硬编码
   * 卡片配对押 2000円并按 S.cash 结算，鲨鱼牙与寄居蟹则完全不下注；
   * 现在三款赌局统一用鱼人币、2 倍总返还和每日上限，避免多处口径漂移。 */
  function gambleCfg(): NonNullable<MinigameDef['gamble']> | null {
    const def = gameDef();
    return (def && def.gamble && typeof def.gamble === 'object') ? def.gamble : null;
  }
  function ensureMiniState() {
    if (!S) return null;
    if (!S.miniGames || typeof S.miniGames !== 'object') {
      S.miniGames = { best: {}, unlocked: {}, fishmanCoin: 0, daily: {}, seahorseRegistry: { registered: [], bonusGranted: false } };
    }
    if (!S.miniGames.best || typeof S.miniGames.best !== 'object') S.miniGames.best = {};
    if (!S.miniGames.unlocked || typeof S.miniGames.unlocked !== 'object') S.miniGames.unlocked = {};
    if (!isFinite(Number(S.miniGames.fishmanCoin))) S.miniGames.fishmanCoin = 0;
    if (!S.miniGames.daily || typeof S.miniGames.daily !== 'object') S.miniGames.daily = {};
    if (!S.miniGames.seahorseRegistry || typeof S.miniGames.seahorseRegistry !== 'object') {
      S.miniGames.seahorseRegistry = { registered: [], bonusGranted: false };
    }
    if (!Array.isArray(S.miniGames.seahorseRegistry.registered)) S.miniGames.seahorseRegistry.registered = [];
    return S.miniGames;
  }
  function dailyRecord(gameId: string) {
    const mg = ensureMiniState();
    if (!mg) return { wins: 0, coinsWon: 0 };
    const dayKey = String((S && S.day) || 1);
    if (!mg.daily[dayKey] || typeof mg.daily[dayKey] !== 'object') mg.daily[dayKey] = {};
    if (!mg.daily[dayKey][gameId] || typeof mg.daily[dayKey][gameId] !== 'object') mg.daily[dayKey][gameId] = { wins: 0, coinsWon: 0 };
    return mg.daily[dayKey][gameId];
  }
  function saveNow() { if (S && deps.save && typeof deps.save.save === 'function') deps.save.save(S); }

  function start(opts: { S: GameState; id?: string }): void {
    S = opts.S;
    id = opts.id || 'leah';
    const def = gameDef();
    control = def ? def.control : 'jump';
    finished = false; result = null; score = 0; t = 0; cntT = 0; over = false;
    st = {};
    ensureMiniState();
    st.bet = 0; st.payout = 0; st.wonCoin = 0;

    if (control === 'jump') initRunner();
    else if (control === 'feed') initPet();
    else if (control === 'shoot') initShooter();
    else if (control === 'tap') initRhythm();
    else if (control === 'dodge') initDodge();
    else if (control === 'flip') initCards();
    else if (control === 'mash') initRace();
    else initRunner();

    /* 海马赛跑需要先登记：登记册在据点游戏厅面板里维护（main.js registerSeahorse）。
     * 没有登记就直接拒绝开局，避免玩家绕开原作的登记—参赛链。 */
    if (def && def.requiresSeahorseRegistration) {
      const mg = ensureMiniState();
      const registered = (mg && mg.seahorseRegistry.registered) || [];
      if (!registered.length) {
        finished = true;
        result = { id, score: 0, win: false, bet: 0, payout: 0, wonCoin: 0, reason: 'not-registered' };
        toast('先在游戏厅登记一匹海马，再来参加海马赛跑', 'bad');
        return;
      }
      st.activeSeahorse = registered[registered.length - 1];
      /* 名次只放大连打推进项，不改变拦杆速度：原作只有「高等级更强」的定性描述，
       * 系数 1 + 0.15×(rank−1) 为演示校准，rank 查不到时回退 1 级保证旧登记册可跑。 */
      const horseDef = (deps.data && Array.isArray(deps.data.seahorses))
        ? deps.data.seahorses.find(h => h && h.id === st.activeSeahorse) : null;
      const rankRaw = Math.round(Number(horseDef && horseDef.rank) || 1);
      st.rank = Math.min(4, Math.max(1, rankRaw));
      st.speedMult = 1 + 0.15 * (st.rank - 1);
    }

    /* 赌局开局：鱼人币不足、今日赢局数到顶或今日赢得鱼人币到顶时只开练习局。
     * 余额等值注金的精确钳制留给开局后按剩余额度计算，保证日上限口径不被单局击穿。 */
    const g = gambleCfg();
    if (g && S) {
      const mg = ensureMiniState();
      const rec = dailyRecord(id as string);
      const stake = Math.max(0, Math.round(Number(g.stake) || 0));
      const mult = Math.max(1, Number(g.payoutMult) || 2);
      const winLimit = Math.max(0, Math.round(Number(g.dailyWinLimit) || 0));
      const coinLimit = Math.max(0, Math.round(Number(g.dailyCoinLimit) || 0));
      st.gamble = { stake, payoutMult: mult, dailyWinLimit: winLimit, dailyCoinLimit: coinLimit, currency: g.currency || 'fishmanCoin' };
      if (stake > 0 && mg && (rec.wins || 0) < winLimit && (rec.coinsWon || 0) < coinLimit && mg.fishmanCoin >= 1) {
        const affordable = Math.floor(Number(mg.fishmanCoin) || 0);
        const roomByCoin = coinLimit > 0 ? Math.floor(Math.max(0, coinLimit - (rec.coinsWon || 0)) / Math.max(1, mult - 1)) : stake;
        const take = Math.max(1, Math.min(stake, affordable, roomByCoin > 0 ? roomByCoin : stake));
        mg.fishmanCoin -= take;
        st.bet = take;
        st.stake = stake;
        saveNow();
        toast('押注 ' + take + ' 鱼人币：赢局返还 ' + (take * mult) + ' 鱼人币', 'info');
      } else {
        toast('鱼人币不足或今日上限已到，本局为练习局', 'info');
      }
    }
    bindListeners();
  }

  function endGame(win: boolean): void {
    if (finished) return;
    finished = true;
    const g = gambleCfg();
    let payout = 0;
    let wonCoin = 0;
    if (S) {
      const mg = ensureMiniState();
      if (mg) {
        const best = mg.best || {};
        best[id as string] = Math.max(best[id as string] || 0, score);
        mg.best = best;
        /* 赢局返还按开局注金倍数结算到鱼人币，输了注金不退；
         * 练习局（bet=0）不赔付，避免空手刷局变提款机。 */
        if (win && st && st.bet > 0 && g) {
          const mult = Math.max(1, Number(g.payoutMult) || 2);
          const rec = dailyRecord(id as string);
          const coinLimit = Math.max(0, Math.round(Number(g.dailyCoinLimit) || 0));
          const gross = Math.round(st.bet * mult);
          const profit = Math.max(0, gross - st.bet);
          const room = coinLimit > 0 ? Math.max(0, coinLimit - (rec.coinsWon || 0)) : profit;
          const cappedProfit = Math.min(profit, room);
          payout = st.bet + cappedProfit;
          wonCoin = cappedProfit;
          mg.fishmanCoin = Math.max(0, Math.round(Number(mg.fishmanCoin) || 0)) + payout;
          rec.wins = (rec.wins || 0) + (cappedProfit > 0 ? 1 : 0);
          rec.coinsWon = (rec.coinsWon || 0) + cappedProfit;
          st.payout = payout; st.wonCoin = wonCoin;
          toast('赢了，返还 ' + payout + ' 鱼人币', 'good');
        }
        /* 海马完赛一次后发放贾氏海马一次：原作口径是登记后参赛一次而非必须获胜。
         * 冲线或撞栏都会先置 seahorseFinished 再结算；中途 stop 不置标记，所以两种完赛路径统一只认该标记。 */
        if (id === 'seahorse' && st && st.seahorseFinished && mg.seahorseRegistry && !mg.seahorseRegistry.bonusGranted) {
          if (mg.seahorseRegistry.registered.indexOf('j_gould_seahorse') < 0) {
            mg.seahorseRegistry.registered.push('j_gould_seahorse');
          }
          mg.seahorseRegistry.bonusGranted = true;
          toast('登记参赛完成，贾氏海马已加入登记册', 'good');
        }
        saveNow();
      }
    }
    /* #99 完局反馈（DOM 侧）：成功星爆金字 / 失败灰化下沉，纯视觉不延迟 finished，
     * 不改变 main.js「finished 即 goHub」的收尾时机。赌局赢局原有 toast 保留。 */
    try {
      if (deps.ui && typeof deps.ui.feedbackBurst === 'function') deps.ui.feedbackBurst(!!win);
    } catch (e) { /* UI 未就绪时跳过反馈，不影响结算 */ }
    result = { id, score, win: !!win, bet: (st && st.bet) || 0, payout: payout || (st && st.payout) || 0, wonCoin: wonCoin || (st && st.wonCoin) || 0 };
    unbindListeners();
  }

  function stop() { if (!finished) endGame(false); }

  /* ================= 输入 ================= */
  function bindListeners() {
    if (listenersBound) return;
    listenersBound = true;
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
  }
  function unbindListeners() {
    if (!listenersBound) return;
    listenersBound = false;
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
  }
  function onKeyDown(e: KeyboardEvent) { keys[e.code] = true; onKey(e); }
  function onKeyUp(e: KeyboardEvent) { keys[e.code] = false; }
  function onKey(e: KeyboardEvent) {
    /* 跑酷跳跃条件必须是在地面上：旧版写 `!onGround` 导致只有在空中按空格才生效，
     * 落地后按空格毫无反应，玩家几乎跳不过第一块障碍。 */
    if (control === 'jump' && e.code === 'Space' && st.player && st.player.onGround) {
      st.player.vy = -520; st.player.onGround = false; e.preventDefault();
    }
    if (control === 'feed' && ['Digit1','Digit2','Digit3'].includes(e.code)) {
      feed(e.code); e.preventDefault();
    }
    if (control === 'shoot' && e.code === 'Space') { shoot(); e.preventDefault(); }
    if (control === 'tap') {
      if (['Digit1','Digit2','Digit3','Digit4'].includes(e.code)) { tap(e.code); e.preventDefault(); }
    }
    if (control === 'dodge' && e.code === 'Space') { dodgeDig(); e.preventDefault(); }
    if (control === 'flip') { /* 翻牌用鼠标 */ }
    if (control === 'mash' && e.code === 'Space') { st.mash = (st.mash || 0) + 1; e.preventDefault(); }
  }
  function onClick(x: number, y: number) {
    if (control === 'flip') flipAt(x, y);
    if (control === 'dodge') { st.px = clamp(x, 40, W - 40); }
  }

  /* ================= 游戏 1：Leah's Run（跑酷） ================= */
  function initRunner() {
    st.player = { x: 200, y: H - 160, vy: 0, onGround: true };
    st.obs = []; st.coins = []; st.spawnT = 0; st.coinT = 0;
    st.dist = 0; st.speed = 380;
    st.walkT = 0; // 行走步态时钟（秒）：只在地面累进，见 updateRunner
  }
  function updateRunner(dt: number) {
    const p = st.player;
    p.vy += 1400 * dt; p.y += p.vy * dt;
    if (p.y >= H - 160) { p.y = H - 160; p.vy = 0; p.onGround = true; }
    /* walkT 只在地面累进：沿用原 t*(st.speed/380) 的速率口径，但改为按
     * 真实帧步长 dt 累积——速度随时间变化（st.speed 每秒 +8）时相位才
     * 连续，空中则冻结当前相位，落地后在同一相位续跑而不跳变。 */
    if (p.onGround) st.walkT = (st.walkT || 0) + dt * (st.speed / 380);
    st.dist += st.speed * dt; st.speed += 8 * dt;
    st.spawnT -= dt; st.coinT -= dt;
    if (st.spawnT <= 0) { st.obs.push({ x: W + 40, w: 40 + Math.random() * 30, h: 50 + Math.random() * 60 }); st.spawnT = 0.9 + Math.random() * 0.7; }
    if (st.coinT <= 0) { st.coins.push({ x: W + 40, y: H - 220 - Math.random() * 120 }); st.coinT = 0.6 + Math.random() * 0.5; }
    for (const o of st.obs) o.x -= st.speed * dt;
    for (const c of st.coins) c.x -= st.speed * dt;
    st.obs = st.obs.filter(o => o.x > -80);
    st.coins = st.coins.filter(c => c.x > -40);
    // 碰撞
    for (const o of st.obs) {
      if (p.x + 30 > o.x && p.x < o.x + o.w && p.y + 40 > H - 160 - o.h + 40) { endGame(false); return; }
    }
    for (const c of st.coins) {
      if (Math.abs(c.x - p.x) < 40 && Math.abs(c.y - p.y) < 50) {
        c.dead = true; score += 10;
        /* #92 奖励飞入（小游戏侧接线）：金币沿弧线飞向 HUD 落点，路径闭环 */
        try {
          if (deps.ui && typeof deps.ui.rewardFly === 'function') deps.ui.rewardFly({ from: { x: c.x, y: c.y }, text: '+10' });
        } catch (e) { /* 飞入失败不影响计分 */ }
      }
    }
    st.coins = st.coins.filter(c => !c.dead);
    score = Math.max(score, Math.floor(st.dist / 10));
    if (st.dist > 6000) endGame(true);
  }
  function renderRunner(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#0a3d5c'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1b4f72'; ctx.fillRect(0, H - 120, W, 120);
    // 障碍：保留原矩形打法边界，只补箱面分色与描边，让它读起来是
    // 可跳箱子而不是一整块红色遮罩；尺寸/落点与旧绘制逐像素一致。
    for (const o of st.obs) {
      const oy = H - 120 - o.h;
      ctx.fillStyle = '#b5453c'; ctx.fillRect(o.x, oy, o.w, o.h);
      ctx.fillStyle = '#d97b6a'; ctx.fillRect(o.x, oy, o.w, Math.min(10, o.h));
      ctx.strokeStyle = '#5c211c'; ctx.lineWidth = 3; ctx.strokeRect(o.x, oy, o.w, o.h);
      ctx.strokeStyle = 'rgba(92,33,28,0.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(o.x, oy + o.h); ctx.lineTo(o.x + o.w, oy); ctx.stroke();
    }
    /* 障碍画在玩家之前：跳跃中与箱子重叠时人应盖住箱子（人在空中、箱子在地面平面之后），旧版障碍后画会把人藏到箱子后面；金币留在最后画，吃币一帧不被箱子挡。 */
    // 玩家：Dave 行走模型。feet 锚在玩家 x 与脚底 y+50（旧色块底边），
    // 模型尺寸只是画面放大量，不进入碰撞——碰撞仍用旧 40×50 判定盒。
    // pose 恒传 'walk'、tSec 传累进的 st.walkT：空中 walkT 不推进，相位
    // 冻结在起跳瞬间，落地后在同一相位续跑；shadow 仍按 onGround 传入。
    // st.speed 起始 380 px/s 且每秒 +8，滚动速度远大于按步长标定的一轮
    // 行进距离，残余滑步是可接受的取舍——speed 同时决定障碍横移与本局
    // 难度，不在此为贴合步态而改动。
    if (deps.actors && typeof deps.actors.drawCharacter === 'function') {
      deps.actors.drawCharacter(ctx, 'dave', 'walk', {
        x: st.player.x + 20, y: st.player.y + 50, w: 72, h: 92,
        anchor: 'feet', tSec: st.walkT || 0, shadow: st.player.onGround,
      });
    }
    // 金币：统一走星形图标入口（模型→SVG→占位三级回退由 Actors 内部处理）。
    // drawIcon 是 topleft 锚：给 (x-17, y-17) 让图标中心落在旧金币圆心上，
    // 34px 只是视觉边界，吃币判定仍在 updateRunner 里按中心点 40/50 距离。
    for (const c of st.coins) {
      if (deps.actors && typeof deps.actors.drawIcon === 'function') {
        deps.actors.drawIcon(ctx, 'ui:icon_star', c.x - 17, c.y - 17, 34, t);
      }
    }
    hudText(ctx, "Leah's Run  分数 " + score + '  距离 ' + Math.floor(st.dist));
  }

  /* ================= 游戏 2：GYAO!（虚拟宠物） ================= */
  function initPet() {
    st.hunger = 60; st.happy = 60; st.energy = 60; st.ticks = 0;
  }
  function feed(code: string) {
    if (code === 'Digit1') { st.hunger = clamp(st.hunger + 20, 0, 100); st.happy = clamp(st.happy + 5, 0, 100); }
    if (code === 'Digit2') { st.happy = clamp(st.happy + 20, 0, 100); st.energy = clamp(st.energy - 5, 0, 100); }
    if (code === 'Digit3') { st.energy = clamp(st.energy + 25, 0, 100); }
    score += 5;
  }
  function updatePet(dt: number) {
    st.ticks += dt;
    st.hunger = clamp(st.hunger - 4 * dt, 0, 100);
    st.happy = clamp(st.happy - 3 * dt, 0, 100);
    st.energy = clamp(st.energy - 3 * dt, 0, 100);
    /* 分数取「喂食攒分」与「三维状态平均」的较高者：旧版每帧直接赋值覆盖，
     * feed() 里 +5 的喂食奖励下一帧就被状态平均值冲掉，喂得再勤也不涨分。 */
    score = Math.max(score, Math.floor((st.hunger + st.happy + st.energy) / 3));
    if (st.ticks > 40) endGame(true);
  }
  function renderPet(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#123a52'; ctx.fillRect(0, 0, W, H);
    // 宠物：jellyfish 模型自带钟体脉冲动画，并用 sin 把 w/h 一宽一窄 reciprocal
    // 挤压，复现毫米水母「胀—缩」呼吸感。两路同周期：程序化 sin(t×1.8) 周期 3.49 秒，
    // 模型侧以 t×0.57 喂入（水母模型周期 2.0 秒，2.0/0.57≈3.5 秒），原直喂 t 时
    // 模型以 5 倍速于程序化挤压收缩、本体像在抖动。
    // 旧绿色圆盘直径 180，这里取 230×230 居中于旧圆心，视觉略大但不改判定——
    // 本游戏没有位置判定，状态条/喂食键全部不动。squash 只读 t，不写状态。
    if (deps.actors && typeof deps.actors.draw === 'function') {
      const pu = 1 + Math.sin(t * 1.8) * 0.13;
      deps.actors.draw(ctx, 'fish:jellyfish', {
        x: W / 2, y: H / 2, w: 230 * pu, h: 230 * (2 - pu), anchor: 'center', tSec: t * 0.57,
      });
    }
    // 状态条
    bar(ctx, 60, 60, '饱食', st.hunger); bar(ctx, 60, 100, '心情', st.happy); bar(ctx, 60, 140, '精力', st.energy);
    hudText(ctx, 'GYAO!  1喂食 2玩耍 3睡觉  存活 ' + Math.max(0, Math.ceil(40 - st.ticks)) + 's');
  }

  /* ================= 游戏 3：Space Diver（太空射击） ================= */
  function initShooter() {
    st.px = W / 2; st.py = H - 100; st.bullets = []; st.enemies = []; st.spawnT = 0;
  }
  function shoot() { st.bullets.push({ x: st.px, y: st.py - 20, vy: -700 }); }
  function updateShooter(dt: number) {
    if (keys['ArrowLeft'] || keys['KeyA']) st.px -= 400 * dt;
    if (keys['ArrowRight'] || keys['KeyD']) st.px += 400 * dt;
    st.px = clamp(st.px, 40, W - 40);
    st.spawnT -= dt;
    if (st.spawnT <= 0) {
      // species 只决定绘制模型，不进判定：命中盒固定 ±30、撞机盒固定 ±40。
      const species = ['sardine', 'clownfish', 'pufferfish', 'mackerel', 'jellyfish'];
      st.enemies.push({ x: 100 + Math.random() * (W - 200), y: -40, vy: 120 + Math.random() * 80, species: species[Math.floor(Math.random() * species.length)] });
      st.spawnT = 0.7;
    }
    for (const b of st.bullets) b.y += b.vy * dt;
    for (const e of st.enemies) e.y += e.vy * dt;
    st.bullets = st.bullets.filter(b => b.y > -20);
    st.enemies = st.enemies.filter(e => e.y < H + 40);
    // 命中
    for (const b of st.bullets) for (const e of st.enemies) {
      if (Math.abs(b.x - e.x) < 30 && Math.abs(b.y - e.y) < 30) { e.dead = true; b.dead = true; score += 20; }
    }
    st.bullets = st.bullets.filter(b => !b.dead);
    st.enemies = st.enemies.filter(e => !e.dead);
    // 玩家被撞到
    for (const e of st.enemies) if (Math.abs(e.x - st.px) < 40 && Math.abs(e.y - st.py) < 40) { endGame(false); return; }
    if (score >= 400) endGame(true);
  }
  function renderShooter(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#020a12'; ctx.fillRect(0, 0, W, H);
    // 飞船：rocket 模型鼻锥默认朝上（+Y 的锥尖，见其 builder 注释），
    // 本作没有速度变量、子弹恒直射向上，倾斜只跟水平输入方向：px 变化率
    // 经 dt 归一后夹到 ±0.32 rad——打 A/左键向左倾、D/右键向右倾。
    // 用本帧 px 与上帧保存值算倾斜、再回写入只读缓存，不碰物理状态。
    if (deps.actors && typeof deps.actors.draw === 'function') {
      const prev = isFinite(st.prevPx) ? st.prevPx : st.px;
      let tilt = 0;
      if (st.bullets || st.enemies) tilt = clamp((prev - st.px) * 0.0016, -0.32, 0.32);
      st.prevPx = st.px;
      deps.actors.draw(ctx, 'ui:icon_rocket', {
        x: st.px, y: st.py + 15, w: 64, h: 80, anchor: 'center', rot: tilt, tSec: t,
      });
    }
    ctx.fillStyle = '#ffcf5c'; for (const b of st.bullets) ctx.fillRect(b.x - 3, b.y - 10, 6, 16);
    // 敌人：旧红色矩形 40×30 的位置不变，改绘鱼模型居中覆盖其范围。
    // spawn 时写入的 species 决定种类、缺省（旧存档/测试构造）回退 sardine，
    // 敌人下落方向恒向下：模型朝左（HEAD_LEFT=-1）需 rotate 90° 让头朝下，
    // rot=π/2 即上→下（与 canvas rotate 方向：正角顺时针，上箭头转正指下）。
    for (const e of st.enemies) {
      if (deps.actors && typeof deps.actors.draw === 'function') {
        deps.actors.draw(ctx, 'fish:' + (e.species || 'sardine'), {
          x: e.x, y: e.y, w: 56, h: 40, anchor: 'center', rot: Math.PI / 2, tSec: t,
        });
      }
    }
    hudText(ctx, 'Space Diver  分数 ' + score + '  目标 400');
  }

  /* ================= 游戏 4：鲨鱼牙（四颗一组数余数） =================
   * 玩法按原作口径实现：双方轮流报数，四颗一组数完后把剩下牙数报出来；
   * 当前手必须用「四减对方报数」回应，回应正确才继续，错误或超时记负。
   * 对手每轮先报一个 1–3 的余数，玩家只能按 Digit1–Digit3 回应，
   * 正确回应得 15 分并进入下一轮，16 轮完成判赢。 */
  function initRhythm() {
    st.roundsTotal = 16; st.round = 0; st.myTurn = false; st.enemyNum = 0; st.state = 'wait'; st.stateT = 1.0;
    st.cur = null; st.seq = []; st.idx = 0; st.nextT = 1.2; st.hitWindow = 0.5;
    nextToothRound();
  }
  function nextToothRound() {
    st.enemyNum = 1 + Math.floor(Math.random() * 3);
    st.myTurn = true; st.state = 'player'; st.stateT = 3;
  }
  function tap(code: string) {
    if (control !== 'tap' || finished) return;
    if (!st.myTurn || st.state !== 'player') return;
    const need = 4 - st.enemyNum;
    const pressed = code === 'Digit1' ? 1 : code === 'Digit2' ? 2 : code === 'Digit3' ? 3 : code === 'Digit4' ? 4 : 0;
    if (!pressed) return;
    if (pressed === need) {
      score += 15;
      st.round++;
      st.myTurn = false; st.state = 'wait'; st.stateT = 0.6;
      toast('回应正确：' + need + ' = 4 − ' + st.enemyNum, 'good');
    } else {
      score = Math.max(0, score - 5);
      toast('对手报了 ' + st.enemyNum + '，你应该按 ' + need, 'bad');
      endGame(false);
    }
    if (st.round >= st.roundsTotal) endGame(true);
  }
  function updateRhythm(dt: number) {
    if (!st.myTurn && st.state === 'wait') {
      st.stateT -= dt;
      if (st.stateT <= 0) {
        if (st.round >= st.roundsTotal) { endGame(true); return; }
        nextToothRound();
      }
      return;
    }
    if (st.state === 'player') {
      st.stateT -= dt;
      if (st.stateT <= 0) { toast('数牙超时了', 'bad'); endGame(false); }
    }
  }
  function renderRhythm(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#0d2a3d'; ctx.fillRect(0, 0, W, H);
    // 大白鲨：side-profile 模型朝左（HEAD_LEFT=-1），旧版黄圆牌正好在
    // 屏幕中央 (W/2, 380)、直径 180。把鲨鱼头居中对到黄圆同一锚点、
    // 整鲨约 520×220 横置——头落在牌左、牌数字正压在口腔区，
    // 视觉上是「鲨鱼张口含着牙数牌」。整鲨长尾会穿出左右边距，靠
    // y=380 的深色背景与 hud 顶栏自然裁切（不另加 clip，保持旧牌可读）。
    if (deps.actors && typeof deps.actors.draw === 'function') {
      deps.actors.draw(ctx, 'fish:greatwhite', {
        x: W / 2, y: 380, w: 520, h: 220, anchor: 'center', tSec: t,
      });
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#dceef7'; ctx.font = 'bold 28px sans-serif';
    ctx.fillText('鲨鱼牙', W / 2, 160);
    ctx.font = '20px sans-serif'; ctx.fillStyle = '#9fc4d8';
    if (st.state === 'player') {
      ctx.fillText('对手报了 ' + st.enemyNum + ' 颗牙，按 ' + (4 - st.enemyNum) + ' 回应（数字键 1–4）', W / 2, 250);
      // 数字牌：旧逻辑的黄圆半径 90 还原为「牙数牌」本体，落点/大小与原版
      // 一致（(W/2,380) r=90）。鲨鱼口腔在牌后透出，牌面数字是唯一判读源，
      // 与 tap() 的 need 计算无关。牌面轻度半透让鲨纹透出但数字仍清晰。
      ctx.fillStyle = 'rgba(255,207,92,0.88)'; ctx.beginPath(); ctx.arc(W / 2, 380, 90, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#071a26'; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = '#071a26'; ctx.font = 'bold 48px sans-serif';
      ctx.fillText(String(st.enemyNum), W / 2, 398);
      ctx.font = '18px sans-serif'; ctx.fillStyle = '#dceef7';
      ctx.fillText('剩余 ' + Math.max(0, Math.ceil(st.stateT)) + ' 秒 · 第 ' + (st.round + 1) + '/' + st.roundsTotal + ' 轮', W / 2, 540);
    } else {
      ctx.fillText('准备下一轮…', W / 2, 320);
    }
    ctx.textAlign = 'left';
    hudText(ctx, '鲨鱼牙  分数 ' + score + '  第 ' + Math.min(st.roundsTotal, (st.round || 0) + 1) + '/' + st.roundsTotal + ' 轮');
  }

  /* ================= 游戏 5：寄居蟹找珍珠 =================
   * 沙滩上先藏好一颗珍珠，寄居蟹用左右键移动、空格在脚下翻沙；
   * 翻出珍珠判赢，在找到之前被椰子砸中判负，超时同样判负。
   * 旧版只有躲椰子存活 30 秒，没有找珍珠的目标，所以赌局胜负与原作对不上。 */
  function initDodge() {
    st.px = W / 2; st.drops = []; st.spawnT = 0; st.time = 0;
    st.pearl = { x: 80 + Math.random() * (W - 160), found: false };
    st.digT = 0; st.dust = [];
  }
  function updateDodge(dt: number) {
    st.time += dt;
    if (keys['ArrowLeft'] || keys['KeyA']) st.px -= 380 * dt;
    if (keys['ArrowRight'] || keys['KeyD']) st.px += 380 * dt;
    st.px = clamp(st.px, 40, W - 40);
    st.spawnT -= dt;
    if (st.spawnT <= 0) { st.drops.push({ x: 60 + Math.random() * (W - 120), y: -30, vy: 200 + Math.random() * 120 }); st.spawnT = 0.5; }
    for (const d of st.drops) d.y += d.vy * dt;
    st.drops = st.drops.filter(d => d.y < H + 30);
    for (const d of st.drops) if (Math.abs(d.x - st.px) < 36 && d.y > H - 90) { endGame(false); return; }
    if (st.time >= 30) { endGame(false); return; }
    score = Math.max(score, Math.floor(st.time * 10));
  }
  function dodgeDig() {
    if (!st.pearl || st.pearl.found) return;
    st.dust.push({ x: st.px, y: H - 92, t: 0 });
    if (Math.abs(st.px - st.pearl.x) < 42) {
      st.pearl.found = true;
      score += 200;
      toast('翻到珍珠了！', 'good');
      endGame(true);
    } else {
      score = Math.max(0, score - 5);
    }
  }
  function renderDodge(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#123a52'; ctx.fillRect(0, 0, W, H);
    // 沙滩（珍珠藏在沙面下，只在猜中时现形）
    ctx.fillStyle = '#c9a86a'; ctx.fillRect(0, H - 120, W, 120);
    if (st.pearl && st.pearl.found) {
      // 珍珠现形：统一走 bubble 图标入口（模型→SVG→占位三级回退由 Actors 处理）。
      // drawIcon 是 topleft 锚：给 (x-16, y-16) 让图标中心落在旧珍珠圆心
      // (pearl.x, H-96) 上，32px 与旧圆直径 32 一致；只在 found 时绘图，
      // 翻沙命中判定（±42px）在 dodgeDig 里，未动。
      if (deps.actors && typeof deps.actors.drawIcon === 'function') {
        deps.actors.drawIcon(ctx, 'ui:icon_bubble', st.pearl.x - 16, H - 96 - 16, 32, t);
      }
    }
    // 寄居蟹：crab 模型居中在旧色块中心 (px, H-50)（旧矩形 50×40 的中心）。
    // 模型宽螯横向展开，取 92×64 让蟹身覆盖旧矩形范围；test 里 onClick
    // 只置 px 不算宽高，翻沙横距 ±42 的命中口径不变。朝向跟最近一次
    // 水平输入——用 px 变化率暂存朝向：向右为正不翻（模型默认朝右探螯需
    // 按 HEAD_LEFT 约定确认：crustacean 宽身朝向见 builders，本版仅按
    // 最后移动方向翻面，静止时保持上帧朝向，缺省不翻）。
    {
      const prevPx = isFinite(st.prevPx) ? st.prevPx : st.px;
      if (st.px > prevPx + 0.01) st.facing = 1;
      else if (st.px < prevPx - 0.01) st.facing = -1;
      st.prevPx = st.px;
      const facing = st.facing === -1 ? -1 : 1;
      if (deps.actors && typeof deps.actors.draw === 'function') {
        deps.actors.draw(ctx, 'fish:crab', {
          x: st.px, y: H - 50, w: 92, h: 64, anchor: 'center',
          flip: facing < 0, tSec: t, shadow: true,
        });
      }
    }
    ctx.fillStyle = '#ff6b6b'; for (const d of st.drops) ctx.fillRect(d.x - 12, d.y - 12, 24, 24);
    for (const p of (st.dust || [])) { ctx.globalAlpha = Math.max(0, 1 - p.t * 2); ctx.fillStyle = '#e8d5a3'; ctx.fillRect(p.x - 14, p.y - 8, 28, 14); ctx.globalAlpha = 1; }
    hudText(ctx, '寄居蟹找珍珠  空格翻沙  分数 ' + score + '  剩余 ' + Math.ceil(30 - st.time) + 's');
  }

  /* ================= 游戏 6：卡片配对（记忆翻牌） ================= */
  function initCards() {
    // 牌面图标键：每对牌共用一个模型键，绘面与判定都认这一键。
    // 旧版用 emoji 字符做 deck 元素并兼当匹配键（flipAt 比较 icon 相等、
    // debugState.cards[].icon 对外暴露同值）。这里保留 `icon` 字段名与
    // 「同键即配对」的比较口径不变，仅把取值从 emoji 换成模型物种键——
    // 测试脚本按 icon 分组配对的逻辑因此不受影响，无需改测试。
    const icons = [
      'fish:sardine', 'fish:clownfish', 'fish:csv_seahorse', 'fish:pufferfish',
      'fish:crab', 'fish:jellyfish', 'fish:mackerel', 'fish:greatwhite',
    ];
    st.cards = [];
    const deck = icons.concat(icons);
    for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    const cols = 4, rows = 4, cw = 140, ch = 120, gx = (W - cols * cw) / (cols + 1), gy = (H - rows * ch) / (rows + 1);
    for (let i = 0; i < deck.length; i++) {
      const c = i % cols, r = Math.floor(i / cols);
      st.cards.push({ icon: deck[i], x: gx + c * (cw + gx), y: gy + r * (ch + gy), w: cw, h: ch, flipped: false, matched: false });
    }
    st.first = null; st.lock = false;
  }
  function flipAt(x: number, y: number) {
    if (st.lock) return;
    for (const c of st.cards) {
      if (c.matched || c.flipped) continue;
      if (x >= c.x && x <= c.x + c.w && y >= c.y && y <= c.y + c.h) {
        c.flipped = true;
        if (!st.first) { st.first = c; }
        else {
          st.lock = true;
          if (st.first.icon === c.icon) { st.first.matched = c.matched = true; score += 25; st.first = null; st.lock = false; }
          else { setTimeout(() => { st.first.flipped = c.flipped = false; st.first = null; st.lock = false; }, 980); }
        }
        break;
      }
    }
    if (st.cards.every(c => c.matched)) endGame(true);
  }
  function updateCards(dt: number) {
    if (st.cards.every(c => c.matched)) endGame(true);
  }
  function renderCards(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#0d2a3d'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const c of st.cards) {
      ctx.fillStyle = c.flipped || c.matched ? '#1b4f72' : '#0a3d5c';
      ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = '#3fa9d9'; ctx.lineWidth = 2; ctx.strokeRect(c.x, c.y, c.w, c.h);
      if (c.flipped || c.matched) {
        // 牌面：模型居中在卡牌矩形内，取矩形内缩 12px 的区域（140×120 牌 → 116×96）。
        // tSec 用本局时钟，翻开的牌会有轻微游动相位；无 Actors 时由其内部占位兜底。
        if (deps.actors && typeof deps.actors.draw === 'function') {
          deps.actors.draw(ctx, c.icon, {
            x: c.x + c.w / 2, y: c.y + c.h / 2, w: c.w - 24, h: c.h - 24, anchor: 'center', tSec: t,
          });
        }
      }
      else { ctx.font = '40px sans-serif'; ctx.fillStyle = '#3fa9d9'; ctx.fillText('?', c.x + c.w / 2, c.y + c.h / 2); }
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    hudText(ctx, '卡片配对  分数 ' + score + '  点击翻牌');
  }

  /* ================= 游戏 7：海马赛跑（连打 + 跨栏） ================= */
  function initRace() {
    st.mash = 0; st.pos = 0; st.hurdleT = 2; st.hurdle = null; st.slide = 0; st.time = 0;
    st.rank = 1; st.speedMult = 1; st.seahorseFinished = false;
  }
  function updateRace(dt: number) {
    st.time += dt;
    /* 名次系数只乘连打推进项；连打衰减改按时间等价换算，避免刷新率改变名次手感。
     * 拦杆仍以固定 400px/s 接近，不随名次加速，否则高名次反而更难跨栏。 */
    const speedMult = isFinite(Number(st.speedMult)) && Number(st.speedMult) > 0 ? Number(st.speedMult) : 1;
    st.pos += st.mash * 3 * speedMult * Math.max(0, Number(dt) || 0);
    st.mash *= Math.pow(0.9, Math.max(0, Number(dt) || 0) * 60);
    st.hurdleT -= dt;
    if (st.hurdleT <= 0 && !st.hurdle) { st.hurdle = { x: W + 60 }; st.hurdleT = 2.5; }
    if (st.hurdle) {
      st.hurdle.x -= 400 * dt;
      if (st.hurdle.x < 200 && st.hurdle.x > 120) {
        if (keys['ArrowDown'] || keys['KeyS']) { st.slide = 0.3; st.hurdle = null; score += 20; }
        else if (st.hurdle.x < 160) { st.seahorseFinished = true; endGame(false); return; }
      }
      if (st.hurdle && st.hurdle.x < -60) st.hurdle = null;
    }
    st.slide = Math.max(0, st.slide - dt);
    score = Math.max(score, Math.floor(st.pos / 10));
    if (st.pos > 3000) { st.seahorseFinished = true; endGame(true); }
  }
  function renderRace(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#0a3d5c'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1b4f72'; ctx.fillRect(0, H - 120, W, 120);
    // 登记提示：当前参赛海马来自 st.activeSeahorse（start 时按登记册末位
    // 写入），画面左上与顶部进度条同区显示其名——只读展示，登记/发奖
    // 链路在 start()/endGame() 与主模块 registerSeahorse，不在此改动。
    {
      const horseDef = (deps.data && Array.isArray(deps.data.seahorses) && st.activeSeahorse)
        ? deps.data.seahorses.find(h => h && h.id === st.activeSeahorse) : null;
      const label = horseDef ? horseDef.name : (st.activeSeahorse || '未登记');
      ctx.fillStyle = '#dceef7'; ctx.font = '16px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('参赛海马：' + label, 60, 78);
    }
    // 海马（玩家）：当前登记海马的模型。模型默认朝左（HEAD_LEFT=-1，
    // 朝 -X），竞速方向向右，故 flip=true 让海马朝右；质心取旧黄色块
    // 中心 (185, groundY+60)——旧块 50×60 在 (160, H-170)，其中心即
    // (185, H-140)；地面 H-120 之上留约 20px 水花间隙与 hurdle 高度对齐。
    // 海马模型竖长，取 64×80；滑铲时整只下沉 30px（与旧块 +30 一致），
    // hurdle 判定（120–200 窗口）用的是 hurdle.x 与按键状态，不读绘制位置。
    {
      const hid = st.activeSeahorse || 'csv_seahorse';
      const cx = 185, cy = H - 140 + (st.slide > 0 ? 30 : 0);
      if (deps.actors && typeof deps.actors.draw === 'function') {
        deps.actors.draw(ctx, 'fish:' + hid, {
          x: cx, y: cy, w: 64, h: 80, anchor: 'center', flip: true, tSec: t,
        });
      }
    }
    /* 跨栏改在海马之后画：滑铲时海马从栏下钻过，栏杆压住其身上段读作「从栏下擦过」；旧版栏在前、海马盖住栏，像从栏上蹭过去。 */
    // 跨栏（保留：位置仍由 updateRace 的 hurdle.x 驱动，滑铲窗口 120–200 不变）
    if (st.hurdle) { ctx.fillStyle = '#ff6b6b'; ctx.fillRect(st.hurdle.x, H - 160, 20, 50); }
    // 进度条（保留：仍是 pos/3000 的官方进度读数，mash/冲线结算不变）
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(60, 40, W - 120, 16);
    ctx.fillStyle = '#7ce495'; ctx.fillRect(60, 40, (W - 120) * clamp(st.pos / 3000, 0, 1), 16);
    hudText(ctx, '海马赛跑  连打空格 + ↓滑铲  进度 ' + Math.floor(clamp(st.pos / 3000, 0, 1) * 100) + '%');
  }

  /* ================= HUD 与分发 ================= */
  function hudText(ctx: CanvasRenderingContext2D, text: string) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, W, 34);
    ctx.fillStyle = '#dceef7'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(text, 16, 24);
  }
  function bar(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, val: number) {
    ctx.fillStyle = '#dceef7'; ctx.font = '16px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(label, x, y + 14);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(x + 60, y, 200, 18);
    ctx.fillStyle = val > 30 ? '#7ce495' : '#ff6b6b'; ctx.fillRect(x + 60, y, 200 * clamp(val / 100, 0, 1), 18);
  }

  /* #99 开局倒数（纯视觉 overlay）：只根据本局计时 t 画 3·2·1 弹跳字，
   * 不停 update、不改任何判定/生成节奏——玩家开局按键立即可操作，
   * 倒数仅作节奏提示，避免验收脚本快速输入时被「假等待」挡住。
   * 仅放慢弹跳视觉的节奏：步长 0.35s→0.53s、总时长 1.05s→1.58s；
   * 倒数秒数判定位（是否显示、数字取值）改由 cntT 内部时钟驱动，不动 t。 */
  let cntT = 0;
  function drawCountdown(ctx: CanvasRenderingContext2D) {
    if (finished || cntT >= 1.58) return;
    const step = 0.53;
    const n = 3 - Math.floor(cntT / step);
    if (n < 1) return;
    const local = (cntT % step) / step;           // 0→1 本数字的一拍
    const ease = 1 - Math.pow(1 - local, 2);      // 缓出
    const scale = 1.35 - 0.35 * ease;             // 每拍从大弹回正常
    const alpha = cntT > 1.28 ? Math.max(0, 1 - (cntT - 1.28) / 0.3) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2, H / 2 - 60);
    ctx.scale(scale, scale);
    ctx.font = '900 110px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(2,20,32,0.85)';
    ctx.strokeText(String(n), 0, 0);
    ctx.fillStyle = '#ffcf5c';
    ctx.fillText(String(n), 0, 0);
    ctx.restore();
  }

  function update(dt: number): void {
    if (finished) return;
    t += dt;
    cntT = Math.min(1.58, cntT + Math.max(0, Number(dt) || 0));
    if (control === 'jump') updateRunner(dt);
    else if (control === 'feed') updatePet(dt);
    else if (control === 'shoot') updateShooter(dt);
    else if (control === 'tap') updateRhythm(dt);
    else if (control === 'dodge') updateDodge(dt);
    else if (control === 'flip') updateCards(dt);
    else if (control === 'mash') updateRace(dt);
  }

  function render(ctx: CanvasRenderingContext2D): void {
    if (control === 'jump') renderRunner(ctx);
    else if (control === 'feed') renderPet(ctx);
    else if (control === 'shoot') renderShooter(ctx);
    else if (control === 'tap') renderRhythm(ctx);
    else if (control === 'dodge') renderDodge(ctx);
    else if (control === 'flip') renderCards(ctx);
    else if (control === 'mash') renderRace(ctx);
    drawCountdown(ctx);
  }

  const api: MinigamesApi = {
    start, update, render, onKey, onClick,
    get finished() { return finished; },
    get result() { return result; },
    get hudData() { return { id, control, score, over }; },
    /* 调试快照：验收脚本需要确定性复现卡片配对（随机洗牌下纯点击遍历不收敛），
     * 把当前牌面与玩家位置只读暴露；不提供任何写回入口，不改变正常游玩路径。 */
    get debugState() {
      const mg: GameState['miniGames'] | Record<string, any> = (S && S.miniGames && typeof S.miniGames === 'object') ? S.miniGames : {};
      const dayKey = S && S.day != null ? String(S.day) : '1';
      const gid = id || '';
      const rec = (mg.daily && mg.daily[dayKey] && mg.daily[dayKey][gid]) || { wins: 0, coinsWon: 0 };
      return {
        id: id, control: control, finished: finished, score: score,
        player: st.player ? { x: Math.round(st.player.x), y: Math.round(st.player.y), vy: Math.round(st.player.vy), onGround: !!st.player.onGround } : null,
        cards: (control === 'flip' && st.cards) ? st.cards.map(function (c) {
          return { icon: c.icon, x: c.x, y: c.y, w: c.w, h: c.h, flipped: !!c.flipped, matched: !!c.matched };
        }) : null,
        bet: (st && st.bet) || 0,
        payout: (st && st.payout) || 0,
        wonCoin: (st && st.wonCoin) || 0,
        fishmanCoin: Math.round(Number(mg.fishmanCoin) || 0),
        daily: { wins: rec.wins || 0, coinsWon: rec.coinsWon || 0 },
        seahorseRegistry: (mg.seahorseRegistry && typeof mg.seahorseRegistry === 'object')
          ? { registered: (mg.seahorseRegistry.registered || []).slice(), bonusGranted: !!mg.seahorseRegistry.bonusGranted }
          : { registered: [], bonusGranted: false },
        activeSeahorse: st.activeSeahorse || null,
        tooth: control === 'tap' ? { enemyNum: st.enemyNum || 0, round: st.round || 0, roundsTotal: st.roundsTotal || 16, need: st.enemyNum ? 4 - st.enemyNum : 0 } : null,
        pearl: control === 'dodge' && st.pearl ? { x: Math.round(st.pearl.x), found: !!st.pearl.found, px: Math.round(st.px || 0) } : null,
        race: control === 'mash' ? {
          pos: Math.round(st.pos || 0),
          mash: Math.round(st.mash || 0),
          rank: st.rank || 1,
          speedMult: Math.round((Number(st.speedMult) || 1) * 100) / 100,
          finished: !!st.seahorseFinished,
        } : null,
      };
    },
    stop,
  };
  return api;
}
