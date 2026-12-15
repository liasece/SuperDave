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
  counterFinish: 'wood' | 'teal' | 'plum';
  teaAssistant: boolean;
  /** 已雇员工（初始空：现行戴夫一人包办，补人由招聘面板接线时写入）。 */
  employees: Array<{
    id: string;
    level: number;
    attrs: { cooking: number; service: number; prep: number; charm: number } | null;
    specialty?: string;
    manager?: boolean;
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
