/**
 * 运行时三维模型直渲染 — 由旧 src/js/model3d.js 迁入，算法逐行对齐。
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
import type { Object3D } from 'three';
import * as B from './model-registry';

/** 单个资源规格（model-specs.json 条目形状；字段按旧 buildBySpec 实际读取面收敛）。 */
export interface ModelSpec {
  kind?: string;
  subtype?: string;
  subtitle?: string;
  palette?: Record<string, unknown>;
  opts?: Record<string, unknown>;
  fixedFrame?: boolean;
  quantize?: number;
  preview?: { width: number; height: number };
  /** 牌面等叠字锚点（模型坐标 {x,y,w?,h?}）：由建模文件导出、经清单写进规格，
   *  运行时经 anchorPx 换算成画布像素，场景层不得再手写分数坐标。 */
  anchors?: Record<string, { x?: number; y?: number; w?: number; h?: number }>;
  /** 展示俯视角（度）：让该图标模型以略俯视的相机取景出帧（相机抬高看向
   *  桌面），卷/盘等「切面朝观众」的餐品才认得出来。只对 sushi kind 生效，
   *  其他模型不写即正向；它和场景层 2D 挤压是同一件事的两个层次——3D
   *  几何必须在模型层倾斜，2D 挤压只能压扁已渲染的侧面像素，救不回来。 */
  viewElevDeg?: number;
  /** 同一模型声明的多段动画名（['walk','stand']）：动画绑定在该具体模型上，
   *  每段只在本模型的节点上生效，绝不跨状态模型复用。无声明单段时 frameAtSec 回落首段。 */
  anims?: string[];
  [field: string]: unknown;
}

export type ModelSpecs = Record<string, ModelSpec>;

export interface LoopSpec {
  fps?: number;
  frames?: number;
  style?: string;
  subtype?: string;
  name?: string;
}

/** 锚点换算结果（画布像素）：中心点 (cx, cy) 与可选宽高（锚点给出 w/h 时才有）。 */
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
  frame(key: string, w: number, h: number, phase?: number, anim?: string, tSec?: number): HTMLCanvasElement | null;
  frameAtSec(key: string, tSec: number, w: number, h: number, anim?: string): HTMLCanvasElement | null;
  /** 把规格里以模型坐标写出的锚点换算成 w×h 画布上的像素坐标（与取帧完全同一套取景）。
   *  固定取景模型与未声明锚点的模型返回 null，调用方回落手绘牌面即可。 */
  anchorPx(key: string, anchorName: string, w: number, h: number): AnchorPx | null;
  warm(key: string, w?: number, h?: number): HTMLCanvasElement | null;
  stats(): { roots: number; cache: number; ready: boolean };
}

/** 构建器签名兼容层：模型源是 JS，参数形状由各构建器自理，这里只做透传收敛。 */
type BuilderFn = (palette: Record<string, unknown>, opts?: Record<string, unknown>) => Object3D | null;

/** 灯光与量化共用常量（#108/#322）：运行时 model3d 与离线 render-page 必须读同一份数值，
 *  改光照/档数只改这里（离线侧 render-page.ts 引用同一常量名与同值，见其文件头注）。
 *  QUANTIZE_DEFAULTS 是规格未写 quantize 时的回落档，与 render.ts 的 QUANTIZE 同值同义：
 *  鱼/角色/图标 8 档、场景 12 档；boat/sushi/crop 归入图标档，restpart 归入场景档。 */
export const RENDER_LIGHT_PRESET = {
  exposure: 1.05,
  hemiSky: 0xdff2ff,
  hemiGround: 0x1a2c3d,
  hemiIntensity: 1.25,
  keyColor: 0xffffff,
  keyIntensity: 2.1,
  keyPos: [3.5, 5, 4] as const,
  rimColor: 0x7fd4ff,
  rimIntensity: 1.0,
  rimPos: [-5, 2, -4] as const,
  fillColor: 0xffe0b8,
  fillIntensity: 0.55,
  fillPos: [-2, -1, 5] as const,
} as const;
export const QUANTIZE_DEFAULTS: Record<string, number> = {
  fish: 8, shark: 8, cephalopod: 8, crustacean: 8, jelly: 8, seahorse: 8, anomalocaris: 8,
  diver: 8, person: 8, walk: 8, casual: 8,
  icon: 8, sushi: 8, crop: 8, boat: 8,
  scene: 12, restpart: 12, reefpart: 12, farm: 12, villagepart: 12, hubpart: 12,
};

/** 餐厅独立组件分发（#4）：与离线 render-page.ts 的 buildRestPart 同名单、同 subtype 口径，
 *  使 25 件 restpart 规格在运行时可单独取帧，不再落 default 返回 null。
 *  日/夜形制由各件 opts.mode 决定（灯笼 day/night 两版规格分开，sun/moon 共用一构建器）。 */
function buildRestPart(subtype: string, p: Record<string, unknown>, opts: Record<string, unknown>): Object3D | null {
  const call = (fn: unknown) => (fn as BuilderFn)(p, opts) as Object3D | null;
  switch (subtype) {
    case 'sea': return call(B.buildRestSea);
    case 'seaglint': return call(B.buildRestSeaGlint);
    case 'sun': case 'moon': return call(B.buildRestSunMoon);
    case 'stars': return call(B.buildRestStars);
    case 'sky': return call(B.buildRestSky);
    case 'clouds': return call(B.buildRestClouds);
    case 'windowframe': return call(B.buildRestWindowFrame);
    case 'wall': return call(B.buildRestWall);
    case 'beam': return call(B.buildRestBeam);
    case 'floor': return call(B.buildRestFloor);
    case 'skirting': return call(B.buildRestSkirting);
    case 'counter': return call(B.buildRestCounter);
    case 'stool': return call(B.buildRestStool);
    case 'tableware': return call(B.buildRestTableware);
    case 'prepstation': return call(B.buildRestPrepStation);
    case 'shelf': return call(B.buildRestShelf);
    case 'lantern': return call(B.buildRestLantern);
    case 'menuboard': return call(B.buildRestMenuBoard);
    case 'fishpicture': return call(B.buildRestFishPicture);
    case 'fishtank': return call(B.buildRestFishTank);
    case 'plant': return call(B.buildRestPlant);
    case 'fan': return call(B.buildRestFan);
    case 'teaset': return call(B.buildRestTeaSet);
    default: return null;
  }
}

function buildBySpec(specs: ModelSpecs, key: string): Object3D | null {
  const spec = specs[key];
  if (!spec) return null;
  const p = spec.palette || {};
  const opts = spec.opts;
  const call = (fn: BuilderFn) => fn(p, opts) as Object3D | null;
  switch (spec.kind) {
    case 'fish': return call(B.buildFish as BuilderFn);
    case 'shark': return call(B.buildShark as BuilderFn);
    case 'cephalopod': return call(B.buildCeph as BuilderFn);
    case 'crustacean': return call(B.buildCrustacean as BuilderFn);
    case 'jelly': return call(B.buildJelly as BuilderFn);
    case 'seahorse': return call(B.buildSeahorse as BuilderFn);
    case 'anomalocaris': return call(B.buildAnomalocaris as BuilderFn); // 巨奇虾：分节体与侧鳍在 ceph.ts，尾组接 swim_loop 摆动
    case 'diver': return call(B.buildDiver as BuilderFn);
    case 'person': return call(B.buildPerson as BuilderFn);
    case 'walk': return call(B.buildWalk as BuilderFn);
    case 'casual': return call(B.buildCasualWalk as BuilderFn);
    case 'boat': return (B.buildBoat as (p: Record<string, unknown>) => Object3D)(p);
    case 'scene': return (B.buildScene as (mode: string, p: Record<string, unknown>, o?: Record<string, unknown>) => Object3D)(
      spec.subtitle || (opts && typeof opts.mode === 'string' ? opts.mode : 'shallow'),
      p,
      opts,
    );
    case 'sushi': return (B.buildSushi as (t: string, p: Record<string, unknown>) => Object3D)(spec.subtype || 'nigiri', p);
    case 'icon': return (B.buildIcon as (t: string, p: Record<string, unknown>) => Object3D)(spec.subtype || 'tank', p);
    case 'crop': return (B.buildCrop as (t: string, p: Record<string, unknown>) => Object3D)(spec.subtype || 'kelp', p);
    case 'restpart': return buildRestPart(spec.subtype || 'counter', p, opts || {});
    case 'reefpart': return (B.buildReefPart as (t: string, p: Record<string, unknown>, o?: Record<string, unknown>) => Object3D)(spec.subtype || 'staghorn', p, opts);
    case 'farm': return (B.buildFarmPart as (t: string, p: Record<string, unknown>, o?: Record<string, unknown>) => Object3D)(spec.subtype || 'tank', p, opts); // 养鱼场独立组件（水箱/土床/背景/木牌/泵站/杂物/灯柱，见 farm-parts.ts）
    case 'villagepart': return (B.buildVillagePart as (t: string, p: Record<string, unknown>, o?: Record<string, unknown>) => Object3D)(spec.subtype || 'hut', p, opts); // 鲛人村独立组件（建筑/灯笼/背景/地面/道具，见 village-parts.ts）
    case 'hubpart': return (B.buildHubPart as (t: string, p: Record<string, unknown>, o?: Record<string, unknown>) => Object3D)(spec.subtype || 'building', p, opts); // 据点独立组件（功能建筑/入口大牌/渡口牌，见 hub-parts.ts）
    default: return null;
  }
}

interface RootEntry {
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

export function createModel3D(specs: ModelSpecs): Model3DApi {
  /* ---------- 懒初始化的渲染器/场景/相机（全游戏只建一套） ---------- */
  let renderer: THREE.WebGLRenderer | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.OrthographicCamera | null = null;
  let pixCanvas: HTMLCanvasElement | null = null;
  let pixCtx: CanvasRenderingContext2D | null = null;

  const api: Model3DApi = {
    ready: false,
    has(key: string): boolean {
      return !!specs[key];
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
      const loops = B.animSpecsFor(spec) as LoopSpec[];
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
        const { cx, cy, halfW, halfH } = fitExtent(box, W / H);
        const ax = typeof anchor.x === 'number' ? anchor.x : cx;
        const ay = typeof anchor.y === 'number' ? anchor.y : cy;
        const px = ((ax - (cx - halfW)) / (2 * halfW)) * W;
        const py = (1 - (ay - (cy - halfH)) / (2 * halfH)) * H;
        const out: AnchorPx = { cx: px, cy: py };
        if (typeof anchor.w === 'number') out.w = (anchor.w / (2 * halfW)) * W;
        if (typeof anchor.h === 'number') out.h = (anchor.h / (2 * halfH)) * H;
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
    stats(): { roots: number; cache: number; ready: boolean } {
      return { roots: roots.size, cache: cache.size, ready: api.ready };
    },
  };

  /** 离屏渲染尺寸上限（#14/#321）：覆盖整屏 1280×720 背景档，低于此值时按目标
   *  矩形直渲染；超过上限的超宽条带（海底 3840 宽）按与离现采样同宽归一，
   *  避免整屏背景在运行时被先截到方形再放大、与离线 2 倍采样口径分叉。
   *  上限放宽后缓存键会把大图尺寸记全，内存换正确采样，属预期取舍。 */
  const RENDER_MAX_DIM = 2560;

  function ensureGL(): boolean {
    if (renderer) return true;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, preserveDrawingBuffer: true });
    } catch {
      return false;
    }
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    /* 光照与量化共用常量（#3/#108/#322/#321）：灯光档位、色阶档口径与离线 render-page
     * 共用同一份数值表（见 RENDER_LIGHT_PRESET / QUANTIZE_DEFAULTS），改一处两边同步。
     * ACESFilmic 保留：这是色调映射不是雾替代品；雾与平涂口径见下方场景雾与材质裁定，
     * 以及 gap500-rulings「雾方案」一节，禁止只改单边光照。 */
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = RENDER_LIGHT_PRESET.exposure;
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(RENDER_LIGHT_PRESET.hemiSky, RENDER_LIGHT_PRESET.hemiGround, RENDER_LIGHT_PRESET.hemiIntensity));
    const key = new THREE.DirectionalLight(RENDER_LIGHT_PRESET.keyColor, RENDER_LIGHT_PRESET.keyIntensity);
    key.position.set(...RENDER_LIGHT_PRESET.keyPos);
    scene.add(key);
    const rim = new THREE.DirectionalLight(RENDER_LIGHT_PRESET.rimColor, RENDER_LIGHT_PRESET.rimIntensity);
    rim.position.set(...RENDER_LIGHT_PRESET.rimPos);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(RENDER_LIGHT_PRESET.fillColor, RENDER_LIGHT_PRESET.fillIntensity);
    fill.position.set(...RENDER_LIGHT_PRESET.fillPos);
    scene.add(fill);
    /* 场景雾（#3 雾方案）：运行时单件取景是正交近距渲染，模型纵深只有数个世界单位，
     * 全场线性雾会把前景件整体染雾、与「远景岩体随距离变淡变蓝」的原作深度来源对不上。
     * 因此此处不挂全场 scene.fog，而以裁定登记取代：深度分带由潜水 2D 后处理层
     * （diving 深度渐变雾＋手电光锥）承担，3D 帧内层次靠摆放选色与量化色阶。
     * 若后续要 3D 帧内雾，必须先按场景标定 fog 近远端再在 renderFrame 前挂 scene.fog，
     * 禁止无标定直接开雾。完整裁定见 gap500-rulings「雾方案」。 */
    camera = new THREE.OrthographicCamera(-2, 2, 1.2, -1.2, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    pixCanvas = document.createElement('canvas');
    pixCtx = pixCanvas.getContext('2d', { willReadFrequently: true });
    return true;
  }

  /** 取景半宽/半高（世界单位）：fitCameraBox 与 anchorPx 共用同一套算法，
   *  保证文字落点与模型帧像素严丝合缝。此前场景层手写分数直接乘画布
   *  尺寸时漏掉了 1.12 倍边距，牌面文字因此系统性偏上数十像素。 */
  function fitExtent(box: THREE.Box3, aspect: number): { cx: number; cy: number; halfW: number; halfH: number } {
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const pad = 1.12;
    const hw = Math.max((size.x * pad) / 2, 0.001);
    const hh = Math.max((size.y * pad) / 2, 0.001);
    const halfW = Math.max(hw, hh * aspect);
    const halfH = halfW / aspect;
    return { cx: center.x, cy: center.y, halfW, halfH };
  }

  function fitCameraBox(box: THREE.Box3, aspect: number, elevDeg?: number): void {
    if (!camera) return;
    const { cx, cy, halfW, halfH } = fitExtent(box, aspect);
    camera.left = cx - halfW;
    camera.right = cx + halfW;
    camera.top = cy + halfH;
    camera.bottom = cy - halfH;
    camera.updateProjectionMatrix();
    /* 展示俯视（sushi kind）：相机从正前方抬到俯视位看向包围盒中心，
     * 正交投影的左右/上下范围仍按未倾斜包围盒定，故画面横向与竖向步长
     * 不变，只换视向——盘面与卷心切面才出得来。未写该字段一律正向，
     * 保证其余模型的取景逐像素不变。 */
    const elev = Number(elevDeg) || 0;
    if (elev) {
      const el = (elev * Math.PI) / 180;
      const d = 10;
      camera.position.set(cx, cy + d * Math.sin(el), d * Math.cos(el));
      camera.lookAt(cx, cy, box.getCenter(new THREE.Vector3()).z);
    } else {
      camera.position.set(0, 0, 10);
      camera.lookAt(0, 0, 0);
    }
  }

  function setFixedCamera(w: number, h: number): void {
    if (!camera) return;
    const aspect = w / h;
    const halfW = aspect > 4 ? 4.2 : 4.8;
    const halfH = halfW / aspect;
    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
  }

  function unionBoxOfLoop(root: Object3D, frames: number, poseOpts: { style?: string; subtype?: string }): THREE.Box3 {
    const box = new THREE.Box3();
    const tmp = new THREE.Box3();
    const n = Math.max(1, frames || 1);
    for (let i = 0; i < n; i++) {
      (B.poseAnim as (r: Object3D, u: number, o?: unknown) => void)(root, i / n, poseOpts);
      root.updateMatrixWorld(true);
      tmp.setFromObject(root);
      box.union(tmp);
    }
    (B.poseAnim as (r: Object3D, u: number, o?: unknown) => void)(root, 0, poseOpts);
    return box;
  }

  /* ---------- 按键缓存：模型根 + 该模型整轮并集包围盒 ---------- */
  const roots = new Map<string, RootEntry>(); // key -> {root, union, loop, fixedFrame}
  const unions = new Map<string, THREE.Box3>(); // key -> 同模型全部动画段共享的整轮并集包围盒
  const cache = new Map<string, HTMLCanvasElement>(); // key|w|h|phaseQ -> canvas
  const CACHE_MAX = 2048; // 角色改走 24fps 后单模型相位数涨到 67 帧（待机 2.8 秒），上限同步放宽防互相驱逐

  function lcmFrames(a: number, b: number): number {
    const gcd = (x: number, y: number): number => (y ? gcd(y, x % y) : x);
    return (a / gcd(a, b)) * b;
  }

  function cachePut(k: string, v: HTMLCanvasElement): void {
    if (cache.has(k)) cache.delete(k);
    cache.set(k, v);
    while (cache.size > CACHE_MAX) {
      const first = cache.keys().next().value as string;
      cache.delete(first);
    }
  }

  function quantizeCanvas(canvas: HTMLCanvasElement, levels: number): void {
    if (!levels || levels <= 1 || !pixCtx) return;
    const img = pixCtx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    const max = levels - 1;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      for (let c = 0; c < 3; c++) {
        const v = d[i + c] / 255;
        d[i + c] = Math.round((Math.round(v * max) / max) * 255);
      }
    }
    pixCtx.putImageData(img, 0, 0);
  }

  function getRoot(key: string, anim?: string): RootEntry | null {
    /* 同一状态模型的每段动画各建一份几何根（stand 段几何是站姿、walk 段是步态），
     * 缓存键带 anim 后缀，动画只在本模型的对应根上生效、绝不跨模型借用。 */
    const ck = anim ? key + '|' + anim : key;
    const hit = roots.get(ck);
    if (hit) return hit;
    const spec = specs[key];
    if (!spec) return null;
    if (!ensureGL()) return null;
    const loops = B.animSpecsFor(spec) as LoopSpec[];
    const loop = (anim && loops.find((l) => l.name === anim)) || loops[0] || (B.loopSpecFor(spec) as LoopSpec);
    const useAnim = loop.name;
    let root: Object3D | null = null;
    try {
      const effSpec = useAnim === 'stand' ? { ...spec, opts: { ...(spec.opts || {}), stance: 'stand' } } : spec;
      root = buildBySpec({ ...specs, [key]: effSpec }, key);
    } catch {
      root = null;
    }
    if (!root) return null;
    const poseOpts = { style: loop.style, subtype: loop.subtype };
    const fixedFrame = !!spec.fixedFrame;
    if (!fixedFrame) {
      /* 同模型多段共享同一取景范围：stand 与 walk 各自按整轮并集定取景
       * 时，行走段双脚前后伸开会把范围撑大，停步切换就同时发生缩放与
       * 中心漂移。首次为某模型建根时把全部动画段的并集算好并按 key
       * 缓存，本段与后续段都直接命中，不再逐段重算。 */
      let union = unions.get(key) || null;
      if (!union) {
        union = new THREE.Box3();
        for (const l of loops) {
          let segRoot: Object3D | null = null;
          let segOpts = { style: l.style, subtype: l.subtype };
          try {
            if (l.name && l.name === useAnim) {
              segRoot = root;
            } else {
              const segEff = l.subtype === 'stand'
                ? { ...spec, opts: { ...(spec.opts || {}), stance: 'stand' } }
                : (l.subtype === 'walk' && spec.kind === 'person'
                  ? { ...spec, opts: { ...(spec.opts || {}), stance: 'walk' } }
                  : spec);
              segRoot = buildBySpec({ ...specs, [key]: segEff }, key);
            }
          } catch { segRoot = null; }
          if (!segRoot) continue;
          const segUnion = unionBoxOfLoop(segRoot, l.frames || 1, segOpts);
          if (!segUnion.isEmpty()) union.union(segUnion);
        }
        if (union.isEmpty()) union = unionBoxOfLoop(root, loop.frames || 1, poseOpts);
        unions.set(key, union);
      }
      root.userData.__union = union;
    }
    /* 单向轮播云按绝对时间走自己的速度：扫描命名节点记下漂移周期帧数，
     * 供 renderFrame 的联合周期缓存键使用（农场云 192 帧、餐厅云 114 帧）。 */
    let driftCycleFrames = 0;
    root.traverse((o) => {
      if (o.name === 'restClouds') driftCycleFrames = Math.max(driftCycleFrames, Math.round((B.REST_CLOUD_TILE_W / B.REST_CLOUD_SPEED) * (loop.fps || 12)));
      else if (o.name === 'farmClouds') driftCycleFrames = Math.max(driftCycleFrames, Math.round((B.FARM_CLOUD_TILE_W / B.FARM_CLOUD_SPEED) * (loop.fps || 12)));
    });
    const entry: RootEntry = { root, loop, poseOpts, fixedFrame, spec, anim: useAnim, driftCycleFrames };
    roots.set(ck, entry);
    return entry;
  }

  /* 在 w×h 画布上渲染 key 在相位 phase 的姿态；结果拷进新的离屏 canvas 返回并缓存。
   * flip 不参与渲染（Canvas 侧镜像即可）；fixedFrame 场景忽略翻转同理。
   * 渲染尺寸上限 RENDER_MAX_DIM（2560）：覆盖整屏背景 1280×720 与离线 2 倍采样宽，
   * 不再把整屏先截到方形再放大。超过上限的超宽条带按比例等比缩到上限内，
   * 避免单边截断改构图。完整口径见 gap500-rulings「离屏上限」。 */
  function renderFrame(key: string, w: number, h: number, phase: number, anim?: string, tSec?: number): HTMLCanvasElement | null {
    if (!ensureGL() || !renderer || !scene || !pixCanvas || !pixCtx) return null;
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
    let keyPhase = String(Math.round(u * 256) % 256);
    if (tSec != null && entry.driftCycleFrames) {
      const fps = entry.loop.fps || 12;
      const absFrame = Math.round(tSec * fps);
      const cyc = lcmFrames(entry.loop.frames || 1, entry.driftCycleFrames);
      keyPhase = 't' + String(((absFrame % cyc) + cyc) % cyc);
    }
    const ck = `${key}|${anim || ''}|${w}x${h}|${keyPhase}`;
    const hit = cache.get(ck);
    if (hit) return hit;
    const root = entry.root;
    /* 同一时刻只渲染当前模型：旧代码只 add 不 remove，前几帧的根会一直留在
     * 场景里和后来的模型叠画（小船图里凭空多出背景与其它模型就是这么来的）。
     * 渲染前先把上一个根摘掉，渲染后再摘，保持模板根常驻缓存但不常驻场景。 */
    if (!scene.getObjectById(root.id)) scene.add(root);
    (B.poseAnim as (r: Object3D, phase: number, o?: unknown) => void)(root, u, tSec != null ? { ...entry.poseOpts, tSec } : entry.poseOpts);
    renderer.setSize(w, h, false);
    renderer.domElement.width = w;
    renderer.domElement.height = h;
    if (entry.fixedFrame) setFixedCamera(w, h);
    else if (root.userData.__union) fitCameraBox(root.userData.__union as THREE.Box3, w / h, entry.spec.viewElevDeg);
    else fitCameraBox(new THREE.Box3().setFromObject(root), w / h, entry.spec.viewElevDeg);
    if (!camera) return null;
    renderer.render(scene, camera);
    scene.remove(root);
    pixCanvas.width = w;
    pixCanvas.height = h;
    pixCtx.imageSmoothingEnabled = false;
    pixCtx.clearRect(0, 0, w, h);
    pixCtx.drawImage(renderer.domElement, 0, 0, w, h);
    /* 量化档口径（#108/#322）：规格未写 quantize 时不再默认 0 不量化，改走 QUANTIZE_DEFAULTS
     * 按类别回落（与离线 render-page / gen-model-specs 同表），离线与运行时同档对照才可信。
     * 规格已显式写 quantize（含 0）时以规格为准，保住「某件就是不要量化」的登记自由。 */
    quantizeCanvas(pixCanvas, entry.spec.quantize ?? QUANTIZE_DEFAULTS[entry.spec.kind ?? ''] ?? 0);
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    out.getContext('2d')!.drawImage(pixCanvas, 0, 0);
    cachePut(ck, out);
    return out;
  }

  if (ensureGL()) api.ready = true;
  return api;
}
