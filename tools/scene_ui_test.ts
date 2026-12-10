/* scene_ui_test.ts — 场景切换 UI 清理回归验收：
 * 转场必须关掉上一场景的全部界面（餐厅外壳、菜单面板、潜水 HUD、结算面板），
 * 目的地界面随后显式建立。历史事故：调试栏在餐厅点「潜水」时，餐厅营业外壳
 * （.rc-root）穿过切场残留在潜水画面上，因为旧调试旁路的 hideAllScreens
 * 不认识外壳这一层。现在所有转场共用 create-runtime 的 transitionTo 与
 * ui-facade 的 clearSceneScopedUi，本套件逐条断言四条路径：
 *   1. autostart 餐厅营业中 → 点调试栏潜水（原事故路径）
 *   2. 餐厅 pending 点营业横幅开菜单 → 点调试栏潜水（菜单+外壳双残留面）
 *   3. Game.jump('dive') 非调试路径从餐厅切潜水
 *   4. 潜水结束 → 结算面板建立且潜水 HUD 消失 → jump hub 结算面板消失 */
import { GAME_URL, sleep, launchSession } from './cdp.ts';

const s = await launchSession({ port: 9341, profile: '/tmp/dave-cdp-sceneui', label: 'sceneui' });
try {
  const ev = s.ev;
  const check = s.check;
  const waitFor = s.waitFor;
  const has = (expr: string) =>
    ev(`!!(${expr})`).then((v) => v === true);

  await s.navigate(GAME_URL + '?autostart=restaurant');
  await s.ready("Game.state === 'restaurant'", 10000, 'autostart 进入餐厅');
  await waitFor(`!!document.querySelector('.rc-root')`, 8000);
  check('营业中外壳可见（前置条件）', await has(`document.querySelector('.rc-root')`));

  // 路径 1：原事故——餐厅营业中点击调试栏「潜水」。
  await ev(`document.querySelector('[data-jump-to="dive"]').click()`);
  await waitFor(`Game.state === 'dive'`, 8000);
  await sleep(700);
  check('切潜水后外壳消失', !(await has(`document.querySelector('.rc-root')`)), 'state=' + (await ev(`Game.state`)));
  check('切潜水后潜水 HUD 在场', await has(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('结束潜水'))`));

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

  check('页面无未捕获异常', s.errors.length === 0, s.errors.join(' | ').slice(0, 600));
  s.finish('SCENE-UI DONE');
} finally {
  await s.close();
}
