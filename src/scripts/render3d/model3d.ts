/**
 * 运行时三维模型直渲染 — 与构建阶段共用取景计算。
 *
 * 全部美术不再导出序列帧 PNG：游戏里需要图片时由这里把程序化模型
 * （tools/render3d/model/*.ts 构建器）放进离屏 Three 场景，按 poseAnim
 * 动作在当前相位渲染成位图，缓存后交给各模块的 drawImage / DOM <img>
 * 使用；像素粒度由主控的 drawPixelated 在目标矩形上做整格重采样
 * （与离线渲染无关）。
 *
 * 规格来源：src/model-specs.json（scripts/gen-model-specs.ts 由
 * render.ts 清单生成），键即游戏资源键 <folder>:<name>。取景口径与
 * 离线 render.html 一致：非固定取景模型用整轮动作并集包围盒一次定死，
 * 避免逐帧呼吸缩放；fixedFrame（整屏/条带场景）用 render.html 的固定相机。
 *
 * 与旧版的差异只有依赖入口：THREE 与构建器改为 ESM 静态 import
 * （npm three 0.160.0 与工具目录内置版逐字节一致，见 D1 拍板），
 * 不再读 window.THREE / window.__MODEL3D__ 快照；规格仍走 window.MODEL_SPECS
 * 兼容面（组合根在求值时同步挂出）。
 */
import * as THREE from 'three';
import { lightStudio, COLOR_STEPS, fitExtent, frameModel } from '../../../tools/render3d/studio';
import type { Object3D } from 'three';
import { prepareMeshShading } from '../../../tools/render3d/mesh-shading';
import { PixelReadback } from './pixel-readback';
import { CanvasCache } from './canvas-cache';
import * as B from './model-registry';

import { buildModel, measureModel, type Framing, type LoopSpec, type ModelSpec, type ModelSpecs } from './model-source';
export type { LoopSpec, ModelSpec, ModelSpecs } from './model-source';

export interface AnchorPx {
  cx: number;
  cy: number;
  w?: number;
  h?: number;
}

export interface Model3DApi {
  ready: boolean;
  has(key: string): boolean;
  keys(): string[];
  beginFrame(): void;
  finishFrame(playing?: boolean): void;
  releaseScene(): void;
  frame(key: string, w: number, h: number, phase?: number, anim?: string, tSec?: number): HTMLCanvasElement | null;
  frameAtSec(key: string, tSec: number, w: number, h: number, anim?: string): HTMLCanvasElement | null;
  /** 把规格里以模型坐标写出的锚点换算成 w×h 画布上的像素坐标（与取帧完全同一套取景）。
   *  固定取景模型与未声明锚点的模型返回 null，调用方回落手绘牌面即可。 */
  anchorPx(key: string, anchorName: string, w: number, h: number): AnchorPx | null;
  warm(key: string, w?: number, h?: number): HTMLCanvasElement | null;
  stats(): { roots: number; cache: number; pendingBytes: number; bytes: number; maxBytes: number; ready: boolean };
}

interface RootEntry {
  staticFrame: boolean;
  lastPanorama?: string;
  root: Object3D;
  loop: LoopSpec;
  poseOpts: { style?: string; subtype?: string };
  fixedFrame: boolean;
  spec: ModelSpec;
  anim?: string;
  /** 单向轮播云的漂移周期（帧）：模型含 farmClouds/restClouds 节点时按 tile/速度
   * 换算，帧缓存键要与循环相位一起认它才不命中错图；无云节点为 0。 */
  driftCycleFrames?: number;
}

// 只为发布后不再改写的模型帧赋予编号。下游缩放缓存只记编号，避免延长位图生命周期。
const frameIds = new WeakMap<CanvasImageSource, number>();
let frameSerial = 0;
export function modelFrameId(image: CanvasImageSource): number | undefined {
  return frameIds.get(image);
}

export function createModel3D(specs: ModelSpecs): Model3DApi {
  /* ---------- 懒初始化的渲染器/场景/相机（全游戏只建一套） ---------- */
  let renderer: THREE.WebGLRenderer | null = null;
  let initializationFailed = false;
  let scene: THREE.Scene | null = null;
  let camera: THREE.OrthographicCamera | null = null;

  const api: Model3DApi = {
    ready: false,
    has(key: string): boolean {
      return !!specs[key];
    },
    beginFrame() {
      tracking = !!renderer?.capabilities.isWebGL2;
      draws.clear();
    },
    finishFrame,
    releaseScene() {
      clearPredictions();
      initializationFailed = false;
      // 布景几何只服务一个场景，人物和界面图标会跨场景复用。
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      for (const [key, entry] of roots) {
        if (!key.startsWith('scene:')) continue;
        entry.root.traverse(node => {
          const mesh = node as THREE.Mesh;
          if (mesh.geometry) geometries.add(mesh.geometry);
          if (mesh.material) {
            for (const material of [mesh.material].flat()) materials.add(material);
          }
        });
        if (entry.lastPanorama) cache.delete(entry.lastPanorama);
        roots.delete(key);
      }
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      renderer?.renderLists.dispose();
    },
    keys(): string[] {
      return Object.keys(specs);
    },
    /* 某键在 phase（0..1 循环相位）与目标宽高下的离屏位图；无模型返回 null。 */
    frame(key: string, w: number, h: number, phase?: number, anim?: string, tSec?: number): HTMLCanvasElement | null {
      if (!ensureGL()) return null;
      return renderFrame(key, w, h, phase == null ? 0 : phase, anim, tSec);
    },
    /* 按累计秒数取帧（帧率与帧数读 loopSpec：非角色恒 12fps、角色类 24fps，
     * 一轮时长按类别定，陆地步行 0.5 秒、待机约 2.8 秒、游鱼约 1.2 秒，见 base.ts 循环契约），
     * 与离线雪碧图同一节拍。tSec 是调用方用 dt 累积的秒钟（可再乘速率），
     * 这里只乘帧率取相位，不按渲染帧计数。 */
    frameAtSec(key: string, tSec: number, w: number, h: number, anim?: string): HTMLCanvasElement | null {
      const spec = specs[key];
      if (!spec) return null;
      /* 同一状态模型可声明多段动画（walk/stand）：按段名在本模型上选段，
       * 帧数/周期读该段自己的 LoopSpec；没声明或段名对不上时逐字回落旧单段口径。 */
      const loops = clips(key);
      const loop = (anim && loops.find((l) => l.name === anim)) || loops[0] || (B.loopSpecFor(spec) as LoopSpec);
      const fps = loop.fps || 8;
      const frames = loop.frames || 8;
      const absFrame = Math.floor((Number(tSec) || 0) * fps);
      const fr = Math.max(1, frames);
      const idx = ((absFrame % fr) + fr) % fr;
      /* 绝对时间按帧量化后透传给 poseAnim：单向轮播云按自身速度由时间直接
       * 驱动（见 scene.ts carouselPx），其余节点仍只认这里传的循环相位，
       * 所以云速与模型循环时长互不影响。 */
      return api.frame(key, w, h, idx / fr, loop.name, absFrame / fps);
    },
    /* 牌面锚点换算：把规格 anchors 里以模型坐标写出的锚点按当前取景
     * （与 renderFrame 完全相同的 fitExtent）换算成 w×h 画布像素。
     * 入口木牌、水箱名牌、土床名牌与土面基线都走这里，场景层只拿像素
     * 坐标，不再接触任何分数。固定取景模型没有包围盒取景，返回 null。 */
    anchorPx(key: string, anchorName: string, w: number, h: number): AnchorPx | null {
      try {
        const spec = specs[key];
        const anchor = spec && spec.anchors ? spec.anchors[anchorName] : undefined;
        if (!spec || !anchor || spec.fixedFrame) return null;
        if (!ensureGL()) return null;
        const entry = getRoot(key);
        if (!entry) return null;
        const box = (entry.root.userData.__union as THREE.Box3 | undefined) || new THREE.Box3().setFromObject(entry.root);
        const W = Math.max(1, Math.round(w));
        const H = Math.max(1, Math.round(h));
        const { cx, cy, halfW, halfH, cos } = fitExtent(box, W / H, spec.viewElevDeg);
        const ax = typeof anchor.x === 'number' ? anchor.x : cx;
        const ay = typeof anchor.y === 'number' ? cy + (anchor.y - cy) * cos : cy;
        const px = ((ax - (cx - halfW)) / (2 * halfW)) * W;
        const py = (1 - (ay - (cy - halfH)) / (2 * halfH)) * H;
        const out: AnchorPx = { cx: px, cy: py };
        if (typeof anchor.w === 'number') out.w = (anchor.w / (2 * halfW)) * W;
        if (typeof anchor.h === 'number') out.h = (anchor.h * cos / (2 * halfH)) * H;
        return out;
      } catch {
        return null;
      }
    },
    /* 预热：建模并渲染首帧（0 相位），失败静默（调用方有 SVG 占位回退）。 */
    warm(key: string, w?: number, h?: number): HTMLCanvasElement | null {
      try {
        return api.frame(
          key,
          w || (specs[key] && specs[key].preview ? specs[key].preview.width : 320),
          h || (specs[key] && specs[key].preview ? specs[key].preview.height : 240),
          0,
        );
      } catch {
        return null;
      }
    },
    stats(): { roots: number; cache: number; pendingBytes: number; bytes: number; maxBytes: number; ready: boolean } {
      return { roots: roots.size, cache: cache.size, pendingBytes: pixels.bytes, bytes: cache.bytes, maxBytes: cache.maxBytes, ready: api.ready };
    },
  };

  /** 离屏渲染尺寸上限（#14/#321）：覆盖整屏 1280×720 背景档，低于此值时按目标
   *  矩形直渲染；超过上限的超宽条带（海底 3840 宽）按与离现采样同宽归一，
   *  避免整屏背景在运行时被先截到方形再放大、与离线 2 倍采样口径分叉。
   *  上限放宽后缓存键会把大图尺寸记全，内存换正确采样，属预期取舍。 */
  const RENDER_MAX_DIM = 2560;

  function ensureGL(): boolean {
    if (renderer) return api.ready;
    // 同一场景的所有模型共享渲染器。创建失败时使用回退画面，换场后再试一次。
    if (initializationFailed) return false;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
    } catch {
      initializationFailed = true;
      return false;
    }
    renderer.domElement.addEventListener('webglcontextlost', () => {
      api.ready = false;
      clearPredictions();
    });
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      api.ready = true;
    });
    renderer.setPixelRatio(1);
    scene = new THREE.Scene();
    lightStudio(THREE, renderer, scene);
    /* 场景雾（#3 雾方案）：运行时单件取景是正交近距渲染，模型纵深只有数个世界单位，
     * 全场线性雾会把前景件整体染雾、与「远景岩体随距离变淡变蓝」的原作深度来源对不上。
     * 因此此处不挂全场 scene.fog，而以裁定登记取代：深度分带由潜水 2D 后处理层
     * （diving 深度渐变雾＋手电光锥）承担，3D 帧内层次靠摆放选色与量化色阶。
     * 若后续要 3D 帧内雾，必须先按场景标定 fog 近远端再在 renderFrame 前挂 scene.fog，
     * 禁止无标定直接开雾。完整裁定见 gap500-rulings「雾方案」。 */
    camera = new THREE.OrthographicCamera(-2, 2, 1.2, -1.2, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    api.ready = true;
    return true;
  }

  function setFixedCamera(w: number, h: number, elevDeg?: number, centerUp?: number): void {
    if (!camera) return;
    const aspect = w / h;
    const halfW = aspect > 4 ? 4.2 : 4.8;
    const halfH = halfW / aspect;
    /* 俯视倾斜（餐厅全景）：与离线 render-page 的 setFixedCamera 同口径——
     * 相机抬到俯视位向下看，正交竖轴变为 up = y·cosE − z·sinE，frustum
     * 中心在 up 轴取 centerUp，横向步长不变；近处下沉、远处上浮，吧台
     * 台面与地板顶面露出。未登记 elevDeg 的固定场景回到正前方原位，
     * 保证其余整屏背景逐像素不变。 */
    const elev = Number(elevDeg) || 0;
    const cUp = Number(centerUp) || 0;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = cUp + halfH;
    camera.bottom = cUp - halfH;
    camera.updateProjectionMatrix();
    if (elev) {
      const el = (elev * Math.PI) / 180;
      const d = 10;
      /* 目标点取 (0, cUp/cosE, 0)：它在相机竖轴上的坐标恰为 cUp，于是世界点
       * 相对目标的竖轴坐标 = (y·cosE − z·sinE) − cUp，与规格口径一致，场景层
       * 2D 玩法层按同一公式换算落点，不必再猜相机摆位。 */
      const ty = cUp / Math.cos(el);
      camera.position.set(0, ty + d * Math.sin(el), d * Math.cos(el));
      camera.lookAt(0, ty, 0);
    } else {
      camera.position.set(0, 0, 10);
      camera.lookAt(0, 0, 0);
    }
  }

  /* ---------- 按键缓存：模型根 + 该模型整轮并集包围盒 ---------- */
  const roots = new Map<string, RootEntry>(); // key -> {root, union, loop, fixedFrame}
  const framing = new Map<string, Framing>();
  const animations = new Map<string, LoopSpec[]>();

  function clips(key: string) {
    let loops = animations.get(key);
    if (!loops) {
      loops = B.animSpecsFor(specs[key]) as LoopSpec[];
      animations.set(key, loops);
    }
    return loops;
  }

  const cache = new CanvasCache(128 * 1024 * 1024, 2048);

  function lcmFrames(a: number, b: number): number {
    const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
    return (a / gcd(a, b)) * b;
  }

  const pixels = new PixelReadback();
  // 同一模型可能以不同相位出现多次。绘制次序只用于预测，最终仍按完整缓存键取图。
  type Track = {
    entry: RootEntry; key: string; w: number; h: number; frame: number;
    seen: number; due: number; pending?: string;
  };
  const tracks = new Map<string, Track>();
  const draws = new Map<string, number>();
  let tick = 0;
  let tracking = false;

  function clearPredictions() {
    tracking = false;
    pixels.clear();
    tracks.clear();
    draws.clear();
  }

  function observe(entry: RootEntry, key: string, w: number, h: number, frame: number, ck: string) {
    const group = [key, entry.anim, w, h].join('|');
    const ordinal = draws.get(group) ?? 0;
    draws.set(group, ordinal + 1);
    const id = group + '|' + ordinal;
    const track = tracks.get(id);
    if (!track) {
      tracks.set(id, { entry, key, w, h, frame, seen: tick, due: -1 });
      return;
    }
    track.seen = tick;
    if (frame === track.frame) return;
    if (track.pending && track.pending !== ck) pixels.discard(track.pending);
    track.pending = undefined;
    track.due = frame === track.frame + 1 ? tick : -1;
    track.frame = frame;
  }

  function finishFrame(playing = true) {
    if (!tracking || !renderer) return;
    tracking = false;
    if (!playing) {
      clearPredictions();
      return;
    }
    let count = 0;
    let submitted = 0;
    for (const [id, track] of tracks) {
      if (track.seen !== tick) {
        if (track.pending) pixels.discard(track.pending);
        tracks.delete(id);
        continue;
      }
      if (track.due !== tick) continue;
      const { entry } = track;
      // 大幅场景和小件不能在一次提交中挤满缓冲区。人物优先，布景允许稍后再准备。
      if ((entry.loop.fps || 8) <= 12 && (count >= 4 || submitted >= 512 * 512 * 4)) {
        track.due++;
        continue;
      }
      const next = track.frame + 1;
      const n = entry.loop.frames || 1;
      const phase = ((next % n) + n) % n / n;
      renderFrame(track.key, track.w, track.h, phase, entry.anim, next / (entry.loop.fps || 8), track);
      if (track.pending) {
        count++;
        submitted += track.w * track.h * 4;
      }
    }
    // 离屏画布没有合成器帮忙提交命令，必须在交还主线程之前发给显卡。
    if (submitted > 0) renderer.getContext().flush();
    tick++;
  }

  function getRoot(key: string, anim?: string): RootEntry | null {
    const spec = specs[key];
    if (!spec || !ensureGL()) return null;
    const loops = clips(key);
    const loop = (anim && loops.find(l => l.name === anim)) || loops[0];
    const useAnim = loop.name;
    // 锚点查询经常省略动画名，与默认动作共用同一个根。
    const ck = useAnim ? key + '|' + useAnim : key;
    const hit = roots.get(ck);
    if (hit) return hit;
    const root = buildModel(spec, useAnim);
    if (!root) return null;
    prepareMeshShading(root);
    const poseOpts = { style: loop.style, subtype: loop.subtype };
    const fixedFrame = !!spec.fixedFrame;
    let info = spec.framing ?? framing.get(key);
    if (!info) {
      info = measureModel(spec, loops, { root, loop });
      framing.set(key, info);
    }
    const staticFrame = info.still[loops.indexOf(loop)];
    if (info.bounds) {
      const box = new THREE.Box3();
      box.min.fromArray(info.bounds);
      box.max.fromArray(info.bounds, 3);
      root.userData.__union = box;
    }
    /* 单向轮播云按绝对时间走自己的速度：扫描命名节点记下漂移周期帧数，
     * 供 renderFrame 的联合周期缓存键使用（农场云 192 帧、餐厅云 114 帧）。 */
    let driftCycleFrames = 0;
    root.traverse((o) => {
      if (o.name === 'restClouds') driftCycleFrames = Math.max(driftCycleFrames, Math.round((B.REST_CLOUD_TILE_W / B.REST_CLOUD_SPEED) * (loop.fps || 12)));
      else if (o.name === 'farmClouds') driftCycleFrames = Math.max(driftCycleFrames, Math.round((B.FARM_CLOUD_TILE_W / B.FARM_CLOUD_SPEED) * (loop.fps || 12)));
    });
    const entry: RootEntry = { root, loop, poseOpts, fixedFrame, staticFrame, spec, anim: useAnim, driftCycleFrames };
    roots.set(ck, entry);
    return entry;
  }

  /* 在 w×h 画布上渲染 key 在相位 phase 的姿态；结果拷进新的离屏 canvas 返回并缓存。
   * flip 不参与渲染（Canvas 侧镜像即可）；fixedFrame 场景忽略翻转同理。
   * 渲染尺寸上限 RENDER_MAX_DIM（2560）：覆盖整屏背景 1280×720 与离线 2 倍采样宽，
   * 不再把整屏先截到方形再放大。超过上限的超宽条带按比例等比缩到上限内，
   * 避免单边截断改构图。完整口径见 gap500-rulings「离屏上限」。 */
  function renderFrame(key: string, w: number, h: number, phase: number, anim?: string, tSec?: number, predict?: Track): HTMLCanvasElement | null {
    if (!ensureGL() || !renderer || !scene || renderer.getContext().isContextLost()) return null;
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    if (w > RENDER_MAX_DIM || h > RENDER_MAX_DIM) {
      const s = Math.min(RENDER_MAX_DIM / w, RENDER_MAX_DIM / h);
      w = Math.max(1, Math.round(w * s));
      h = Math.max(1, Math.round(h * s));
    }
    const entry = getRoot(key, anim);
    if (!entry) return null;
    const u = (((Number(phase) || 0) % 1) + 1) % 1;
    /* 缓存键：普通模型只认 1/256 量化相位（必须细于单轮最长采样帧数，粗于此会
     * 让相邻采样帧别名到同一缓存图）；带单向轮播云且给了绝对时间时，还要认
     * 漂移周期帧序，两个周期取最小公倍帧数作联合周期，键才与画面一一对应
     * （农场云漂移周期与循环周期相等，联合周期不变）。 */
    let keyPhase = entry.staticFrame ? '0' : String(Math.round(u * 256) % 256);
    if (tSec != null && entry.driftCycleFrames) {
      const fps = entry.loop.fps || 12;
      const absFrame = Math.round(tSec * fps);
      const cyc = lcmFrames(entry.loop.frames || 1, entry.driftCycleFrames);
      keyPhase = 't' + String(((absFrame % cyc) + cyc) % cyc);
    }
    const ck = `${key}|${entry.anim || ''}|${w}x${h}|${keyPhase}`;
    if (tracking && tSec != null && !entry.staticFrame) {
      observe(entry, key, w, h, Math.round(tSec * (entry.loop.fps || 8)), ck);
    }
    const hit = cache.get(ck);
    if (hit) return hit;
    // 同相位的灯笼和水箱会请求同一张图。重复预测不能在提交阶段提前读回。
    if (pixels.has(ck)) {
      if (predict) return null;
    } else {
      if (predict && pixels.bytes + w * h * 4 > pixels.limit) return null;
      if (!drawModel(entry, w, h, u, tSec)) return null;
      if (predict) {
        pixels.prepare(renderer.getContext() as WebGL2RenderingContext, ck, w, h);
        predict.pending = ck;
        return null;
      }
    }
    const levels = entry.spec.quantize ?? COLOR_STEPS[String(entry.spec.cat)] ?? COLOR_STEPS.ui;
    const out = pixels.capture(renderer.getContext(), ck, w, h, levels);
    frameIds.set(out, ++frameSerial);
    // 单向卷动的全景长达数百帧，下一轮到来之前早已被淘汰。保留最近一帧，
    // 避免背景连续挤掉人物与小幅循环动画。
    if (!entry.staticFrame && w * h >= 512 * 512) {
      if (entry.lastPanorama) cache.delete(entry.lastPanorama);
      entry.lastPanorama = ck;
    }
    cache.set(ck, out);
    return out;
  }

  function drawModel(entry: RootEntry, w: number, h: number, u: number, tSec?: number) {
    if (!renderer || !scene || !camera) return false;
    const root = entry.root;
    (B.poseAnim as (r: Object3D, phase: number, o?: unknown) => void)(root, u, tSec != null ? { ...entry.poseOpts, tSec } : entry.poseOpts);
    const surface = renderer.domElement;
    if (surface.width < w || surface.height < h) {
      renderer.setSize(Math.max(w, surface.width), Math.max(h, surface.height), false);
    }
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h);
    renderer.setScissorTest(true);
    if (entry.fixedFrame) setFixedCamera(w, h, entry.spec.viewElevDeg, entry.spec.viewCenterUp);
    else if (root.userData.__union) frameModel(camera, root.userData.__union as THREE.Box3, w / h, entry.spec.viewElevDeg);
    else frameModel(camera, new THREE.Box3().setFromObject(root), w / h, entry.spec.viewElevDeg);
    scene.add(root);
    try {
      renderer.render(scene, camera);
    } finally {
      scene.remove(root);
    }
    return true;
  }

  ensureGL();
  return api;
}
