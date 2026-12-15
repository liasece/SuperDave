/* scene_ui_test.ts — 场景切换 UI 清理回归验收：
 * 转场必须关掉上一场景的全部界面（餐厅外壳、菜单面板、潜水 HUD、结算面板），
 * 目的地界面随后显式建立。历史事故：调试栏在餐厅点「潜水」时，餐厅营业外壳
 * （.rc-root）穿过切场残留在潜水画面上，因为旧调试旁路的 hideAllScreens
 * 不认识外壳这一层。现在所有转场共用 scene-host 的 transitionTo 与
 * ui-facade 的 clearSceneScopedUi，本套件逐条断言四条路径：
 *   1. autostart 餐厅营业中 → 点调试栏潜水（原事故路径）
 *   2. 餐厅 pending 点营业横幅开菜单 → 点调试栏潜水（菜单+外壳双残留面）
 *   3. Game.jump('dive') 非调试路径从餐厅切潜水
 *   4. 潜水结束 → 结算面板建立且潜水 HUD 消失 → jump hub 结算面板消失 */
import { GAME_URL, sleep, launchSession } from './cdp.ts';

const s = await launchSession({ profile: '/tmp/dave-cdp-sceneui', label: 'sceneui' });
try {
  const ev = s.ev;
  const check = s.check;
  const waitFor = s.waitFor;
  const has = (expr: string) =>
    ev(`!!(${expr})`).then((v) => v === true);

  await s.navigate(GAME_URL + '?autostart=restaurant&debug=1');
  await s.ready("Game.state === 'restaurant'", 10000, 'autostart 进入餐厅');
  await waitFor(`!!document.querySelector('.rc-root')`, 8000);
  check('营业中外壳可见（前置条件）', await has(`document.querySelector('.rc-root')`));

  // 路径 1：原事故——餐厅营业中点击调试栏「潜水」。
  await ev(`document.querySelector('[data-jump-to="dive"]').click()`);
  await waitFor(`Game.state === 'dive'`, 8000);
  await sleep(700);
  check('切潜水后外壳消失', !(await has(`document.querySelector('.rc-root')`)), 'state=' + (await ev(`Game.state`)));
  check('切潜水后潜水 HUD 在场', await has(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('结束潜水'))`));

  const breathing = await ev(`(() => {
    const hold = (code,frames) => {
      window.dispatchEvent(new KeyboardEvent('keydown',{code}));
      for (let n=0;n<frames;n++) Diving.update(1/60);
      window.dispatchEvent(new KeyboardEvent('keyup',{code}));
      return Diving.hudData.oxygen;
    };
    const oxygen = hold('KeyS',85);
    const recovered = hold('KeyW',150);
    return {oxygen, recovered, y:Diving.debugState.player.y};
  })()`);
  check('上浮至水面可以回氧', breathing?.y<=166 && breathing.recovered>breathing.oxygen, JSON.stringify(breathing));
  check('结束潜水的命中区不会纵贯画面', await has(`document.querySelector('.dive-end-btn')?.getBoundingClientRect().height < 60`));
  const cache = await ev(`(() => {
    const frame = t=>Model3D.frameAtSec('scene:reef_shelf_1',t,640,360);
    const first=frame(0);
    return {shared:!!first && first===frame(.73),...Model3D.stats()};
  })()`);
  check('静态礁台跨相位复用同一画布，缓存未超预算', cache?.shared && cache.bytes<=cache.maxBytes,JSON.stringify(cache));

  const sequence = await ev(`(() => {
    const key = 'scene:restaurant_night';
    const at = i => Model3D.frameAtSec(key, (i + .01) / 12, 704, 396);
    const step = i => {
      Model3D.beginFrame();
      const a = at(i);
      if (!a || at(i) !== a) throw Error('同一帧没有复用');
      Model3D.finishFrame();
      return a;
    };
    Model3D.releaseScene();
    const reference = at(2).toDataURL();
    // 大幅动态场景只保留最近一帧。顺序播放前先清掉参考帧，防止测试只命中缓存。
    Model3D.releaseScene();
    step(0);
    step(1);
    const bytes = Model3D.stats().pendingBytes;
    const image = step(2).toDataURL();
    const seek = step(17).toDataURL();
    const stale = Model3D.stats().pendingBytes;
    step(18);
    Model3D.releaseScene();
    return {
      matching: reference === image && seek !== image && at(17).toDataURL() === seek,
      bytes, stale, released: Model3D.stats().pendingBytes
    };
  })()`);
  check('提前绘制与同步取图一致，快进时不复用旧图', sequence?.matching, JSON.stringify(sequence));
  check('重复取帧只排队一次，快进和离开场景释放显存',
    sequence?.bytes === 704 * 396 * 4 && !sequence.stale && !sequence.released, JSON.stringify(sequence));

  // 路径 2：回餐厅（调试直达 pending），点营业横幅打开菜单，再点调试栏潜水。
  await ev(`document.querySelector('[data-jump-to="restaurant"]').click()`);
  await waitFor(`Game.state === 'restaurant' && !!document.querySelector('.rc-banner')`, 8000);
  await ev(`document.querySelector('.rc-banner').click()`);
  await waitFor(`!!document.querySelector('.mp-overlay')`, 8000);
  check('菜单面板打开（前置条件）', await has(`document.querySelector('.mp-overlay')`));
  await ev(`document.querySelector('[data-jump-to="dive"]').click()`);
  await waitFor(`Game.state === 'dive'`, 8000);
  await sleep(700);
  check('菜单打开时切潜水：菜单消失', !(await has(`document.querySelector('.mp-overlay')`)));
  check('菜单打开时切潜水：外壳消失', !(await has(`document.querySelector('.rc-root')`)));

  // 路径 3：非调试 Game.jump 同样经转场入口。
  await ev(`Game.jump('restaurant', true)`);
  await waitFor(`Game.state === 'restaurant' && !!document.querySelector('.rc-root')`, 8000);
  await ev(`Game.jump('dive')`);
  await waitFor(`Game.state === 'dive'`, 8000);
  await sleep(700);
  check('Game.jump 切潜水后外壳消失', !(await has(`document.querySelector('.rc-root')`)));

  // 路径 4：潜水收尾进结算——结算面板建立、潜水 HUD 退场；再跳 hub 面板消失。
  await ev(`window.Diving && Diving.endDive && Diving.endDive()`);
  await waitFor(`Game.state === 'results'`, 10000);
  await sleep(500);
  check('结算面板建立', await has(`document.querySelector('.modal')`));
  check('结算时潜水 HUD 消失', !(await has(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('结束潜水'))`)));
  await ev(`Game.jump('hub')`);
  await waitFor(`Game.state === 'hub'`, 8000);
  await sleep(500);
  check('跳 hub 后结算面板消失', !(await has(`document.querySelector('.modal')`)));
  check('跳 hub 后无外壳残留', !(await has(`document.querySelector('.rc-root')`)));

  // 这条路径会经过桥下、两侧岩壁和海底通道。按键与初始位置都使用游戏实际入口。
  const route = await ev(`(() => {
    const random = Math.random;
    let seed = 42;
    Math.random = () => ((seed = Math.imul(1664525,seed) + 1013904223) >>> 0) / 4294967296;
    try {
      Game.jump('dive',true);
      const spawn = Diving.debugState.player;
      const initial = Diving.debugState.fishList.map(f=>f.id);
      const swim = (x,y) => {
        const keys = new Set();
        const hold = (code, down) => {
          if (keys.has(code) === down) return;
          if (down) keys.add(code);
          else keys.delete(code);
          window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}));
        };
        const bottom = y === 4680;
        for (let i=0; i<1000 && !Diving.finished; i++) {
          const p = Diving.debugState.player;
          hold('KeyA',p.x>x+4);
          hold('KeyD',p.x<x-4);
          hold('KeyW',p.y>y+4);
          hold('KeyS',p.y<y-4 || bottom);
          Diving.update(1/60);
          if (Math.abs(p.x-x)<5 && (bottom ? Diving.hudData.depth === 1900 : Math.abs(p.y-y)<5)) break;
        }
        for (const code of keys) hold(code,false);
        if (!bottom) for (let i=0;i<25;i++) Diving.update(1/60);
        return Diving.hudData.depth;
      };
      const steps = [[3840,1730],[4036,1730],[4036,2220],[3950,2220],[3950,3610],[4350,3610],[4350,4250],[3960,4250],[3960,4680]];
      const depths = steps.map(([x,y])=>swim(x,y));
      const finished = Diving.finished;
      seed=42;
      Game.jump('dive',true);
      const key=(type,code)=>window.dispatchEvent(new KeyboardEvent(type,{code}));
      key('keydown','KeyM');
      const initialAir=Diving.hudData.oxygen;
      key('keydown','Space');
      key('keydown','KeyS');
      for(let i=0;i<90;i++) Diving.update(1/60);
      const still=Diving.debugState;
      const paused=still.chartOpen && still.elapsed===0 && still.harpoons===0 && Diving.hudData.oxygen===initialAir;
      key('keyup','KeyS');
      key('keyup','Space');
      key('keyup','KeyM');
      // 从热泉的侧缝绕到鲸落。沉船在同一个纵深的西侧，横穿中部水道可以直达。
      const sites=[[4250,420],[3870,410],[3850,1230],[4790,1240],[4790,1600],[5060,1580],
        [4790,1630],[4790,2310],[5300,2330],[5300,2680],[4860,2280],[2710,2250],[2016,2400]];
      for (const [x,y] of sites) swim(x,y);
      const before=Diving.debugState.cash;
      const air=Diving.hudData.oxygen;
      swim(2016,2610);
      const reward=Diving.debugState.cash-before;
      const recovered=Diving.hudData.oxygen>air;
      swim(2016,2400);
      swim(2016,2610);
      const journey=Diving.debugState;
      const repeat=journey.cash-before;
      key('keydown','KeyM');
      window.dispatchEvent(new Event('blur'));
      const closed=!Diving.debugState.chartOpen;
      Game.jump('dive',true);
      const reset=Diving.debugState.discovered===0 && !Diving.debugState.chartOpen;
      return {spawn,initial,depths,finished,paused,closed,reset,reward,recovered,repeat,
        found:journey.discovered,last:journey.player,alive:!journey.finished};
    } finally {
      Math.random = random;
    }
  })()`);
  check('首潜在地图中间，握寿司的两种食材都存在', route?.spawn.x===3840 && route.initial.includes('sardine') && route.initial.includes('mackerel'));
  check('沿中央水道游至海底', !route?.finished && route?.depths.at(-1)===1900, JSON.stringify(route?.depths));

  check('按住海图时停止耗氧和操作，窗口失焦时关闭',route?.paused && route.closed,JSON.stringify(route));
  check('四处探索点可达并补氧，完成后只结算一次',route?.alive && route.found===4 && route.recovered &&
    route.reward===4500 && route.repeat===4500, JSON.stringify(route));
  check('下一次潜水独立记录探索进度',route?.reset);
  // 重新启动后从实际的据点面板进入小游戏。旧监听残留会使同一次按键累计多次。
  const reboot = await ev(`(() => {
    Game.boot();
    Game.boot();
    Game.jump('hub', true);
    Game.S.miniGames.unlocked.arcade = true;
    Game.S.miniGames.seahorseRegistry.registered = ['csv_seahorse'];
    Game.jump('minigame', true);
    const row = HubScene.debugPanel.rows.findIndex(r => r.action?.id === 'seahorse');
    const fire = code => {
      window.dispatchEvent(new KeyboardEvent('keydown', {code, cancelable: true}));
      window.dispatchEvent(new KeyboardEvent('keyup', {code}));
    };
    fire('Digit' + (row + 1));
    fire('Space');
    const race = Minigames.debugState.race;
    const playing = Game.state;
    Game.jump('hub', true);
    fire('Space');
    return { playing, presses: race?.mash, afterExit: Minigames.debugState.race?.mash };
  })()`);
  check('重新启动后每次输入只到达当前场景一次', reboot?.playing === 'minigame' &&
    reboot.presses === 1 && reboot.afterExit === 1, JSON.stringify(reboot));

  check('页面无未捕获异常', s.errors.length === 0, s.errors.join(' | ').slice(0, 600));
  s.finish('SCENE-UI DONE');
} finally {
  await s.close();
}
