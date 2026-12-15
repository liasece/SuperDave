import type { GamePorts } from '../../../support/ports.ts';
import type { MinigamesQueries } from '../model/queries.ts';
import type { MinigamesSession } from '../model/session.ts';

export function createMinigamesSettlement(round: MinigamesSession, deps: Pick<GamePorts, 'save' | 'ui'>, queries: MinigamesQueries) {
  const { gambleCfg } = queries;

  function toast(msg: string, type?: string) {
    if (deps.ui && typeof deps.ui.toast === 'function') deps.ui.toast(msg, type);
  }

  function ensureMiniState() {
    if (!round.save) return null;
    if (!round.save.miniGames || typeof round.save.miniGames !== 'object') {
      round.save.miniGames = {
        best: {},
        unlocked: {},
        fishmanCoin: 0,
        daily: {},
        seahorseRegistry: { registered: [], bonusGranted: false },
      };
    }
    if (!round.save.miniGames.best || typeof round.save.miniGames.best !== 'object') round.save.miniGames.best = {};
    if (!round.save.miniGames.unlocked || typeof round.save.miniGames.unlocked !== 'object') round.save.miniGames.unlocked = {};
    if (!isFinite(Number(round.save.miniGames.fishmanCoin))) round.save.miniGames.fishmanCoin = 0;
    if (!round.save.miniGames.daily || typeof round.save.miniGames.daily !== 'object') round.save.miniGames.daily = {};
    if (!round.save.miniGames.seahorseRegistry || typeof round.save.miniGames.seahorseRegistry !== 'object') {
      round.save.miniGames.seahorseRegistry = { registered: [], bonusGranted: false };
    }
    if (!Array.isArray(round.save.miniGames.seahorseRegistry.registered)) round.save.miniGames.seahorseRegistry.registered = [];
    return round.save.miniGames;
  }

  function dailyRecord(gameId: string) {
    const mg = ensureMiniState();
    if (!mg) return { wins: 0, coinsWon: 0 };
    const dayKey = String((round.save && round.save.day) || 1);
    if (!mg.daily[dayKey] || typeof mg.daily[dayKey] !== 'object') mg.daily[dayKey] = {};
    if (!mg.daily[dayKey][gameId] || typeof mg.daily[dayKey][gameId] !== 'object') mg.daily[dayKey][gameId] = { wins: 0, coinsWon: 0 };
    return mg.daily[dayKey][gameId];
  }

  function saveNow() {
    if (round.save && deps.save && typeof deps.save.save === 'function') deps.save.save(round.save);
  }

  function placeBet(id: string) {
    const config = gambleCfg();
    const account = ensureMiniState();
    if (!config || !account) return;
    const record = dailyRecord(id);
    const { stake, payoutMult, dailyWinLimit, dailyCoinLimit } = config;
    if (!stake || account.fishmanCoin < 1 || (record.wins ?? 0) >= dailyWinLimit || (record.coinsWon ?? 0) >= dailyCoinLimit) {
      toast('鱼人币不足或今日上限已到，本局为练习局', 'info');
      return;
    }
    const room = Math.floor((dailyCoinLimit - (record.coinsWon ?? 0)) / Math.max(1, payoutMult - 1));
    round.bet = Math.min(stake, Math.floor(account.fishmanCoin), room || stake);
    account.fishmanCoin -= round.bet;
    saveNow();
    toast('押注 ' + round.bet + ' 鱼人币：赢局返还 ' + round.bet * payoutMult + ' 鱼人币', 'info');
  }

  function endGame(win: boolean): void {
    if (round.finished) return;
    round.finished = true;
    const g = gambleCfg();
    let payout = 0;
    let wonCoin = 0;
    if (round.save && round.id) {
      const mg = ensureMiniState();
      if (mg) {
        const best = mg.best || {};
        best[round.id] = Math.max(best[round.id] || 0, round.score);
        mg.best = best;
        /* 赢局返还按开局注金倍数结算到鱼人币，输了注金不退；
         * 练习局（bet=0）不赔付，避免空手刷局变提款机。 */
        if (win && round.bet > 0 && g) {
          const mult = Math.max(1, Number(g.payoutMult) || 2);
          const rec = dailyRecord(round.id);
          const coinLimit = Math.max(0, Math.round(Number(g.dailyCoinLimit) || 0));
          const gross = Math.round(round.bet * mult);
          const profit = Math.max(0, gross - round.bet);
          const room = coinLimit > 0 ? Math.max(0, coinLimit - (rec.coinsWon || 0)) : profit;
          const cappedProfit = Math.min(profit, room);
          payout = round.bet + cappedProfit;
          wonCoin = cappedProfit;
          mg.fishmanCoin = Math.max(0, Math.round(Number(mg.fishmanCoin) || 0)) + payout;
          rec.wins = (rec.wins || 0) + (cappedProfit > 0 ? 1 : 0);
          rec.coinsWon = (rec.coinsWon || 0) + cappedProfit;
          toast('赢了，返还 ' + payout + ' 鱼人币', 'good');
        }
        /* 海马完赛一次后发放贾氏海马一次：原作口径是登记后参赛一次而非必须获胜。
         * 冲线或撞栏都会先置 seahorseFinished 再结算；中途 stop 不置标记，所以两种完赛路径统一只认该标记。 */
        if (
          round.id === 'seahorse' &&
          round.play?.state.control === 'mash' &&
          round.play.state.seahorseFinished &&
          mg.seahorseRegistry &&
          !mg.seahorseRegistry.bonusGranted
        ) {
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
     * 不改变 game-flow.ts「finished 即 goHub」的收尾时机。赌局赢局原有 toast 保留。 */
    try {
      if (deps.ui && typeof deps.ui.feedbackBurst === 'function') deps.ui.feedbackBurst(!!win);
    } catch (e) {
      /* UI 未就绪时跳过反馈，不影响结算 */
    }
    round.result = {
      id: round.id,
      score: round.score,
      win: !!win,
      bet: round.bet,
      payout,
      wonCoin,
    };
  }

  return { ensureMiniState, toast, placeBet, endGame };
}

export type MinigamesSettlement = ReturnType<typeof createMinigamesSettlement>;
