/** 预览只向回环地址提供项目模型和本地依赖，捕获丢失的脚本与交互回归。 */
import { ROOT, launchSession } from './cdp.ts';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import assert from 'node:assert/strict';

const mime: Record<string, string> = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.glb': 'model/gltf-binary' };
const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1').pathname;
  if (url === '/favicon.ico') return res.writeHead(204).end();
  try {
    if (!/^\/(preview|models|node_modules\/three)\//.test(url)) throw Error('path');
    const data = await readFile(join(ROOT, url));
    res.writeHead(200, { 'Content-Type': mime[extname(url)] ?? 'application/octet-stream' }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});
const s = await launchSession({profile:'/tmp/dave-preview',collectConsoleErrors:true});
try {
  await new Promise<void>(r => server.listen(0, '127.0.0.1', r));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  await s.navigate('http://127.0.0.1:' + address.port + '/preview/model3d.html');
  const ev = s.evStrict;
  const director = () => ev("document.querySelector('#btn-director').getAttribute('aria-pressed')");
  assert.ok(await s.waitFor(`!!document.querySelector('[data-mcat="chars"]')`,10000), s.errors.join(' '));
  await ev(`document.querySelector('[data-mcat="chars"]').click();document.querySelector('[data-char="dave"]').click()`);
  await ev(`document.querySelector('#state-list [data-src$="dave_daily.glb"]').click()`);
  assert.ok(await s.waitFor(`document.querySelector('#action-list').innerText.includes('jump')`), s.errors.join(' '));
  const step = (key: string) => ev("window.dispatchEvent(new KeyboardEvent('keydown',{key:'"+key+"'}))");
  await step('ArrowRight');
  assert.ok(await s.waitFor(`!document.querySelector('#st-source').innerText.includes('dave_daily.glb')`));
  await step('ArrowLeft');
  assert.ok(await s.waitFor(`document.querySelector('#st-source').innerText.includes('dave_daily.glb')`));
  await ev("document.querySelector('#viewport canvas').scrollIntoView({block:'center',behavior:'instant'})");
  const {x,y} = await ev("(() => {const b=document.querySelector('#viewport canvas').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()");
  const mouse = (type:string,dx=0) => s.send('Input.dispatchMouseEvent',{type,x:x+dx,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  await mouse('mousePressed'); await mouse('mouseReleased');
  assert.equal(await director(),'true');
  await mouse('mousePressed'); await mouse('mouseMoved',32); await mouse('mouseReleased',32);
  assert.equal(await director(),'false');
  await ev("document.querySelector('#btn-director').click()");
  assert.equal(await director(),'true');
  console.log('PREVIEW DONE');
} finally {
  server.close();
  await s.close();
  if (s.errors.length) console.error(s.errors.slice(0,4));
}
s.finish('模型筛选、动作、方向键和导演模式通过');
