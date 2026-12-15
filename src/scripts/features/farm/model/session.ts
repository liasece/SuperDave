import type { GameState } from '../../../support/types.ts';
import type { HarvestOut, FarmStopResult, FxParticle, Flyer } from '../contracts.ts';

export function freshSession() {
  return { cashGain: 0, spent: 0, crops: 0, fishSold: 0, fishSent: 0, eggs: 0, materials: 0 };
}

export function createFarmSession() {
  return {
    save: null as GameState | null, // 当前存档引用（start 时绑定，之后跟随同一对象）
    mode: 'fish', // fish | kelp | land（land 为俯视斜面院落，#96）
    landU: 1.2, // land 模式玩家栅格坐标（会话态，不进存档）
    landV: 6.2, // land 模式玩家栅格坐标（会话态，不进存档）
    sel: { fish: 0, kelp: 0 }, // 当前选中的池塘 / 地块下标
    picker: null as 'egg' | 'seed' | null, // null | 'egg' | 'seed'：canvas 内的选择浮层
    finished: false,
    result: null as FarmStopResult | null,
    elapsed: 0, // 动画时钟（秒），不参与任何生长计算
    mouse: { x: -1, y: -1 },
    lastHarvest: null as HarvestOut | null, // 最近一次 harvest() 的汇总（调试/展示用）
    session: freshSession(), // 本次进入农场的收支统计，stop() 时进 result
    fx: [] as FxParticle[],
    flyers: [] as Flyer[],
    feedPulse: { pond: -1, age: 99 }, // 最近一次放卵/喂食的池塘与时间，87 聚拢用
    player: null as {
      x: number;
      y: number;
      vx: number;
      vy: number;
      facing: number;
      walk: number;
      animT: number;
      moving?: boolean;
    } | null,
    camera: { x: 0 }, // 横向镜头偏移（世界 x → 屏幕 x 只减这一个数）
    keys: {} as Record<string, boolean>, // 键盘按下状态（keydown 记真、keyup 记假；WASD + 方向键共用）
    panelOpen: false, // 池塘/地块管理面板是否打开（打开时冻结移动）
    nearIdx: -1, // 当前最近且在交互范围内的池塘/地块下标（-1 = 没有）
  };
}

export type FarmSession = ReturnType<typeof createFarmSession>;
