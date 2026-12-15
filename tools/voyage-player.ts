// 浏览器和纯逻辑验收共用这组输入。导航只读取玩法公开的快照，不能改位置、库存或进度。
import { DATA } from '../src/scripts/data/game-data.ts';
import { PLATFORMS, WORLD_W, WORLD_H } from '../src/scripts/data/reef.ts';
import { LEGS, STATIONS, surveyAt, FISHING_GROUNDS } from '../src/scripts/data/voyages.ts';
import { SITES } from '../src/scripts/features/diving/model/expedition.ts';
import type { DivingGame } from '../src/scripts/features/diving/contracts.ts';
import type { RestaurantGame } from '../src/scripts/features/restaurant/contracts.ts';

type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const step = 40, width = WORLD_W / step, height = WORLD_H / step;
const point = (i: number) => ({ x: (i % width) * step, y: Math.floor(i / width) * step });
const grid = Array.from({ length: width * height }, (_,i) => {
  const {x,y} = point(i);
  return y >= 200 && y <= 4600 && x > 60 && x < WORLD_W - 60 && !PLATFORMS.some(p =>
    Math.abs(x - p.cx) < p.w/2 + 80 && y > p.ty - 80 && y < p.ty + p.depth + 80);
});
function nearest(p: Point) {
  let best = Infinity, choice = 0;
  for (let i=0; i<grid.length; i++) {
    if (!grid[i]) continue;
    const d = distance(p, point(i));
    if (d < best) { best = d; choice = i; }
  }
  return choice;
}
// 沿水道找一条留有刹车距离的路线，只在转角改变方向。
function path(from: Point, target: Point) {
  const start = nearest(from), end = nearest(target);
  const prev = new Int32Array(grid.length).fill(-1);
  prev[start] = start;
  const queue = [start];
  for (let i=0; i<queue.length && prev[end]<0; i++) {
    for (const next of [1,-1,width,-width]) {
      const n = queue[i] + next;
      if (prev[n] >= 0 || !grid[n]) continue;
      queue.push(n);
      prev[n] = queue[i];
    }
  }
  if (prev[end] === -1) throw new Error('航线中断 ' + JSON.stringify(target));
  const turns: Point[] = [target];
  for (let i = end; i !== start; i = prev[i]) {
    if (i-prev[i] !== prev[i]-prev[prev[i]]) turns.push(point(prev[i]));
  }
  return turns;
}

export const dt = 1/30;
export function navigateReef(api: DivingGame, index: number) {
  const leg = LEGS[index];
  const held = new Set<string>();
  const tap = (code: string) => { api.onKey({code}); api.onKeyUp({code}); };
  const setCamera = (on: boolean) => { if (on !== (api.activeTool === 'camera')) tap('KeyC'); };
  const steer = (code: string,on: boolean) => {
    if (on && !held.has(code)) { api.onKey({code}); held.add(code); }
    else if (!on && held.delete(code)) api.onKeyUp({code});
  };
  let last: Point = {x: 0, y: 0}, immobile = 0, nextAction = 0;
  let turns: Point[] = [], destination: Point | undefined;
  const sites = [...SITES];
  const grounds = FISHING_GROUNDS[DATA.fish[leg.fish].zone].map(id=>STATIONS[id]);
  const landed = api.workingState.voyage!.landed[leg.fish] || 0;
  const stock = api.workingState.icebox[leg.fish] || 0;
  while (!api.finished) {
    const dive = api.debugState, p = dive.player!, hud = api.hudView!;
    if (dive.elapsed > 250) throw new Error('未能靠近浮标 ' + JSON.stringify([leg.name,destination,p,turns]));
    if (!hud.hp) { api.update(dt); continue; }
    const i = dive.stops;
    const spot = i < leg.route.length ? STATIONS[leg.route[i]] : null;
    const full = hud.ice >= hud.iceMax;
    while (sites.length && dive.visited.includes(SITES.indexOf(sites[0]))) sites.shift();
    const needed = leg.goal === 'special' ? leg.count - landed : leg.service === 'signature' ? leg.quota - stock : 0;
    const outstanding = Math.max(0,needed - ((api.workingState.icebox[leg.fish] || 0) - stock));
    while (grounds.length && distance(p,grounds[0]) < 90) grounds.shift();
    const target = spot || (full ? undefined : outstanding && grounds.length ? grounds[0] : sites[0]);
    if (!target || hud.oxygen < 8) { api.endDive(); break; }
    if (destination !== target || immobile >= 1) {
      destination = target;
      turns = path(p,target);
      immobile = 0;
    }
    const predicted = {x:p.x+p.vx*.105,y:p.y+p.vy*.105};
    while (turns.length>1 && distance(predicted,turns.at(-1)!)<32) turns.pop();
    const next = turns.at(-1)!;
    const dx = next.x-predicted.x, dy = next.y-predicted.y;
    const arrived = distance(p,target)<85;
    steer('KeyA', !arrived && dx < -16);
    steer('KeyD', !arrived && dx > 16);
    steer('KeyW', !arrived && dy < -16);
    steer('KeyS', !arrived && dy > 16);
    if (distance(p,last)>30) { last = {...p}; immobile=0; }
    else if (!arrived) immobile += dt;

    if (dive.elapsed>=nextAction) {
      nextAction = dive.elapsed + .38;
      const lens = spot && distance(p,spot) < 105 && surveyAt(leg.survey,i) === 'lens';
      const near = dive.fishList.filter(f=>!f.dead && distance(p,f)<410 && Math.abs(f.y-p.y)<290);
      const subject = near.filter(f=>distance(p,f)<205).sort((a,b)=>distance(a,p)-distance(b,p))[0];
      const portrait = leg.goal==='portrait' && subject && !dive.portraits.includes(subject.id);
      if (lens || portrait) { setCamera(true); tap('Space'); }
      else {
        setCamera(false);
        const rank = (f: typeof near[number]) => distance(p,f) - (f.id===leg.fish ? 170 : 0)
          - (DATA.fish[f.id].damage ? 80 : 0);
        // 给指定鱼种保留冰柜空间。一路只捞最近的鱼，会在到达深海前装满冰柜。
        const selective = outstanding > 0 && hud.iceMax - hud.ice <= outstanding + 2;
        const fish = near.filter(f=>!selective || f.id === leg.fish).sort((a,b)=>rank(a)-rank(b))[0];
        if (fish && !full) api.onClick(fish.x-dive.camera.x,fish.y-dive.camera.y);
      }
    }
    api.update(dt);
  }
  return api.debugState.elapsed;
}

export function serveDinner(api: RestaurantGame, relaxed = false) {
  let time=0, nextAction=0;
  while (!api.finished && time<120) {
    const d=api.debugState, status=api.serviceStatus;
    if (time >= nextAction && !status.closing) {
      const c=d.customers.find(c=>c.state==='waiting' && !c.committed);
      const plate=d.seats.find(t=>t.dirty);
      if (d.cook) {
        if (Math.abs(d.cook.t-d.cook.zoneCenter) < (relaxed ? .102 : .034)) {
          api.onKey({code:'Space',key:' '});
          nextAction = time + .25;
        }
      } else if (plate) {
        api.onClick(plate.x,d.dirtyPlateY);
        nextAction = time + (relaxed ? .65 : .32);
      } else if (c) {
        if (c.teaNeed || (c.beerNeed && !c.beerDone)) api.onClick(c.x,d.bubbleY+32);
        else api.onKey({code:'Digit'+(1+c.orderRecipe),key:String(1+c.orderRecipe)});
        nextAction = time + (relaxed ? .65 : .32);
      } else if (!status.available && !status.outstanding) {
        api.forceEnd();
        break;
      }
    }
    api.update(dt);
    time+=dt;
  }
  return time;
}
