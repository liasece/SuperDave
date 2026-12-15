/** 行走带决定了栈道边线。两端码头复用同一个模型，各自占用一个入口。 */
export const W = 1280, H = 720;
export const WORLD_W = 4350;
export const WALK_TOP = 500, WALK_BOTTOM = 642;

export interface BuildingDef {
  id: string;
  name: string;
  x: number;
  y: number;
  panel?: string;
  goto?: string;
  hint: string;
  title?: string;
  sub?: string;
}

export const BUILDINGS: BuildingDef[] = [
  /* 抵达区 */
  { id: 'entrance', name: '入口牌', x: 120,  y: 604, goto: 'hub',    hint: '据点入口' },
  { id: 'dock',     name: '南埠码头', x: 370,  y: 600, goto: 'dive',   hint: '出海潜水' },
  { id: 'shop',     name: '装备商店', x: 620,  y: 604, panel: 'shop',     hint: '买氧气瓶/脚蹼/灯/载重箱' },
  /* 生产区：陆(田)与水(塘)双农场相邻，工坊紧跟——种养、锻造同一片后街 */
  { id: 'farm',     name: '养鱼场',   x: 870,  y: 604, goto: 'farm',   hint: '去养鱼场' },
  { id: 'landfarm', name: '陆地农场', x: 1120, y: 604, goto: 'landfarm', hint: '去陆地农场（种地）' },
  { id: 'workshop', name: '武器工坊', x: 1370, y: 604, panel: 'weapons',  hint: '研发新武器 · 强化 · 装备' },
  /* 商贸区 */
  { id: 'amulet',   name: '护符摊',   x: 1620, y: 604, panel: 'amulets',  hint: '买护符 · 装备护符' },
  { id: 'material', name: '材料行',   x: 1870, y: 604, panel: 'materials', hint: '卖掉背包里的材料' },
  /* 休闲区 */
  { id: 'arcade',   name: '游戏厅',   x: 2120, y: 604, panel: 'minigames', hint: '选柜进迷你游戏' },
  { id: 'restaurant', name: '寿司店', x: 2370, y: 604, goto: 'restaurant', hint: '开门营业' },
  { id: 'camera',   name: '相机馆',   x: 2620, y: 604, panel: 'camera',   hint: '拍照指南 · 照片册' },
  /* 生活区 */
  { id: 'codex',    name: '图鉴书屋', x: 2870, y: 604, panel: 'codex',    hint: '看捕获图鉴' },
  { id: 'board',    name: '任务板',   x: 3120, y: 604, panel: 'quests',   hint: '接取村庄委托' },
  { id: 'sleep',    name: '睡觉牌',   x: 3370, y: 604, panel: 'sleep',  hint: '回房睡觉，推进一天' },
  /* 远行区：渡口—村庄入口—出海码头，街尾出海的闭环 */
  { id: 'ferry',    name: '鲛人村渡口', x: 3620, y: 604, goto: 'village', hint: '坐渡船去鲛人村' },
  { id: 'village',  name: '村庄入口', x: 3870, y: 604, goto: 'village', hint: '去鲛人村' },
  { id: 'dock',     name: '出海码头', x: 4120, y: 604, goto: 'dive',   hint: '出海潜水' },
];

// 模型渲染与交互共用入口横坐标。高度按各自的宽高比换算，保留建筑之间的通道。
export const HUB_LAYOUT: Record<string, { key: string; baseY: number; h: number; aspect: number; flip?: boolean; phase?: number }> = {
  entrance: { key: 'scene:hub_entrance', baseY: 516, h: 143, aspect: 1.315 },
  dock: { key: 'scene:hub_building_dock', baseY: 516, h: 147, aspect: 1.281 },
  shop: { key: 'scene:hub_building_shop', baseY: 516, h: 158, aspect: 1.189 },
  farm: { key: 'scene:hub_building_farm', baseY: 516, h: 158, aspect: 1.188 },
  landfarm: { key: 'scene:hub_building_landfarm', baseY: 516, h: 158, aspect: 1.188 },
  workshop: { key: 'scene:hub_building_workshop', baseY: 516, h: 217, aspect: 0.867 },
  amulet: { key: 'scene:hub_building_amulet', baseY: 516, h: 158, aspect: 1.187 },
  material: { key: 'scene:hub_building_material', baseY: 516, h: 158, aspect: 1.188 },
  arcade: { key: 'scene:hub_building_arcade', baseY: 516, h: 158, aspect: 1.188 },
  restaurant: { key: 'scene:hub_building_restaurant', baseY: 516, h: 158, aspect: 1.187 },
  camera: { key: 'scene:hub_building_camera', baseY: 516, h: 159, aspect: 1.186 },
  codex: { key: 'scene:hub_building_codex', baseY: 516, h: 158, aspect: 1.188 },
  board: { key: 'scene:hub_building_board', baseY: 516, h: 158, aspect: 1.187 },
  sleep: { key: 'scene:hub_building_sleep', baseY: 516, h: 202, aspect: 0.933 },
  ferry: { key: 'scene:hub_ferry', baseY: 516, h: 191, aspect: 0.983 },
  village: { key: 'scene:hub_building_village', baseY: 516, h: 158, aspect: 1.188 },
};
