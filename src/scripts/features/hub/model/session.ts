import type { GameState } from '../../../support/types.ts';
import type { PanelState, HubResult, PlayerShape, Particle, Bubble } from '../contracts.ts';

export function createHubSession() {
  return {
    save: null as GameState | null, // 当前存档引用（start 绑定；只读，不在本模块写存档）
    started: false, // 是否处于进行中（已 start 且未 stop）
    finished: false, // 是否已结束本局（起飞/睡觉完成）
    result: null as HubResult | null, // 结束时交给主控的对象：{ goto } 或 { goto:'sleep' }
    player: null as PlayerShape | null,
    camera: { x: 0, y: 0 },
    keys: {} as Record<string, boolean>,
    panel: null as PanelState | null,
    panelScroll: 0,
    t: 0, // 场景累计时间（浮尘/灯光动画用，不参与任何玩法判定）
    sleepPending: 0, // 睡觉动画倒计时（>0 时冻结移动，归零翻 finished）
    sleepT: 0, // 睡觉动画已走秒数（只在触发后累加，避免未触发先显示 Z 字）
    hover: { x: -1, y: -1 } as { x: number; y: number }, // 面板行悬停光标（屏幕坐标）
    particles: [] as Particle[],
    bubbles: [] as Bubble[],
  };
}

export type HubSession = ReturnType<typeof createHubSession>;
