/**
 * character.ts — 全角色共用的体型/脸型档案与头部构建（2026-12-11 全面重设计）。
 *
 * 为什么单独有这一层：此前 diver/walk/casual/person 四个文件各抄了一份头型
 * Lathe 剖面与一套髋肩坐标，十一个正面人物共用同一具身体只换颜色，于是
 * 无论谁看都像同一个人偶；戴夫在立绘里是大头娃娃、在行走里又是另一套
 * 头身比，肤色与发色在各状态之间也互相漂移。本文件把「同一个人」收敛成
 * 一份 CharacterProfile：头宽高、下颌与脸颊、肩宽、腹围、四肢粗细、腿长
 * 全部由档案给出，正面与侧面共用同一个头部构建（正面朝 +Z、侧面整体
 * 绕 Y 转 -90° 使脸朝 -X），各状态只换服装层与姿态，不再各画一颗头。
 *
 * 2026-12-11 全面审计整改：艾拉档案加 hairBulk 放大长发壳并垂下两侧发束，
 * 顾客乙档案发型由长发改发髻，与艾拉拉开轮廓（清单若显式传 hairStyle
 * 仍以清单为准）；可布拉的海员帽默认与帽檐配色在 person.ts 驱动，此处
 * 只保证其白发壳在 cap 帽型下仍保留第一标志，不因戴帽整头消失。
 *
 * 档案数值口径（沿用旧正面基型）：头剖面最大半径 0.20、高约 0.48（约
 * 3.75 头身）；全部倍率以戴夫档案为 1.0 附近的相对值，逐角色拉开。
 * 原作依据见 docs/CustomDesign/character-redesign-2026-12-11.md。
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
  return taperedTube(points,
    (t) => Math.max(0.002, r * (0.35 + 0.65 * Math.sin(Math.PI * t))), material, segs, radial);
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
  headW: number; headH: number; headD: number;
  jawW: number; cheekW: number;
  eyeDX: number; eyeSize: number; noseSize: number; earSize: number; browThick: number;
  doubleChin: number; // 0 无，1 最明显（戴夫、 Duff）
  shoulderX: number; torsoR: number; torsoLen: number; torsoW: number; torsoD: number;
  belly: number; bellyDrop: number; // 腹前凸出量与凸出中心沿躯干轴的下移量
  hipX: number; thighR: number; calfR: number; upperArmR: number; forearmR: number;
  legScale: number; armScale: number; neckR: number;
  face: string; facialHair: string; hairStyle: string;
  hairBulk?: number; // 长发壳体放大倍率（缺省 1；艾拉用大蓬长发与顾客乙拉开轮廓）
}

const BASE: CharacterProfile = {
  name: 'generic', label: '通用',
  skin: 0xf2c49b, hair: 0x2a211c,
  headW: 1, headH: 1, headD: 1, jawW: 1, cheekW: 1,
  eyeDX: 0.082, eyeSize: 1, noseSize: 1, earSize: 1, browThick: 1,
  doubleChin: 0,
  shoulderX: 0.27, torsoR: 0.24, torsoLen: 0.42, torsoW: 1.08, torsoD: 0.82,
  belly: 0.02, bellyDrop: 0.05,
  hipX: 0.11, thighR: 0.095, calfR: 0.07, upperArmR: 0.072, forearmR: 0.058,
  legScale: 1, armScale: 1, neckR: 0.09,
  face: 'normal', facialHair: 'none', hairStyle: 'short',
};

export const PROFILES: Record<string, CharacterProfile> = {
  /* 戴夫：矮壮圆胖、圆脸宽下颌双下巴、嘴周山羊胡；深蓝潜水服状态下
   * 肚子必须靠躯干本身的腹前凸出读出来，不能靠衣服画线。 */
  dave: {
    ...BASE, name: 'dave', label: '戴夫',
    skin: 0xf2c49b, hair: 0x211d1a,
    headW: 1.05, headH: 1.0, headD: 1.0, jawW: 1.10, cheekW: 1.08,
    eyeDX: 0.085, eyeSize: 1.08, doubleChin: 0.55, browThick: 1.15,
    shoulderX: 0.27, torsoR: 0.26, torsoLen: 0.46, torsoW: 1.12, torsoD: 0.88,
    belly: 0.075, bellyDrop: 0.06, hipX: 0.115,
    thighR: 0.105, calfR: 0.078, upperArmR: 0.085, forearmR: 0.065,
    face: 'bright', facialHair: 'goatee', hairStyle: 'short',
  },
  /* 可布拉 Cobra：白发整头色块是第一识别点；中等偏壮、宽下巴；不再戴厨师帽。 */
  kobura: {
    ...BASE, name: 'kobura', label: '可布拉',
    skin: 0xf2c49b, hair: 0xe9e9e9,
    headW: 1.0, headH: 1.0, jawW: 1.12, cheekW: 1.0,
    shoulderX: 0.285, torsoR: 0.25, torsoW: 1.18, belly: 0.03,
    hipX: 0.12, thighR: 0.098, upperArmR: 0.076,
    face: 'bright', facialHair: 'none', hairStyle: 'short',
  },
  /* 艾拉（项目原创店员）：瘦削窄肩小脸、棕长发垂至胸前、红棕布围裙。 */
  ella: {
    ...BASE, name: 'ella', label: '艾拉',
    skin: 0xfbe8d0, hair: 0x7a4a2a,
    headW: 0.94, headH: 1.04, headD: 0.94, jawW: 0.82, cheekW: 0.92,
    eyeDX: 0.075, eyeSize: 1.12, noseSize: 0.85,
    shoulderX: 0.232, torsoR: 0.212, torsoLen: 0.44, torsoW: 0.95, torsoD: 0.78,
    belly: 0.008, hipX: 0.093, thighR: 0.079, calfR: 0.059,
    upperArmR: 0.059, forearmR: 0.049, legScale: 0.97,
    face: 'bright', facialHair: 'none', hairStyle: 'long', hairBulk: 1.25,
  },
  /* 催债人（项目原创、原作查无）：高个宽肩窄腰长方脸、黑西装加墨镜。 */
  collector: {
    ...BASE, name: 'collector', label: '催债人',
    skin: 0xe8c39a, hair: 0x1c1c22,
    headW: 0.92, headH: 1.10, headD: 0.96, jawW: 0.86, cheekW: 0.90,
    eyeDX: 0.078, eyeSize: 0.95, noseSize: 1.05,
    shoulderX: 0.30, torsoR: 0.24, torsoLen: 0.48, torsoW: 1.22, torsoD: 0.84,
    belly: 0.004, hipX: 0.112, thighR: 0.094, calfR: 0.07,
    upperArmR: 0.075, forearmR: 0.06, legScale: 1.07,
    face: 'stern', facialHair: 'none', hairStyle: 'slick',
  },
  /* 村庄铁匠（原作 Duwa 功能位）：偏瘦带病气、黑发、灰绿工装加皮围裙。 */
  smith: {
    ...BASE, name: 'smith', label: '铁匠',
    skin: 0xd9b48f, hair: 0x2a2320,
    headW: 0.96, headH: 1.02, headD: 0.95, jawW: 0.90, cheekW: 0.92,
    shoulderX: 0.25, torsoR: 0.23, torsoW: 1.05, belly: 0.015,
    hipX: 0.104, thighR: 0.085, calfR: 0.064, upperArmR: 0.065, forearmR: 0.054,
    face: 'tired', facialHair: 'beardShort', hairStyle: 'short',
  },
  /* 长老（项目自研原型，取高龄瘦长白须紫袍一支）：白须垂胸、手杖竖线。 */
  elder: {
    ...BASE, name: 'elder', label: '长老',
    skin: 0xeac9a2, hair: 0xdfe6ef,
    headW: 0.94, headH: 1.10, headD: 0.95, jawW: 0.86, cheekW: 0.88,
    eyeDX: 0.08, eyeSize: 0.95, noseSize: 1.1,
    shoulderX: 0.242, torsoR: 0.222, torsoLen: 0.48, torsoW: 1.0, torsoD: 0.78,
    belly: 0.0, hipX: 0.098, thighR: 0.08, calfR: 0.06,
    upperArmR: 0.06, forearmR: 0.05, legScale: 1.02,
    face: 'stern', facialHair: 'beardLong', hairStyle: 'bald',
  },
  /* 顾客甲：中年女性上班族，发髻、珊瑚上衣、疲惫表情，体型居中。 */
  customer_a: {
    ...BASE, name: 'customer_a', label: '顾客甲',
    skin: 0xf7d9b0, hair: 0x6b4a2f,
    headW: 0.98, headH: 1.0, jawW: 0.95, cheekW: 1.0,
    shoulderX: 0.252, torsoR: 0.238, torsoW: 1.05, belly: 0.035,
    hipX: 0.108, thighR: 0.094, calfR: 0.07, upperArmR: 0.07, forearmR: 0.057,
    legScale: 0.98,
    face: 'tired', facialHair: 'none', hairStyle: 'bun',
  },
  /* 顾客乙：年轻女性游客，最瘦一档，发髻黑发配浅蓝上衣；发髻替代长发，
   * 与艾拉的大蓬长发拉开正面轮廓（档案层差异，清单显式 hairStyle 仍可覆盖）。 */
  customer_b: {
    ...BASE, name: 'customer_b', label: '顾客乙',
    skin: 0xfbe8d0, hair: 0x2a2f38,
    headW: 0.94, headH: 1.03, headD: 0.94, jawW: 0.85, cheekW: 0.94,
    eyeDX: 0.076, eyeSize: 1.08, noseSize: 0.88,
    shoulderX: 0.23, torsoR: 0.21, torsoLen: 0.44, torsoW: 0.92, torsoD: 0.78,
    belly: 0.008, hipX: 0.092, thighR: 0.077, calfR: 0.058,
    upperArmR: 0.057, forearmR: 0.048, legScale: 0.98,
    face: 'bright', facialHair: 'none', hairStyle: 'bun',
  },
  /* 顾客丙：豪爽大叔，最宽一档，红棒球帽、绿外衣、粗眉。 */
  customer_c: {
    ...BASE, name: 'customer_c', label: '顾客丙',
    skin: 0xe8b07d, hair: 0xd9c26a,
    headW: 1.04, headH: 0.98, jawW: 1.08, cheekW: 1.05,
    eyeDX: 0.086, eyeSize: 1.0, browThick: 1.3,
    shoulderX: 0.285, torsoR: 0.26, torsoW: 1.22, torsoD: 0.9,
    belly: 0.06, hipX: 0.118, thighR: 0.104, calfR: 0.079,
    upperArmR: 0.082, forearmR: 0.064, legScale: 0.97,
    face: 'gruff', facialHair: 'none', hairStyle: 'cap',
  },
  /* 班乔 Bancho（原作主厨，新增）：深肤色、墨镜、金边、白高厨师帽、
   * 宽厚躯干，是全场最不能与戴夫厨师装混淆的剪影。 */
  bancho: {
    ...BASE, name: 'bancho', label: '班乔',
    skin: 0x6e4530, hair: 0x1a1a1a,
    headW: 1.02, headH: 1.0, headD: 0.98, jawW: 1.05, cheekW: 1.02,
    eyeDX: 0.084, browThick: 1.1,
    shoulderX: 0.30, torsoR: 0.27, torsoLen: 0.46, torsoW: 1.25, torsoD: 0.92,
    belly: 0.055, hipX: 0.124, thighR: 0.11, calfR: 0.083,
    upperArmR: 0.088, forearmR: 0.068, legScale: 0.99,
    face: 'bright', facialHair: 'none', hairStyle: 'none',
  },
  /* 达飞 Duff（原作人类武器商，新增）：金发肥宅，全场最大肚子与最圆的脸，
   * 无胡须无围裙。 */
  duff: {
    ...BASE, name: 'duff', label: '达飞',
    skin: 0xf6cf9f, hair: 0xe3c878,
    headW: 1.12, headH: 0.96, headD: 1.04, jawW: 1.18, cheekW: 1.15,
    eyeDX: 0.088, eyeSize: 1.05, doubleChin: 1.0,
    shoulderX: 0.29, torsoR: 0.28, torsoLen: 0.44, torsoW: 1.3, torsoD: 0.98,
    belly: 0.10, bellyDrop: 0.07, hipX: 0.13,
    thighR: 0.12, calfR: 0.09, upperArmR: 0.095, forearmR: 0.072, legScale: 0.96,
    face: 'bright', facialHair: 'none', hairStyle: 'short',
  },
};

/** 由 palette/opts 解析最终档案：opts.profile 指定人选，opts.body 可逐字段覆写，
 * palette 里给出的 skin/hair/general 色键优先（MANIFEST 仍然是配色的事实来源），
 * 未给出的回落到档案色。注意不要再出现「构建器默认值一套、清单覆盖另一套」的双真理。 */
export function resolveProfile(palette: any = {}, opts: any = {}, fallback = 'dave'): CharacterProfile {
  const key = (opts && typeof opts.profile === 'string' && PROFILES[opts.profile]) ? opts.profile : fallback;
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
  normal: { eyeScale: 1.0, eyeSquash: 1.0, lidCover: 0.0, underEye: 0.0, browY: 0.062, browTiltInner: -0.004, browTiltOuter: -0.008, browArc: 0.012, mouthW: 0.052, mouthCorner: 0.013, mouthMid: 0.0, mouthR: 0.0105, mouthOpen: 0, blush: 0, frown: 0 },
  dave:   { eyeScale: 1.02, eyeSquash: 0.92, lidCover: 0.08, underEye: 0.5, browY: 0.060, browTiltInner: -0.002, browTiltOuter: -0.010, browArc: 0.008, mouthW: 0.055, mouthCorner: 0.016, mouthMid: -0.004, mouthR: 0.0105, mouthOpen: 0.7, blush: 0, frown: 0 },
  tired:  { eyeScale: 1.0, eyeSquash: 0.72, lidCover: 0.55, underEye: 1.0, browY: 0.056, browTiltInner: -0.008, browTiltOuter: -0.014, browArc: 0.004, mouthW: 0.046, mouthCorner: -0.009, mouthMid: 0.004, mouthR: 0.0095, mouthOpen: 0, blush: 0, frown: 0 },
  bright: { eyeScale: 1.04, eyeSquash: 1.18, lidCover: 0.0, underEye: 0.0, browY: 0.068, browTiltInner: 0.003, browTiltOuter: 0.005, browArc: 0.018, mouthW: 0.064, mouthCorner: 0.020, mouthMid: -0.006, mouthR: 0.011, mouthOpen: 1, blush: 1, frown: 0 },
  gruff:  { eyeScale: 1.0, eyeSquash: 0.78, lidCover: 0.35, underEye: 0.35, browY: 0.052, browTiltInner: -0.018, browTiltOuter: 0.013, browArc: 0.004, mouthW: 0.052, mouthCorner: -0.009, mouthMid: 0.007, mouthR: 0.012, mouthOpen: 0, blush: 0, frown: 0.6 },
  stern:  { eyeScale: 1.0, eyeSquash: 0.86, lidCover: 0.15, underEye: 0.5, browY: 0.058, browTiltInner: -0.011, browTiltOuter: -0.004, browArc: 0.006, mouthW: 0.048, mouthCorner: -0.002, mouthMid: 0.002, mouthR: 0.0105, mouthOpen: 0, blush: 0, frown: 1 },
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
    [0.012, -0.235], [0.085, -0.225], [0.150, -0.190], [0.185, -0.120],
    [0.198, -0.030], [0.195, 0.070], [0.175, 0.145], [0.135, 0.205],
    [0.075, 0.238], [0.012, 0.248],
  ];
  return rings.map(([r, y]) => {
    const jawT = THREE.MathUtils.clamp((y + 0.225) / 0.20, 0, 1); // 0 在下巴尖，1 在脸颊以上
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
  hat?: string;          // cap | straw | chefTall | chefLow | none
  hatMat?: THREE.Material;
  mask?: string;         // wear | up | none（戴夫潜水面镜）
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
  const hw = profile.headW, hh = profile.headH, hd = profile.headD;

  /* 头壳 */
  const pts = headProfilePoints(profile).map(([r, y]) => new THREE.Vector2(Math.max(0.004, r), y));
  const head = mesh(new THREE.LatheGeometry(pts, 40), skinM);
  head.scale.set(hw, hh, hd);
  g.add(head);

  /* 双下巴：下巴下方一颗扁椭球（戴夫/Duff 档案 doubleChin>0 才加） */
  if (profile.doubleChin > 0) {
    const dc = blob(0.125 * hw * (0.7 + 0.3 * profile.doubleChin), 0.052 * hh, 0.105 * hd,
      mat(mixHex(skinHex, 0xd98a63, 0.18), 0.65),
      0, -0.205 * hh, 0.055 * hd);
    dc.rotation.x = 0.35;
    g.add(dc);
  }
  /* 颈柱：填住头底与躯干领口之间的缝（各旧骨架同口径） */
  g.add(blob(profile.neckR, 0.10 * hh, profile.neckR * 0.95, skinM, 0, -0.235 * hh, 0));

  /* 表面深度估算：眼位处头壳半径约 0.195（剖面在 y≈-0.03 处最大），
   * 特征一律埋进表面只露半截，五官不再凸成球。 */
  const eyeY = 0.030 * hh;
  const surfAt = (x: number, yNorm: number) => {
    // yNorm 为剖面环高（-0.23..0.25）；返回该高度环半径
    const pts2 = headProfilePoints(profile);
    let r = 0.19;
    for (let i = 0; i < pts2.length - 1; i++) {
      const [r0, y0] = pts2[i], [r1, y1] = pts2[i + 1];
      if (yNorm >= y0 && yNorm <= y1) { r = r0 + (r1 - r0) * ((yNorm - y0) / Math.max(1e-6, y1 - y0)); break; }
    }
    const rx = r * hw;
    const kx = THREE.MathUtils.clamp(Math.abs(x) / Math.max(0.001, rx), 0, 0.96);
    return Math.max(0.02, r * hd * Math.sqrt(Math.max(0.02, 1 - kx * kx)));
  };

  /* 眼：白球扁埋 + 深色虹膜大半 + 眉弧；位置与尺寸由档案 eyeDX/eyeSize 决定 */
  const irisM = mat(0x1c1410, 0.35);
  const whiteM = mat(0xf7f1e4, 0.45);
  const browM = mat(darkenHex(hairHex, 0.85), 0.7);
  const eyeRx = 0.043 * profile.eyeSize * hw * face.eyeScale;
  const eyeRy = 0.042 * profile.eyeSize * hh * face.eyeSquash;
  for (const s of [-1, 1]) {
    const ex = s * profile.eyeDX * hw;
    const ez = surfAt(ex, 0.030);
    const white = blob(eyeRx, eyeRy, 0.020 * hd, whiteM, ex, eyeY, ez - 0.008 * hd);
    g.add(white);
    const iris = blob(eyeRx * 0.62, eyeRy * 0.66, 0.016 * hd, irisM, ex, eyeY - 0.002, ez + 0.004 * hd);
    g.add(iris);
    if (face.lidCover > 0) {
      const lidH = eyeRy * face.lidCover * 1.5;
      const lid = blob(eyeRx * 1.02, lidH, 0.022 * hd, skinM, ex, eyeY + eyeRy * 0.72 - lidH * 0.25, ez - 0.004 * hd);
      g.add(lid);
    }
    if (face.underEye > 0) {
      g.add(taperedArc(
        [[ex - eyeRx * 0.8, eyeY - eyeRy * 1.35, ez - 0.006], [ex, eyeY - eyeRy * 1.55, ez + 0.002], [ex + eyeRx * 0.8, eyeY - eyeRy * 1.35, ez - 0.006]],
        0.006 * face.underEye, mat(mixHex(skinHex, 0xb07a52, 0.45), 0.65), 12, 6));
    }
    /* 眉：粗弧管（旧档只有 0.009–0.015，已放大到小图可读） */
    const by = eyeY + face.browY * hh + eyeRy * 0.55;
    const bz = surfAt(ex, 0.030 + face.browY);
    const browLen = eyeRx * 1.25;
    const innerDy = face.browTiltInner * hh, outerDy = face.browTiltOuter * hh;
    g.add(taperedArc(
      [
        [ex - s * browLen, by + innerDy, bz - 0.010],
        [ex, by + face.browArc * hh + Math.max(innerDy, outerDy) * 0.4, bz + 0.004],
        [ex + s * browLen, by + outerDy, bz - 0.010],
      ],
      0.0135 * profile.browThick, browM, 14, 8));
    if (face.blush > 0) {
      const bl = blob(0.034 * hw, 0.020 * hh, 0.012 * hd,
        mat(mixHex(skinHex, 0xef9a7d, 0.55), 0.65),
        s * 0.125 * hw, -0.055 * hh, surfAt(s * 0.125 * hw, -0.055) - 0.006);
      g.add(bl);
    }
  }
  if (face.frown > 0) { // 眉间纹：两道短竖弧，只在 stern/gruff 出现
    for (const s of [-1, 1]) {
      g.add(taperedArc(
        [[s * 0.018 * hw, 0.085 * hh, surfAt(s * 0.018 * hw, 0.085)],
         [s * 0.022 * hw, 0.115 * hh, surfAt(s * 0.022 * hw, 0.115) - 0.004]],
        0.006 * face.frown, browM, 8, 6));
    }
  }

  /* 鼻：单个小楔形凸起（旧版鼻梁+鼻尖+双鼻孔在小图糊成一团，已删鼻孔） */
  const noseZ = surfAt(0, -0.045);
  const nose = blob(0.027 * hw * profile.noseSize, 0.042 * hh * profile.noseSize, 0.034 * hd,
    mat(mixHex(skinHex, 0xe0a37c, 0.25), 0.6), 0, -0.045 * hh, noseZ - 0.012 * hd);
  nose.rotation.x = 0.25;
  g.add(nose);

  /* 耳：贴头两侧，只露半截 */
  for (const s of [-1, 1]) {
    g.add(blob(0.028 * hw * profile.earSize, 0.052 * hh * profile.earSize, 0.042 * hd,
      skinM, s * 0.192 * hw, -0.010 * hh, 0));
  }

  /* 嘴：粗弧管；bright/dave 带口内暗面 */
  const mouthM = mat(0x8a4636, 0.55);
  const mouthY = -0.118 * hh;
  const mouthZ = surfAt(0, -0.118);
  g.add(taperedArc(
    [
      [-face.mouthW * hw, mouthY + face.mouthCorner * hh, mouthZ - 0.018 * hd],
      [0, mouthY + face.mouthMid * hh, mouthZ - 0.004 * hd],
      [face.mouthW * hw, mouthY + face.mouthCorner * hh, mouthZ - 0.018 * hd],
    ],
    face.mouthR, mouthM, 16, 8));
  if (face.mouthOpen > 0.3) {
    const open = blob(face.mouthW * hw * 0.72, 0.018 * hh * face.mouthOpen, 0.014 * hd,
      mat(0x7a3b2e, 0.6), 0, mouthY - 0.014 * hh + face.mouthMid * hh, mouthZ - 0.010 * hd);
    open.rotation.x = 0.18;
    g.add(open);
  }

  /* 胡须：戴夫山羊胡是嘴周一圈环 + 下巴片（原作最醒目标志，旧模型全缺）；长须垂胸。 */
  const facialHair = o.facialHair || profile.facialHair;
  if (facialHair === 'goatee') {
    // 山羊胡只留嘴周环+下巴垫+上唇须三小块（原作是围嘴一圈短须）；
    // 此前环管径 0.027 与下巴垫叠在一起糊成整张黑面罩（截图实测），
    // 现环管径减半、下巴垫收小并后移，只在嘴下留一小片深色。
    const beardM = mat(mixHex(hairHex, 0x4a3428, 0.3), 0.8);
    const ring = mesh(new THREE.TorusGeometry(0.058 * hw, 0.014 * Math.max(hw, hh), 8, 24), beardM,
      0, mouthY + 0.002, mouthZ - 0.024 * hd);
    ring.scale.set(1, 1.15, 0.5);
    ring.rotation.x = 0.22;
    g.add(ring);
    const chin = blob(0.05 * hw, 0.036 * hh, 0.024 * hd, beardM, 0, mouthY - 0.068 * hh, mouthZ - 0.034 * hd);
    chin.rotation.x = 0.3;
    g.add(chin);
    const mus = blob(0.038 * hw, 0.011 * hh, 0.014 * hd, beardM, 0, mouthY + 0.030 * hh, mouthZ - 0.058 * hd);
    mus.rotation.x = 0.15;
    g.add(mus);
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
      [[0, -0.16 * hh, 0.135 * hd], [0, -0.34 * hh, 0.155 * hd], [0.008 * hw, -0.52 * hh, 0.14 * hd], [0, -0.64 * hh, 0.115 * hd]],
      (t) => 0.055 * hw * (1 - 0.55 * t) * (0.75 + 0.25 * Math.sin(Math.PI * Math.min(1, t * 1.4))),
      beardM, 24, 10);
    beard.scale.z = 0.62;
    g.add(beard);
  }

  /* 发盖：方位角切分壳，frontLift 控制前额发际线高低（数值越小刘海越低）。
   * 壳整体放大约 1.07 倍并上移，避开同心壳在圆心相切处露皮肤的旧问题。 */
  const hairStyle = o.hairStyle || profile.hairStyle;
  const hat = o.hat || 'none';
  // cap/straw 帽型下默认抑制发壳（棒球帽/草帽会吞掉整头头发）；可布拉的
  // 海员帽是第二标志而非替代标志，他档案的白发是第一标志，所以只对他
  // 保留发壳，让白发从帽穹下缘两侧与后脑露出来，其余角色行为不变。
  const suppressHair = hat === 'straw' || (hat === 'cap' && profile.name !== 'kobura');
  if (hairStyle !== 'none' && !suppressHair) {
    g.add(buildHairShell(profile, hairM, hairStyle));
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
    const band = mesh(new THREE.BoxGeometry(profile.eyeDX * hw * 4.1, 0.052 * hh, 0.03 * hd), sgM,
      0, eyeY + 0.004, surfAt(profile.eyeDX * hw, 0.03) + 0.012 * hd);
    band.rotation.x = 0.08;
    g.add(band);
    for (const s of [-1, 1]) {
      g.add(taperedTube(
        [[s * profile.eyeDX * hw * 2.0, eyeY + 0.006, surfAt(profile.eyeDX * hw, 0.03) - 0.01],
         [s * 0.185 * hw, eyeY + 0.004, 0.06 * hd], [s * 0.19 * hw, eyeY, -0.03 * hd]],
        () => 0.008, sgM, 10, 6));
    }
  }
  if (o.glasses) {
    const frameM = mat(0x8a6a3a, 0.4);
    for (const s of [-1, 1]) {
      const ex = s * profile.eyeDX * hw;
      const ring = mesh(new THREE.TorusGeometry(eyeRx * 1.45, 0.0075, 8, 24), frameM,
        ex, eyeY, surfAt(ex, 0.03) + 0.014 * hd);
      ring.scale.y = 0.85;
      g.add(ring);
    }
    g.add(taperedTube(
      [[-profile.eyeDX * hw * 0.4, eyeY + 0.01, surfAt(0, 0.03) + 0.01],
       [profile.eyeDX * hw * 0.4, eyeY + 0.01, surfAt(0, 0.03) + 0.01]],
      () => 0.007, frameM, 6, 6));
  }
  return g;
}

function buildHairShell(profile: CharacterProfile, hairM: THREE.Material, style: string): THREE.Group {
  const hw = profile.headW, hh = profile.headH, hd = profile.headD;
  const group = new THREE.Group();
  const SEG_A = 28, SEG_R = 12;
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  // 发盖与头壳同源（沿用 headProfilePoints 的环），只放大 6% 并整体上移 0.012：
  // 此前用另一套 ringR/ringY 硬编码表且做 lift 压扁，压扁后整壳被压进头里只剩面罩、
  // 前额发际线又拉不上去（截图实测：只露眉毛和眼睛）。改为「发际线截断」：
  // 每个方位角有自己的截断高度，低于截断高度的环不生成，发盖始终贴在头壳外侧。
  const hairlineY = (cz: number): number => {
    if (style === 'bald') return cz > 0.25 ? 0.115 : -0.115; // 光头只盖后脑（cz<0）两侧白鬓
    if (style === 'slick') return -0.06 + 0.17 * Math.max(0, cz);
    if (style === 'long') return 0.10 - 0.02 * cz;
    // 短发：正面发际线在 cz=1（正前方）取 0.115，两侧（cz=0，即正侧面）取 +0.02，后脑取 -0.02。
    // 此前两侧取到 -0.115，侧视图里发盖一直垂到下巴、看起来像一整块黑布盖住侧脸；
    // 抬到 -0.04 后复渲仍显示侧面发盖过低（耳廓上方整片黑），因为侧面正对相机的是
    // cz≈0 的方位，正前方的 0.115 在侧视图里读不出来（2026-12-11 第二轮复渲实测）。
    // 故把侧面下沿同步抬到 +0.02，露出耳廓与侧颊，后脑压到 -0.02 仍盖住枕部。
    return cz > 0 ? THREE.MathUtils.lerp(0.02, 0.115, Math.pow(cz, 0.7)) : 0.02 + cz * 0.04;
  };
  const ptAt = (th: number, yNorm: number): [number, number, number] => {
    const pts = headProfilePoints(profile);
    let r = 0.195;
    for (let i = 0; i < pts.length - 1; i++) {
      const [r0, y0] = pts[i], [r1, y1] = pts[i + 1];
      if (yNorm >= y0 && yNorm <= y1) { r = r0 + (r1 - r0) * ((yNorm - y0) / Math.max(1e-6, y1 - y0)); break; }
    }
    const rr = r * 1.055;
    return [Math.sin(th) * rr * hw, yNorm * hh + 0.012 * hh, Math.cos(th) * rr * hd];
  };
  for (let i = 0; i < SEG_R; i++) {
    const t = i / (SEG_R - 1);
    // yNorm 从截断线（按方位角变化，用下方逐列夹紧）向顶插值；环必须从不低于
    // 任何方位截断下限的高度起步（短发最低 -0.02），否则侧面列最低两环会被半径
    // 急剧收窄的下巴环折叠成一条贴脸的黑带（2026-12-11 侧视截图实测）。逐列再
    // 夹紧到该方位角截断高度下，低于截断高度的环折叠到截断高度（同点重合），
    // 渲染上等价于裁掉，不会在脸上留面罩。
    const yBase = -0.02 + (0.252 + 0.02) * t;
    for (let j = 0; j < SEG_A; j++) {
      const th = (j / SEG_A) * Math.PI * 2;
      const cz = Math.cos(th);
      const y = Math.max(yBase, hairlineY(cz));
      const [x, yy, z] = ptAt(th, THREE.MathUtils.clamp(y, -0.235, 0.252));
      positions.push(x, yy, z);
      const n = new THREE.Vector3(x, Math.max(0.15, yy), z).normalize();
      normals.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < SEG_R - 1; i++) {
    for (let j = 0; j < SEG_A; j++) {
      const a = i * SEG_A + j, b = i * SEG_A + ((j + 1) % SEG_A);
      const c = (i + 1) * SEG_A + j, d = (i + 1) * SEG_A + ((j + 1) % SEG_A);
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  const shell = new THREE.Mesh(geo, hairM);
  (shell.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  group.add(shell);
  if (style === 'bun') {
    group.add(blob(0.075 * hw, 0.075 * hh, 0.075 * hd, hairM, 0, 0.24 * hh, -0.155 * hd));
  }
  if (style === 'long') {
    // 长发：后背发片 + 两侧垂至胸前的发束（艾拉档案用，顾客乙档案已改发髻）
    const back = blob(0.17 * hw, 0.30 * hh, 0.07 * hd, hairM, 0, -0.12 * hh, -0.165 * hd);
    back.rotation.x = 0.15;
    group.add(back);
    for (const s of [-1, 1]) {
      const strand = taperedTube(
        [[s * 0.150 * hw, 0.12 * hh, 0.085 * hd], [s * 0.172 * hw, -0.12 * hh, 0.095 * hd],
         [s * 0.165 * hw, -0.36 * hh, 0.10 * hd], [s * 0.155 * hw, -0.52 * hh, 0.095 * hd]],
        (t) => 0.042 * hw * (1 - 0.35 * t), hairM, 20, 10);
      group.add(strand);
    }
    const hairBulk = profile.hairBulk ?? 1;
    if (hairBulk > 1) {
      // 大蓬长发（艾拉）：整组发壳沿头中心放大，先加两侧贴脸垂落的发束
      // 再统一缩放，坐标先按未缩放量级写、由组缩放落到最终位置。
      for (const s of [-1, 1]) {
        const lock = blob(0.052 * hw, 0.21 * hh, 0.052 * hd, hairM,
          s * 0.168 * hw, -0.27 * hh, 0.105 * hd);
        lock.rotation.z = s * 0.07;
        group.add(lock);
      }
      group.scale.setScalar(hairBulk);
    }
  }
  return group;
}

function buildCap(profile: CharacterProfile, hatM: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const hw = profile.headW, hh = profile.headH, hd = profile.headD;
  const dome = blob(0.205 * hw, 0.13 * hh, 0.205 * hd, hatM, 0, 0.155 * hh, -0.01 * hd);
  // 帽穹压扁读作棒球帽顶：blob 已把半径写进 scale，只能乘相对倍率，
  // 不能写 dome.scale.y=1 把单位球半径撑成 1（同上，2026-12-11 修复）。
  dome.scale.multiply(new THREE.Vector3(1, 0.85, 1));
  g.add(dome);
  const brim = mesh(new THREE.CylinderGeometry(0.20 * hw, 0.22 * hw, 0.028 * hh, 24, 1, false, -0.9, 1.8), hatM, 0, 0.125 * hh, 0.015 * hd);
  brim.rotation.y = Math.PI / 2 - 0.9 + Math.PI / 2;
  brim.scale.set(1, 1, 0.75);
  brim.rotation.x = 0.06;
  g.add(brim);
  const button = blob(0.03, 0.02, 0.03, hatM, 0, 0.285 * hh, -0.01 * hd);
  g.add(button);
  return g;
}

function buildStrawHat(profile: CharacterProfile, hatM: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const hw = profile.headW, hh = profile.headH, hd = profile.headD;
  const brim = mesh(new THREE.CylinderGeometry(0.31 * hw, 0.325 * hw, 0.022 * hh, 36), hatM, 0, 0.135 * hh, 0);
  brim.rotation.z = 0.05;
  g.add(brim);
  const crown = mesh(new THREE.CylinderGeometry(0.165 * hw, 0.19 * hw, 0.11 * hh, 28), hatM, 0, 0.20 * hh, 0);
  g.add(crown);
  const band = mesh(new THREE.TorusGeometry(0.185 * hw, 0.018 * hh, 8, 32),
    mat(0x6b5a48, 0.8), 0, 0.155 * hh, 0);
  band.rotation.x = Math.PI / 2;
  band.scale.set(1, 0.95, 1);
  g.add(band);
  return g;
}

function buildChefHat(profile: CharacterProfile, hatM: THREE.Material, scaleH: number): THREE.Group {
  const g = new THREE.Group();
  const hw = profile.headW, hh = profile.headH, hd = profile.headD;
  const band = mesh(new THREE.CylinderGeometry(0.20 * hw, 0.205 * hw, 0.09 * hh, 28), hatM, 0, 0.17 * hh, 0);
  g.add(band);
  const crown = mesh(new THREE.CylinderGeometry(0.175 * hw, 0.195 * hw, 0.20 * hh * scaleH, 28), hatM,
    0, (0.215 + 0.10 * scaleH) * hh, 0);
  g.add(crown);
  // 顶盖直接坐在帽冠顶面上（冠顶 y = (0.215+0.20*scaleH)*hh）：旧代码把扁椭球中心
  // 放在 (0.30+0.20*scaleH)*hh，scaleH=1 时比冠顶高 0.085*hh，加半高后探出约 0.13，
  // 截图里就是浮在头顶的一块白圆盘。改按 crown 顶面半径与高度贴合，只作收口圆角。
  const topY = 0.215 + 0.20 * scaleH;
  const top = blob(0.175 * hw, 0.012 * hh, 0.175 * hd, hatM, 0, (topY - 0.004) * hh, 0);
  g.add(top);
  return g;
}

function buildDiveMask(profile: CharacterProfile, o: HeadBuildOpts, up: boolean): THREE.Group {
  const g = new THREE.Group();
  const hw = profile.headW, hh = profile.headH, hd = profile.headD;
  const frameM = o.maskFrameMat || mat(0xf7c948, 0.45);
  const lensM = o.maskLensMat || mat(0xbfe6f2, 0.15, { transparent: true, opacity: 0.82 });
  const strapM = o.maskStrapMat || mat(0x6b7c88, 0.7);
  const eyeY = (up ? 0.135 : 0.030) * hh;
  // 灰带绕头一圈（椭圆环压在发盖外侧）
  const strap = mesh(new THREE.TorusGeometry(0.205, 0.020 * hh, 8, 36), strapM, 0, eyeY + (up ? 0.01 : 0), 0);
  strap.rotation.x = Math.PI / 2 - (up ? 0.35 : 0.05);
  strap.scale.set(hw * 1.02, hd * 1.02, 1);
  g.add(strap);
  const frame = new THREE.Group();
  // 黄框盒：前面宽（正面）+ 深度做足（侧面朝相机的大面板）
  const box = mesh(new THREE.BoxGeometry(0.235 * hw, 0.098 * hh, 0.215 * hd), frameM, 0, 0, 0.075 * hd);
  frame.add(box);
  // 正面镜片
  const lensF = mesh(new THREE.BoxGeometry(0.195 * hw, 0.068 * hh, 0.018 * hd), lensM, 0, 0, 0.190 * hd);
  frame.add(lensF);
  // 两侧镜片（侧视图里靠相机的一侧读出整块镜片）
  for (const s of [-1, 1]) {
    const lensS = mesh(new THREE.BoxGeometry(0.016 * hw, 0.068 * hh, 0.165 * hd), lensM, s * 0.122 * hw, 0, 0.070 * hd);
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
export function buildTorso(profile: CharacterProfile, clothM: THREE.Material, bellyM: THREE.Material | null, frontDir: 'front' | 'side'): THREE.Group {
  const g = new THREE.Group();
  const torsoGeo = new THREE.CapsuleGeometry(profile.torsoR, profile.torsoLen, 8, 24);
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
