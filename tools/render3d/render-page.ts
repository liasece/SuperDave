/**
 * render-page.ts — 离线渲染页的浏览器侧脚本（由 render.ts 启动前用 esbuild
 * 打包成 render-page.bundle.js 再加载）。它只在浏览器中运行，所以模型源
 * 与 three 都通过 npm 包引用，不再依赖 tools/render3d/vendor 的本地拷贝。
 */

import * as THREE from 'three';
import { buildFish, buildShark, buildCeph, buildCrustacean, buildJelly, buildSeahorse, buildAnomalocaris,
         buildDiver, buildPerson, buildWalk, buildCasualWalk, buildBoat, buildScene, buildSushi, buildIcon, buildCrop,
         buildRestaurant, buildRestSea, buildRestSeaGlint, buildRestSunMoon, buildRestStars, buildRestSky, buildRestClouds, buildRestWindowFrame, buildRestWall, buildRestBeam, buildRestFloor, buildRestSkirting, buildRestCounter, buildRestStool, buildRestTableware, buildRestPrepStation, buildRestShelf, buildRestLantern, buildRestMenuBoard, buildRestFishPicture, buildRestFishTank, buildRestPlant, buildRestFan, buildRestTeaSet,
         buildReefPart, buildFarmPart, buildVillagePart, buildHubPart, poseAnim, resetPose, animatedNodes, loopSpecFor, animSpecsFor, REST_CLOUD_TILE_W, REST_CLOUD_SPEED }
  from './models.ts';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const statusEl = document.getElementById('status');
function setStatus(t){ statusEl.textContent = t; }
/* 灯光与量化共用常量（#108/#322）：数值与运行时 src/scripts/render3d/model3d.ts 的
 * RENDER_LIGHT_PRESET / QUANTIZE_DEFAULTS 逐值一致，改口径必须两边同改并在 PR 描述点名。
 * 此处不做跨目录 import，是因为离线页由 esbuild 打包单个 bundle、运行时常量在 src 下，
 * 强行引用会把 DOM 依赖拖进打包；同值双写＋本注互链是当前可维护的做法。 */
const RENDER_LIGHT_PRESET_OFFLINE = {
  exposure: 1.05,
  hemiSky: 0xdff2ff, hemiGround: 0x1a2c3d, hemiIntensity: 1.25,
  keyColor: 0xffffff, keyIntensity: 2.1, keyPos: [3.5, 5, 4],
  rimColor: 0x7fd4ff, rimIntensity: 1.0, rimPos: [-5, 2, -4],
  fillColor: 0xffe0b8, fillIntensity: 0.55, fillPos: [-2, -1, 5],
};
const QUANTIZE_DEFAULT_OFFLINE = 8; /* 规格未写 quantize 时的回落档，与运行时 QUANTIZE_DEFAULTS 的图标档一致；场景件由 render.ts 在清单侧写死 12 */
try {
const viewport = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = RENDER_LIGHT_PRESET_OFFLINE.exposure;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(RENDER_LIGHT_PRESET_OFFLINE.hemiSky, RENDER_LIGHT_PRESET_OFFLINE.hemiGround, RENDER_LIGHT_PRESET_OFFLINE.hemiIntensity));
const key = new THREE.DirectionalLight(RENDER_LIGHT_PRESET_OFFLINE.keyColor, RENDER_LIGHT_PRESET_OFFLINE.keyIntensity);
key.position.set(...RENDER_LIGHT_PRESET_OFFLINE.keyPos);
scene.add(key);
const rim = new THREE.DirectionalLight(RENDER_LIGHT_PRESET_OFFLINE.rimColor, RENDER_LIGHT_PRESET_OFFLINE.rimIntensity);
rim.position.set(...RENDER_LIGHT_PRESET_OFFLINE.rimPos);
scene.add(rim);
const fill = new THREE.DirectionalLight(RENDER_LIGHT_PRESET_OFFLINE.fillColor, RENDER_LIGHT_PRESET_OFFLINE.fillIntensity);
fill.position.set(...RENDER_LIGHT_PRESET_OFFLINE.fillPos);
scene.add(fill);
/* 场景雾与运行时同裁定（#3）：离线同样不挂全场 fog，深度分带交后处理与选色，见 model3d.ts 雾方案注。 */

const camera = new THREE.OrthographicCamera(-2, 2, 1.2, -1.2, 0.1, 100);
camera.position.set(0, 0, 10);
camera.lookAt(0, 0, 0);

function fitCameraBox(box, aspect, elevDeg) {
  const size = new THREE.Vector3(), center = new THREE.Vector3();
  box.getSize(size); box.getCenter(center);
  const pad = 1.12;
  const hw = Math.max(size.x * pad / 2, 0.001);
  const hh = Math.max(size.y * pad / 2, 0.001);
  const halfW = Math.max(hw, hh * aspect);
  const halfH = halfW / aspect;
  camera.left = center.x - halfW; camera.right = center.x + halfW;
  camera.top = center.y + halfH; camera.bottom = center.y - halfH;
  camera.updateProjectionMatrix();
  /* 展示俯视与运行时 model3d.ts 同口径：相机抬高看向包围盒中心，横向/竖向
   * 步长不变，只换视向；未写该字段一律正向，保证其余模型逐像素不变。 */
  const elev = Number(elevDeg) || 0;
  if (elev) {
    const el = elev * Math.PI / 180, d = 10;
    camera.position.set(center.x, center.y + d * Math.sin(el), center.z + d * Math.cos(el));
    camera.lookAt(center.x, center.y, center.z);
  } else {
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
  }
}
function fitCamera(root, aspect, elevDeg) {
  fitCameraBox(new THREE.Box3().setFromObject(root), aspect, elevDeg);
}
/** 一轮循环所有帧姿态的并集包围盒：动画期镜头据此一次定死、整轮不变，
 * 避免逐帧 fitCamera 让取景呼吸缩放、部件摆出画框又缩回。 */
function unionBoxOfLoop(root, frames, poseOpts) {
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  const n = Math.max(1, frames || 1);
  for (let i = 0; i < n; i++) {
    poseAnim(root, i / n, poseOpts);
    root.updateMatrixWorld(true);
    tmp.setFromObject(root);
    box.union(tmp);
  }
  poseAnim(root, 0, poseOpts);
  return box;
}

/** 餐厅独立组件分发：清单 subtype（sea/counter/lantern/…）→ restaurant.ts 对应建造器。
 * 日月与灯笼的日/夜形制由 opts.mode 决定（清单分开登记两版，形制同函数）。 */
function buildRestPart(subtype, p, opts) {
  switch (subtype) {
    case 'sea': return buildRestSea(p, opts);
    case 'seaglint': return buildRestSeaGlint(p, opts);
    case 'sun': case 'moon': return buildRestSunMoon(p, opts);
    case 'stars': return buildRestStars(p, opts);
    case 'sky': return buildRestSky(p, opts);
    case 'clouds': return buildRestClouds(p, opts);
    case 'windowframe': return buildRestWindowFrame(p, opts);
    case 'wall': return buildRestWall(p, opts);
    case 'beam': return buildRestBeam(p, opts);
    case 'floor': return buildRestFloor(p, opts);
    case 'skirting': return buildRestSkirting(p, opts);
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
    case 'anomalocaris': return buildAnomalocaris(p, spec.opts || {}); // 巨奇虾独立建造器（ceph.ts），不再借鲨鱼模板
    case 'diver': return buildDiver(p, spec.opts || {});
    case 'person': return buildPerson(p, spec.opts || {});
    case 'walk': return buildWalk(p, spec.opts || {});
    case 'casual': return buildCasualWalk(p, spec.opts || {});
    case 'boat': return buildBoat(p, spec.opts || {});
    case 'scene': return buildScene(spec.subtitle || spec.opts?.mode || 'shallow', p, spec.opts || {});
    case 'restpart': return buildRestPart(spec.subtype || 'counter', p, spec.opts || {}); // 餐厅独立组件（subtype 分发，见 buildRestPart）
    case 'reefpart': return buildReefPart(spec.subtype || 'staghorn', p, spec.opts || {}); // 潜水独立组件（珊瑚/岩石/藻类/地标，见 reef-parts.ts）
    case 'farm': return buildFarmPart(spec.subtype || 'tank', p, spec.opts || {}); // 养鱼场独立组件（水箱/土床/背景/木牌/泵站/杂物/灯柱，见 farm-parts.ts）
    case 'villagepart': return buildVillagePart(spec.subtype || 'hut', p, spec.opts || {}); // 鲛人村独立组件（建筑/灯笼/背景/地面/道具，见 village-parts.ts）
    case 'hubpart': return buildHubPart(spec.subtype || 'building', p, spec.opts || {}); // 据点独立组件（功能建筑/入口大牌/渡口牌，见 hub-parts.ts）
    case 'sushi': return buildSushi(spec.subtype || 'nigiri', p);
    case 'icon': return buildIcon(spec.subtype || 'tank', p);
    case 'crop': return buildCrop(spec.subtype || 'kelp', p);
    default: throw new Error('unknown kind: ' + spec.kind);
  }
}

function setFixedCamera(w, h) {
  // 全屏场景坐标系：画布宽 9.6 单位、高按比例缩放，保证整屏无透明边距。
  // 条带画布（宽高比 >4，如海底条带 1920×150）水平半宽收窄到构图宽度并把垂直中心
  // 对齐模型中心，否则沙带会被推到画框下沿之外、整图只剩水色与浮游点。
  const aspect = w / h;
  const halfW = aspect > 4 ? 4.2 : 4.8;
  const halfH = halfW / aspect;
  const cy = aspect > 4 ? 0 : 0;
  camera.left = -halfW; camera.right = halfW;
  camera.top = cy + halfH; camera.bottom = cy - halfH;
  camera.updateProjectionMatrix();
}

/* 像素化（2026-12-11 用户要求）：画布尺寸不变，但 WebGL 只渲染到低分网格，
 * 再用最近邻放大回原尺寸，并量化色阶。关键约束：每像素格必须严格对齐整数画布像素
 * （放大倍数取整数、网格宽高整除画布宽高），否则游戏缩放时又会混色出细线。
 * 导出像素格 cellPx 由 render.ts 清单按类别写入 spec，缺省 4。
 * 色阶 quantize 是每通道等分档数（0=不量化）：规格未写时回落 QUANTIZE_DEFAULT_OFFLINE（8），
 * 与运行时 QUANTIZE_DEFAULTS 的图标档同值（#322 收敛，旧默认 6 已退役）。 */
const _pixCanvas = document.createElement('canvas');
const _pixCtx = _pixCanvas.getContext('2d', { willReadFrequently: true });
function renderOnce(root, w, h, phase, fixedFrame, cellPx, quantize, poseOpts, union, elevDeg) {
  poseAnim(root, phase, poseOpts || {});
  const cell = Math.max(1, Math.round(cellPx || 4));
  const gw = Math.max(1, Math.round(w / cell));
  const gh = Math.max(1, Math.round(h / cell));
  const stepX = w / gw, stepY = h / gh;
  renderer.setSize(gw, gh, false);
  renderer.domElement.width = gw;
  renderer.domElement.height = gh;
  if (fixedFrame) setFixedCamera(gw, gh);
  else if (union) fitCameraBox(union, gw / gh, elevDeg); // 整轮并集一次定死，逐帧不重拟合
  else fitCamera(root, gw / gh, elevDeg);
  renderer.render(scene, camera);
  _pixCanvas.width = w; _pixCanvas.height = h;
  _pixCtx.imageSmoothingEnabled = false;
  _pixCtx.clearRect(0, 0, w, h);
  _pixCtx.drawImage(renderer.domElement, 0, 0, gw, gh, 0, 0, w, h);
  /* 量化：把平滑光照的渐变压成有限色阶，强化像素画的块面感（保持 alpha 通道） */
  const levels = Math.max(0, Math.round(quantize ?? QUANTIZE_DEFAULT_OFFLINE));
  if (levels > 1) {
    const img = _pixCtx.getImageData(0, 0, w, h);
    const d = img.data;
    const max = levels - 1;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      for (let c = 0; c < 3; c++) {
        const v = d[i + c] / 255;
        d[i + c] = Math.round(Math.round(v * max) / max * 255);
      }
    }
    _pixCtx.putImageData(img, 0, 0);
  }
  return _pixCanvas.toDataURL('image/png');
}

function poseOptsOf(loop) { return { style: loop.style, subtype: loop.subtype }; }
/** 按相位密采样烘焙循环 AnimationClip：节点取 animatedNodes 集合，逐节点只为
 * 在静止帧之外有变化的属性建轨。采样含 phase=1 端点（与 phase=0 同姿），
 * 所以剪辑回绕时首尾不跳变；烘焙完复位静止姿供静态网格导出。 */
function bakeLoopClip(root, loop) {
  const opts = poseOptsOf(loop);
  const nodes = animatedNodes(root, opts);
  /* 餐厅云按绝对时间以自身速度漂移（周期 tile/速度 = 9.5 秒），与餐厅循环
   * 3.2 秒不同频：若仍按单个循环时长截片段，片尾云位移 0.64 不是 tile 整数
   * 倍、回绕必跳一格。正确截法是把片段扩到最小公倍帧数（114 帧 = 9.5 秒，
   * 同时是餐厅循环的 3 整轮）：密采样时其余节点走相位时钟、云走绝对时间，
   * 片尾两钟同时归零。无此节点的模型保持原 16 点相位采样。 */
  const hasRestClouds = nodes.some((n) => n.name === 'restClouds');
  const cloudFrames = hasRestClouds ? Math.round((REST_CLOUD_TILE_W / REST_CLOUD_SPEED) * loop.fps) : 0;
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const clipFrames = cloudFrames > loop.frames ? (loop.frames / gcd(loop.frames, cloudFrames)) * cloudFrames : 0;
  const S = clipFrames || 16;
  const clipDur = clipFrames ? clipFrames / loop.fps : loop.duration;
  const times = [];
  const samples = nodes.map((n) => ({ n, pos: [], quat: [], scl: [] }));
  for (let i = 0; i <= S; i++) {
    if (clipFrames) {
      const tSec = i / loop.fps;
      times.push(tSec);
      poseAnim(root, (i % loop.frames) / loop.frames, { ...opts, tSec });
    } else {
      times.push((i / S) * loop.duration);
      poseAnim(root, i / S, opts);
    }
    for (const s of samples) {
      s.pos.push(s.n.position.clone());
      s.quat.push(s.n.quaternion.clone());
      s.scl.push(s.n.scale.clone());
    }
  }
  resetPose(root);
  poseAnim(root, 0, opts);
  const flat = (arr, get) => { const out = []; for (const v of arr) out.push(...get(v)); return out; };
  const varies = (arr, get) => { const a = flat(arr, get); return Math.max(...a) - Math.min(...a) > 1e-7; };
  const tracks = [];
  for (const s of samples) {
    const name = s.n.name;
    if (!name) continue;
    if (varies(s.pos, (v) => [v.x, v.y, v.z])) tracks.push(new THREE.VectorKeyframeTrack(name + '.position', times, flat(s.pos, (v) => [v.x, v.y, v.z])));
    if (varies(s.quat, (v) => [v.x, v.y, v.z, v.w])) tracks.push(new THREE.QuaternionKeyframeTrack(name + '.quaternion', times, flat(s.quat, (v) => [v.x, v.y, v.z, v.w])));
    if (varies(s.scl, (v) => [v.x, v.y, v.z])) tracks.push(new THREE.VectorKeyframeTrack(name + '.scale', times, flat(s.scl, (v) => [v.x, v.y, v.z])));
  }
  return tracks.length ? new THREE.AnimationClip(loop.clipName || loop.clip, clipDur, tracks) : null;
}
/** 为同一模型逐段建几何并烘焙动画：每段单独 buildBySpec（stand 段 opts.stance
 * 让建造器烘直双腿），动画轨道按节点名索引、只认本模型的节点名，所以站立静腿
 * 呼吸只挂在这一份几何上，不会串到别的状态模型；clip 名缀模型 id 防撞名。
 * 返回 { root, clips }，root 为第一段（stand）几何作 GLB 静态网格的绑定姿，其余段几何只供采样轨道、烘完即弃。 */
function bakeModelClips(spec) {
  const loops = animSpecsFor(spec);
  let root = null;
  const clips = [];
  for (const lp of loops) {
    const one = lp.name === 'stand' ? { ...spec, opts: { ...(spec.opts || {}), stance: 'stand' } } : spec;
    const r = buildBySpec(one);
    const named = lp.name ? { ...lp, clipName: (spec.id || 'model') + ':' + lp.name } : lp;
    const clip = bakeLoopClip(r, named);
    if (clip) clips.push(clip);
    if (!root) root = r;
  }
  return { root, clips };
}
async function exportGLB(root, clip) {
  const exporter = new GLTFExporter();
  const clips = Array.isArray(clip) ? clip : (clip ? [clip] : []);
  const out = await exporter.parseAsync(root, { binary: true, animations: clips });
  const bytes = new Uint8Array(out);
  let bin = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return 'data:application/octet-stream;base64,' + btoa(bin);
}

const api = {
  ready: false,
  /** 逐帧渲染并在页内纵向拼接成雪碧图（行=帧），回传 dataURL 避免 Node 侧解码 PNG。 */
  async renderSheet(spec, opts) {
    const w = opts.width, h = opts.height;
    const loop = loopSpecFor(spec); // 帧数/周期只认 loopSpec 契约，opts 仅作覆盖逃生口
    const frames = opts.frames || loop.frames;
    const poseOpts = poseOptsOf(loop);
    const root = buildBySpec(spec);
    scene.add(root);
    const union = spec.fixedFrame ? null : unionBoxOfLoop(root, frames, poseOpts);
    const sheet = document.createElement('canvas');
    sheet.width = w; sheet.height = h * frames;
    const sctx = sheet.getContext('2d');
    const first = { url: null };
    try {
      for (let i = 0; i < frames; i++) {
        const url = renderOnce(root, w, h, i / frames, !!spec.fixedFrame, spec.cellPx, spec.quantize, poseOpts, union, spec.viewElevDeg);
        if (i === 0) first.url = url;
        const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
        sctx.drawImage(img, 0, i * h);
      }
    } finally { scene.remove(root); }
    return { frames, width: w, height: h, first: first.url, sheet: sheet.toDataURL('image/png') };
  },
  async renderFrames(spec, opts) {
    const w = opts.width, h = opts.height;
    const loop = loopSpecFor(spec);
    const frames = opts.frames || loop.frames;
    const poseOpts = poseOptsOf(loop);
    const root = buildBySpec(spec);
    scene.add(root);
    const union = spec.fixedFrame ? null : unionBoxOfLoop(root, frames, poseOpts);
    const urls = [];
    try {
      for (let i = 0; i < frames; i++) urls.push(renderOnce(root, w, h, i / frames, !!spec.fixedFrame, spec.cellPx, spec.quantize, poseOpts, union, spec.viewElevDeg));
    } finally { scene.remove(root); }
    return urls;
  },
  async exportModel(spec) {
    const loop = loopSpecFor(spec);
    const poseOpts = poseOptsOf(loop);
    const baked = bakeModelClips(spec); // 同一模型可带多段动画（行走+站立），都绑定在本模型节点上
    const root = baked.root;
    const clips = baked.clips;
    const clip = clips.length ? clips[0] : null; // 烘焙内含复位静止姿，导出的静态网格即第 0 帧
    const url = await exportGLB(root, clips);
    scene.add(root);
    const union = spec.fixedFrame ? null : unionBoxOfLoop(root, loop.frames, poseOpts);
    const preview = renderOnce(root, spec.preview?.width || 640, spec.preview?.height || 384, 0.3, !!spec.fixedFrame, 1, 0, poseOpts, union, spec.viewElevDeg);
    scene.remove(root);
    return { glb: url, preview, clip: loop.clip, frames: loop.frames, fps: loop.fps };
  },
  async loadAndRender(url, opts) {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    scene.add(root);
    const urls = [];
    try {
      const frames = opts.frames || 1;
      const poseOpts = { style: opts.style || 'fish', subtype: opts.subtype || '' };
      const union = unionBoxOfLoop(root, frames, poseOpts);
      for (let i = 0; i < frames; i++) urls.push(renderOnce(root, opts.width, opts.height, i / frames, false, opts.cellPx, opts.quantize, poseOpts, union));
    } finally { scene.remove(root); }
    return urls;
  },
};
window.__render3d = api;
api.ready = true;
setStatus('ready');
} catch (e) {
  setStatus('error: ' + (e && e.stack || e));
  window.__render3dError = String(e && e.stack || e);
}
