/**
 * single_test.ts — 验单文件版 dist/dave-demo.html 能独立跑起来。
 *
 * 为什么要单独验：历史链路曾自己维护一份模块清单，新增模块时没同步，
 * 产物少了多个模块而打开是空白页，所以必须直接以 file:// 打开产物检查。
 * 这个脚本直接以 file:// 打开产物，检查模块是否齐全、Hub 是否画得出来。
 *
 * 启动、求值、清理样板都在 tools/cdp.ts，这里只写断言。
 * 用法：先 npm run build，再 node tools/single_test.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { GAME_URL, ROOT, launchSession } from './cdp.ts';

/* index.html 里有、单文件版也必须有的模块 */
const REQUIRED = ['Game', 'UI', 'UI2', 'Save', 'DATA',
  'Farm', 'Village', 'Minigames', 'Diving', 'SFX', 'THREE', '__MODEL3D__', 'MODEL_SPECS', 'Model3D'];

if (!fs.existsSync(path.join(ROOT, 'dist', 'dave-demo.html'))) {
  console.log('还没打包，先跑 npm run build');
  process.exitCode = 1;
} else {
  const s = await launchSession({ profile: '/tmp/dave-single', label: 'single' });
  try {
    await s.send('Network.enable');
    await s.send('Network.emulateNetworkConditions', {
      offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
    });
    await s.navigate(GAME_URL);
    const ready = await s.ready('!!(window.Game && window.UI && window.UI2 && window.Save)', 10000, '单文件版模块加载');
    const missing = await s.ev(
      `['${REQUIRED.join("','")}'].filter(function(k){ return typeof window[k] === 'undefined'; }).join(',')`);
    const models = await s.ev('Object.keys(window.MODEL_SPECS || {}).length');
    const modelReady = await s.ev('!!(window.Model3D && Model3D.ready)');

    const ev = s.evStrict;
    await ev("document.querySelector('#pixel-size-toggle').click()");
    await s.waitFor("!!document.querySelector('.modal-close')");
    await ev("document.querySelector('.modal-close').click()");
    s.check('关闭像素设置回到标题', await s.waitFor("!!document.querySelector('.title-screen')"));
    await ev("const testSave=Save.defaultState();testSave.day=6;testSave.settings={sound:true,pixelSize:1.75};Save.save(testSave)");
    await s.navigate(GAME_URL + '?reload=1');
    await s.ready("!!document.querySelector('.title-buttons .btn-primary') && Save.load()?.day===6",10000);
    s.check('恢复小数粒度，启动保持静音', await ev("document.querySelector('#pixel-size-toggle').innerText.includes('1.75') && document.querySelector('#sound-toggle').getAttribute('aria-pressed')==='false'"));
    await ev("document.querySelector('.title-buttons .btn-primary').click()");
    const visible = await s.waitFor("!!document.querySelector('.modal .btn-danger')",1500);
    s.check('覆盖存档前显示确认层', visible && await ev("(()=>{const b=document.querySelector('.modal .btn-danger'),r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.left+5,r.top+10))})()"));
    if (visible) await ev("document.querySelector('.modal .btn-ghost').click()");
    s.check('取消开局保留旧进度', await ev("Save.load()?.day===6 && !!document.querySelector('.title-screen')"));
    await s.ev("Game.jump('hub')");
    await s.waitFor(`!!(window.HubScene && HubScene.start && Game.state === "hub")`, 5000)
      .then(() => s.ev('true'), () => s.ev('false'));
    const cards = await s.ev('!!(window.HubScene && HubScene.start && Game.state === "hub")');
    await s.shot('single_hub');

    console.log('模块就绪:', !!ready, '| 模型规格:', models, '| 模型渲染就绪:', modelReady, '| 据点场景就绪:', cards);
    if (missing) console.log('缺失模块:', missing);
    s.check('单文件版模块齐全', !missing, missing || undefined);
    s.check('单文件版据点场景就绪', cards === true);
    s.check('模型规格内嵌且渲染器就绪', models === Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT,'src','model-specs.json'),'utf8'))).length && modelReady === true, 'specs=' + models + ' ready=' + modelReady);
    s.finish('SINGLE OK');
  } catch (e) {
    console.error('FAIL', String(e));
    process.exitCode = 1;
  } finally {
    await s.close();
  }
}
