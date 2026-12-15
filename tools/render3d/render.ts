#!/usr/bin/env node
/**
 * render.ts — 离线三维渲染管线驱动（Node 侧）。
 *
 * 管线：models.ts 程序化建模 → 无头浏览器页面内 WebGL 正交渲染校验
 *       → 只落 GLB 源模型到 models/。游戏运行时直接渲染模型（见
 *       src/scripts/render3d/model3d.ts），本驱动不再导出任何序列帧 PNG 到 src/assets/。
 *
 * 用法：
 *   node tools/render3d/render.ts --selftest            只跑首批样例验证通道
 *   node tools/render3d/render.ts --all                 渲染清单全部资产
 *   node tools/render3d/render.ts --only sardine,clownfish  只渲染指定的
 *   node tools/render3d/render.ts --frames 8            覆盖动画帧数（默认按清单）
 *
 * 约定（自主拍板，后续不再逐项确认）：
 *  - 本驱动只落 GLB 源模型到 models/<cat>/<name>.glb，并刷新 rendered.json
 *    （含整轮并集包围盒），供离线预览与模型源校验；游戏运行时不读这些文件；
 *  - 游戏内以同键名 `<cat>:<name>` 引用，绘制时由 Model3D 按时间相位直渲染模型；
 *  - 画布尺寸仅供离线校验渲染：尺寸见各条目 size；全部透明底；
 *  - 循环周期只认 loopSpecFor（model/base.ts）：采样统一 12fps，一轮秒数按
 *    类别定（步行约 1.1s、待机约 2.8s、游鱼约 1.2s、环境约 3.2s、图标约
 *    1.2–1.6s）；poseAnim 相位采样保证首尾无缝，
 *    GLB 内同时烘焙同名循环 AnimationClip（见 render.html 的 bakeLoopClip）。
 */
import fs from 'node:fs';
import { COLOR_STEPS } from './studio.ts';
import { RESTAURANT_CAMERA } from '../../src/scripts/data/restaurant-layout.ts';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchSession } from '../cdp.ts';
import { loopSpecFor, FARM_ANCHORS, hubSignAnchor } from './models.ts'; // 循环周期契约单一来源（按类别周期、采样 12fps），见 model/base.ts；FARM_ANCHORS 是牌面锚点的唯一来源，随规格透传

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const PAGE = process.env.RENDER3D_PAGE || new URL('./render.html', import.meta.url).href;

/* ---------- 资产清单：id、类别、键、模型参数、画布 ---------- */
const F = (body) => ({ body });
export interface ManifestEntry {
  id: string;
  cat: string;
  kind: string;
  subtype?: string;
  gunSubtype?: string;
  palette?: Record<string, unknown>;
  opts?: Record<string, unknown>;
  size?: number[];
  frames?: number;
  fixedFrame?: boolean;
  [key: string]: unknown;
}

export const MANIFEST: ManifestEntry[] = [
  /* fish — 普通鱼（8 帧循环，帧数由 loopSpec 决定，条目 frames 字段仅存档） */
  { id: 'sardine', cat: 'fish', kind: 'fish', palette: { body: 0x6cb6c9, belly: 0xe7f8ff, fin: 0x4d9bb9 }, opts: { height: 0.58, stripes: 0, finSize: 1.2, slim: 0.85 }, size: [600, 360], frames: 6 },
  { id: 'mackerel', cat: 'fish', kind: 'fish', palette: { body: 0x238fa7, belly: 0xbdeceb, fin: 0x1b798e, stripe: 0x163c5d }, opts: { stripes: 5, height: 0.66, stripeMode: 'back', stripeW: 0.055 }, size: [600, 360], frames: 6 },
  { id: 'clownfish', cat: 'fish', kind: 'fish', palette: { body: 0xff7324, belly: 0xffc875, fin: 0xfa5319, stripe: 0xfff8eb }, opts: { feature: 'clownBands',  stripes: 3, height: 0.8 }, size: [600, 360], frames: 6 },
  { id: 'pufferfish', cat: 'fish', kind: 'fish', palette: { body: 0xffbe48, belly: 0xffe7ae, fin: 0xe69b39 }, opts: { feature: 'spikes',  height: 0.95, depth: 0.75, round: 1, eyeScale: 1.15 }, size: [600, 360], frames: 6 },
  { id: 'jellyfish', cat: 'fish', kind: 'jelly', palette: { body: 0xfa90bd, belly: 0xcaebff, fin: 0xf079c8 }, opts: { feature: 'jellyRim',  tentacles: 7 }, size: [600, 360], frames: 6 },
  { id: 'crab', cat: 'fish', kind: 'crustacean', palette: { body: 0xfc5d38, belly: 0xffb560, fin: 0xd63737 }, opts: { feature: 'spines',  wide: 1.6 }, size: [600, 360], frames: 6 },
  { id: 'csv_seahorse', cat: 'fish', kind: 'seahorse', palette: { body: 0x56c18a }, opts: { scale: 1, feature: 'crown' }, size: [600, 360], frames: 6 },
  { id: 'dwarf_seahorse', cat: 'fish', kind: 'seahorse', palette: { body: 0xa4d95e }, opts: { scale: 0.8, feature: 'dwarf' }, size: [600, 360], frames: 6 },
  { id: 'lined_seahorse', cat: 'fish', kind: 'seahorse', palette: { body: 0xffa932 }, opts: { scale: 1.05, feature: 'lined' }, size: [600, 360], frames: 6 },
  { id: 'p_seahorse', cat: 'fish', kind: 'seahorse', palette: { body: 0xf17a51, fin: 0xd55130 }, opts: { scale: 0.95, feature: 'spiky' }, size: [600, 360], frames: 6 },
  { id: 'yellowtail', cat: 'fish', kind: 'fish', palette: { body: 0x46b7d0, belly: 0xf8efd1, fin: 0xffbc32, stripe: 0xffca40 }, opts: { feature: 'lateralStripe',  stripes: 1, height: 0.7, slim: 0.85 }, size: [600, 360], frames: 6 },
  { id: 'octopus', cat: 'fish', kind: 'cephalopod', palette: { body: 0xef657a, belly: 0xffbdac, fin: 0xc24266 }, opts: { feature: 'suckers',  tentacles: 8 }, size: [600, 360], frames: 6 },
  { id: 'angelfish', cat: 'fish', kind: 'fish', palette: { body: 0xfff1c4, belly: 0xffe4c5, fin: 0xffb538, stripe: 0x253959 }, opts: { feature: 'tallDorsal',  stripes: 3, height: 1.12, profile: 'disc', length: 2.05, stripeTilt: -0.16, stripeW: 0.07 }, size: [600, 360], frames: 6 },
  { id: 'moray', cat: 'fish', kind: 'fish', palette: { body: 0x2b947c, belly: 0xbbda70, fin: 0x28816b }, opts: { feature: 'morayFin',  length: 3.1, height: 0.5, depth: 0.3, profile: 'eel', mouth: 'fierce' }, size: [600, 360], frames: 6 },
  { id: 'squid', cat: 'fish', kind: 'cephalopod', palette: { body: 0xf098c4, belly: 0xffdada, fin: 0xe95192 }, opts: { feature: 'squidFins',  tentacles: 8, height: 1.0 }, size: [600, 360], frames: 6 },
  { id: 'bluetang', cat: 'fish', kind: 'fish', palette: { body: 0x087bee, belly: 0x56ccfd, fin: 0xffc22b }, opts: { feature: 'tangKeel',  height: 1.0, profile: 'disc', length: 2.1 }, size: [600, 360], frames: 6 },
  { id: 'lobster', cat: 'fish', kind: 'crustacean', palette: { body: 0xe43146, belly: 0xff9c5c, fin: 0xbd2348, stripe: 0xff8b4f }, opts: { feature: 'rostrum',  wide: 1.3, whiskers: true }, size: [600, 360], frames: 6 },
  { id: 'lanternfish', cat: 'fish', kind: 'fish', palette: { body: 0x354481, belly: 0x5f9edd, fin: 0x254b98 }, opts: { feature: 'photophores',  height: 0.72, eyeScale: 1.35 }, size: [600, 360], frames: 6 },
  { id: 'oarfish', cat: 'fish', kind: 'fish', palette: { body: 0xaac3e2, belly: 0xf1f7ff, fin: 0xf45973 }, opts: { feature: 'crest',  length: 3.4, height: 0.42, depth: 0.22, profile: 'ribbon' }, size: [600, 360], frames: 6 },
  { id: 'anglerfish', cat: 'fish', kind: 'fish', palette: { body: 0x613f8f, belly: 0x8d6ab5, fin: 0x3c267a }, opts: { feature: 'lure',  height: 0.9 }, size: [600, 360], frames: 6 },
  { id: 'vampiresquid', cat: 'fish', kind: 'cephalopod', palette: { body: 0xae2d59, belly: 0xf4789c, fin: 0x711c54 }, opts: { feature: 'cloak',  tentacles: 8 }, size: [600, 360], frames: 6 },
  { id: 'coelacanth', cat: 'fish', kind: 'fish', palette: { body: 0x3f7681, belly: 0x8eceb4, fin: 0x256275 }, opts: { feature: 'lobedFins',  height: 0.85 }, size: [600, 360], frames: 6 },
  { id: 'fangtooth', cat: 'fish', kind: 'fish', palette: { body: 0x303375, belly: 0x5b6ebd, fin: 0x20205d }, opts: { feature: 'fangs',  height: 0.8 }, size: [600, 360], frames: 6 },
  /* fish — Boss */
  { id: 'kingcrab', cat: 'fish', kind: 'crustacean', palette: { body: 0xc02e3c, belly: 0xff9352, fin: 0xa81f3c, stripe: 0xfb8f53 }, opts: { feature: 'kingSpines',  wide: 2.2 }, size: [1080, 648], frames: 6 },
  { id: 'megalodon', cat: 'fish', kind: 'shark', palette: { body: 0x3a7697, belly: 0xa6e6ed, fin: 0x245375 }, opts: { feature: 'sharkDetail',  height: 0.78, depth: 0.5 }, size: [1080, 648], frames: 6 },
  { id: 'giantaniso', cat: 'fish', kind: 'anomalocaris', palette: { body: 0x58a0c6, belly: 0xffb169, fin: 0x4371a9 }, opts: { feature: 'sharkDetail', }, size: [1080, 648], frames: 6 },
  { id: 'greatwhite', cat: 'fish', kind: 'shark', palette: { body: 0x6ca4c7, belly: 0xe6f7fa, fin: 0x40769e }, opts: { feature: 'sharkDetail', }, size: [1080, 648], frames: 6 },
  { id: 'giantsquid', cat: 'fish', kind: 'cephalopod', palette: { body: 0xb13c89, belly: 0xec81be, fin: 0x712875 }, opts: { feature: 'squidFins',  tentacles: 10, height: 1.15 }, size: [1080, 648], frames: 6 },
  /* chars */
  /* 戴夫配色总原则（2026-12-11 按原作纠正）：潜水服深蓝、黄面镜/黄瓶/黄蹼、浅蜜桃肤色、背黑发；
   * 此前清单把潜水服设为黄色、氧气瓶设为青色、潜水肤色设为深棕，与原作和其余状态全部冲突。 */
  { id: 'dave_diving', cat: 'chars', kind: 'diver', palette: { suit: 0x165690, fin: 0xffb207, tank: 0xffb207, skin: 0xf2c49b, hair: 0x211d1a, dark: 0x1d2b3a }, opts: { gear: 'full', profile: 'dave' }, size: [240, 192] },
  { id: 'dave_gear', cat: 'chars', kind: 'walk', palette: { suit: 0x165690, fin: 0xffb207, tank: 0xffb207, skin: 0xf2c49b, hair: 0x211d1a, dark: 0x1d2b3a }, opts: { gear: 'full', profile: 'dave' }, anims: ['stand', 'walk'], size: [240, 320] },
  { id: 'dave_daily', cat: 'chars', kind: 'casual', palette: { shirt: 0x38b7bb, pants: 0x243447, skin: 0xf2c49b, hair: 0x211d1a, shoe: 0x5c4030, hat: 0xe7b257 }, opts: { profile: 'dave' }, anims: ['stand', 'walk', 'jump'], size: [240, 320] },
  /* dave_landfarm 是陆地农场俯视状态的独立模型（正面骨架转 π + 草帽 + 背包，见 model/back.ts）：
   * 与日常正面同档案同配色但朝向相反，姿态名 landStand/landWalk 只属于这一状态。 */
  { id: 'dave_landfarm', cat: 'chars', kind: 'back', palette: { cloth: 0x38b7bb, cloth2: 0x243447, skin: 0xf2c49b, hair: 0x211d1a, shoe: 0x5c4030, hat: 0xe7b257 }, opts: { profile: 'dave', outfit: 'top', legs: 'shorts', hat: 'straw', face: 'dave' }, anims: ['stand', 'walk'], size: [216, 312] },
  { id: 'dave_daily_front', cat: 'chars', kind: 'person', palette: { cloth: 0x38b7bb, cloth2: 0x243447, skin: 0xf2c49b, hair: 0x211d1a, shoe: 0x5c4030 }, opts: { profile: 'dave', outfit: 'openShirt', legs: 'shorts', face: 'dave' }, anims: ['stand', 'walk'], size: [352, 480] },
  /* dave_chef_front 是项目定制状态（戴夫帮厨，原作主厨是班乔）：低帽+红三角巾，规格见 character-redesign 文档 */
  { id: 'dave_chef_front', cat: 'chars', kind: 'person', palette: { cloth: 0xf5f1e6, cloth2: 0x3d4a5c, hat: 0xf5f1e6, neckerchief: 0xe83b38, skin: 0xf2c49b, hair: 0x211d1a }, opts: { profile: 'dave', outfit: 'chef', hat: 'chefLow', neckerchief: true, face: 'dave' }, anims: ['stand', 'walk'], size: [352, 480] },
  { id: 'gardener_landfarm', cat: 'chars', kind: 'back', palette: { cloth: 0x2d9678, cloth2: 0x273b58, skin: 0xac684a, hair: 0x342027, shoe: 0x6a4530, hat: 0xf3ad46 }, opts: { profile: 'customer_a', outfit: 'top', farmhand: -1 }, anims: ['stand'], size: [216, 312] },
  { id: 'grower_landfarm', cat: 'chars', kind: 'back', palette: { cloth: 0xe57b44, cloth2: 0x354466, skin: 0xf1bf86, hair: 0x302633, shoe: 0x514036, hat: 0xf2d58e }, opts: { profile: 'customer_c', outfit: 'top', farmhand: 1 }, anims: ['stand'], size: [216, 312] },
  { id: 'customer_a_daily', cat: 'chars', kind: 'person', palette: { cloth: 0xf46b60, cloth2: 0x5c4a3a, hair: 0x6b4a2f, skin: 0xf7d9b0 }, opts: { profile: 'customer_a', hairStyle: 'bun', face: 'tired' }, anims: ['stand', 'walk'], size: [216, 312] },
  { id: 'customer_b_daily', cat: 'chars', kind: 'person', palette: { cloth: 0x54aed6, cloth2: 0x3d4a5c, hair: 0x2a2f38, skin: 0xfbe8d0 }, opts: { profile: 'customer_b', face: 'bright' }, anims: ['stand', 'walk'], size: [216, 312] }, // 发型走档案 bun：显式 long 会盖过档案与艾拉同模（审计整改，集成时删）
  { id: 'customer_c_daily', cat: 'chars', kind: 'person', palette: { cloth: 0x79af51, cloth2: 0x7a5a3a, hat: 0xb83a2e, hair: 0xd9c26a, skin: 0xe8b07d }, opts: { profile: 'customer_c', hat: 'cap', face: 'gruff' }, anims: ['stand', 'walk'], size: [216, 312] },
  { id: 'elder_daily', cat: 'chars', kind: 'person', palette: { cloth: 0x7854a3, cloth2: 0x4a3a52, hair: 0xdfe6ef, skin: 0xeac9a2 }, opts: { profile: 'elder', outfit: 'robe', cane: true, hairStyle: 'bald', face: 'stern' }, anims: ['stand', 'walk'], size: [180, 352] },
  /* kobura 是出资人不是主厨：白发整头是第一识别点，不再戴厨师帽（原作 Cobra 为白发男性） */
  { id: 'kobura_daily', cat: 'chars', kind: 'person', palette: { cloth: 0xf97848, cloth2: 0x6b4a2f, hair: 0xe9e9e9, skin: 0xf2c49b }, opts: { profile: 'kobura', face: 'bright' }, anims: ['stand', 'walk'], size: [180, 352] },
  /* smith 对应鲛人村铁匠功能位（原作 Duwa：黑发、带病咳嗽）：灰绿工装+皮围裙+tired，不再用紫发 gruff */
  { id: 'smith_daily', cat: 'chars', kind: 'person', palette: { cloth: 0x386e69, cloth2: 0x3a2a20, hair: 0x2a2320, skin: 0xd9b48f, apron: 0x8a5a3b }, opts: { profile: 'smith', apron: true, hairStyle: 'short', face: 'tired' }, anims: ['stand', 'walk'], size: [180, 352] },
  /* chars — 同状态不同动作不再各占一个模型：站立/行走写在条目 anims 上（stand 居首段，它的中性站姿几何即 GLB 静态网格的绑定姿，walk 段轨道按同名节点驱动同一几何；游戏运行时则按段名分别为行走段与站立段建几何，见 base.ts animSpecsFor、render-page bakeModelClips 与 model3d getRoot）；正面立绘与侧面行走是两个朝向状态（*_front），各自单独成模。 */
  { id: 'dave_chef', cat: 'chars', kind: 'walk', palette: { suit: 0xf5f1e6, dark: 0x3d4a5c, skin: 0xf2c49b, hair: 0x211d1a, fin: 0x2e3440, tank: 0x2e3440 }, opts: { gear: 'chef', profile: 'dave' }, anims: ['stand', 'walk'], size: [240, 320] },
  { id: 'ella_daily', cat: 'chars', kind: 'person', palette: { cloth: 0xe8e3d5, cloth2: 0x5a4636, hair: 0x7a4a2a, skin: 0xfbe8d0, apron: 0xc33741 }, opts: { profile: 'ella', hairStyle: 'long', face: 'bright', apron: true }, anims: ['stand', 'walk'], size: [216, 312] }, // 艾拉（项目原创店员，非原作研究生艾莉）：棕长发、深红布围裙
  { id: 'collector_daily', cat: 'chars', kind: 'person', palette: { cloth: 0x23262e, cloth2: 0x1c2028, hair: 0x1c1c22, skin: 0xe8c39a }, opts: { profile: 'collector', hairStyle: 'slick', face: 'stern', tie: true, sunglasses: true }, anims: ['stand', 'walk'], size: [216, 312] }, // 催债人（项目原创）：一身黑+墨镜+领带+高个长方脸
  /* 原作新增角色（2026-12-11）：班乔是墨镜主厨（白高帽归他不归戴夫/kobura），达飞是金发肥宅武器商 */
  { id: 'bancho_daily', cat: 'chars', kind: 'person', palette: { cloth: 0xf5f1e6, cloth2: 0x23262e, hat: 0xf5f1e6, neckerchief: 0xe83b38, skin: 0x6e4530, hair: 0x1a1a1a }, opts: { profile: 'bancho', outfit: 'chef', hat: 'chefTall', neckerchief: true, sunglasses: true, face: 'bright' }, anims: ['stand', 'walk'], size: [216, 312] },
  { id: 'duff_daily', cat: 'chars', kind: 'person', palette: { cloth: 0xd9a441, cloth2: 0x7a5a3a, skin: 0xf6cf9f, hair: 0xe3c878 }, opts: { profile: 'duff', face: 'bright' }, anims: ['stand', 'walk'], size: [216, 312] },
  /* fish — Gould 海马（与四种 csv 海马并列的收藏向条目） */
  { id: 'j_gould_seahorse', cat: 'fish', kind: 'seahorse', palette: { body: 0xffca3a }, opts: { scale: 1.0, feature: 'golden' }, size: [600, 360], frames: 6 },
  /* scene — 其余六张是整屏/条带场景，固定构图、全幅填充，不走单体自动取景 */
  { id: 'boat', cat: 'scene', kind: 'boat', palette: {}, opts: {}, size: [400, 260], frames: 1 },
  { id: 'bg_shallow', cat: 'scene', kind: 'scene', quantize: 0, subtitle: 'bg_shallow', palette: {}, opts: { mode: 'shallow', seed: 11 }, size: [2560, 1440], frames: 1, fixedFrame: true },
  { id: 'bg_mid', cat: 'scene', kind: 'scene', quantize: 0, subtitle: 'bg_mid', palette: {}, opts: { mode: 'mid', seed: 23 }, size: [2560, 1440], frames: 1, fixedFrame: true },
  { id: 'bg_deep', cat: 'scene', kind: 'scene', quantize: 0, subtitle: 'bg_deep', palette: {}, opts: { mode: 'deep', seed: 37 }, size: [2560, 1440], frames: 1, fixedFrame: true },
  { id: 'bg_seafloor', cat: 'scene', kind: 'scene', quantize: 0, subtitle: 'bg_seafloor', palette: {}, opts: { mode: 'seafloor', seed: 53 }, size: [7680, 600], frames: 1, fixedFrame: true },
  /* 餐厅全景固定相机俯视倾斜（2026-12-11）：viewElevDeg=15 度向下俯拍，吧台台面、
   * 地板与吧凳顶面露出纵深，正面取景时这些顶面全部压成一条线。viewCenterUp 是
   * 俯拍后竖轴中心（世界单位，正交投影 up = y·cos15° − z·sin15°，可见带中心取
   * 窗框上沿 up≈3.01 与地板前缘 up≈−2.75 的中点 0.132，天空上沿与地板下缘的
   * 裁切由色块本身延伸出画，只裁掉纯色带）。运行端和导出端共用 data/restaurant-layout.ts 的 RESTAURANT_CAMERA，保证画面与点击坐标对齐。 */
  { id: 'restaurant_day', cat: 'scene', kind: 'scene', subtitle: 'restaurant_day', palette: {}, opts: { mode: 'restaurant_day', seed: 71 }, size: [2560, 1440], frames: 1, fixedFrame: true, ...RESTAURANT_CAMERA },
  { id: 'village_palace', cat: 'scene', kind: 'villagepart', subtype: 'palace', palette: {}, opts: {}, size: [360, 380], quantize: 0 },
  { id: 'farm_garden', cat: 'scene', kind: 'farm', subtype: 'garden', palette: {}, opts: {}, size: [180, 200], quantize: 0 },
  { id: 'hub_lighthouse', cat: 'scene', kind: 'hubpart', subtype: 'lighthouse', palette: {}, opts: {}, size: [112, 240], quantize: 0 },
  { id: 'hub_cargo', cat: 'scene', kind: 'hubpart', subtype: 'cargo', palette: {}, opts: {}, size: [292, 184], quantize: 0 },
  // 营业时把外景拆出，给月光和潮汐独立的时间线。预览全景仍含完整的海滩与夜空。
  { id: 'restaurant_veranda', cat: 'scene', kind: 'scene', subtitle: 'restaurant_night', palette: {}, opts: { mode: 'restaurant_night', seed: 97, veranda: true }, size: [2560, 1440], frames: 1, fixedFrame: true, ...RESTAURANT_CAMERA },
  { id: 'restaurant_night', cat: 'scene', kind: 'scene', subtitle: 'restaurant_night', palette: {}, opts: { mode: 'restaurant_night', seed: 97 }, size: [2560, 1440], frames: 1, fixedFrame: true, ...RESTAURANT_CAMERA },
  /* restaurant parts — 餐厅从整屏拼装拆为独立组件（model/restaurant.ts）：
     每件家具、结构件与外景各一份独立模型，键 scene:rest_*，glb 落 models/scene/rest_*.glb。
     全景 restaurant_day/night 由这些组件组装（见 buildRestaurant）；组件单独成模
     时坐标原点即全景定位原点（见该文件头口径），尺寸按组件在全景里的真实占比给，
     不走自动取景——预览时按各自 size 画布看比例即可。日夜共用形制，颜色由
     opts.mode 切换：rest_lantern_day/night 与 rest_sun/rest_moon 是同一形制的两版，
     其余组件登记昼版形制（夜版在全景组装时由同一函数换色，单独模型取昼版即可）。 */
  { id: 'rest_sea', cat: 'scene', kind: 'restpart', subtype: 'sea', palette: {}, opts: { mode: 'restaurant_day', seed: 71 }, size: [1280, 360] },
  { id: 'rest_sea_glint', cat: 'scene', kind: 'restpart', subtype: 'seaglint', palette: {}, opts: { mode: 'restaurant_day', seed: 71 }, size: [1280, 360] },
  { id: 'rest_sun', cat: 'scene', kind: 'restpart', subtype: 'sun', palette: {}, opts: { mode: 'restaurant_day' }, size: [320, 320] },
  { id: 'rest_moon', cat: 'scene', kind: 'restpart', subtype: 'moon', palette: {}, opts: { mode: 'restaurant_night' }, size: [320, 320] },
  { id: 'rest_stars', cat: 'scene', kind: 'restpart', subtype: 'stars', palette: {}, opts: { mode: 'restaurant_night', seed: 97 }, size: [1280, 360] },
  { id: 'rest_sky', cat: 'scene', kind: 'restpart', subtype: 'sky', palette: {}, opts: { mode: 'restaurant_day' }, size: [1280, 360] },
  { id: 'rest_clouds', cat: 'scene', kind: 'restpart', subtype: 'clouds', palette: {}, opts: { mode: 'restaurant_day', seed: 99 }, size: [1280, 360] },
  { id: 'rest_beach', cat: 'scene', kind: 'restpart', subtype: 'beach', palette: {}, opts: { mode: 'restaurant_day', seed: 71 }, size: [1280, 720], fixedFrame: true },
  { id: 'rest_beam', cat: 'scene', kind: 'restpart', subtype: 'beam', palette: {}, opts: { mode: 'restaurant_day' }, size: [1280, 240] },
  { id: 'rest_floor', cat: 'scene', kind: 'restpart', subtype: 'floor', palette: {}, opts: { mode: 'restaurant_day' }, size: [1280, 240] },
  { id: 'rest_counter', cat: 'scene', kind: 'restpart', subtype: 'counter', viewElevDeg: 12, palette: {}, opts: { mode: 'restaurant_day' }, size: [1280, 360] },
  { id: 'rest_stool', cat: 'scene', kind: 'restpart', subtype: 'stool', viewElevDeg: 13, palette: {}, opts: { mode: 'restaurant_day' }, size: [320, 320] },
  { id: 'rest_tableware', cat: 'scene', kind: 'restpart', subtype: 'tableware', viewElevDeg: 36, palette: {}, opts: { mode: 'restaurant_day' }, size: [1280, 320] },
  { id: 'rest_prep_station', cat: 'scene', kind: 'restpart', subtype: 'prepstation', viewElevDeg: 21, palette: {}, opts: { mode: 'restaurant_day' }, size: [640, 480] },
  { id: 'rest_shelf', cat: 'scene', kind: 'restpart', subtype: 'shelf', palette: {}, opts: { mode: 'restaurant_day' }, size: [640, 480] },
  { id: 'rest_lantern_day', cat: 'scene', kind: 'restpart', subtype: 'lantern', palette: {}, opts: { mode: 'restaurant_day', index: 0 }, size: [240, 320] },
  { id: 'rest_lantern_night', cat: 'scene', kind: 'restpart', subtype: 'lantern', palette: {}, opts: { mode: 'restaurant_night', index: 0 }, size: [240, 320] },
  { id: 'rest_menu_board', cat: 'scene', kind: 'restpart', subtype: 'menuboard', palette: {}, opts: { mode: 'restaurant_day' }, size: [800, 480] },
  { id: 'rest_fish_picture', cat: 'scene', kind: 'restpart', subtype: 'fishpicture', palette: {}, opts: { mode: 'restaurant_day' }, size: [480, 320] },
  { id: 'rest_fish_tank', cat: 'scene', kind: 'restpart', subtype: 'fishtank', palette: {}, opts: { mode: 'restaurant_night' }, size: [640, 480] },
  { id: 'rest_plant', cat: 'scene', kind: 'restpart', subtype: 'plant', palette: {}, opts: { mode: 'restaurant_day' }, size: [240, 320] },
  { id: 'rest_fan', cat: 'scene', kind: 'restpart', subtype: 'fan', viewElevDeg: 19, palette: {}, opts: { mode: 'restaurant_day' }, size: [480, 320] },
  { id: 'rest_tea_set', cat: 'scene', kind: 'restpart', subtype: 'teaset', viewElevDeg: 13, palette: {}, opts: { mode: 'restaurant_day' }, size: [480, 320] },
  /* farm parts — 养鱼场独立组件（model/farm-parts.ts 分发）。
     九个独立组件都在 model/farm-parts/ 目录下各成一文件：水箱、土床、泵站、
     杂物堆、灯柱、远山、栅栏、路面草坪和入口木牌。全景组装位于
     farm-backdrop.ts，它只调用三个带状建造器。
     三份带状模型都按 1280×720 的屏幕窗登记预览尺寸，实际农场场景会根据
     视差反复平铺同一模型。水箱按池塘深度登记三种规格，干缸的视觉灰化仍由
     farm.ts 在同一模型矩形上覆盖实现。背景是 fixedFrame 全景条目，mode
     由 opts 决定。灯柱和杂物堆也是独立件，灯柱在世界中按 52px 宽绘制。 */
  { id: 'farm_tank_shallow', cat: 'scene', kind: 'farm', subtype: 'tank', palette: {}, opts: { depth: 'shallow' }, size: [340, 300] },
  { id: 'farm_tank_mid', cat: 'scene', kind: 'farm', subtype: 'tank', palette: {}, opts: { depth: 'mid' }, size: [340, 300] },
  { id: 'farm_tank_deep', cat: 'scene', kind: 'farm', subtype: 'tank', palette: {}, opts: { depth: 'deep' }, size: [340, 300] },
  { id: 'farm_bed', cat: 'scene', kind: 'farm', subtype: 'bed', palette: {}, opts: {}, size: [260, 190] },
  { id: 'farm_hills', cat: 'scene', kind: 'farm', subtype: 'hills', palette: {}, opts: { seed: 7 }, size: [1280, 720] },
  { id: 'farm_fence', cat: 'scene', kind: 'farm', subtype: 'fence', palette: {}, opts: { seed: 7 }, size: [1280, 720] },
  { id: 'farm_ground', cat: 'scene', kind: 'farm', subtype: 'ground', palette: {}, opts: { mode: 'fish', seed: 7 }, size: [1280, 720] },
  { id: 'farm_ground_kelp', cat: 'scene', kind: 'farm', subtype: 'ground', palette: {}, opts: { mode: 'kelp', seed: 7 }, size: [1280, 720] },
  { id: 'farm_sign', cat: 'scene', kind: 'farm', subtype: 'sign', palette: {}, opts: {}, size: [190, 200] },
  { id: 'farm_pump', cat: 'scene', kind: 'farm', subtype: 'pump', palette: {}, opts: {}, size: [140, 150] },
  { id: 'farm_crates', cat: 'scene', kind: 'farm', subtype: 'crates', palette: {}, opts: {}, size: [170, 160] },
  { id: 'farm_lamp', cat: 'scene', kind: 'farm', subtype: 'lamp', palette: {}, opts: {}, size: [90, 220] },
  { id: 'farm_backdrop_fish', cat: 'scene', kind: 'farm', subtype: 'backdrop', palette: {}, opts: { mode: 'fish', seed: 7 }, size: [1280, 720], fixedFrame: true },
  { id: 'farm_backdrop_kelp', cat: 'scene', kind: 'farm', subtype: 'backdrop', palette: {}, opts: { mode: 'kelp', seed: 7 }, size: [1280, 720], fixedFrame: true },
  /* dive reef parts — 潜水场景独立组件（model/reef-parts.ts 分发，形态在 corals/rocks/algae/landmarks 四文件）：
     每件珊瑚/岩石/藻类/地标各一份独立模型，键 scene:reef_*，glb 落 models/scene/reef_*.glb。
     每个建造器是原点贴地（y=0）、正面朝 +Z 的单体，颜色由清单 palette 给、变体细节由 opts.variant 给；
     海域远景（bg_shallow/mid/deep 与 bg_seafloor）组装时以克隆缩放拼装这些单体（见 model/scene.ts 的 assemble 口径），
     潜水世界空间礁石场（diving.ts 的世界层布景）也逐件直绘同一批单体——故 shape 只有一份、两处摆放各一份。
     rock 三变体：variant 0 浅海灰岩（藤壶）、1 中海岩柱坯、2 深海玄武岩（六棱柱簇）。 */
  ...[
    ['staghorn', { body: 0xe8836b, tip: 0xf7d9b0, accent: 0x8a6a4a }, {}],
    ['brain', { body: 0xd96a8a, accent: 0xb84a6e, tip: 0xf2c9d4 }, {}],
    ['table', { body: 0xc2a15c, tip: 0xe0a83c, accent: 0x9a7a3f }, {}],
    ['fan', { body: 0xd98a5f, accent: 0xa35f3f, tip: 0xf2cba0 }, {}],
    ['tubesponge', { body: 0xe0a83c, inner: 0x5a3a1a, tip: 0xf7dd9a }, {}],
    ['glowcoral', { body: 0x46357e, tip: 0x7ef0e0, accent: 0x2c2058 }, {}],
    ['anemone', { body: 0xc95f7a, tip: 0xf2b8c6, inner: 0x7a2e4a }, {}],
    ['boulder', { body: 0x6e6252, dark: 0x4a4034, accent: 0xf2e3c6 }, {}],
    ['arch', { body: 0x77685a, dark: 0x55483a, accent: 0xb9c49a }, {}],
    ['dune', { body: 0xd9c08a, dark: 0xb9a06e, accent: 0x8a7355 }, {}],
    ['conch', { body: 0xe6c9a8, dark: 0xc9a06e, accent: 0xd98a5f }, {}],
    ['scallop', { body: 0xe8a87c, dark: 0xc4744f, accent: 0xf5cfa8 }, {}],
    ['starfish', { body: 0xe8836b, accent: 0xf2a65a, dark: 0xb96a44 }, {}],
    ['kelp', { body: 0x3e9a6a, dark: 0x2a6b45, accent: 0x9db45c }, {}],
    ['seagrass', { body: 0x3e9a6a, dark: 0x2a6b45, accent: 0x9db45c }, {}],
    ['broadleaf', { body: 0x3e9a6a, dark: 0x2a6b45, accent: 0x7bc47f }, {}],
    ['tubeworms', { body: 0xf2ede2, dark: 0x3a3f3a, accent: 0xc23b2e }, {}],
    ['glowalgae', { body: 0x2a7a6a, dark: 0x1d4a42, glow: 0x7fe8ff, accent: 0x7fe8ff }, {}],
    ['wreck', { body: 0x66413c, dark: 0x292442, accent: 0xbc6640 }, {}],
    ['whale', { body: 0x8b8d84, dark: 0x354457, bone: 0xffedc2, accent: 0x7ca8b8 }, {}],
    ['vent', { body: 0x3d5675, dark: 0x242046, accent: 0xffc84e }, {}],
    ['anchor', { body: 0x276885, dark: 0x16334b, accent: 0xf29d55 }, {}],
    ['statue', { body: 0x4e9092, dark: 0x1d3855, accent: 0xfd775d }, {}],
  ].map((row: unknown) => {
    // 数组字面量异构（string 与 palette 对象混排）时 TS 无法从值推断元组，显式断言为清单条目三元组
    const [subtype, palette, opts] = row as [string, Record<string, unknown>, Record<string, unknown>];
    const viewElevDeg = ['brain','table','anemone','dune','scallop','tubesponge','whale'].includes(subtype) ? 14
      : ['anchor','statue','wreck'].includes(subtype) ? 7 : 0;
    return { id: 'reef_' + subtype, cat: 'scene', kind: 'reefpart', subtype, palette, opts, viewElevDeg, size: [480, 480] };
  }),
  ...[0, 1, 2].map((variant) => {
    const palettes = [
      { body: 0x6e6252, dark: 0x4a4034, accent: 0xf2e3c6 },
      { body: 0x66605c, dark: 0x47413d, accent: 0xb9c49a },
      { body: 0x33333a, dark: 0x222229, accent: 0xe9d6a4 },
    ];
    return {
      id: 'reef_rock' + variant, cat: 'scene', kind: 'reefpart', subtype: 'rock',
      palette: palettes[variant], opts: { variant }, size: [480, 480],
    };
  }),
  // 礁体共用固定取景。窄桥的投影比礁塔薄，沙沿在模型内单独加厚。
  ...[
    { stone: ['#385479','#52769a','#516484','#436687','#689ca7'], sand: '#fff2c8', moss: '#67998e' },
    { stone: ['#353e68','#545783','#556f99','#47618a','#648598'], sand: '#fff0cb', moss: '#649895' },
    { stone: ['#183e59','#285777','#296379','#375678','#3b6681'], sand: '#b8dace', moss: '#339e9d' },
    { stone: ['#182c48','#234161','#303a64','#353e66','#253860'], sand: '#83c7cc', moss: '#48a79c' },
    { stone: ['#292e55','#2b4661','#334f65','#365979','#335771'], sand: '#d4debd', moss: '#64a28f' },
  ].map((palette, index) => ({
    id: 'reef_shelf_' + index, cat: 'scene', kind: 'reefpart', subtype: 'shelf',
    palette, opts: { seed: 653 + index * 127, ledge: index === 4 },
    size: [640, 360], fixedFrame: true, quantize: 0,
  })),
  ...[
    { stem:'#853655', branch:'#ff7975', tip:'#fff0b9' },
    { stem:'#54427b', branch:'#d88cf3', tip:'#fff4ff' },
    { stem:'#195470', branch:'#2bae99', tip:'#c1f4a2' },
    { stem:'#283f86', branch:'#39cbdc', tip:'#cdfff7' },
  ].map((palette, variant) => ({
    id:'reef_bloom_'+variant, cat:'scene', kind:'reefpart', subtype:'bloom',
    palette, opts:{variant}, size:[180,140], quantize:0,
  })),
  ...[
    {stem:'#303568',branch:'#8367c1',tip:'#e8daff'},
    {stem:'#66285e',branch:'#d3448f',tip:'#ffcccf'},
    {stem:'#11366c',branch:'#2281a5',tip:'#62ffe8'},
  ].map((palette,variant)=>({
    id:'reef_plates_'+variant,cat:'scene',kind:'reefpart',subtype:'plates',palette,opts:{variant},size:[152,100],quantize:0,
  })),
  {id:'reef_buoy',cat:'scene',kind:'reefpart',subtype:'buoy',palette:{},opts:{},size:[168,216],viewElevDeg:10},
  {id:'reef_grotto',cat:'scene',kind:'reefpart',subtype:'grotto',palette:{},opts:{},size:[960,540],fixedFrame:true,quantize:0},
  ...[0,1,2].map(variant => ({
    id: 'reef_ridge_' + variant, cat: 'scene', kind: 'reefpart', subtype: 'ridge',
    palette: {}, opts: { variant }, size: [960, 540], fixedFrame: true, quantize: 0,
  })),
  /* dive slope parts — 潜水斜坡地形独立元素（model/slope.ts 建造、model/slope-parts.ts 分发）：
     远景脊/中景坡面/近景沙面/岩面四件横贯整屏的带状模型，键 scene:reef_slope_*，
     均为 fixedFrame 条目、x∈[-4.8,4.8] 满幅，坡面与 diving.ts 的 terrainY 一一对应。
     背景拼装时按浅/中/深三套色调各取一层，世界层则按坡面裁切近景沙面/岩面平铺；
     每件用 reefBreath 极小呼吸过循环口径，带体本身不摆动以保平铺接缝。 */
  { id: 'reef_slope_far', cat: 'scene', kind: 'reefpart', subtype: 'slopeFar', palette: { body: 0x3a7ca8, dark: 0x2e658a }, opts: { seed: 11 }, size: [2560, 1440], fixedFrame: true },
  { id: 'reef_slope_mid', cat: 'scene', kind: 'reefpart', subtype: 'slopeMid', palette: { body: 0x5d7d8a, dark: 0x4a4034 }, opts: { seed: 23 }, size: [2560, 1440], fixedFrame: true },
  { id: 'reef_slope_surface', cat: 'scene', kind: 'reefpart', subtype: 'slopeSurface', palette: { body: 0xc9a86a, dark: 0xdcc08c, accent: 0x8a7355 }, opts: { seed: 37 }, size: [2560, 1440], fixedFrame: true },
  { id: 'reef_slope_rock', cat: 'scene', kind: 'reefpart', subtype: 'slopeRock', palette: { body: 0x6e6252, dark: 0x4a4034 }, opts: { seed: 53 }, size: [2560, 1440], fixedFrame: true },
  { id: 'reef_slope_terrace', cat: 'scene', kind: 'reefpart', subtype: 'slopeTerrace', palette: { body: 0x5d7d8a, dark: 0x3d4a55, sand: 0xc9a86a }, opts: { seed: 61 }, size: [640, 480] },
  { id: 'reef_slope_foreground', cat: 'scene', kind: 'reefpart', subtype: 'slopeForeground', palette: { body: 0x2c3e4c, dark: 0x1e2c38 }, opts: { seed: 67 }, size: [480, 640] },
  { id: 'reef_slope_column', cat: 'scene', kind: 'reefpart', subtype: 'slopeColumn', palette: { body: 0x4a6172, dark: 0x33454f, sand: 0xc9a86a }, opts: { seed: 71 }, size: [480, 640] },
  /* village parts — 鲛人村独立组件（model/village-parts.ts 分发，形态在 village-buildings/village-lanterns/village-backdrop 三文件）：
     每栋建筑/每盏灯笼/背景/地面/每件道具各一份独立模型，键 scene:village_*（背景 scene:bg_village），glb 落 models/scene/。
     组件原点贴地、正面朝 +Z，村庄场景按世界坐标逐件摆放拼合（拼装表见 src/scripts/features/village/model/config.ts 的场景配置）；
     bg_village 是 fixedFrame 整屏条目（洞窟远景，中央留空给前景建筑），village_ground 是横向条带（石板路横贯全带）；
     house 两版以 seed 定配色/屋顶层数，游戏里交替复用填村落空地。 */
  { id: 'bg_village', cat: 'scene', kind: 'villagepart', subtype: 'backdrop', palette: {}, opts: { seed: 41 }, size: [2560, 1440], fixedFrame: true },
  { id: 'village_ground', cat: 'scene', kind: 'villagepart', subtype: 'ground', palette: {}, opts: { seed: 43 }, size: [2560, 440] },
  { id: 'village_hut_kobura', cat: 'scene', kind: 'villagepart', subtype: 'hut', palette: {}, opts: { variant: 'kobura' }, size: [560, 480] },
  { id: 'village_hut_smith', cat: 'scene', kind: 'villagepart', subtype: 'hut', palette: {}, opts: { variant: 'smith' }, size: [560, 480] },
  { id: 'village_hut_elder', cat: 'scene', kind: 'villagepart', subtype: 'hut', palette: {}, opts: { variant: 'elder' }, size: [500, 480] },
  { id: 'village_hut_house', cat: 'scene', kind: 'villagepart', subtype: 'hut', palette: {}, opts: { variant: 'house', seed: 2 }, size: [560, 480] },
  { id: 'village_hut_house2', cat: 'scene', kind: 'villagepart', subtype: 'hut', palette: {}, opts: { variant: 'house', seed: 5 }, size: [560, 480] },
  { id: 'village_arcade', cat: 'scene', kind: 'villagepart', subtype: 'arcade', palette: {}, opts: {}, size: [660, 540] },
  { id: 'village_gate', cat: 'scene', kind: 'villagepart', subtype: 'gate', palette: {}, opts: {}, size: [560, 560] },
  { id: 'village_sign', cat: 'scene', kind: 'villagepart', subtype: 'sign', palette: {}, opts: {}, size: [520, 400] },
  { id: 'village_lantern_post', cat: 'scene', kind: 'villagepart', subtype: 'lantern', palette: {}, opts: { style: 'post' }, size: [300, 560] },
  { id: 'village_lantern_string', cat: 'scene', kind: 'villagepart', subtype: 'lantern', palette: {}, opts: { style: 'string' }, size: [760, 300] },
  { id: 'village_lantern_stone', cat: 'scene', kind: 'villagepart', subtype: 'lantern', palette: {}, opts: { style: 'stone' }, size: [240, 380] },
  { id: 'village_prop_coral', cat: 'scene', kind: 'villagepart', subtype: 'prop', palette: {}, opts: { kind: 'coral' }, size: [320, 300] },
  { id: 'village_prop_kelp', cat: 'scene', kind: 'villagepart', subtype: 'prop', palette: {}, opts: { kind: 'kelp' }, size: [300, 320] },
  { id: 'village_prop_barrel', cat: 'scene', kind: 'villagepart', subtype: 'prop', palette: {}, opts: { kind: 'barrel' }, size: [220, 300] },
  { id: 'village_prop_crates', cat: 'scene', kind: 'villagepart', subtype: 'prop', palette: {}, opts: { kind: 'crates' }, size: [320, 290] },
  { id: 'village_prop_clam', cat: 'scene', kind: 'villagepart', subtype: 'prop', palette: {}, opts: { kind: 'clam' }, size: [300, 250] },
  { id: 'village_prop_rocks', cat: 'scene', kind: 'villagepart', subtype: 'prop', palette: {}, opts: { kind: 'rocks' }, size: [380, 220] },
  /* hub parts — 据点独立组件（model/hub-parts.ts 分发，形态在 hub-buildings.ts）：
     九栋功能建筑、入口大牌与渡口牌各一份独立模型，键 scene:hub_*，glb 落 models/scene/。
     组件原点贴地、正面朝 +Z，据点场景按世界坐标逐件摆放（拼装表见 hubscene.ts）；
     每栋建筑以 variant 定形制（与据点 BUILDINGS 的 id 一一对应），横牌空白 plank 的
     文字由场景层按 hubSignAnchor 叠加。 */
  { id: 'hub_entrance', cat: 'scene', kind: 'hubpart', subtype: 'entrance', palette: {}, opts: {}, size: [560, 540] },
  { id: 'hub_building_shop', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'shop' }, size: [560, 480] },
  { id: 'hub_building_workshop', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'workshop' }, size: [560, 480] },
  { id: 'hub_building_amulet', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'amulet' }, size: [560, 480] },
  { id: 'hub_building_material', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'material' }, size: [560, 480] },
  { id: 'hub_building_codex', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'codex' }, size: [560, 480] },
  { id: 'hub_building_board', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'board' }, size: [560, 480] },
  { id: 'hub_building_dock', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'dock' }, size: [560, 480] },
  { id: 'hub_building_camera', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'camera' }, size: [560, 480] },
  { id: 'hub_building_farm', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'farm' }, size: [560, 480] },
  { id: 'hub_building_landfarm', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'landfarm' }, size: [560, 480] },
  { id: 'hub_building_arcade', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'arcade' }, size: [560, 480] },
  { id: 'hub_building_restaurant', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'restaurant' }, size: [560, 480] },
  { id: 'hub_building_sleep', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'sleep' }, size: [560, 480] },
  { id: 'hub_building_village', cat: 'scene', kind: 'hubpart', subtype: 'building', palette: {}, opts: { variant: 'village' }, size: [560, 480] },
  { id: 'hub_ferry', cat: 'scene', kind: 'hubpart', subtype: 'ferry', palette: {}, opts: {}, size: [600, 600] },
  /* ui icons（subtype boat/sub 是模型 kind 别名，落盘 id 仍是游戏键名 icon_boat/icon_sub） */
  ...[['tank', 'tank'], ['oxygen', 'oxygen'], ['chest', 'chest'], ['harpoon', 'harpoon'], ['knife', 'knife'], ['camera', 'camera'], ['drone', 'drone'], ['fins', 'fins'], ['light', 'light'], ['star', 'star'], ['heart', 'heart'], ['money', 'money'], ['book', 'book'], ['key', 'key'], ['bubble', 'bubble'], ['mini', 'mini'], ['shop', 'shop'], ['restaurant', 'restaurant'], ['boat', 'boatIcon'], ['crop', 'crop'], ['material', 'material'], ['amulet', 'amulet'], ['timer', 'timer'], ['boss', 'boss'], ['debt', 'debt'], ['sub', 'sub']].map(([asset, subtype]) => ({
    id: 'icon_' + asset, cat: 'ui', kind: 'icon', subtype,
    palette: { main: 0x7fb3d5, acc: 0xf7b733 }, opts: {}, size: [320, 320], frames: 1, assetId: asset,
  })),
  ...['nigiri', 'maki', 'sashimi', 'deluxe'].map((subtype) => ({
    id: 'sushi_' + subtype, cat: 'ui', kind: 'sushi', subtype,
    palette: { fish: { nigiri: 0xff6544, maki: 0xff785b, sashimi: 0xff8840, deluxe: 0xff7954 }[subtype] },
    opts: {}, size: [576, 288], frames: 1,
    viewElevDeg: 26, // 餐品展示俯视：盘面/切面朝观众才认得出（2D 挤压救不了 3D 侧壁），经 specFor 透传到模型规格
  })),
  ...['kelp', 'kelp2', 'seagrape', 'coral'].map((subtype) => ({
    id: 'crop_' + subtype, cat: 'ui', kind: 'crop', subtype,
    palette: { leaf: { kelp: 0x5da65a, kelp2: 0x7bc47f, seagrape: 0x8fd18a, coral: 0xe8836b }[subtype] },
    opts: {}, size: [320, 320], frames: 1,
  })),
  { id: 'icon_rocket', cat: 'ui', kind: 'icon', subtype: 'rocket', palette: { main: 0xe8836b, acc: 0xf7f3e8 }, opts: {}, size: [320, 320], frames: 1 },
  /* guns */
  ...[['rifle'], ['shotgun'], ['sniper'], ['netgun'], ['sleepdart'], ['grenade']].map(([subtype]) => ({
    id: 'icon_' + subtype, cat: 'ui', kind: 'icon', subtype: 'gun', gunSubtype: subtype,
    palette: { variant: subtype, main: 0x3d4a5c }, opts: {}, size: [320, 320], frames: 1,
  })),
];

const SIZE = {
  fish: [360, 216],
  scene: [1280, 720],
};
const FRAMES_DEFAULT = 8;

/* 像素化口径（2026-12-11 改为运行时控制）：离线不再导出序列帧 PNG，
 * 游戏内由用户右上角设置控制像素块边长（正数逻辑像素，支持小数，范围见 create-runtime 的 normalizePixelSize），
 * Model3D 先按目标矩形直渲染模型位图，main.js 的 Game.drawPixelated 再把
 * 位图抽到粒度网格放大，潜水背景/海底条带/小船同样生效。默认粒度 2。
 * 量化 quantize 仍在运行时渲染侧做（按 studio.ts 的类别默认值或模型指定档数），只压色阶。
 * 本驱动只刷新 GLB 与 rendered.json 的并集包围盒，不写 src/assets/。 */
const CELL_PX = { fish: 1, chars: 1, scene: 1, ui: 1 }; // 运行时像素化，离线不再出图

export function specFor(entry) { // 导出供 loop_check 复用同一规格拼装口径，渲染入口不变
  const size = entry.size || SIZE[entry.cat] || [480, 288];
  const spec: any = {
    id: entry.id, cat: entry.cat, kind: entry.kind, subtype: entry.subtype,
    subtitle: entry.subtitle,
    gunSubtype: entry.gunSubtype,
    fixedFrame: !!entry.fixedFrame,
    cellPx: entry.cellPx ?? CELL_PX[entry.cat] ?? 4,
    quantize: entry.quantize ?? COLOR_STEPS[entry.cat] ?? COLOR_STEPS.ui,
    palette: entry.palette || {}, opts: entry.opts || {}, anims: entry.anims || undefined,
    viewElevDeg: entry.viewElevDeg,
    viewCenterUp: entry.viewCenterUp, // 固定相机俯拍竖轴中心（餐厅全景专用，见清单条目注；其余模型不写即 0）
    preview: { width: size[0], height: size[1] },
  };
  // 牌面锚点随规格透传：农场三块牌的文字定位只认这一份模型坐标，
  // 运行时渲染层负责按取景换算到画布像素，场景层不再手写分数。
  if (entry.kind === 'farm' && entry.subtype === 'tank') spec.anchors = { tankNameplate: FARM_ANCHORS.tankNameplate, tankGlass: FARM_ANCHORS.tankGlass };
  else if (entry.kind === 'farm' && entry.subtype === 'bed') spec.anchors = { bedNameplate: FARM_ANCHORS.bedNameplate, bedSoil: FARM_ANCHORS.bedSoil };
  else if (entry.kind === 'farm' && ['hills', 'ground', 'fence'].includes(entry.subtype)) spec.anchors = { tile: FARM_ANCHORS.tile };
  else if (entry.kind === 'farm' && entry.subtype === 'sign') spec.anchors = { signBoard: FARM_ANCHORS.signBoard };
  else if (entry.kind === 'hubpart' && entry.subtype === 'building') spec.anchors = { sign: hubSignAnchor(String(entry.opts?.variant)) };
  else if (entry.kind === 'hubpart' && entry.subtype === 'entrance') spec.anchors = { sign: { x: 0, y: 1.05, w: 1.48, h: 0.34 } }; // 入口大牌横牌中心与牌宽（hub-buildings.ts buildHubEntrance 的 bigPlank 位置），场景层据此落字
  else if (entry.kind === 'hubpart' && entry.subtype === 'ferry') spec.anchors = { sign: { x: 0, y: 1.43, w: 0.5, h: 0.36 } }; // 渡口牌牌心 1.71-0.28 与牌面宽高（buildHubFerrySign 的 ferryPlank），牌面窄，字号由场景层按牌宽再缩
  return spec;
}

function assetName(entry) {
  // 游戏键: <cat>:<name>；icon 特殊命名保持与旧约定一致
  return entry.id;
}

async function main() {
  const args = process.argv.slice(2);
  const selftest = args.includes('--selftest');
  const all = args.includes('--all');
  const onlyIdx = args.indexOf('--only');
  const only = onlyIdx >= 0 ? String(args[onlyIdx + 1] || '').split(',').map((s) => s.trim()).filter(Boolean) : null;
  const framesIdx = args.indexOf('--frames');
  const framesOverride = framesIdx >= 0 ? Math.max(1, Number(args[framesIdx + 1]) || 8) : null;

  let list = MANIFEST.slice();
  if (selftest) list = list.filter((e) => ['sardine', 'clownfish', 'dave_diving', 'boat', 'icon_tank'].includes(e.id));
  else if (only) list = list.filter((e) => only.includes(e.id));
  else if (!all) list = list.filter((e) => ['sardine'].includes(e.id));

  // 渲染页脚本是 TypeScript，浏览器不能直接执行，所以启动前先用 esbuild
  // 打包成 render-page.bundle.js；bundle 是可再生中间产物，不进仓库。
  const { build } = await import('esbuild');
  await build({
    entryPoints: [path.join(HERE, 'render-page.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2020',
    outfile: path.join(HERE, 'render-page.bundle.js'),
  });

  const s = await launchSession({ profile: '/tmp/dave-render3d', label: 'render3d' });
  try {
    await s.navigate(PAGE);
    await s.ready("window.__render3d && window.__render3d.ready === true", 30000, '渲染页就绪');
    const bootErr = await s.ev(`(document.getElementById('status')||{}).textContent`);
    if (bootErr && String(bootErr).indexOf('ready') !== 0) console.log('page status:', bootErr);
    if (s.errors && s.errors.length) console.log('page errors:', s.errors.slice(0, 5).join(' | '));
    const outList: any[] = [];
    for (const entry of list) {
      const size = entry.size || SIZE[entry.cat] || [480, 288];
      const [w, h] = size;
      const spec = specFor(entry);
      if (entry.kind === 'icon' && entry.gunSubtype) { spec.subtype = 'gun'; spec.palette = { variant: entry.gunSubtype, main: 0x3d4a5c }; }
      const loop = loopSpecFor(spec); // 清单条目的 frames 字段自此仅作历史标注，帧数只认 loopSpec
      const frames = framesOverride || loop.frames;
      // 导出与动画校验共用同一棵模型树。大场景逐帧检查，避免拼接超出浏览器上限的长图。
      const exp = await s.evStrict(`window.__render3d.exportModel(${JSON.stringify(spec)}, {width:${w},height:${h},frames:${frames}})`);
      const union = exp.union;
      const name = assetName(entry);
      const glbRel = path.join('models', entry.cat, name + '.glb');
      fs.mkdirSync(path.dirname(path.join(ROOT, glbRel)), { recursive: true });
      const glbB64 = String(exp.glb || '').split(',')[1] || '';
      if (!glbB64) throw new Error('模型导出为空 ' + entry.id);
      fs.writeFileSync(path.join(ROOT, glbRel), Buffer.from(glbB64, 'base64'));
      outList.push({ id: entry.id, cat: entry.cat, frames, fps: loop.fps, clip: loop.clip, duration: frames / loop.fps, fixedFrame: !!entry.fixedFrame, size: [w, h], union, glb: glbRel });
      console.log('rendered', entry.id, frames + 'f', w + 'x' + h);
    }
    const manifestOut = path.join(HERE, 'rendered.json');
    // 局部导出保留其他条目，全量导出同步清理已移除的组件记录。
    let merged: any[] = outList;
    if (list.length !== MANIFEST.length) try {
      const prev = JSON.parse(fs.readFileSync(manifestOut, 'utf8'));
      const byId = new Map<string, any>((prev.items || []).map((it: any) => [it.id, it]));
      for (const it of outList) byId.set(it.id, it);
      const order = new Map<string, number>(MANIFEST.map((e: any, i: number) => [e.id, i]));
      merged = [...byId.values()].sort((a: any, b: any) => ((order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9)));
    } catch { merged = outList; }
    fs.writeFileSync(manifestOut, JSON.stringify({ generated: new Date().toISOString(), fps: 12, items: merged }, null, 2));
    console.log('RENDER3D DONE', outList.length, 'assets（清单合并后', merged.length, '条）');
  } finally {
    await s.close();
  }
}

// 主入口守卫：被 loop_check 等脚本 import 借清单时不触发渲染（import.meta.url 与 argv[1] 比对）
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error('FAIL', e && e.stack || e); process.exitCode = 1; });
}
