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
    startDebt: 500000, // 两种模式共用初始债务，航季还要完成航线。
    dailyInterest: 5000, // 每天打烊后催债人收的利息（给玩家持续压力）
    maxDays: 10, // 仅十日挑战检查天数上限。
    iceboxCap: 20, // 基础容量，装载箱和码头冷库提供额外空间。
    nightSeconds: 90, // 每晚营业时长
    winDebtNote: '还清 500,000 円债务，寿司店就正式归你',
  },

  /* ---- 海域分层：深度带决定背景、出场鱼群与危险度 ----
   * 440/1120 分界与三档目标鱼群数（14/10/7）为演示海域带（#43），原作未核前不冒充原作阈值；两倍地图（深度1900m）后分界按比例放大；
   * 鱼类起源深度表 FISH_ORIGIN_DEPTH 与本表同源登记，正式数值待海域机制核定后替换。 */
  zones: [
    {
      id: 'shallow', name: '浅海', from: 0, to: 440, bg: 'scene:bg_shallow', danger: 0.4,
      desc: '阳光充足的珊瑚礁，鱼群密集，适合练手',
    },
    {
      id: 'mid', name: '中海', from: 440, to: 1120, bg: 'scene:bg_mid', danger: 1.0,
      desc: '沉船与岩柱之间出没着值钱的中型鱼',
    },
    {
      id: 'deep', name: '深海', from: 1120, to: 1900, bg: 'scene:bg_deep', danger: 2.0,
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
   * char 是人物 id（只认人物，模型与头像状态查 character-config 唯一表）；patience 秒；tipMult 小费性格系数（越大方）
   * 小费裁定（#256，已裁定不可推翻）：魅力不影响小费，只影响派遣概率；小费只认
   * 顾客性格 tipMult 与将来小费达人技能（见下方 TIP_TALENT），任何人不得把
   * 员工魅力读进小费公式。
   */
  customers: [
    { char: 'customer_a', name: '上班族', patience: 26, tipMult: 1.0 },
    { char: 'customer_b', name: '女游客', patience: 22, tipMult: 1.2 },
    { char: 'customer_c', name: '豪爽大叔', patience: 30, tipMult: 0.9 },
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
      descs: ['载重 30 公斤，冰柜 20 格', '载重 45 公斤，冰柜 25 格', '载重 60 公斤，冰柜 30 格', '载重 75 公斤，冰柜 35 格', '载重 90 公斤，冰柜 40 格'],
    },
  },

  /* ---- 剧情对话：main 按节点取用；{name} 由调用方替换 ---- */
  dialogs: {
    intro: [
      { name: '艾拉', text: '戴夫，我们要在第十晚打烊前还清 50 万円，才能保住寿司店。' },
      { name: '戴夫', text: '光靠晚上卖寿司哪里够啊……不过白天反正闲着也是闲着。' },
      { name: '艾拉', text: '我们白天出海捕鱼，晚上开店卖寿司。你也可以在鱼市卖鱼，直接用现金还款。' },
      { name: '戴夫', text: '成交！先下浅海练练手，氧气见底就赶紧上浮。' },
    ],
    dayStart: [
      { name: '艾拉', text: '我们先看看冰柜里剩了什么，再决定今天要捕哪些鱼。' },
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
    zoneShallow: '浅海 0-440m',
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
  weightedPick<T>(list: T[], weightFn: (item: T) => number, random = Math.random): T {
    let total = 0;
    for (const it of list) total += weightFn(it);
    let r = random() * total;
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
    { id: 'kobura', name: '柯布拉', char: 'kobura', role: '无人机解锁', desc: '村庄的发明家，信任到一定值送你无人机' },
    { id: 'smith', name: '铁匠', char: 'smith', role: '武器强化', desc: '用材料强化武器等级' },
    { id: 'elder', name: '村长', char: 'elder', role: '任务发布', desc: '发布村庄任务，提升信任度' },
  ],

  /* ---- 任务系统：主线推进 + 支线奖励 ----
   * 章节字段只记录任务所属的原作主线阶段；第一章末的原作 Boss 是大王鱿鱼，
   * 所以 q2 的帝王蟹只表示序章目标，q6 的大王鱿鱼才负责写入第一章完成。 */
  quests: [
    {
      id: 'q1', name: '浅海丰收', type: 'main', chapter: 0, desc: '捕获 10 条沙丁鱼',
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
   * 坐标按两倍潜水世界几何选定（WORLD_W 7680 × WORLD_H 4800，SURFACE_Y 140），三海域各一个，
   * 玩家带着相机靠近点位时取景框变绿，拍照后写入 S.demoPhotos。原作 8 幅壁画的
   * 1–8 号位置仍未核实，本表不得被引用为原作位置。 */
  demoPhotoSpots: [
    // 三点全部锚到新石台台面顶上方的可达水层（判定半径 220px，zone 只决定选种不决定可达）：
    // 浅海点 (1152,740) 在 A 带塔 862-1442 顶 760 上方 20px（深度 251m 属浅带，下潜即达）；
    // 中海点 (2016,2800) 在 C 带塔 1706-2326 顶 2820 上方 20px（深度 1113m 属中带，贴塔顶站立即可锁定）——
    //   注意此点 x=2016 同列上方 A 带塔 1620-2220 顶 580 也在，但 220px 半径判定只认欧氏距离，
    //   玩家须沉到该塔顶层（y≈2800）才进半径，上层不会误锁；
    // 深海点 (5568,3880) 在 D 带塔 5248-5888 顶 3900 上方 20px（深度 1565m 属深带）。
    // 旧锚（桥面/塔侧水道口径）随第五轮重排整表迁移，半径 220px 口径不变。
    { id: 'demo_spot_shallow_01', name: '演示拍摄点 · 浅海礁石', zone: 'shallow', x: 1152, y: 740 },
    { id: 'demo_spot_mid_01', name: '演示拍摄点 · 中海沉船', zone: 'mid', x: 2016, y: 2800 },
    { id: 'demo_spot_deep_01', name: '演示拍摄点 · 深海岩壁', zone: 'deep', x: 5568, y: 3880 },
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
      desc: '柯布拉任务解锁，F 切换，点击或按空格捕获无人机附近的鱼，活捉三星',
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
