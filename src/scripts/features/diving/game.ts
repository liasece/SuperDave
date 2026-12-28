import { iceCapacity } from '../../data/market.ts';
import { LEG_COUNT, REGIONS, voyageLeg } from '../../data/voyages.ts';
import { recordStation } from './logic/survey.ts';
import { roundRandom } from '../../support/random.ts';
import type { KeyInput } from '../../support/input.ts';
import { WORLD_W, WORLD_H, SURFACE_Y, SHARDS } from '../../data/reef.ts';
import type { GamePorts } from '../../support/ports.ts';
import type { GameState } from '../../support/types.ts';
import type { DiveStartOpts, DivingGame } from './contracts.ts';
import { createDivingBoss } from './logic/boss.ts';
import { createFishBehavior } from './logic/fish-behavior.ts';
import { createDivingFishing } from './logic/catch.ts';
import { createDivingGear } from './logic/gear.ts';
import { createDivingMotion } from './logic/motion.ts';
import { createDivingEffects } from './logic/effects.ts';
import { createDivingOutcome } from './logic/outcome.ts';
import { createDivingPopulation } from './logic/population.ts';
import { createSwimming } from './logic/swimming.ts';
import { W, H, SPAWN_X, BOSSES } from './model/config.ts';
import { createDivingQueries } from './model/queries.ts';
import { createDivingSession } from './model/session.ts';

export function createDivingGame(deps: Pick<GamePorts, 'data' | 'sfx' | 'ui'>) {
  const dive = createDivingSession();
  const queries = createDivingQueries(dive, deps);
  const population = createDivingPopulation(dive, deps, queries);
  const effects = createDivingEffects(dive);
  const outcome = createDivingOutcome(dive, deps, effects);
  const motion = createDivingMotion(dive, queries, outcome, effects, population);
  const boss = createDivingBoss(dive, deps, outcome, effects, queries, population);
  const fishing = createDivingFishing(dive, deps, queries, outcome, effects, boss);
  const gear = createDivingGear(dive, deps, queries, fishing, effects);
  const updateFishes = createFishBehavior(dive, deps, queries, population, boss, fishing);
  const swim = createSwimming(dive, queries, population, motion, boss);
  const { chartOpen, derived, freshPlayerAnim, clamp, curWeapon, depthOf, zoneAtDepth } = queries;
  const { fireHarpoon } = fishing;
  const { toggleTool } = gear;
  const { finish } = outcome;
  const { buildSilhouettes, makeBoss, spawnChests, spawnWave } = population;
  const { spawnSnow } = motion;

  function update(dt: number): void {
    if (dive.finished || !dive.player || chartOpen() || !(dt > 0) || !Number.isFinite(dt)) return;
    dive.elapsed += dt;
    dive.cooldownT = Math.max(0, dive.cooldownT - dt);
    dive.shakeT = Math.max(0, dive.shakeT - dt);
    dive.player.invuln = Math.max(0, dive.player.invuln - dt);

    swim(dt);
    if (dive.finished || dive.player.anim.deadT > 0) return;
    population.updatePopulation(dt);
    updateFishes(dt);
    if (dive.finished || dive.player.anim.deadT > 0) return;
    fishing.updateHits(dt);
    if (dive.mode === 'normal' && !dive.finished) recordStation(dive, deps, dt);
    gear.updateTools(dt);
    fishing.updateDiscoveries(dt);
    motion.updateParticles(dt);
  }

  function releaseInput() {
    dive.keys = {};
    dive.mouse.down = false;
    dive.toolPressed = false;
  }

  function onKeyDown(e: KeyInput): void {
    if (chartOpen() || dive.player?.anim.deadT > 0) return;
    dive.keys[e.code] = true;
    if (chartOpen()) {
      dive.mouse.down = false;
      dive.keys.Space = false;
      dive.toolPressed = false;
      e.preventDefault?.();
      return;
    }
    // 空格和点击都只操作当前工具。即使两帧之间已经松开，也保留一次操作。
    if (e.code === 'Space') {
      if (dive.activeTool) {
        if (!e.repeat) dive.toolPressed = true;
      } else {
        fireHarpoon();
      }
      e.preventDefault?.();
    }
    /* 工具切换：F 换无人机、C 换拍照模式。
     * 两个工具都需要先解锁，没解锁只提示不切换。 */
    if (e.code === 'KeyF' && !e.repeat) {
      toggleTool('drone');
      e.preventDefault?.();
    }
    if (e.code === 'KeyC' && !e.repeat) {
      toggleTool('camera');
      e.preventDefault?.();
    }
  }

  function onKeyUp(e: KeyInput): void {
    dive.keys[e.code] = false;
  }

  /* 玩家主动结束本次潜水（潜水 HUD「结束潜水」按钮）：与死亡、Boss 击败共用
   * finish(false) 结算路径，渔获照常保留并进入结算屏；玩家不必游回水面，
   * 也不会被困在水里直到氧气耗尽。此前只有死亡/Boss 击败会 finish，玩家
   * 没有正常出口（水面停留只回复氧气，不结束潜水）。
   * 守卫说明：finished 或尚未建场（!player）时直接返回，绝不能像 stop() 那样
   * 置 finished=true 却没有 result，否则主控 onDiveDone 读到 null 后软锁在潜水状态；
   * 死亡上浮动画期间（deadT>0）同样返回，因为约 1.9 秒后既有流程会以 finish(true)
   * 结算死亡，此时点击按钮不应当把死亡改写成带渔获的存活结算。 */
  function endDive(): void {
    if (dive.finished || !dive.player) return;
    if (dive.player.anim && dive.player.anim.deadT > 0) return;
    finish(false);
  }

  /* 外部强制中止（调试/验收用）：也走 finish，保证 result 一定非空，
     game-flow.ts 的 onDiveDone 不会拿到 null。 */
  function stop(): void {
    if (!dive.finished && dive.player) finish(false);
    else {
      dive.finished = true;
    }
  }

  function start(opts: DiveStartOpts): void {
    Object.assign(dive, roundRandom());
    dive.save = opts.S;
    /* 调用方给的 S 可能缺字段（验收脚本传裸状态、旧档没迁移完）。
     * 这里一次性补齐 diving 要写的所有容器，后面就不用到处判空。 */
    if (dive.save) {
      if (!dive.save.codex) dive.save.codex = {};
      if (!dive.save.icebox) dive.save.icebox = {};
      if (!dive.save.fishEggs) dive.save.fishEggs = {};
      if (!dive.save.materials) dive.save.materials = {};
      if (!dive.save.photos) dive.save.photos = {};
      if (!dive.save.demoPhotos || typeof dive.save.demoPhotos !== 'object') dive.save.demoPhotos = {};
      if (!dive.save.achievements || typeof dive.save.achievements !== 'object') dive.save.achievements = { claimed: {} };
      if (!dive.save.achievements.claimed || typeof dive.save.achievements.claimed !== 'object') dive.save.achievements.claimed = {};
      if (!dive.save.stats) dive.save.stats = {} as GameState['stats'];
      if (!dive.save.upgrades) dive.save.upgrades = {} as GameState['upgrades'];
      if (!dive.save.weapons) dive.save.weapons = {};
      if (!dive.save.amulets) dive.save.amulets = { owned: [], equipped: [] };
      if (!dive.save.miniGames) dive.save.miniGames = { best: {}, unlocked: {} } as GameState['miniGames'];
      /* 载重是单次下潜的背负量，每次出海都从零开始。旧版只在字段为空时
       * 置零、全仓没有任何归零点，累计捕获约 15–30 条之后此后每条鱼都会
       * 被「载重已满」放走，潜水循环永久停摆；finish() 上岸时也会清零。 */
      dive.save.carryWeight = 0;
    }
    dive.mode = opts.mode || 'normal';
    dive.bossId = opts.bossId || null;
    dive.fishes = [];
    dive.harpoons = [];
    dive.chests = [];
    dive.particles = [];
    dive.bubbles = [];
    dive.caught = {};
    dive.diveCash = 0;
    dive.diveMats = {};
    dive.caughtMax = {};
    dive.elapsed = 0;
    dive.oxygenTimer = 0;
    dive.spawnCooldown = 0;
    dive.pitCollected = false;
    dive.goldGot = {};
    dive.silhouettes = buildSilhouettes();
    dive.greatWhitePatrolT = 18;
    dive.greatWhitePatrol = null;
    dive.finished = false;
    dive.result = null;
    dive.boss = null;
    dive.keys = {};
    dive.mouse = { x: W / 2, y: H / 2, down: false };
    dive.cooldownT = 0;
    dive.shakeT = 0;
    /* 动画层每次下潜重置（第1-62条）：队列与横幅都不跨潜水残留。 */
    dive.animT = 0;
    dive.discovered.clear();
    const leg = voyageLeg(dive.save);
    dive.rescued = false;
    dive.survey = { stops: dive.save.voyage?.stops || 0, steady: 0, portraits: [],
      fishName: leg ? deps.data.fish[leg.fish].name : '', zone: leg ? deps.data.fish[leg.fish].zone : '' };
    dive.toolPressed = false;
    dive.nextCapacityNotice = 0;
    dive.ripples = [];
    dive.capGhosts = [];
    dive.meleeArcs = [];
    dive.muzzleFx = [];
    dive.sparkFx = [];
    dive.chestBeams = [];
    dive.ropeState = null;
    dive.droneFxT = 0;
    dive.photoFlashT = 0;
    dive.photoPreview = null;
    spawnSnow();
    /* 工具状态每次下潜重置：上一潜开着无人机不应带进来。
     * 相机与潜艇按解锁状态给默认激活（潜艇解锁即默认开，符合"升级后一直用"的直觉）。 */
    dive.activeTool = null;
    dive.photoT = 0;
    dive.photoTarget = null;
    dive.photoSpotTarget = null;
    dive.dronePos = { x: SPAWN_X, y: SURFACE_Y + 20, t: 0 };

    const d = derived();
    // 换海区时增加一点体力，给远距离采样留下接近浮标和躲避鱼群的余地。
    const voyageHp = dive.save.voyage ? 4 + Math.min(REGIONS.length - 1, Math.floor(dive.save.voyage.log.length / LEG_COUNT)) : 3;
    const hpMax = dive.mode === 'boss' ? 6 : voyageHp;
    dive.player = {
      x: SPAWN_X,
      y: SURFACE_Y + 60,
      vx: 0,
      vy: 0,
      facing: 1,
      hp: hpMax,
      hpMax,
      oxygen: d.oxygenMax,
      oxygenMax: d.oxygenMax,
      invuln: 0,
      anim: freshPlayerAnim(),
    };
    dive.player.anim.entryT = 1.65; // 入场跳水计时（第15条，原 1.1s×1.5），由 updatePlayerAnim 推进
    /* 相机必须先落到出生视野再刷鱼：spawnWave 以 camera.x 取屏内/屏外锚点，
     * 旧写法这里把 camera 留在 (0,0)、第一帧 update 才追到玩家，出生在左边界时
     * 两者恰好都是 0 所以看不出问题；出生点迁到地图中心（SPAWN_X=1920）后
     * 鱼会全刷在世界左缘、开场视野空无一条。这里与 update 的跟随同一个 clamp 口径。 */
    dive.camFx = clamp(dive.player.x - W / 2, 0, WORLD_W - W);
    dive.camFy = clamp(dive.player.y - H / 2, 0, WORLD_H - H);
    dive.camera = { x: Math.round(dive.camFx), y: Math.round(dive.camFy) };

    if (dive.mode === 'boss') {
      const b = makeBoss(dive.bossId as string, WORLD_W - 500, 3400); // 两倍地图：Boss 从深带右缘入场（3400px≈1329m），沿终塔塔壁水道下到玩家层；旧 600px 在新图只是 193m 浅行
      dive.boss = b;
      dive.fishes.push(b);
      deps.sfx.play('boss');
      deps.ui.toast(deps.data.texts.bossIntro + BOSSES[dive.bossId as string].intro, 'bad');
    } else {
      if (!dive.save.dayDives) spawnChests();
      else {
        dive.pitCollected = true;
        for (const shard of SHARDS) dive.goldGot[shard.x] = true;
      }
      spawnWave();
    }
  }

  function onClick(x: number, y: number): void {
    if (chartOpen() || dive.player?.anim.deadT > 0) return;
    dive.mouse.x = x;
    dive.mouse.y = y;
    if (dive.activeTool) {
      dive.toolPressed = true;
      return;
    }
    fireHarpoon();
  }

  const api = {
    get workingState() {
      return dive.save;
    },
    leaveDive() {
      if (dive.player) finish(dive.player.anim.deadT > 0);
    },
    start,
    update,
    onKey: onKeyDown,
    onKeyUp,
    releaseInput,
    onMove(x: number, y: number) {
      dive.mouse.x = x;
      dive.mouse.y = y;
    },
    onDown(x: number, y: number) {
      if (chartOpen()) return;
      dive.mouse.down = true;
      onClick(x, y);
    },
    onUp() {
      dive.mouse.down = false;
    },

    /* 调试/验收：直接切换工具，绕过键盘事件 */
    useTool(name: string): void {
      toggleTool(name);
    },
    get activeTool() {
      return dive.activeTool;
    },

    onClick,
    get finished() {
      return dive.finished;
    },
    get result() {
      return dive.result;
    },
    /* 调试/验收：暴露当前状态机节点与内部快照。
     * boss 字段让验收脚本能确认「鱼叉真的打中了 Boss、阶段真的推进了」，
     * 否则只能看到 hudData 里的相位数字，分不清是没打中还是逻辑没生效。 */
    get debugState() {
      return {
        mode: dive.mode,
        bossId: dive.bossId,
        elapsed: dive.elapsed,
        finished: dive.finished,
        discovered: dive.discovered.size,
        visited: [...dive.discovered],
        stops: dive.survey.stops,
        portraits: [...dive.survey.portraits],
        chartOpen: chartOpen(),
        cash: dive.diveCash,
        boss: dive.boss
          ? {
              id: dive.boss.id,
              hp: dive.boss.hp,
              hpMax: dive.boss.hpMax,
              phase: dive.boss.phase,
              phases: dive.boss.phases || 1,
              x: Math.round(dive.boss.x),
              y: Math.round(dive.boss.y),
              state: dive.boss.state,
            }
          : null,
        harpoons: dive.harpoons.length,
        fishes: dive.fishes.length,
        player: dive.player ? { x: dive.player.x, y: dive.player.y, vx: dive.player.vx, vy: dive.player.vy } : null,
        camera: { x: dive.camera.x, y: dive.camera.y },
        fishList: dive.fishes
          .filter((f) => !f.isBoss)
          .map((f) => ({ id: f.id, hp: f.hp, dead: !!f.dead, asleep: !!f.asleep, x: Math.round(f.x), y: Math.round(f.y) })),
      };
    },
    /* HUD 数据快照：运行端每帧调用 UI.hud('dive', ...) */
    get hudView() {
      if (!dive.player) return null;
      const d = derived();
      const w = curWeapon();
      const depthFloat = depthOf(dive.player.y);
      return {
        oxygen: dive.player.oxygen,
        oxygenMax: dive.player.oxygenMax,
        hp: dive.player.hp,
        hpMax: dive.player.hpMax,
        depth: Math.round(depthFloat),
        ice: Object.values(dive.save.icebox).reduce((a, b) => a + b, 0),
        iceMax: iceCapacity(dive.save, deps.data),
        carry: Math.round(dive.save.carryWeight),
        carryCap: d.carryCap,
        weapon:
          deps.data.weapons && deps.data.weapons[dive.save.equippedWeapon] ? deps.data.weapons[dive.save.equippedWeapon].name : '鱼叉',
        materials: dive.save.materials || {},
        time: Math.max(0, 180 - dive.elapsed), // 软参考倒计时（无硬时限）：归零后 HUD 改显已下潜时长
        elapsed: Math.round(dive.elapsed), // 本次下潜已用秒数（HUD 归零后接棒显示）
        zone: zoneAtDepth(depthFloat).name,
        /* 工具状态：HUD 显示当前开着什么，验收脚本也读这个字段断言 */
        tool: dive.activeTool,
        weaponKind: w?.type ? String(w.type) : 'harpoon',
        weaponLevel: w?.level ? Number(w.level) : 1,
        isBoss: !!dive.boss,
        bossName: dive.boss ? String(deps.data.fish[dive.boss.id]?.name || dive.boss.id) : '',
        depthFloat,
      };
    },
    get hudData() {
      // 统计只服务调试和拍照验收，避免每帧按存档规模重新遍历相册。
      const view = this.hudView;
      if (!view) return null;
      const keys = Object.keys(dive.save.photos || {});
      return {
        ...view,
        photos: keys.length,
        photoEntries: keys.length,
        photoShots: keys.reduce(function (acc, k) {
          const v = (dive.save.photos || {})[k];
          const n = v && typeof v === 'object' ? Math.round(Number(v.count) || 0) : Math.round(Number(v) || 0);
          return acc + Math.max(0, n);
        }, 0),
        demoPhotos: Object.keys(dive.save.demoPhotos || {}).length,
        demoPhotoSpots: Array.isArray(deps.data.demoPhotoSpots) ? deps.data.demoPhotoSpots.length : 0,
        photoSpotId: dive.photoSpotTarget ? dive.photoSpotTarget.id : null,
        photoFishId: dive.photoTarget ? dive.photoTarget.id : null,
        bossPhase: dive.boss ? dive.boss.phase : 0,
        bossPhases: dive.boss ? dive.boss.phases || 1 : 0,
      };
    },
    endDive,
    stop,
  } satisfies DivingGame;

  return { api, dive, queries };
}
