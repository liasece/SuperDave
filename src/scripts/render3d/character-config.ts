/**
 * character-config.ts — 角色「人物 × 状态 × 姿态」唯一配置表（场景取模型与动画的唯一入口）。
 *
 * 为什么要把这张表独立出来：此前 KEYS 写在 actors.ts 工厂内部，场景在潜水里
 * 直写 'chars:dave_diving'、数据表在 customers/villagers 里存模型键、餐厅界面
 * 直写 'chars:customer_a_daily'，同一个人物在四处各记一份模型名，改模型或换
 * 状态要全仓搜字符串，而且动画段（walk/stand）还靠姿态名里的子串猜测。
 * 现在收敛成两层语义：状态（state）决定用哪个状态模型，姿态（pose）只决定在
 * 该模型上播哪一段动画；PROFILES 里的 pose→anim 名同时就是场景层合法姿态名
 * 的事实来源，新增人物或状态只改本表一处。
 *
 * 动画绑定纪律（AGENTS.md「动作、动画绑定要具体模型上」）：anim 是在所选状态
 * 模型上声明的动画段名（见 tools/render3d/render.ts 清单 anims 与 animSpecsFor），
 * 本表登记的每段动画都必须属于其 model，取帧层不声明时回落首段——绝不跨模型
 * 借段。正面人物与侧面人物分别绑定自己的动画段。
 */

export interface CharacterPoseDef {
  /** 场景层姿态名（drawCharacter 的 pose 入参）。 */
  pose: string;
  /** 该状态模型上要播的动画段名；未声明即用模型首段（单段模型如潜泳）。 */
  anim?: string;
}

export interface CharacterStateDef {
  /** 状态名：同一人物换装即换状态（潜泳/日常/装备行走/帮厨/立绘）。 */
  state: string;
  /** 模型规格键 <cat>:<name>，只允许在本表出现，场景与数据表不得直写。 */
  model: string;
  /** 该状态模型声明的动画段（与清单 anims 同值，供校验与文档）；首段即缺省段。 */
  anims: string[];
  /** 场景合法姿态：姿态名 → 动画段。 */
  poses: CharacterPoseDef[];
}

export interface CharacterDef {
  /** 人物 id（场景 drawCharacter 的 charId、数据表的 char 字段统一用它）。 */
  id: string;
  /** 中文名只作注释与头像名映射的锚点，不参与取帧。 */
  label: string;
  /** 头像/立绘状态名（对话框头像用）。 */
  portraitState: string;
  states: CharacterStateDef[];
}

function poses(...entries: Array<[string, string?]>): CharacterPoseDef[] {
  return entries.map(([pose, anim]) => (anim === undefined ? { pose } : { pose, anim }));
}

/** 潜泳状态只有一段 swim 动画，姿态名只登记 swim：站立姿态不得在本状态借道，
 * 因为无状态站立请求若落到这里会以首段 swim 渲染成横向游泳，站立调用必须
 * 显式 state（或走无状态面的日常首命中），状态是硬约束而非建议。 */
const DIVE: CharacterStateDef = {
  state: 'diving', model: 'chars:dave_diving', anims: ['swim'],
  poses: poses(['swim']),
};
/** 侧面直立状态（装备行走/日常行走/帮厨行走）共用 walk+stand 两段。 */
function frontState(state: string, model: string, extra: Array<[string, string?]> = []): CharacterStateDef {
  return {
    state, model, anims: ['stand', 'walk'],
    poses: poses(['stand', 'stand'], ['walk', 'walk'], ['portrait', 'stand'], ...extra),
  };
}
function personState(state: string, model: string): CharacterStateDef {
  return frontState(state, model);
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'dave', label: '戴夫', portraitState: 'dailyFront',
    states: [
      DIVE,
      {
        state: 'daily', model: 'chars:dave_daily', anims: ['stand', 'walk', 'jump'],
        poses: poses(['stand', 'stand'], ['walk', 'walk'], ['jump', 'jump']),
      },
      {
        state: 'gear', model: 'chars:dave_gear', anims: ['stand', 'walk'],
        poses: poses(['standSea', 'stand'], ['walkSea', 'walk'], ['stand', 'stand'], ['walk', 'walk']),
      },
      {
        state: 'chef', model: 'chars:dave_chef', anims: ['stand', 'walk'],
        poses: poses(['chefWalk', 'walk'], ['stand', 'stand'], ['walk', 'walk']),
      },
      {
        /* 陆地农场俯视背面：独立状态独立模型（正面整圈转 π 的背面朝向），
         * 姿态名用 landStand/landWalk 与侧面 walk/stand 分开，避免无状态解析
         * 把背面姿态与侧面姿态混为一谈；农场调用必须显式带 state:'landFarm'。 */
        state: 'landFarm', model: 'chars:dave_landfarm', anims: ['stand', 'walk'],
        poses: poses(['landStand', 'stand'], ['landWalk', 'walk']),
      },
      frontState('dailyFront', 'chars:dave_daily_front'),
      /* chef 是餐厅正面帮厨的正式姿态名（吧台/倒茶/上菜落座三处调用），必须登记
       * 在 chefFront 自己的 poses 里：显式 state 是硬约束，姿态不在本状态即无解
       * 落占位，绝不能靠「状态不合就去别的顺序找状态」的回落碰巧命中。 */
      frontState('chefFront', 'chars:dave_chef_front', [['chef', 'stand']]),
    ],
  },
  ...[['gardener', '菜农'], ['grower', '稻农']].map(([id, label]) => ({
    id, label, portraitState: 'landFarm',
    states: [{ state: 'landFarm', model: 'chars:' + id + '_landfarm', anims: ['stand'], poses: poses(['tend', 'stand']) }],
  })),
  { id: 'ella', label: '艾拉', portraitState: 'daily', states: [personState('daily', 'chars:ella_daily')] },
  { id: 'collector', label: '催债人', portraitState: 'daily', states: [personState('daily', 'chars:collector_daily')] },
  { id: 'kobura', label: '可布拉', portraitState: 'daily', states: [personState('daily', 'chars:kobura_daily')] },
  { id: 'smith', label: '铁匠', portraitState: 'daily', states: [personState('daily', 'chars:smith_daily')] },
  { id: 'elder', label: '村长', portraitState: 'daily', states: [personState('daily', 'chars:elder_daily')] },
  { id: 'customer_a', label: '顾客甲', portraitState: 'daily', states: [personState('daily', 'chars:customer_a_daily')] },
  { id: 'customer_b', label: '顾客乙', portraitState: 'daily', states: [personState('daily', 'chars:customer_b_daily')] },
  { id: 'customer_c', label: '顾客丙', portraitState: 'daily', states: [personState('daily', 'chars:customer_c_daily')] },
  { id: 'bancho', label: '班乔', portraitState: 'daily', states: [personState('daily', 'chars:bancho_daily')] },
  { id: 'duff', label: '达飞', portraitState: 'daily', states: [personState('daily', 'chars:duff_daily')] },
];

const BY_ID = new Map<string, CharacterDef>(CHARACTERS.map((c) => [c.id, c]));

/** 姿态 → 状态模型的解析结果（key 是模型规格键，anim 是要播的段）。 */
export interface ResolvedCharacterPose {
  key: string;
  anim?: string;
  state: string;
}

/**
 * 按状态名解析：显式 state 是硬约束（状态选模型，姿态只在本模型内选段），
 * 状态未知才按姿态在各状态里找首个命中。姿态在所选状态内不存在时返回 null，
 * 调用方必须落占位或改对调用，绝不跨状态借模型——跨状态找姿态正是此前
 * 潜泳模型被站立请求误命中的根源，所以这条路已经删除。
 * 这是场景取角色模型与动画的唯一正式入口；返回 null 表示人物、状态或姿态
 * 不在本状态表内，同样落占位而不是猜模型键。
 */
export function resolveCharacterPose(
  charId: string,
  pose: string | null | undefined,
  state?: string | null,
): ResolvedCharacterPose | null {
  const def = BY_ID.get(charId);
  if (!def) return null;
  if (state) {
    const wanted = def.states.find((s) => s.state === state);
    if (!wanted) return null;
    if (!pose) {
      const head = wanted.poses.find((x) => x.pose === 'stand') ?? wanted.poses[0];
      return head ? { key: wanted.model, anim: head.anim, state: wanted.state } : null;
    }
    const hit = wanted.poses.find((x) => x.pose === pose);
    return hit ? { key: wanted.model, anim: hit.anim, state: wanted.state } : null;
  }
  if (pose) {
    for (const s of def.states) {
      const hit = s.poses.find((x) => x.pose === pose);
      if (hit) return { key: s.model, anim: hit.anim, state: s.state };
    }
    return null;
  }
  /* 无姿态无状态时回落头像状态的显式 stand 登记（不是首段猜测）：裸
   * drawCharacter(charId, null) 仍要画得出东西，与旧注册表退路同义。
   * 头像状态若未登记 stand（潜泳类？）取其首段，属该状态自己的段。 */
  const ps = def.states.find((s) => s.state === def.portraitState) ?? def.states[0];
  if (!ps) return null;
  const head = ps.poses.find((x) => x.pose === 'stand') ?? ps.poses[0];
  return head ? { key: ps.model, anim: head.anim, state: ps.state } : null;
}

/** 查某人物的头像模型键（对话框头像、UI 图标只认人物 id，不认模型键）。 */
export function portraitModelFor(charId: string): string | null {
  const def = BY_ID.get(charId);
  if (!def) return null;
  const s = def.states.find((x) => x.state === def.portraitState) ?? def.states[0];
  return s ? s.model : null;
}

/** 旧 KEYS 兼容面（window.Actors.KEYS）：由同一张表派生，不另维护第二份。
 * 同名姿态先登记者赢：与 resolveCharacterPose 无状态首命中同序，所以
 * KEYS.dave.stand/walk 落在日常状态而不是被后面的正面状态覆盖。这是旧
 * 兼容面而非正式入口，正式调用一律走 resolveCharacterPose。 */
export function buildLegacyKeys(): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const c of CHARACTERS) {
    const entry: Record<string, string> = {};
    for (const s of c.states) {
      for (const p of s.poses) {
        if (!(p.pose in entry)) entry[p.pose] = s.model;
      }
    }
    /* 立绘入口名 portrait 恒指头像状态模型（Dave 的 portrait 是日常正面）。 */
    const portraitModel = portraitModelFor(c.id);
    if (portraitModel) entry.portrait = portraitModel;
    out[c.id] = entry;
  }
  return out;
}
