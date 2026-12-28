import type { DivingEffects } from './effects.ts';
import { SCROLL, SHARDS, reefAt, WORLD_H, WORLD_W, SURFACE_Y } from '../../../data/reef.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { FishEntity, ChestEntity } from '../contracts.ts';
import { PLAYER, PIT_ROLL_X } from '../model/config.ts';
import { AIR, visitSite } from '../model/expedition.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';
import type { DivingBoss } from './boss.ts';
import type { DivingOutcome } from './outcome.ts';

export function createDivingFishing(
  dive: DivingSession,
  deps: Pick<GamePorts, 'data' | 'sfx' | 'ui'>,
  queries: DivingQueries,
  { recordFish, storeCatch, iceboxSpace, addCash, addMaterial, drawAmulet }: Pick<DivingOutcome, 'recordFish' | 'storeCatch' | 'iceboxSpace' | 'addCash' | 'addMaterial' | 'drawAmulet'>,
  { burst }: Pick<DivingEffects, 'burst'>,
  boss: Pick<DivingBoss, 'damageBoss'>,
) {
  const { freshPlayerAnim, derived, curWeapon, amulets, zoneAtDepth, depthOf } = queries;
  const { damageBoss } = boss;

  function fireHarpoon(): void {
    if (dive.finished || !dive.player) return;
    /* 射空空响（第29条）：冷却中再次开火不静默吞掉，给短促空摆（dryT）+
     * 叉尖小气泡，明确提示「还在装填」。冷却数值本身不变。 */
    if (dive.cooldownT > 0) {
      const paDry = dive.player.anim || (dive.player.anim = freshPlayerAnim());
      paDry.dryT = 0.38;
      dive.bubbles.push({ x: dive.player.x + dive.player.facing * 30, y: dive.player.y + 4, r: 2, vy: 22, life: 1.05, seed: dive.effect() * 6.28 });
      return;
    }
    const d = derived();
    dive.cooldownT = d.cooldown;
    const wx = dive.mouse.x + dive.camera.x, wy = dive.mouse.y + dive.camera.y;
    const dx = wx - dive.player.x, dy = wy - dive.player.y;
    const len = Math.hypot(dx, dy) || 1;
    const w = curWeapon();
    /* spread（霰弹枪）：在瞄准方向扇开多发 projectiles，各发带角度偏移。
     * 旧版字段声明了 spread 却只发一发，等于用步枪的价钱买鱼叉的效果。 */
    const n = (w.spread && w.spread > 1) ? Math.floor(w.spread) : 1;
    const vx0 = dx / len * PLAYER.harpoonSpeed;
    const vy0 = dy / len * PLAYER.harpoonSpeed;
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : (i - (n - 1) / 2) * 0.16;
      const cos = Math.cos(off), sin = Math.sin(off);
      dive.harpoons.push({
        x: dive.player.x, y: dive.player.y,
        vx: vx0 * cos - vy0 * sin,
        vy: vx0 * sin + vy0 * cos,
        pierce: d.pierce, t: 0,
        type: w.type || 'harpoon',
        stars: w.stars || 2,
        dmg: w.dmg == null ? 1 : w.dmg,
        splash: !!w.splash,   // 榴弹：命中或到期时在落点炸开范围伤害
      });
    }
    dive.player.facing = dx >= 0 ? 1 : -1;
    /* 后坐与枪口（第22条）：枪械后座位移与火光比鱼叉大；鱼叉只给短促后推与气泡。
     * 近战（第21条）仍走原发射物命中管线（伤害/冷却口径不变），只额外记录挥砍弧光
     * 与涡旋粒子，弧光在 render 中按瞄准角画出 0.25s 残影。 */
    {
      const pa4 = dive.player.anim || (dive.player.anim = freshPlayerAnim());
      const aimA = Math.atan2(dy, dx);
      const isGun = w.type === 'gun';
      pa4.recoilT = isGun ? 0.33 : 0.18;
      pa4.recoilX = -Math.cos(aimA) * (isGun ? 26 : 10);
      pa4.recoilY = -Math.sin(aimA) * (isGun ? 13 : 5);
      dive.muzzleFx.push({ x: dive.player.x + Math.cos(aimA) * 36, y: dive.player.y + Math.sin(aimA) * 36, a: aimA, t: 0, kind: w.type || 'harpoon' });
      if (w.type === 'melee') {
        dive.meleeArcs.push({ x: dive.player.x, y: dive.player.y, a: aimA, t: 0 });
        burst(dive.player.x + Math.cos(aimA) * 44, dive.player.y + Math.sin(aimA) * 44, '#9fe8ff', 6);
      }
      if (isGun) burst(dive.player.x + Math.cos(aimA) * 40, dive.player.y + Math.sin(aimA) * 40, '#ffb347', 5);
    }
    deps.sfx.play('shoot');
  }

  /* 榴弹范围伤害：在落点半径内所有鱼/Boss 吃一次完整伤害（旧版 splash 字段
   * 无人读取，榴弹实际与步枪无异）。被炸死的鱼按发射物的星级入账捕获。 */
  function splashDamage(x: number, y: number, dmg: number, stars: number): void {
    for (const f of dive.fishes) {
      if (f.dead) continue;
      const rr = (f.w + f.h) / 4 + 70;
      if (Math.hypot(f.x - x, f.y - y) < rr) {
        if (f.isBoss) damageBoss(f, dmg);
        else {
          f.hp -= dmg;
          f.flashT = 0.3;   // 受伤闪白（第36条通用于爆炸命中）
          if (f.hp <= 0 && capture(f, stars || 1)) f.dead = true;
        }
      }
    }
    burst(x, y, '#ff9a3d', 18);
    deps.sfx.play('hit');
  }

  /* ---- 捕获：按武器星级记录，中大型鱼剥皮得鱼肉+鱼卵，掉落材料 ---- */
  function capture(fish: FishEntity, stars: number): boolean {
    const def = deps.data.fish[fish.id];
    const star = stars || 2;
    const weight = def.rarity >= 3 ? 3 : 1;
    const stored = storeCatch(fish.id, star, weight, derived().carryCap);
    if (stored === 'heavy' || stored === 'full') {
      // 霰弹、范围命中和持续操作工具可能连续失败，按本次下潜时钟合并提示。
      if (dive.elapsed >= dive.nextCapacityNotice) {
        dive.nextCapacityNotice = dive.elapsed + 2;
        deps.ui.toast(stored === 'heavy' ? '载重已满，这条鱼放走了' : '冰柜已满。回港后可以在鱼市出售存货。', 'bad');
      }
      return false;
    }
    const { entry: ce, egg } = stored;
    if (ce.count === 1) deps.ui.toast('新鱼种入册：' + def.name, 'good');
    if (egg) deps.ui.toast('剥皮得到鱼卵 ×1', 'info');
    deps.sfx.play('catch');
    burst(fish.x, fish.y, '#ffd166', 10);
    /* 鱼被卷吸入包（第50条）：入账瞬间在原位留一枚捕获影，render 中缩小旋转飞向
     * 玩家背包位置（无人机捕获时 kind='drone' 改为升向水面，见 droneCapture）。 */
    dive.capGhosts.push({ id: fish.id, x: fish.x, y: fish.y, w: fish.w, h: fish.h, t: 0, dur: 0.83, kind: dive.capGhostKind, ox: fish.x, oy: fish.y });
    dive.capGhostKind = 'bag';
    /* #92 奖励飞入 HUD：DOM 节点从捕获点（换算到1280x720屏幕逻辑坐标）沿弧线飞向载重落点，
     * 落点逐颗弹入星级。与上行 canvas 捕获影互补：影子飞向玩家，DOM 图标飞向 HUD。 */
    if (deps.ui && deps.ui.rewardFly) {
      deps.ui.rewardFly({
        from: { x: fish.x - dive.camera.x, y: fish.y - dive.camera.y },
        icon: def.icon || ('fish:' + fish.id),
        text: '+1',
        stars: star
      });
    }
    if (star === 3) {
      deps.ui.toast('三星活捉：' + def.name + '！', 'good');
    }
    // 截图式捕获卡（左上黄黑斜切卡）：Rank 取鱼种 rarity、星级取本次捕获星级、
    // 重量按 rarity 出公斤数（与冰柜/载重口径同源：rarity>=3 记 3kg、其余 1kg）、
    // NEW 角标只在图鉴首次入册时出现（ce.count===1 已在上文判定）。
    if (deps.ui && deps.ui.captureCard) {
      const kg = def.rarity >= 3 ? '3 公斤' : '1 公斤';
      try {
        deps.ui.captureCard({
          fishId: fish.id, name: def.name, rank: def.rarity, stars: star,
          kgText: kg, isNew: ce.count === 1,
        });
      } catch { /* 捕获卡失败不影响结算 */ }
    }
    return true;
  }

  function collectSpread(): void {
    const pitTop = SCROLL.y;
    if (!dive.pitCollected && Math.hypot(dive.player.x - PIT_ROLL_X, dive.player.y - (pitTop - 10)) < 64) {
      dive.pitCollected = true;
      addMaterial('scrap', 2);
      addCash(1500);
      deps.ui.toast('拾得发光卷轴：金属碎片 ×2，1500 円！', 'good');
      burst(PIT_ROLL_X, pitTop - 12, '#ffd84d', 12);
    }
    for (const {x:gx4,y:gTop} of SHARDS) {
      if (dive.goldGot[gx4]) continue;
      if (Math.hypot(dive.player.x - gx4, dive.player.y - (gTop - 10)) < 56) {
        dive.goldGot[gx4] = true;
        addMaterial('scrap', 1);
        deps.ui.toast('拾得金色碎片！', 'good');
        burst(gx4, gTop - 10, '#ffd84d', 8);
      }
    }
  }

  function discover(): void {
    const site = visitSite(dive.discovered,dive.player);
    if (!site) return;
    const air = Math.max(0, Math.min(AIR, dive.player.oxygenMax - dive.player.oxygen));
    dive.player.oxygen += air;
    addCash(site.bonus);
    burst(dive.player.x,dive.player.y,'#8cfff2',18);
    deps.sfx.play('coin');
    const reward = site.bonus ? '，探索完成 +' + site.bonus + ' 円' : '';
    const oxygen = air >= .5 ? '，氧气 +' + Math.round(air) : '，氧气已满';
    deps.ui.toast('发现' + site.name + oxygen + reward,'good');
  }

  function openChest(c: ChestEntity): void {
    c.opened = true;
    /* 宝箱开启（第57条）：光柱特效 + 金币粒子先行上浮，奖励仍由下方原逻辑即时入账，
     * 光柱在 render 中画 1.4s 后消散；箱盖弹跳由绘制层 openT 相位表现。 */
    c.openT = 0;
    dive.chestBeams.push({ x: c.x, y: c.y, t: 0 });
    for (let i = 0; i < 12; i++) {
      dive.particles.push({ x: c.x + (dive.effect() - 0.5) * 30, y: c.y - 8, vx: (dive.effect() - 0.5) * 50, vy: -60 - dive.effect() * 80, life: 1.35 + dive.effect() * 0.6, color: '#ffcf5c', r: 2 + dive.effect() * 2.6, drag: 1.4 });
    }
    deps.sfx.play('coin');
    /* 奖励四路（#143）：40% 现金 / 20% 材料 / 20% 稀有鱼 / 20% 护符或满氧为演示校准，
     * 原作宝箱是武器拾取点语义；武器点奖励表待核原作后重表，勿把演示表升原作事实。 */
    const am = amulets();
    const roll = dive.random();
    if (roll < 0.4) {
      const cash = 2000 + Math.floor(dive.random() * 6000 / 100) * 100;
      const got = Math.round(cash * (1 + am.cash));
      addCash(got);
      deps.ui.toast('宝箱里藏着 ' + got + ' 円！', 'good');
    } else if (roll < 0.6) {
      // 材料：贝壳/碎片/矿物（受采集护符加成）
      const mats = (deps.data.materials) ? Object.keys(deps.data.materials) : ['shell'];
      const mid = mats[Math.floor(dive.random() * mats.length)];
      const n = 1 + Math.floor(dive.random() * (1 + am.collect));
      addMaterial(mid, n);
      deps.ui.toast('宝箱开出材料 ×' + n + '！', 'good');
    } else if (roll < 0.8) {
      // 稀有鱼：从当前深度带往上找 r>=3 的鱼种
      const zone = zoneAtDepth(depthOf(dive.player.y));
      const pool = Object.keys(deps.data.fish).filter(id => {
        const f = deps.data.fish[id];
        return !f.boss && f.rarity >= 3 && f.zone === zone.id;
      });
      const id = pool.length ? pool[Math.floor(dive.random() * pool.length)] : 'coelacanth';
      const fish = deps.data.fish[id];
      if (iceboxSpace()) {
        recordFish(id, 2);
        deps.ui.toast('宝箱开出稀有鱼：' + fish.name + '！', 'good');
      } else {
        // 满柜时按战利品价格给现金，不登记入柜渔获，避免遇险后扣掉原有库存。
        const value = Math.round(fish.price * (1 + am.cash));
        addCash(value);
        deps.ui.toast('冰柜已满，宝箱中的' + fish.name + '折现 ' + value + ' 円', 'info');
      }
    } else {
      /* 护符获取：此前 owned 只能靠调试种子写入，面板里八件护符永远「未获得」。
       * 氧气箱分支里一半概率改为赠送一件未拥有的护符（直接入 owned，不自动装备）；
       * 全部集齐后回落为氧气补给。 */
      const aid = drawAmulet();
      if (aid) {
        const def = deps.data.amulets.find(a => a.id === aid);
        deps.ui.toast('宝箱开出护符：' + (def ? def.name : aid) + '！去护符面板装备', 'good');
      } else {
        dive.player.oxygen = dive.player.oxygenMax;
        deps.ui.toast('宝箱是氧气补给！氧气全满', 'info');
      }
    }
    burst(c.x, c.y, '#ffcf5c', 14);
  }

  function updateHits(dt: number) {
    for (const hp of dive.harpoons) {
      hp.x += hp.vx * dt; hp.y += hp.vy * dt; hp.t += dt;
      // 地形命中判定面取命中那块石台顶 hitPf.ty（与视觉石块面同源），桥下叉打桥面会被那块桥的顶挡住、不穿桥。
      // 同一帧先判定鱼命中、后处理地形熄火：鱼贴台沿游动时叉尖可能同帧越过顶面，
      // 若先熄火就会吞掉本可命中的鱼；若鱼未命中，则叉仍在顶面处熄火。
      const hitPf = reefAt(hp.x, hp.y);
      const terrainHitNow = !hp.dead && hitPf !== null;
      for (const f of dive.fishes) {
        if (f.dead) continue;
        const rr = (f.w + f.h) / 4 + PLAYER.harpoonRadius;
        if (Math.hypot(hp.x - f.x, hp.y - f.y) < rr) {
          if (hp.splash) { splashDamage(hp.x, hp.y, hp.dmg == null ? 1 : hp.dmg, hp.stars || 1); hp.dead = true; break; }
          if (f.isBoss) {
            const isCaptureWeapon = hp.type === 'sleep' || hp.type === 'net';
            if (!isCaptureWeapon) { damageBoss(f, hp.dmg == null ? 1 : hp.dmg); dive.ropeState = { fish: f, t: 0.7 }; }
            if (hp.pierce > 0) hp.pierce--; else hp.dead = true;
          } else {
            f.hp -= (hp.dmg == null ? 1 : hp.dmg);
            /* 受伤表现（第36条）+ 捕获挣扎拉扯（第19/20条）：大体型/高稀有鱼命中后
             * 建立 0.7s 绳索状态——render 画绷直震颤的绳，update 把玩家轻拉向鱼；
             * 普通小鱼只给短促挣扎抖动（struggleT 在 drawFish 中偏移绘制）。 */
            f.flashT = 0.45;
            f.struggleT = f.w >= 240 ? 1.05 : 0.52;
            if (f.w >= 240 || (deps.data.fish[f.id] && deps.data.fish[f.id].rarity >= 3)) dive.ropeState = { fish: f, t: 0.7 };
            burst(f.x, f.y, '#8ecae6', 5);
            deps.sfx.play('hit');
            // 睡眠/网武器是非致命活捉手段：命中只让鱼昏睡并保底 1 点生命，
            // 玩家靠近后在 update 的昏睡分支里以三星捕获。旧版命中当帧就把
            // 鱼标记死亡并过滤，玩家按提示游过去时鱼已经消失，三星活捉只剩无人机一条路。
            const captureType = (hp.type === 'sleep' || hp.type === 'net');
            let captured = false;
            if (captureType) {
              f.hp = Math.max(1, f.hp);
              f.asleep = true;
              f.sleepT = 10;
              /* 网枪罩网/麻醉渐变（第23/24条）：netT 让绘制层先撑大网罩再收紧扑腾，
               * sleepT 倒计时条画在鱼头顶；两者都只是麻醉/罩网状态的视觉层。 */
              f.netT = hp.type === 'net' ? 10 : 0;
              f.wakeT = 0;
              deps.ui.toast('鱼昏睡了，靠近活捉！', 'info');
            } else if (f.hp <= 0) {
              captured = !!capture(f, hp.stars || 2);
            }
            f.dead = !captureType && f.hp <= 0 && captured;
            /* 死亡翻肚（第38条）：击杀但未能入账（载重/冰柜满）时在原位留一枚翻肚影
             * 缓漂 1.7s；成功入账的鱼走第50条飞包影，两者互斥避免同鱼双影。 */
            if (!captureType && f.hp <= 0 && !captured) {
              dive.capGhosts.push({ id: f.id, x: f.x, y: f.y, w: f.w, h: f.h, t: 0, dur: 1.7, kind: 'corpse', ox: f.x, oy: f.y });
            }
            if (hp.pierce > 0) hp.pierce--; else hp.dead = true;
          }
          if (hp.dead) break;
        }
      }
      if (terrainHitNow && !hp.dead && hitPf) {
        hp.y = hitPf.ty;
        if (hp.splash) { splashDamage(hp.x, hp.y, hp.dmg == null ? 1 : hp.dmg, hp.stars || 1); hp.dead = true; }
        else { dive.sparkFx.push({ x: hp.x, y: hp.y, a: Math.atan2(hp.vy, hp.vx), t: 0 }); burst(hp.x, hp.y, '#ffb347', 5); hp.dead = true; }
      }
      /* 榴弹打空（飞出世界/超时）也要在最后位置炸开，否则玩家对着空水域开火
       * 白白浪费冷却；普通发射物到期只是消失。 */
      if (hp.x < 0 || hp.x > WORLD_W || hp.y < 0 || hp.y > WORLD_H || hp.t > 1.4) {
        /* 叉命中石头火花（第30条）：发射物在海底/世界边界/水面附近耗尽时迸火花并留回弹线影；
         * 开阔水域超时不给火花，避免无材质依据的误报。 */
        const nearPf = reefAt(hp.x, hp.y + 46);
        if (!hp.splash && !hp.dead && ((nearPf && hp.y > nearPf.ty - 46) || hp.x < 36 || hp.x > WORLD_W - 36 || hp.y < SURFACE_Y + 12)) {
          dive.sparkFx.push({ x: hp.x, y: hp.y, a: Math.atan2(hp.vy, hp.vx), t: 0 });
          burst(hp.x, hp.y, '#ffb347', 5);
        }
        if (hp.splash && !hp.dead) splashDamage(hp.x, hp.y, hp.dmg == null ? 1 : hp.dmg, hp.stars || 1);
        hp.dead = true;
      }
    }
    dive.harpoons = dive.harpoons.filter(h => !h.dead);
    dive.fishes = dive.fishes.filter(f => !f.dead);
  }

  function updateDiscoveries(dt: number) {
    for (const c of dive.chests) {
      c.t += dt;
      if (c.openT != null) c.openT += dt;
      if (!c.opened && Math.hypot(dive.player.x - c.x, dive.player.y - c.y) < 70) openChest(c);
    }

    if (dive.mode === 'normal' && !dive.finished) {
      collectSpread();
      discover();
    }
  }

  return { fireHarpoon, capture, updateHits, updateDiscoveries };
}

export type DivingFishing = ReturnType<typeof createDivingFishing>;
