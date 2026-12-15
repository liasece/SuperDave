/** 用实际的游戏主循环重放固定帧数，单独记录首帧、稳态和模型读回，避免把合成帧率当作设备帧率。 */
import { launchSession, GAME_URL } from './cdp.ts';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const target = process.argv[2] ? pathToFileURL(process.argv[2]).href : GAME_URL;
const names = process.argv.slice(3);
const frames = Number(process.env.DAVE_FRAMES ?? 150);
assert.ok(Number.isSafeInteger(frames) && frames > 0, 'DAVE_FRAMES 必须是正整数');
const s = await launchSession({ profile: '/tmp/dave-profile', collectConsoleErrors: true });

function installClock() {
  const page = window as any;
  const native = window.requestAnimationFrame.bind(window);
  const queue = new Map<number, FrameRequestCallback>();
  let seq = 0,
    tick = 0,
    seed = 541;
  Math.random = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  window.requestAnimationFrame = (cb) => {
    queue.set(++seq, cb);
    return seq;
  };
  window.cancelAnimationFrame = (id) => {
    queue.delete(id);
  };
  page.probe = {
    async advance() {
      await new Promise(native);
      const callbacks = [...queue.values()];
      queue.clear();
      const now = ++tick * (1000 / 60);
      const begin = performance.now();
      for (const cb of callbacks) cb(now);
      await Promise.resolve();
      return performance.now() - begin;
    },
  };
}

async function measure(name: string, count: number) {
  const page = window as any;
  const { advance } = page.probe;
  const { Game, Model3D, Diving } = page;
  const reads = CanvasRenderingContext2D.prototype.getImageData;
  const frame = Model3D.frame;
  let pixels = 0,
    calls = 0,
    readMs = 0;
  const data = new Map<string, { calls: number; ms: number; read: number; pixels: number }>();
  const reset = () => {
    pixels = 0;
    calls = 0;
    readMs = 0;
    data.clear();
  };
  CanvasRenderingContext2D.prototype.getImageData = function (...args) {
    const t = performance.now();
    const img = reads.apply(this, args);
    readMs += performance.now() - t;
    pixels += img.width * img.height;
    calls++;
    return img;
  };
  for (const ctor of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!ctor) continue;
    const proto = ctor.prototype as any;
    const read = proto.readPixels;
    proto.readPixels = function (...args: any[]) {
      const t = performance.now();
      read.apply(this, args);
      readMs += performance.now() - t;
      pixels += args[2] * args[3];
      calls++;
    };
  }
  if (window.WebGL2RenderingContext) {
    const proto = window.WebGL2RenderingContext.prototype as any;
    const get = proto.getBufferSubData;
    proto.getBufferSubData = function (...args: any[]) {
      const t = performance.now();
      get.apply(this, args);
      readMs += performance.now() - t;
    };
  }
  Model3D.frame = function (...args) {
    const key = args[0];
    let rec = data.get(key);
    if (!rec) {
      rec = { calls: 0, ms: 0, read: 0, pixels: 0 };
      data.set(key, rec);
    }
    const t = performance.now(),
      before = calls,
      size = pixels;
    const result = frame.apply(this, args);
    rec.ms += performance.now() - t;
    rec.calls++;
    rec.read += calls - before;
    rec.pixels += pixels - size;
    return result;
  };
  const key = (code: string, down: boolean) =>
    window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
  const first = await advance();
  const firstModels = +[...data.values()].reduce((ms, rec) => ms + rec.ms, 0).toFixed(2);
  if (name === 'dive') key('KeyS', true);
  const times: number[] = [];
  const intervals: number[] = [];
  const warmup = 36;
  for (let i = 0; i < warmup; i++) await advance();
  if (name === 'dive') key('KeyS', false);
  if (name === 'hub') key('KeyD', true);
  reset();
  let prev = performance.now();
  for (let i = 0; i < count; i++) {
    // 固定种子下第一道障碍会在采样期内抵达，按实际跳跃键让统计帧都留在跑酷场景。
    if (name === 'minigame' && i + warmup === 151) {
      key('Space', true);
      key('Space', false);
    }
    times.push(await advance());
    const t = performance.now();
    intervals.push(t - prev);
    prev = t;
  }
  if (name === 'hub') key('KeyD', false);
  const stats = Model3D.stats();
  const round = (n: number) => +n.toFixed(2);
  function summarize(row: number[]) {
    row.sort((a, b) => a - b);
    return {
      mean: round(row.reduce((x, y) => x + y, 0) / row.length),
      p50: round(row[Math.floor(row.length / 2)]),
      p95: round(row[Math.ceil(row.length * 0.95) - 1]),
      max: round(row.at(-1)!),
      over33: row.filter((t) => t > 33.34).length,
    };
  }
  const top = [...data]
    .sort((a, b) => b[1].ms - a[1].ms)
    .slice(0, 7)
    .map(([key, r]) => [key, r.calls, round(r.ms), r.read, r.pixels]);
  const result = {
    name,
    state: Game.state,
    first: round(first),
    firstModels,
    frames: count,
    work: summarize(times),
    interval: summarize(intervals),
    readMs: round(readMs),
    calls,
    pixels,
    stats,
    top,
    depth: name === 'dive' ? Diving.hudData?.depth : null,
  };
  const pause = { calls: 0, resumed: false };
  if (name === 'hub' && Model3D.finishFrame) {
    const hits = () => [...data.values()].reduce((sum, rec) => sum + rec.calls, 0);
    key('KeyP', true);
    key('KeyP', false);
    for (let i = 0; i < 40; i++) await advance();
    const frozen = hits();
    for (let i = 0; i < 10; i++) await advance();
    pause.calls = hits() - frozen;
    key('KeyP', true);
    key('KeyP', false);
    await advance();
    pause.resumed = hits() > frozen;
  }
  return { ...result, pause: name === 'hub' && Model3D.finishFrame ? pause : undefined };
}

try {
  // Node 直接执行本脚本时会擦除类型。只在独立的测试页面中接管帧时钟。
  await s.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + installClock.toString() + ')()' });
  for (const name of names.length ? names : ['dive', 'restaurant', 'hub', 'farm', 'village']) {
    await s.navigate(target + '?autostart=' + name);
    await s.ready('window.Game?.state === ' + JSON.stringify(name) + ' && window.Model3D?.ready', 15000);
    const result = await s.evStrict('(' + measure.toString() + ')(' + JSON.stringify(name) + ',' + frames + ')');
    console.log(JSON.stringify(result));
    assert.equal(result.state, name);
    assert.ok(result.stats.bytes <= result.stats.maxBytes);
    if (result.stats.pendingBytes != null) assert.ok(result.stats.pendingBytes <= 12 * 1024 * 1024);
    if (result.pause) assert.deepEqual(result.pause, { calls: 0, resumed: true });
    if (name === 'dive') assert.ok(result.depth > 0);
    assert.ok(result.top.length > 0);
  }
  assert.deepEqual(s.errors, []);
} catch (e) {
  console.error(s.errors);
  throw e;
} finally {
  await s.close();
}
