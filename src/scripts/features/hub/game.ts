import { randomSequence } from '../../support/random.ts';
import type { KeyInput, WheelInput } from '../../support/input.ts';
import { BUILDINGS, W, WALK_BOTTOM, WALK_TOP, WORLD_W, type BuildingDef } from '../../data/hub.ts';
import type { GamePorts } from '../../support/ports.ts';
import type { GameState } from '../../support/types.ts';
import { performTransaction } from './logic/transactions.ts';
import type { PanelAction, HubNavigation, HudData, DebugPanel, HubGame } from './contracts.ts';
import { createHubPanels } from './logic/panels.ts';
import { PLAYER_START, MOVE_SPEED, PANEL_RECT } from './model/config.ts';
import { createHubQueries } from './model/queries.ts';
import { createHubSession } from './model/session.ts';

export function createHubGame(
  deps: Pick<GamePorts, 'data' | 'getState' | 'sfx' | 'ui' | 'save'>,
  onAction: (action: HubNavigation) => void,
) {
  const noise = randomSequence(12);
  const hub = createHubSession();
  const queries = createHubQueries(hub, deps);
  const panels = createHubPanels(hub, deps, queries);
  const { buildPanel } = panels;
  const {
    clamp,
    panelRowAt,
    nearSpot,
    depthScale,
    maxPanelScroll,
    panelVisibleRows,
    num,
    trustOf,
    hasDrone,
    arcadeUnlocked,
    questsDone,
    questsTotal,
    chapterOf,
    completedChaptersOf,
    rowY,
  } = queries;

  function openPanelFor(spot: BuildingDef) {
    if (!spot) return;
    if (spot.id === 'sleep') {
      if (hub.save?.phase !== 'night') {
        deps.ui.toast('今天还没有打烊。去寿司店结清当晚的收支后再回来休息。', 'info');
        return;
      }
      if (hub.sleepPending > 0) return;
      hub.sleepT = 0.0001;
      hub.sleepPending = 0.85;
      deps.sfx.play('menu');
      return;
    }
    if (spot.goto) {
      hub.result = { goto: spot.goto, gotoId: spot.id };
      hub.finished = true;
      deps.sfx.play('menu');
      return;
    }
    if (spot.panel) {
      const next = buildPanel(spot.panel);
      if (next) {
        hub.panel = next;
        hub.panelScroll = 0;
        deps.sfx.play('menu');
      }
    }
  }

  function closePanel() {
    hub.panel = null;
    hub.panelScroll = 0;
  }

  function choose(action: PanelAction) {
    const panel = hub.panel;
    if (!panel || hub.finished || hub.sleepPending > 0) return;
    deps.sfx.play('menu');
    if (action.a === 'sleep') {
      hub.sleepPending = 0.85;
      hub.sleepT = 0.01;
      return;
    }
    switch (action.a) {
      case 'accept':
      case 'claim':
      case 'opencodex':
      case 'openAlbum':
      case 'diveCamera':
      case 'play':
        onAction(action);
        break;
      default:
        if (hub.save) performTransaction(hub.save, action, deps);
    }
    // 结算可能同步切换场景。只刷新发起本次操作、并且仍在显示的面板。
    if (hub.panel === panel && !hub.finished) hub.panel = buildPanel(panel.type);
  }

  function start(opts?: { S?: GameState | null }) {
    closePanel();

    hub.save = opts?.S ?? deps.getState();
    hub.started = true;
    hub.finished = false;
    hub.result = null;
    hub.t = 0;
    hub.keys = {};

    hub.sleepPending = 0;
    hub.sleepT = 0;
    hub.hover = { x: -1, y: -1 };
    hub.particles = [];
    hub.bubbles = [];
    for (let i = 0; i < 26; i++) {
      hub.bubbles.push({
        x: noise() * WORLD_W,
        y: 200 + noise() * 420,
        r: 1.5 + noise() * 3.5,
        vy: 14 + noise() * 30,
        phase: noise() * Math.PI * 2,
      });
    }
    hub.player = { x: PLAYER_START.x, y: PLAYER_START.y, vx: 0, vy: 0, facing: 1, moving: false, speed: 0, walkT: 0 };
    hub.camera = { x: clamp(hub.player.x - W / 2, 0, Math.max(0, WORLD_W - W)), y: 0 };
  }

  function stop() {
    hub.finished = true;
    hub.started = false;

    closePanel();
    hub.keys = {};
  }

  function onClick(x: number, y: number) {
    if (hub.finished) return;
    if (hub.panel) {
      const P = PANEL_RECT;
      const hit = panelRowAt(x, y);
      if (hit) {
        if (!hit.disabled && hit.action) choose(hit.action);
        return;
      }
      if (x < P.x || x > P.x + P.w || y < P.y || y > P.y + P.h) closePanel();
      return;
    }
    const spot = nearSpot();
    if (!spot) return;
    const d = Math.hypot(x - (spot.x - hub.camera.x), y - (spot.y - hub.camera.y - 60));
    if (d < 170) openPanelFor(spot);
  }

  function update(dt: number) {
    if (hub.finished || !hub.player) return;
    hub.t += dt;
    if (hub.sleepT > 0) hub.sleepT += dt; // 未入睡时不计时，避免进场头几秒误显 Z 字
    if (hub.sleepPending > 0) {
      hub.sleepPending -= dt;
      if (hub.sleepPending <= 0) {
        hub.sleepPending = 0;
        hub.result = { goto: 'sleep', gotoId: 'sleep' };
        hub.finished = true;
        return;
      }
    }
    /* #80 启停惯性：目标速度由按键方向决定，实际速度每帧向目标 lerp。
     * 起步有前倾加速、松键滑行；位移由平滑速度积分，峰值仍为 MOVE_SPEED，
     * 不改变可行走带、交互半径与存档。面板打开时目标速度归零、人物原地收势。 */
    if (!hub.panel && hub.sleepPending <= 0) {
      let dx = 0,
        dy = 0;
      if (hub.keys['KeyA'] || hub.keys['ArrowLeft']) dx -= 1;
      if (hub.keys['KeyD'] || hub.keys['ArrowRight']) dx += 1;
      if (hub.keys['KeyW'] || hub.keys['ArrowUp']) dy -= 1;
      if (hub.keys['KeyS'] || hub.keys['ArrowDown']) dy += 1;
      if (hub.player.vx == null) hub.player.vx = 0;
      if (hub.player.vy == null) hub.player.vy = 0;
      const hasInput = dx !== 0 || dy !== 0;
      const len = Math.hypot(dx, dy) || 1;
      const tvx = hasInput ? (dx / len) * MOVE_SPEED : 0;
      const tvy = hasInput ? (dy / len) * MOVE_SPEED * 0.55 : 0;
      const ease = clamp(dt * 7, 0, 1);
      hub.player.vx += (tvx - hub.player.vx) * ease;
      hub.player.vy += (tvy - hub.player.vy) * ease;
      if (Math.abs(hub.player.vx) < 1 && !hasInput) hub.player.vx = 0;
      if (Math.abs(hub.player.vy) < 1 && !hasInput) hub.player.vy = 0;
      const spd = Math.hypot(hub.player.vx, hub.player.vy);
      hub.player.speed = spd;
      /* moving 迟滞：已移动时降到 4 以下才停步，未移动时需超过 12 才起步；
       * 读上一帧 player.moving 即可，无需新增字段，避免起停临界抖动。 */
      hub.player.moving = hub.player.moving ? spd > 4 : spd > 12;
      if (dx < 0) hub.player.facing = -1;
      else if (dx > 0) hub.player.facing = 1;
      const preX = hub.player.x,
        preY = hub.player.y;
      hub.player.x = clamp(hub.player.x + hub.player.vx * dt, 60, WORLD_W - 60);
      hub.player.y = clamp(hub.player.y + hub.player.vy * dt, WALK_TOP, WALK_BOTTOM);
      /* 步态时钟按钳位后真实位移派生（与 farm/village 同口径）：新标定为 0.5s 一轮
       * （两步），画面高 160、景深 1 时每轮前进 85px，故每像素相位为 0.5/85，
       * 再除以 depthScale(y) 把前景大步幅折回角色尺寸；纵向只计 35%，因为侧面步态
       * 读的是横移节奏，纵向移动在画面里主要是远近变化。抵墙钳位后差值为零，不原地 march。 */
      if (hub.player.walkT == null) hub.player.walkT = 0;
      const dxReal = hub.player.x - preX;
      const dyReal = hub.player.y - preY;
      const phaseDist = Math.hypot(dxReal, dyReal * 0.35);
      hub.player.walkT += phaseDist * (0.5 / (85 * depthScale(hub.player.y)));
    } else {
      hub.player.vx = 0;
      hub.player.vy = 0;
      hub.player.speed = 0;
      hub.player.moving = false;
    }
    hub.camera.x = clamp(Math.round(hub.player.x - W / 2), 0, Math.max(0, WORLD_W - W));

    /* 气泡与粒子推进：气泡上浮后在世界顶部重生，粒子自然衰减 */
    for (const b of hub.bubbles) {
      b.y -= b.vy * dt;
      b.x += Math.sin(hub.t * 0.8 + b.phase) * 6 * dt;
      if (b.y < 180) {
        b.y = WALK_BOTTOM + noise() * 40;
        b.x = noise() * WORLD_W;
      }
    }
    for (let i = hub.particles.length - 1; i >= 0; i--) {
      const p = hub.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt;
      if (p.life <= 0) hub.particles.splice(i, 1);
    }
  }

  function onKey(e: KeyInput) {
    if (!e || hub.finished) return;
    const code = e.code || e.key || '';
    if (!code) return;
    hub.keys[code] = true;
    if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' || code === 'Space') {
      e.preventDefault?.();
    }

    if (hub.panel) {
      if (code === 'Escape' || code === 'KeyE' || code === 'KeyQ') {
        closePanel();
        deps.sfx.play('menu');
        return;
      }
      if (code === 'ArrowDown' || code === 'KeyS') {
        hub.panelScroll = clamp(hub.panelScroll + 1, 0, maxPanelScroll());
        return;
      }
      if (code === 'ArrowUp' || code === 'KeyW') {
        hub.panelScroll = clamp(hub.panelScroll - 1, 0, maxPanelScroll());
        return;
      }
      if (code === 'PageDown') {
        hub.panelScroll = clamp(hub.panelScroll + panelVisibleRows(), 0, maxPanelScroll());
        return;
      }
      if (code === 'PageUp') {
        hub.panelScroll = clamp(hub.panelScroll - panelVisibleRows(), 0, maxPanelScroll());
        return;
      }
      const idx = code.indexOf('Digit') === 0 ? Number(code.slice(5)) : code.indexOf('Numpad') === 0 ? Number(code.slice(6)) : 0;
      if (idx > 0) {
        const row = hub.panel.rows[hub.panelScroll + idx - 1];
        if (row?.action && !row.disabled) choose(row.action);
      }
      return;
    }

    if (code === 'KeyE' || code === 'Enter') {
      const spot = nearSpot();
      if (spot) openPanelFor(spot);
      return;
    }
    if (code === 'KeyQ' || code === 'Escape') {
      stop();
    }
  }

  function onKeyUp(e: KeyInput) {
    if (e && e.code) hub.keys[e.code] = false;
  }

  function onWheelEvt(e: WheelInput) {
    if (!hub.panel) return;
    e.preventDefault?.();
    const d = e.deltaY > 0 ? 1 : -1;
    hub.panelScroll = clamp(hub.panelScroll + d, 0, maxPanelScroll());
  }

  function hudData(): HudData | null {
    const st = hub.save;
    if (!st) return null;
    const spot = hub.started && !hub.finished ? nearSpot() : null;
    return {
      mode: 'hub',
      day: num(st.day, 1),
      cash: num(st.cash, 0),
      debt: num(st.debt, 0),
      phase: String(st.phase || 'morning'),
      trust: trustOf(st),
      trustMax: 10,
      unlocked: !!(st.village && st.village.unlocked),
      drone: hasDrone(st),
      near: spot ? spot.id : null,
      panel: hub.panel ? hub.panel.type : null,
      arcade: arcadeUnlocked(st),
      questsDone: questsDone(st),
      questsTotal: questsTotal(st),
      chapter: chapterOf(st),
      completedChapters: completedChaptersOf(st),
      goto: hub.result && hub.result.goto ? String(hub.result.goto) : null,
    };
  }

  function openPanelById(id: string): boolean {
    if (!id || !hub.started || hub.finished) return false;
    const want = id === 'photos' ? 'camera' : id;
    const spot =
      BUILDINGS.find(function (b) {
        return b.id === want;
      }) ||
      BUILDINGS.find(function (b) {
        return b.panel === want;
      });
    if (!spot) return false;
    openPanelFor(spot);
    return true;
  }

  const api = {
    start: start,
    update: update,
    onKeyUp,
    onMove(x: number, y: number) {
      hub.hover.x = x;
      hub.hover.y = y;
    },
    releaseInput() {
      hub.keys = {};
    },
    onWheel: onWheelEvt,
    onKey: onKey,
    onClick: onClick,
    stop: stop,
    hudData: hudData,
    openPanelById: openPanelById,

    get finished() {
      return hub.finished;
    },
    get result() {
      return hub.result;
    },
    /* 验收调试出口：只读暴露当前面板的行表，测试按 action 类型找行，
     * 不必猜画布几何。正式玩法不读它。 */
    get panelOpen() {
      return !!hub.panel;
    },
    get debugPanel() {
      if (!hub.panel) return null;
      return {
        type: hub.panel.type || null,
        scroll: hub.panelScroll,
        rows: hub.panel.rows.map((r) => ({ label: r.label, action: r.action || null, disabled: !!r.disabled })),
        visible: hub.panel.rows.reduce((acc: DebugPanel['visible'], r, i) => {
          if (i >= hub.panelScroll && i < hub.panelScroll + panelVisibleRows())
            acc.push({ i, label: r.label, action: r.action || null, disabled: !!r.disabled, y: rowY(i) + 24 });
          return acc;
        }, []),
      } as DebugPanel;
    },
  } satisfies HubGame;

  return { api, hub, queries };
}
