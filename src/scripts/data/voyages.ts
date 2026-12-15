import type { Voyage } from '../support/types.ts';

// 浮标与地形使用同一套世界坐标。顺序决定先后，玩家自行选择绕礁的水道。
export const STATIONS = {
  garden: { name: '花园口', x: 4200, y: 335 },
  pier: { name: '船锚台', x: 3430, y: 315 },
  channel: { name: '白沙井', x: 3870, y: 1020 },
  gate: { name: '西石门', x: 1490, y: 1220 },
  cape: { name: '落日岬', x: 970, y: 560 },
  cove: { name: '月牙湾', x: 2670, y: 535 },
  east: { name: '东风塔', x: 5380, y: 545 },
  strait: { name: '双子峡', x: 6780, y: 810 },
  vent: { name: '蓝烟囱', x: 5180, y: 1590 },
  shoal: { name: '流沙滩', x: 6790, y: 1690 },
  well: { name: '回声井', x: 4030, y: 1810 },
  wall: { name: '红珊瑚墙', x: 1610, y: 1880 },
  wreck: { name: '旧航道', x: 2110, y: 2580 },
  kelp: { name: '海藻林', x: 815, y: 2650 },
  tide: { name: '两潮口', x: 3810, y: 2260 },
  whale: { name: '鲸歌台', x: 5380, y: 2580 },
  trench: { name: '黑水沟', x: 3900, y: 3030 },
  bridge: { name: '琉璃桥', x: 2570, y: 3260 },
  arch: { name: '晶簇拱', x: 3990, y: 4360 },
  dusk: { name: '晚霞坡', x: 888, y: 3960 },
  spring: { name: '暖泉眼', x: 5500, y: 3700 },
  shelf: { name: '东悬台', x: 6850, y: 3320 },
  pearl: { name: '珍珠湖', x: 5860, y: 4450 },
  basin: { name: '星尘盆地', x: 2770, y: 4150 },
} as const;

export const REGIONS = ['珊瑚海岸', '沉船航道', '暮光海沟', '月湾大环航'];
export const LEG_COUNT = 10;
export type StationId = keyof typeof STATIONS;
// 调查已经完成时，渔获委托仍可指往目标鱼种的原生水层，避免重潜时导航消失。
export const FISHING_GROUNDS: Record<string, StationId[]> = {
  shallow: ['garden','pier','cove','east'],
  mid: ['well','vent','tide','wreck'],
  deep: ['trench','bridge','basin','arch'],
};
export type Survey = 'touch' | 'steady' | 'lens' | 'mixed';
export type CatchGoal = 'catch' | 'variety' | 'portrait' | 'special';
export type SupperGoal = 'reviews' | 'tips' | 'tea' | 'tables' | 'perfect' | 'sales' | 'signature';
export const supperNames = { reviews: '结账', tips: '小费', tea: '上茶', tables: '清桌', perfect: '三星菜', sales: '总收入', signature: '招牌菜结账' };
export const catchNames = { catch: '带回渔获', variety: '不同鱼种', portrait: '拍摄鱼种', special: '捕获' };
export const surveyNames = { touch: '靠近浮标', steady: '圈内停留 1.5 秒', lens: '圈内按 C 开相机，再按空格', mixed: '交替采样' };

function leg(name: string, route: StationId[], survey: Survey, fish: string, goal: CatchGoal,
  count: number, service: SupperGoal, quota: number, note: string) {
  return { name, route, survey, fish, goal, count, service, quota, note };
}

// 每组先引入一类观察任务，再用反向航线、跨层转场和营业要求组合考验。
export const LEGS = [
  leg('第一筐银光', ['pier','garden'], 'touch', 'sardine','catch',5,'reviews',3,'从船左边的沙台出发。沙丁鱼能单独做菜，配上青花鱼还能做握寿司。'),
  leg('双塔间的客人', ['garden','east','channel'], 'touch', 'mackerel','special',3,'tea',3,'东风塔在海面下方。客人入座后，先点订单气泡上茶。'),
  leg('红尾集市', ['cove','cape','gate'], 'touch', 'clownfish','variety',4,'sales',6500,'从月牙湾沿水面向西游。下潜时避开石门两侧的岩壁。'),
  leg('逆光剪影', ['east','strait','garden'], 'touch', 'jellyfish','portrait',3,'tables',2,'按 C 打开相机，等鱼游近再按空格。收起相机后就能继续捕鱼。'),
  leg('沙丘下的信', ['pier','gate','wall'], 'touch', 'crab','special',2,'reviews',5,'西石门下方有第二层水道。渔获太重时，可以先回港换装载箱。'),
  leg('海草间的来信', ['channel','cove','cape','pier'], 'touch', 'pufferfish','catch',10,'tips',4200,'任务板上的委托能增加村庄信任。海马可以在游戏厅登记。'),
  leg('两岸合影', ['strait','east','cove','gate'], 'touch', 'mackerel','portrait',4,'perfect',2,'从最东边沿水面折返。已经拍过的鱼种，本航次可以重新记录一次。'),
  leg('码头的午市订单', ['cove','channel','east','pier'], 'touch', 'mackerel','catch',9,'signature',2,'客人想吃醋青花。留两条青花鱼给晚市，客人吃完并结账才算数。'),
  leg('珊瑚卷品鉴会', ['garden','strait','vent','well','cove'], 'touch', 'clownfish','portrait',4,'signature',2,'先在浅水拍鱼群，再捕两条小丑鱼。客人会优先点珊瑚彩卷。'),
  leg('海岸长桌', ['cape','garden','strait','vent'], 'touch', 'sardine','variety',6,'tea',6,'气瓶不足时先回海面补氧。店里如果忙不过来，可以请艾拉倒茶。'),

  leg('温泉水样', ['channel','well','vent'], 'steady', 'squid','special',3,'reviews',6,'在浮标圈内停留，仪器才会收好水样。每完成一站都会补氧。'),
  leg('海藻林巡查', ['gate','wall','kelp','wreck'], 'steady', 'angelfish','catch',12,'tables',4,'海藻林位于地图西侧。回港后可以去海藻场播种，睡醒后作物就会生长。'),
  leg('遗失的罗盘', ['tide','wreck','gate','pier'], 'steady', 'yellowtail','variety',6,'sales',15000,'两潮口到旧航道之间有断崖。沿断崖北面绕过去。'),
  leg('烟囱里的蓝光', ['east','vent','shoal','whale'], 'steady', 'bluetang','portrait',4,'tips',7500,'从东侧双塔之间往下潜，再沿流沙滩折回鲸歌台。'),
  leg('八腕墨迹', ['well','whale','vent','channel'], 'steady', 'octopus','special',2,'perfect',3,'章鱼在中海游荡。做好三星菜后，可以用料理之火研究常做的菜。'),
  leg('沉船晚市', ['gate','wreck','tide','whale'], 'steady', 'lobster','catch',14,'tea',7,'旧航道和鲸歌台之间的水道较窄。提前升级脚蹼能节省氧气。'),
  leg('弯月回流', ['strait','shoal','whale','tide','well'], 'steady', 'moray','variety',7,'reviews',9,'东边的礁塔底部有暗道。离开鲸歌台后向西，从两潮口上浮。'),
  leg('井底的鲜味', ['gate','wall','wreck','tide','well'], 'steady', 'yellowtail','catch',15,'signature',3,'晚市预约了三份炙鰤握。沿水井捕鰤鱼，鱼不够时可以再潜一次。'),
  leg('白帆宴', ['east','shoal','vent','whale','wreck'], 'steady', 'squid','portrait',5,'signature',3,'船队想尝雪纹鱿鱼。记得给海藻林和旧航道的鱼留几张特写。'),
  leg('两海交汇', ['kelp','wreck','well','vent','strait'], 'steady', 'squid','special',5,'sales',23000,'把西侧的水样送往东侧。回到店里，空菜单会自动供应现有食材。'),

  leg('暮光初见', ['well','trench','bridge'], 'lens', 'lanternfish','portrait',5,'reviews',8,'进入圈内后，按 C 开相机并按空格给浮标拍照。鱼类特写需要单独拍。'),
  leg('鲸歌留影', ['vent','whale','shelf','spring'], 'lens', 'anglerfish','special',2,'tables',5,'鲸歌台下方是通往暖泉眼的石桥。手电能照亮深海。'),
  leg('失落的拱门', ['tide','trench','arch','basin'], 'lens', 'vampiresquid','catch',14,'tips',11000,'中央窄井直通海床。拍完晶簇拱，沿着岩桥底部往西走。'),
  leg('银带追光', ['wall','wreck','bridge','dusk'], 'lens', 'oarfish','variety',7,'perfect',3,'从旧航道往西沿崖壁下潜。皇带鱼游速快，先观察它的转向。'),
  leg('湖底的月亮', ['whale','shelf','pearl','arch'], 'lens', 'coelacanth','portrait',6,'tea',9,'东悬台和珍珠湖之间有一条竖井。潜到最深处再向西。'),
  leg('深沟巡夜', ['trench','spring','shelf','whale','vent'], 'lens', 'fangtooth','special',3,'sales',28000,'潜过黑水沟后向东，先找暖泉眼。带足氧气再去东悬台。'),
  leg('落日长卷', ['cape','wall','kelp','dusk','basin'], 'lens', 'lanternfish','variety',8,'reviews',10,'从西岸一路拍到海底。晚霞坡东侧有一道通往盆地的石缝。'),
  leg('海底灯会', ['channel','tide','trench','bridge','basin','dusk'], 'lens', 'lanternfish','catch',16,'signature',4,'灯会要用四份星灯握。抵达海沟之前，请给灯笼鱼留出装载空间。'),
  leg('暖泉小宴', ['well','whale','spring','pearl','arch'], 'lens', 'anglerfish','variety',7,'signature',2,'先给浮标拍照，再收起相机。鲜活的鮟鱇鱼是今晚小宴的主角。'),
  leg('星尘画廊', ['pier','well','bridge','basin','arch','pearl'], 'lens', 'vampiresquid','catch',16,'tips',13500,'先从琉璃桥西端下潜，再穿过海床。升级装载箱可以多带深海食材。'),

  leg('灯塔接力', ['east','gate','wall','tide','vent'], 'mixed', 'bluetang','portrait',5,'tables',6,'仪器会轮换采样方式。先靠近，下一站停留，第三站用相机。'),
  leg('海风与新芽', ['channel','kelp','wreck','bridge','trench'], 'mixed', 'squid','special',6,'tea',10,'经过西边的海藻林时观察氧气。旧航道和琉璃桥不在同一水层。'),
  leg('南北双潮', ['strait','shoal','spring','pearl','trench'], 'mixed', 'anglerfish','variety',9,'sales',33000,'东岸先往南，穿过暖泉眼后再拐向中央。深海鱼适合做今晚的招牌。'),
  leg('渔港纪念照', ['gate','dusk','bridge','arch','whale'], 'mixed', 'oarfish','portrait',7,'perfect',4,'晚霞坡在西岸深处。拍完琉璃桥后，可以从黑水沟往下游。'),
  leg('穿过石林', ['well','wreck','basin','spring','shelf','strait'], 'mixed', 'lobster','catch',18,'reviews',12,'先从两潮口进入旧航道，最后沿东悬台上浮。冷柜里要留足空间。'),
  leg('双湖之约', ['shoal','whale','pearl','arch','basin','dusk'], 'mixed', 'coelacanth','special',3,'tips',16000,'在珍珠湖和星尘盆地之间穿行。拍完浮标后，记得按 C 收起相机。'),
  leg('东风庆渔宴', ['pier','gate','tide','shelf','spring','east'], 'mixed', 'octopus','variety',9,'signature',3,'从西岸游到东风塔。保留三条章鱼，客人入座后会点八腕花切。'),
  leg('星夜归帆', ['strait','well','wreck','dusk','basin','pearl','shoal'], 'mixed', 'vampiresquid','portrait',7,'signature',3,'先拍浅海和中海的鱼，再潜入星尘盆地。三份紫苏蛸卷需要三条幽灵蛸。'),
  leg('回港前夜', ['dusk','gate','vent','shelf','pearl','garden'], 'mixed', 'yellowtail','variety',10,'sales',40000,'两次穿越浅海与深海。沿途的白色星光也能补氧，每处只能用一次。'),
  leg('点亮整个月湾', ['cape','wreck','basin','arch','pearl','whale','east'], 'mixed', 'lanternfish','catch',20,'reviews',14,'从落日岬一路点亮海床上的浮标，再把最后一份观测记录带回东风塔。'),
];

export function voyageLeg(state?: { voyage?: { log: readonly number[] } } | null) {
  const v = state?.voyage;
  return v && LEGS[v.log.length];
}

export function surveyAt(kind: Survey, index: number): Exclude<Survey, 'mixed'> {
  return kind === 'mixed' ? (['touch','steady','lens'] as const)[index % 3] : kind;
}

export function goalLabel(l: typeof LEGS[number], fishName: string) {
  return catchNames[l.goal] + (l.goal === 'special' ? fishName : '');
}

export function supperLabel(l: typeof LEGS[number]) {
  return supperNames[l.service] + ' ' + l.quota.toLocaleString('en-US') + (['tips','sales'].includes(l.service) ? ' 円' : '');
}

// 项目随航次开放。只扣一次现金，建成后在本存档的每一局生效。
export const PROJECTS = [
  { id: 'clinic', name: '浮标急救箱', after: 5, cost: 80000, effect: '每次完成浮标调查时，体力最多恢复 2 点。' },
  { id: 'freezer', name: '码头冷库', after: 10, cost: 160000, effect: '渔船和养鱼场共用的冰柜增加 10 条容量。' },
  { id: 'lounge', name: '海风候餐廊', after: 20, cost: 320000, effect: '每位客人的耐心增加 3 秒，上茶和倒酒的时间也会延长。' },
  { id: 'rescue', name: '海上救援站', after: 30, cost: 640000, effect: '每次普通潜水中首次耗尽体力时，救援队回复 2 点体力和最多 20 点氧气。' },
];

export function newVoyage(log: number[] = [], projects: string[] = []): Voyage {
  return { log, projects, stops: 0, landed: {}, portraits: [], serviceBest: 0 };
}

export function restoreVoyage(input: Voyage) {
  const log = input.log.slice(0, LEGS.length).filter(n => [3,5,6,7].includes(n));
  const projects = PROJECTS.filter(p => Array.isArray(input.projects) && input.projects.includes(p.id));
  const v = newVoyage(log, projects.map(p => p.id));
  const l = LEGS[log.length];
  if (!l) return v;
  v.stops = Math.max(0, Math.min(l.route.length, Math.floor(Number(input.stops) || 0)));
  if (Array.isArray(input.portraits)) v.portraits = [...new Set(input.portraits.filter(k => typeof k === 'string'))];
  for (const [id, n] of Object.entries(input.landed || {})) {
    if (Number.isSafeInteger(n) && n > 0) v.landed[id] = n;
  }
  v.serviceBest = Math.max(0, Math.floor(Number(input.serviceBest) || 0));
  return v;
}
