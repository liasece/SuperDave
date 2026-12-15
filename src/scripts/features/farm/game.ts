import { advanceFarmDay, farmDayMessage } from './day.ts';
import type { KeyInput } from '../../support/input.ts';
import type { GamePorts } from '../../support/ports.ts';
import type { FarmStartOpts, FarmGame } from './contracts.ts';
import { createFarmActions } from './logic/actions.ts';
import { createFarmGrowth } from './logic/growth.ts';
import {
  W,
  PLOT_COUNT,
  WALK_TOP,
  WALK_BOTTOM,
  MOVE_SPEED,
  PLAYER_START,
  BED3D_W,
  BED3D_BOTTOM,
  LAND_U_MAX,
  LAND_V_MAX,
} from './model/config.ts';
import { createFarmLayout } from './model/layout.ts';
import { createFarmQueries } from './model/queries.ts';
import { freshSession, createFarmSession } from './model/session.ts';

export function createFarmGame(deps: Pick<GamePorts, 'data' | 'getState' | 'save' | 'sfx' | 'ui'>) {
  const farm = createFarmSession();
  const queries = createFarmQueries(deps);
  const growth = createFarmGrowth(farm, deps, queries);
  const layout = createFarmLayout(farm, queries);
  const actions = createFarmActions(farm, deps, queries, growth, layout);
  const { clamp, num, inRect } = queries;
  const { worldW, nearTarget, landIso, plotCenterX, depthScale, buildLayout } = layout;
  const { ensureState, resolveS, harvest, persist } = growth;

  // 只有浏览器兼容入口需要在这里保存。正常休息由运行端连同日期一起保存。
  const advanceDay: FarmGame['advanceDay'] = (state, options) => {
    const current = state ?? resolveS();
    if (!current) {
      if (!options?.quiet) deps.ui.toast('没有存档，无法推进农场', 'bad');
      return { hatched: 0, bred: 0, grown: 0, matured: 0, eggsBacklog: 0, day: 0 };
    }
    const previousDay = current.farm?.lastAdvanceDay;
    const summary = advanceFarmDay(current, deps.data);
    if (previousDay !== current.day) persist(current);
    const message = farmDayMessage(summary);
    if (!options?.quiet && message) deps.ui.toast(message, 'info');
    return summary;
  };
  const { buyEgg, placeEgg, plantSeed, doAction } = actions;

  /* 打开/关闭管理面板：打开时把 sel 指向该目标，面板动作的作用对象
   * 与玩家点的是同一个池塘/地块；关闭只清标志，不改任何存档。 */
  function openPanelFor(idx: number) {
    if (idx < 0) return;
    if (farm.mode === 'fish') farm.sel.fish = idx;
    else farm.sel.kelp = idx;
    farm.panelOpen = true;
    farm.picker = null;
  }

  function closePanel() {
    farm.panelOpen = false;
    farm.picker = null;
  }

  function switchMode() {
    if (farm.mode === 'land') return; // land 院落单场，不互翻（#475：切换钮只在鱼场/海藻间）
    farm.mode = farm.mode === 'fish' ? 'kelp' : 'fish';
    farm.picker = null;
    farm.panelOpen = false;
    /* 切模式不重置位置以外的会话状态：玩家留在原地，镜头按新世界宽钳回，
     * 避免站在宽世界右段切到另一世界后被瞬间甩到镜头外。状态本身
     * （ponds/plots 同在 S.farm 里）完全保留，鱼塘与地块互不擦除。 */
    if (farm.player) {
      farm.player.x = clamp(farm.player.x, 60, worldW() - 60);
      farm.camera.x = clamp(Math.round(farm.player.x - W / 2), 0, Math.max(0, worldW() - W));
    }
    farm.nearIdx = farm.player ? nearTarget() : -1;
  }

  function start(opts?: FarmStartOpts) {
    const o = opts || {};
    farm.save = ensureState(o.S ?? deps.getState());
    farm.mode = o.mode === 'kelp' ? 'kelp' : o.mode === 'land' ? 'land' : 'fish';
    farm.landU = 1.2;
    farm.landV = 6.2;
    farm.sel = { fish: 0, kelp: 0 };
    farm.picker = null;
    farm.finished = false;
    farm.result = null;
    farm.elapsed = 0;
    farm.lastHarvest = null;
    farm.session = freshSession();
    farm.fx = [];
    farm.flyers = [];
    farm.feedPulse = { pond: -1, age: 99 };
    /* 可步行会话状态：玩家落在入口处（背对第一口塘），镜头与按键归零。 */
    farm.player = { x: PLAYER_START.x, y: PLAYER_START.y, vx: 0, vy: 0, facing: 1, walk: 0, animT: 0 };
    farm.camera = { x: 0 };
    farm.keys = {};

    farm.panelOpen = false;
    farm.nearIdx = -1;
  }

  function update(dt: number) {
    if (farm.finished) return;
    const step = clamp(num(dt, 0), 0, 0.1);
    farm.elapsed += step;

    /* ---- 可步行移动（与 hubscene 同手感）：目标速度由按键方向决定，
     * 实际速度每帧向目标 lerp（起步有前倾加速、松键滑行衰减），
     * 位移由平滑速度积分，峰值仍为 MOVE_SPEED；纵向速度打 0.55 折
     * （与 village/hub 同口径）。面板/选择浮层打开或已离开时目标速度归零、
     * 人物原地收势，场景动画继续，避免画面像卡死。 */
    if (farm.player) {
      const frozen = farm.panelOpen || !!farm.picker;
      let dx = 0,
        dy = 0;
      if (!frozen) {
        if (farm.keys['KeyA'] || farm.keys['ArrowLeft']) dx -= 1;
        if (farm.keys['KeyD'] || farm.keys['ArrowRight']) dx += 1;
        if (farm.keys['KeyW'] || farm.keys['ArrowUp']) dy -= 1;
        if (farm.keys['KeyS'] || farm.keys['ArrowDown']) dy += 1;
      }
      if (farm.player.vx == null) farm.player.vx = 0;
      if (farm.player.vy == null) farm.player.vy = 0;
      const hasInput = dx !== 0 || dy !== 0;
      const len = Math.hypot(dx, dy) || 1;
      const tvx = hasInput ? (dx / len) * MOVE_SPEED : 0;
      const tvy = hasInput ? (dy / len) * MOVE_SPEED * 0.55 : 0;
      const ease = clamp(step * 7, 0, 1);
      farm.player.vx += (tvx - farm.player.vx) * ease;
      farm.player.vy += (tvy - farm.player.vy) * ease;
      if (Math.abs(farm.player.vx) < 1 && !hasInput) farm.player.vx = 0;
      if (Math.abs(farm.player.vy) < 1 && !hasInput) farm.player.vy = 0;
      if (dx < 0) farm.player.facing = -1;
      else if (dx > 0) farm.player.facing = 1;
      const preX = farm.player.x,
        preY = farm.player.y; // 钳位前坐标：钳位后用真实差值推进步态
      if (farm.mode === 'land') {
        /* land 准等距：按键方向先转到 (u,v) 再积分栅格坐标（#477 无伪缩放）。 */
        const du = (dx - dy) * 0.9,
          dv = (dx + dy) * 0.9;
        const preLU = farm.landU,
          preLV = farm.landV;
        farm.landU = clamp(farm.landU + du * step * 1.6, 0, LAND_U_MAX);
        farm.landV = clamp(farm.landV + dv * step * 1.6, 0, LAND_V_MAX);
        const isoNow = landIso(farm.landU, farm.landV);
        farm.player.x = isoNow.x;
        farm.player.y = isoNow.y;
        const dReal = Math.hypot(farm.landU - preLU, farm.landV - preLV) * 55;
        if (dReal > 0) {
          farm.player.walk += dReal * (0.5 / 85);
          farm.player.animT += step;
        }
        farm.camera.x = 0;
      } else {
        farm.player.x = clamp(farm.player.x + farm.player.vx * step, 60, worldW() - 60);
        farm.player.y = clamp(farm.player.y + farm.player.vy * step, WALK_TOP, WALK_BOTTOM);
        /* 海藻床禁区：床面占 y=400..590 与行走带 520..590 重叠，未禁时玩家会踩进
         * 土床压住作物。床 x 范围内、脚线在床前沿 590 以北（站进床面）时按最小
         * 穿透边推出，与鲛人村房屋禁区同口径；交互点在床正前方，推出后恰在前沿。 */
        if (farm.mode === 'kelp') {
          for (let bi = 0; bi < PLOT_COUNT; bi++) {
            const bcx = plotCenterX(bi);
            const bl = bcx - BED3D_W / 2;
            const br = bcx + BED3D_W / 2;
            if (farm.player.x >= bl && farm.player.x <= br && farm.player.y < BED3D_BOTTOM) {
              const dS = BED3D_BOTTOM - farm.player.y;
              const dW = farm.player.x - bl;
              const dE = br - farm.player.x;
              const dN = farm.player.y - WALK_TOP;
              const mn = Math.min(dS, dW, dE, dN);
              if (mn === dS) farm.player.y = BED3D_BOTTOM;
              else if (mn === dN) farm.player.y = WALK_TOP;
              else if (mn === dW) farm.player.x = bl - 1;
              else farm.player.x = br + 1;
            }
          }
        }
        /* 步态按钳位后真实位移派生（与 hubscene/village 同口径）：贴墙推挤时钳位后
         * 差值为零，步态不推进，不再用速度占比原地踏步。新标定为 0.5s 一轮（两步），
         * 画面高 160、景深 1 时每轮前进 85px，故每像素相位为 0.5/85，再除以
         * depthScale(player.y) 把前景大步幅折回角色尺寸；纵向只计 35%，因为侧面步态
         * 读横移节奏，纵向主要是远近变化。animT 仍只在真正移动过的帧累进 step。 */
        const dxReal = farm.player.x - preX;
        const dyReal = farm.player.y - preY;
        const phaseDist = Math.hypot(dxReal, dyReal * 0.35);
        if (phaseDist > 0) {
          farm.player.walk += phaseDist * (0.5 / (85 * depthScale(farm.player.y)));
          farm.player.animT += step;
        }
        if (farm.mode !== 'land') farm.camera.x = clamp(Math.round(farm.player.x - W / 2), 0, Math.max(0, worldW() - W));
      }
      // 起步阈值高于停步阈值，避免玩家在低速时反复切换姿态。
      const speed = Math.hypot(farm.player.vx, farm.player.vy);
      farm.player.moving = speed > (farm.player.moving ? 4 : 12);
      if (!farm.panelOpen && !farm.picker) farm.nearIdx = nearTarget();
    }

    /* #83-#87 粒子推进：粒子坐标是世界坐标（见 fxBurst 调用点），
     * 重力/浮力由粒子自带的 grav 决定，过期即清，
     * 保证池塘气泡、地块光尘不会在场景切换后残留或无限累积。 */
    for (let i = farm.fx.length - 1; i >= 0; i--) {
      const p = farm.fx[i];
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vy += (p.grav || 0) * step;
      p.life -= step;
      if (p.life <= 0) farm.fx.splice(i, 1);
    }
    if (farm.fx.length > 240) farm.fx.splice(0, farm.fx.length - 240);
    for (let i = farm.flyers.length - 1; i >= 0; i--) {
      const f = farm.flyers[i];
      f.age += step;
      if (f.age >= f.life) farm.flyers.splice(i, 1);
    }
    farm.feedPulse.age += step;
  }

  function stop() {
    if (farm.finished) return;
    farm.finished = true;

    farm.result = { mode: farm.mode, day: 0, cashGain: farm.session.cashGain, crops: farm.session.crops, exited: true };
  }

  /* 浏览器传入的是屏幕坐标。点击按遮挡顺序逐层命中。
   * 1) 选择浮层优先（它是最上层，点外关闭）；
   * 2) 顶栏按钮（屏幕坐标）；
   * 3) 管理面板行（屏幕坐标，面板打开时生效）；
   * 4) 世界目标：把 x 减 camera.x 换成世界坐标再比水箱/床面矩形，
   *    命中即把 sel 指向该目标并打开面板（与按 E 开面板完全同一入口）。
   * 面板打开时世界目标点击被面板底衬挡住，不做穿透开面板。 */
  function onClick(x: number, y: number) {
    const s = resolveS() || farm.save;
    if (!s) {
      deps.ui.toast('没有存档', 'bad');
      return;
    }
    const L = buildLayout();

    // 选择浮层优先
    if (L.picker) {
      const P = L.picker;
      if (inRect(P.close, x, y)) {
        farm.picker = null;
        return;
      }
      for (const row of P.rows) {
        if (row.buy && inRect(row.buy, x, y)) {
          buyEgg(row.data, s);
          return;
        }
        if (row.place && inRect(row.place, x, y)) {
          if (row.data.kind === 'egg') placeEgg(row.data, s);
          else plantSeed(row.data, s);
          return;
        }
      }
      // 点浮层外关闭
      if (!inRect(P.rect, x, y)) {
        farm.picker = null;
        return;
      }
      return;
    }

    // 顶部按钮（屏幕坐标）
    if (inRect(L.switchMode, x, y)) {
      switchMode();
      return;
    }
    if (inRect(L.harvestAll, x, y)) {
      harvest(s);
      return;
    }
    if (inRect(L.back, x, y)) {
      stop();
      return;
    }

    // 管理面板行（屏幕坐标；只有面板在时 L.actions 才有内容）
    if (L.panel) {
      if (inRect(L.panel.close, x, y)) {
        closePanel();
        return;
      }
      for (const b of L.panel.rows) {
        if (inRect(b, x, y) && !b.disabled) {
          doAction(b.id, s);
          return;
        }
      }
      return;
    }

    // 世界目标（屏幕 x 换世界 x 后命中）：点中水箱/土床就开对应面板
    const wx = x + farm.camera.x;
    for (const card of L.cards) {
      if (inRect(card, wx, y)) {
        openPanelFor(card.i);
        return;
      }
    }
  }

  function onKey(e: KeyInput) {
    if (!e) return;
    if (farm.finished) return;
    const code = e.code || e.key || '';
    if (!code) return;
    farm.keys[code] = true;
    if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Space') {
      e.preventDefault?.();
    }

    const s = resolveS() || farm.save;
    if (!s) return;

    if (farm.picker) {
      if (code === 'Escape' || code === 'KeyE') {
        farm.picker = null;
        return;
      }
      return;
    }
    if (farm.panelOpen) {
      if (code === 'Escape' || code === 'KeyE') {
        closePanel();
        return;
      }
      if (code === 'Tab') {
        switchMode();
        e.preventDefault?.();
        return;
      }
      if (code === 'KeyH') {
        harvest(s);
        return;
      }
      return;
    }

    if (code === 'KeyE') {
      const idx = farm.nearIdx >= 0 ? farm.nearIdx : nearTarget();
      if (idx >= 0) {
        openPanelFor(idx);
        return;
      }
      deps.ui.toast(farm.mode === 'fish' ? '走到池塘跟前再按 E' : '走到地块跟前再按 E', 'info');
      return;
    }
    if (code === 'Escape') {
      stop();
      return;
    }
    if (code === 'KeyH') {
      harvest(s);
      return;
    }
    if (code === 'Tab') {
      switchMode();
      e.preventDefault?.();
      return;
    }
    // 数字键选目标（仅设 sel，不开面板；靠近按 E 或点击开面板）
    if (/^Digit[1-9]$/.test(code)) {
      const n = parseInt(code.slice(5), 10) - 1;
      if (farm.mode === 'fish') {
        if (n < 6) farm.sel.fish = n;
      } else {
        if (n < PLOT_COUNT) farm.sel.kelp = n;
      }
      return;
    }
  }

  function onKeyUp(e: KeyInput) {
    if (e && e.code) farm.keys[e.code] = false;
  }

  const api = {
    start,
    update,
    onKeyUp,
    onMove(x: number, y: number) {
      farm.mouse.x = x;
      farm.mouse.y = y;
    },
    releaseInput() {
      farm.keys = {};
    },
    onKey,
    onClick,
    stop,
    advanceDay,
    harvest,
    get finished() {
      return farm.finished;
    },
    get result() {
      return farm.result;
    },
    get hudData() {
      const s = resolveS();
      if (!s) return null;
      return { mode: farm.mode, day: num(s.day, 1), cash: num(s.cash, 0) };
    },
  } satisfies FarmGame;

  return { api, farm, queries, layout };
}
