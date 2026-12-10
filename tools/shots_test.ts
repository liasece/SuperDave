/**
 * shots_test.ts — 纯截图套件：逐个画面导航后截图，输出到 tools/shots/。
 *
 * 这就是旧 cdp_shots.mjs 的全部工作。旧 cdp_test.mjs 已删除：它只有
 * 「下潜移动 + 发射 + 两张截图」而没有任何断言（页面无报错时恒绿），
 * flow_test.ts 已用真实断言完整覆盖同一条路径。
 * 本套件只留证、不做玩法断言，所以不进默认验收；需要看画面时单独跑，
 * 或跑任何套件时带快照（DAVE_SHOTS=1 时 s.shot() 会落盘）。
 *
 * 用法：先 npm run build，再 node tools/shots_test.ts
 */
import { GAME_URL, launchSession, sleep } from './cdp.ts';

const PAGES = [
  ['title', ''],
  ['hub', '?autostart=hub'],
  ['dive', '?autostart=dive'],
  ['boss', '?autostart=boss'],
  ['farm', '?autostart=farm'],
  ['kelp', '?autostart=kelp'],
  ['village', '?autostart=village'],
  ['minigame', '?autostart=minigame'],
  ['restaurant', '?autostart=restaurant'],
  ['results', '?autostart=results'],
  ['night', '?autostart=night'],
  ['shop', '?autostart=shop'],
  ['codex', '?autostart=codex'],
  // 功能面板：与 panels_test.ts 同一批入口，截图和断言用同一套路径
  ['panel_weapons', '?autostart=weapons'],
  ['panel_amulets', '?autostart=amulets'],
  ['panel_materials', '?autostart=materials'],
  ['panel_quests', '?autostart=quests'],
];

const s = await launchSession({ port: 9225, profile: '/tmp/dave-cdp-shots', label: 'shots' });
try {
  for (const [name, qs] of PAGES) {
    await s.navigate(GAME_URL + qs);
    // 等这个画面真的画完第一帧再截：优先等据点/潜水等模块就绪，兜底固定等待动画入场。
    if (qs.includes('autostart=hub') || qs.includes('autostart=weapons') || qs.includes('autostart=amulets') || qs.includes('autostart=materials') || qs.includes('autostart=quests') || qs.includes('autostart=codex') || qs.includes('autostart=shop')) {
      // PNG 全量后基底解码慢：等到据点状态 + 首帧真正画完才截，否则截到标题渐变空帧。
      await s.waitFor("!!(window.Game && Game.S && window.HubScene && Game.state === 'hub')", 12000);
      await s.waitFor("document.querySelectorAll('canvas').length > 0 && (window.__hubFramesPainted || document.getElementById('game-canvas'))", 6000).catch(() => {});
      await sleep(1500);
    } else if (qs.includes('autostart=dive') || qs.includes('autostart=boss') || qs.includes('autostart=restaurant')) {
      await s.waitFor("!!(window.Game && Game.S)", 6000);
      await sleep(2200);
    } else {
      await s.waitFor("!!(window.Game && Game.S)", 6000);
      await sleep(1600);
    }
    await s.shot(name, { force: true });
  }
  s.finish('SHOTS DONE');
} catch (e) {
  console.error('FAIL', String(e));
  process.exitCode = 1;
} finally {
  await s.close();
}
