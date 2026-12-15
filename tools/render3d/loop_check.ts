#!/usr/bin/env node
/**
 * loop_check.ts — 循环动画闭合校验：对清单全部资产逐个建模并断言：
 *  1) loopSpecFor 给出的帧数符合按类别周期契约（非角色 12fps、角色类 24fps，周期按类别定，见 base.ts）；
 *  2) 每个可动节点都有名字且名字不重复（GLB 轨道按名索引）；固有静止的
 *     场景件（墙面家具、礁石地物、带状地形等）允许零可动节点——它们是
 *     合法静态模型，GLB 无片段、游戏里恒静止，不再靠根组呼吸凑轨道；
 *  3) poseAnim(phase=1) 与 poseAnim(phase=0) 全树姿态严格一致（首尾无缝）。
 * 清单与规格拼装直接借 render.ts 的 MANIFEST/specFor，口径与正式渲染同一来源。
 * 用法：node tools/render3d/loop_check.ts（失败时退出码 1）
 */
import { buildFish, buildShark, buildCeph, buildCrustacean, buildJelly, buildSeahorse, buildAnomalocaris,
  buildDiver, buildPerson, buildWalk, buildCasualWalk, buildBack, buildBoat, buildScene, buildSushi, buildIcon, buildCrop,
  buildRestSea, buildRestSeaGlint, buildRestSunMoon, buildRestStars, buildRestSky, buildRestClouds, buildRestBeach, buildRestBeam, buildRestFloor, buildRestCounter, buildRestStool, buildRestTableware, buildRestPrepStation, buildRestShelf, buildRestLantern, buildRestMenuBoard, buildRestFishPicture, buildRestFishTank, buildRestPlant, buildRestFan, buildRestTeaSet,
  buildReefPart, buildFarmPart, buildVillagePart, buildHubPart, poseAnim, resetPose, animatedNodes, loopSpecFor,
  LOOP_TARGET_SECONDS, LOOP_ICON_TARGET_SECONDS, CHAR_FPS, CHAR_KINDS } from './models.ts';
import { MANIFEST, specFor } from './render.ts';
import { Box3, OrthographicCamera, Vector3 } from 'three';
import { frameModel } from './studio.ts';
import { prepareMeshShading } from './mesh-shading.ts';

// 离开原点的物体在俯视时最容易重复平移。投影八角能同时发现中心偏移与深度方向漏算。
function checkFraming(box: Box3, aspect: number, elevation = 0) {
  const camera = new OrthographicCamera(-1, 1, 1, -1, .01, 200);
  frameModel(camera, box, aspect, elevation);
  camera.updateMatrixWorld(true);
  const center = box.getCenter(new Vector3()).project(camera);
  if (Math.abs(center.x) > 1e-6 || Math.abs(center.y) > 1e-6) return '正交取景中心偏移';
  const pt = new Vector3();
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        pt.set(x, y, z).project(camera);
        if (![pt.x, pt.y, pt.z].every(n => Number.isFinite(n) && Math.abs(n) <= 1)) return '正交取景裁切';
      }
    }
  }
  return null;
}


function buildRestPart(subtype, p, opts) {
  switch (subtype) {
    case 'sea': return buildRestSea(p, opts);
    case 'seaglint': return buildRestSeaGlint(p, opts);
    case 'sun': case 'moon': return buildRestSunMoon(p, opts);
    case 'stars': return buildRestStars(p, opts);
    case 'sky': return buildRestSky(p, opts);
    case 'clouds': return buildRestClouds(p, opts);
    case 'beach': return buildRestBeach(p, opts);
    case 'beam': return buildRestBeam(p, opts);
    case 'floor': return buildRestFloor(p, opts);
    case 'counter': return buildRestCounter(p, opts);
    case 'stool': return buildRestStool(p, opts);
    case 'tableware': return buildRestTableware(p, opts);
    case 'prepstation': return buildRestPrepStation(p, opts);
    case 'shelf': return buildRestShelf(p, opts);
    case 'lantern': return buildRestLantern(p, opts);
    case 'menuboard': return buildRestMenuBoard(p, opts);
    case 'fishpicture': return buildRestFishPicture(p, opts);
    case 'fishtank': return buildRestFishTank(p, opts);
    case 'plant': return buildRestPlant(p, opts);
    case 'fan': return buildRestFan(p, opts);
    case 'teaset': return buildRestTeaSet(p, opts);
    default: throw new Error('unknown restpart subtype: ' + subtype);
  }
}

function buildBySpec(spec) {
  const p = spec.palette || {};
  switch (spec.kind) {
    case 'fish': return buildFish(p, spec.opts || {});
    case 'shark': return buildShark(p, spec.opts || {});
    case 'cephalopod': return buildCeph(p, spec.opts || {});
    case 'crustacean': return buildCrustacean(p, spec.opts || {});
    case 'jelly': return buildJelly(p, spec.opts || {});
    case 'seahorse': return buildSeahorse(p, spec.opts || {});
    case 'anomalocaris': return buildAnomalocaris(p, spec.opts || {}); // 与渲染页同一建造器，尾组摆动走 swim_loop 闭合校验
    case 'diver': return buildDiver(p, spec.opts || {});
    case 'person': return buildPerson(p, spec.opts || {});
    case 'walk': return buildWalk(p, spec.opts || {});
    case 'casual': return buildCasualWalk(p, spec.opts || {});
    case 'back': return buildBack(p, spec.opts || {}); // 俯视背面（陆地农场）
    case 'boat': return buildBoat(p, spec.opts || {});
    case 'scene': return buildScene(spec.subtitle || spec.opts?.mode || 'shallow', p, spec.opts || {});
    case 'restpart': return buildRestPart(spec.subtype || 'counter', p, spec.opts || {});
    case 'reefpart': return buildReefPart(spec.subtype || 'staghorn', p, spec.opts || {});
    case 'farm': return buildFarmPart(spec.subtype || 'tank', p, spec.opts || {}); // 养鱼场独立组件（水箱/土床/背景/木牌/泵站/杂物/灯柱，见 farm-parts.ts）
    case 'villagepart': return buildVillagePart(spec.subtype || 'hut', p, spec.opts || {}); // 鲛人村独立组件（建筑/灯笼/背景/地面/道具，见 village-parts.ts）
    case 'hubpart': return buildHubPart(spec.subtype || 'building', p, spec.opts || {}); // 据点独立组件（功能建筑/入口大牌/渡口牌，见 hub-parts.ts）
    case 'sushi': return buildSushi(spec.subtype || 'nigiri', p);
    case 'icon': return buildIcon(spec.subtype || 'tank', p);
    case 'crop': return buildCrop(spec.subtype || 'kelp', p);
    default: throw new Error('unknown kind: ' + spec.kind);
  }
}

function collectTransforms(root: any): any[] {
  const out: any[] = [];
  root.traverse((o: any) => {
    out.push({
      name: o.name || '',
      p: [o.position.x, o.position.y, o.position.z],
      q: [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w],
      s: [o.scale.x, o.scale.y, o.scale.z],
    });
  });
  return out;
}
const EPS = 1e-6;
function transformsEqual(a, b) {
  if (a.length !== b.length) return '节点数不一致 ' + a.length + ' vs ' + b.length;
  for (let i = 0; i < a.length; i++) {
    for (const k of ['p', 's']) {
      for (let j = 0; j < 3; j++) {
        if (Math.abs(a[i][k][j] - b[i][k][j]) > EPS) return `节点${i}(${a[i].name}) ${k}[${j}] ${a[i][k][j]} vs ${b[i][k][j]}`;
      }
    }
    const qa = a[i].q, qb = b[i].q;
    const dot = Math.abs(qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3]);
    if (1 - dot > EPS) return `节点${i}(${a[i].name}) quaternion dot=${dot}`;
  }
  return null;
}

let pass = 0;
const failures: string[] = [];
for (const entry of MANIFEST) {
  const spec = specFor(entry);
  if (entry.kind === 'icon' && entry.gunSubtype) { spec.subtype = 'gun'; spec.palette = { variant: entry.gunSubtype, main: 0x3d4a5c }; }
  const loop = loopSpecFor(spec);
  const poseOpts = { style: loop.style, subtype: loop.subtype };
  const errs: string[] = [];
  /* 期望帧数按 base.ts 的类别周期表反推（icon 按剪辑、stand 按待机、养鱼场全景
   * backdrop 按云轮播长周期 16 秒），与 loopSpecFor 同源不另抄一份秒数。 */
  const targetSec = spec.kind === 'icon'
    ? (LOOP_ICON_TARGET_SECONDS[loop.clip] || 1.6)
    : (loop.subtype === 'stand' ? LOOP_TARGET_SECONDS.person
      : ((spec.kind === 'farm' && spec.subtype === 'backdrop') ? 16
        : ((spec.kind === 'walk' && spec.opts && spec.opts.gear === 'chef' && loop.subtype !== 'stand') ? 1 / 3
          : ((spec.kind === 'person' && loop.subtype === 'walk') ? 0.5 : (LOOP_TARGET_SECONDS[spec.kind] || 1.6)))));
  const expectFrames = Math.max(4, Math.round(targetSec * loop.fps));
  if (loop.frames !== expectFrames) errs.push(`frames=${loop.frames} 期望 ${expectFrames}（周期 ${targetSec}s）`);
  const expectFps = CHAR_KINDS.includes(spec.kind) ? CHAR_FPS : 12;
  if (loop.fps !== expectFps) errs.push(`fps=${loop.fps} 期望 ${expectFps}`);
  if (Math.abs(loop.duration * loop.fps - loop.frames) > 1e-9) errs.push('duration 与 frames/fps 不一致');
  let root: any = null;
  try {
    root = buildBySpec(spec);
  } catch (e) {
    errs.push('建模失败: ' + String(e));
  }
  if (root) {
    const animated = animatedNodes(root, poseOpts);
    /* 固有静止件允许零轨道（见文件头）：这里只在角色与生物类上仍要求
     * 必须有可动节点，因为它们没有可动子组就基本是坏模型。场景静态件
     * 无轨道合法，计数时单列「静态无轨道」而不是 FAIL。 */
    const MUST_ANIMATE = new Set(['fish', 'shark', 'cephalopod', 'crustacean', 'jelly', 'seahorse', 'anomalocaris', 'diver', 'person', 'walk', 'casual', 'boat']);
    if (!animated.length && MUST_ANIMATE.has(spec.kind)) errs.push('无可动节点');
    const names = animated.map((n: any) => n.name || '');
    if (names.some((n) => !n)) errs.push('可动节点存在无名节点');
    if (new Set(names).size !== names.length) errs.push('可动节点重名: ' + names.join(','));
    poseAnim(root, 0, poseOpts);
    const at0 = collectTransforms(root);
    // 固定全景有意把云带和岸线延伸到画外，只有单件模型需要完整落在视口内。
    if (!spec.fixedFrame) {
      const bounds = new Box3().setFromObject(root);
      const error = checkFraming(bounds, spec.preview.width / spec.preview.height, spec.viewElevDeg);
      if (error) errs.push(error);
    }
    poseAnim(root, 1, poseOpts);
    const at1 = collectTransforms(root);
    const diff = transformsEqual(at0, at1);
    if (diff) errs.push('phase1≠phase0: ' + diff);
    // 采样中段后回零必须复位（重复采样不漂移）
    poseAnim(root, 0.37, poseOpts);
    resetPose(root);
    poseAnim(root, 0, poseOpts);
    const back0 = collectTransforms(root);
    const diff2 = transformsEqual(at0, back0);
    if (diff2) errs.push('复位后≠phase0: ' + diff2);
    // 多材质网格与单材质部件可能共用同一块木料。漏掉前者时，未提供的顶点色会让部分面变黑。
    prepareMeshShading(root);
    root.traverse((node: any) => {
      if (!node.isMesh) return;
      const materials = Array.isArray(node.material) ? node.material : [node.material];
      const count = node.geometry.getAttribute('position').count;
      if (materials.some(m => m.vertexColors) && node.geometry.getAttribute('color')?.count !== count)
        errs.push('网格的顶点色数与顶点数不一致');
      if (materials.some(m => m.isMeshStandardMaterial && !m.flatShading) && node.geometry.getAttribute('normal')?.count !== count)
        errs.push('网格的法线数与顶点数不一致');
    });
  }
  if (errs.length) failures.push(entry.id + ': ' + errs.join('; '));
  else pass++;
}

/* 单向轮播云的速度契约（绝对时间口径）：漂移只看云自身速度×时间模 tile 宽，
 * 与所在模型的循环相位无关。双喂 phase=0.5 与 tSec=5 验证：餐厅云应为 -1.0
 * （0.2×5），农场云应为 -3.0（0.6×5）。无 tSec 的相位回落口径由上面的通用
 * 首尾一致断言覆盖。 */
{
  const findNamed = (root: any, name: string) => {
    let found: any = null;
    root.traverse((o: any) => { if (o.name === name) found = o; });
    return found;
  };
  const restRoot: any = buildBySpec({ kind: 'scene', subtype: 'restaurant_day', subtitle: 'restaurant_day', palette: {}, opts: { mode: 'restaurant_day' } });
  const restClouds = findNamed(restRoot, 'restClouds');
  poseAnim(restRoot, 0.5, { style: 'scene', subtype: 'restaurant_day', tSec: 5 });
  if (!restClouds || Math.abs(restClouds.position.x + 1.0) > 1e-9) failures.push(`restClouds 云速契约: tSec=5 期望 px=-1.0 实际 ${restClouds && restClouds.position.x}`);
  const farmRoot: any = buildBySpec({ kind: 'farm', subtype: 'backdrop', palette: {}, opts: { mode: 'fish', seed: 7 } });
  const farmClouds = findNamed(farmRoot, 'farmClouds');
  poseAnim(farmRoot, 0.5, { style: 'farm', subtype: 'backdrop', tSec: 5 });
  if (!farmClouds || Math.abs(farmClouds.position.x + 3.0) > 1e-9) failures.push(`farmClouds 云速契约: tSec=5 期望 px=-3.0 实际 ${farmClouds && farmClouds.position.x}`);
}

console.log(`loop_check: ${pass}/${MANIFEST.length} 通过`);
for (const f of failures) console.log('FAIL', f);
if (failures.length) process.exitCode = 1;
else console.log('LOOP CHECK PASS（角色生物有可动节点；场景静态件允许无轨道；全部首尾无缝）');
