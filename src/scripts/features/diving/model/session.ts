import type { SceneView } from '../../../support/ports.ts';
import { roundRandom } from '../../../support/random.ts';
import type { DemoPhotoSpotDef, DiveResult, GameState } from '../../../support/types.ts';
import type {
  PlayerEntity,
  FishEntity,
  BossEntity,
  HarpoonEntity,
  SilhouetteFish,
  ChestEntity,
  ParticleEntity,
  BubbleEntity,
  CapGhostEntity,
} from '../contracts.ts';
import { W, H } from './config.ts';
import { buildGardens } from './gardens.ts';

export function createDivingSession() {
  return {
    ...roundRandom(0),
    discovered: new Set<number>(),
    rescued: false,
    survey: { stops: 0, steady: 0, portraits: [] as string[], fishName: '', zone: '' },
    toolPressed: false,
    nextCapacityNotice: 0,
    save: null! as GameState, // start 传入本次下潜的工作状态
    mode: 'normal', // normal | boss
    bossId: null as string | null,
    player: null as unknown as PlayerEntity, // start() 建场前由 !player 守卫先行返回，类型上先声明为实体以免各内部函数到处非空断言
    camera: { x: 0, y: 0 },
    fishes: [] as FishEntity[], // 普通鱼 + Boss + 召唤物
    harpoons: [] as HarpoonEntity[],
    chests: [] as ChestEntity[], // 海底宝箱
    particles: [] as ParticleEntity[],
    bubbles: [] as BubbleEntity[],
    caught: {} as Record<string, number>, // 本次下潜捕获 {id: count}
    caughtMax: {} as Record<string, number>, // 本次下潜每种鱼的最高捕获星级（结算估值用）
    diveCash: 0, // 本次下潜现金（宝箱）
    oxygenTimer: 0,
    elapsed: 0,
    spawnCooldown: 0,
    greatWhitePatrolT: 18, // 普通下潜巡鲨计时：不是 Boss 入场，而是平台间路过掠食者
    greatWhitePatrol: null as FishEntity | null,
    silhouettes: [] as SilhouetteFish[],
    boss: null as BossEntity | null, // Boss 实体引用
    finished: false,
    result: null as DiveResult | null,
    keys: {} as Record<string, boolean>,
    mouse: { x: W / 2, y: H / 2, down: false },
    shakeT: 0, // 屏幕震动计时
    animT: 0, // 本次下潜动画时钟（秒），不入存档
    reefField: buildGardens(),
    ripples: [] as Array<{ x: number; y: number; t: number; dur: number; maxR: number }>, // 破水/气泡破裂涟漪 {x,y,t,dur,maxR}
    capGhosts: [] as CapGhostEntity[], // 捕获飞包影/死亡翻肚影 {id,x,y,w,h,t,dur,kind}
    meleeArcs: [] as Array<{ x: number; y: number; a: number; t: number }>, // 近战挥击弧光 {x,y,a,t}
    muzzleFx: [] as Array<{ x: number; y: number; a: number; t: number; kind: string }>, // 枪口火光 {x,y,a,t,kind}
    sparkFx: [] as Array<{ x: number; y: number; a: number; t: number }>, // 叉命中环境火花 {x,y,a,t}
    chestBeams: [] as Array<{ x: number; y: number; t: number }>, // 宝箱光柱 {x,y,t}
    snow: [] as Array<{ x: number; y: number; r: number; ph: number; layer: number }>, // 海洋雪 {x,y,r,ph,layer}
    ropeState: null as { fish: FishEntity; t: number } | null, // 命中拉扯 {fish,t,maxHp}
    droneFxT: 0, // 无人机捕获尾迹计时
    capGhostKind: 'bag', // 下一次捕获影种类：bag 飞包 / drone 无人机卷吸
    photoFlashT: 0, // 拍照闪光计时
    photoPreview: null as { id: string | null; t: number } | null, // 拍照相纸预览 {id,t}
    camFx: 0, // 相机平滑跟随的未取整坐标
    camFy: 0, // 相机平滑跟随的未取整坐标
    activeTool: null as string | null,
    dronePos: { x: 0, y: 0, t: 0 },
    photoT: 0,
    photoTarget: null as FishEntity | null,
    photoSpotTarget: null as DemoPhotoSpotDef | null,
    cooldownT: 0,
    diveMats: {} as Record<string, number>,
    pitCollected: false,
    goldGot: {} as Record<number, boolean>,
  };
}

// 游动、生物和场景交互只能查看本局收获。入库与相册各自拥有可写的一小部分。
type Session = ReturnType<typeof createDivingSession>;
type Rewards = Pick<Session, 'diveCash' | 'caught' | 'caughtMax' | 'diveMats'>;
type Progress = Pick<GameState,
  'day' | 'voyage' | 'carryCap' | 'carryWeight' | 'quests' | 'upgrades' | 'weapons' | 'equippedWeapon' | 'amulets'
>;
export type DivingSession = Omit<Session, 'save' | keyof Rewards> & SceneView<Rewards> & {
  readonly save: SceneView<Progress>;
};
export type CameraSession = Omit<DivingSession, 'save'> & {
  readonly save: Pick<GameState, 'day' | 'photos' | 'demoPhotos'>;
};
export type OutcomeSession = Rewards & Pick<Session,
  'finished' | 'result' | 'player' | 'mode' | 'boss' | 'bossId' | 'elapsed' | 'random' | 'survey'
> & { readonly save: Pick<GameState,
  'icebox' | 'codex' | 'materials' | 'fishEggs' | 'amulets' | 'stats' | 'carryWeight' | 'upgrades' | 'voyage'
> };
