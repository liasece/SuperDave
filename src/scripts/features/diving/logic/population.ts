import { voyageLeg } from '../../../data/voyages.ts';
import { CHESTS, WORLD_W, WORLD_H, SURFACE_Y, FLOOR_H, PX_PER_M, waterY } from '../../../data/reef.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { FishEntity, SwimmingFish, BossEntity, SilhouetteFish } from '../contracts.ts';
import {
  W,
  H,
  SURFACE_CLAMP_TOP,
  SIZE_BY_RARITY,
  PATROL_SHARK_W,
  ZONE_FISH_TARGET,
  BOSSES,
  BOSS_SIZE,
  CHEST_SAFE_R,
} from '../model/config.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';

export function createDivingPopulation(
  dive: DivingSession,
  deps: Pick<GamePorts, 'data'>,
  queries: DivingQueries,
) {
  const { zoneAtDepth, depthOf, clamp } = queries;

  // 被外力移动的实体也需要回到相同水道，不得吸附到浅海的同列礁顶。
  function clampToPlatformTop(ent: { x: number; y: number; vy: number }, margin: number): void {
    const y = waterY(ent.x, ent.y, margin, SURFACE_CLAMP_TOP, WORLD_H - FLOOR_H);
    if (y !== null && y !== ent.y) { ent.y = y; ent.vy = 0; }
  }

  function nearChestSafe(x: number, y: number): boolean {
    for (const c of dive.chests) {
      if (Math.hypot(x - c.x, y - c.y) < CHEST_SAFE_R) return true;
    }
    return false;
  }

  /* 刷鱼：保持同一种 swim 鱼成群生成，而不是把十二条鱼逐条随机撒开。
   * 截图右上角是同种小鱼抱团穿过平台缝，所以首波和补刷都先选一个
   * 当前深度带的物种，再生成 4~6 条同种鱼；后续补刷只补同群缺口，
   * 这样每次下潜开场就能看见完整鱼群，捕获一只也不会立刻把群刷散。
   * 按带密度（#151/#378）：target 读 ZONE_FISH_TARGET 并与 zone.danger 同向（浅密深疏），
   * danger 字段终于被刷怪量消费；外海拌入（#379）：每波 12% 概率允许邻带物种一条低频混入。 */
  function spawnWave(): void {
    const zone = zoneAtDepth(depthOf(dive.player.y));
    const species = Object.keys(deps.data.fish).filter(id => {
      const f = deps.data.fish[id];
      if (f.boss) return false;
      if (f.zone === zone.id) return true;
      return false;
    });
    if (!species.length) return;
    // 远处暂留的鱼群不能挤占当前视野的名额。转向返回时仍能遇到它们。
    const local = (f: FishEntity) => !f.isBoss && !f.isMinion && !f.dead &&
      Math.abs(f.x - dive.player.x) < W * .68 && Math.abs(f.y - dive.player.y) < H * .72;
    const alive = dive.fishes.filter(local).length;
    const target = ZONE_FISH_TARGET[zone.id] || 12;
    if (alive >= target) return;

    const isSchoolSpecies = (id: string): boolean => {
      const f = deps.data.fish[id];
      return f.behavior === 'swim' && f.rarity <= 2 && !f.spawnWeight;
    };
    const pickSpecies = (): string => deps.data.weightedPick(species, s => {
      const w = deps.data.fish[s] && deps.data.fish[s].spawnWeight;
      return (w != null && isFinite(Number(w)) && Number(w) > 0) ? Number(w) : 1 / Math.pow(deps.data.fish[s].rarity, 1.6);
    }, dive.random);
    /* 外海拌入（#379，演示校准）：每次下潜随机少量拌入邻带物种——原作「每次进入随机拌外海鱼」只登记低频位，
     * 比例 12% 为演示值，无原作帧据；拌入只影响选种，不改带危险与密度。 */
    const focus = voyageLeg(dive.save)?.fish;
    const pickSpeciesWithOffshore = (): string => {
      // 招牌鱼只在原生水层集群出现，保留其它区域的物种差异。
      if (focus && species.includes(focus) && dive.random() < 0.35) return focus;
      if (dive.random() < 0.12) {
        const others = Object.keys(deps.data.fish).filter(id => {
          const f = deps.data.fish[id];
          return !f.boss && f.zone !== zone.id;
        });
        if (others.length) return others[Math.floor(dive.random() * others.length)];
      }
      return pickSpecies();
    };
    const zoneYRange = (): [number, number] => {
      const yMin = Math.max(SURFACE_Y + 60, SURFACE_Y + zone.from * PX_PER_M - 40);
      const yMax = Math.min(WORLD_H - FLOOR_H - 60, SURFACE_Y + Math.min(zone.to, 1880) * PX_PER_M + 40); // 两倍地图深带封顶 1880m
      return [yMin, Math.max(yMin, yMax)];
    };
    const clampSpawnY = (x: number, y: number): number => {
      const [yMin, yMax] = zoneYRange();
      const open = (candidate: number) => waterY(x, candidate, 52, yMin, yMax);
      const yy = open(y) ?? open(yMin) ?? yMin;
      if (!nearChestSafe(x, yy)) return yy;
      for (const delta of [-220, 220, -440, 440]) {
        const alternate = open(yy + delta);
        if (alternate !== null && !nearChestSafe(x, alternate)) return alternate;
      }
      return yy;
    };

    const existingSchools = new Map<string, SwimmingFish[]>();
    for (const f of dive.fishes) {
      if (f.isBoss || !local(f) || !isSchoolSpecies(f.id) || f.habitat !== zone.id) continue;
      const group = existingSchools.get(f.id) || [];
      group.push(f);
      existingSchools.set(f.id, group);
    }

    let need = target - alive;
    const schoolIds = Array.from(existingSchools.keys());
    if (schoolIds.length && dive.random() < 0.72) {
      const id = schoolIds[Math.floor(dive.random() * schoolIds.length)];
      const group = existingSchools.get(id)!;
      const leader = group.find(f => f.schoolLeader) || group[0];
      const missing = Math.max(0, 5 - group.length);
      const count = Math.min(need, missing);
      const dir = leader.vx >= 0 ? 1 : -1;
      for (let i = 0; i < count; i++) {
        const offX = -dir * (50 + dive.random() * 150) + (dive.random() - 0.5) * 90;
        const offY = (dive.random() - 0.5) * 110;
        const fx = clamp(leader.x + offX, 40, WORLD_W - 40);
        const fy = clampSpawnY(fx, leader.y + offY);
        const fish = makeFish(id, fx, fy);
        fish.vx = dir * (48 + dive.random() * 38);
        fish.schoolId = leader.schoolId;
        fish.schoolOffX = offX;
        fish.schoolOffY = offY;
        dive.fishes.push(fish);
      }
      need -= count;
      if (need <= 0) return;
    }

    while (need > 0) {
      // 第一天的两群浅海鱼为握寿司提供可见的原料，其余批次按海域抽取。
      const id = dive.elapsed === 0 && dive.save?.day === 1 && dive.fishes.length < 8
        ? (dive.fishes.length === 0 ? 'sardine' : 'mackerel') : pickSpeciesWithOffshore();
      if (!isSchoolSpecies(id)) {
        const side = dive.random() < 0.5 ? -1 : 1;
        const x = dive.camera.x + (side < 0 ? 60 : W - 60);
        const fx = clamp(x, 40, WORLD_W - 40);
        const y = clampSpawnY(fx, dive.player.y + (dive.random() - 0.5) * 500);
        dive.fishes.push(makeFish(id, fx, y));
        need--;
        continue;
      }

      const side = dive.elapsed === 0 ? (dive.fishes.length ? 1 : -1) : dive.random() < 0.5 ? -1 : 1;
      const dir = side > 0 ? -1 : 1;
      // probe11 实测开场帧无鱼群的原因就是锚点在屏外 70px（成员再后拖 45-210px），
      // 所以锚点内移到屏内边缘（camera.x+120 / camera.x+W-120）：成员后拖后仍在屏内可见，
      // 与用户截图「右上角鱼群在屏内」一致；侧外入场不再靠等几秒游进屏。
      const anchorX = clamp(dive.camera.x + (side < 0 ? 120 : W - 120), 40, WORLD_W - 40);
      const anchorY = clampSpawnY(anchorX, dive.player.y + (dive.elapsed === 0 ? (side < 0 ? 95 : 215) : (dive.random() - 0.5) * 260));
      const schoolId = Math.floor(1000 + dive.random() * 900000);
      const count = Math.min(need, dive.elapsed === 0 ? 5 : 4 + Math.floor(dive.random() * 3));
      for (let i = 0; i < count; i++) {
        const offX = i === 0 ? 0 : -dir * (45 + dive.random() * 165) + (dive.random() - 0.5) * 85;
        const offY = i === 0 ? 0 : (dive.random() - 0.5) * 115;
        const fx = clamp(anchorX + offX, 40, WORLD_W - 40);
        const fy = clampSpawnY(fx, anchorY + offY);
        const fish = makeFish(id, fx, fy);
        fish.vx = dir * (48 + dive.random() * 38);
        fish.schoolId = schoolId;
        fish.schoolOffX = offX;
        fish.schoolOffY = offY;
        fish.schoolLeader = i === 0;
        dive.fishes.push(fish);
      }
      need -= count;
    }
  }

  function makeFish(id: string, x: number, y: number): SwimmingFish {
    const def = deps.data.fish[id];
    const w = SIZE_BY_RARITY[def.rarity] || 60; // 兜底取最常见档（60），旧 120 会把未知稀有鱼顶到主角宽
    return {
      // 偶尔游入相邻水层的鱼沿用生成时的栖息带，防止首帧跳回默认深度。
      habitat: zoneAtDepth(depthOf(y)).id,
      /* 高度按源图 60x36 的纵横比取整：w 取 60 的整数倍时 h 恰为 36 的同倍数；
       * 新定标表（60/84/108/120）里 60 与 120 是整数倍、84/108 取最近像素高的兜底 rounded，
       * 保证不会画出小数高度（旧表小数宽曾让鱼身混入细线）。 */
      id, x, y, w, h: Math.round(w * 36 / 60),
      vx: (dive.random() < 0.5 ? -1 : 1) * (30 + dive.random() * 40),
      vy: 0,
      hp: def.rarity >= 3 ? 2 : 1,
      hpMax: def.rarity >= 3 ? 2 : 1,
      /* 动画状态（第31-45条）：animTime 以「速变帧率」累积，替代恒定12fps；
       * tilt 转向侧倾，flashT 受击闪白倒计时，inflateT 河豚鼓胀量，
       * inkT 鱿鱼喷墨倒计时，wakeT 麻醉醒来眩晕计时，netT 罩网计时。 */
      animTime: dive.effect() * 10, tilt: 0, turnT: 0, flashT: 0, // 动画相位（秒·速率累积，drawSprite fps=8 时有效选帧帧率=速率×8；模型路径内部 12fps 时为速率×12）
      inflateT: 0, inkT: 0, wakeT: 0, netT: 0, fleeT: 0, jetCd: 0,
      struggleT: 0, prevVx: 0, schoolPh: dive.random() * 6.28,
      cvxB: 0, cvyB: 0, schoolId: -1, schoolOffX: 0, schoolOffY: 0, schoolLeader: false,
      behavior: def.behavior,
      t: dive.random() * 10,
      state: 'roam', stateT: 0,
      isBoss: false, isMinion: false,
      /* 朝向约定：所有鱼源图一律头朝左（见 HANDWRITTEN_ART.md）。
       * flip=true 表示水平镜像，即头朝右前进时才用。本字段以前写反了
       * （vx>=0 时 flip=true 让向右游的鱼头朝左），现与戴夫一同纠正；
       * 初始值按 vx 符号给，与每帧的 f.flip = f.vx > 0 保持同一极性，
       * 保证 vx=0 时（悬停）也不闪烁。 */
      flip: false,
    };
  }

  /* 野游鲨（#135/#137/#155/#157/#158）：原作图02是大白鲨贴平台上方自左向右巡游的常驻威胁，
   * 不是 Boss 遭遇战。野游位由此函数生成：不走 makeBoss（无血条/阶段/死亡结算/召唤），
   * 自左屏外贴台面顶入场（鲨在左、玩家在右时从左入场，方向与位置成对），沿台沿直线巡逻，
   * 靠近玩家只做 dash 原生短冲（无召唤、无 slam、无 dying 演出）。体型按 PATROL_SHARK_W=240
   * （屏宽 1/5、人鲨约 3:1 的 240px 档）而与 Boss 位 540 分开记账（#136）。宝箱安全区：生成点
   * 距宝箱不足 CHEST_SAFE_R 时本轮不放（#138）。离开玩家附近 1.6 屏由既有回收删去后计时重放。 */
  function spawnGreatWhitePatrol(): void {
    if (dive.mode !== 'normal' || dive.greatWhitePatrol || depthOf(dive.player.y) > 440) return;
    if (!deps.data.fish.greatwhite) return;
    const side = dive.random() < 0.5 ? -1 : 1;
    const x = clamp(dive.camera.x + (side < 0 ? -140 : W + 140), 60, WORLD_W - 60);
    let y = clamp(dive.player.y + (dive.random() - 0.5) * 240, SURFACE_Y + 120, SURFACE_Y + 440 * PX_PER_M + 80); // 两倍地图：巡鲨限浅带 440m
    y = waterY(x, y, 80, SURFACE_Y + 120, SURFACE_Y + 440 * PX_PER_M) ?? SURFACE_Y + 120;
    if (nearChestSafe(x, y)) return;
    const shark = makeFish('greatwhite', x, y);
    shark.w = PATROL_SHARK_W;
    shark.h = Math.round(shark.w * 36 / 60);
    shark.vx = side < 0 ? 95 : -95;
    shark.vy = 0;
    shark.hp = shark.hpMax = 12;
    shark.behavior = 'dash';
    shark.state = 'roam';
    shark.stateT = 0;
    shark.patrolShark = true;
    shark.flip = shark.vx > 0;
    dive.greatWhitePatrol = shark;
    dive.fishes.push(shark);
  }

  /* 鱼群剪影层（#150/#152）：远景残影只画小鱼轮廓，不可命中、不计数、不入编队。
   * 生成走固定带位：每带 5~6 条按种子散布（浅带多、深带少，与实体密度同向），位移只做横游加
   * 绕屏回收，y 锚在带内水体上沿留白区（不贴台面，避免与世界层台地重叠误读）。 */
  function buildSilhouettes(): SilhouetteFish[] {
    const out: SilhouetteFish[] = [];
    let sd = 0x2f6e8a51 >>> 0;
    const srnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    const bands: Array<{ depth: string; from: number; to: number; n: number; w: number }> = [
      { depth: 'shallow', from: 0, to: 440, n: 8, w: 36 },
      { depth: 'mid', from: 460, to: 1100, n: 7, w: 32 },
      { depth: 'deep', from: 1140, to: 1880, n: 5, w: 28 },
    ]; // 两倍地图：带界按 440/1120 放大，数量因地图变大同步加密以免远景显得空
    for (const b of bands) {
      for (let i = 0; i < b.n; i++) {
        const depthM = b.from + srnd() * (b.to - b.from);
        out.push({
          x: srnd() * WORLD_W,
          y: SURFACE_Y + depthM * PX_PER_M,
          w: b.w,
          vx: (srnd() < 0.5 ? -1 : 1) * (18 + srnd() * 22),
          ph: srnd() * 6.28,
          species: 'sardine',
          depth: b.depth,
        });
      }
    }
    return out;
  }

  function makeBoss(id: string, x: number, y: number): BossEntity {
    const cfg = BOSSES[id];
    const w = BOSS_SIZE[id];
    return {
      id, x, y, w, h: Math.round(w * 36 / 60),
      vx: 0, vy: 0, hp: cfg.hp, hpMax: cfg.hp,
      behavior: 'dash', t: 0,
      state: 'enter', stateT: 0,
      /* Boss 从右侧入场向左冲，源图头朝左、不需要镜像，故 flip=false。
       * 旧值 true 会让入场时的 Boss 头朝右、与冲刺方向相反，现一并纠正。 */
      isBoss: true, isMinion: false, flip: false,
      /* Boss 动画状态（第46-49条）：introT 入场进度，animTime 变速帧钟，
       * flashT 受击闪白，phaseFxT 阶段转换发光计时，dyingT 死亡倒下计时。 */
      animTime: 0, flashT: 0, introRoared: false, phaseFxT: 0, dyingT: 0,
      summonTimer: cfg.summonEvery,
      chargeVx: 0, chargeVy: 0, tilt: 0, turnT: 0, inflateT: 0, inkT: 0,
      wakeT: 0, netT: 0, fleeT: 0, struggleT: 0,
      /* 多阶段 Boss 的进度：cfg.phases 是总阶段数，phase 从 1 开始。
       * 每阶段有独立血条（hp/hpMax 按阶段重置），打完当前阶段不是死亡，
       * 而是进下一阶段并加速、召唤更密。phases=1 时这两个字段没有实际作用。 */
      phases: cfg.phases || 1,
      phase: 1,
    };
  }

  /** 水草掩体判定（#144）：玩家在任一水草实例（kelp/seagrass/broadleaf）横向 90px、纵向高 150px 遮蔽带内即算藏身。
   *  仅鲨索敌读取（dash roam 冲锋门），纯布景其余情况不挡游、不挡叉。 */
  function playerSheltered(): boolean {
    if (!dive.player) return false;
    for (const inst of dive.reefField) {
      if (inst.kind !== 'kelp' && inst.kind !== 'seagrass' && inst.kind !== 'broadleaf') continue;
      if (Math.abs(dive.player.x - inst.x) < 90 && dive.player.y > inst.y - 150 && dive.player.y < inst.y + 30) return true;
    }
    return false;
  }

  function spawnChests(): void {
    for (const {x,y} of CHESTS) dive.chests.push({x, y:y-24, opened:false, t:dive.effect()*5});
  }

  function updatePopulation(dt: number) {
    if (dive.mode === 'normal') {
      dive.spawnCooldown -= dt;
      if (dive.spawnCooldown <= 0) { spawnWave(); dive.spawnCooldown = 1.2; }
      if (!dive.greatWhitePatrol || dive.greatWhitePatrol.dead || dive.fishes.indexOf(dive.greatWhitePatrol) < 0) {
        dive.greatWhitePatrol = null;
        dive.greatWhitePatrolT -= dt;
        if (dive.greatWhitePatrolT <= 0) {
          spawnGreatWhitePatrol();
          dive.greatWhitePatrolT = 18 + dive.random() * 14;
        }
      }
      dive.fishes = dive.fishes.filter(f => {
        if (f.isBoss) return true;
        return Math.abs(f.x - dive.player.x) < W && Math.abs(f.y - dive.player.y) < H;
      });
    }
  }

  return {
    updatePopulation,
    clampToPlatformTop,
    makeFish,
    buildSilhouettes,
    makeBoss,
    spawnChests,
    spawnWave,
    playerSheltered,
  };
}

export type DivingPopulation = ReturnType<typeof createDivingPopulation>;
