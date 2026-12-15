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
    levelDemo: 1,
    tastinessDemo: 20,
    unlockKind: 'base',
    researchFireCost: null,
    extraMaterials: [],
    obtainedOrderDemo: 0,
    flavorText: '饭团压实得恰到好处，鱼生薄薄一片盖在上头。入口先是米的甜，再是鱼的鲜，一口就讲清楚了基本功。',
    starRule: '星级由捕获决定：枪/刀 1 星、鱼叉 2 星、网枪/睡枪可到三星',
  },
  sashimi: {
    levelDemo: 2,
    tastinessDemo: 35,
    unlockKind: 'base',
    researchFireCost: null,
    extraMaterials: [],
    obtainedOrderDemo: 1,
    flavorText: '厚切的三片平码在盘上，断面干净得能照见灯。蘸一点芥末送进口里，鲜味是直接冲上来的。',
    starRule: '星级由捕获决定：枪/刀 1 星、鱼叉 2 星、网枪/睡枪可到三星',
  },
  maki: {
    levelDemo: 2,
    tastinessDemo: 45,
    unlockKind: 'base',
    researchFireCost: null,
    extraMaterials: [],
    obtainedOrderDemo: 2,
    flavorText: '卷得紧实，切面一格不虚。鰤鱼的油脂和蟹肉的甜被海苔一包，咬下去先脆后润。',
    starRule: '星级由捕获决定：枪/刀 1 星、鱼叉 2 星、网枪/睡枪可到三星',
  },
  deluxe: {
    levelDemo: 3,
    tastinessDemo: 70,
    unlockKind: 'base',
    researchFireCost: null,
    extraMaterials: [],
    obtainedOrderDemo: 3,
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
  sardine: '浅海 0–440m',
  mackerel: '浅海 0–440m',
  clownfish: '浅海 0–440m',
  crab: '浅海 0–440m',
  yellowtail: '中海 440–1120m',
  squid: '中海 440–1120m',
  octopus: '中海 440–1120m',
  lobster: '中海 440–1120m',
  anglerfish: '深海 1120–1900m',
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
  name: string;
  totalPrice: number | null;
  note: string;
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
  {
    id: 'raul',
    name: '拉乌尔',
    sourceKind: 'recruit',
    countsWithoutCollab: true,
    specialty: '饮料制造达人：所有饮料售价 +10 元',
    attrs: null,
  },
  { id: 'maki', name: '真纪', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '任厨房', attrs: null },
  { id: 'mikura', name: '米仓', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '任厨房', attrs: null },
  { id: 'james', name: '詹姆斯', sourceKind: 'recruit', countsWithoutCollab: true, specialty: '任厨房', attrs: null },
  {
    id: 'derek_branch',
    name: '德瑞可',
    sourceKind: 'recruit',
    countsWithoutCollab: true,
    specialty: '可任分店经理（分店待核，见 BRANCH_SPEC_PENDING）',
    attrs: null,
  },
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
export function serviceMoveSpeedFactor(_attrs: EmployeePoolEntry['attrs']): number | null {
  return null;
}
export function dispatchTargetBonus(_attrs: EmployeePoolEntry['attrs']): number | null {
  return null;
}
export function dispatchExtraChance(_attrs: EmployeePoolEntry['attrs']): number | null {
  return null;
}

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
