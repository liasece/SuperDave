import {
  WORLD_W,
  WORLD_H,
  SURFACE_Y,
  PLAYER_TERRAIN_MARGIN,
  MAX_DIVE_Y,
  moveInWater,
} from '../../../data/reef.ts';
import { W, H, SURFACE_CLAMP_TOP, PLAYER } from '../model/config.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';
import type { DivingBoss } from './boss.ts';
import type { DivingMotion } from './motion.ts';
import type { DivingPopulation } from './population.ts';

export function createSwimming(
  dive: DivingSession,
  queries: Pick<DivingQueries, 'derived' | 'freshPlayerAnim' | 'dampK' | 'clamp'>,
  { clampToPlatformTop }: Pick<DivingPopulation, 'clampToPlatformTop'>,
  { updatePlayerAnim }: Pick<DivingMotion, 'updatePlayerAnim'>,
  { damagePlayer }: Pick<DivingBoss, 'damagePlayer'>,
) {
  const { derived, freshPlayerAnim, dampK, clamp } = queries;

  return function swim(dt: number) {
    const stats = derived();
    movePlayer(dt, stats);
    updateOxygen(dt, stats);
    followPlayer(dt);
  };

  function movePlayer(dt: number, d: ReturnType<typeof derived>) {
    const origin = { x: dive.player.x, y: dive.player.y };
    let ax = 0, ay = 0;
    if (dive.keys['KeyA'] || dive.keys['ArrowLeft']) ax -= 1;
    if (dive.keys['KeyD'] || dive.keys['ArrowRight']) ax += 1;
    if (dive.keys['KeyW'] || dive.keys['ArrowUp']) ay -= 1;
    if (dive.keys['KeyS'] || dive.keys['ArrowDown']) ay += 1;
    const il = Math.hypot(ax, ay) || 1;
    /* 章鱼手镯（dash 护符）：按住 Shift 冲刺。旧版 derived 里算了 dash 标志
     * 但移动代码从未读取，护符说明写在面板上、没有任何实际冲刺。 */
    const dashMul = (d.dash && (dive.keys['ShiftLeft'] || dive.keys['ShiftRight'])) ? 1.7 : 1;
    /* 加速/减速惯性（第4条）：速度用指数平滑靠近原目标值——稳态仍是
     * d.speed/dashMul 原数值（游速与冲刺倍率不变），只是启停有了重量感，
     * 松开按键后以 exp 衰减滑行。死亡上浮期间目标速度归零（第14条）。 */
    const pa = dive.player.anim || (dive.player.anim = freshPlayerAnim());
    let tvx = ax / il * d.speed * dashMul;
    let tvy = ay / il * d.speed * 0.85 * dashMul;
    if (pa.deadT > 0) { tvx = 0; tvy = 0; }
    const accelK = dampK(dt, (ax || ay) ? 9 : 6);
    dive.player.vx += (tvx - dive.player.vx) * accelK;
    dive.player.vy += (tvy - dive.player.vy) * accelK;
    /* 受击击退冲量（第8条）：damagePlayer 写入 impX/impY，在此指数衰减地叠加位移，
     * 与原震屏 shakeT 叠加而非替代；冲量衰减后不影响稳态速度数值。 */
    if (pa.impX || pa.impY) {
      dive.player.x += pa.impX * dt; dive.player.y += pa.impY * dt;
      const decay = Math.exp(-5 * dt);
      pa.impX *= decay; pa.impY *= decay;
      if (Math.abs(pa.impX) < 2) pa.impX = 0;
      if (Math.abs(pa.impY) < 2) pa.impY = 0;
    }
    /* 捕获拉扯拖拽（第20条）：绳索期内大体型鱼把玩家轻拉向自己，
     * 拉力随鱼剩余血量减弱；位移量级很小（每秒数十像素），不触碰原速度数值。 */
    if (dive.ropeState && dive.ropeState.fish && !dive.ropeState.fish.dead && !dive.ropeState.fish.asleep) {
      const rf = dive.ropeState.fish;
      const rdx = rf.x - dive.player.x, rdy = rf.y - dive.player.y;
      const rdist = Math.hypot(rdx, rdy) || 1;
      if (rdist < 640) {
        const hpFrac = rf.hpMax > 0 ? clamp(rf.hp / rf.hpMax, 0, 1) : 1;
        const pull = (rf.w >= 240 ? 64 : 40) * (0.35 + 0.65 * hpFrac);
        dive.player.x += rdx / rdist * pull * dt;
        dive.player.y += rdy / rdist * pull * dt;
        /* 收绳拖鱼（第19条后半）：同一根绳也把鱼轻拉向玩家，大鱼抗拉系数更高，
         * 血量越低挣扎越弱、被拖得越明显；位移在鱼更新前结算，不与巡游速度叠加失控。 */
        if (!rf.isBoss) {
          const fishPull = (rf.w >= 240 ? 26 : 52) * (1.1 - hpFrac * 0.6);
          rf.x -= rdx / rdist * fishPull * dt;
          rf.y -= rdy / rdist * fishPull * dt;
          clampToPlatformTop(rf, rf.h / 2 + 4);
        }
      }
    }
    const preX = dive.player.x + dive.player.vx * dt, preY = dive.player.y + dive.player.vy * dt;
    const position = moveInWater(origin, clamp(preX, 30, WORLD_W - 30),
      clamp(preY, SURFACE_CLAMP_TOP, MAX_DIVE_Y), PLAYER_TERRAIN_MARGIN);
    if (position.x !== preX) dive.player.vx = 0;
    if (position.y !== preY) dive.player.vy = 0;
    dive.player.x = position.x;
    dive.player.y = position.y;
    /* 碰撞挤压回弹（第13条）：被边界 clamp 且仍在向边界推时触发挤压计时，
     * 绘制层做短促缩放回弹，并间歇冒小气泡，区分「撞墙」与「到底」声光。 */
    if ((Math.abs(preX - dive.player.x) > 0.5 || Math.abs(preY - dive.player.y) > 0.5) && pa.bumpCd <= 0) {
      pa.bumpT = 0.33; pa.bumpCd = 0.6;
      dive.bubbles.push({ x: dive.player.x + (dive.effect() - 0.5) * 40, y: dive.player.y - 18, r: 2, vy: 30, life: 1.8, seed: dive.effect() * 6.28 });
    }
    if (ax !== 0) dive.player.facing = ax > 0 ? 1 : -1;
    updatePlayerAnim(dt, d, ax, ay, dashMul);
  }

  function updateOxygen(dt: number, d: ReturnType<typeof derived>) {
    const atSurface = dive.player.y <= SURFACE_Y + 26;
    if (atSurface) {
      dive.player.oxygen = Math.min(dive.player.oxygenMax, dive.player.oxygen + PLAYER.surfaceRegen * dt);
    } else {
      dive.player.oxygen -= dt * (d.consumeMul || 1);
      if (dive.player.oxygen <= 0) {
        dive.player.oxygen = 0;
        /* 鲛人手镯宽限：氧气归零后先耗宽限计时，耗尽才开始每秒扣血。
         * 氧气恢复到正数时在下面的分支里重置宽限。 */
        if (d.sharkGrace > 0 && (dive.player._graceT || 0) < d.sharkGrace) {
          dive.player._graceT = (dive.player._graceT || 0) + dt;
        } else {
          dive.oxygenTimer += dt;
          if (dive.oxygenTimer >= 1) { dive.oxygenTimer = 0; damagePlayer(1); }
        }
      } else if (dive.player.oxygen < 15 && !dive.player._warned) {
        dive.player._graceT = 0;
        dive.player._warned = true;
        /* 氧气告急唯一通道是投影层 WARNING 横幅（#46/#369）：crit 比例已在门面写入
         * warningShow/warningText，这里不再发 toast 双通道。 */
      } else if (dive.player.oxygen >= 15) {
        dive.player._graceT = 0;
      }
    }
    if (dive.player.oxygen > 30) dive.player._warned = false;
  }

  // 相机落点取整可以避免相邻精灵在画面上留下像素缝。
  function followPlayer(dt: number) {
    const lookX = clamp(dive.player.vx * 0.22, -120, 120), lookY = clamp(dive.player.vy * 0.14, -70, 70);
    const tx2 = clamp(dive.player.x - W / 2 + lookX, 0, WORLD_W - W);
    const ty2 = clamp(dive.player.y - H / 2 + lookY, 0, WORLD_H - H);
    dive.camFx += (tx2 - dive.camFx) * dampK(dt, 2.7);
    dive.camFy += (ty2 - dive.camFy) * dampK(dt, 3);
    dive.camera.x = Math.round(dive.camFx);
    dive.camera.y = Math.round(dive.camFy);
  }
}
