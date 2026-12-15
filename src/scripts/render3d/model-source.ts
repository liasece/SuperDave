import * as THREE from 'three';
import type { Object3D } from 'three';
import * as B from './model-registry.ts';

export interface Framing {
  bounds?: number[];
  still: boolean[];
}

/** 单个资源规格（model-specs.json 条目形状；字段按旧 buildBySpec 实际读取面收敛）。 */
export interface ModelSpec {
  kind?: string;
  subtype?: string;
  subtitle?: string;
  palette?: Record<string, unknown>;
  opts?: Record<string, unknown>;
  fixedFrame?: boolean;
  framing?: Framing;
  quantize?: number;
  preview?: { width: number; height: number };
  /** 牌面等叠字锚点（模型坐标 {x,y,w?,h?}）：由建模文件导出、经清单写进规格，
   *  运行时经 anchorPx 换算成画布像素，场景层不得再手写分数坐标。 */
  anchors?: Record<string, { x?: number; y?: number; w?: number; h?: number }>;
  /** 展示俯视角（度）：让该图标模型以略俯视的相机取景出帧（相机抬高看向
   *  桌面），卷/盘等「切面朝观众」的餐品才认得出来。非固定取景模型在
   *  fitCameraBox 读它（目前只有 sushi kind 登记）；固定取景场景同样适用，
   *  setFixedCamera 读它把整屏相机向下倾斜（餐厅全景），正交竖轴变为
   *  up = y·cosE − z·sinE，台面/地板顶面因此露出纵深。其他模型不写即正向；
   *  它和场景层 2D 挤压是同一件事的两个层次——3D 几何必须在模型层倾斜，
   *  2D 挤压只能压扁已渲染的侧面像素，救不回来。 */
  viewElevDeg?: number;
  /** 固定相机俯拍竖轴中心（世界单位）：只对 fixedFrame 且登记了 viewElevDeg
   *  的场景有意义，取景中心在 up 轴上偏移此值，使俯拍后整幅构图不被顶/底裁掉
   *  主体（天空与地板的裁切由色块延伸承接）。餐厅场景层按同一数值换算 2D
   *  落点，两处必须同值（登记源头在 tools/render3d/render.ts 清单条目）。 */
  viewCenterUp?: number;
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

type BuilderFn = (palette: Record<string, unknown>, opts?: Record<string, unknown>) => Object3D | null;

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
    case 'beach': return call(B.buildRestBeach);
    case 'beam': return call(B.buildRestBeam);
    case 'floor': return call(B.buildRestFloor);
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

export function buildModel(source: ModelSpec, anim?: string): Object3D | null {
  const spec = anim === 'stand' || (anim === 'walk' && source.kind === 'person')
    ? { ...source, opts: { ...source.opts, stance: anim } } : source;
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
    case 'back': return call(B.buildBack as BuilderFn); // 俯视背面（陆地农场）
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

/**
 * 正交镜头必须包含同一模型的全部动作，否则站立切换行走时人物会变大。
 * 取景与视口尺寸无关，打包时即可计算。开发时用相同函数读最新的建模代码。
 */
export function measureModel(spec: ModelSpec, loops: LoopSpec[], current?: { root: Object3D; loop: LoopSpec }): Framing {
  const union = new THREE.Box3();
  const still = loops.map(loop => {
    const root = loop === current?.loop ? current.root : buildModel(spec, loop.name);
    if (!root) throw new Error('缺少模型构建器 ' + spec.kind);
    const opts = { style: loop.style, subtype: loop.subtype };
    const fixed = B.animatedNodes(root, opts).length === 0;
    if (!spec.fixedFrame) union.union(unionBoxOfLoop(root, fixed ? 1 : loop.frames || 1, opts));
    return fixed;
  });
  if (spec.fixedFrame) return { still };
  if (union.isEmpty()) throw new Error('模型没有可见几何 ' + spec.kind);
  return { still, bounds: [...union.min.toArray(), ...union.max.toArray()] };
}
