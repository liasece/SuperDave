import { LEGS, newVoyage, voyageLeg } from '../data/voyages.ts';
import { availableMeals } from '../data/market.ts';
import { buildProject, canDive, completed, repay, sellFish, targets } from '../progression/harbour.ts';
import { stars, stamps } from '../progression/voyage.ts';
import { createQuestRules } from '../progression/quests.ts';
import { acceptanceNotice, completionText } from '../progression/quest-text.ts';
import { hasDrone } from '../progression/unlocks.ts';
import type { GameData, GameState, GameStateId } from '../support/types.ts';
import type { SaveApi } from '../platform/save.ts';
import type { CompatUiFacade, CompatUi2Facade } from '../support/globals.ts';
import type { Scenes } from './scenes.ts';
import type { HubNavigation } from '../features/hub/contracts.ts';
import type { Navigation } from './scene-host.ts';
import { advanceFarmDay, farmDayMessage } from '../features/farm/day.ts';
import { migrate } from '../data/migrate.ts';
import { ensureRestaurantSlice } from '../data/restaurant-state.ts';
import { beginDive, nextBossDue, settleDive, settleNight } from '../progression/settlement.ts';
import { seedAutostart } from './autostart.ts';

interface FlowPorts {
  session: { current: GameState | null };
  scenes: {
    Diving: Pick<Scenes['Diving'], 'workingState' | 'leaveDive' | 'result' | 'useTool'>;
    HubScene: Pick<Scenes['HubScene'], 'openPanelById' | 'result'>;
    Restaurant: Pick<Scenes['Restaurant'], 'openNow' | 'nightResult' | 'phase' | 'forceEnd'>;
    Village: Pick<Scenes['Village'], 'result'>;
  };
  save: SaveApi;
  data: GameData;
  UI: CompatUiFacade;
  UI2: CompatUi2Facade;
  applySettings(): void;
  navigation: Navigation;
  playSound(name: string): void;
  setTitleSaveAvailable(available: boolean): void;
  syncRestaurantChrome(mode: 'pending' | 'service'): void;
  restart(): void;
}

export function createGameFlow(ports: FlowPorts) {
  const { session, save, data: DATA, UI, UI2, navigation: { enter, show }, applySettings, syncRestaurantChrome } = ports;
  const { Diving, Restaurant, Village, HubScene } = ports.scenes;

  const quests = createQuestRules(DATA);

  function requireState() {
    if (!session.current) {
      session.current = save.defaultState();
      applySettings();
    }
    return session.current;
  }

  function onTitleAction(action: string) {
    if (action === 'reset') {
      save.reset();
      ports.setTitleSaveAvailable(false);
      UI.toast('存档已重置', 'info');
      return;
    }
    if (action !== 'new' && action !== 'challenge' && action !== 'continue') return;
    const loaded = action === 'continue' ? save.load() : null;
    if (action === 'continue' && !loaded) UI.toast('没有存档，开始新游戏', 'info');
    const base = save.defaultState();
    session.current = loaded ? migrate(loaded, base) : base;
    if (action === 'new' || (action === 'continue' && !loaded)) {
      session.current.voyage = newVoyage();
      for (const q of DATA.quests) if (q.type === 'main') quests.acceptQuest(session.current, q.id);
    }
    applySettings();
    save.save(session.current);
    if (loaded && (loaded.phase === 'night' || completed(session.current))) return afterNight();
    if (loaded) dayStart();
    else if (session.current.voyage) UI.dialog([
      { name: '艾拉', text: '月湾的调查船要招募一家补给站。我们完成 ' + LEGS.length + ' 个航次、还清 50 万円，就能接下这间店。' },
      { name: '艾拉', text: '每航次有三枚印章。拿到其中两枚，再让至少一位客人结账，就能出发去下一站。未完成的进度可以留到明天。' },
    ], dayStart);
    else UI.dialog(DATA.dialogs.intro || [], dayStart);
  }

  function showTitleOnly() {
    show('title');
    UI.showTitle(onTitleAction);
  }

  function dayStart() {
    const s = requireState();
    if (s.voyage) {
      const l = voyageLeg(s);
      const text = s.phase === 'afternoon' ? '今天的渔获已经入柜。你可以去店里备菜，或者先回港整备。'
        : l ? l.note : '所有航线都已完成。用营业收入和鱼市货款还清剩余债务，就能接下寿司店。';
      UI.dialog([{ name: l?.name ?? '月湾航季', text }], goHub);
      return;
    }
    if (s.day > DATA.meta.maxDays) {
      UI.dialog(DATA.dialogs.defeat || [], () => showEnding(false, '天数用尽，债务仍未还清'));
      return;
    }
    UI.dialog(DATA.dialogs.dayStart || [], () => goHub());
  }

  function sleepNextDay() {
    const state = requireState();
    if (state.phase !== 'night' && state.debt > 0) state.debt += DATA.meta.dailyInterest;
    state.phase = 'morning';
    state.dayDives = 0;
    state.day += 1;
    const message = farmDayMessage(advanceFarmDay(state, DATA));
    if (message) UI.toast(message, 'info');
    save.save(state);
    show('boot');
    UI.sceneFade();
    dayStart();
  }

  function startDive(opts?: { mode?: string; bossId?: string | null }) {
    const S = beginDive(requireState());
    enter('dive', { S, ...opts }, opts?.mode === 'boss' ? 'boss' : 'dive');
    UI.sceneFade();
  }

  function startDroneDive() {
    if (!hasDrone(requireState(), DATA)) {
      UI.toast('完成任务板的帝王蟹委托后，就能使用无人机。', 'bad');
      return;
    }
    startDive({ mode: 'normal' });
    Diving.useTool('drone');
  }

  function onDiveDone(returnToHub = false) {
    const S = requireState();
    const result = Diving.result;
    if (!result) return;
    const debt = S.debt, cash = S.cash;
    const overflow = result.bossKilled ? result.caught.reduce((sum,c) => sum + c.count -
      ((Diving.workingState.icebox[c.id] || 0) - (S.icebox[c.id] || 0)), 0) : 0;
    const progress = settleDive(S, result, Diving.workingState);
    const completed = progress ? quests.checkQuest(S, progress) : [];
    save.save(S);
    for (const entry of completed) {
      UI.toast(completionText(entry), 'good');
      ports.playSound('perfect');
    }
    if (returnToHub) return goHub();
    show('results');
    const due = result.dead || result.bossId ? null : nextBossDue(S);
    UI.showResults({
      ...result, overflow, needsSurvey: !!S.voyage && stars(stamps(S.voyage)) < 2, toDebt: debt - S.debt, toCash: S.cash - cash, debtLeft: S.debt,
      goals: targets(S, DATA).map(t => (t.done ? '✓ ' : '') + t.text).join('　'),
      meals: availableMeals(S, DATA).map(r => r.name).join('、'),
      challenge: due && DATA.fish[due].name, canDive: canDive(S),
    }, () => {
      if (!due) {
        goNight();
        return;
      }
      const key = 'boss' + due.charAt(0).toUpperCase() + due.slice(1);
      UI.dialog(DATA.dialogs[key] || [], () => startDive({ mode: 'boss', bossId: due }));
    });
  }

  function goNight() {
    const S = requireState();
    enter('boat-night', { S, pending: { kind: 'restaurant' } });
    UI.sceneFade();
  }

  function startRestaurantNight() {
    const S = requireState();
    ensureRestaurantSlice(S);
    enter('restaurant', S);
    syncRestaurantChrome('pending');
  }

  function onNightDone(returnToHub = false) {
    const S = requireState();
    const outcome = Restaurant.nightResult;
    if (!outcome) return;
    const summary = settleNight(S, outcome, DATA.meta);
    save.save(S);
    show('night');
    if (returnToHub) afterNight();
    else UI.showNight({ ...summary, finale: completed(S) || (!S.voyage && S.day >= DATA.meta.maxDays) }, afterNight);
  }

  // 玩家主动离场仍然需要提交本局结果。调试导航不会途经这个入口。
  function leaveFromPause(state: GameStateId) {
    if (state === 'restaurant' && Restaurant.phase === 'open') {
      Restaurant.forceEnd();
      onNightDone(true);
    } else if (state === 'dive') {
      Diving.leaveDive();
      onDiveDone(true);
    } else goHub();
  }

  function showEnding(win: boolean, reason: string | null): void {
    const S = requireState();
    show('ending');
    const data = win
      ? {
          totalCaught: S.stats.totalCaught || 0,
          totalRevenue: S.stats.totalRevenue || 0,
          bestNight: S.stats.bestNight || 0,
          days: S.day,
          legs: S.voyage?.log.length,
          stamps: S.voyage?.log.reduce((sum,mask) => sum + stars(mask), 0),
        }
      : { reason };
    UI.showEnding(win, data, () => {
      save.reset();
      ports.restart();
    });
  }

  function afterNight(): void {
    const S = requireState();
    if (S.voyage) {
      if (completed(S)) {
        UI.dialog([{ name: '艾拉', text: '最后一盏航灯也亮了。月湾的船队已经把明年的晚餐订给了我们！' }], () => showEnding(true, null));
      } else goHub();
      return;
    }
    if (S.debt <= 0) {
      UI.dialog(DATA.dialogs.victory || [], () => showEnding(true, null));
      return;
    }
    if (S.day >= DATA.meta.maxDays) {
      UI.dialog(DATA.dialogs.defeat || [], () => showEnding(false, '天数用尽，债务仍未还清'));
      return;
    }
    goHub();
  }

  function startFarm(mode: string) {
    const S = requireState();
    enter('farm', { S, mode }, mode === 'land' ? 'landfarm' : mode === 'kelp' ? 'kelp' : 'farm');
  }

  function startVillage() {
    const S = requireState();
    enter('village', { S });
  }

  function startMinigame(id: string) {
    const S = requireState();
    enter('minigame', { S, id });
  }

  function goHubSpot(panelId?: string) {
    const S = requireState();
    enter('hub', { S });
    if (panelId) HubScene.openPanelById(panelId);
  }

  function goHub() {
    goHubSpot();
  }

  function onHubAction(action: HubNavigation) {
    const S = requireState();
    const id = action.id ?? '';
    switch (action.a) {
      case 'accept': {
        const result = quests.acceptQuest(S, id);
        if (result.status === 'accepted') save.save(S);
        UI.toast(...acceptanceNotice(result));
        break;
      }
      case 'claim': {
        const completed = quests.checkQuest(S, {});
        if (completed.length) save.save(S);
        const claimed = completed.some((q) => q.id === id);
        if (claimed) UI.toast('领奖完成：委托已结算', 'good');
        else UI.toast('条件还没满足，先去攒攒进度', 'info');
        break;
      }
      case 'opencodex':
        UI.showCodex(S);
        break;
      case 'openAlbum':
        UI2.showPhotoAlbum(S);
        break;
      case 'diveCamera':
        if (!canDive(S)) return UI.toast('今天的潜水已结束，休息后可以再次出海。', 'info');
        startDive({ mode: 'normal' });
        Diving.useTool('camera');
        break;
      case 'play':
        startMinigame(id);
        break;
    }
  }

  // 即时交易已在当前输入里结算过一次。只有行走、睡觉等产生的目的地需要在帧末消费。
  function onHubDone() {
    const target = HubScene.result?.goto;
    if (target) travel(target);
    else goHub();
  }

  // 玩家在街上、航海日志与结算页发起的跳转共用同一份时段约束。调试入口另走 jumpTo。
  function travel(target: string, id = '') {
    const s = requireState();
    if (target === 'build') {
      if (buildProject(s, id)) {
        save.save(s);
        ports.playSound('buy');
      }
      return;
    }
    if (target === 'sellOne' || target === 'sellAll' || target === 'repay') {
      const amount = target === 'repay' ? repay(s) : sellFish(s, id, DATA, target === 'sellAll');
      if (!amount) return;
      save.save(s);
      ports.playSound('coin');
      if (completed(s)) {
        show('boot');
        afterNight();
      }
      return;
    }
    if ((['dive', 'submarine', 'drone'].includes(target) && !canDive(s)) || (['restaurant','boat-night'].includes(target) && s.phase === 'night')) {
      goHub();
      UI.toast(s.phase === 'night' ? '今天已经打烊，休息后再出发。' : '今天已完成两次潜水，可以去寿司店备菜。', 'info');
      return;
    }
    if (target === 'sleep' && s.phase !== 'night') {
      goHub();
      UI.toast('寿司店还没打烊。去店里结算今晚的收支后就能休息。', 'info');
      return;
    }
    jumpTo(target);
  }

  function onVillageDone() {
    const game = Village.result?.goto?.minigame;
    if (game) startMinigame(game);
    else goHub();
  }

  function jumpTo(target: string, fromDebugNav = false) {
    if (fromDebugNav) requireState();
    switch (target) {
      case 'submarine':
      case 'dive':
        startDive({ mode: 'normal' });
        break;
      case 'boss':
        startDive({ mode: 'boss', bossId: 'kingcrab' });
        break;
      case 'farm':
        startFarm('fish');
        break;
      case 'kelp':
        startFarm('kelp');
        break;
      case 'landfarm':
        startFarm('land');
        break;
      case 'village':
        startVillage();
        break;
      case 'minigame':
        goHubSpot('minigames');
        break;
      case 'restaurant':
        fromDebugNav ? startRestaurantNight() : goNight();
        break;
      case 'boat-night':
        goNight();
        break;
      case 'shop':
      case 'codex':
      case 'weapons':
      case 'amulets':
      case 'materials':
      case 'quests':
      case 'camera':
      case 'photos':
        goHubSpot(target);
        break;
      case 'drone':
        startDroneDive();
        break;
      case 'sleep':
        sleepNextDay();
        break;
      case 'title':
        showTitleOnly();
        break;
      default:
        goHub();
    }
    UI2.syncDebugNav(target, { open: true });
  }

  function prepareAutostart(which: string) {
    session.current = save.defaultState();
    applySettings();
    seedAutostart(session.current, which);
  }

  function autoStart(which: string): void {
    if (which === 'dive') startDive({ mode: 'normal' });
    else if (which === 'boss') startDive({ mode: 'boss', bossId: 'kingcrab' });
    /* 调试直达跳过插图：?autostart=restaurant 是探针/截图直达营业起点的专用通道，
     * 须一次到位并直接进营业（openNow），玩家路径不经此处；想看待机图可用
     * ?autostart=boat-night 的 pending 落点。 */
    else if (which === 'restaurant') {
      startRestaurantNight();
      Restaurant.openNow();
      syncRestaurantChrome('service');
    } else if (which === 'boat-night') goNight();
    else if (which === 'shop') goHubSpot('shop');
    else if (which === 'codex') goHubSpot('codex');
    else if (which === 'hub') goHub();
    else if (which === 'weapons') goHubSpot('weapons');
    else if (which === 'amulets') goHubSpot('amulets');
    else if (which === 'materials') goHubSpot('materials');
    else if (which === 'quests') goHubSpot('quests');
    else if (which === 'farm') startFarm('fish');
    else if (which === 'kelp') startFarm('kelp');
    else if (which === 'landfarm') startFarm('land');
    else if (which === 'village') startVillage();
    else if (which === 'minigame') startMinigame('leah');
    else if (which === 'night') {
      /* autostart 直开面板也要先落状态：与 onNightDone 同路经转场，状态值
       * 与界面归属一致，画面停在 boot 期间的 idle 海面上作背景。 */
      show('night');
      UI.showNight(
        {
          revenue: 12400,
          tips: 3200,
          dishes: 9,
          perfect: 3,
          angry: 1,
          day: session.current?.day,
          debtBefore: DATA.meta.startDebt,
          toDebt: 10920,
          keep: 4680,
          interest: 5000,
          debtLeft: 494080,
        },
        goHub,
      );
    } else if (which === 'results') {
      show('results');
      UI.showResults(
        {
          caught: [
            { id: 'sardine', name: '沙丁鱼', price: 120, count: 6 },
            { id: 'clownfish', name: '小丑鱼', price: 350, count: 2 },
            { id: 'lobster', name: '龙虾', price: 2200, count: 1 },
          ],
          total: 3620,
          cash: 0,
          oxygenLeft: 42,
          hpLeft: 3,
          dead: false,
          time: 95,
        },
        goNight,
      );
    } else showTitleOnly();
  }

  return {
    showTitleOnly,
    travel,
    goHub,
    jumpTo,
    autoStart,
    prepareAutostart,
    onHubAction,
    onHubDone,
    onVillageDone,
    onDiveDone,
    leaveFromPause,
    onNightDone,
    startRestaurantNight,
  };
}
