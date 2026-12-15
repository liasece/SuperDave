import type { NpcSpot, PanelState, PlayerState, VillageResult, CompletedEntry, VillageState, Bubble, Particle } from '../contracts.ts';

export function createVillageSession() {
  return {
    save: null as VillageState | null, // 存档引用（外部传进来，模块直接读写村庄/任务字段）
    pendingGoto: null as { minigame: string } | null, // 游戏厅直达请求：面板选好游戏后随 finish 结果交给主控跳场景
    started: false, // start 之后、finish 之前为 true
    finished: false, // 本局是否已结束（离开村庄）
    result: null as VillageResult | null, // finished 后给主控读的结果对象
    player: null as PlayerState | null,
    camera: { x: 0 },
    npcs: [] as NpcSpot[], // 归一化后的 NPC 实体（站位 + 展示信息）
    keys: {} as Record<string, boolean>, // 键盘按下状态（keydown/keyup 都记录）
    panel: null as PanelState | null, // 当前打开的面板 { type, npcId, title, lines, rows, footer }
    mouse: { x: -1, y: -1 }, // 画布坐标，仅用于面板行的悬停高亮
    t: 0, // 场景累计秒数
    bubbles: [] as Bubble[], // 上浮气泡
    particles: [] as Particle[], // 任务完成的粒子
    banner: null as { text: string; life: number; age: number; color: string } | null, // 任务完成横幅
    questBeam: null as { x: number; y: number; age: number; life: number } | null, // 任务交付光柱+星标弹跳（#79），update 推进、过期清零
    dialogBubble: null as { npcId: string; text: string; bornAt: number; expires: number } | null, // 世界内对话气泡（#78）
    panelTypeT: 0, // 面板说明逐字计时（#78），openPanel 时归零、update 推进
    messages: [] as Array<{ text: string; type: string; life: number }>, // UI.toast 不可用时的画布内提示
    visitCompleted: [] as CompletedEntry[], // 本次进村完成的任务 [{id,name,reward}]
    welcomed: new WeakSet<VillageState>(), // 同一存档只播一次欢迎对话，换档后不再持有旧对象。
  };
}

export type VillageSession = ReturnType<typeof createVillageSession>;
