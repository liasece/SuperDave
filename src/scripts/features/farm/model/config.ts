import type { GameData } from '../../../support/types.ts';
import type { LandPlotKind } from '../contracts.ts';

/* ---- 画布与农场常量 ---- */
export const W = 1280, H = 720;
export const PLOT_COUNT = 8;            // 海藻农场固定 8 块地（存档不足时补空地块）
export const MAX_POND_LEVEL = 5;        // 池塘扩建上限，每级容量 +2
export const KEEP_BREEDERS = 2;         // 一键收获时每种成鱼保留的繁殖数量
/* ---- 可步行场景常量（与 hubscene/village 同一套数值，两场景学一次就会用） ---- */
export const WALK_TOP = 520;            // 可行走纵深带上沿（y 越小越靠里，画得越小）
export const WALK_BOTTOM = 645;         // 可行走纵深带下沿（贴近画面底部路径）
export const MOVE_SPEED = 160;          // px/s，横向峰值速度：陆地行走新标定（画面高 160、景深 1 时每轮两步前进 85px、0.5s 一轮），与据点/村庄一致
export const PLAYER_START = { x: 220, y: 604 };
export const INTERACT_RANGE = 150;      // 靠近池塘/地块中心多远算「在跟前」（比村庄 112 略宽：目标本身很大）
export const INTERACT_FRONT = 62;       // 沿 y 向目标底边的额外容差：站在水箱/床面前缘即算跟前（半径判定见 nearTarget）
/* 养鱼场：6 个大水箱站在行走带后方一字排开，戴夫从水箱前走过。
 * 水箱（3D 组件 scene:farm_tank_<深度>，模型 3.4×3.0、宽高比 1.133）按 340×300 落地：
 * 底边 y=500 略高于行走带上沿 520，所以人物永远画在水箱前方、不穿模。 */
export const FISH_WORLD_W = 2400;
export const FISH_FIRST_X = 300, FISH_STEP_X = 360;
export const TANK_W = 340, TANK_H = 300, TANK_BOTTOM = 500;
/* 海藻田三维土床（scene:farm_bed，模型 2.6×1.9、宽高比 1.368）按 260×190 落地，
 * 底边落在水槽与床脚处；旧 2D 床面带 470..590 保留为逻辑带（卡片点击与作物落点仍由
 * farm-crops.ts 按 BED_Y..BED_Y+BED_H 承载），3D 床只替换视觉底座并把作物基线对齐到
 * 规格锚点 bedSoil 换算出的土面线。名牌板与土面线的落点都只认规格锚点，
 * 因为取景留边距会让任何手写分数都失真。 */
export const KELP_WORLD_W = 2500;
export const KELP_FIRST_X = 260, KELP_STEP_X = 300;
export const BED_W = 240, BED_H = 120, BED_Y = 470;
export const BED3D_W = 260, BED3D_H = 190;
export const BED3D_BOTTOM = 590;
/* ---- land 陆地院落（俯视斜面准等距，#95/#96）：整场一屏，相机恒 0 ----
 * 栅格坐标 (u,v)：u 向右下、v 向左下（经典斜面等距），
 * 屏幕 x = 640 + (u-v)*55，y = 168 + (u+v)*27.5；栅格域 u∈[0,10]、v∈[0,7]
 * 给出 x∈[255,1190]、y∈[168,636] 的院落面，上方留白给中央大木牌与石壁椰林。
 * u/v 只活在本会话（landU/landV），player.x/y 仍是屏幕落点（与鱼场口径同名兼容）。 */
export const LAND_WORLD_W = 1280;
export const LAND_ORIGIN_X = 640, LAND_ORIGIN_Y = 168;
export const LAND_TW = 55, LAND_TH = 27.5; // 半块菱形宽高（准等距：宽高比 2:1）
export const LAND_U_MAX = 10, LAND_V_MAX = 7;
/* land 地块布局表（下标与 S.farm.plots[0..7] 同序，kind 由此表默认）：
 * 0 左半大水田（paddy），1..7 右半畦阵：水耕/旱地/碎石交错，每块一类作物（#97/#98）。
 * 矩形为栅格坐标 [u0,v0]-[u1,v1]，绘制时按菱形四角拼面、点击判菱形包围盒。 */
export const LAND_PLOTS: Array<{ kind: LandPlotKind; label: string; u0: number; v0: number; u1: number; v1: number }> = [
  { kind: 'paddy', label: '水田', u0: 0.3, v0: 2.2, u1: 4.2, v1: 5.6 },
  { kind: 'hydro', label: '水耕畦', u0: 5.2, v0: 1.2, u1: 7.1, v1: 3.0 },
  { kind: 'dry', label: '旱地畦', u0: 7.5, v0: 1.2, u1: 9.4, v1: 3.0 },
  { kind: 'dry', label: '旱地畦', u0: 5.2, v0: 3.4, u1: 7.1, v1: 5.2 },
  { kind: 'gravel', label: '碎石畦', u0: 7.5, v0: 3.4, u1: 9.4, v1: 5.2 },
  { kind: 'hydro', label: '水耕畦', u0: 5.2, v0: 5.6, u1: 7.1, v1: 6.8 },
  { kind: 'dry', label: '旱地畦', u0: 7.5, v0: 5.6, u1: 9.4, v1: 6.8 },
  { kind: 'gravel', label: '碎石畦', u0: 0.3, v0: 5.9, u1: 2.2, v1: 6.8 },
];
/* 四地表配色（#97）：paddy 深褐水面、hydro 青绿水槽、dry 黄褐旱土、gravel 灰白碎石。 */
export const LAND_SURFACE: Record<LandPlotKind, { top: string; edge: string; line: string }> = {
  paddy: { top: '#4d3b26', edge: '#5d8a46', line: 'rgba(150,180,120,0.35)' },
  hydro: { top: '#3e6b63', edge: '#7d5c3d', line: 'rgba(190,230,220,0.35)' },
  dry: { top: '#b08d57', edge: '#8a6a42', line: 'rgba(90,65,35,0.4)' },
  gravel: { top: '#9a958c', edge: '#7d766c', line: 'rgba(70,65,58,0.45)' },
};
/* DATA 缺失时的兜底表，保证任何路径都能读字段而不抛错 */
export const FALLBACK_DATA = { fish: {}, crops: [], farmPonds: [], materials: {}, meta: {} } as unknown as GameData;
/* 池塘水色（按 DATA.farmPonds[].depth 取；未知深度退回浅海） */
export const POND_TINT: Record<string, [string, string]> = {
  shallow: ['#2c86a8', '#0e455c'],
  mid: ['#1a6386', '#0a3145'],
  deep: ['#123c56', '#05161f'],
};
/* 作物颜色与造型：crop.icon 若存在就画图标，否则按 id 画程序化像素海藻 */
export const CROP_COLOR: Record<string, string> = { kelp: '#63c76a', kelp2: '#2f9e5a', seagrape: '#9adf6a', coral: '#ff8a75' };
// 作物本体形态已下放 farm-crops.ts 的画布组件；本表只供粒子/飞包取色，保留口径。
/* 收获作物时附带的材料：让农场成为武器研发材料的一个稳定来源 */
export const CROP_MATERIAL: Record<string, string> = { kelp: 'shell', kelp2: 'shell', seagrape: 'shell', coral: 'mineral' };
/* 2D 兜底天空的单向飘云：与三维背景云（farm-backdrop.ts）同一口径向左漂移、
 * 绕屏宽轮播，不左右摇摆；形状为上下两排圆叠出的积云（下排冷灰作阴影面、
 * 上排纯白），峰略偏右。云层视差 0.35：屏上位置 = 相位 - 速度·时间 -
 * camera.x·(1-0.35)，再按 tile 宽取模绕回，绘在世界坐标里即自动跟镜头错层。
 * 位置完全由 elapsed 与相位常数确定性算出，不写游戏状态。 */
export const SKY_CLOUDS: Array<[number, number, number, number]> = [ // [相位, y, 体量, 速度 px/s]
  [90, 96, 1.12, 17],
  [430, 152, 0.78, 12],
  [770, 72, 0.68, 21],
  [1090, 130, 0.98, 15],
  [1390, 98, 0.88, 19],
  [340, 198, 0.6, 11],
];
export const CLOUD_PUFFS: Array<[number, number, number]> = [ // [dx, dy, r]，相对团心，按体量缩放
  [-32, 7, 19], [-11, 0, 26], [12, 2, 24], [31, 8, 16], // 底排
  [-19, -9, 18], [1, -14, 22], [19, -8, 15], [4, -24, 13], // 中顶排（峰在右上）
];
