/**
 * 存档序列化（S v2）— 由旧 src/js/save.js 迁入，行为逐条对齐。
 *
 * 只做三件事：给默认状态、序列化、反序列化。版本号写死在状态里，
 * 之后若改 S 结构（加字段/改语义），version 递增并由主控的 migrate()
 * 把旧档逐字段补齐后写回新键；只有结构不兼容且无法迁移时才作废旧档，
 * 避免半新半旧的存档把玩法逻辑搞出未知分支。
 *
 * v2 在 v1 基础上新增：phase（一天三段）、carryWeight/carryCap（载重）、
 * carry（装载箱升级线）、weapons/equippedWeapon、amulets、materials、
 * fishEggs、farm（养鱼场 + 海藻农场）、village、quests、miniGames、
 * photos；codex 升级为 { fishId: {count, bestStars} }。
 * 菜单域追加可选 restaurant 切片（员工/美味度历史/Cooksta/料理火/好评/菜单池，
 * 见 RestaurantSlice），不递增 version，旧档缺省由 ensureRestaurantSlice 补齐。
 */
import type { GameState } from '../support/types';

/* ---- 菜单与经营系统存档切片（菜单域，可选字段，旧档缺省兼容）----
 * 硬约束：本切片全部字段可选，旧档没有 restaurant 时 ensureRestaurantSlice
 * 补默认值且行为与旧版一致（员工空、火 0、好评 0、菜单池空槽、份量账空）。
 * version 不递增：新字段纯追加、旧逻辑不读它也不会坏，符合文件头「结构不兼容
 * 才作废旧档」的口径。双账（#270/#458）在此分开：icebox 是物理冰柜账（既有
 * 字段不动），menu.portions 是今晚菜单份量池账，打烊废弃只清后者。 */
export interface MenuPoolSlice {
  /** 今日菜单槽位（recipeId 或 null 空槽），长度 5 对齐图04 左栏行数。 */
  slots: Array<string | null>;
  /** 菜单池份量账 { recipeId: 今晚可售份数 }；营业结束须废弃清零（#93）。 */
  portions: Record<string, number>;
  autoSupply: boolean;
  /** 已上架/已获得过的菜（含 NEW 已读判定源，#448/#281）。 */
  openedRecipeIds: string[];
  /** 看过 NEW 红标的菜（点开即清，#448）。 */
  seenNewRecipeIds: string[];
  /** 按获得排序键时间戳 { recipeId: 序号 }。 */
  obtainedAt: Record<string, number>;
}
export interface RestaurantSlice {
  /** 已雇员工（初始空：现行戴夫一人包办，补人由招聘面板接线时写入）。 */
  employees: Array<{
    id: string; level: number;
    attrs: { cooking: number; service: number; prep: number; charm: number } | null;
    specialty?: string; manager?: boolean;
  }>;
  /** 美味度历史最高 { recipeId: best }，只增不减（#453）。 */
  tastinessBest: Record<string, number>;
  /** Cooksta 等级（1..6，钻石门槛 375 见 game-data COOKSTA_LEVELS）。 */
  cookstaLevel: number;
  /** 料理之火余额（#252/#459，来源表待核，字段先行）。 */
  cookingFire: number;
  /** 好评数（#275 头部账号条直读源；分母口径待核，缺省 null）。 */
  goodReviews: number;
  goodReviewTarget: number | null;
  /** 已研究上架菜（#252）。 */
  researchedRecipeIds: string[];
  /** 分店已开标记：待官方核前恒 false（#262），不接购买结算。 */
  branchUnlocked: boolean;
  menu: MenuPoolSlice;
}

export function defaultRestaurantSlice(): RestaurantSlice {
  return {
    employees: [],
    tastinessBest: {},
    cookstaLevel: 1,
    cookingFire: 0,
    goodReviews: 0,
    goodReviewTarget: null,
    researchedRecipeIds: [],
    branchUnlocked: false,
    menu: {
      slots: [null, null, null, null, null],
      portions: {},
      autoSupply: false,
      openedRecipeIds: [],
      seenNewRecipeIds: [],
      obtainedAt: {},
    },
  };
}

/** 旧档补齐入口：S 上没有或残缺 restaurant 整片时填默认值，已有合法值逐项保留。
 *  供组合根 migrate、菜单面板打开时调用；不改 icebox 等既有字段。 */
export function ensureRestaurantSlice(S: GameState): RestaurantSlice {
  const raw = (S as unknown as Record<string, unknown>).restaurant;
  const base = defaultRestaurantSlice();
  if (!raw || typeof raw !== 'object') {
    (S as unknown as Record<string, unknown>).restaurant = base;
    return base;
  }
  const r = raw as Record<string, unknown>;
  const menuRaw = (r.menu && typeof r.menu === 'object') ? (r.menu as Record<string, unknown>) : {};
  const merged: RestaurantSlice = {
    employees: Array.isArray(r.employees) ? (r.employees as RestaurantSlice['employees']) : base.employees,
    tastinessBest: (r.tastinessBest && typeof r.tastinessBest === 'object') ? (r.tastinessBest as Record<string, number>) : base.tastinessBest,
    cookstaLevel: typeof r.cookstaLevel === 'number' && r.cookstaLevel >= 1 ? r.cookstaLevel : base.cookstaLevel,
    cookingFire: typeof r.cookingFire === 'number' && r.cookingFire > 0 ? r.cookingFire : 0,
    goodReviews: typeof r.goodReviews === 'number' && r.goodReviews > 0 ? r.goodReviews : 0,
    goodReviewTarget: typeof r.goodReviewTarget === 'number' ? r.goodReviewTarget : null,
    researchedRecipeIds: Array.isArray(r.researchedRecipeIds) ? (r.researchedRecipeIds as string[]) : base.researchedRecipeIds,
    branchUnlocked: r.branchUnlocked === true,
    menu: {
      slots: Array.isArray(menuRaw.slots) ? (menuRaw.slots as Array<string | null>) : base.menu.slots,
      portions: (menuRaw.portions && typeof menuRaw.portions === 'object') ? (menuRaw.portions as Record<string, number>) : base.menu.portions,
      autoSupply: menuRaw.autoSupply === true,
      openedRecipeIds: Array.isArray(menuRaw.openedRecipeIds) ? (menuRaw.openedRecipeIds as string[]) : base.menu.openedRecipeIds,
      seenNewRecipeIds: Array.isArray(menuRaw.seenNewRecipeIds) ? (menuRaw.seenNewRecipeIds as string[]) : base.menu.seenNewRecipeIds,
      obtainedAt: (menuRaw.obtainedAt && typeof menuRaw.obtainedAt === 'object') ? (menuRaw.obtainedAt as Record<string, number>) : base.menu.obtainedAt,
    },
  };
  (S as unknown as Record<string, unknown>).restaurant = merged;
  return merged;
}

export interface SaveApi {
  KEY: string;
  LEGACY_KEYS: string[];
  defaultState(): GameState;
  load(): GameState | null;
  save(S: GameState): void;
  reset(): void;
}

/** 默认债务读 DATA.meta.startDebt，但本层不 import 数据表（避免环依赖），
 *  由组合根注入债务常量，与旧版「运行期读 DATA」等价。 */
export interface SaveDeps {
  startDebt: number;
}

export function createSave(deps: SaveDeps): SaveApi {
  return {
    KEY: 'dave_demo_save_v2',

    defaultState(): GameState {
      return {
        version: 2,
        day: 1,
        phase: 'morning', // morning | afternoon | night
        cash: 0,
        debt: deps.startDebt,
        icebox: {}, // { fishId: count } 餐厅食材
        carryWeight: 0, // 本次潜水当前背负重量
        carryCap: 30, // 当前载重上限（受装载箱 + 护符影响）
        upgrades: { harpoon: 1, tank: 1, fins: 1, light: 1, carry: 1 },
        weapons: { harpoon: { level: 1, owned: true } },
        equippedWeapon: 'harpoon',
        amulets: { owned: [], equipped: [] },
        materials: {},
        fishEggs: {},
        farm: {
          ponds: [
            { unlocked: true, level: 1, fish: {} },
            { unlocked: false, level: 1, fish: {} },
            { unlocked: false, level: 1, fish: {} },
            { unlocked: false, level: 1, fish: {} },
            { unlocked: false, level: 1, fish: {} },
            { unlocked: false, level: 1, fish: {} },
          ],
          plots: [],
        },
        village: { trust: 0, unlocked: false },
        story: { chapter: 0, completedChapters: [] },
        quests: { active: {}, done: {} },
        miniGames: { best: {}, unlocked: {}, fishmanCoin: 0, daily: {}, seahorseRegistry: { registered: [], bonusGranted: false } },
        photos: {},
        demoPhotos: {},
        achievements: { claimed: {} },
        codex: {}, // { fishId: { count, bestStars } }
        bossKingcrab: 0,
        bossMegalodon: 0,
        bossGiantAniso: 0,
        bossGreatWhite: 0,
        bossGiantSquid: 0,
        stats: { totalCaught: 0, totalRevenue: 0, bestNight: 0, dives: 0 },
        // 菜单与经营切片（可选新字段，追加不递增 version；旧档由 ensureRestaurantSlice 补齐）
        restaurant: defaultRestaurantSlice(),
        settings: { sound: false }, // 默认静音，玩家主动开启后才存 true
      };
    },

    /** 认得的旧版键：读到旧档后 load 返回它，由主控的 migrate() 升级成 v2 再写回 KEY。 */
    LEGACY_KEYS: ['dave_demo_save_v1'],

    load(): GameState | null {
      try {
        const raw = localStorage.getItem(this.KEY);
        if (!raw) {
          // 新版本首次启动：旧键里可能还有 v1 存档，按迁移处理而不是当成无档。
          for (const key of this.LEGACY_KEYS) {
            const legacy = localStorage.getItem(key);
            if (legacy) return JSON.parse(legacy) as GameState;
          }
          return null;
        }
        const s = JSON.parse(raw) as GameState;
        if (!s || typeof s.day !== 'number' || !s.upgrades) return null;
        return s;
      } catch {
        return null;
      }
    },

    save(S: GameState): void {
      try {
        localStorage.setItem(this.KEY, JSON.stringify(S));
      } catch { /* 隐私模式等场景写入失败不影响游玩 */ }
    },

    reset(): void {
      try {
        localStorage.removeItem(this.KEY);
        // 旧键也一起清：否则删档后 load() 又从 v1 旧档读回来，玩家删不掉档。
        for (const key of this.LEGACY_KEYS) localStorage.removeItem(key);
      } catch { /* 忽略 */ }
    },
  };
}
