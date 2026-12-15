import { SCROLL, WORLD_W, SURFACE_Y } from '../../../data/reef.ts';
import type { BossConfig } from '../contracts.ts';

/* ---- 世界常量 ---- */
export const W = 1280, H = 720;
/* 下潜起始点：整张地图的水平中心。用户 2026-12-11 两次纠正——船和角色都要出生在
 * 地图中间，不能贴着世界左边界（旧值 300 让入场画面被相机左钳制，角色偏在屏幕左侧）。
 * 角色、船、无人机初值与出水收尾的靠船方向都从这里取值，不再各写一个数字。
 * 两倍地图后 SPAWN_X 自动变为 3840，入场相机仍恰好让船与角色落在画面正中。 */
export const SPAWN_X = WORLD_W / 2;                    // 3840
/* 玩法钳位（不可改动）：逻辑钳位线就是 SURFACE_Y-30，与 0b4e7d1 原版
 * 一致；回氧判定 atSurface = player.y <= SURFACE_Y+26 依赖「上浮能把
 * 中心压进这条带」，钳位若下移（如曾试的 +37）玩家永远到不了回氧深度
 * （2026-12-11 用户实测「无法上浮到水面呼吸」）。水面漂浮的视觉高度
 * 只许在绘制层偏移（见 drawPlayer 的 FLOAT_DRAW_DY），逻辑坐标一律
 * 不碰——深度、回氧、破水涟漪触发全走 player.y。 */
export const SURFACE_CLAMP_TOP = SURFACE_Y - 30;
/* 漂浮绘制下沉量（第1条，仅绘制）：漂浮时把精灵往下画多少 px。
 * 旋转几何（120×96 帧、内容 bbox (13,7)-(101,71)、漂浮角 -0.95rad）：
 * 身体顶端在中心上方约 62px、脚蹼底约 +47px；头盔旋转后落在
 * 中心上方约 54px。逻辑中心钳在 SURFACE_Y-30 时，未偏移绘制顶端
 * 在水线上约 92px（整身离水面穿帮）；下沉 67px 后顶端落在水线
 * 上约 25px（头盔出水）、脚蹼底在水线下约 4px——骑在水线。前一版
 * 把这 67px 做成了逻辑钳位（SURFACE_Y+37）导致无法回氧，故收回
 * 逻辑层、只留绘制层。波浪升沉 ±4px 叠加其上不改此结论。 */
export const FLOAT_DRAW_DY = 67;
/* ---- 玩家/鱼叉常量（数值平衡入口） ---- */
/* 玩家常量（演示校准，#370/#373/#374）：速度/鱼叉/无敌/回氧/氧尽扣血均为手调演示值，
 * 原作有无氧尽扣血已核（原作氧气耗空后直接扣心，本仓 10/s 为演示节奏近似）；
 * oxygenMax 100+(lv-1)*40 与 HP 上限 3 心均为演示刻度，非原作逐级表（#373/#374）。 */
export const PLAYER = {
  baseSpeed: 260,          // px/s，fins 每级 +12%（演示）
  harpoonSpeed: 900,       // 演示
  harpoonRadius: 26,       // 演示
  invulnTime: 1.5,         // 演示（秒）
  surfaceRegen: 30,        // 水面氧气回复 /s（演示）
  drownDps: 10,            // 氧尽后每秒扣血（演示节奏，#370）
};
/* ---- 鱼体型（按稀有度定档） ----
 * 源图是 60x36 格（见 docs/spec/HANDWRITTEN_ART.md），必须按源图的整数倍
 * 绘制：非整数倍时相邻格之间会混入一条半透明细线，看起来像长方形描边，
 * 这是 2026-12-10 修复的像素缝问题（实测见 docs/spec/ASSETS.md「像素缝」）。
 * 240:140 不是 60:36 的整数倍，旧表 84/165/210 与它都不是整数倍，
 * 现统一为 2x/3x/4x：120x72、180x108、240x144。 */
/* 体型定标（#136/#148/#149，原作图01「人大于鱼群、小于鲨鱼」层级）：戴夫绘制宽 120px、
 * 鲨约屏宽 1/5（1280 的 1/5 ≈ 256）、人鲨约 3:1。旧表 120/180/240/300 使最常见鱼与戴夫同宽、
 * 稀有鱼反超戴夫两倍；现压为 60/84/108/120（仍是源图 60 宽的整数倍 1x/1.4x…取整像素，
 * 高随 36/60 同比），普通鱼一律小于主角。Boss 鲨保留 540 而与野游鲨拆开记账（见 BOSS_SIZE 下注）。 */
export const SIZE_BY_RARITY: Record<number, number> = { 1: 60, 2: 84, 3: 108, 4: 120 };
/** 野游鲨宽（px）：屏宽 1280 的 1/5 ≈ 256，取源图整数倍 240（4x60）；巡游鲨用此宽，与 Boss 位 540 分表（#135/#136）。 */
export const PATROL_SHARK_W = 240;
export const PIT_ROLL_X = SCROLL.x;
/** 鱼背常驻红瞄准点半径（px）：原作图02鲨背红点；野游鲨与 Boss 鲨共用同一常驻标记，Boss 蓄力提示另行分开（#137）。 */
export const SHARK_TARGET_R = 7;
/** 三带目标鱼数（演示校准，#151/#378）：浅密深疏，与 zones danger（0.4/1.0/2.0）同向——danger 越高在场实体越少，
 *  深带多用不可交互剪影补群感。数值待用户以鱼种带为准重切（#43）后同步回调。 */
export const ZONE_FISH_TARGET: Record<string, number> = { shallow: 14, mid: 10, deep: 7 };
/* ---- Boss 配置：hp/速度/召唤物/掉落；phases>1 表示多阶段 ---- */
export const BOSSES: Record<string, BossConfig> = {
  kingcrab: {
    hp: 30, speed: 120, chargeSpeed: 520, summonEvery: 7, phases: 1,
    summonIds: ['sardine', 'jellyfish', 'crab'],
    contactDamage: 2, lootFish: 'kingcrab', lootCount: 1, lootCash: 30000,
    intro: '巨镰帝王蟹',
  },
  megalodon: {
    hp: 45, speed: 170, chargeSpeed: 640, summonEvery: 6, phases: 1,
    summonIds: ['lanternfish', 'fangtooth'],
    contactDamage: 3, lootFish: 'megalodon', lootCount: 1, lootCash: 80000,
    intro: '巨齿鲨',
  },
  giantaniso: {
    hp: 24, speed: 140, chargeSpeed: 480, summonEvery: 5, phases: 3,
    summonIds: ['clownfish', 'bluetang', 'angelfish'],
    contactDamage: 2, lootFish: 'giantaniso', lootCount: 2, lootCash: 40000,
    intro: '三阶段巨奇虾',
  },
  greatwhite: {
    hp: 40, speed: 190, chargeSpeed: 700, summonEvery: 8, phases: 1,
    summonIds: ['yellowtail', 'moray'],
    contactDamage: 3, lootFish: 'greatwhite', lootCount: 3, lootCash: 50000,
    intro: '限定大白鲨',
  },
  giantsquid: {
    hp: 36, speed: 135, chargeSpeed: 560, summonEvery: 6, phases: 1,
    summonIds: ['squid'],
    contactDamage: 3, lootFish: 'giantsquid', lootCount: 2, lootCash: 45000,
    intro: '大王鱿鱼',
  },
};
/* Boss 同理用源图（60x36）的整数倍：7x/9x/8x/9x。旧值 430/540/460/520
 * 不是整数倍，Boss 在画面上同样有细线，且比普通鱼更显眼。 */
export const BOSS_SIZE: Record<string, number> = { kingcrab: 420, megalodon: 540, giantaniso: 480, greatwhite: 540, giantsquid: 480 };
export const TOOL_KEYS = ['drone', 'camera'];
/* ---- 刷鱼 ----
 * 只在相机附近 ±1.5 屏维持鱼群；超出就回收，进入就补充。
 * 稀有度权重 1/rarity^1.6，保证常见鱼为主、稀有鱼可遇不可求。
 */
/* 宝箱安全区禁刷半径（#138）：宝箱点无大型生物、砂面留空（图07 安全区三项）；
 *  普通鱼生成点落在任一宝箱 260px 内即放弃该点（换点重试），Boss/野游鲨另有闸口（见 spawnGreatWhitePatrol）。 */
export const CHEST_SAFE_R = 260;
/* 水面上方天空的单向飘云：向左漂移绕屏轮播（与养鱼场、据点同方向），积云由
 * 两排圆叠形（下排冷灰阴影面、上排纯白）。屏上位置由 elapsed、相位常数与
 * camera.x 视差确定性算出；drawSurface 里裁到水面以上条带内再画，不写状态。 */
export const SURFACE_CLOUDS: Array<[number, number, number, number]> = [ // [相位, 高出水面 px, 体量, 速度 px/s]
  [150, 92, 0.8, 13],
  [540, 62, 0.58, 18],
  [910, 112, 0.7, 11],
  [1250, 74, 0.54, 16],
];
export const SURFACE_CLOUD_PUFFS: Array<[number, number, number]> = [ // [dx, dy, r]，相对团心
  [-32, 7, 19], [-11, 0, 26], [12, 2, 24], [31, 8, 16],
  [-19, -9, 18], [1, -14, 22], [19, -8, 15], [4, -24, 13],
];
