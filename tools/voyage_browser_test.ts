/** 直接打开发布文件、公用玩法输入和浏览器按钮。测试驾驶逻辑仅注入隔离的浏览器，不进入发行版。 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'vite';
import { LEGS, PROJECTS } from '../src/scripts/data/voyages.ts';
import { launchSession, GAME_URL, sleep } from './cdp.ts';

const built = await build({
  configFile: false, logLevel: 'silent',
  build: { write: false, lib: { entry: 'tools/voyage-player.ts', name: 'Pilot', formats: ['iife'] } },
});
const bundle = Array.isArray(built) ? built[0] : built;
assert.ok('output' in bundle);
const pilot = bundle.output.find(file => file.type === 'chunk');
assert.ok(pilot && pilot.type === 'chunk');
const browser = await launchSession({profile:'/tmp/dave-voyage', label:'voyage', collectConsoleErrors:true});
const ev = browser.evStrict;
const wait = (expr: string) => browser.ready(expr,15000,expr);
const game = (state: string) => wait('Game.state === ' + JSON.stringify(state));
const query = (selector: string) => 'document.querySelector(' + JSON.stringify(selector) + ')';
async function click(selector: string) {
  await wait('!!' + query(selector));
  await ev(query(selector) + '.click()');
}
async function choose(label: string) {
  const button = "[...document.querySelectorAll('button')].find(e=>e.textContent.includes(" + JSON.stringify(label) + "))";
  await wait('!!' + button);
  await ev(button + '.click()');
}
async function readDialogue() {
  await wait("!!document.querySelector('.dialog-box')");
  for (let k=0; k<20 && await ev("!!document.querySelector('.dialog-box')"); k++) {
    await click('.dialog-box');
    await sleep(35);
  }
}
async function picture(name:string) {
  const folder = process.env.VOYAGE_SHOTS;
  if (!folder) return;
  await sleep(850);
  const shot = await browser.send('Page.captureScreenshot',{format:'jpeg',quality:86});
  writeFileSync(join(folder,name + '.jpg'),Buffer.from(shot.data,'base64'));
}

async function visitHarbour() {
  // 从同一张港口地图逐项进入。离开后要能重新操作港口，不能留着遮挡下一次点击的旧面板。
  for (const target of ['shop','quests','materials','amulets','weapons','codex','camera','minigame',
                        'farm','kelp','landfarm','village']) {
    await choose('港口地图');
    await click('[data-port="' + target + '"]');
    const scene = ['farm','kelp','landfarm'].includes(target) ? 'farm' : target==='village' ? 'village' : 'hub';
    await game(scene);
    if (scene==='hub') {
      await wait('HubScene.panelOpen');
      assert.equal(await ev('HubScene.debugPanel.type'),target==='minigame'?'minigames':target);
    }
    if (scene==='village' && await ev("!!document.querySelector('.dialog-box')")) await readDialogue();
    await browser.tapKey('Escape',27);
    await game('hub');
    await wait("!!document.querySelector('.trip-bar')");
  }
}

async function prepare(day:number) {
  await choose('鱼市');
  await wait("!!document.querySelector('.balance')");
  if (day === 2) await picture('market');
  for (let k=0;k<50 && await ev("!!document.querySelector('.stock button')");k++) {
    await click('.stock button:last-child');
  }
  await choose('港口建设');
  for (const project of PROJECTS) {
    const selector = '[data-build="' + project.id + '"]:enabled';
    if (await ev('!!' + query(selector))) await click(selector);
  }
  if (day === 35) await picture('projects');
  await choose('港口地图');
  await click('[data-port="shop"]');
  await wait('HubScene.panelOpen');
  await ev(`for(const id of ['carry','harpoon','tank','fins','light']) {
    const code='Digit'+(Object.keys(DATA.upgrades).indexOf(id)+1);
    HubScene.onKey({code}); HubScene.onKeyUp({code});
  }
  HubScene.onKey({code:'KeyE'}); HubScene.onKeyUp({code:'KeyE'})`);
  await wait("!!document.querySelector('.trip-bar')");
  if (day !== 2 && day % 10 !== 1) return;
  const fields = 'JSON.stringify([Game.S.day,Game.S.voyage,Game.S.cash,Game.S.debt,Game.S.upgrades])';
  const before = await ev(fields);
  await browser.send('Page.reload');
  await sleep(550);
  await click('.title-buttons button:nth-child(2)');
  await readDialogue();
  await game('hub');
  assert.equal(await ev(fields), before, '重载后航次、建设或账户不一致');
}

try {
  await browser.send('Page.addScriptToEvaluateOnNewDocument',{source:pilot.code});
  await browser.navigate(GAME_URL);
  await click('.title-buttons .btn');
  await readDialogue();
  let seconds=0, diners=0, deaths=0;
  for (let day=1;day<=60;day++) {
    await game('hub');
    await wait("!!document.querySelector('.trip-bar')");
    const n = await ev('Game.S.voyage.log.length');
    if (day===1) {
      await picture('deck');
      await click('.journal-open');
      await picture('chartbook');
      await click('.dismiss');
      await visitHarbour();
    } else await prepare(day);

    for (let i=0;i<2;i++) {
      await click('[data-port="dive"]');
      await game('dive');
      if (day===1) await picture('water');
      const [duration,dead] = await ev('[Pilot.navigateReef(Diving,' + n + '),Diving.result.dead]');
      seconds += duration;
      await game('results');
      if (day===1) await picture('landing');
      if (dead) deaths++;
      if (dead && !i) {
        await choose('回港整备');
        await game('hub');
        continue;
      }
      await choose('备菜');
      break;
    }
    if (await ev("Game.state==='boat-night'")) await ev('for(let k=0; k<74; k++)BoatNight.update(1/30)');
    await game('restaurant');
    if (day===1) await picture('pending');
    await click('.rc-start');
    if (day===1 && process.env.VOYAGE_SHOTS) {
      await wait("Restaurant.debugState.customers.some(c=>c.state==='waiting')");
      await picture('service');
    }
    const [duration,guests] = await ev('[Pilot.serveDinner(Restaurant),Restaurant.nightResult.reviews]');
    seconds += duration;
    diners += guests;
    await game('night');
    if (day===1 || n===LEGS.length-1) await picture('close'+n);
    const [count,cash,debt,projects] = await ev('[Game.S.voyage.log.length,Game.S.cash,Game.S.debt,Game.S.voyage.projects.length]');
    assert.ok(count===n || (count===n+1 && guests>0));
    assert.ok(cash>=0 && debt>=0);
    console.log(JSON.stringify({day,count,cash,debt,projects,guests,seconds:Math.round(seconds)}));
    if (count===LEGS.length && !debt) {
      await click('.modal .btn');
      await readDialogue();
      await game('ending');
      await picture('ending');
      assert.equal(projects,PROJECTS.length);
      console.log(await ev('document.querySelector(".ending-screen").innerText'),{seconds, diners, deaths});
      break;
    }
    if (day===3) {
      await click('.modal .btn');
      await game('hub');
      await click('[data-port="sleep"]');
    } else await choose('休息到明早');
    await readDialogue();
  }
  await game('ending');
  assert.deepEqual(browser.errors,[]);
} catch (error) {
  console.error(await ev('[Game.state,Game.S?.day,document.body.innerText.slice(0,350)]'));
  await picture('fail');
  throw error;
} finally {
  await browser.close();
}
