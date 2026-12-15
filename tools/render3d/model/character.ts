/**
 * 四种视角共用同一份 CharacterProfile，避免换装或转身时头身比例、肤色和发色漂移。
 * 正面朝 +Z，侧面绕 Y 转到 -X。发际线沿头部轮廓采样，戴帽或面镜时让出空间，
 * 保留可见的鬓发和后发。不同状态的服装和姿态由各自的建造器处理。
 * 角色档案见 docs/CustomDesign/character-redesign-2026-12-11.md。
 */
import * as THREE from 'three';
import { mat, mesh, blob, fin, taperedTube, limbSegment } from './base.ts';

export { limbSegment };

/* ---------- 颜色小工具（四文件原有四份拷贝收敛到这里） ---------- */
export function darkenHex(hex: any, factor = 0.7): number {
  const c = new THREE.Color(hex);
  c.multiplyScalar(factor);
  return c.getHex();
}
export function lightenHex(hex: any, t = 0.3): number {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(0xffffff), t);
  return c.getHex();
}
export function mixHex(a: any, b: any, t: number): number {
  return new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
}
/** 亮度加权（与旧 diver 同口径）：判浅色布用深接缝、深色布用浅接缝。 */
export function luminanceOf(hex: any): number {
  const c = new THREE.Color(hex);
  return c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
}
/** 两点间按 t 插值（袖口、裤脚等分段点位共用）。 */
export function lerp3(a: number[], b: number[], t: number): number[] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
/** 两端收尖的弧线细管：眉、嘴、发丝、帽缝共用，半径沿弧呈正弦收放。 */
export function taperedArc(points: any[], r: number, material: THREE.Material, segs = 20, radial = 8) {
  return taperedTube(points, (t) => Math.max(0.002, r * (0.35 + 0.65 * Math.sin(Math.PI * t))), material, segs, radial);
}

/* ---------- 体型档案 ----------
 * 字段口径：headW/headH/headD 为头部三向倍率（乘到基型半径 0.20 与高 0.48 上）；
 * jawW 只作用于下颌段环、cheekW 只作用于脸颊段环；torsoW/torsoD 为躯干胶囊
 * 横向与前后倍率；belly 为腹前凸出量（模型单位，侧面朝 -X、正面朝 +Z）；
 * legScale 拉长或缩短腿段（与躯干竖直段共同决定高矮档，整组缩放会被取景
 * 归一化掉，所以高矮必须靠比例而不是组缩放）。 */
export interface CharacterProfile {
  name: string;
  label: string;
  skin: number;
  hair: number;
  headW: number;
  headH: number;
  headD: number;
  jawW: number;
  cheekW: number;
  eyeDX: number;
  eyeSize: number;
  noseSize: number;
  earSize: number;
  browThick: number;
  doubleChin: number; // 0 无，1 最明显（戴夫、 Duff）
  shoulderX: number;
  torsoR: number;
  torsoLen: number;
  torsoW: number;
  torsoD: number;
  belly: number;
  bellyDrop: number; // 腹前凸出量与凸出中心沿躯干轴的下移量
  hipX: number;
  thighR: number;
  calfR: number;
  upperArmR: number;
  forearmR: number;
  legScale: number;
  armScale: number;
  neckR: number;
  face: string;
  facialHair: string;
  hairStyle: string;
  hairBulk?: number; // 长发壳体放大倍率（缺省 1；艾拉用大蓬长发与顾客乙拉开轮廓）
}

const BASE: CharacterProfile = {
  name: 'generic',
  label: '通用',
  skin: 0xf2c49b,
  hair: 0x2a211c,
  headW: 1,
  headH: 1,
  headD: 1,
  jawW: 1,
  cheekW: 1,
  eyeDX: 0.082,
  eyeSize: 1,
  noseSize: 1,
  earSize: 1,
  browThick: 1,
  doubleChin: 0,
  shoulderX: 0.27,
  torsoR: 0.24,
  torsoLen: 0.42,
  torsoW: 1.08,
  torsoD: 0.82,
  belly: 0.02,
  bellyDrop: 0.05,
  hipX: 0.11,
  thighR: 0.095,
  calfR: 0.07,
  upperArmR: 0.072,
  forearmR: 0.058,
  legScale: 1,
  armScale: 1,
  neckR: 0.09,
  face: 'normal',
  facialHair: 'none',
  hairStyle: 'short',
};

export const PROFILES: Record<string, CharacterProfile> = {
  /* 戴夫：矮壮圆胖、圆脸宽下颌双下巴、嘴周山羊胡；深蓝潜水服状态下
   * 肚子必须靠躯干本身的腹前凸出读出来，不能靠衣服画线。 */
  dave: {
    ...BASE,
    name: 'dave',
    label: '戴夫',
    skin: 0xf2c49b,
    hair: 0x211d1a,
    headW: 1.05,
    headH: 1.0,
    headD: 1.0,
    jawW: 1.1,
    cheekW: 1.08,
    eyeDX: 0.085,
    eyeSize: 1.08,
    doubleChin: 0.55,
    browThick: 1.15,
    shoulderX: 0.27,
    torsoR: 0.26,
    torsoLen: 0.46,
    torsoW: 1.12,
    torsoD: 0.88,
    belly: 0.075,
    bellyDrop: 0.06,
    hipX: 0.115,
    thighR: 0.105,
    calfR: 0.078,
    upperArmR: 0.085,
    forearmR: 0.065,
    face: 'bright',
    facialHair: 'goatee',
    hairStyle: 'short',
  },
  /* 可布拉 Cobra：白发整头色块是第一识别点；中等偏壮、宽下巴；不再戴厨师帽。 */
  kobura: {
    ...BASE,
    name: 'kobura',
    label: '可布拉',
    skin: 0xf2c49b,
    hair: 0xe9e9e9,
    headW: 1.0,
    headH: 1.0,
    jawW: 1.12,
    cheekW: 1.0,
    shoulderX: 0.285,
    torsoR: 0.25,
    torsoW: 1.18,
    belly: 0.03,
    hipX: 0.12,
    thighR: 0.098,
    upperArmR: 0.076,
    face: 'bright',
    facialHair: 'none',
    hairStyle: 'short',
  },
  /* 艾拉（项目原创店员）：瘦削窄肩小脸、棕长发垂至胸前、红棕布围裙。 */
  ella: {
    ...BASE,
    name: 'ella',
    label: '艾拉',
    skin: 0xfbe8d0,
    hair: 0x7a4a2a,
    headW: 0.94,
    headH: 1.04,
    headD: 0.94,
    jawW: 0.82,
    cheekW: 0.92,
    eyeDX: 0.075,
    eyeSize: 1.12,
    noseSize: 0.85,
    shoulderX: 0.232,
    torsoR: 0.212,
    torsoLen: 0.44,
    torsoW: 0.95,
    torsoD: 0.78,
    belly: 0.008,
    hipX: 0.093,
    thighR: 0.079,
    calfR: 0.059,
    upperArmR: 0.059,
    forearmR: 0.049,
    legScale: 0.97,
    face: 'bright',
    facialHair: 'none',
    hairStyle: 'long',
    hairBulk: 1.25,
  },
  /* 催债人（项目原创、原作查无）：高个宽肩窄腰长方脸、黑西装加墨镜。 */
  collector: {
    ...BASE,
    name: 'collector',
    label: '催债人',
    skin: 0xe8c39a,
    hair: 0x1c1c22,
    headW: 0.92,
    headH: 1.1,
    headD: 0.96,
    jawW: 0.86,
    cheekW: 0.9,
    eyeDX: 0.078,
    eyeSize: 0.95,
    noseSize: 1.05,
    shoulderX: 0.3,
    torsoR: 0.24,
    torsoLen: 0.48,
    torsoW: 1.22,
    torsoD: 0.84,
    belly: 0.004,
    hipX: 0.112,
    thighR: 0.094,
    calfR: 0.07,
    upperArmR: 0.075,
    forearmR: 0.06,
    legScale: 1.07,
    face: 'stern',
    facialHair: 'none',
    hairStyle: 'slick',
  },
  /* 村庄铁匠（原作 Duwa 功能位）：偏瘦带病气、黑发、灰绿工装加皮围裙。 */
  smith: {
    ...BASE,
    name: 'smith',
    label: '铁匠',
    skin: 0xd9b48f,
    hair: 0x2a2320,
    headW: 0.96,
    headH: 1.02,
    headD: 0.95,
    jawW: 0.9,
    cheekW: 0.92,
    shoulderX: 0.25,
    torsoR: 0.23,
    torsoW: 1.05,
    belly: 0.015,
    hipX: 0.104,
    thighR: 0.085,
    calfR: 0.064,
    upperArmR: 0.065,
    forearmR: 0.054,
    face: 'tired',
    facialHair: 'beardShort',
    hairStyle: 'short',
  },
  /* 长老（项目自研原型，取高龄瘦长白须紫袍一支）：白须垂胸、手杖竖线。 */
  elder: {
    ...BASE,
    name: 'elder',
    label: '长老',
    skin: 0xeac9a2,
    hair: 0xdfe6ef,
    headW: 0.94,
    headH: 1.1,
    headD: 0.95,
    jawW: 0.86,
    cheekW: 0.88,
    eyeDX: 0.08,
    eyeSize: 0.95,
    noseSize: 1.1,
    shoulderX: 0.242,
    torsoR: 0.222,
    torsoLen: 0.48,
    torsoW: 1.0,
    torsoD: 0.78,
    belly: 0.0,
    hipX: 0.098,
    thighR: 0.08,
    calfR: 0.06,
    upperArmR: 0.06,
    forearmR: 0.05,
    legScale: 1.02,
    face: 'stern',
    facialHair: 'beardLong',
    hairStyle: 'bald',
  },
  /* 顾客甲：中年女性上班族，发髻、珊瑚上衣、疲惫表情，体型居中。 */
  customer_a: {
    ...BASE,
    name: 'customer_a',
    label: '顾客甲',
    skin: 0xf7d9b0,
    hair: 0x6b4a2f,
    headW: 0.98,
    headH: 1.0,
    jawW: 0.95,
    cheekW: 1.0,
    shoulderX: 0.252,
    torsoR: 0.238,
    torsoW: 1.05,
    belly: 0.035,
    hipX: 0.108,
    thighR: 0.094,
    calfR: 0.07,
    upperArmR: 0.07,
    forearmR: 0.057,
    legScale: 0.98,
    face: 'tired',
    facialHair: 'none',
    hairStyle: 'bun',
  },
  /* 顾客乙：年轻女性游客，最瘦一档，发髻黑发配浅蓝上衣；发髻替代长发，
   * 与艾拉的大蓬长发拉开正面轮廓（档案层差异，清单显式 hairStyle 仍可覆盖）。 */
  customer_b: {
    ...BASE,
    name: 'customer_b',
    label: '顾客乙',
    skin: 0xfbe8d0,
    hair: 0x2a2f38,
    headW: 0.94,
    headH: 1.03,
    headD: 0.94,
    jawW: 0.85,
    cheekW: 0.94,
    eyeDX: 0.076,
    eyeSize: 1.08,
    noseSize: 0.88,
    shoulderX: 0.23,
    torsoR: 0.21,
    torsoLen: 0.44,
    torsoW: 0.92,
    torsoD: 0.78,
    belly: 0.008,
    hipX: 0.092,
    thighR: 0.077,
    calfR: 0.058,
    upperArmR: 0.057,
    forearmR: 0.048,
    legScale: 0.98,
    face: 'bright',
    facialHair: 'none',
    hairStyle: 'bun',
  },
  /* 顾客丙：豪爽大叔，最宽一档，红棒球帽、绿外衣、粗眉。 */
  customer_c: {
    ...BASE,
    name: 'customer_c',
    label: '顾客丙',
    skin: 0xe8b07d,
    hair: 0xd9c26a,
    headW: 1.04,
    headH: 0.98,
    jawW: 1.08,
    cheekW: 1.05,
    eyeDX: 0.086,
    eyeSize: 1.0,
    browThick: 1.3,
    shoulderX: 0.285,
    torsoR: 0.26,
    torsoW: 1.22,
    torsoD: 0.9,
    belly: 0.06,
    hipX: 0.118,
    thighR: 0.104,
    calfR: 0.079,
    upperArmR: 0.082,
    forearmR: 0.064,
    legScale: 0.97,
    face: 'gruff',
    facialHair: 'none',
    hairStyle: 'cap',
  },
  /* 班乔 Bancho（原作主厨，新增）：深肤色、墨镜、金边、白高厨师帽、
   * 宽厚躯干，是全场最不能与戴夫厨师装混淆的剪影。 */
  bancho: {
    ...BASE,
    name: 'bancho',
    label: '班乔',
    skin: 0x6e4530,
    hair: 0x1a1a1a,
    headW: 1.02,
    headH: 1.0,
    headD: 0.98,
    jawW: 1.05,
    cheekW: 1.02,
    eyeDX: 0.084,
    browThick: 1.1,
    shoulderX: 0.3,
    torsoR: 0.27,
    torsoLen: 0.46,
    torsoW: 1.25,
    torsoD: 0.92,
    belly: 0.055,
    hipX: 0.124,
    thighR: 0.11,
    calfR: 0.083,
    upperArmR: 0.088,
    forearmR: 0.068,
    legScale: 0.99,
    face: 'bright',
    facialHair: 'none',
    hairStyle: 'none',
  },
  /* 达飞 Duff（原作人类武器商，新增）：金发肥宅，全场最大肚子与最圆的脸，
   * 无胡须无围裙。 */
  duff: {
    ...BASE,
    name: 'duff',
    label: '达飞',
    skin: 0xf6cf9f,
    hair: 0xe3c878,
    headW: 1.12,
    headH: 0.96,
    headD: 1.04,
    jawW: 1.18,
    cheekW: 1.15,
    eyeDX: 0.088,
    eyeSize: 1.05,
    doubleChin: 1.0,
    shoulderX: 0.29,
    torsoR: 0.28,
    torsoLen: 0.44,
    torsoW: 1.3,
    torsoD: 0.98,
    belly: 0.1,
    bellyDrop: 0.07,
    hipX: 0.13,
    thighR: 0.12,
    calfR: 0.09,
    upperArmR: 0.095,
    forearmR: 0.072,
    legScale: 0.96,
    face: 'bright',
    facialHair: 'none',
    hairStyle: 'short',
  },
};

/** 由 palette/opts 解析最终档案：opts.profile 指定人选，opts.body 可逐字段覆写，
 * palette 里给出的 skin/hair/general 色键优先（MANIFEST 仍然是配色的事实来源），
 * 未给出的回落到档案色。注意不要再出现「构建器默认值一套、清单覆盖另一套」的双真理。 */
export function resolveProfile(palette: any = {}, opts: any = {}, fallback = 'dave'): CharacterProfile {
  const key = opts && typeof opts.profile === 'string' && PROFILES[opts.profile] ? opts.profile : fallback;
  const prof: CharacterProfile = { ...(PROFILES[key] || PROFILES.dave) };
  if (opts && opts.body && typeof opts.body === 'object') Object.assign(prof, opts.body);
  if (palette) {
    if (palette.skin != null) prof.skin = palette.skin;
    if (palette.hair != null) prof.hair = palette.hair;
  }
  if (opts && typeof opts.face === 'string') prof.face = opts.face;
  if (opts && typeof opts.facialHair === 'string') prof.facialHair = opts.facialHair;
  if (opts && typeof opts.hairStyle === 'string') prof.hairStyle = opts.hairStyle;
  return prof;
}

/* ---------- 表情档（在档案脸型底子上只调眼眉嘴，不换一张脸） ----------
 * 数值比旧档明显放大一档：旧档眼宽仅在 0.037–0.039 间漂移，眉管细到小图
 * 只剩锯齿；重设计后眉嘴管径放大到 0.011–0.017，在 64px 人物上仍读得出
 * 眉形与嘴角。虹膜改用扁平，深埋进眼白，不再凸出头面。 */
const FACE_PRESETS: Record<string, any> = {
  normal: {
    eyeScale: 1.0,
    eyeSquash: 1.0,
    lidCover: 0.0,
    underEye: 0.0,
    browY: 0.062,
    browTiltInner: -0.004,
    browTiltOuter: -0.008,
    browArc: 0.012,
    mouthW: 0.052,
    mouthCorner: 0.013,
    mouthMid: 0.0,
    mouthR: 0.0105,
    mouthOpen: 0,
    blush: 0,
    frown: 0,
  },
  dave: {
    eyeScale: 1.02,
    eyeSquash: 0.92,
    lidCover: 0.08,
    underEye: 0.5,
    browY: 0.06,
    browTiltInner: -0.002,
    browTiltOuter: -0.01,
    browArc: 0.008,
    mouthW: 0.055,
    mouthCorner: 0.016,
    mouthMid: -0.004,
    mouthR: 0.0105,
    mouthOpen: 0.7,
    blush: 0,
    frown: 0,
  },
  tired: {
    eyeScale: 1.0,
    eyeSquash: 0.72,
    lidCover: 0.55,
    underEye: 1.0,
    browY: 0.056,
    browTiltInner: -0.008,
    browTiltOuter: -0.014,
    browArc: 0.004,
    mouthW: 0.046,
    mouthCorner: -0.009,
    mouthMid: 0.004,
    mouthR: 0.0095,
    mouthOpen: 0,
    blush: 0,
    frown: 0,
  },
  bright: {
    eyeScale: 1.04,
    eyeSquash: 1.18,
    lidCover: 0.0,
    underEye: 0.0,
    browY: 0.068,
    browTiltInner: 0.003,
    browTiltOuter: 0.005,
    browArc: 0.018,
    mouthW: 0.064,
    mouthCorner: 0.02,
    mouthMid: -0.006,
    mouthR: 0.011,
    mouthOpen: 1,
    blush: 1,
    frown: 0,
  },
  gruff: {
    eyeScale: 1.0,
    eyeSquash: 0.78,
    lidCover: 0.35,
    underEye: 0.35,
    browY: 0.052,
    browTiltInner: -0.018,
    browTiltOuter: 0.013,
    browArc: 0.004,
    mouthW: 0.052,
    mouthCorner: -0.009,
    mouthMid: 0.007,
    mouthR: 0.012,
    mouthOpen: 0,
    blush: 0,
    frown: 0.6,
  },
  stern: {
    eyeScale: 1.0,
    eyeSquash: 0.86,
    lidCover: 0.15,
    underEye: 0.5,
    browY: 0.058,
    browTiltInner: -0.011,
    browTiltOuter: -0.004,
    browArc: 0.006,
    mouthW: 0.048,
    mouthCorner: -0.002,
    mouthMid: 0.002,
    mouthR: 0.0105,
    mouthOpen: 0,
    blush: 0,
    frown: 1,
  },
};
export function facePreset(name: string) {
  return FACE_PRESETS[name] || FACE_PRESETS.normal;
}

/* ---------- 头部：同一份剖面，front/side 只差整体朝向 ----------
 * 剖面为 [半径, 高度] 环列（基型半径最大 0.20、高约 -0.235..0.245）；
 * jawW 按高度从下颌段平滑混入、cheekW 只作用于脸颊段环，
 * 这样每个角色的正面下颌宽窄与侧面下巴前突由同一组数值决定。 */
export function headProfilePoints(profile: CharacterProfile): [number, number][] {
  const rings: [number, number][] = [
    [0.012, -0.235],
    [0.085, -0.225],
    [0.15, -0.19],
    [0.185, -0.12],
    [0.198, -0.03],
    [0.195, 0.07],
    [0.175, 0.145],
    [0.135, 0.205],
    [0.075, 0.238],
    [0.012, 0.248],
  ];
  return rings.map(([r, y]) => {
    const jawT = THREE.MathUtils.clamp((y + 0.225) / 0.2, 0, 1); // 0 在下巴尖，1 在脸颊以上
    const jawF = profile.jawW + (1 - profile.jawW) * jawT;
    const cheekBand = Math.exp(-Math.pow((y + 0.02) / 0.09, 2)); // 脸颊段高斯包络
    const cheekF = 1 + (profile.cheekW - 1) * cheekBand;
    return [r * jawF * cheekF, y];
  });
}

export interface HeadBuildOpts {
  skinMat?: THREE.Material;
  hairMat?: THREE.Material;
  face?: string;
  facialHair?: string;
  hairStyle?: string;
  hat?: string; // cap | straw | chefTall | chefLow | none
  hatMat?: THREE.Material;
  mask?: string; // wear | up | none（戴夫潜水面镜）
  maskFrameMat?: THREE.Material;
  maskLensMat?: THREE.Material;
  maskStrapMat?: THREE.Material;
  sunglasses?: boolean;
  sunglassesMat?: THREE.Material;
  glasses?: boolean;
  underHairMat?: THREE.Material; // 发盖内层（不给则与发色同材质）
}

/**
 * 建一颗头（原点在头中心，+Z 为脸朝向，+Y 为头顶）。
 * 正面人物直接用；侧面人物把返回组 rotation.y=-Math.PI/2，
 * 则脸朝 -X（屏幕左）、原左侧脸颊朝向相机，与旧侧面模型的约定一致，
 * 且五官、胡须、面镜、帽子随之一起转，不会脱位。
 */
export function buildHeadGroup(profile: CharacterProfile, o: HeadBuildOpts = {}): THREE.Group {
  const g = new THREE.Group();
  const skinHex = profile.skin;
  const skinM = o.skinMat || mat(skinHex, 0.6);
  const hairHex = profile.hair;
  const hairM = o.hairMat || mat(hairHex, 0.75);
  const face = facePreset(o.face || profile.face);
  const hw = profile.headW,
    hh = profile.headH,
    hd = profile.headD;

  /* 头壳 */
  const pts = headProfilePoints(profile).map(([r, y]) => new THREE.Vector2(Math.max(0.004, r), y));
  const head = mesh(new THREE.LatheGeometry(pts, 40), skinM);
  head.scale.set(hw, hh, hd);
  g.add(head);

  /* 双下巴：下巴下方一颗扁椭球（戴夫/Duff 档案 doubleChin>0 才加） */
  if (profile.doubleChin > 0) {
    const dc = blob(
      0.125 * hw * (0.7 + 0.3 * profile.doubleChin),
      0.052 * hh,
      0.105 * hd,
      mat(mixHex(skinHex, 0xd98a63, 0.18), 0.65),
      0,
      -0.205 * hh,
      0.055 * hd,
    );
    dc.rotation.x = 0.35;
    g.add(dc);
  }
  /* 颈柱：填住头底与躯干领口之间的缝（各旧骨架同口径） */
  g.add(blob(profile.neckR, 0.1 * hh, profile.neckR * 0.95, skinM, 0, -0.235 * hh, 0));

  /* 表面深度估算：眼位处头壳半径约 0.195（剖面在 y≈-0.03 处最大），
   * 特征一律埋进表面只露半截，五官不再凸成球。 */
  const eyeY = 0.03 * hh;
  const surfAt = (x: number, yNorm: number) => {
    // yNorm 为剖面环高（-0.23..0.25）；返回该高度环半径
    const pts2 = headProfilePoints(profile);
    let r = 0.19;
    for (let i = 0; i < pts2.length - 1; i++) {
      const [r0, y0] = pts2[i],
        [r1, y1] = pts2[i + 1];
      if (yNorm >= y0 && yNorm <= y1) {
        r = r0 + (r1 - r0) * ((yNorm - y0) / Math.max(1e-6, y1 - y0));
        break;
      }
    }
    const rx = r * hw;
    const kx = THREE.MathUtils.clamp(Math.abs(x) / Math.max(0.001, rx), 0, 0.96);
    return Math.max(0.02, r * hd * Math.sqrt(Math.max(0.02, 1 - kx * kx)));
  };

  // 眼窝按头部法线旋转，正面能看到整颗瞳仁，转到侧面还能看到眼白和眼睑。
  const irisM = mat(0x25213b, 0.37),
    whiteM = mat(0xfff3e1, 0.42);
  const glint = mat(0xfffeee, 0.28, { emissive: 0xc6e5ff, emissiveIntensity: 0.32 });
  const browM = mat(darkenHex(hairHex, 0.74), 0.7);
  const eyeRx = 0.049 * profile.eyeSize * hw * face.eyeScale;
  const eyeRy = 0.052 * profile.eyeSize * hh * face.eyeSquash;
  for (const s of [-1, 1]) {
    const ex = s * profile.eyeDX * hw,
      ez = surfAt(ex, 0.03);
    const eye = new THREE.Group();
    eye.position.set(ex, eyeY - 0.014 * hh, ez + 0.002);
    eye.rotation.y = s * 0.348;
    g.add(eye);
    if (!o.sunglasses) {
      eye.add(blob(eyeRx, eyeRy, 0.019 * hd, whiteM));
      eye.add(blob(0.749 * eyeRx, 0.82 * eyeRy, 0.019 * hd, irisM, -s * 0.002, 0, 0.009 * hd));
      eye.add(blob(0.211 * eyeRx, 0.188 * eyeRy, 0.005, glint, -0.187 * eyeRx, 0.273 * eyeRy, 0.026 * hd));
      if (face.lidCover) {
        eye.add(blob(eyeRx, eyeRy * face.lidCover, 0.023 * hd, skinM, 0, eyeRy * 0.89, 0.003 * hd));
        eye.add(
          taperedArc(
            [
              [-eyeRx, 0.625 * eyeRy, 0],
              [0, 0.55 * eyeRy, 0.022],
              [eyeRx, 0.53 * eyeRy, 0],
            ],
            0.005,
            browM,
            11,
            6,
          ),
        );
      }
      if (face.underEye > 0.5) {
        eye.add(
          taperedArc(
            [
              [-eyeRx * 0.64, -eyeRy, 0],
              [0, -eyeRy * 1.2, 0.009],
              [eyeRx * 0.64, -eyeRy, 0],
            ],
            0.005,
            mat(mixHex(skinHex, 0x95452b, 0.46)),
            10,
            6,
          ),
        );
      }
    }
    const by = (face.browY + 0.015) * hh + eyeRy * 0.45;
    const path = [
      [-s * 0.045, face.browTiltInner],
      [0, face.browArc],
      [s * 0.048, face.browTiltOuter],
    ].map(([dx, dy]) => {
      const x = ex + dx * hw,
        y = by + dy * hh;
      return [x, y, surfAt(x, y / hh) + 0.005];
    });
    g.add(taperedArc(path, 0.0115 * profile.browThick, browM, 14, 8));
    if (face.blush || face.mouthCorner > 0) {
      const blush = blob(
        0.039 * hw,
        0.02 * hh,
        0.008 * hd,
        mat(mixHex(skinHex, 0xff7357, 0.67), 0.63),
        s * 0.13 * hw,
        -0.059 * hh,
        surfAt(s * 0.13 * hw, -0.059) + 0.001,
      );
      blush.rotation.y = s * 0.69;
      g.add(blush);
    }
  }
  if (face.frown > 0) {
    // 眉间纹：两道短竖弧，只在 stern/gruff 出现
    for (const s of [-1, 1]) {
      g.add(
        taperedArc(
          [
            [s * 0.018 * hw, 0.085 * hh, surfAt(s * 0.018 * hw, 0.085)],
            [s * 0.022 * hw, 0.115 * hh, surfAt(s * 0.022 * hw, 0.115) - 0.004],
          ],
          0.006 * face.frown,
          browM,
          8,
          6,
        ),
      );
    }
  }

  /* 鼻：单个小楔形凸起（旧版鼻梁+鼻尖+双鼻孔在小图糊成一团，已删鼻孔） */
  const noseZ = surfAt(0, -0.045);
  const nose = blob(
    0.027 * hw * profile.noseSize,
    0.026 * hh * profile.noseSize,
    0.034 * hd,
    mat(mixHex(skinHex, 0xe87e5a, 0.42), 0.6),
    0,
    -0.045 * hh,
    noseZ - 0.003 * hd,
  );
  nose.rotation.x = 0.25;
  g.add(nose);

  /* 耳：贴头两侧，只露半截 */
  for (const s of [-1, 1]) {
    g.add(
      blob(
        0.028 * hw * profile.earSize,
        0.052 * hh * profile.earSize,
        0.042 * hd,
        skinM,
        s * 0.192 * hw,
        -0.01 * hh,
        0,
      ),
    );
  }

  // 嘴角和短须都沿下颌剖面取深度，避免宽下巴吞掉表情。
  const mouthY = -0.113 * hh,
    mouthZ = surfAt(0, -0.113);
  const onFace = (x: number, y: number, d = 0.003) => [x * hw, y * hh, surfAt(x * hw, y) + d * hd];
  const smile = [
    onFace(-face.mouthW, -0.113 + face.mouthCorner),
    onFace(0, -0.113 + face.mouthMid),
    onFace(face.mouthW, -0.113 + face.mouthCorner),
  ];
  g.add(taperedArc(smile, face.mouthR, mat(0x683442), 16, 8));
  if (face.mouthOpen > 0.3) {
    const open = blob(
      face.mouthW * hw * 0.64,
      0.018 * hh * face.mouthOpen,
      0.007 * hd,
      mat(0x8f4145),
      0,
      mouthY - 0.006,
      mouthZ + 0.003,
    );
    open.rotation.x = 0.16;
    g.add(open);
  }
  const facialHair = o.facialHair || profile.facialHair;
  if (facialHair === 'goatee') {
    const beard = mat(mixHex(hairHex, 0x713929, 0.23), 0.75);
    g.add(
      taperedTube(
        [
          onFace(-0.081, -0.097),
          onFace(-0.069, -0.159),
          onFace(0, -0.194, 0.008),
          onFace(0.069, -0.159),
          onFace(0.081, -0.097),
        ],
        (t) => 0.006 + 0.021 * Math.sin(Math.PI * t),
        beard,
        26,
        9,
      ),
    );
    for (const s of [-1, 1]) {
      g.add(
        taperedArc(
          [onFace(0, -0.081, 0.009), onFace(0.039 * s, -0.079, 0.008), onFace(0.087 * s, -0.098)],
          0.013,
          beard,
        ),
      );
    }
  } else if (facialHair === 'beardShort') {
    const beardM = mat(mixHex(hairHex, 0x3a2c22, 0.3), 0.8);
    const jaw = blob(0.105 * hw, 0.085 * hh, 0.125 * hd, beardM, 0, -0.175 * hh, 0.045 * hd);
    // 下颌片只取前半：用扁椭球贴下巴前缘，与上唇留出皮肤带，读作短须而非面罩。
    // blob 的半径已经写在 scale 里，这里只能叠乘相对倍率，不能再用 scale.set 覆盖原半径，
    // 否则单位球会以半径 1 撑爆包围盒（2026-12-11 person 冒烟发现并在此修复）。
    jaw.position.set(0, -0.175 * hh, 0.075 * hd);
    jaw.scale.multiply(new THREE.Vector3(1.05, 0.95, 0.62));
    g.add(jaw);
    for (const s of [-1, 1]) {
      g.add(blob(0.05 * hw, 0.07 * hh, 0.08 * hd, beardM, s * 0.115 * hw, -0.13 * hh, 0.03 * hd));
    }
  } else if (facialHair === 'beardLong') {
    const beardM = mat(hairHex, 0.85);
    const chin = blob(0.075 * hw, 0.06 * hh, 0.035 * hd, beardM, 0, mouthY - 0.05 * hh, mouthZ - 0.02 * hd);
    g.add(chin);
    // 长须：自下巴垂到胸前的一束变径管（长老），前端收尖
    const beard = taperedTube(
      [
        [0, -0.16 * hh, 0.135 * hd],
        [0, -0.34 * hh, 0.155 * hd],
        [0.008 * hw, -0.52 * hh, 0.14 * hd],
        [0, -0.64 * hh, 0.115 * hd],
      ],
      (t) => 0.055 * hw * (1 - 0.55 * t) * (0.75 + 0.25 * Math.sin(Math.PI * Math.min(1, t * 1.4))),
      beardM,
      24,
      10,
    );
    beard.scale.z = 1.35;
    for (const s of [-1, 1]) {
      g.add(
        taperedTube(
          [
            [s * 0.08, -0.133, 0.143],
            [s * 0.065, -0.228, 0.211],
            [s * 0.042, -0.397, 0.201],
            [0, -0.624, 0.163],
          ],
          (t) => 0.047 * (1 - t ** 2),
          beardM,
          19,
          10,
        ),
      );
      const tuft = blob(0.069, 0.025, 0.021, beardM, s * 0.062, -0.089, 0.191);
      tuft.rotation.z = -s * 0.297;
      g.add(tuft);
    }
    g.add(beard);
  }

  /* 发盖：方位角切分壳，frontLift 控制前额发际线高低（数值越小刘海越低）。
   * 壳整体放大约 1.07 倍并上移，避开同心壳在圆心相切处露皮肤的旧问题。 */
  const hairStyle = o.hairStyle || profile.hairStyle;
  const hat = o.hat || 'none';
  if (hairStyle !== 'none') {
    g.add(buildHairShell(profile, hairM, hairStyle, hat !== 'none' || !!o.mask));
  }
  if (hat === 'cap') g.add(buildCap(profile, o.hatMat || mat(0xb83a2e, 0.7)));
  if (hat === 'straw') g.add(buildStrawHat(profile, o.hatMat || mat(0xc8bfa8, 0.85)));
  if (hat === 'chefTall') g.add(buildChefHat(profile, o.hatMat || mat(0xf5f1e6, 0.7), 1));
  if (hat === 'chefLow') g.add(buildChefHat(profile, o.hatMat || mat(0xf5f1e6, 0.7), 0.45));

  /* 潜水面镜：黄框整圈包住眼部（前面框给正面、近侧面板给侧面），灰带绕头；
   * wear 罩住眼睛，up 推到额头并上倾。框体深度做足，侧视图才读得出大黄框。 */
  if (o.mask === 'wear' || o.mask === 'up') {
    g.add(buildDiveMask(profile, o, o.mask === 'up'));
  }
  if (o.sunglasses) {
    const sgM = o.sunglassesMat || mat(0x14181f, 0.3);
    const glassZ = surfAt(0, 0.03) + 0.018;
    g.add(limbSegment([-0.093 * hw, 0.047 * hh, glassZ], [0.093 * hw, 0.047 * hh, glassZ], 0.011, sgM));
    for (const s of [-1, 1]) {
      const lens = blob(0.079 * hw, 0.058 * hh, 0.019, sgM, s * profile.eyeDX * hw, 0.016 * hh, glassZ - 0.013);
      lens.rotation.y = s * 0.29;
      g.add(lens);
      const shine = blob(
        0.011 * hw,
        0.026 * hh,
        0.004,
        mat(0x8eb2c7, 0.29),
        s * profile.eyeDX * hw - 0.018,
        0.026 * hh,
        glassZ + 0.009,
      );
      shine.rotation.z = -0.49;
      g.add(shine);
      g.add(
        taperedTube(
          [
            [s * profile.eyeDX * hw * 2.0, eyeY + 0.006, surfAt(profile.eyeDX * hw, 0.03) - 0.01],
            [s * 0.185 * hw, eyeY + 0.004, 0.06 * hd],
            [s * 0.19 * hw, eyeY, -0.03 * hd],
          ],
          () => 0.008,
          sgM,
          10,
          6,
        ),
      );
    }
  }
  if (o.glasses) {
    const frameM = mat(0x8a6a3a, 0.4);
    for (const s of [-1, 1]) {
      const ex = s * profile.eyeDX * hw;
      const ring = mesh(
        new THREE.TorusGeometry(eyeRx * 1.45, 0.0075, 8, 24),
        frameM,
        ex,
        eyeY,
        surfAt(ex, 0.03) + 0.014 * hd,
      );
      ring.scale.y = 0.85;
      g.add(ring);
    }
    g.add(
      taperedTube(
        [
          [-profile.eyeDX * hw * 0.4, eyeY + 0.01, surfAt(0, 0.03) + 0.01],
          [profile.eyeDX * hw * 0.4, eyeY + 0.01, surfAt(0, 0.03) + 0.01],
        ],
        () => 0.007,
        frameM,
        6,
        6,
      ),
    );
  }
  return g;
}

function buildHairShell(profile: CharacterProfile, hairM: THREE.Material, style: string, covered: boolean) {
  const g = new THREE.Group(),
    rings = headProfilePoints(profile);
  g.scale.set(profile.headW, profile.headH, profile.headD);
  const crown = style === 'bald';
  const positions: number[] = [],
    indices: number[] = [];
  const count = 40,
    rows = 15;
  // 每一列从自己的发际线采样到真实头顶。顶点共享，头顶一圈收成单点，避免薄片。
  const top = rings.at(-1)![1];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < count; j++) {
      const a = (j * 2 * Math.PI) / count,
        c = Math.cos(a);
      const line = crown ? 0.044 + 0.187 * c : -0.043 + 0.188 * c + 0.009 * Math.sin(a * 6 + 0.62);
      const y = THREE.MathUtils.lerp(line, top, i / rows);
      const end = rings.findIndex((k) => k[1] >= y);
      const [r0, y0] = rings[end - 1],
        [r1, y1] = rings[end];
      const r = THREE.MathUtils.lerp(r0, r1, (y - y0) / (y1 - y0)) * (1.062 + 0.021 * Math.cos(8 * a));
      positions.push(r * Math.sin(a), y + 0.009, r * c);
      if (i) {
        const p = (i - 1) * count + j,
          q = (i - 1) * count + ((j + 1) % count);
        indices.push(p, q, p + count, q, q + count, p + count);
      }
    }
  }
  positions.push(0, top + 0.009, 0);
  for (let j = 0; j < count; j++)
    indices.push((rows - 1) * count + j, (rows - 1) * count + ((j + 1) % count), rows * count);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const paint = hairM.clone();
  if (paint instanceof THREE.MeshStandardMaterial) paint.flatShading = false;
  g.add(mesh(geo, paint));
  for (const side of [-1, 1]) {
    const lock = blob(0.035, 0.082, 0.066, hairM, side * 0.183, 0.044, 0.049);
    lock.rotation.x = 0.34;
    g.add(lock);
  }
  if (style === 'short' || style === 'slick') {
    const nape = blob(0.153, 0.105, 0.085, hairM, 0, -0.016, -0.146);
    nape.rotation.x = 0.17;
    g.add(nape);
  }
  if (!covered && !crown) {
    const part = style === 'slick' ? -0.036 : profile.name === 'duff' ? -0.048 : 0.058;
    for (const s of [-1, 1]) {
      const a = part * s;
      const wave = taperedTube(
        [
          [part, 0.201, 0.073],
          [s * (0.063 + a * 0.67), 0.19, 0.117],
          [s * (0.137 + a * 0.3), 0.158, 0.116],
          [s * 0.182, 0.065, 0.097],
        ],
        (t) => 0.07 * Math.pow(1 - t, 0.47),
        hairM,
        22,
        12,
      );
      g.add(wave);
    }
    const bang = blob(0.114, 0.043, 0.046, hairM, part - 0.052, 0.185, 0.145);
    bang.rotation.z = part > 0 ? 0.412 : -0.19;
    g.add(bang);
    if (style === 'bun') {
      g.add(blob(0.112, 0.106, 0.114, hairM, 0, 0.256, -0.106));
      const tie = mesh(new THREE.TorusGeometry(0.083, 0.018, 8, 22), mat(0xff8a69), 0, 0.211, -0.092);
      tie.rotation.x = 1.12;
      g.add(tie);
    }
    if (style === 'long') {
      g.add(blob(0.221, 0.349, 0.121, hairM, 0, -0.111, -0.16));
      for (const s of [-1, 1]) {
        g.add(
          taperedTube(
            [
              [0.169 * s, 0.116, 0.07],
              [0.197 * s, -0.094, 0.087],
              [0.174 * s, -0.282, 0.128],
              [0.196 * s, -0.413, 0.145],
              [0.149 * s, -0.53, 0.16],
            ],
            (t) => 0.048 * (profile.hairBulk ?? 1) * (1 - t ** 4),
            hairM,
            24,
            12,
          ),
        );
      }
      const petal = mat(0xff9874);
      for (let j = 0; j < 5; j++) {
        const a = j * Math.PI * 0.4;
        g.add(blob(0.021, 0.021, 0.02, petal, 0.144 + 0.027 * Math.cos(a), 0.135 + 0.027 * Math.sin(a), 0.159));
      }
      g.add(blob(0.018, 0.019, 0.018, mat(0xffdb72), 0.144, 0.135, 0.18));
    }
  }
  return g;
}

function buildCap(profile: CharacterProfile, hatM: THREE.Material) {
  const g = new THREE.Group();
  g.scale.set(profile.headW, profile.headH, profile.headD);
  const sailor = profile.name === 'kobura';
  const rim = sailor ? mat(0x21395d) : hatM;
  g.add(blob(0.217, 0.143, 0.213, hatM, 0, 0.154, -0.01));
  const brim = blob(0.177, 0.025, 0.115, rim, 0, 0.118, 0.171);
  brim.rotation.x = 0.132;
  g.add(brim);
  g.add(blob(0.031, 0.022, 0.03, rim, 0, 0.291, -0.01));
  g.add(blob(0.038, 0.037, 0.018, mat(0xffd176), 0, 0.192, 0.194));
  return g;
}

function buildStrawHat(profile: CharacterProfile, hatM: THREE.Material) {
  const g = new THREE.Group();
  g.scale.set(profile.headW, profile.headH, profile.headD);
  // 冠和檐共用回转剖面，从后方也能辨认出帽带与包边。
  const section = [
    [0.176, 0.119],
    [0.336, 0.104],
    [0.353, 0.117],
    [0.343, 0.131],
    [0.224, 0.152],
    [0.208, 0.253],
    [0.166, 0.284],
    [0.006, 0.287],
  ];
  g.add(
    mesh(
      new THREE.LatheGeometry(
        section.map(([r, y]) => new THREE.Vector2(r, y)),
        42,
      ),
      hatM,
    ),
  );
  for (const [r, y, d, c] of [
    [0.347, 0.117, 0.008, 0xf0aa46],
    [0.219, 0.181, 0.022, 0xb24b39],
    [0.222, 0.197, 0.007, 0xffd480],
  ]) {
    const band = mesh(new THREE.TorusGeometry(r, d, 9, 38), mat(c), 0, y, 0);
    band.rotation.x = Math.PI / 2;
    g.add(band);
  }
  g.rotation.z = 0.038;
  return g;
}

function buildChefHat(profile: CharacterProfile, hatM: THREE.Material, h: number) {
  const g = new THREE.Group();
  g.scale.set(profile.headW, profile.headH, profile.headD);
  const y = 0.207 + h * 0.131;
  g.add(mesh(new THREE.CylinderGeometry(0.207, 0.217, 0.075 + 0.119 * h, 36), hatM, 0, 0.163 + 0.059 * h));
  for (let j = 0; j < 7; j++) {
    const a = (j * 2 * Math.PI) / 7;
    g.add(
      blob(0.108, 0.132 * h + 0.043, 0.1, hatM, 0.134 * Math.sin(a), y + 0.011 * Math.cos(2 * a), 0.134 * Math.cos(a)),
    );
  }
  g.add(blob(0.164, 0.139 * h + 0.058, 0.159, hatM, 0, y + 0.015, 0));
  const band = mesh(new THREE.TorusGeometry(0.212, 0.012, 8, 36), mat(0xb8d5dc), 0, 0.155, 0);
  band.rotation.x = Math.PI / 2;
  g.add(band);
  return g;
}

function buildDiveMask(profile: CharacterProfile, o: HeadBuildOpts, up: boolean): THREE.Group {
  const g = new THREE.Group();
  const hw = profile.headW,
    hh = profile.headH,
    hd = profile.headD;
  const frameM = o.maskFrameMat || mat(0xf7c948, 0.45);
  const lensM = o.maskLensMat || mat(0xbfe6f2, 0.15, { transparent: true, opacity: 0.82 });
  const strapM = o.maskStrapMat || mat(0x6b7c88, 0.7);
  const eyeY = (up ? 0.135 : 0.03) * hh;
  // 灰带绕头一圈（椭圆环压在发盖外侧）
  const strap = mesh(new THREE.TorusGeometry(0.205, 0.02 * hh, 8, 36), strapM, 0, eyeY + (up ? 0.01 : 0), 0);
  strap.rotation.x = Math.PI / 2 - (up ? 0.35 : 0.05);
  strap.scale.set(hw * 1.02, hd * 1.02, 1);
  g.add(strap);
  const frame = new THREE.Group();
  // 黄框盒：前面宽（正面）+ 深度做足（侧面朝相机的大面板）
  const box = mesh(new THREE.BoxGeometry(0.235 * hw, 0.098 * hh, 0.215 * hd), frameM, 0, 0, 0.075 * hd);
  frame.add(box);
  // 正面镜片
  const lensF = mesh(new THREE.BoxGeometry(0.195 * hw, 0.068 * hh, 0.018 * hd), lensM, 0, 0, 0.19 * hd);
  frame.add(lensF);
  // 两侧镜片（侧视图里靠相机的一侧读出整块镜片）
  for (const s of [-1, 1]) {
    const lensS = mesh(new THREE.BoxGeometry(0.016 * hw, 0.068 * hh, 0.165 * hd), lensM, s * 0.122 * hw, 0, 0.07 * hd);
    frame.add(lensS);
  }
  frame.position.set(0, eyeY, 0.005 * hd);
  if (up) frame.rotation.x = -0.55;
  g.add(frame);
  return g;
}

/* ---------- 躯干：单件胶囊直接做腹前凸出（胖瘦的正面读法） ----------
 * 为什么不再另加一颗肚子椭球：两件物体叠加必然在交界处留下椭圆接缝，
 * 正面截图里那圈圈就是这条交界线，参数怎么调都消不掉。现在只建一件
 * CapsuleGeometry，逐顶点把腹前方向的前凸量按高斯包络加回去：凸出只在
 * 肚子那一段高、只在朝向肚子的那一面生效，背面与肩胸保持原胶囊。
 * frontDir 指腹前方向：'front' 时凸出在 +Z（正面人物），'side' 时凸出在
 * -X（侧面人物面朝左）；胶囊本身仍按 torsoW/torsoD 缩放截面椭圆，
 * 凸出在缩放之后、朝向判定之前按「凸出方向分量」加在顶点上。 */
export function buildTorso(
  profile: CharacterProfile,
  clothM: THREE.Material,
  bellyM: THREE.Material | null,
  frontDir: 'front' | 'side',
  pants?: THREE.MeshStandardMaterial,
  printFlowers = false,
): THREE.Group {
  const g = new THREE.Group();
  // 上衣在腰下略外翻，裤腰收进衣摆。两圈顶点共用一张曲面，胯部在迈步时仍然闭合。
  const r = profile.torsoR,
    u = profile.torsoLen * 0.5;
  const rings = [
    [0.001, -u - 0.63 * r],
    [0.62 * r, -u - 0.57 * r],
    [0.85 * r, -u - 0.38 * r],
    [0.9 * r, -u - 0.093 * r],
    [0.936 * r, -u + 0.008],
    [0.992 * r, -u + 0.009],
    [1.034 * r, -u + 0.023],
    [1.022 * r, -u + 0.039],
    [r, -u * 0.52],
    [0.998 * r, 0],
    [r, u * 0.66],
    [r, u],
  ];
  for (let i = 1; i <= 9; i++) {
    const a = (i * Math.PI) / 18;
    rings.push([Math.max(0.001, r * Math.cos(a)), u + r * Math.sin(a)]);
  }
  const torsoGeo = pants
    ? new THREE.LatheGeometry(
        rings.map(([rw, y]) => new THREE.Vector2(rw, y)),
        32,
      )
    : new THREE.CapsuleGeometry(r, profile.torsoLen, 8, 24);
  if (pants && clothM instanceof THREE.MeshStandardMaterial) {
    const pos = torsoGeo.attributes.position,
      rgb = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const color = (y < -u + 0.0085 ? pants : clothM).color;
      const brightness = y < -u + 0.0085 ? 0.94 : 0.856 + 0.171 * THREE.MathUtils.smoothstep(y, -u, u);
      rgb.setXYZ(i, color.r * brightness, color.g * brightness, color.b * brightness);
    }
    torsoGeo.setAttribute('color', rgb);
    clothM = mat(0xffffff, 0.68, { vertexColors: true });
  }
  if (profile.belly > 0.005) {
    // 高斯包络：竖向中心在躯干轴 -bellyDrop（肚子中心略低于躯干中心），
    // 宽度约半个躯干长；朝向份量取顶点径向方向与腹前方向的正投影，
    // 背面顶点投影为负时不推。凸出量 = belly * 竖向包络 * 朝向份量，
    // 并随顶点的前后半径做一次归一，避免球冠顶端被推穿成尖刺。
    const drop = profile.bellyDrop;
    const width = profile.torsoLen * 0.62 + profile.torsoR * 0.7;
    const pos = torsoGeo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const radial = new THREE.Vector3(v.x, 0, v.z);
      const rl = Math.hypot(radial.x, radial.z);
      if (rl < 1e-4) continue;
      const dirX = radial.x / rl;
      const dirZ = radial.z / rl;
      const facing = frontDir === 'front' ? dirZ : -dirX;
      if (facing <= 0) continue;
      const dy = (v.y + drop) / width;
      const band = Math.exp(-dy * dy);
      const push = profile.belly * band * Math.pow(facing, 1.35);
      pos.setXYZ(i, v.x + dirX * push, v.y, v.z + dirZ * push);
    }
    torsoGeo.computeVertexNormals();
  }
  const torso = mesh(torsoGeo, clothM);
  torso.scale.set(profile.torsoW, 1, profile.torsoD);
  g.add(torso);
  // 海岛衬衫的印花直接取自变形后的衣片。侧面、正面与背面保持相同的花距和配色。
  if (printFlowers) {
    const pos = torsoGeo.getAttribute('position'),
      nor = torsoGeo.getAttribute('normal');
    const petal = mat(0xfff7de, 0.77),
      center = mat(0xffad52, 0.59);

    for (const [j, k] of [
      [3, 8],
      [6, 10],
      [9, 8],
      [13, 10],
      [16, 8],
      [19, 10],
      [22, 8],
      [26, 10],
      [28, 8],
      [31, 10],
    ]) {
      const idx = j * rings.length + k;
      const motif = new THREE.Group();
      motif.position.fromBufferAttribute(pos, idx);
      motif.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3().fromBufferAttribute(nor, idx).normalize(),
      );
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 0.4 + j;
        const m = blob(0.022, 0.012, 0.006, petal, 0.022 * Math.cos(a), 0.022 * Math.sin(a), 0.003);
        m.rotation.z = a;
        motif.add(m);
      }
      motif.add(blob(0.013, 0.013, 0.008, center, 0, 0, 0.006));
      torso.add(motif);
    }
  }
  if (profile.belly > 0.005 && bellyM && bellyM !== clothM) {
    // 仅在调用方需要肚子与躯干不同色时补一层同形薄壳（默认同色不加，避免接缝）。
    const shellGeo = torsoGeo.clone();
    const shellPos = shellGeo.attributes.position as THREE.BufferAttribute;
    const sv = new THREE.Vector3();
    for (let i = 0; i < shellPos.count; i++) {
      sv.fromBufferAttribute(shellPos, i);
      const radial = new THREE.Vector3(sv.x, 0, sv.z);
      const rl = Math.hypot(radial.x, radial.z);
      if (rl < 1e-4) continue;
      const facing = frontDir === 'front' ? radial.z / rl : -radial.x / rl;
      if (facing <= 0) continue;
      const dy = (sv.y + profile.bellyDrop) / (profile.torsoLen * 0.62 + profile.torsoR * 0.7);
      const push = 0.006 * Math.exp(-dy * dy) * Math.pow(facing, 1.35);
      shellPos.setXYZ(i, sv.x + (radial.x / rl) * push, sv.y, sv.z + (radial.z / rl) * push);
    }
    shellGeo.computeVertexNormals();
    const shell = mesh(shellGeo, bellyM);
    shell.scale.set(profile.torsoW, 1, profile.torsoD);
    shell.material = bellyM;
    g.add(shell);
  }
  return g;
}

/** 手：压扁的手掌椭球 + 可选拇指小球（旧模型只有圆球，握持穿模）。 */
export function buildHand(r: number, matHand: THREE.Material, thumb = true): THREE.Group {
  const g = new THREE.Group();
  const palm = blob(r, r * 0.82, r * 0.62, matHand);
  g.add(palm);
  if (thumb) {
    g.add(blob(r * 0.38, r * 0.55, r * 0.38, matHand, r * 0.55, r * 0.35, r * 0.3));
  }
  return g;
}
