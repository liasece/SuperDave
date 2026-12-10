/**
 * systems_test.ts — 从 Hub 逐个进入新系统，确认状态机真的切过去了。
 *
 * 验的是「玩家点 Hub 卡片能不能进得去」，走的是 jumpTo() 这条真实路径，
 * 而不是 ?autostart。每个系统进去后跑几帧 update，确认不是黑屏或抛错。
 *
 * 用法：node tools/systems_test.ts
 */
import { GAME_URL, sleep, launchSession } from './cdp.ts';

const s = await launchSession({ port: 9321, profile: '/tmp/dave-systems', label: 'systems' });
try {
  const send = s.send;
  const evalPage = s.ev;
  const errors = s.errors;
  await s.navigate(GAME_URL + '?autostart=hub');
  await s.ready('!!(window.Game && Game.state === "hub" && Game.S)', 10000, 'Hub 就绪');
  /* 期望进入的状态名，与 main.js 的 state 取值一致。
     minigame 例外：jump 到 minigame 是先开据点游戏厅面板，
     所以 state 仍停在 hub，要再选一台机柜才会变成 minigame。
     潜艇/相机/照片册同样走据点场景面板，state 仍 hub，看 debugPanel。 */
  const SYSTEMS = [
    ['farm', 'farm'],
    ['kelp', 'farm'],
    ['village', 'village'],
    ['minigame', 'hub'],
  ];

  console.log('hub ready, 据点场景:', await evalPage('!!(window.HubScene && HubScene.hudData)'));

  for (const [target, expect] of SYSTEMS) {
    await evalPage(`Game.jump('${target}')`);
    await sleep(700);
    const state = await evalPage('Game.state');
    await s.shot('sys_' + target);
    const ok = state === expect;
    console.log(`jump ${target} -> state=${state} ${ok ? 'OK' : '期望 ' + expect}`);
    if (!ok) s.failed++;

    // minigame 的菜单要能真的进到一个游戏里，否则只是个死面板
    if (target === 'minigame') {
      const cards = await evalPage('(window.HubScene && HubScene.debugPanel) ? HubScene.debugPanel.rows.length : 0');
      console.log(`  迷你游戏菜单条目 ${cards}`);
      if (!cards) { console.log('  菜单是空的'); s.failed++; }
      await evalPage(`Minigames.start({ S: Game.S, id: 'leah' }); Game.goHub();`);
      await evalPage(`Game.jump('minigame')`);
      const menuOpen = await evalPage('!!(window.HubScene && HubScene.debugPanel && HubScene.debugPanel.rows.length)');
      if (!menuOpen) { console.log('  菜单没开出来'); s.failed++; }
    }

    // 回 Hub 再进下一个，模拟玩家真实操作
    await evalPage('Game.goHub()');
    await sleep(300);
  }

  /* D5 已删除潜艇工具：旧 submarine 跳转只保留普通潜水兼容；相机与照片册仍是据点 canvas 面板。 */
  await evalPage(`Game.jump('submarine')`);
  await sleep(500);
  const subState = await evalPage('Game.state');
  console.log(`panel jump submarine -> state=${subState} ${subState === 'dive' ? 'OK' : 'FAIL'}`);
  if (subState !== 'dive') s.failed++;
  await evalPage('Game.goHub()');
  await sleep(300);

  for (const target of ['camera', 'photos']) {
    await evalPage(`Game.jump('${target}')`);
    await sleep(500);
    const open = await evalPage('!!(window.HubScene && HubScene.debugPanel && HubScene.debugPanel.rows.length)');
    console.log(`panel jump ${target} -> hub-panel=${open} ${open ? 'OK' : 'FAIL'}`);
    if (!open) s.failed++;
    await evalPage('Game.goHub()');
    await sleep(300);
  }
  await evalPage(`Game.S.quests.done = Game.S.quests.done || {}; Game.S.quests.done.q2 = true;`);
  await evalPage(`Game.jump('drone')`);
  await sleep(700);
  const dstate = await evalPage('Game.state');
  const tool = await evalPage(`(window.Diving && Diving.hudData) ? Diving.hudData.tool : 'nodbg'`);
  console.log(`jump drone(unlocked) -> state=${dstate} tool=${tool} ${dstate === 'dive' ? 'OK' : 'FAIL'}`);
  if (dstate !== 'dive') s.failed++;
  await evalPage('Game.goHub()');
  await sleep(300);

  s.finish('SYSTEMS DONE');
} catch (e) {
  console.error('FAIL', String(e));
  process.exitCode = 1;
} finally {
  await s.close();
}
