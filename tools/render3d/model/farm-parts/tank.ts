/**
 * farm-parts/tank.ts — 养鱼场【水箱组件】：木架 + 玻璃缸 + 缸内造景 + 过滤/气泡/顶灯 + 顶梁名牌。
 * 正交侧视建模：相机在 +Z、正面朝相机，+X 右、+Y 上，原点在整体包围盒中心。
 * 整体包围盒宽 3.4（x∈[-1.7,1.7]，顶梁宽 3.4 与过滤盒盖右缘共同锚定）、
 * 高 3.0（y∈[-1.5,1.5]，脚垫底 -1.5、名牌背板顶 1.5），宽高比约 1.133，
 * 游戏里按约 340×300px 显示，替换 farm.ts 手画的矩形水箱。
 *
 * 叠字锚点（模型坐标，唯一来源 TANK_NAMEPLATE_ANCHOR，随规格 anchors.tankNameplate
 * 进入运行时；运行时取景带 1.12 倍边距，场景层必须经渲染层换算到画布像素，
 * 不能把模型坐标分数直接乘画布尺寸）：
 * - 名牌板（正面浅木板 1.50×0.30）：中心 (0, 1.345)；其后背板略大一圈，
 *   顶缘即包围盒顶边。
 * - 玻璃开口由锚点 tankGlass 的 x/y/w/h 给出；水体上沿 y=0.42、下沿 y=-0.58。
 *
 * 动画节点（只建组，增量由主 Agent 在 poseAnim 注册；基姿恒等、phase=0 增量须为 0）：
 * - tankValve   泵箱阀门轮组，原点 = 轮中心 (1.02,-0.985,0.365)，绕 Z 自转（杆/辐/轮毂同组，杆在轴线上不偏摆）。
 * - tankStream  出水口水流组，原点 = 出水管口 (1.20,0.52,0.20)，绕管口小摆/缩放自管口生长。
 * - tankBubbles 气泡列组，原点 = 气石顶面中心 (1.22,-0.40,0.14)，整列上行小位移+微摆。
 * - tankSurface 水面组，原点 = 水面中心 (0,0.42,-0.10)，上下微沉浮。
 * - tankLight   顶灯条组，原点 = 灯条顶部悬挂中心 (-0.18,1.02,0.04)（贴顶梁下缘），绕悬挂点轻摆/脉冲。
 * - tankPlant0/1/2 三簇水草组，原点 = 各簇根部 (∓1.08 / -0.22, -0.455, z 0.03/0.10/0.05)，绕根摆动。
 * locked（干缸）时不建 tankStream/tankBubbles/tankSurface 三组（无水即无流、无泡、无水面），
 * 其余组照常；poseAnim 按名查找，缺组即无操作，主 Agent 无需为 locked 特判这三组。
 *
 * palette 键（p 可覆盖）：wood 木架色、woodDark 深木色、water 水体主色（给出时由其明暗派生亮/深/面三层，
 * 覆盖 depth 分层）、frame 铁框色。缺省：wood 0xb36c48、woodDark 0x773f37、frame 0x147887。
 * opts 键：depth 'shallow'|'mid'|'deep'（缺省 shallow，口径同 farm.ts POND_TINT 未知退浅海）、
 * locked=true 干缸（无水/无气泡/水草蔫暗垂叶/玻璃发灰/灯条熄灭）。
 * 水体分层参考 POND_TINT 渐变：每档用「亮层（近上色）+ 主层（tint 上色）+ 深层（tint 下色）」连续渐变表达。
 */
import * as THREE from 'three';
import { farmBeam, horizon } from '../finish.ts';
import { mat, mesh, blob, stone, fin, taperedTube } from '../base.ts';

/** 叠字锚点（模型坐标）：名牌板中心与尺寸、玻璃净空矩形。
 *  几何建造与运行时叠字共用这一份常量：改牌位或牌高时只改这里，
 *  清单条目会把锚点写入模型规格，场景层只消费换算后的画布坐标。 */
export const TANK_NAMEPLATE_ANCHOR = { x: 0, y: 1.345, w: 1.5, h: 0.3 };
export const TANK_GLASS_ANCHOR = { x: -1.43, y: -0.035, w: 2.86, h: 1.23 };

/** 水箱三档水色：bright 近水面亮层、main 主层（即 POND_TINT 上色）、deep 底部深层（即 POND_TINT 下色）、surface 水面亮色。 */
const WATER_TINT: Record<string, any> = {
  shallow: { bright: 0x53ebdc, main: 0x26b3c3, deep: 0x196897, surface: 0xa8d8e8 },
  mid: { bright: 0x26b3c3, main: 0x197cb7, deep: 0x0a3145, surface: 0x8fc4dc },
  deep: { bright: 0x407bc3, main: 0x37368a, deep: 0x272251, surface: 0x6fa8c4 },
};

/** 养鱼场水箱：木架支腿与搁板、玻璃缸体与分层水体、缸内沙石/水草/陶瓷躲避屋、过滤出水与气泡、顶灯与名牌板。 */
export function buildFarmTank(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const locked = !!opts.locked;
  // 水色：p.water 给出时由其明暗派生三层（亮层提亮、深层压暗、水面提亮更多），否则按 depth 取 POND_TINT 分层
  const shade = (hex: any, l: number) => {
    const c = new THREE.Color(hex);
    c.offsetHSL(0, 0, l);
    return c.getHex();
  };
  const tint = p.water !== undefined && p.water !== null
    ? { bright: shade(p.water, 0.14), main: p.water, deep: shade(p.water, -0.16), surface: shade(p.water, 0.38) }
    : (WATER_TINT[String(opts.depth || 'shallow')] || WATER_TINT.shallow);

  const woodM = mat(p.wood ?? 0xb36c48, 0.72);
  const woodDarkM = mat(p.woodDark ?? 0x773f37, 0.78);
  const woodLightM = mat(0xd9b98a, 0.7); // 名牌板与顶梁嵌板的浅木（留白底色，固定浅色不受 wood 覆盖影响，保证后续 2D 叠字对比）
  const plateM = mat(0xe6cb9e, 0.65);
  const frameM = mat(p.frame ?? 0x147887, 0.45, { metalness: 0.55 });
  const frameDarkM = mat(p.frame ?? 0x225167, 0.5, { metalness: 0.55 });
  const rivetM = mat(0x8a97a3, 0.35, { metalness: 0.7 });
  const pipeM = mat(0x9fb6c2, 0.4);
  const darkHoleM = mat(0x1a120c, 0.95);

  const box = (parent: THREE.Object3D, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z = 0, rz = 0) => {
    const m = farmBeam(w, h, d, material, x, y, z);
    if (rz) m.rotation.z = rz;
    parent.add(m);
    return m;
  };
  const cylY = (parent: THREE.Object3D, rTop: number, rBot: number, h: number, material: THREE.Material, x: number, y: number, z = 0) => {
    const m = mesh(new THREE.CylinderGeometry(rTop, rBot, h, 16), material, x, y, z);
    parent.add(m);
    return m;
  };
  const cylZ = (parent: THREE.Object3D, r: number, h: number, material: THREE.Material, x: number, y: number, z = 0) => {
    const m = mesh(new THREE.CylinderGeometry(r, r, h, 12), material, x, y, z);
    m.rotation.x = Math.PI / 2;
    parent.add(m);
    return m;
  };

  /* ---------- 1. 木架：四腿 + 脚垫 + 承缸板 + 搁板 + 撑条 ---------- */
  // 脚垫压在包围盒底边（底面 y=-1.5），四腿坐垫上、顶进承缸板；后腿 x 内收 0.11、z 后撤，
  // 正交侧视里后腿在前腿内侧露一线，暗示纵深（纯 z 偏移在正交下看不见，必须带 x 内收才读得出来）
  const footM = woodDarkM;
  for (const sx of [-1, 1]) {
    box(g, 0.24, 0.06, 0.24, footM, sx * 1.40, -1.47, 0.24);
    box(g, 0.24, 0.06, 0.24, footM, sx * 1.29, -1.47, -0.26);
    // 前腿：宽 0.16、高 0.82（y -1.44..-0.62），正面一道深木纹压线
    box(g, 0.16, 0.82, 0.16, woodM, sx * 1.40, -1.03, 0.24);
    box(g, 0.03, 0.6, 0.012, woodDarkM, sx * 1.40 - 0.03, -1.05, 0.323);
    // 后腿：同高同粗，x 内收、z 后撤 0.5，在前腿内侧露线
    box(g, 0.16, 0.82, 0.16, woodM, sx * 1.29, -1.03, -0.26);
  }
  // 承缸板：托住缸底的一整块深木板（顶面 y=-0.62 与腿顶齐平），前面加一道浅木围裙板与两枚铁搭扣
  box(g, 3.24, 0.14, 0.72, woodDarkM, 0, -0.69, 0);
  box(g, 3.24, 0.16, 0.04, woodM, 0, -0.70, 0.37);
  for (const sx of [-1, 1]) box(g, 0.10, 0.07, 0.02, frameM, sx * 1.2, -0.70, 0.395);
  // 中间搁板：横贯四腿的薄板（顶面 y=-1.155），前缘五道板缝竖线示意拼板；泵箱与杂物都坐这块板上
  box(g, 2.80, 0.07, 0.58, woodM, 0, -1.19, 0);
  for (let i = 0; i < 5; i++) box(g, 0.025, 0.05, 0.01, woodDarkM, -1.0 + i * 0.5, -1.19, 0.295);
  // 撑条：前面一条横撑在搁板下方连两条前腿；侧面用变径管思路的圆木撑从前腿斜连到后腿（投影短、只露头）
  box(g, 2.64, 0.11, 0.07, woodDarkM, 0, -1.37, 0.24);
  for (const sx of [-1, 1]) {
    g.add(taperedTube(
      [[sx * 1.40, -1.37, 0.24], [sx * 1.345, -1.37, -0.01], [sx * 1.29, -1.37, -0.26]],
      () => 0.045, woodDarkM, 8, 8,
    ));
  }
  // 背面斜撑：后平面一条斜木从左上到右下，穿过搁板层在缝隙里露头，补站体纵深
  g.add(taperedTube([[-1.29, -0.78, -0.26], [0, -1.07, -0.26], [1.29, -1.36, -0.26]], () => 0.04, woodDarkM, 12, 8));
  // 搁板左端杂物：一只塑料桶（半圆提手朝相机）+ 一只小瓶，填空位也交代养鱼日常
  const bucketM = mat(0x3f7d8c, 0.55);
  cylY(g, 0.10, 0.085, 0.17, bucketM, -1.12, -1.07, 0.05);
  cylY(g, 0.088, 0.088, 0.015, mat(0x22303f, 0.6), -1.12, -0.982, 0.05);
  const handle = mesh(new THREE.TorusGeometry(0.085, 0.011, 8, 20, Math.PI), bucketM, -1.12, -0.985, 0.05);
  g.add(handle);
  cylY(g, 0.05, 0.055, 0.16, mat(0x9fc98a, 0.4), -0.88, -1.075, 0.12);
  cylY(g, 0.032, 0.032, 0.04, mat(0xf2e3c6, 0.5), -0.88, -0.975, 0.12);

  // 泵箱坐搁板右端（底面贴板顶 -1.155），前面板+指示灯，顶部一根短管上探承缸板把泵与缸连起来；
  // 阀门轮组（名 tankValve）原点落在轮中心：轮圈+三辐+轮毂同组朝 +Z，杆沿轴线回插泵箱正面，绕 Z 自转不甩杆
  const pumpM = mat(0x46606e, 0.5);
  const pumpDarkM = mat(0x2e404c, 0.55);
  box(g, 0.50, 0.34, 0.34, pumpM, 1.02, -0.985, 0.06);
  box(g, 0.54, 0.04, 0.38, pumpDarkM, 1.02, -0.80, 0.06);
  box(g, 0.40, 0.22, 0.02, pumpDarkM, 1.02, -0.985, 0.235);
  for (const dx of [-0.16, 0.16]) for (const dy of [-0.08, 0.08]) cylZ(g, 0.014, 0.015, rivetM, 1.02 + dx, -0.985 + dy, 0.248);
  g.add(blob(0.016, 0.016, 0.01, locked ? mat(0x8a8f7a, 0.5) : mat(0x7fe08a, 0.3, { emissive: 0x2f9e4f, emissiveIntensity: 0.5 }), 1.14, -0.93, 0.248));
  g.add(taperedTube([[1.20, -0.83, 0.06], [1.24, -0.73, 0.02], [1.22, -0.64, -0.02]], () => 0.03, pipeM, 10, 8));
  const valveG = new THREE.Group();
  valveG.name = 'tankValve';
  valveG.position.set(1.02, -0.985, 0.365);
  g.add(valveG);
  const valveM = mat(0xb84a32, 0.5);
  valveG.add(mesh(new THREE.TorusGeometry(0.105, 0.026, 10, 28), valveM, 0, 0, 0));
  for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) box(valveG, 0.19, 0.032, 0.028, valveM, 0, 0, 0, a);
  cylZ(valveG, 0.034, 0.05, frameDarkM, 0, 0, 0);
  cylZ(valveG, 0.026, 0.14, frameM, 0, 0, -0.08);

  /* ---------- 2. 玻璃缸体：铁框包角咬口 + 背板 + 分层水体 + 极淡玻璃 ---------- */
  // 外框 3.18×1.51（x±1.59、y -0.72..0.79）：上下框条满宽、左右框条夹在上下条之间，四角各一枚加厚包角块咬住转角，
  // 包角块前后都探出框体 0.03，并在正面点四颗铆钉；上下框条正面一排铆钉收口
  box(g, 3.18, 0.14, 0.62, frameM, 0, -0.65, 0);
  box(g, 3.18, 0.14, 0.62, frameM, 0, 0.72, 0);
  box(g, 0.14, 1.23, 0.62, frameM, -1.52, 0.035, 0);
  box(g, 0.14, 1.23, 0.62, frameM, 1.52, 0.035, 0);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    box(g, 0.22, 0.22, 0.68, frameDarkM, sx * 1.48, sy < 0 ? -0.61 : 0.68, 0);
    cylZ(g, 0.022, 0.02, rivetM, sx * 1.48, sy < 0 ? -0.61 : 0.68, 0.345);
  }
  for (const bx of [-1.35, -0.9, -0.45, 0, 0.45, 0.9, 1.35]) {
    cylZ(g, 0.016, 0.02, rivetM, bx, -0.65, 0.315);
    cylZ(g, 0.016, 0.02, rivetM, bx, 0.72, 0.315);
  }
  // 缸内背板：贴后框内侧的一整块深色板，正常时垫在水体面板之后只露边，干缸时整面露出来当缸底/背色
  box(g, 2.90, 1.23, 0.05, mat(locked ? 0x5f6a62 : tint.deep, 0.9), 0, 0.035, -0.23);
  // 把连续水色留在造景后方。鱼和气泡分别由场景与模型驱动，水面高度和名牌锚点保持不变。
  if(!locked)g.add(horizon(2.866,[[-.582,tint.deep],[-.15,tint.main],[.37,tint.bright],[.423,tint.surface]],-.119));
  const brass=mat(0xffbe62,.39);
  for (const side of [-1,1]){
    for(const y of [-.611,.683]) {
      box(g,.188,.192,.04,brass,side*1.48,y,.36);
      cylZ(g,.032,.022,frameDarkM,side*1.48,y,.385);
    }
    box(g,.024,1.124,.031,brass,side*1.56,.037,.327);
    box(g,.19,.062,.226,brass,side*1.4,-1.381,.237);
  }
  // 玻璃正片：极淡透明面只起反射存在感（opacity 0.10），不许挡住后面 2D 叠画的缸内鱼；
  // 斜高光条两宽一窄斜挂在上左与下右，干缸时整片发灰、反光压暗
  const glassM = mat(locked ? 0xa9b4b4 : 0xd6eef7, 0.15, { transparent: true, opacity: locked ? 0.18 : 0.10, depthWrite: false });
  box(g, 2.90, 1.23, 0.012, glassM, 0, 0.035, 0.29);
  const glareM = mat(locked ? 0xd8dcd8 : 0xeaf7ff, 0.15, { transparent: true, opacity: locked ? 0.08 : 0.2, depthWrite: false });
  const glareM2 = mat(locked ? 0xd8dcd8 : 0xeaf7ff, 0.15, { transparent: true, opacity: locked ? 0.06 : 0.13, depthWrite: false });
  box(g, 0.62, 0.11, 0.01, glareM, -0.85, 0.38, 0.305, -0.55);
  box(g, 0.40, 0.07, 0.01, glareM2, -0.48, 0.18, 0.305, -0.55);
  box(g, 0.22, 0.05, 0.01, glareM2, 0.95, -0.28, 0.305, -0.55);

  /* ---------- 3. 缸内造景：沙石层 + 三簇水草 + 陶瓷躲避屋 ---------- */
  // 沙层基条压在开口下沿，上面两排小扁球确定性铺开（位置/大小全用 i 的固定公式，不用 Math.random，保证每帧可复现）：
  // 前排大粒贴近相机、后排小粒垫底，颜色三色轮换，干缸时沙色整体往灰里压
  const sandCols = locked ? [0xb3a88f, 0x9d947e, 0x8a8474] : [0xd8c096, 0xbfae8e, 0x9a8f7a];
  const sandMats = sandCols.map((c) => mat(c, 0.9));
  box(g, 2.86, 0.14, 0.36, sandMats[1], 0, -0.51, 0.0);
  for (let i = 0; i <= 26; i++) {
    const rx = 0.052 + ((i * 29) % 4) * 0.008;
    g.add(blob(rx, rx * 0.55, rx * 0.8, sandMats[i % 3], -1.34 + i * 0.103, -0.445 + ((i * 37) % 3) * 0.01, 0.12 + ((i * 13) % 3) * 0.02));
  }
  for (let i = 0; i <= 20; i++) {
    const rx = 0.04 + ((i * 23) % 3) * 0.007;
    g.add(blob(rx, rx * 0.55, rx * 0.8, sandMats[(i + 1) % 3], -1.30 + i * 0.13, -0.462, -0.05 + ((i * 7) % 2) * 0.03));
  }
  g.add(stone(0.11, 0.07, 0.08, mat(0x8a8f94, 0.9), -1.28, -0.44, 0.08));
  g.add(stone(0.07, 0.045, 0.06, mat(0x9aa0a2, 0.9), -0.62, -0.455, 0.14));
  // 气石：右下角一枚灰扁石（气泡列的源头，后面 tankBubbles 原点就落在这块石的顶面中心）
  g.add(stone(0.15, 0.055, 0.08, mat(0x8a8f94, 0.9), 1.22, -0.475, 0.14));

  // 水草整簇：根部一团 + 五片叶 fin 向外扇开（配方同 scene 的 kelp：fin 长边作叶长、ang≈90° 立叶），
  // 中心叶多一条变径细管中肋顺叶向微弯；整簇包进以根部为原点的组（tankPlantN）供 poseAnim 绕根摆。
  // 干缸蔫草：叶色往橄榄灰压、叶长缩水、扇角放大垂头（角度 ×1.6 再各加外倒），读出缺水状态
  const plantDefs = [
    { x: -1.08, z: 0.03, len: 0.82, lean: -0.10, cols: [0x3e9a6a, 0x5da65a] },
    { x: -0.22, z: 0.10, len: 0.98, lean: 0.06, cols: [0x5da65a, 0x2f9e5a] },
    { x: 1.02, z: 0.05, len: 0.70, lean: -0.04, cols: [0x2f9e5a, 0x3e9a6a] },
  ];
  const wiltCols = [0x6a6b4a, 0x77704e];
  plantDefs.forEach((def, idx) => {
    const pg = new THREE.Group();
    pg.name = 'tankPlant' + idx;
    pg.position.set(def.x, -0.455, def.z);
    g.add(pg);
    const rootM = mat(locked ? 0x5a5a40 : 0x2e6b4a, 0.85);
    pg.add(blob(0.11, 0.05, 0.07, rootM, 0, 0.01, 0));
    const cols = locked ? wiltCols : def.cols;
    const leafMats = [mat(cols[0], 0.65), mat(cols[1], 0.65)];
    const offs = [-0.46, -0.24, 0, 0.24, 0.46];
    const lenKs = [0.72, 0.9, 1.0, 0.88, 0.7];
    offs.forEach((off, i) => {
      const ang = Math.PI / 2 + def.lean + off * (locked ? 1.6 : 1) + (locked ? Math.sign(off) * 0.18 : 0);
      const len = def.len * lenKs[i] * (locked ? 0.78 : 1) * (0.9 + 0.08 * Math.abs(Math.sin(idx * 3.1 + i * 2.4)));
      const wid = 0.13 + ((i * 31 + idx * 7) % 3) * 0.015;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      pg.add(fin(len, wid, 0.035, leafMats[i % 2], dx * len * 0.5, dy * len * 0.5 + 0.02, (i % 2) * 0.03 - 0.015, ang));
      // 中心叶中肋：根至叶梢的变径细管，顺叶向微弯（只给中心叶，省几何又够精致）
      if (i === 2) {
        const px = -dy, py = dx;
        const bend = def.lean * len * 0.3;
        pg.add(taperedTube(
          [[0, 0.02, 0.045], [dx * len * 0.5 + px * bend * 0.4, dy * len * 0.5 + py * bend * 0.4 + 0.02, 0.045], [dx * len + px * bend, dy * len + py * bend + 0.02, 0.03]],
          (t) => Math.max(0.006, 0.02 * (1 - t * 0.55)), leafMats[0], 10, 6,
        ));
      }
    });
  });

  // 陶瓷躲避屋（做精二选一就做它）：拱形 Extrude 一体成型、正面圆洞是真穿孔、洞后压一块深色内壁板，
  // 拱顶前缘一排小陶点收口、底下一块赭石基座压进沙层。屋宽 0.60、高约 0.50，坐在沙面偏右。
  const terraM = mat(0xb0653a, 0.8);
  const terraLightM = mat(0xc97e4f, 0.8);
  box(g, 0.68, 0.06, 0.40, mat(0x9a5630, 0.85), 0.44, -0.485, 0.06);
  const houseShape = new THREE.Shape();
  houseShape.moveTo(-0.30, 0);
  houseShape.lineTo(0.30, 0);
  houseShape.lineTo(0.30, 0.20);
  houseShape.absarc(0, 0.20, 0.30, 0, Math.PI, false);
  houseShape.lineTo(-0.30, 0);
  const doorHole = new THREE.Path();
  doorHole.absarc(0, 0.18, 0.115, 0, Math.PI * 2, true);
  houseShape.holes.push(doorHole);
  const house = mesh(
    new THREE.ExtrudeGeometry(houseShape, { depth: 0.32, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 20 }),
    terraM, 0.44, -0.52, -0.10,
  );
  g.add(house);
  cylZ(g, 0.115, 0.02, darkHoleM, 0.44, -0.34, -0.07);
  for (let i = 0; i <= 4; i++) {
    const a = (Math.PI * i) / 4;
    g.add(blob(0.045, 0.045, 0.04, terraLightM, 0.44 + Math.cos(a) * 0.30, -0.32 + Math.sin(a) * 0.30, 0.20));
  }

  /* ---------- 4. 过滤系统：右上外挂盒 + 出水管与水流 + 左侧进水管 ---------- */
  // 外挂过滤盒跨在右上框上：盒身高 0.60（y 0.60..1.20，顶盖到 1.25 越过上框沿），贴缸前右角挂出；
  // 正面一块浅色标贴、三道进气栅、边上一颗通电绿灯（干缸时绿灯灭成灰点，与泵箱指示灯同口径）
  const filterM = mat(0x2e4a56, 0.5);
  box(g, 0.48, 0.60, 0.34, filterM, 1.44, 0.90, 0.32);
  box(g, 0.52, 0.06, 0.38, mat(0x22363f, 0.55), 1.44, 1.22, 0.32);
  cylY(g, 0.05, 0.05, 0.05, frameDarkM, 1.30, 1.275, 0.32);
  box(g, 0.26, 0.15, 0.015, mat(0xe8f0f2, 0.5), 1.44, 1.04, 0.495);
  for (let i = 0; i < 3; i++) box(g, 0.30, 0.025, 0.015, mat(0x141e24, 0.6), 1.44, 0.80 + i * 0.05, 0.495);
  g.add(blob(0.018, 0.018, 0.01, locked ? mat(0x8a8f7a, 0.5) : mat(0x7fe08a, 0.3, { emissive: 0x2f9e4f, emissiveIntensity: 0.5 }), 1.615, 1.13, 0.50));
  // 出水管：自过滤盒底探出，先贴缸前框外侧下行再折进缸内，管口悬在水面上方（y 0.52，水面 0.42）；
  // 若管身直接穿上框条会被框前面板切断成两截，所以路由刻意贴着框前面（z 0.34）走完转弯再入缸，保证线条连续
  g.add(taperedTube(
    [[1.32, 0.80, 0.32], [1.26, 0.62, 0.38], [1.21, 0.56, 0.31], [1.20, 0.52, 0.20]],
    (t) => 0.042 - t * 0.008, pipeM, 20, 10,
  ));
  g.add(blob(0.04, 0.045, 0.04, frameDarkM, 1.20, 0.52, 0.20));
  // 出水水流组（名 tankStream）：原点落在管口，水柱自管口向下收细、根部水花四溅几滴，整组供 poseAnim 绕管口摆/脉冲
  if (!locked) {
    const streamG = new THREE.Group();
    streamG.name = 'tankStream';
    streamG.position.set(1.20, 0.52, 0.20);
    g.add(streamG);
    const streamM = mat(0xbfe8f7, 0.2, { transparent: true, opacity: 0.55, depthWrite: false });
    const jet = cylY(streamG, 0.016, 0.027, 0.11, streamM, 0, -0.055, 0);
    jet.castShadow = false;
    cylY(streamG, 0.008, 0.012, 0.10, mat(0xeaf7ff, 0.15, { transparent: true, opacity: 0.7, depthWrite: false }), 0, -0.05, 0);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.7;
      streamG.add(blob(0.022, 0.012, 0.016, streamM, Math.sin(a) * 0.055, -0.105, Math.cos(a) * 0.02));
    }
    streamG.add(blob(0.014, 0.018, 0.012, streamM, 0.05, -0.06, 0.01));
    streamG.add(blob(0.012, 0.015, 0.01, streamM, -0.04, -0.075, -0.01));
  }
  // 左侧进水管：贴左框前面下探到缸底，顶部抬到顶梁底缘挂住（像从顶部设备引下来的管），
  // 底端滤头一截带三道环的滤筒压进沙层；与出水管同色同径，左右成一对读出过滤回路
  g.add(taperedTube(
    [[-1.30, 0.94, 0.24], [-1.33, 0.70, 0.34], [-1.34, 0.52, 0.26], [-1.34, 0.10, 0.16], [-1.34, -0.34, 0.14]],
    (t) => 0.034 - t * 0.006, pipeM, 32, 10,
  ));
  box(g, 0.08, 0.10, 0.08, frameM, -1.31, 0.99, 0.18);
  cylY(g, 0.052, 0.052, 0.15, mat(0x4a565f, 0.6), -1.34, -0.40, 0.14);
  for (const ry of [-0.45, -0.405, -0.36]) cylY(g, 0.056, 0.056, 0.018, frameDarkM, -1.34, ry, 0.14);
  cylY(g, 0.02, 0.052, 0.05, mat(0x4a565f, 0.6), -1.34, -0.315, 0.14);

  /* ---------- 5-6. 气泡列与水面 ---------- */
  // 气泡列组（名 tankBubbles）：原点在气石顶面，九颗球沿上行线错落（x/z 用 i 的正弦/取模公式错开，大小同理），
  // 越上面越靠近水面（顶端 y≈0.32，距水面 0.42 还差一线，不穿出水面）；干缸无气源，整组不建
  if (!locked) {
    const bubG = new THREE.Group();
    bubG.name = 'tankBubbles';
    bubG.position.set(1.22, -0.40, 0.14);
    g.add(bubG);
    const bubM = mat(0xeaf7ff, 0.1, { transparent: true, opacity: 0.5, depthWrite: false });
    for (let i = 0; i < 9; i++) {
      const r = 0.016 + ((i * 31) % 4) * 0.007;
      const b = blob(r, r, r * 0.8, bubM, Math.sin(i * 2.3) * 0.035, i * 0.09, (((i * 17) % 3) - 1) * 0.025);
      b.castShadow = false;
      bubG.add(b);
    }
  }
  // 水面组（名 tankSurface）：原点在水面中心，薄长方体压在水体上沿再沿前缘点一排高光扁点；
  // 干缸时水体与水面一并消失，缸内只剩背板与沙石
  if (!locked) {
    const surfG = new THREE.Group();
    surfG.name = 'tankSurface';
    surfG.position.set(0, 0.42, -0.10);
    g.add(surfG);
    box(surfG, 2.86, 0.03, 0.10, mat(tint.surface, 0.25), 0, 0.005, -0.02);
    const surfHiM = mat(0xf4fcff, 0.2, { transparent: true, opacity: 0.85, depthWrite: false });
    for (const hx of [-1.15, -0.55, 0.05, 0.62, 1.05]) surfG.add(blob(0.07, 0.018, 0.03, surfHiM, hx, 0.025, 0.03));
  }

  /* ---------- 7-8. 顶灯条、立柱顶梁与名牌板 ---------- */
  // 立柱自上框两端立起托顶梁，柱脚正落在上框条顶面（y 0.79），柱顶插进顶梁下缘
  for (const sx of [-1, 1]) box(g, 0.14, 0.25, 0.36, woodDarkM, sx * 1.50, 0.915, -0.05);
  // 顶梁满宽 3.4 锚定包围盒左右边（x±1.7）：梁身木色、正面嵌一条浅木板、两端深色端盖、两颗梁栓点
  box(g, 3.40, 0.16, 0.46, woodM, 0, 1.10, -0.05);
  box(g, 3.24, 0.10, 0.03, woodLightM, 0, 1.10, 0.195);
  for (const sx of [-1, 1]) box(g, 0.08, 0.18, 0.48, woodDarkM, sx * 1.67, 1.10, -0.05);
  // 梁栓两颗落在嵌板两端（中间留给名牌板正投影区，不在板后硬塞看不见的栓）
  for (const bx of [-1.45, 1.45]) cylZ(g, 0.02, 0.02, rivetM, bx, 1.10, 0.215);
  // 顶灯条组（名 tankLight）：原点在悬挂顶中心（贴顶梁下缘 y 1.02)，灯壳吊在组下；
  // 发光面用浅黄亮色刻意画出发光感（正面亮条 + 底面亮条双露），两端深色卡扣盖、顶部两条吊带回插梁底；
  // 灯条长度收到 x -1.33..0.97，右端让开过滤盒（x≥1.20）不撞盒身。干缸时灯熄：亮面转灰黄、无自发光
  const lightG = new THREE.Group();
  lightG.name = 'tankLight';
  lightG.position.set(-0.18, 1.02, 0.04);
  g.add(lightG);
  const glowM = locked
    ? mat(0xbfae8e, 0.5)
    : mat(0xffe9a8, 0.3, { emissive: 0xffb84d, emissiveIntensity: 0.6 });
  box(lightG, 2.30, 0.09, 0.24, mat(0x3a4650, 0.45, { metalness: 0.4 }), 0, -0.05, 0);
  box(lightG, 2.16, 0.05, 0.015, glowM, 0, -0.055, 0.125);
  box(lightG, 2.16, 0.012, 0.20, glowM, 0, -0.098, 0);
  for (const sx of [-1, 1]) {
    box(lightG, 0.06, 0.11, 0.26, frameDarkM, sx * 1.17, -0.05, 0);
    box(lightG, 0.05, 0.06, 0.05, frameDarkM, sx * 0.95, 0.025, 0);
  }
  // 名牌板：顶梁之上坐一块空白浅木板（1.50×0.30，正面朝 +Z 整面留白给后续 2D 叠字），
  // 板后垫一块略大的深木背板露一圈边框；中心 (0,1.345) 即包围盒分数 (0.500,0.052)，背板顶缘与包围盒顶边齐平 (y=1.5)；
  // 四角各一颗钉头（十字勿画，圆钉点即可），板身距顶梁顶面只留背板落座，不再垫脚以免顶出 1.5
  box(g, 1.58, 0.32, 0.035, woodDarkM, TANK_NAMEPLATE_ANCHOR.x, TANK_NAMEPLATE_ANCHOR.y - 0.005, -0.015);
  box(g, TANK_NAMEPLATE_ANCHOR.w, TANK_NAMEPLATE_ANCHOR.h, 0.045, plateM, TANK_NAMEPLATE_ANCHOR.x, TANK_NAMEPLATE_ANCHOR.y, 0.03);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    cylZ(g, 0.021, 0.02, frameDarkM, sx * 0.63, TANK_NAMEPLATE_ANCHOR.y + sy * 0.095, 0.06);
  }

  return g;
}
