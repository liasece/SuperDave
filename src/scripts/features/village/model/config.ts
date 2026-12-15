import { ARCADE_TRUST, VILLAGE_TRUST } from '../../../progression/unlocks.ts';
import type { VillagerDef } from '../../../support/types.ts';
import type { NpcSpot, VillagePiece } from '../contracts.ts';

export const W = 1280;                       // 画布逻辑宽（契约固定）
export const H = 720;                        // 画布逻辑高（契约固定）
export const WORLD_W = 1780;                 // 村庄横向总宽：比画布宽，相机跟随时有走路感
export const WALK_TOP = 520;                 // 可行走纵深带上沿（y 越小越靠里，画得越小）
export const WALK_BOTTOM = 642;              // 可行走纵深带下沿（贴地）
export const PLAYER_START = { x: 210, y: 604 };
export const CONFIG = {
  moveSpeed: 160,                     // px/s，村庄漫步速度：陆地行走新标定（画面高 160、景深 1 时每轮两步前进 85px、0.5s 一轮），与 hubscene/farm 同口径
  interactRange: 112,                 // 与 NPC/设施的交互半径（像素）
  villageUnlockTrust: VILLAGE_TRUST,              // 信任度到 2：S.village.unlocked 置 true，村庄正式开放
  smithTrust: 2,                      // 铁匠只服务已获得村庄认可的客人
  arcadeTrust: ARCADE_TRUST,
  trustBarMax: 10,                    // 画布信任度条的最大格数（数值本身不封顶）
  weaponMaxLevel: 5,                  // 武器强化上限，与 DATA.upgrades.*.max 保持一致
  rowStep: 62,                        // 任务/强化列表每行占用的纵向像素
  startCamera: 0,
};
/* 铁匠强化价目表：下标 = 当前等级 - 1（1→2 用 [0]）。
 * 用材料 + 现金双重门槛，让潜水采集（贝壳/金属碎片/矿物/珍珠）有去处。 */
export const UPGRADE_COST: { cash: number; mats: Record<string, number> }[] = [
  { cash: 3000,  mats: { shell: 2 } },
  { cash: 8000,  mats: { shell: 3, scrap: 1 } },
  { cash: 16000, mats: { scrap: 3, mineral: 1 } },
  { cash: 30000, mats: { scrap: 5, pearl: 1 } },
];
/* NPC 站位：按 DATA.villagers 的顺序依次落座；人数超出时自动往右排。
 * 站位放在可行走带里，保证玩家能走到身边触发交互。 */
export const NPC_SLOTS = [
  { x: 340, y: 606 },
  { x: 800, y: 596 },
  { x: 1140, y: 610 },
  { x: 1300, y: 600 },
  { x: 1500, y: 610 },
];
/* 村庄固定设施：游戏厅入口与村口（离开村庄）。它们和 NPC 一样参与
 * 「靠近 → E」的交互，区别只是打开的面板/结束方式不同。 */
export const ARCADE: NpcSpot = { id: 'arcade', kind: 'arcade', name: '游戏厅', x: 1470, y: 600, role: '迷你游戏入口', desc: '' };
export const EXIT: NpcSpot = { id: 'exit',   kind: 'exit',   name: '村口',   x: 1700, y: 606, role: '离开村庄', desc: '' };
/* 巷道两侧的居民小屋（纯背景摆件，无交互）：baseY 比 NPC 小屋小一截表示退在巷后，
 * 与对应 NPC 小屋错开半个身位咬合，像沿巷排布的一排人家，而不是悬空的图标。 */
export const FILLER_HOUSES: VillagePiece[] = [
  { key: 'scene:village_hut_house2', x: 80,   baseY: 560, h: 148, aspect: 1.18 },
  { key: 'scene:village_hut_house',  x: 500,  baseY: 556, h: 140, aspect: 1.18, flip: true },
  { key: 'scene:village_hut_house2', x: 975,  baseY: 560, h: 146, aspect: 1.18, flip: true },
  { key: 'scene:village_hut_house',  x: 1305, baseY: 554, h: 138, aspect: 1.18 },
];
/* 路灯站位：沿巷每 280px 一盏，与旧 Canvas 灯笼同一节奏；左右交替镜像，
 * 因为曲臂都朝同一侧探出，镜像后灯臂朝向交替、摆动相位也不再整齐划一。 */
export const LANTERN_POST_XS = [160, 480, 760, 1040, 1320, 1580];
/* 墙边与空地散布道具（背后层，画在建筑之后、角色之前）：
 * 木桶木箱靠着铁匠铺与工坊的墙角，珊瑚海草填屋间空隙，蚌珠落在村长宅前水洼边。 */
export const BACK_PROPS: VillagePiece[] = [
  { key: 'scene:village_prop_kelp',  x: 95,   baseY: 572, h: 66, aspect: 0.96, flip: true },
  { key: 'scene:village_prop_crates', x: 262, baseY: 582, h: 64, aspect: 1.11, phase: 0.5 },
  { key: 'scene:village_prop_coral', x: 232,  baseY: 560, h: 56, aspect: 1.09 },
  { key: 'scene:village_prop_rocks', x: 660,  baseY: 562, h: 42, aspect: 1.84 },
  { key: 'scene:village_prop_crates', x: 715, baseY: 576, h: 58, aspect: 1.11 },
  { key: 'scene:village_prop_barrel', x: 882, baseY: 578, h: 62, aspect: 0.73 },
  { key: 'scene:village_prop_barrel', x: 1092, baseY: 574, h: 56, aspect: 0.73, flip: true },
  { key: 'scene:village_prop_clam',  x: 1218, baseY: 586, h: 50, aspect: 1.23 },
  { key: 'scene:village_prop_coral', x: 1388, baseY: 566, h: 54, aspect: 1.09, flip: true },
  { key: 'scene:village_prop_rocks', x: 1592, baseY: 570, h: 40, aspect: 1.84 },
];
/* 前景道具（画在角色之后，压住画面下沿）：个头矮，只盖脚踝一线，
 * 是「相机前还有一层海草」的前景提示；避开 NPC 与设施站位本身。 */
export const FRONT_PROPS: VillagePiece[] = [
  { key: 'scene:village_prop_coral', x: 185,  baseY: 670, h: 48, aspect: 1.09, flip: true },
  { key: 'scene:village_prop_kelp',  x: 565,  baseY: 680, h: 58, aspect: 0.96 },
  { key: 'scene:village_prop_rocks', x: 905,  baseY: 666, h: 36, aspect: 1.84 },
  { key: 'scene:village_prop_clam',  x: 1262, baseY: 674, h: 44, aspect: 1.23 },
  { key: 'scene:village_prop_coral', x: 1525, baseY: 676, h: 50, aspect: 1.09 },
  { key: 'scene:village_prop_kelp',  x: 1695, baseY: 668, h: 54, aspect: 0.96, flip: true },
];
/* 缺 DATA.villagers 时的兜底名单：保证场景里始终有可交互的人，
 * 而不是一张空背景。名字与 id 与 game-data.ts 的正式表保持一致。 */
export const FALLBACK_VILLAGERS: VillagerDef[] = [
  { id: 'kobura', name: '柯布拉', char: 'kobura', role: '无人机解锁', desc: '' },
  { id: 'smith',  name: '铁匠',   char: 'smith', role: '武器强化', desc: '' },
  { id: 'elder',  name: '村长',   char: 'elder', role: '任务发布', desc: '' },
];
/* 本模块的文案表。GAME_SPEC 要求中文文案集中在 game-data.ts，但本次
 * 任务只允许新增 village.ts，所以村庄专属对白放在这里，按 id 取用。 */
export const LINES = {
  welcome(elder: string) {
    return [
      { name: elder, text: '站住，陆地人。鲛人村不接待空手的客人。' },
      { name: '戴夫', text: '我带了胆子，也带了力气，够不够？' },
      { name: elder, text: '先去浅海抓十条沙丁鱼，再帮村里跑几趟腿。信任度到了 2，铁匠和游戏厅自然会考虑对你开门。' },
    ];
  },
  elderIntro: '村里的事，靠信任说话。完成委托能提升信任度，信任度到了，全村都给你方便。',
  koburaIntro: '无人机是我用沉船零件拼出来的，只交给能打赢巨镰帝王蟹的人。',
  smithIntro: '把材料带来，我就能把你的家伙事儿再打磨一个档次。',
  arcadeLocked: '游戏厅的灯亮着，可看门的老龟只放信任度 5 以上的客人进去。',
  arcadeOpen: '机器都通着电。直接点一台机器就能开玩（会离开村庄进游戏厅）。',
  noQuestData: '任务数据缺失，村里暂时没有委托可接。',
  noQuestMore: '暂时没有新的委托，先去海里闯闯再来。',
  exitConfirm: '你离开了鲛人村。',
  help: [
    '方向键 / WASD 在村里走动，靠近人或设施按 E 交互。',
    'T 随时打开任务板；面板里按数字键选择对应条目，ESC 关闭。',
    '信任度来自任务奖励：主线「浅海丰收」+1，支线「海底采集者」+1，Boss 任务 +2。',
    '信任度 2 解锁村庄与铁匠，信任度 5 解锁游戏厅；柯布拉的无人机看「第一次 Boss」是否完成。',
  ],
};
