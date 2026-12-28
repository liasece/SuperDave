import { WORLD_W, WORLD_H, SURFACE_Y, FLOOR_H, PX_PER_M, below } from '../../../data/reef.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { FishEntity } from '../contracts.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';
import type { DivingPopulation } from './population.ts';
import type { DivingBoss } from './boss.ts';
import type { DivingFishing } from './catch.ts';

export function createFishBehavior(
  dive: DivingSession,
  deps: Pick<GamePorts, 'data'>,
  queries: DivingQueries,
  population: Pick<DivingPopulation, 'clampToPlatformTop' | 'playerSheltered'>,
  boss: Pick<DivingBoss, 'damagePlayer' | 'updateBoss'>,
  fishing: Pick<DivingFishing, 'capture'>,
) {
  const { clamp, dampK, zoneById } = queries;
  const { clampToPlatformTop, playerSheltered } = population;
  const { damagePlayer, updateBoss } = boss;
  const { capture } = fishing;

  function updateFishes(dt: number) {
    for (const f of dive.fishes) {
      if (dive.finished || dive.player.anim.deadT > 0) return;
      f.t += dt;
      if (f.isBoss) { updateBoss(f, dt); continue; }
      const def = deps.data.fish[f.id];
      const speedMul = f.isMinion ? 1.3 : 1;
      /* 鱼动画计时统一衰减（第31-41条共用）：闪白/侧倾/逃窜/喷墨/挣扎/眩晕。 */
      f.flashT = Math.max(0, (f.flashT || 0) - dt); // 受击闪白倒计时（秒）
      f.turnT = Math.max(0, (f.turnT || 0) - dt);
      f.fleeT = Math.max(0, (f.fleeT || 0) - dt);
      f.inkT = Math.max(0, (f.inkT || 0) - dt);
      f.jetCd = Math.max(0, (f.jetCd || 0) - dt);
      f.struggleT = Math.max(0, (f.struggleT || 0) - dt);
      f.wakeT = Math.max(0, (f.wakeT || 0) - dt);
      if (f.netT > 0) f.netT = Math.max(0, f.netT - dt);

      /* 昏睡中的鱼停在原地、不造成接触伤害；玩家游近即三星活捉，
       * 10 秒没人来则醒来继续巡游（生命保底 1 点，醒来不会立刻死）。 */
      if (f.asleep) {
        f.sleepT = (f.sleepT || 10) - dt;
        const rrA = (f.w + f.h) / 4;
        if (Math.hypot(dive.player.x - f.x, dive.player.y - f.y) < rrA + 24) {
          if (capture(f, 3)) f.dead = true;
          else f.sleepT = 0; // 满仓时放生，避免每帧对同一条鱼重试。
        }
        if (!f.dead && f.sleepT <= 0) {
          f.asleep = false;
          f.netT = 0;
          /* 麻醉后漂浮（第37条）：醒来先进 1.2s 眩晕窗口（drawFish 中旋圈+慢漂），
           * 而非立刻恢复全速巡游；窗口内 swim 位移乘 0.3（见 swim 分支）。 */
          f.wakeT = 1.2;   // 眩晕窗口时长保持原值（玩法节奏），仅旋圈帧钟放缓
        }
        f.animTime = (f.animTime || 0) + dt * 0.03;   // 昏睡近停帧（hover 近停）
        continue;
      }

      if (f.behavior === 'swim') {
        const pdxS = f.x - dive.player.x, pdyS = f.y - dive.player.y;
        const pdistS = Math.hypot(pdxS, pdyS) || 1;
        /* 受惊逃窜（第35条）：玩家进入感知圈时沿远离方向加速游走、摆尾帧率飙升（帧钟见下方）；
         * 加速上限为原速的 1.55 倍 + 尾随衰减，不改变鱼种基础速度档位。 */
        if (pdistS < 190 && !f.isMinion) f.fleeT = 0.6;   // 逃窜状态时长属玩法节奏，保持原值；仅帧钟 flee 加速倍率放缓
        if (f.fleeT > 0) {
          const fleeSpeed = Math.abs(f.vx) * 1.55 + 60;
          f.vx += ((pdxS / pdistS) * fleeSpeed - f.vx) * dampK(dt, 3);
        }
        /* 鱿鱼喷射后退（第41条）：玩家靠近时周期喷墨并向远离方向倒射，
         * 墨迹为紫色粒子云（绘制在 particles 通用层），本体在 drawFish 中拉伸。 */
        if ((f.id === 'squid' || f.id === 'vampiresquid') && pdistS < 280 && f.jetCd <= 0) {
          f.jetCd = 2.4; f.inkT = 0.83;   // 喷墨冷却属玩法节奏保持原值；墨迹拉伸/粒子寿命为视觉延长
          f.vx = (pdxS / pdistS) * 175;
          f.turnT = 0.52;
          for (let i = 0; i < 9; i++) {
            dive.particles.push({ x: f.x - Math.sign(f.vx || 1) * f.w * 0.42, y: f.y + (dive.effect() - 0.5) * 20, vx: -Math.sign(f.vx || 1) * (30 + dive.effect() * 50), vy: (dive.effect() - 0.5) * 40, life: 1.35 + dive.effect() * 0.75, color: '#6d3ba3', r: 3.5 + dive.effect() * 4, drag: 2 });
          }
        }
        const wakeMul = f.wakeT > 0 ? 0.3 : 1;
        f.x += f.vx * speedMul * wakeMul * dt;
        f.y += Math.sin(f.t * 1.2 + f.w) * 18 * dt * wakeMul;
        if (f.x < 40 || f.x > WORLD_W - 40) { f.vx *= -1; f.turnT = 0.52; }
        if (dive.random() < 0.003 * dt * 60) { f.vx *= -1; f.turnT = 0.52; } // 每秒转向概率恒定（≈18%/s），不再每帧 0.3%
      } else if (f.behavior === 'hover') {
        f.x += Math.sin(f.t * 0.42) * 22 * dt;   // hover 漂移角频率约六成：0.7->0.42、1.4->0.84 rad/s
        f.y += Math.sin(f.t * 0.84) * 30 * dt;
        if (f.id === 'jellyfish') f.y += Math.sin(f.t * 1.8) * 10 * dt; // 水母位移 3->1.8 rad/s（本体脉冲同见 drawFish）
        /* 河豚鼓胀（第40条）：玩家靠近时 inflateT 趋向 1，绘制层等比胀成球并立刺；
         * 无鼓胀专用帧组，用 scale 近似（见 drawFish 注释）。离开后数秒回缩。 */
        if (f.id === 'pufferfish') {
          const pdH = Math.hypot(dive.player.x - f.x, dive.player.y - f.y);
          const targetInf = pdH < 175 ? 1 : 0;
          f.inflateT = (f.inflateT || 0) + (targetInf - (f.inflateT || 0)) * dampK(dt, targetInf ? 3.6 : 0.72);
        }
      } else if (f.behavior === 'dash') {
        // 巡游慢、靠近玩家后冲刺
        const dist = Math.hypot(dive.player.x - f.x, dive.player.y - f.y);
        if (f.state === 'roam') {
          f.x += f.vx * 0.4 * dt;
          f.y += Math.sin(f.t * 0.6) * 14 * dt;
          if (f.patrolShark) {
            // 野游鲨台沿直线巡逻（#158）：向脚下那块石台顶上方 120 收拢，不绕玩家圆周。
            // 间隙水道处无台可锚，保持当前深度自由游过桥洞（图 01 鲨在塔间水道巡游）。
            const sharkPf = below(f.x, f.y);
            if (sharkPf) f.y += ((sharkPf.ty - 120) - f.y) * dampK(dt, 1.2);
          }
          // 水草掩体（#144）：玩家藏在 kelp/seagrass/broadleaf 任一片后方 120px 内时，鲨索敌窗收窄到 180px，
          // 草后仍有大鲨时延迟冲锋（演示校准半径，无原作帧据）；其余鱼行为不受掩体影响。
          const sheltered = !!(f.patrolShark && playerSheltered());
          if (!sheltered && dist < 430 && Math.abs(dive.player.y - f.y) < 260) {
            /* dash 冲刺预备（第34条）：先进入 0.5s windup——后缩减速、绘制层缩身蓄力、
             * 鳃盖提示——再按原 340 冲刺速度与冲程出招；预备段不位移冲锋，
             * 给玩家可读的闪避窗口（冲刺数值 340 本身不变，只延长视觉前摇）。 */
            f.state = 'windup'; f.stateT = 0;
          }
        } else if (f.state === 'windup') {
          f.x += f.vx * 0.08 * dt;
          f.stateT += dt;
          if (f.stateT > 0.5) {
            f.state = 'charge'; f.stateT = 0;   // 蓄力时长属玩法节奏保持原值；仅蓄力帧钟/鳃盖提示放缓
            const len = dist || 1;
            f.cvxB = (dive.player.x - f.x) / len * 340;
            f.cvyB = (dive.player.y - f.y) / len * 340;
          }
        } else {
          f.x += f.cvxB * dt; f.y += f.cvyB * dt;
          f.stateT += dt;
          if (f.stateT > 0.8) { f.state = 'roam'; f.stateT = 0; }
        }
        if (f.x < 40 || f.x > WORLD_W - 40) f.vx *= -1;
      }
      /* 鱼群跟随与鮟鱇诱饵牵引：同群 swim 鱼先算群心，再按生成时保存的
       * 队形偏移跟随。群心只吸收本群未死亡、未昏睡成员，捕获一只后其余
       * 鱼仍会绕新群心收拢；旧存量没有 schoolId 时退回最近同种邻居，避免
       * 召唤物或测试桩鱼因为缺少编队字段而突然散开。 */
      if (f.behavior === 'swim' && !f.isBoss && f.wakeT <= 0) {
        let txp: number | null = null;
        let typ: number | null = null;
        if (f.schoolId && f.schoolId > 0) {
          let cx = 0, cy = 0, n = 0;
          for (const o of dive.fishes) {
            if (o === f || o.isBoss || o.schoolId !== f.schoolId || o.dead || o.asleep) continue;
            cx += o.x; cy += o.y; n++;
          }
          if (n > 0) {
            cx /= n; cy /= n;
            txp = cx + (f.schoolOffX || 0);
            typ = cy + (f.schoolOffY || 0);
          }
        } else {
          let leader: FishEntity | null = null, ld2 = 1e9;
          for (const o of dive.fishes) {
            if (o === f || o.isBoss || o.id !== f.id || o.dead || o.asleep) continue;
            const dd2 = Math.hypot(o.x - f.x, o.y - f.y);
            if (dd2 < ld2) { ld2 = dd2; leader = o; }
          }
          if (leader && ld2 < 340 && ld2 > 70) {
            txp = leader.x + Math.sin(f.schoolPh) * 38;
            typ = leader.y + Math.cos(f.schoolPh * 1.3) * 22;
          }
        }
        if (txp != null && typ != null) {
          f.x += (txp - f.x) * dampK(dt, 0.9) * 0.4;
          f.y += (typ - f.y) * dampK(dt, 0.9) * 0.4;
        }
        if (f.id !== 'anglerfish') {
          for (const o of dive.fishes) {
            if (o.id === 'anglerfish' && Math.hypot(o.x - f.x, o.y - f.y) < 210) {
              f.x += (o.x - f.x) * dampK(dt, 0.8) * 0.22;
              f.y += ((o.y + o.h * 0.62) - f.y) * dampK(dt, 0.8) * 0.22;
              break;
            }
          }
        }
      }
      /* 转向侧倾（第32条）：turnT 窗口内身体 roll 到一侧再回正，配合 swim 分支的
       * 反转登记形成 U 形转弯的读感；dash 冲锋中不侧倾（cvxB 方向为准）。 */
      {
        let tt = 0;
        if (f.turnT > 0 && f.behavior !== 'dash') {
          const prog2 = 1 - f.turnT / 0.52;
          tt = Math.sin(clamp(prog2, 0, 1) * Math.PI) * 0.5 * (f.vx >= 0 ? -1 : 1);
        }
        f.tilt = (f.tilt || 0) + (tt - (f.tilt || 0)) * dampK(dt, 6);
      }
      /* 游速-帧钟联动（第31条）+ hover 脉冲推进（第33条）：animTime 是变速帧钟（dt×速率累积），
       * 一轮秒数 = 类别周期 ÷ 速率（鱼约 1.17 秒、水母 2.0 秒、海马约 0.67 秒）；休闲节奏目标见文件头速率表。
       * hover 分物种：水母钟体慢脉冲、鮟鱇只摆尾微动、海马背鳍扇动近似中速，其余 hover 近停；
       * 静止鱼帧钟近乎停滞。 */
      {
        let arate = 0.35;
        if (f.behavior === 'hover') {
          if (f.id === 'jellyfish') arate = 0.57;       // 水母：2.0/0.57≈3.5 秒一轮，与程序化钟体脉冲（sin×1.8，3.49 秒）同周期，避免双相位错位
          else if (f.id && f.id.indexOf('seahorse') >= 0) arate = 0.7;  // 海马：0.67/0.7≈0.95 秒一轮背鳍扇动
          else if (f.id === 'anglerfish') arate = 0.15; // 鮟鱇：近停摆尾
          else arate = 0.08;                            // 其余悬停：近停
        } else if (f.behavior === 'dash') {
          arate = f.state === 'charge' ? 1.25 : (f.state === 'windup' ? 0.2 : 0.35); // 冲锋一轮约 0.93 秒、蓄力放慢、巡游约 3.3 秒
        } else {
          arate = 0.4 + clamp(Math.abs(f.vx) / 110, 0, 1.5) * 0.3;  // 巡游一轮约 1.4-2.9 秒
          if (f.fleeT > 0) arate *= 1.4;                              // 受惊逃窜上浮（瞬时反馈可略快）
        }
        if (f.wakeT > 0) arate = 0.6;   // 眩晕旋圈时帧钟中速（第37条）
        if ((f.id === 'squid' || f.id === 'vampiresquid') && f.inkT > 0) arate *= 1.3;
        f.animTime = (f.animTime || 0) + dt * arate;
      }
      // 深度带约束：不游出本海域太深
      const zone = zoneById(f.habitat ?? def.zone)!;
      const yMin = SURFACE_Y + zone.from * PX_PER_M;
      const yMax = SURFACE_Y + Math.min(zone.to, 1880) * PX_PER_M; // 两倍地图深带封顶 1880m
      f.y = clamp(f.y, Math.max(SURFACE_Y + 40, yMin - 60), Math.min(WORLD_H - FLOOR_H - 40, yMax + 60));
      // 平台挡鱼：鱼中心半身探进平台 solid 区时压回台面，缝隙通道里则自由游动（与玩家同口径）。
      clampToPlatformTop(f, f.h / 2 + 4);
      /* 源图头朝左（HANDWRITTEN_ART.md）：向右游（vx>0）才镜像。
       * 旧写法 vx>=0 把方向写反了，向右游的鱼头朝左、看起来像倒着游，
       * 现与戴夫（facing>0 时镜像）统一为同一极性；悬停鱼 vx≈0 时取
       * false（头朝左原图），不会闪烁。 */
      /* 通用转向登记（第32条）：速度符号真实翻转且仍有速度时补一段侧倾窗口，
       * 覆盖 dash/roam 等未逐处登记 turnT 的路径。 */
      if (Math.abs(f.vx) > 25 && f.prevVx && Math.sign(f.vx) !== Math.sign(f.prevVx)) f.turnT = 0.52;
      f.prevVx = f.vx;
      f.flip = f.vx > 0;

      /* 接触伤害 */
      const rr = (f.w + f.h) / 4;
      if (Math.hypot(dive.player.x - f.x, dive.player.y - f.y) < rr + 20) {
        if (def.damage > 0) damagePlayer(def.damage);
      }
    }

  }

  return updateFishes;
}
