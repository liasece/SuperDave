/**
 * 游戏数据层（纯数据 + 极少工具函数）— 由旧 src/js/data.js 迁入，数值逐字对齐。
 *
 * 为什么单独成文件：数值平衡是 demo 迭代最频繁的部分，把全部数值、
 * 文案、配方、对话集中在这里，调参时不需要碰任何玩法代码。
 * 字段契约见 FULL_SPEC.md（GAME_SPEC.md 为已废弃的 v1 快照，仅作历史参考）；
 * restaurant / ui 按同一契约读取本表。
 * Boss 唯一数据源在 diving 场景的 BOSSES 表（hp/阶段/掉落/赏金），
 * 这里不再镜像（旧镜像表曾漂移，2026-12-10 阶段 3 起删除）。
 */
import type { GameData } from '../support/types';

export const DATA: GameData = {
  /* ---- 全局节奏 ---- */
  meta: {
    startDebt: 500000, // 初始债务：还清即胜利
    dailyInterest: 5000, // 每天打烊后催债人收的利息（给玩家持续压力）
    maxDays: 10, // 天数上限，到期未还清即失败
    iceboxCap: 20, // 冰柜容量：满柜后捕到的鱼直接放掉
    nightSeconds: 90, // 每晚营业时长
    winDebtNote: '还清 500,000 円债务，寿司店就正式归你',
  },

  /* ---- 海域分层：深度带决定背景、出场鱼群与危险度 ----
   * 220/560 分界与三档目标鱼群数（14/10/7）为演示海域带（#43），原作未核前不冒充原作阈值；
   * 鱼类起源深度表 FISH_ORIGIN_DEPTH 与本表同源登记，正式数值待海域机制核定后替换。 */
  zones: [
    {
      id: 'shallow', name: '浅海', from: 0, to: 220, bg: 'scene:bg_shallow', danger: 0.4,
      desc: '阳光充足的珊瑚礁，鱼群密集，适合练手',
    },
    {
      id: 'mid', name: '中海', from: 220, to: 560, bg: 'scene:bg_mid', danger: 1.0,
      desc: '沉船与岩柱之间出没着值钱的中型鱼',
    },
    {
      id: 'deep', name: '深海', from: 560, to: 950, bg: 'scene:bg_deep', danger: 2.0,
      desc: '黑暗高压，没开手电几乎看不见，但稀有鱼都在这',
    },
  ],

  /* ---- 鱼种表 ----
   * zone: 出生海域；price 单条基础价；rarity 1 常见 ~ 4 传说（影响刷新权重与图鉴星标）
   * behavior: swim 普通巡游 / hover 悬停（水母、鮟鱇）/ dash 冲刺（鳝、皇带鱼）
   * damage: 接触伤害（心）；boss: true 表示 Boss 战专属
   */
  fish: {
    sardine: { name: '沙丁鱼', zone: 'shallow', price: 120, rarity: 1, behavior: 'swim', damage: 0, desc: '浅海最常见的小银鱼，成群结队' },
    mackerel: { name: '青花鱼', zone: 'shallow', price: 200, rarity: 1, behavior: 'swim', damage: 0, desc: '背上虎纹是它的名片，油脂丰腴' },
    clownfish: { name: '小丑鱼', zone: 'shallow', price: 350, rarity: 2, behavior: 'swim', damage: 0, desc: '住在海葵里的小明星，游姿懒散' },
    pufferfish: { name: '河豚', zone: 'shallow', price: 500, rarity: 2, behavior: 'hover', damage: 1, desc: '鼓起来的时候碰一下扎得很疼' },
    jellyfish: { name: '水母', zone: 'shallow', price: 300, rarity: 2, behavior: 'hover', damage: 1, desc: '半透明伞盖一明一灭，蛰一下很难受' },
    crab: { name: '梭子蟹', zone: 'shallow', price: 600, rarity: 2, behavior: 'hover', damage: 1, desc: '横着走的家伙，钳子夹住鱼叉很难受' },
    /* 海马四只（演示校准）：species id、浅海 zone、price、rarity 2 与 spawnWeight
     * 均无原作口径，取小丑鱼/河豚浅海小型生态位锚点。贾氏海马不入鱼种表，
     * 它只作为参赛获胜奖励进登记册。seahorse:true 让卡册池排除，避免浅海
     * 凑齐门槛从 6 种悄悄变成 10 种。 */
    csv_seahorse: { name: '冠海马', zone: 'shallow', price: 350, rarity: 2, behavior: 'hover', damage: 0, seahorse: true, spawnWeight: 0.08, desc: '演示校准 · 角冠醒目的浅海海马，可登记参赛' },
    dwarf_seahorse: { name: '矮海马', zone: 'shallow', price: 350, rarity: 2, behavior: 'hover', damage: 0, seahorse: true, spawnWeight: 0.08, desc: '演示校准 · 体型最小的浅海海马，可登记参赛' },
    lined_seahorse: { name: '长颈海马', zone: 'shallow', price: 350, rarity: 2, behavior: 'hover', damage: 0, seahorse: true, spawnWeight: 0.08, desc: '演示校准 · 颈部修长的浅海海马，可登记参赛' },
    p_seahorse: { name: '刺猬海马', zone: 'shallow', price: 500, rarity: 2, behavior: 'hover', damage: 0, seahorse: true, spawnWeight: 0.08, desc: '演示校准 · 满身棘刺的浅海海马，可登记参赛' },
    yellowtail: { name: '鰤鱼', zone: 'mid', price: 900, rarity: 2, behavior: 'dash', damage: 0, desc: '海里的高铁，冲刺起来眨眼就没' },
    octopus: { name: '章鱼', zone: 'mid', price: 1200, rarity: 3, behavior: 'hover', damage: 1, desc: '八条腕足会突然缠过来，小心' },
    angelfish: { name: '神仙鱼', zone: 'mid', price: 800, rarity: 2, behavior: 'swim', damage: 0, desc: '三角长鳍像旗帜，泳姿优雅' },
    moray: { name: '裸胸鳝', zone: 'mid', price: 1500, rarity: 3, behavior: 'dash', damage: 1, desc: '藏在岩缝里突然窜出，獠牙细密' },
    squid: { name: '鱿鱼', zone: 'mid', price: 1000, rarity: 2, behavior: 'swim', damage: 0, desc: '喷水后退的姿态像在倒着游泳' },
    bluetang: { name: '蓝倒吊', zone: 'mid', price: 700, rarity: 2, behavior: 'swim', damage: 0, desc: '宝蓝色配黄尾巴，珊瑚礁的清道夫' },
    lobster: { name: '龙虾', zone: 'mid', price: 2200, rarity: 3, behavior: 'hover', damage: 1, desc: '红壳长须，宴会硬菜' },
    lanternfish: { name: '灯笼鱼', zone: 'deep', price: 1800, rarity: 3, behavior: 'swim', damage: 0, desc: '腹部一排发光点，深海的路灯' },
    oarfish: { name: '皇带鱼', zone: 'deep', price: 5000, rarity: 4, behavior: 'dash', damage: 1, desc: '银白色缎带状，据说出现就是大事件' },
    anglerfish: { name: '鮟鱇', zone: 'deep', price: 3200, rarity: 3, behavior: 'hover', damage: 2, desc: '头顶挂灯诱猎物的凶嘴大胃王' },
    vampiresquid: { name: '幽灵蛸', zone: 'deep', price: 4000, rarity: 4, behavior: 'hover', damage: 1, desc: '暗红斗篷兜住全身，像海里的幽灵' },
    coelacanth: { name: '腔棘鱼', zone: 'deep', price: 8000, rarity: 4, behavior: 'swim', damage: 0, desc: '四亿年没改过样的活化石，镇店之宝' },
    fangtooth: { name: '蝰鱼', zone: 'deep', price: 3600, rarity: 3, behavior: 'dash', damage: 2, desc: '嘴张不大但獠牙超长，闭嘴时牙插在眼窝里' },
    kingcrab: { name: '巨镰帝王蟹', zone: 'shallow', price: 20000, rarity: 4, behavior: 'dash', damage: 2, boss: true, desc: '浅海王座的暴君，双钳如镰刀' },
    megalodon: { name: '巨齿鲨', zone: 'deep', price: 50000, rarity: 4, behavior: 'dash', damage: 3, boss: true, desc: '史前掠海霸主，深海里的黑色闪电' },
    giantaniso: { name: '巨奇虾', zone: 'deep', price: 40000, rarity: 4, behavior: 'dash', damage: 3, boss: true, desc: '三阶段守场巨兽，甲壳层层叠叠' },
    greatwhite: { name: '大白鲨', zone: 'shallow', price: 60000, rarity: 4, behavior: 'dash', damage: 3, boss: true, desc: '排程现身的限定掠食者，冲撞如炮弹' },
    giantsquid: { name: '大王鱿鱼', zone: 'mid', price: 35000, rarity: 4, behavior: 'dash', damage: 3, boss: true, desc: '原作第一章末 Boss，盘踞在遇难船船舱附近；演示版先以独立 Boss 卷接入' },
  },

  /* ---- 寿司配方 ----
   * fishCost 与 restaurant 契约一致：[{id, n}]；星级系数 1.0/1.5/2.2 由 restaurant 持有
   * 价格口径（2026-12-10 阶段 0 复核）：目标为「认真经营并击败主要 Boss 可在 10 天内还清」。
   * 旧价（400/700/1000/2500）配合夜晚约 13 位客人上限，营业额 70% 还债后远不足
   * 50 万债务加利息，算术上无胜利解；现行价（800/1400/2400/6000）与客流加密、
   * 潜水现金直接还债一并校准。后续若动客流或分成比例，须同步复核此口径。
   *
   * tiltDeg/spinDeg（餐厅展示倾斜）：餐厅里画的是 3D 模型帧，正向取景
   * 时盘面几乎看不见，必须向观众倾斜一定角度才可读，所以每道菜把角度
   * 登记在本表里（餐厅读、其他场景忽略）。tiltDeg 是前倾角（度），只压
   * 纵向，挤压率 = cos(tiltDeg)：模型本身已在规格里带 26° 展示俯视
   * （viewElevDeg），这里只做小幅叠加的桌面摆放感，不要再陡，否则
   * 切面会被压扁；spinDeg 是平面微旋（度，负值右端下沉），只做餐盘微微
   * 朝向观众的摆放感，不要大到歪斜（建议 |值| ≤ 8）。数值口径是按
   * 36px 按钮档＋40px 气泡档双档对比定下的，不是原作逐菜数值；改这里
   * 任意一道菜的角度，餐厅全部展示面（订单气泡、制作按钮、戴夫托盘、
   * 取餐/进食图标）会一起跟着变，不用再改场景代码。豪华拼盘内容最密、
   * 切面最碎，所以它配最缓的前倾以免细节糊成一片；海苔卷是四个圆切面
   * 正对观众，配最陡的前倾只是因为它的纵深最长、压一点反而更像桌面。 */
  recipes: [
    {
      id: 'nigiri', name: '握寿司', icon: 'ui:sushi_nigiri', basePrice: 800, difficulty: 1,
      fishCost: [{ id: 'sardine', n: 2 }, { id: 'mackerel', n: 1 }],
      tiltDeg: 20, spinDeg: -4,
      desc: '饭团盖鱼生，最基本功也最见真章',
    },
    {
      id: 'sashimi', name: '刺身', icon: 'ui:sushi_sashimi', basePrice: 1400, difficulty: 2,
      fishCost: [{ id: 'clownfish', n: 1 }, { id: 'squid', n: 1 }],
      tiltDeg: 18, spinDeg: -4,
      desc: '厚切见真章，刀工决定卖相',
    },
    {
      id: 'maki', name: '海苔卷', icon: 'ui:sushi_maki', basePrice: 2400, difficulty: 2,
      fishCost: [{ id: 'yellowtail', n: 1 }, { id: 'crab', n: 1 }],
      tiltDeg: 22, spinDeg: -4,
      desc: '卷得越紧实，切面越漂亮',
    },
    {
      id: 'deluxe', name: '豪华拼盘', icon: 'ui:sushi_deluxe', basePrice: 6000, difficulty: 3,
      fishCost: [{ id: 'lobster', n: 1 }, { id: 'octopus', n: 1 }, { id: 'anglerfish', n: 1 }],
      tiltDeg: 16, spinDeg: -3,
      desc: '深海食材豪华阵容，吃过的都说值',
    },
  ],

  /* ---- 顾客形象与耐心 ----
   * img 映射 chars 资源；patience 秒；tipMult 小费性格系数（越大方）
   * 小费裁定（#256，已裁定不可推翻）：魅力不影响小费，只影响派遣概率；小费只认
   * 顾客性格 tipMult 与将来小费达人技能（见下方 TIP_TALENT），任何人不得把
   * 员工魅力读进小费公式。
   */
  customers: [
    { img: 'chars:customer_a_daily', name: '上班族', patience: 26, tipMult: 1.0 },
    { img: 'chars:customer_b_daily', name: '女游客', patience: 22, tipMult: 1.2 },
    { img: 'chars:customer_c_daily', name: '豪爽大叔', patience: 30, tipMult: 0.9 },
  ],

  /* ---- 装备升级：prices[i] 是从 i 级升到 i+1 级的价格（当前等级从 1 开始） ----
   * 演示口径：五条线共 5 级，价格为演示校准；原作 iDiver 六条生存线另含潜水服、
   * 打捞无人机、水下刀与蟹笼，原作无独立脚蹼速度线与可升级手电线，描述不得冒充原作逐级表。 */
  upgrades: {
    harpoon: {
      name: '鱼叉枪', icon: 'ui:icon_harpoon', max: 5,
      prices: [0, 8000, 20000, 45000, 90000],
      descs: ['制式鱼叉，冷却 0.9 秒', '冷却缩短到 0.775 秒', '冷却缩短到 0.65 秒', '冷却 0.525 秒 + 解锁穿透', '冷却 0.4 秒 + 双穿透'],
    },
    tank: {
      name: '氧气瓶', icon: 'ui:icon_tank', max: 5,
      prices: [0, 6000, 15000, 35000, 70000],
      descs: ['氧气上限 100 秒', '氧气上限 140 秒', '氧气上限 180 秒', '氧气上限 220 秒', '氧气上限 260 秒'],
    },
    fins: {
      name: '脚蹼', icon: 'ui:icon_fins', max: 5,
      prices: [0, 5000, 12000, 28000, 60000],
      descs: ['普通脚蹼（演示定制线）', '游速 +12%（演示定制线）', '游速 +24%（演示定制线）', '游速 +36%（演示定制线）', '游速 +48%（演示定制线）'],
    },
    light: {
      name: '潜水手电', icon: 'ui:icon_light', max: 5,
      prices: [0, 4000, 10000, 24000, 50000],
      descs: ['基础光圈半径 150（演示定制线）', '光圈半径 220（演示定制线）', '光圈半径 290（演示定制线）', '光圈半径 360（演示定制线）', '光圈半径 430（演示定制线）'],
    },
    carry: {
      name: '装载箱', icon: 'ui:icon_chest', max: 5,
      prices: [0, 6000, 14000, 30000, 60000],
      descs: ['基础载重 30kg', '载重 +15kg', '载重 +30kg', '载重 +45kg', '载重 +60kg'],
    },
  },

  /* ---- 剧情对话：main 按节点取用；{name} 由调用方替换 ---- */
  dialogs: {
    intro: [
      { name: '艾拉', text: '戴夫！债务催缴单又来了——50 万円，月底之前还不上，蓝洞寿司店就归债权人所有了。' },
      { name: '戴夫', text: '光靠晚上卖寿司哪里够啊……不过白天反正闲着也是闲着。' },
      { name: '艾拉', text: '那就白天潜水抓鱼，晚上做寿司卖钱！抓到的鱼放进冰柜，晚上我来料理。' },
      { name: '戴夫', text: '成交！先下浅海练练手，氧气见底就赶紧上浮。' },
    ],
    dayStart: [
      { name: '艾拉', text: '新的一天！冰柜我已经补满了……好吧其实是空的，看你表现了。' },
      { name: '戴夫', text: '放心，今天一定多抓几条值钱的。' },
    ],
    debt: [
      { name: '催债人', text: '打扰了，我是来收今日利息的。{amount} 円，请当面结清。' },
      { name: '戴夫', text: '又是利息……行，付钱。' },
    ],
    bossKingcrab: [
      { name: '艾拉', text: '等等！今早渔港都在传，浅海王座出现了一只巨大的帝王蟹，钳子比船桨还大！' },
      { name: '戴夫', text: '巨型帝王蟹……肉质得值多少钱？这次潜水我要会它！' },
    ],
    bossMegalodon: [
      { name: '艾拉', text: '深海探测器拍到了……是巨齿鲨。戴夫，要不……算了吧？' },
      { name: '戴夫', text: '越贵的鱼越好吃，这道理你不懂吗！' },
    ],
    bossGiantaniso: [
      { name: '艾拉', text: '深海区有动静了——一只巨奇虾，三层甲壳，尾巴一甩能掀翻小船。' },
      { name: '戴夫', text: '三层壳正好，做刺身分三层吃。这次必须把它拿下！' },
    ],
    bossGreatwhite: [
      { name: '艾拉', text: '浅海渔民全撤了……海面下那条大白鲨在等你。它可是限定级的。' },
      { name: '戴夫', text: '限定级就更值钱了。戴夫号，出发！' },
    ],
    bossGiantsquid: [
      { name: '艾拉', text: '地图左下角那艘遇难船的船舱里盘着大王鱿鱼，触手横扫过来像一面墙。演示版先把这一战单独排出来，原作的钟乳洞与切割机前置还没补进演示版。' },
      { name: '戴夫', text: '先清掉围着它的小鱿鱼，再打本体。这就是第一章要过的关。' },
    ],
    victory: [
      { name: '艾拉', text: '债务清零了！从今天起，这家寿司店彻彻底底属于我们！' },
      { name: '戴夫', text: '晚上加餐！我要用那条腔棘鱼做一整盘豪华拼盘！' },
    ],
    defeat: [
      { name: '催债人', text: '很遗憾，到期未能还清。寿司店依法收归我方所有。' },
      { name: '戴夫', text: '……下一次，一定可以。' },
    ],
  },

  /* ---- 杂项文案 ---- */
  texts: {
    iceboxFull: '冰柜满了！这条鱼放走了',
    oxygenLow: '氧气不足，赶紧上浮！',
    oxygenOut: '氧气耗尽！',
    hpOut: '伤重昏迷，被艾拉拖回了船……',
    bossIntro: 'BOSS 出现！',
    bossDown: 'BOSS 被击败了！',
    zoneShallow: '浅海 0-220m',
    codexNew: '新鱼种入册！',
    weapons: '武器研发',
    amulets: '护符吊坠',
    farm: '养鱼场',
    village: '鲛人村',
    minigames: '迷你游戏',
    drone: '无人机（F 切换）',
    camera: '拍照模式',
  },

  /* ---- 工具：按稀有度加权随机（刷新鱼群用） ---- */
  weightedPick<T>(list: T[], weightFn: (item: T) => number): T {
    let total = 0;
    for (const it of list) total += weightFn(it);
    let r = Math.random() * total;
    for (const it of list) {
      r -= weightFn(it);
      if (r <= 0) return it;
    }
    return list[list.length - 1];
  },

  /* ---- 武器库：一次只能装备一把；睡眠/网活捉 = 3 星，鱼叉 = 2 星，杀 = 1 星 ---- */
  weapons: {
    harpoon: {
      name: '鱼叉枪', type: 'harpoon', icon: 'ui:icon_harpoon', dmg: 1, price: 0,
      stars: 2, desc: '制式鱼叉，标准两星捕获',
    },
    knife: {
      name: '短刀', type: 'melee', icon: 'ui:icon_knife', dmg: 1, price: 3000,
      stars: 1, desc: '近身短刀，只能杀死（一星）',
    },
    sleepdart: {
      name: '睡眠飞镖', type: 'sleep', icon: 'ui:icon_sleepdart', dmg: 0, price: 12000,
      stars: 3, sleep: true, desc: '命中使鱼昏睡，随后活捉得三星',
    },
    netgun: {
      name: '网枪', type: 'net', icon: 'ui:icon_netgun', dmg: 0, price: 15000,
      stars: 3, net: true, desc: '发射网兜住鱼，活捉得三星',
    },
    rifle: {
      name: '步枪', type: 'gun', icon: 'ui:icon_rifle', dmg: 2, price: 25000,
      stars: 1, desc: '高伤枪械，一击杀死（一星）',
    },
    shotgun: {
      name: '霰弹枪', type: 'gun', icon: 'ui:icon_shotgun', dmg: 1, price: 30000,
      stars: 1, spread: 3, desc: '扇形散射，近距离多发',
    },
    snipe: {
      name: '狙击枪', type: 'gun', icon: 'ui:icon_sniper', dmg: 3, price: 40000,
      stars: 1, desc: '单发高伤，穿透直线',
    },
    grenade: {
      name: '榴弹', type: 'gun', icon: 'ui:icon_grenade', dmg: 2, price: 45000,
      stars: 1, splash: true, desc: '爆炸范围伤害',
    },
  },

  /* ---- 武器研发：武器箱发现 → 研究（消耗材料）→ 制作（消耗金币）---- */
  weaponResearch: [
    /* knife / harpoon 也要有配方：面板对「未拥有」的武器一律画研发按钮，
       缺配方时按钮点下去 researchWeapon() 找不到条目就静默返回，
       玩家只看到按钮没反应。起始武器鱼叉给零成本，短刀给低价配方。 */
    { id: 'harpoon', req: [], cost: 0 },
    { id: 'knife', req: [{ mat: 'shell', n: 2 }], cost: 6000 },
    { id: 'sleepdart', req: [{ mat: 'shell', n: 3 }], cost: 12000 },
    { id: 'netgun', req: [{ mat: 'shell', n: 5 }, { mat: 'scrap', n: 2 }], cost: 15000 },
    { id: 'rifle', req: [{ mat: 'scrap', n: 4 }], cost: 25000 },
    { id: 'shotgun', req: [{ mat: 'scrap', n: 6 }, { mat: 'meat', n: 2 }], cost: 30000 },
    { id: 'snipe', req: [{ mat: 'scrap', n: 8 }], cost: 40000 },
    { id: 'grenade', req: [{ mat: 'scrap', n: 10 }, { mat: 'meat', n: 3 }], cost: 45000 },
  ],

  /* ---- 护符吊坠：最多装备 3 个；effect 由 diving 读取生效 ----
   * 槽位口径（演示校准）：原作本体 2 槽、丛林资料片任务（遇难精灵）开放第三槽；
   * 本演示没有丛林与该任务，故直接开放 3 槽，不得写成原作解锁条件。
   * 上限单点登记在 amuletSlots，结算与面板都读它，避免四处字面量漂移。 */
  amuletSlots: 3,
  amulets: [
    { id: 'dolphin', name: '海豚项链', icon: 'ui:icon_amulet', effect: 'speed', value: 0.3, desc: '游速 +30%' },
    { id: 'octopus', name: '章鱼手镯', icon: 'ui:icon_amulet', effect: 'dash', value: 0, desc: '按住 Shift 冲刺，游速大幅提升' },
    { id: 'sharkfang', name: '鲨鱼牙项链', icon: 'ui:icon_amulet', effect: 'damage', value: 0.15, desc: '枪/鱼叉伤害 +15%' },
    { id: 'ecostone', name: '生态原石', icon: 'ui:icon_amulet', effect: 'collect', value: 0.5, desc: '矿物采集量增加' },
    { id: 'ecopouch', name: '生态防水包', icon: 'ui:icon_amulet', effect: 'carry', value: 30, desc: '装载量 +30kg' },
    { id: 'sharkarm', name: '鲛人手镯', icon: 'ui:icon_amulet', effect: 'oxygen', value: 10, desc: '氧气归零后仍存活 10 秒' },
    { id: 'redpearl', name: '赤红珍珠', icon: 'ui:icon_amulet', effect: 'oxygen', value: 0.2, desc: '氧气消耗 -20%' },
    { id: 'goldshell', name: '黄金贝壳', icon: 'ui:icon_amulet', effect: 'cash', value: 0.1, desc: '宝箱现金 +10%' },
  ],

  /* ---- 采集材料：水下采集 + 击杀掉落；用于武器研发与强化 ---- */
  materials: {
    shell: { name: '贝壳', icon: 'ui:icon_material', price: 200, desc: '浅海常见，可强化' },
    scrap: { name: '金属碎片', icon: 'ui:icon_material', price: 500, desc: '沉船残骸捡的' },
    mineral: { name: '矿物', icon: 'ui:icon_material', price: 800, desc: '深海岩层矿物' },
    meat: { name: '鱼肉', icon: 'ui:icon_material', price: 300, desc: '击杀大型鱼剥得' },
    pearl: { name: '珍珠', icon: 'ui:icon_material', price: 2000, desc: '稀有，宝箱偶尔出' },
    /* 盐（#443）：图04 材料行有「盐 11/1（派遣与料理锅）」的原作面占位，但派遣
     * 系统未立项、现有四菜也不消耗盐。先入材料总表占位，price=0 表示未定售价，
     * 不得引用为原作或演示平衡价；产地口径在 FISH_ORIGIN_DEPTH 的调料登记里。 */
    salt: { name: '盐', icon: 'ui:icon_material', price: 0, desc: '待核占位 · 派遣与料理锅产出（派遣系统未接入）' },
  },

  /* ---- 海藻农场作物：growth 为成熟所需天数（跨天收获），快速跳转可催熟 ---- */
  crops: [
    { id: 'kelp', name: '海带', icon: 'ui:crop_kelp', days: 1, price: 400, desc: '长得快，回报低' },
    { id: 'kelp2', name: '昆布', icon: 'ui:crop_kelp2', days: 2, price: 900, desc: '两日成熟' },
    { id: 'seagrape', name: '海葡萄', icon: 'ui:crop_seagrape', days: 2, price: 1200, desc: '两日成熟，可做食材' },
    { id: 'coral', name: '海珊瑚', icon: 'ui:crop_coral', days: 3, price: 2000, desc: '三日成熟，高价值' },
  ],

  /* ---- 养鱼场：按深度的池塘，买池塘/放鱼卵/成鱼繁殖 ---- */
  farmPonds: [
    { depth: 'shallow', unlockCost: 5000, cap: 4 },
    { depth: 'shallow', unlockCost: 8000, cap: 4 },
    { depth: 'mid', unlockCost: 15000, cap: 6 },
    { depth: 'mid', unlockCost: 22000, cap: 6 },
    { depth: 'deep', unlockCost: 40000, cap: 8 },
    { depth: 'deep', unlockCost: 60000, cap: 8 },
  ],

  /* ---- 鲛人村 NPC 与任务 ---- */
  villagers: [
    { id: 'kobura', name: '柯布拉', icon: 'chars:kobura_daily', role: '无人机解锁', desc: '村庄的发明家，信任到一定值送你无人机' },
    { id: 'smith', name: '铁匠', icon: 'chars:smith_daily', role: '武器强化', desc: '用材料强化武器等级' },
    { id: 'elder', name: '村长', icon: 'chars:elder_daily', role: '任务发布', desc: '发布村庄任务，提升信任度' },
  ],

  /* ---- 任务系统：主线推进 + 支线奖励 ----
   * 章节字段只记录任务所属的原作主线阶段；第一章末的原作 Boss 是大王鱿鱼，
   * 所以 q2 的帝王蟹只表示序章目标，q6 的大王鱿鱼才负责写入第一章完成。 */
  quests: [
    {
      id: 'q1', name: '浅海丰收', type: 'main', chapter: 0, desc: '捕获 10 条浅海鱼',
      req: { fish: 'sardine', n: 10 }, reward: { cash: 8000, trust: 1 },
    },
    {
      id: 'q2', name: '第一次 Boss', type: 'main', chapter: 0, desc: '击败巨镰帝王蟹',
      req: { boss: 'kingcrab', n: 1 }, reward: { cash: 20000, trust: 2, unlock: 'drone' },
    },
    {
      id: 'q6', name: '第一章 · 大王鱿鱼', type: 'main', chapter: 1, chapterComplete: 1, desc: '击败盘踞在遇难船船舱的大王鱿鱼',
      req: { boss: 'giantsquid', n: 1 }, reward: { cash: 25000, trust: 2 },
    },
    {
      id: 'q3', name: '海底采集者', type: 'side', desc: '采集 5 个贝壳',
      req: { mat: 'shell', n: 5 }, reward: { cash: 5000, trust: 1 },
    },
    {
      id: 'q4', name: '深海来客', type: 'side', desc: '捕获一条深海鱼',
      req: { zone: 'deep', n: 1 }, reward: { cash: 15000, trust: 1 },
    },
    {
      id: 'q5', name: '村庄好友', type: 'side', desc: '村庄信任度达到 5',
      req: { trust: 5 }, reward: { cash: 30000, trust: 0, unlock: 'minigame' },
    },
    /* 林辰逃马任务：原作第三章用捕虫网找回四只逃跑海马的定性链（S80）。
     * chapter:3 只作原作阶段标签，不写 chapterComplete，避免演示存档被推到第三章；
     * 奖励现金与信任为演示校准，完成不自动登记，登记仍走游戏厅既有流程。 */
    {
      id: 'q7', name: '林辰 · 找回逃马', type: 'side', chapter: 3,
      desc: '找回冠海马、矮海马、长颈海马与刺猬海马四只逃跑海马，交给林辰',
      req: { fishes: ['csv_seahorse', 'dwarf_seahorse', 'lined_seahorse', 'p_seahorse'] },
      reward: { cash: 10000, trust: 1 },
    },
  ],

  /* ---- 迷你游戏：7+，best 记最高分，unlocked 控制解锁 ----
   * 赌局口径（演示版校准，2026-12-10 拍板）：三款赌局统一使用鱼人币。
   * 鲨鱼牙每天最多赢 5 把、单日赢得鱼人币上限 500；寄居蟹找珍珠每天最多赢 3 把、单日上限 300。
   * 赢局按 2 倍注金总返还（本金 1 倍 + 赢利 1 倍），与卡片配对既有结算一致。
   * 海马赛跑先完成登记才能参赛，登记一只海马并参赛一次后发放贾氏海马一次。 */
  minigames: [
    { id: 'leah', name: "Leah's Run", icon: 'ui:icon_mini', desc: '横版跑酷，躲障碍收金币', control: 'jump' },
    { id: 'gyao', name: 'GYAO!', icon: 'ui:icon_mini', desc: '虚拟宠物养成', control: 'feed' },
    { id: 'space', name: 'Space Diver', icon: 'ui:icon_mini', desc: '太空射击', control: 'shoot' },
    {
      id: 'cavity', name: '鲨鱼牙', icon: 'ui:icon_mini', desc: '四颗一组数余数，先手用四减对方所按数回应（赌博，鱼人币）', control: 'tap',
      gamble: { stake: 100, currency: 'fishmanCoin', payoutMult: 2, dailyWinLimit: 5, dailyCoinLimit: 500 },
    },
    {
      id: 'crab', name: '寄居蟹找珍珠', icon: 'ui:icon_mini', desc: '在沙滩翻找珍珠并躲开落下的椰子（赌博，鱼人币）', control: 'dodge',
      gamble: { stake: 100, currency: 'fishmanCoin', payoutMult: 2, dailyWinLimit: 3, dailyCoinLimit: 300 },
    },
    {
      id: 'cards', name: '卡片配对', icon: 'ui:icon_mini', desc: '记忆翻牌（赌博，鱼人币）', control: 'flip',
      gamble: { stake: 500, currency: 'fishmanCoin', payoutMult: 2, dailyWinLimit: 5, dailyCoinLimit: 1000 },
    },
    {
      id: 'seahorse', name: '海马赛跑', icon: 'ui:icon_mini', desc: '先为海马登记，再连打竞速并跨栏滑铲', control: 'mash',
      requiresSeahorseRegistration: true,
    },
  ],

  /* ---- 本作演示拍摄点：复刻“到点位拍照并集齐领取”的机制，不对应原作壁画位置 ----
   * 坐标按潜水世界几何选定（WORLD_W 3840 × WORLD_H 2400，SURFACE_Y 140），三海域各一个，
   * 玩家带着相机靠近点位时取景框变绿，拍照后写入 S.demoPhotos。原作 8 幅壁画的
   * 1–8 号位置仍未核实，本表不得被引用为原作位置。 */
  demoPhotoSpots: [
    // 三点全部锚到礁塔石块台面顶上方的可达水层（话题判定半径 220px，zone 只决定选种不决定可达）：
    // 浅海点在桥 ledge 980-1240 顶 390 上方（y=380，深度 101m 属浅带）；
    // 中海点在深塔 1740-2160 顶 720 上方（y=700，深度 236m 属中带，且该点在回升塔 1420-1760 同列不冲突）；
    // 深海点在终塔 3500-3840 顶面下方的水道（y=1500，深度 572m 属深带；终塔碰撞带只挡顶面下 60px，
    // 玩家沿塔壁下到塔底水层即可进入 220px 半径，贴顶面站立时距点 300px 不够、必须沉到塔侧水道）。
    // 旧点 (900,300)/(1700,1050)/(2600,1900) 是单链母线地形时的坐标，离散礁塔表下 (900,300) 距桥壁够不到，
    // 所以三点按新表逐个重锚，半径 220px 口径不变。
    { id: 'demo_spot_shallow_01', name: '演示拍摄点 · 浅海礁石', zone: 'shallow', x: 1110, y: 380 },
    { id: 'demo_spot_mid_01', name: '演示拍摄点 · 中海沉船', zone: 'mid', x: 1950, y: 700 },
    { id: 'demo_spot_deep_01', name: '演示拍摄点 · 深海岩壁', zone: 'deep', x: 3670, y: 1500 },
  ],
  demoPhotoReward: 10000, // 集齐三处演示拍摄点后一次性领取的演示奖励（円）

  /* ---- 海马登记册名录（演示口径）：捕获过的四只海马登记参赛后可再得贾氏海马一次 ----
   * rank 数值与速度系数均为演示校准：原作只有「高等级更强」的定性描述，
   * 当前实现按登记册最后一只参赛，speedMult = 1 + 0.15×(rank−1)。 */
  seahorses: [
    { id: 'csv_seahorse', name: '冠海马', rank: 2, desc: '角冠醒目的海马' },
    { id: 'dwarf_seahorse', name: '矮海马', rank: 1, desc: '体型最小的海马' },
    { id: 'lined_seahorse', name: '长颈海马', rank: 2, desc: '颈部修长的海马' },
    { id: 'p_seahorse', name: '刺猬海马', rank: 3, desc: '满身棘刺的海马' },
    { id: 'j_gould_seahorse', name: '贾氏海马', rank: 4, desc: '登记参赛后额外获得的海马' },
  ],

  /* ---- 无人机 / 拍照工具参数；本体没有可养成潜艇系统，故不登记潜艇工具 ---- */
  tools: {
    drone: {
      name: '无人机', icon: 'ui:icon_drone', stars: 3, unlock: 'q2',
      desc: '柯布拉任务解锁，F 切换，左键射鱼右键收物，活捉三星',
    },
    camera: { name: '相机', icon: 'ui:icon_camera', desc: '拍照模式，取景框变绿拍摄，照片入册' },
  },

  /* ---- 快速跳转目标（时间挂钩玩法的直达按钮）---- */
  fastJumpTargets: [
    { id: 'dive', name: '出海潜水' },
    { id: 'farm', name: '养鱼场' },
    { id: 'kelp', name: '海藻农场' },
    { id: 'village', name: '鲛人村' },
    { id: 'minigame', name: '迷你游戏' },
    { id: 'restaurant', name: '开门营业' },
    { id: 'shop', name: '商店' },
    { id: 'codex', name: '图鉴' },
  ],
};

/* =====================================================================
 * 菜单与经营系统补充表（菜单域 #85-#94 / #252-#283 / #438-#467）
 *
 * 为什么不直接往 DATA.recipes / DATA.fish 里加字段：RecipeDef / FishDef /
 * MaterialDef 在 support/types.ts 是冻结契约，本域无权改该文件；给对象字面量
 * 加未知字段会触发 excess-property 类型错误。所以本节全部用「按 id 索引的
 * 补充表 + 纯判定函数」表达，菜单组件与将来接线代码 join 两处读，旧链路
 * （restaurant normalizeRecipes 只取前 4 条并逐字段兜底）不受影响。
 * 数值纪律：凡未核到原作口径的一律 null 或带 Demo/待核标记，界面显示须带
 * 待核字样，不得冒充原作逐菜表；306 配方只立结构与现有四菜首批条目。
 * ===================================================================== */

/** 配方菜单元数据：与 DATA.recipes 同 id 的 join 表。 */
export interface RecipeMenuMeta {
  /** 等级角标（中栏 Lv）。演示以现有 difficulty 兼作等级（1/2/2/3），
   *  研究链的真实配方等级（9 级池、15 级池）未核，不冒充原作逐菜等级。 */
  levelDemo: number;
  /** 美味度演示标定值，按 difficulty 分档取的占位，不是原作逐菜美味度。
   *  存档里的 tastinessBest（历史最高，只增不减）才是运行时真值，见 save.ts。 */
  tastinessDemo: number;
  /** 两句风味长文（#452）：本项目自创文案，原作截图风味句仅作气质参考。 */
  flavorText: string;
  /** 解锁方式：base=起始演示池；research15=15 级研究链上架（预留池）；
   *  cooksta9=经理 500 门槛的 9 级池（预留）。 */
  unlockKind: 'base' | 'research15' | 'cooksta9';
  /** 研究消耗料理之火数：未知为 null（#459 火源与单菜火耗均未核）。 */
  researchFireCost: number | null;
  /** 配方额外材料（鱼之外，如盐）：现有四菜为空数组，先占位字段（#443）。 */
  extraMaterials: Array<{ id: string; n: number }>;
  /** 获取约束行（#266）：三星捕获条件文案，逐鱼对照表未核（S168）。 */
  starRule: string;
  /** 获得顺序键基准（#449 按获得排序）：缺省用 DATA.recipes 下标，存档有
   *  obtainedAt 时以它为准。 */
  obtainedOrderDemo: number;
}

export const RECIPE_MENU_META: Record<string, RecipeMenuMeta> = {
  nigiri: {
    levelDemo: 1, tastinessDemo: 20, unlockKind: 'base', researchFireCost: null,
    extraMaterials: [], obtainedOrderDemo: 0,
    flavorText: '饭团压实得恰到好处，鱼生薄薄一片盖在上头。入口先是米的甜，再是鱼的鲜，一口就讲清楚了基本功。',
    starRule: '星级由捕获决定：枪/刀 1 星、鱼叉 2 星、网枪/睡枪可到三星',
  },
  sashimi: {
    levelDemo: 2, tastinessDemo: 35, unlockKind: 'base', researchFireCost: null,
    extraMaterials: [], obtainedOrderDemo: 1,
    flavorText: '厚切的三片平码在盘上，断面干净得能照见灯。蘸一点芥末送进口里，鲜味是直接冲上来的。',
    starRule: '星级由捕获决定：枪/刀 1 星、鱼叉 2 星、网枪/睡枪可到三星',
  },
  maki: {
    levelDemo: 2, tastinessDemo: 45, unlockKind: 'base', researchFireCost: null,
    extraMaterials: [], obtainedOrderDemo: 2,
    flavorText: '卷得紧实，切面一格不虚。鰤鱼的油脂和蟹肉的甜被海苔一包，咬下去先脆后润。',
    starRule: '星级由捕获决定：枪/刀 1 星、鱼叉 2 星、网枪/睡枪可到三星',
  },
  deluxe: {
    levelDemo: 3, tastinessDemo: 70, unlockKind: 'base', researchFireCost: null,
    extraMaterials: [], obtainedOrderDemo: 3,
    flavorText: '龙虾、章鱼再缀上深海的鮟鱇，三样硬菜同盘摆满。吃到最后谁也别想装矜持，盘子会比谁都诚实。',
    starRule: '含需割两次的大鱼，三星须睡眠手段加无人机；网枪只能抓割一次肉的小型鱼',
  },
};

/** 中栏/详情共用排序键（#449）：按获得为原作面默认，美味度为可选键。 */
export type MenuSortKey = 'obtained' | 'tastiness';

/** 按获得排序优先读存档 obtainedAt（新菜递增序号），缺失时回落 obtainedOrderDemo；
 *  按美味度读历史最高（tastinessBest），缺失按 0。纯函数，不读全局状态。 */
export function sortRecipeIdsForMenu(
  recipeIds: string[],
  sortKey: MenuSortKey,
  obtainedAt: Record<string, number>,
  tastinessBest: Record<string, number>,
): string[] {
  const metaOf = (id: string): RecipeMenuMeta | undefined => RECIPE_MENU_META[id];
  return [...recipeIds].sort((a, b) => {
    if (sortKey === 'tastiness') {
      const d = (tastinessBest[b] ?? 0) - (tastinessBest[a] ?? 0);
      if (d !== 0) return d;
    }
    const oa = obtainedAt[a] ?? metaOf(a)?.obtainedOrderDemo ?? 0;
    const ob = obtainedAt[b] ?? metaOf(b)?.obtainedOrderDemo ?? 0;
    return oa - ob;
  });
}

/**
 * 产地深度登记（#442/#441）：图04 材料行是「钟乳洞产地」「50-130 米」式小字。
 * 本演示海域带只有浅/中/深三档（见 DATA.zones 的 from/to），下列串按所属海域
 * 带写成可读范围，属演示口径而非原作逐鱼产地；配方解锁与栖息深度的同表
 * （#441 深海菜随深度解锁）只登记字段，不设硬门。调料盐单列一行。
 */
export const FISH_ORIGIN_DEPTH: Record<string, string> = {
  sardine: '浅海 0–220m（演示海域带）',
  mackerel: '浅海 0–220m（演示海域带）',
  clownfish: '浅海 0–220m（演示海域带）',
  crab: '浅海 0–220m（演示海域带）',
  yellowtail: '中海 220–560m（演示海域带）',
  squid: '中海 220–560m（演示海域带）',
  octopus: '中海 220–560m（演示海域带）',
  lobster: '中海 220–560m（演示海域带）',
  anglerfish: '深海 560–950m（演示海域带）',
  /* 调料轨占位（#443/#444）：原作图04 写盐来自派遣与料理锅，本演示派遣未接，标待核。 */
  salt: '派遣与料理锅（待核 · 派遣系统未接入）',
};

/**
 * 星价系数镜像（#265）：restaurant.ts 的 CONFIG.STAR_FACTORS 现行 1.0/1.5/2.2
 * 由骨架域持有，本域不越界改它，这里登记同值供菜单详情星价行展示。
 * 两处必须同改：只改一处会让详情价与实收价漂移，改时须同时复跑还清算术（#268）。
 */
export const MENU_STAR_PRICE_FACTORS: [number, number, number] = [1.0, 1.5, 2.2];

/* ---- Cooksta 等级序与美味度门槛（#253/#254/#276/#454/#460） ----
 * 只确认两件事：共 6 级、钻石门槛 375 美味度。中间级阈值未核到，一律 null；
 * 铂金是开分店的店铺等级名（分店节，社区口径待官方核），登记为独立节点，
 * 不擅自排它与六级的先后。 */
export interface CookstaLevelDef {
  level: number;
  name: string | null;
  tastinessThreshold: number | null;
}
export const COOKSTA_LEVELS: CookstaLevelDef[] = [
  { level: 1, name: null, tastinessThreshold: null },
  { level: 2, name: null, tastinessThreshold: null },
  { level: 3, name: null, tastinessThreshold: null },
  { level: 4, name: null, tastinessThreshold: null },
  { level: 5, name: null, tastinessThreshold: null },
  { level: 6, name: '钻石', tastinessThreshold: 375 },
];
/** 铂金节点（#460）：开分店前置，美味度门槛未核为 null。 */
export const SHOP_LEVEL_PLATINUM = { name: '铂金', tastinessThreshold: null as number | null };

/** 历史最高判定（#453）：美味度只增不减，研究/上架结算时用本函数写入存档。 */
export function tastinessBestAfter(currentBest: number | undefined, gained: number): number {
  const cur = typeof currentBest === 'number' && Number.isFinite(currentBest) ? currentBest : 0;
  const g = typeof gained === 'number' && Number.isFinite(gained) ? gained : 0;
  return Math.max(cur, g);
}

/* ---- 菜单研发链（#252/#459）与强化轨（#273）---- */
export const MENU_RESEARCH_CHAIN = {
  /** 主线或员工等级解锁门槛（15 级先解锁菜谱再研究上架）。 */
  unlockLevel: 15,
  /** 料理之火来源：后期每晚 4–5 个（单菜火耗未核，见 RecipeMenuMeta.researchFireCost）。 */
  firePerNightMin: 4,
  firePerNightMax: 5,
  /** 最快节奏：3 天解锁一个 15 级菜（源自每晚火量推算，不是本演示承诺）。 */
  minNightsPerLv15Dish: 3,
  resourceId: 'cookingFire',
} as const;

/** 研究可达判定点：等级达标且火足够才可研。火耗为 null 时一律不可判定通过，
 *  返回 false 并由 UI 显待核，避免拿演示火耗冒充原作。 */
export function canResearchDish(level: number, fire: number, meta: RecipeMenuMeta): boolean {
  if (level < MENU_RESEARCH_CHAIN.unlockLevel) return false;
  if (meta.researchFireCost == null) return false;
  return fire >= meta.researchFireCost;
}

export const MENU_ENHANCE_TRACK = {
  /** 强化轨与研究轨分开（#273）：单料升满 10 级，单种食材累计 221 个为示例值（单料菜）。 */
  maxLevel: 10,
  cumulativeMaterialExampleSingleIngredient: 221,
  /** 逐级成本表未核为 null，不凑数。 */
  perLevelCost: null as number[] | null,
};

/* ---- 赚钱组合配方池登记（#264）：只登记名字与已核价格，不进 DATA.recipes。 */
export const MENU_RECOMMENDED_COMBOS: Array<{
  name: string; totalPrice: number | null; note: string;
}> = [
  { name: '华美特级寿司', totalPrice: 6599, note: '总价 6599 已核（经济流程节）' },
  { name: '绯红鱼卷', totalPrice: null, note: '价格未核，勿引用演示四菜价冒充' },
  { name: '炖鼠鲨', totalPrice: null, note: '价格未核，勿引用演示四菜价冒充' },
  { name: '小飞象章鱼烧', totalPrice: null, note: '价格未核，勿引用演示四菜价冒充' },
];

/* ---- 员工池（#255/#258/#260/#261/#465/#463）----
 * 四属性（料理/服务/筹备/魅力）只落字段：文里有名有姓的员工属性数值未核到，
 * attrs 一律 null 占位并由 UI 显待核，不编数值。口径字段回答 21/24 之差。 */
export interface EmployeePoolEntry {
  id: string;
  name: string;
  /** script=脚本加入（杏子），recruit=普通招聘池，collab=一番联动。 */
  sourceKind: 'script' | 'recruit' | 'collab';
  /** 是否计入「不含一番 21」口径：联动 3 名为 false（装联动后才计 24）。 */
  countsWithoutCollab: boolean;
  /** 专长分工（#258，文实述）：清理/饮料、芥末/鸡尾酒、饮料 +10、任厨房等。 */
  specialty: string;
  attrs: { cooking: number; service: number; prep: number; charm: number } | null;
}
export const EMPLOYEE_POOL_ORAL = {
  /** 不含一番联动可雇总数（含脚本加入的杏子）。 */
  withoutCollab: 21,
  /** 装上一番联动后可雇总数。 */
  withCollab: 24,
  collabCount: 3,
  scriptCount: 1,
  recruitPool: 20,
} as const;
export const EMPLOYEE_POOL: EmployeePoolEntry[] = [
  { id: 'anzu', name: '杏子', sourceKind: 'script', countsWithoutCollab: true, specialty: '脚本加入（口径分段登记）', attrs: null },
  { id: 'elnino', name: '埃尔尼诺', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '清理桌面与倒饮料', attrs: null },
  { id: 'raptor', name: '猛禽', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '磨芥末与调鸡尾酒', attrs: null },
  { id: 'raul', name: '拉乌尔', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '饮料制造达人：所有饮料售价 +10 元', attrs: null },
  { id: 'maki', name: '真纪', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '任厨房', attrs: null },
  { id: 'mikura', name: '米仓', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '任厨房', attrs: null },
  { id: 'james', name: '詹姆斯', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '任厨房', attrs: null },
  { id: 'derek_branch', name: '德瑞可', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '可任分店经理（分店待核，见 BRANCH_SPEC_PENDING）', attrs: null },
];
/** 池表口径注明：上列 8 条是文里点名的首批条目，不是全池；全池 20 招聘 + 1 脚本
 *  + 3 联动按 EMPLOYEE_POOL_ORAL 登记，联动 3 名的姓名文里未给出，不编造。 */
/** 经理门槛（#259）：料理至少 500 解锁 9 级菜（三源合），只落字段与判定点。 */
export const SENIOR_MANAGER_GATE = { requiredCooking: 500, unlocksRecipeLevel: 9 } as const;
/** 员工等级取舍双口径（#261/#464，社区口径并列登记，不裁）：核心升 10 性价比最高；
 *  或升 15 解锁菜谱后收手。 */
export const EMPLOYEE_LEVEL_ORAL = [
  '核心员工升到 10 级性价比最高（社区口径 S62）',
  '升到 15 级解锁菜谱后收手（社区口径 S68）',
] as const;
/** 魅力上限公式（#463）：每满 50 点魅力，额外调料数量上限 +1。
 *  这是上限不是概率；额外食材概率公式未核，下方判定点保持 null 待核。 */
export function charmExtraIngredientCap(charm: number): number {
  const c = typeof charm === 'number' && Number.isFinite(charm) && charm > 0 ? Math.floor(charm) : 0;
  return Math.floor(c / 50);
}
/** 三结算挂点（#255/#444）：服务移速系数、筹备派遣目标数、魅力额外概率。
 *  方向已核但系数公式未核，一律返回 null 表示「待核不可结算」，由接线方决定
 *  是否用演示系数并显式标注；禁止在此编造公式冒充原作。 */
export function serviceMoveSpeedFactor(_attrs: EmployeePoolEntry['attrs']): number | null { return null; }
export function dispatchTargetBonus(_attrs: EmployeePoolEntry['attrs']): number | null { return null; }
export function dispatchExtraChance(_attrs: EmployeePoolEntry['attrs']): number | null { return null; }

/* ---- 小费来源分账（#256/#257）----
 * 现行小费 = 基础 × 顾客 tipMult（restaurant 持有结算）；小费达人是稳定来源，
 * 其加成数值未核为 null。魅力明确不在账上：helper 只收 tipMult 与达人标记。 */
export const TIP_TALENT = {
  skillId: 'tipMaster',
  label: '小费达人',
  /** 达人加成数值待核（null），有标记时 UI 显「稳定来源已登记·加成待核」。 */
  bonusMult: null as number | null,
  excludesCharm: true,
} as const;
export function tipMultiplier(customerTipMult: number, hasTipMaster: boolean): number {
  const base = typeof customerTipMult === 'number' && Number.isFinite(customerTipMult) ? customerTipMult : 1;
  if (!hasTipMaster || TIP_TALENT.bonusMult == null) return base;
  return base * TIP_TALENT.bonusMult;
}

/* ---- 分店与装修（#262/#263/#445/#461/#280/#462）----
 * 分店整组为社区口径待官方核：只登记结构规格，不接任何数值结算与 UI 购买口；
 * 装修已裁定无数值效果，防「小费 +30」孤证回潮在此写死注释。 */
export const BRANCH_SPEC_PENDING = {
  status: '待官方核（社区口径，勿直实现数值）',
  shopLevel: '铂金',
  vipChefs: 3,
  staffing: { manager: 1, chefs: 2, lobby: 2 },
  openingCost: 20000,
  managerCandidate: '德瑞可（可任经理）',
  automation: '配自动倒啤酒职员可自动化（触发条件待核）',
} as const;
export const DECORATION_RULE = {
  numericEffect: 0,
  note: '装修无数值效果，只让店铺好看，收益归店铺等级本身（已裁定）；「小费每桌 +30」为同页孤证不采用（S171），任何装修面不得回潮该数值',
} as const;

/** 演示平衡登记（#268/#269/#455）：本域只登记口径，不持有餐厅运行参数。
 *  现行四菜价 800/1400/2400/6000 与 10 天还清算术绑定在 DATA.recipes 价格注；
 *  客流上限、座位与生成间隔由 restaurant.ts 持有（MAX_SEATS 等），夜长演示值
 *  90 秒在 DATA.meta.nightSeconds。改任一者须三处同表复跑还清算术。 */
export const MENU_DEMO_BALANCE_NOTE =
  '演示校准：四菜价与客流、夜长 90 秒、还债分成同表，动一处须复跑 10 天还清算术（#268/#269/#455 均标演示）';

/** 与旧链路 window.DATA 兼容（compat A4）：模块求值时同步挂出。 */
if (typeof window !== 'undefined') window.DATA = DATA;
