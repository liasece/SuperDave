/**
 * base.ts — 程序化建模基底小工具（材质、Lathe/Tube/Capsule 塑形原语）。
 *
 * models.ts 按类别拆分后的共享层：fish/ceph/chars/props/scene 五个模块
 * 只从这里取原语，不互相引用，避免并行改动时互相牵连。原语签名与
 * 拆分前完全一致（2026-12-11 美化细化拆分），行为不变。
 */
import * as THREE from 'three';

export const HEAD_LEFT = -1; // 朝向约定：模型朝 -X（屏幕左）

/* ---------- 循环动画契约（按类别定周期，采样帧率分工） ----------
 * 非角色模型统一 12fps；角色类（walk/casual/person/diver）用 24fps，因为
 * 步态的支撑与摆动阶段需要在相位上分得开，12fps 时相邻采样帧的姿态台阶
 * 会直接读成抖动。一轮周期按动画类别的自然节奏定，不再全仓共用一个时长：
 * 陆地行走 0.5 秒一轮（两步，约 4 步/秒，与 160px/s 的位移速度及
 * 85px/轮的步长标定相匹配，见各场景步态时钟公式），厨师端盘行走
 * 1/3 秒一轮（步幅更小但速度更快，见 loopSpecFor 的 gear 特例）、
 * 潜水踢腿约 1.1 秒、游鱼约 1.2 秒（鲨鱼 1.4 秒）、人物待机呼吸约
 * 2.8 秒、船浮沉 2.5 秒、场景环境层约 3.2 秒、水母脉冲 2.0 秒、
 * 作物摇曳约 2.6 秒、图标旋转约 1.2 秒/心跳脉冲约 1.6 秒、寿司约 1.6 秒。
 * frames = round(目标周期 × 该类 fps)，duration 由 frames/fps 精确回算，
 * 渲染采样、游戏直渲染与 GLB 烘焙都只认这份规格：poseAnim 以相位
 * u∈[0,1) 驱动且只用整数周期运动，所以 phase=1 与 phase=0 姿态严格
 * 一致、首尾无缝。场景侧喂入的 tSec 每进 1 秒，模型转过 1/duration 轮；
 * 潜水速率表按此口径设计（有效周期 = duration/速率），见 diving.ts。
 * spec 形状与 render.ts 清单条目兼容
 * （kind/subtype/gunSubtype/subtitle/cat/opts）。 */
export const ANIM_FPS = 12;
/** 角色类采样帧率：行走的支撑/摆动分段与待机呼吸的细微起伏都需要在
 * 相位上分得开，12fps 的台阶会读成机械抖动，故角色单独走 24fps。帧数
 * 仍由 round(周期×fps) 回算，所以 0.5 秒行走轮在 24fps 下恰好 12 帧、
 * 每步 6 帧，左右步对称，不再出现旧 13 帧轮的 6.5 帧/步交替疏密。 */
export const CHAR_FPS = 24;
/** 走角色采样率的模型类别：路行走、日常行走、正面人物、潜水员与俯视背面人物。 */
export const CHAR_KINDS: string[] = ['walk', 'casual', 'person', 'diver', 'back'];
/** 各类别一轮目标秒数；walk/casual 的 stand 子类型在 loopSpecFor 里按待机处理。 */
export const LOOP_TARGET_SECONDS: Record<string, number> = {
  fish: 1.2, shark: 1.4, cephalopod: 1.2, crustacean: 0.9, jelly: 2.0, seahorse: 0.7, anomalocaris: 1.2,
  diver: 1.1, person: 2.8, walk: 0.5, casual: 0.5, back: 0.5, boat: 2.5, scene: 3.2,
  villagepart: 2.8, farm: 2.8, crop: 2.6, sushi: 1.6, hubpart: 2.8,
  /* 餐厅与潜水礁石独立组件无 kind 专属条目，走缺省 idle 时统一按环境节拍：
   * restpart 的灯笼/吊扇/蒸汽与 reefpart 的海草/海葵只应有克制的子组摆动。
   * reefpart 旧注记曾误称根组呼吸，根组本身恒静止，单件静态件无任何轨道是
   * 合法静态模型（没有 clip 即静止），见 loopSpecFor 的 scenepart 等价处理。 */
  restpart: 3.2, reefpart: 3.2, slopepart: 3.2,
};
/** 图标按剪辑名定周期：金币旋转一圈约 1.2 秒、爱心/星星两个脉冲约 1.6 秒。 */
export const LOOP_ICON_TARGET_SECONDS: Record<string, number> = {
  spin_loop: 1.2, bob_loop: 1.6, hover_loop: 1.4, pulse_loop: 1.6, idle_loop: 1.6,
};
/** 横向拼接以模型的实体边缘为准，预览相机的留白不参与平铺。 */
export const FARM_TILE_W = 10.6;

/** 养鱼场背景云的轮播 tile 宽与自身速度（模型单位、单位/秒）：建造器按此宽盖三份
 * 图样（farm-backdrop.ts），poseAnim 按云自身速度算漂移并模 tile 宽
 * （scene.ts 的 farmClouds），图样周期性保证无缝。速度 0.6 单位/秒恰好与背景
 * 16 秒循环周期相等（一 tile 一轮），所以无绝对时间时的相位回落口径与按时间
 * 驱动完全一致。 */
export const FARM_CLOUD_TILE_W = 9.6;
export const FARM_CLOUD_SPEED = 0.6;
/** 餐厅窗外云的轮播 tile 宽与自身速度（模型单位、单位/秒）：窗口净宽里平铺多份
 * tile，poseAnim 按云自身速度算漂移并模 tile 宽（scene.ts 的 restClouds），
 * 不占用餐厅模型的循环相位，所以调云速不动餐厅参考系、风扇与灯笼节奏不变。
 * 速度 0.2 单位/秒约合 27px/秒（全屏宽口径），云团宽约 1.15 单位，约五六秒
 * 飘过自身宽度。云在墙后一层，窗洞外由墙体遮挡。 */
export const REST_CLOUD_TILE_W = 1.9;
export const REST_CLOUD_SPEED = 0.2;

const LOOP_CLIP_BY_KIND = {
  fish: 'swim_loop', shark: 'swim_loop', cephalopod: 'swim_loop', diver: 'swim_loop',
  crustacean: 'scuttle_loop', jelly: 'pulse_loop', seahorse: 'flutter_loop', anomalocaris: 'swim_loop',
  person: 'idle_loop', walk: 'walk_loop', casual: 'walk_loop', back: 'walk_loop', boat: 'bob_loop', scene: 'ambient_loop', villagepart: 'ambient_loop', farm: 'ambient_loop', crop: 'sway_loop',
  sushi: 'idle_loop', hubpart: 'ambient_loop', restpart: 'ambient_loop', reefpart: 'ambient_loop', slopepart: 'ambient_loop',
};
const LOOP_CLIP_BY_ICON = {
  money: 'spin_loop', bubble: 'bob_loop', drone: 'hover_loop',
  heart: 'pulse_loop', star: 'pulse_loop',
};
export interface LoopSpecInput {
  kind?: string;
  subtype?: string;
  gunSubtype?: string;
  subtitle?: string;
  opts?: { stance?: string; mode?: string };
}
export function loopSpecFor(spec: any = {}) {
  const kind = spec.kind || 'fish';
  // 固定取景（fixedFrame）的整屏场景同样按类别周期循环：海草/光束/灯笼/浮游点
  // 等命名子组都在动（见 scene.ts 的 poseAnim），取景固定只决定镜头，不决定周期。
  let subtype = spec.subtype || (spec.opts && spec.opts.stance) || '';
  if (kind === 'scene') subtype = String(spec.opts?.mode || spec.subtitle || 'shallow').replace(/^bg_/, '');
  if (kind === 'icon' && subtype === 'gun') subtype = spec.gunSubtype || '';
  let clip = LOOP_CLIP_BY_KIND[kind] || 'idle_loop';
  /* 固有静止件（岩石/珊瑚骨/墙面家具等）没有可动子组时 clip 仍叫 ambient_loop
   * 但没有轨道，这是合法的静态模型：loop_check 不再断言它们必须有可动节点，
   * render-page 的 bakeLoopClip 在无轨道时返回 null、GLB 就只存静态网格。
   * 这样墙面和礁石不会再被迫整块呼吸或摆动，合理动效全部留在子组上。 */
  if (kind === 'icon') clip = LOOP_CLIP_BY_ICON[subtype] || LOOP_CLIP_BY_ICON[spec.subtype] || 'idle_loop';
  /* stand 子姿态按呼吸周期走：喂真实秒数的场景站着时若按步态周期转，
   * 1.1 秒一轮的起伏会读成原地小跑。同模型多动画时由 animSpecsFor 按名
   * 指定 stand，站立动画本身仍是该模型的另一段绑定，不是独立模型。 */
  let target = LOOP_TARGET_SECONDS[kind] || 1.6;
  if (kind === 'icon') target = LOOP_ICON_TARGET_SECONDS[clip] || 1.6;
  if (subtype === 'stand') target = LOOP_TARGET_SECONDS.person;
  /* 养鱼场全屏背景例外：云单向漂移满一整屏 tile（FARM_CLOUD_TILE_W=9.6）才无缝
   * 轮播，按约 0.6 单位/秒的漂移速度反推周期定 16 秒；其余农场部件仍按 farm 的
   * 2.8 秒节拍。太阳/飞鸟/树冠靠整数倍频（scene.ts 里 P(3)/O(3)/O(6)）在长周期
   * 内保持原有节奏。loop_check.ts 的期望帧数须同步此例外。 */
  if (kind === 'farm' && subtype === 'backdrop') target = 16;
  /* 厨师端盘行走的轮距比普通陆地行走短（画面高度 120 时每轮 64px），但
   * 出菜速度更快，所以这一段单独把周期压到 1/3 秒（24fps 下 8 帧一轮、
   * 每步 4 帧），即每步行进距离与摆腿行程相匹配；stand 段不受此特例
   * 影响，仍按上面的呼吸周期走。 */
  if (kind === 'walk' && spec.opts && spec.opts.gear === 'chef' && subtype !== 'stand') target = 1 / 3;
  /* 正面人物的 walk 段（顾客入座/离座）不能沿用待机呼吸的 2.8 秒：
   * 以待机周期迈步会读成原地慢动作。这一段按陆地步态的 0.5 秒轮走，
   * 与侧面行走的步频一致，区别只在朝向与髋部摆动轴（见 scene.ts）。 */
  if (CHAR_KINDS.includes(kind) && subtype === 'walk') target = 0.5;
  /* jump 段按起跳—滞空—落地的真实时长走（跑酷 vy=-520、g=1400，空中约
   * 0.74 秒）：取 0.75 秒一轮。段内姿势恒定（见 scene.ts 的 jump 分支），
   * 所以随机相位取帧与轮转一圈完全一致，不会随周期中段跳变。 */
  if (subtype === 'jump') target = 0.75;
  const fps = CHAR_KINDS.includes(kind) ? CHAR_FPS : ANIM_FPS;
  const frames = Math.max(4, Math.round(target * fps));
  return { frames, fps, duration: frames / fps, clip, style: kind, subtype };
}

/** 模型专属动画清单：按 render 清单条目的 anims（['walk','stand']）展开成
 * 逐段 LoopSpec，每段都以该模型自己的 kind/palette/opts 为规格源头，所以
 * 每段动画只绑定在这一个模型上、绝不跨模型复用；条目没有 anims 时回落
 * 单段 loopSpecFor（旧口径不变）。stand 段必须同时换几何：opts.stance='stand'
 * 让建造器把双腿直立同线烘死，poseAnim 再叠静腿呼吸（见 scene.ts partDelta）。 */
export function animSpecsFor(entry: any = {}) {
  const anims: string[] = Array.isArray(entry.anims) ? entry.anims : [];
  if (!anims.length) return [loopSpecFor(entry)];
  return anims.map((name) => {
    const one: any = { ...entry, opts: { ...(entry.opts || {}) } };
    if (name === 'stand') one.opts.stance = 'stand';
    /* 正面人物的 walk 段必须把 stance 写成 walk，loopSpecFor 才能据此
     * 把周期切到步态口径（0.5 秒）并让 poseAnim 用迈腿分支（见
     * loopSpecFor 中 person 且 subtype==='walk' 的特例与 scene.ts）。 */
    if (name === 'walk') one.opts.stance = 'walk';
    /* jump 段与 walk 同理：stance='jump' 让 loopSpecFor 切 0.75 秒周期、
     * poseAnim 走恒定的收腿抬臂分支（角色在空中的姿态不随相位变化）。 */
    if (name === 'jump') one.opts.stance = 'jump';
    return { ...loopSpecFor(one), name };
  });
}

/* ---------- 材质小工具 ---------- */
// 同一块布料或釉料可同时用在平面和圆面上。只给连续曲面复用光滑副本，
// 避免改动共享材质而让岩石、屋面或显式指定平涂的切面失去棱线。
const roundedMaterials = new WeakMap<THREE.Material, THREE.MeshStandardMaterial | null>();
const curved = new Set(['SphereGeometry', 'LatheGeometry', 'TorusGeometry', 'CapsuleGeometry', 'TubeGeometry']);
export function mat(color: any, rough = 0.55, extra: any = {}) {
  const paint = new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0.015, flatShading: true, ...extra,
  });
  if (extra.flatShading === undefined) roundedMaterials.set(paint, null);
  return paint;
}

export function mesh(geo: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  if (material instanceof THREE.MeshStandardMaterial && curved.has(geo.type) && roundedMaterials.has(material)) {
    let smooth = roundedMaterials.get(material);
    if (!smooth) {
      smooth = material.clone();
      smooth.flatShading = false;
      roundedMaterials.set(material, smooth);
    }
    material = smooth;
  }
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}
/** 拉伸球体：鱼身、头、腹的主体塑形工具（球径向缩放成纺锤）。
 * 生物圆体专用：凡是读起来该是石头的东西都不许用它凑数，改走下面的 stone()。 */
export function blob(rx: number, ry: number, rz: number, material: THREE.Material, x = 0, y = 0, z = 0) {
  // 减少鱼眼、铆钉和花蕊的隐藏面数，把轮廓精度留给主体。
  const size = Math.max(rx, ry, rz);
  const width = size < .06 ? 12 : size < .19 ? 20 : 28;
  const g = new THREE.SphereGeometry(1, width, width * .5 + 2);
  const m = mesh(g, material, x, y, z);
  m.scale.set(rx, ry, rz);
  return m;
}

/* ---------- 不规则岩块：棱面石头原语（全仓石头共用，不许再用 blob 球凑数） ---------- */

/** 确定性小随机：同 seed 恒得同形态，禁止 Math.random（与各建造器的 makeRnd 同口径）。 */
function stoneRng(seed: number) {
  let s = (seed >>> 0) || 7;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 方向坐标哈希：IcosahedronGeometry 是非索引几何、面与面之间有重复顶点，
 * 用量化方向取哈希可保证重合顶点拿到相同的中频扰动，避免面片撕裂。 */
function stoneDirHash(x: number, y: number, z: number, salt: number) {
  let h = Math.imul(Math.round(x * 41) + salt, 374761393);
  h ^= Math.imul(Math.round(y * 41), 668265263);
  h ^= Math.imul(Math.round(z * 41), 974634211);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * 不规则岩块：低频棱角的石头，不是圆球。
 *
 * 做法是拿单位二十面体（detail 0 共 20 面、1 共 80 面、2 共 320 面）沿顶点方向做
 * 「低频凸起/凹陷 + 中频量化扰动」双层径向变形，再收窄或放宽顶部、把顶端
 * 压成肩、把底部压平，得到轮廓有棱有角、底面能坐稳的岩块；面片非索引
 * 存储让法线逐面计算，材质不用开 flatShading 也能读出块面。
 *
 * 为什么不用旧的逐顶点纯哈希扰动：那种扰动的包络仍是圆的，远看就是一个
 * 皱巴巴的圆球，实测在潜水礁石上一眼假。低频凸起决定轮廓的方圆和长短
 * 朝向，坐地压平决定它能落地，所以它读起来是石头而不是球。
 *
 * 调用口径与 blob 一致：stone(rx, ry, rz, material, x, y, z, opts?)，
 * opts.seed 缺省时由位置与半径派生（同位置同尺寸恒同形态，与调用顺序无关），
 * opts.detail 可强制面密度，opts.amp 缩放凸起幅度（缺省 1，大礁石可给 1.2，
 * 小砾石给 0.8）。返回网格带 userData.halfLow（局部底面半高）：调用方想把
 * 石头坐到 y=0 时用 `m.position.y = m.userData.halfLow * 0.86` 之类口径。
 * 朝向取确定性随机偏转：绕 Y 任意转、绕 X/Z 小幅倾斜，底面压平后小倾斜
 * 不会让石头悬空或深陷。
 */
export function stone(rx: number, ry: number, rz: number, material: THREE.Material, x = 0, y = 0, z = 0, opts: any = {}) {
  const seed = opts?.seed != null
    ? (Math.floor(opts.seed) >>> 0) || 7
    : ((Math.imul(Math.round(x * 1000) + 1013, 73856093)
      ^ Math.imul(Math.round(y * 1000) + 917, 19349663)
      ^ Math.imul(Math.round(z * 1000) + 389, 83492791)
      ^ Math.imul(Math.round(rx * 1000) + 71, 2654435761)
      ^ Math.imul(Math.round(ry * 1000) + 37, 1597334677)) >>> 0) || 7;
  const rnd = stoneRng(seed);
  const ampScale = opts?.amp ?? 1;
  const biggest = Math.max(rx, ry, rz);
  // 面密度按块体大小分档：大岩用 detail 2 免得巨面读成宝石切面，小砾石用 detail 0
  const detail = opts?.detail ?? (biggest < 0.07 ? 0 : biggest < 0.25 ? 1 : 2);
  // 低频凸起团：5 个随机朝向的高斯丘，幅值正负各半，决定整块石头的方圆走向
  const lobes: Array<{ dx: number; dy: number; dz: number; a: number; w: number }> = [];
  for (let i = 0; i < 5; i++) {
    const u = rnd() * 2 - 1;
    const phi = rnd() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    lobes.push({
      dx: s * Math.cos(phi), dy: u, dz: s * Math.sin(phi),
      a: (rnd() * 2 - 1) * 0.30 * ampScale,
      w: 0.22 + rnd() * 0.38,
    });
  }
  const lean = (rnd() - 0.5) * 0.45; // 顶部横移量：石头向一侧斜长出肩
  const taper = (rnd() - 0.5) * 0.5; // 正值收顶为尖、负值放顶为台
  const shoulder = 0.55 + rnd() * 0.45; // 顶端压肩系数：压得越小屋顶面越平
  const midAmp = 0.10 * ampScale; // 量化方向的中频扰动：面内起伏但不撕裂
  const salt = Math.floor(rnd() * 1000000);

  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let f = 1 + (stoneDirHash(v.x, v.y, v.z, salt) - 0.5) * 2 * midAmp;
    for (const L of lobes) {
      const d = v.x * L.dx + v.y * L.dy + v.z * L.dz;
      f += L.a * Math.exp((d - 1) / L.w);
    }
    f = Math.min(1.45, Math.max(0.55, f));
    let px = v.x * f;
    let py = v.y * f;
    let pz = v.z * f;
    // 收/放顶与斜肩只作用在水平截面上，让轮廓在正面视图里也有明确的左右不对称
    const horiz = 1 - taper * v.y;
    px *= horiz;
    pz *= horiz;
    if (py > 0) px += lean * py;
    // 压肩：顶部超过 0.55 的部分按肩系数压缩，圆顶变成有台面的岩肩
    if (py > 0.55) py = 0.55 + (py - 0.55) * shoulder;
    // 压平底：底部压进近水平面，调用方把中心放在半高附近就能坐地而不滚
    if (py < -0.45) py = -0.45 + (py + 0.45) * 0.3;
    pos.setXYZ(i, px, py, pz);
  }
  // 高度归一化：压肩与压平底会把总高从球体的 2 压到约 1.3，若不回拉，
  // 凡按旧圆球高度堆叠的模型（石拱叠柱、藤壶贴顶）都会出现缝隙或浮空。
  // 把包围盒高度拉回 1.72（底面落在 -0.80）只恢复尺寸口径，不改相对轮廓：
  // 底面仍然是压平的近平面，顶部仍然是带肩的台面。
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const sy = 1.72 / Math.max(0.01, maxY - minY);
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, -0.8 + (pos.getY(i) - minY) * sy);
  }
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const m = mesh(geo, material, x, y, z);
  m.scale.set(rx, ry, rz);
  m.rotation.set((rnd() - 0.5) * 0.4, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.4);
  // 底面半高供调用方定位：按未旋转的局部包围盒估算，旋转幅度小所以误差可控
  m.userData.halfLow = Math.abs(geo.boundingBox ? geo.boundingBox.min.y : 0) * ry * 1.02;
  return m;
}
/** 锥+球的尾巴/鳍片：扁平化的三角鳍，用缩放的圆锥。 */
export function fin(len: number, hgt: number, thick: number, material: THREE.Material, x: number, y: number, z: number, rz = 0) {
  const g = new THREE.ConeGeometry(0.5, 1, 18);
  const m = mesh(g, material, x, y, z);
  m.scale.set(len, hgt, thick);
  m.rotation.z = rz;
  return m;
}

export function taperedTube(points: any[], radiusAt: (t: number) => number, material: THREE.Material, tubularSegments = 48, radialSegments = 12) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2] ?? 0)));
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const pos = geo.attributes.position;
  const ringSize = radialSegments + 1;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, center);
    const r = radiusAt(t);
    for (let j = 0; j < ringSize; j++) {
      const idx = i * ringSize + j;
      v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(r).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  pos.needsUpdate = true;
  return mesh(geo, material);
}

/** Lathe 连续回转体：profile 为 [半径, 轴向] 点列，绕 Y 轴旋转，轴的最终朝向由调用方转几何决定。 */
export function latheMesh(profile: any[], material: THREE.Material, segments = 40) {
  const pts = profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y));
  return mesh(new THREE.LatheGeometry(pts, segments), material);
}

/** 两点之间的胶囊节段（甲壳动物的腿节/钳节）：Capsule 长轴默认 Y，摆到 ab 连线方向，圆头端头在关节处互相咬合。 */
export function limbSegment(a: any, b: any, r: any, material: THREE.Material) {
  const A = new THREE.Vector3(a[0], a[1], a[2] ?? 0);
  const B = new THREE.Vector3(b[0], b[1], b[2] ?? 0);
  const dir = B.clone().sub(A);
  const len = Math.max(0.01, dir.length());
  const m = mesh(new THREE.CapsuleGeometry(r, len, 4, 12), material);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

export function finFan(w: number, h: number, thick: number, material: THREE.Material, x: number, y: number, z: number, rz = 0, style = 'fork') {
  const s = new THREE.Shape();
  if (style === 'round') {
    s.moveTo(0, 0);
    s.quadraticCurveTo(w * 0.7, h * 0.55, w, 0);
    s.quadraticCurveTo(w * 0.7, -h * 0.55, 0, 0);
  } else if (style === 'shark') {
    s.moveTo(0, -h * 0.5);
    s.quadraticCurveTo(w * 0.55, -h * 0.1, w, h * 0.62);
    s.quadraticCurveTo(w * 0.4, h * 0.15, 0, h * 0.5);
    s.closePath();
  } else { // fork 叉尾
    s.moveTo(0, 0);
    s.quadraticCurveTo(w * 0.45, h * 0.42, w, h * 0.55);
    s.quadraticCurveTo(w * 0.72, h * 0.08, w * 0.78, 0);
    s.quadraticCurveTo(w * 0.72, -h * 0.08, w, -h * 0.55);
    s.quadraticCurveTo(w * 0.45, -h * 0.42, 0, 0);
  }
  const geo = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.4, bevelThickness: thick * 0.3, bevelSegments: 2, curveSegments: 14 });
  geo.translate(0, 0, -thick / 2);
  const m = mesh(geo, material, x, y, z);
  m.rotation.z = rz;
  return m;
}
