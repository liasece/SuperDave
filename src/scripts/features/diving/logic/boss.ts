import type { DivingEffects } from './effects.ts';
import { WORLD_W, WORLD_H, SURFACE_Y, FLOOR_H, below } from '../../../data/reef.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { BossEntity } from '../contracts.ts';
import { PLAYER, BOSSES } from '../model/config.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';
import type { DivingOutcome } from './outcome.ts';
import type { DivingPopulation } from './population.ts';

export function createDivingBoss(
  dive: DivingSession,
  deps: Pick<GamePorts, 'data' | 'sfx' | 'ui'>,
  outcome: Pick<DivingOutcome, 'finish' | 'recordFish' | 'iceboxSpace' | 'addCash'>,
  { burst }: Pick<DivingEffects, 'burst'>,
  queries: DivingQueries,
  population: Pick<DivingPopulation, 'clampToPlatformTop' | 'makeFish'>,
) {
  const { finish, recordFish, iceboxSpace, addCash } = outcome;
  const { clamp, amulets, freshPlayerAnim } = queries;
  const { clampToPlatformTop, makeFish } = population;

  /* ---- Boss AI：enter → roam(选招式) → telegraph → charge/summon/slam ---- */
  function updateBoss(b: BossEntity, dt: number): void {
    const cfg = BOSSES[b.id];
    b.t += dt;
    b.stateT += dt;
    /* Boss 变速帧钟（第31条同口径，类别周期约 1.17 秒）：roam 一轮约 1.56 秒、
     * charge 约 0.93 秒、slam 约 1.17 秒、telegraph 放慢、rage/dying 近停。 */
    {
      const br = { enter: 0.75, roam: 0.75, telegraph: 0.25, charge: 1.25, summon: 0.4, slam: 1, rage: 0.06, dying: 0.03 }[b.state] || 0.75;
      b.animTime = (b.animTime || 0) + dt * br;
      b.flashT = Math.max(0, (b.flashT || 0) - dt);
      b.phaseFxT = Math.max(0, (b.phaseFxT || 0) - dt);
    }
    /* 阶段倍率：进入第 2/3 阶段后游动与冲锋都更快，招式更密。
     * b.speedMul 由 nextBossPhase() 设置，单阶段 Boss 一直是 1。 */
    const spdMul = b.speedMul || 1;
    const dx = dive.player.x - b.x, dy = dive.player.y - b.y;
    const dist = Math.hypot(dx, dy) || 1;

    switch (b.state) {
      case 'rage':
        /* 换阶段硬直：原地涨气 1.1s，玩家有窗口回氧气，Boss 不攻击 */
        burst(b.x, b.y, '#ffcf5c', 2);
        if (b.stateT > 1.1) { b.state = 'roam'; b.stateT = 0; }
        break;
      case 'enter':
        // 从右侧入场，走到玩家斜上方悬停
        /* Boss 入场登场（第46条）：入场 0.25s 时吼叫气泡冲击波 + 一次震屏，
         * 血条滑入由 drawBossBar 的入场进度表现；破雾近似为气泡环扩散。 */
        if (!b.introRoared && b.stateT > 0.25) {
          b.introRoared = true;
          dive.shakeT = Math.max(dive.shakeT, 0.35);
          for (let i = 0; i < 16; i++) {
            const aa = i / 16 * Math.PI * 2;
            dive.bubbles.push({ x: b.x + Math.cos(aa) * b.w * 0.4, y: b.y + Math.sin(aa) * b.h * 0.4, r: 2.5 + dive.effect() * 3, vy: 26 + dive.effect() * 30, life: 2.4, seed: dive.effect() * 6.28 });
          }
        }
        b.x += (dive.player.x + 420 - b.x) * dt * 1.2;
        b.y += (dive.player.y - 120 - b.y) * dt * 1.2;
        if (Math.abs(b.x - (dive.player.x + 420)) < 30) { b.state = 'roam'; b.stateT = 0; }
        break;
      case 'roam': {
        // 绕着玩家缓慢游动，等待出招窗口
        const ang = Math.atan2(dy, dx) + Math.PI;   // 保持在玩家对面
        b.x += Math.cos(ang + Math.PI / 2) * cfg.speed * spdMul * dt;
        b.y += Math.sin(ang + Math.PI / 2) * cfg.speed * 0.6 * spdMul * dt + Math.sin(b.t * 1.2) * 12 * dt;
        b.y = clamp(b.y, SURFACE_Y + 80, WORLD_H - FLOOR_H - 80);
        clampToPlatformTop(b, b.h / 2 + 4);
        b.summonTimer -= dt;
        if (b.stateT > 2.2 / spdMul) {
          const r = dive.random();
          if (b.summonTimer <= 0 && r < 0.35) { b.state = 'summon'; }
          else if (r < 0.75) { b.state = 'telegraph'; b.telegraphKind = 'charge'; }
          else { b.state = 'telegraph'; b.telegraphKind = 'slam'; }
          b.stateT = 0;
        }
        break;
      }
      case 'telegraph':
        // 蓄力 0.7s，身体发亮提示玩家闪避
        if (b.stateT > 0.7) {
          if (b.telegraphKind === 'charge') {
            b.state = 'charge'; b.stateT = 0;
            const len = dist || 1;
            b.chargeVx = dx / len * cfg.chargeSpeed * spdMul;
            b.chargeVy = dy / len * cfg.chargeSpeed * spdMul;
            deps.sfx.play('boss');
          } else {
            b.state = 'slam'; b.stateT = 0;
            deps.sfx.play('splash');
          }
        }
        break;
      case 'charge':
        b.x += b.chargeVx * dt;
        b.y += b.chargeVy * dt;
        b.x = clamp(b.x, 60, WORLD_W - 60);
        b.y = clamp(b.y, SURFACE_Y + 60, WORLD_H - FLOOR_H - 60);
        clampToPlatformTop(b, b.h / 2 + 4);
        /* 冲锋接触伤害：旧版 charge 只是位移，迎面撞上 Boss 不掉血，冲锋变成
         * 纯表演。contactDamage 在 BOSSES 表里写了却从未使用，现按接触半径结算
         * （damagePlayer 的无敌帧会节流连续冲撞）。 */
        if (Math.hypot(dive.player.x - b.x, dive.player.y - b.y) < (b.w + b.h) / 4 + 36) {
          damagePlayer(cfg.contactDamage || 1);
        }
        if (b.stateT > 0.9) { b.state = 'roam'; b.stateT = 0; }
        break;
      case 'summon':
        if (b.stateT > 0.5 && !b.summoned) {
          b.summoned = true;
          for (let i = 0; i < 3; i++) {
            const id = cfg.summonIds[i % cfg.summonIds.length];
            const f = makeFish(id, b.x + (dive.random() - 0.5) * 200, b.y + (dive.random() - 0.5) * 160);
            f.isMinion = true;
            dive.fishes.push(f);
          }
          deps.ui.toast(cfg.intro + ' 召唤了手下！', 'bad');
        }
        if (b.stateT > 1.2) { b.state = 'roam'; b.stateT = 0; b.summoned = false; b.summonTimer = Math.max(2, cfg.summonEvery - (b.phase - 1) * 1.5); }
        break;
      case 'dying':
        /* Boss 死亡倒下（第49条）：本体在 drawFish 中翻转沉底，此处只推进计时与缓沉；
         * 气泡持续涌出，1.65s 后由 finalizeBossDefeat 走原掉落结算路径（<2s，保持在测试等待内）。 */
        b.y += 18 * dt;
        b.x += (b.flip ? 1 : -1) * 8 * dt;
        if (dive.effect() < dt * 14) {
          dive.bubbles.push({ x: b.x + (dive.effect() - 0.5) * b.w * 0.7, y: b.y - b.h * 0.3, r: 2 + dive.effect() * 3.4, vy: 40 + dive.effect() * 40, life: 2.7, seed: dive.effect() * 6.28 });
        }
        if (b.stateT > 1.65) finalizeBossDefeat(b);
        break;
      case 'slam':
        // 跃起后砸向海底，产生冲击波（用粒子表现，靠近海底的玩家扣血）
        if (b.stateT < 0.5) {
          b.y -= 260 * dt;
        } else if (b.stateT < 0.8) {
          b.y += 700 * dt;
        } else if (!b.slammed) {
          b.slammed = true;
          dive.shakeT = 0.5;
          const slamTop = below(b.x, b.y)?.ty ?? Infinity;
          burst(b.x, isFinite(slamTop) ? slamTop : b.y + 80, '#8ecae6', 24);
          const playerTop = below(dive.player.x, dive.player.y)?.ty ?? Infinity;
          if ((!isFinite(playerTop) || dive.player.y > playerTop - 220) && deps.ui) {
            // 冲击波：玩家在海底附近才受伤（无台水道里贴近落点同样受伤）
            damagePlayer(1);
          }
        }
        if (b.stateT > 1.6) { b.state = 'roam'; b.stateT = 0; b.slammed = false; }
        break;
    }
    /* 源图头朝左：Boss 朝玩家（dx 方向）运动时，dx>0 即向右冲才需要镜像。
     * 旧极性与普通鱼一致地写反了，现统一为「向右为正才翻转」。 */
    b.flip = dx > 0;
  }

  function damageBoss(b: BossEntity, dmg: number): void {
    if (b.state === 'dying') return;   // 死亡倒下期间不再结算伤害（第49条）
    b.flashT = 0.45;                   // 受伤闪白（第36条）
    b.hp -= dmg;
    burst(b.x, b.y, '#ff6b6b', 8);
    deps.sfx.play('hit');
    if (b.hp > 0) return;

    /* 血条见底时分两种情况：还有下一阶段就换阶段继续打，否则才算击败。
     * 之前这里直接 defeatBoss()，导致配置里 phases: 3 的巨奇虾一阶段就死，
     * 多阶段形同虚设。 */
    if (b.phase < (b.phases || 1)) {
      nextBossPhase(b);
      return;
    }
    defeatBoss(b);
  }

  /**
   * nextBossPhase — 多阶段 Boss 进入下一阶段。
   *
   * 每阶段重置血条，同时提速、缩短召唤间隔，让玩家明确感觉到「更难了」。
   * 阶段切换给一个短暂无敌（state='rage'），避免玩家把伤害灌进下一阶段。
   */
  function nextBossPhase(b: BossEntity): void {
    const cfg = BOSSES[b.id];
    b.phase += 1;
    b.hp = b.hpMax = Math.max(8, Math.round(cfg.hp * (1 - (b.phase - 1) * 0.15)));
    b.speedMul = 1 + (b.phase - 1) * 0.35;
    b.summonTimer = Math.max(2, (cfg.summonEvery || 6) - (b.phase - 1) * 1.5);
    b.state = 'rage';
    b.stateT = 0;
    /* Boss 阶段转换（第47条）：在原 rage 硬直上叠加发光金环、震屏与一圈金色气泡，
     * 绘制层据 phaseFxT 给本体涨光与眩晕星（第48条窗口同步可读）。 */
    b.phaseFxT = 1.65;
    dive.shakeT = Math.max(dive.shakeT, 0.45);
    burst(b.x, b.y, '#ffcf5c', 22);
    for (let i = 0; i < 14; i++) {
      const aa = i / 14 * Math.PI * 2;
      dive.particles.push({ x: b.x + Math.cos(aa) * b.w * 0.42, y: b.y + Math.sin(aa) * b.h * 0.42, vx: Math.cos(aa) * 60, vy: Math.sin(aa) * 60 - 30, life: 1.2, color: '#ffe9a3', r: 3, drag: 1.5 });
    }
    deps.sfx.play('boss');
      deps.ui.toast(cfg.intro + ' 进入第 ' + b.phase + ' 阶段！', 'bad');
  }

  /* Boss 死亡倒下（第49条）：先进入 dying 慢镜头阶段（翻转沉底、气泡涌出、震屏），
   * 计时播完后才由 finalizeBossDefeat 走原有掉落入账与 finish——入账口径一字未改，
   * 只是把结算推迟到动画结束（updateBoss 的 dying 分支负责计时推进）。 */
  function defeatBoss(b: BossEntity): void {
    if (b.state === 'dying') return;
    b.state = 'dying';
    b.stateT = 0;
    dive.shakeT = Math.max(dive.shakeT, 0.55);
    burst(b.x, b.y, '#ffcf5c', 24);
    burst(b.x, b.y, '#bfe9ff', 16);
  }

  function finalizeBossDefeat(b: BossEntity): void {
    const cfg = BOSSES[b.id];
    dive.fishes = dive.fishes.filter(f => f !== b);
    dive.boss = null;
    const intoBox = Math.min(cfg.lootCount, iceboxSpace());
    const overflow = cfg.lootCount - intoBox;
    recordFish(cfg.lootFish, 2, cfg.lootCount, intoBox);
    const bonus = 1 + amulets().cash;
    if (overflow > 0) {
      const value = Math.round((deps.data.fish[cfg.lootFish]?.price || 0) * overflow * bonus);
      addCash(value);
      deps.ui.toast('冰柜已满，' + overflow + ' 条战利品无法入柜，按价折现 ' + value + ' 円', 'info');
    }
    addCash(Math.round(cfg.lootCash * bonus));
    deps.sfx.play('win');
    deps.ui.toast(deps.data.texts.bossDown + ' 获得 ' + deps.data.fish[cfg.lootFish].name + ' 与 ' + cfg.lootCash + ' 円！', 'good');
    finish(false);
  }

  /* ---- 玩家受伤 ---- */
  function damagePlayer(dmg: number): void {
    if (dive.player.invuln > 0 || dive.finished) return;
    const pa2 = dive.player.anim || (dive.player.anim = freshPlayerAnim());
    if (pa2.deadT > 0) return;   // 已经在死亡上浮结算中，不重复触发
    // 首领场保留闪避失误后的调整机会。连续三次正面接触仍会结束挑战。
    dive.player.hp -= dive.mode === 'boss' || dive.save.voyage ? Math.min(2, dmg) : dmg;
    dive.player.invuln = PLAYER.invulnTime;
    /* 受击击退与翻滚（第8条）：横向冲量朝背离朝向方向，绘制层据 hurtT 滚一圈回正；
     * 无敌闪烁仍由 invuln 既有逻辑负责，本处只补位移与姿态。 */
    pa2.hurtT = 0.68;
    pa2.impX = -dive.player.facing * 190;
    pa2.impY = -50;
    dive.shakeT = 0.3;
    deps.sfx.play('hurt');
    burst(dive.player.x, dive.player.y, '#ff6b6b', 8);
    if (dive.player.hp <= 0 && dive.mode === 'normal' && !dive.rescued && dive.save.voyage?.projects.includes('rescue')) {
      dive.rescued = true;
      dive.player.hp = 2;
      dive.player.oxygen = Math.min(dive.player.oxygenMax, dive.player.oxygen + 20);
      deps.ui.toast('救援队补充了体力和氧气。本次潜水的救援机会已用完。', 'good');
      return;
    }
    if (dive.player.hp <= 0) {
      dive.player.hp = 0;
      deps.ui.toast(deps.data.texts.hpOut, 'bad');
      /* 死亡上浮结算（第14条）：先进入仰面漂浮上浮的动画状态，由
       * updatePlayerAnim 在计时播完后调用 finish(true)，而非本帧瞬切结算场景。
       * 氧尽扣血走到这里同样适用：oxygenTimer 只负责把血扣到零，不直接 finish。 */
      pa2.deadT = 1.9;
      burst(dive.player.x, dive.player.y - 16, '#bfe9ff', 10);
    }
  }

  return { damageBoss, damagePlayer, updateBoss };
}

export type DivingBoss = ReturnType<typeof createDivingBoss>;
