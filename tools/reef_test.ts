/** 在潜水员实际可移动的网格中搜索通路，防止局部地形变动把深海或拍摄点封死。 */
import assert from 'node:assert/strict';
import { BUILDINGS, HUB_LAYOUT, WALK_TOP, WALK_BOTTOM, WORLD_W as STREET_WIDTH } from '../src/scripts/data/hub.ts';
import { SEAT_XS, SEAT_Z, RESTAURANT_CAMERA } from '../src/scripts/data/restaurant-layout.ts';
import { DATA } from '../src/scripts/data/game-data.ts';
import { LANDMARKS } from '../src/scripts/features/diving/model/gardens.ts';
import { SITES, BONUS, visitSite } from '../src/scripts/features/diving/model/expedition.ts';
import { SCROLL, SHARDS, CHESTS, below, PLATFORMS, MAX_DIVE_Y, PLAYER_TERRAIN_MARGIN, PX_PER_M, SURFACE_Y, WORLD_W, moveInWater, reefAt, waterY } from '../src/scripts/data/reef.ts';
import { CHARACTERS, resolveCharacterPose } from '../src/scripts/render3d/character-config.ts';
import fs from 'node:fs';

const radius = PLAYER_TERRAIN_MARGIN;
const step = 20, columns = WORLD_W / step;
const points = new Set<number>();
const queue = [{ x: WORLD_W / 2, y: SURFACE_Y + 60 }];
const key = (x:number,y:number) => (y * columns + x) / step;
points.add(key(queue[0].x, queue[0].y));
for (let i=0; i<queue.length; i++) {
  const pos = queue[i];
  for (const [dx,dy] of [[step,0],[-step,0],[0,step],[0,-step]]) {
    const x = pos.x+dx, y = pos.y+dy;
    if (x < 30 || x > WORLD_W-30 || y < SURFACE_Y || y > MAX_DIVE_Y || points.has(key(x,y))) continue;
    const next = moveInWater(pos,x,y,radius);
    if (next.x !== x || next.y !== y) continue;
    assert.equal(reefAt(x,y),null);
    points.add(key(x,y));
    queue.push(next);
  }
}
assert.equal((MAX_DIVE_Y-SURFACE_Y) / PX_PER_M,1900);
assert.ok(queue.some(p=>p.y === MAX_DIVE_Y));
for (const spot of DATA.demoPhotoSpots ?? []) {
  assert.ok(queue.some(p=>Math.hypot(p.x-spot.x,p.y-spot.y)<60),spot.id);
  const depth = (spot.y-SURFACE_Y)/PX_PER_M;
  assert.equal(DATA.zones.find(z=>depth>=z.from && depth<z.to)?.id,spot.zone);
}
for (const p of PLATFORMS) {
  assert.ok(queue.some(pos=>Math.abs(pos.x-p.cx)<p.w/3 && Math.abs(pos.y-(p.ty-radius))<step),JSON.stringify(p));
  const safe = waterY(p.cx,p.ty+10,28,SURFACE_Y,MAX_DIVE_Y);
  assert.ok(safe !== null && !reefAt(p.cx,safe) && Math.abs(safe-p.ty) <= 30,JSON.stringify(p));
}
for(const item of [SCROLL,...SHARDS,...CHESTS,...LANDMARKS]) {
  const p=below(item.x,item.y);
  assert.equal(p?.ty,item.y,JSON.stringify(item));
  assert.ok(queue.some(q=>Math.hypot(q.x-item.x,q.y-(item.y-radius))<36),JSON.stringify(item));
}
const visited=new Set<number>();
for (const site of SITES) {
  assert.ok(queue.some(q=>Math.hypot(q.x-site.x,q.y-site.y)<24),site.name);
  assert.equal(visitSite(visited,site)?.bonus,visited.size===SITES.length?BONUS:0);
  assert.equal(visitSite(visited,site),null);
}
assert.equal(visited.size,SITES.length);
console.log('可达水域格点',queue.length,'可达台面',PLATFORMS.length,'拍摄点',DATA.demoPhotoSpots?.length);
const specs = JSON.parse(fs.readFileSync('src/model-specs.json','utf8'));
// 模型宽度取自与据点绘制相同的比例。两个码头共用模型，但位置各自计算。
let right = 0;
for (const entry of [...BUILDINGS].sort((a,b) => a.x - b.x)) {
  const layout = HUB_LAYOUT[entry.id];
  assert.ok(layout && specs[layout.key], entry.name);
  const half = layout.h * layout.aspect / 2;
  assert.ok(entry.x - half > right, entry.name + ' 与左边建筑重叠');
  right = entry.x + half;
  assert.ok(right <= STREET_WIDTH && entry.y >= WALK_TOP && entry.y <= WALK_BOTTOM, entry.name);
}
console.log('据点入口', BUILDINGS.length);
function readModel(file: string) {
  const bytes = fs.readFileSync(file);
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
}

// 运行时直接建模，预览器读取 GLB。检查实际导出结果才能发现只修改了一端的座位错位。
for (const time of ['day', 'night', 'veranda']) {
  const name = 'restaurant_' + time;
  const {nodes} = readModel('models/scene/' + name + '.glb');
  const stoolXs: number[] = [];
  for (const node of nodes) {
    if (node.name !== 'restStool') continue;
    const [x,,z] = node.translation;
    assert.ok(Math.abs(z - SEAT_Z) < 1e-5);
    stoolXs.push(Math.round(640 + x * 1280 / 9.6));
  }
  assert.deepEqual(stoolXs.sort((a,b)=>a-b), SEAT_XS, name);
  const spec = specs['scene:' + name];
  assert.equal(spec.viewElevDeg, RESTAURANT_CAMERA.viewElevDeg);
  assert.equal(spec.viewCenterUp, RESTAURANT_CAMERA.viewCenterUp);
}
console.log('餐厅日夜与营业层座位', SEAT_XS.length);
for (const name of ['farm_garden', 'hub_cargo', 'hub_lighthouse', 'village_palace']) {
  const { meshes, animations } = readModel('models/scene/' + name + '.glb');
  assert.ok(specs['scene:' + name] && meshes?.length, name);
  assert.equal(animations?.length ?? 0, 0, name + ' 静态模型不能整组晃动');
}
const bound = new Set<string>();
for (const c of CHARACTERS) {
  assert.ok(c.states.some(s=>s.state===c.portraitState));
  for (const state of c.states) {
    assert.ok(!bound.has(state.model),state.model);
    bound.add(state.model);
    const spec = specs[state.model];
    assert.ok(spec, state.model);
    const gltf = readModel('models/chars/'+spec.id+'.glb');
    const clips = gltf.animations.map((a:{name:string})=>a.name.split(':').pop()?.replace(/_loop$/, ''));
    assert.deepEqual(clips, state.anims, state.model);
    for (const pose of state.poses) {
      const resolved = resolveCharacterPose(c.id,pose.pose,state.state);
      assert.equal(resolved?.key,state.model);
      assert.ok(clips.includes(resolved?.anim ?? clips[0]));
    }
  }
}
assert.equal(resolveCharacterPose('dave','stand','diving'),null);
assert.equal(resolveCharacterPose('dave','swim','daily'),null);
assert.equal(bound.size, Object.keys(specs).filter(k=>k.startsWith('chars:')).length);
console.log('角色', CHARACTERS.length, '状态模型', bound.size);
