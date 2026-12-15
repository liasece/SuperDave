import { createQuestRules } from '../../progression/quests.ts';
import { defaultGameState } from '../../data/default-state.ts';
import type { KeyInput } from '../../support/input.ts';
import type { GamePorts } from '../../support/ports.ts';
import type { GameState } from '../../support/types.ts';
import type { PanelAction, NpcSpot, VillageState, VillageGame } from './contracts.ts';
import { createVillageFeedback } from './logic/feedback.ts';
import { createVillagePanels } from './logic/panels.ts';
import { createVillageQuests } from './logic/quests.ts';
import { createVillageVisit } from './logic/visit.ts';
import {
  W,
  WORLD_W,
  WALK_TOP,
  WALK_BOTTOM,
  PLAYER_START,
  CONFIG,
  NPC_SLOTS,
  ARCADE,
  EXIT,
  FILLER_HOUSES,
  FALLBACK_VILLAGERS,
  LINES,
} from './model/config.ts';
import { createVillageQueries } from './model/queries.ts';
import { createVillageSession } from './model/session.ts';

export function createVillageGame(deps: Pick<GamePorts, 'data' | 'getState' | 'save' | 'sfx' | 'ui'>) {
  const village = createVillageSession();
  const rules = createQuestRules(deps.data);
  const queries = createVillageQueries(village, deps, rules);
  const feedback = createVillageFeedback(village, deps);
  const quests = createVillageQuests(rules, feedback);
  const visit = createVillageVisit(village, quests, queries, feedback);
  const panels = createVillagePanels(village, visit, quests, feedback, queries);
  const { getVillagers, nearSpot, allSpots, num, clamp, depthScale, trustOf, npcById, getQuests, isDone, hasDrone, arcadeUnlocked } =
    queries;
  const { closePanel, finish } = visit;
  const { runAction, openHotspot, openPanel, acceptQuest } = panels;
  const { toast, updateBubbles, updateParticles, seedBubbles, showDialog } = feedback;
  const { ensureState, refreshUnlocks, autoAcceptMain, checkQuest } = quests;

  function buildNpcs() {
    const defs = getVillagers();
    village.npcs = defs.slice(0, NPC_SLOTS.length).map(function (def, i) {
      const slot = NPC_SLOTS[i] || { x: 300 + i * 240, y: 600 };
      const id = def && def.id ? String(def.id) : 'villager' + i;
      return {
        id: id,
        char: def && def.char ? String(def.char) : id,
        kind: 'npc',
        name: (def && def.name) || '村民' + (i + 1),
        role: (def && def.role) || '',
        desc: (def && def.desc) || '',
        x: slot.x,
        y: slot.y,
      } as NpcSpot;
    });
    if (!village.npcs.length) {
      village.npcs = FALLBACK_VILLAGERS.map(function (def, i) {
        const slot = NPC_SLOTS[i] || { x: 300 + i * 240, y: 600 };
        return {
          id: def.id,
          char: def.char || def.id,
          kind: 'npc',
          name: def.name,
          role: def.role || '',
          desc: '',
          x: slot.x,
          y: slot.y,
        } as NpcSpot;
      });
    }
  }

  function numberFromCode(code: string) {
    if (!code) return 0;
    if (code.indexOf('Digit') === 0) return Number(code.slice(5)) || 0;
    if (code.indexOf('Numpad') === 0) return Number(code.slice(6)) || 0;
    return 0;
  }

  function handleKey(e: KeyInput) {
    if (!e) return;
    if (!village.started || village.finished) return;
    const code = e.code || e.key || '';
    if (!code) return;

    village.keys[code] = true;

    if (village.panel) {
      if (code === 'Escape' || code === 'KeyE' || code === 'KeyQ') {
        closePanel();
        return;
      }
      const idx = numberFromCode(code);
      if (idx > 0) {
        const row = village.panel.rows[idx - 1];
        if (row && row.action && !row.disabled) runAction(row.action);
      }
      return;
    }

    if (code === 'KeyE' || code === 'Enter') {
      const spot = nearSpot();
      if (spot) {
        openHotspot(spot);
        return;
      }
      toast('附近没有人，走到 NPC 身边再按 E', 'info');
      return;
    }
    if (code === 'Escape') {
      finish('leave');
      return;
    }
    if (code === 'KeyT') {
      openPanel('quest');
      return;
    }
    if (code === 'KeyH') {
      openPanel('help');
      return;
    }
  }

  function handleClick(x: number, y: number, action?: PanelAction | null) {
    if (!village.started || village.finished) return;

    village.mouse.x = x;
    village.mouse.y = y;
    if (action) {
      runAction(action);
      return;
    }
    if (village.panel) return;

    const spot = hotspotAtScreen(x, y);
    if (spot) {
      openHotspot(spot);
      return;
    }
  }

  function hotspotAtScreen(sx: number, sy: number): NpcSpot | null {
    const wx = sx + village.camera.x;
    let best: NpcSpot | null = null;
    let bestD = Infinity;
    for (const spot of allSpots()) {
      const d = Math.hypot(spot.x - wx, spot.y - sy);
      if (d < 70 && d < bestD) {
        best = spot;
        bestD = d;
      }
    }
    return best;
  }

  /* 建筑正面禁区：房屋 x 范围内、脚线在正面线以北（y<front）视为站进屋内，
   * 按最小穿透边推出（向南回到正面、向侧边回到屋侧、向北回到行走带后沿）。
   * 排序层（drawWorldSortedVillage）负责「深处被遮挡」的视觉，这里负责「人
   * 根本站不进去」——没有禁区时玩家会整段消失在屋墙后面。范围与绘制同源：
   * 居民小屋 FILLER_HOUSES、NPC 小屋（中心=npc.x）、游戏厅、村口门。 */
  function pushOutOfVillageBuildings(x: number, y: number): { x: number; y: number } {
    const rects: Array<{ l: number; r: number; front: number }> = [];
    for (const f of FILLER_HOUSES) {
      const w = Math.round(f.h * f.aspect);
      rects.push({ l: f.x - w / 2, r: f.x + w / 2, front: f.baseY });
    }
    for (const npc of village.npcs) {
      const hutH = npc.id === 'elder' ? 215 : 208;
      const hutAspect = npc.id === 'elder' ? 0.98 : 1.18;
      const w = Math.round(hutH * hutAspect);
      rects.push({ l: npc.x - w / 2, r: npc.x + w / 2, front: npc.y + 4 });
    }
    rects.push({ l: ARCADE.x - 126, r: ARCADE.x + 126, front: ARCADE.y + 4 });
    rects.push({ l: EXIT.x - 100, r: EXIT.x + 100, front: EXIT.y + 6 });
    for (const rc of rects) {
      if (x >= rc.l && x <= rc.r && y < rc.front) {
        const dSouth = rc.front - y;
        const dWest = x - rc.l;
        const dEast = rc.r - x;
        const dNorth = y - WALK_TOP;
        const m = Math.min(dSouth, dWest, dEast, dNorth);
        if (m === dSouth) y = rc.front;
        else if (m === dNorth) y = WALK_TOP;
        else if (m === dWest) x = rc.l - 1;
        else x = rc.r + 1;
      }
    }
    return { x, y };
  }

  function update(dt: number) {
    if (!village.started || village.finished) return;
    const step = Math.min(0.05, Math.max(0, num(dt, 0)));
    village.t += step;

    /* 面板打开时冻结移动，但场景动画继续，避免画面像卡死 */
    if (village.player) village.player.moving = false; // 每帧先清零；本帧真有位移（或被墙钳住）时在下面重新置真
    if (!village.panel && village.player) {
      let dx = 0;
      let dy = 0;
      if (village.keys['ArrowLeft'] || village.keys['KeyA']) dx -= 1;
      if (village.keys['ArrowRight'] || village.keys['KeyD']) dx += 1;
      if (village.keys['ArrowUp'] || village.keys['KeyW']) dy -= 1;
      if (village.keys['ArrowDown'] || village.keys['KeyS']) dy += 1;
      if (dx || dy) {
        const len = Math.hypot(dx, dy) || 1;
        village.player._px = village.player.x;
        village.player._py = village.player.y;
        village.player.x = clamp(village.player.x + (dx / len) * CONFIG.moveSpeed * step, 40, WORLD_W - 60);
        village.player.y = clamp(village.player.y + (dy / len) * CONFIG.moveSpeed * 0.55 * step, WALK_TOP, WALK_BOTTOM);
        const pushed = pushOutOfVillageBuildings(village.player.x, village.player.y);
        village.player.x = pushed.x;
        village.player.y = pushed.y;
        if (dx) village.player.facing = dx > 0 ? 1 : -1;
        /* 步态按钳位后真实位移派生（与 moving 同源、与 hubscene/farm 同口径）：
         * 新标定为 0.5s 一轮（两步），画面高 160、景深 1 时每轮前进 85px，故每像素
         * 相位为 0.5/85，再除以 depthScale(player.y) 把前景大步幅折回角色尺寸
         * （depthScale 是同工厂闭包内的函数声明，后部定义也可直接调用，无作用域问题）；
         * 纵向只计 35%，因为侧面步态读横移节奏，纵向主要是远近变化。 */
        const dxReal = village.player.x - village.player._px;
        const dyReal = village.player.y - village.player._py;
        const movedDist = Math.hypot(dxReal, dyReal);
        const phaseDist = Math.hypot(dxReal, dyReal * 0.35);
        village.player.walk += phaseDist * (0.5 / (85 * depthScale(village.player.y)));
        /* 移动判定用实际位移而非按键状态：按住方向键抵墙（钳位后位移为 0）时
         * 人仍在原地，继续播 walkSea 会当场踏步；位移归零即停步、切回 standSea。
         * 这里保留 movedDist>0.001 判定、不做迟滞：本场景没有起停惯性速度，
         * 停步跳变由戴夫绘制的 transition 交叉淡化处理，不再叠加迟滞。 */
        village.player.moving = movedDist > 0.001;
      }
    }

    if (village.player) {
      village.camera.x = clamp(village.player.x - W * 0.45, 0, Math.max(0, WORLD_W - W));
    }

    updateBubbles(step);
    updateParticles(step);

    /* #79 光柱计时与 #78 面板逐字计时：面板打开时移动冻结，但这两条动画
     * 必须独立于移动继续走，所以放在冻结分支之外、始终推进。 */
    village.panelTypeT += step;
    if (village.questBeam) {
      village.questBeam.age += step;
      village.questBeam.life -= step;
      if (village.questBeam.life <= 0) village.questBeam = null;
    }
    if (village.dialogBubble && village.t > village.dialogBubble.expires) village.dialogBubble = null;

    if (village.banner) {
      village.banner.life -= step;
      if (village.banner.age != null) village.banner.age += step;
      if (village.banner.life <= 0) village.banner = null;
    }
    for (const m of village.messages) m.life -= step;
    village.messages = village.messages.filter(function (m) {
      return m.life > 0;
    });
  }

  function start(opts?: { S?: GameState | null }) {
    /* 允许重复 start：先清掉上一局残留的监听与面板 */

    closePanel();

    village.save = ensureState(opts?.S ?? deps.getState()) || defaultGameState(deps.data.meta.startDebt);
    village.started = true;
    village.finished = false;
    village.result = null;
    village.panel = null;
    village.keys = {};

    village.t = 0;
    village.mouse = { x: -1, y: -1 };
    village.banner = null;
    village.questBeam = null;
    village.dialogBubble = null;
    village.panelTypeT = 0;
    village.messages = [];
    village.particles = [];
    village.visitCompleted = [];

    village.player = {
      x: PLAYER_START.x,
      y: PLAYER_START.y,
      facing: 1,
      walk: 0,
      moving: false,
      _px: PLAYER_START.x,
      _py: PLAYER_START.y,
    };
    village.camera = { x: 0 };
    /* 相机首帧就位，避免第一帧从最左端跳一下 */
    village.camera.x = clamp(village.player.x - W * 0.45, 0, Math.max(0, WORLD_W - W));

    buildNpcs();
    seedBubbles();

    const cur = village.save as VillageState;
    const wasUnlocked = !!(cur.village && cur.village.unlocked);
    refreshUnlocks(cur);
    autoAcceptMain(cur);
    checkQuest(cur, {});
    if (!wasUnlocked && cur.village.unlocked) {
      toast('信任度达到 ' + CONFIG.villageUnlockTrust + '，鲛人村正式对你开放', 'good');
    }

    if (!village.welcomed.has(cur) && trustOf(cur) === 0) {
      village.welcomed.add(cur);
      const elder = npcById('elder');
      showDialog(LINES.welcome(elder ? elder.name : '村长'));
    }
  }

  function stop() {
    if (!village.finished && village.started) {
      finish('stop');
      return;
    }
    closePanel();

    village.started = false;
    village.keys = {};
  }

  const api = {
    start: start,
    update: update,
    onKeyUp(e: KeyInput) {
      village.keys[e.code] = false;
    },
    onMove(x: number, y: number) {
      village.mouse.x = x;
      village.mouse.y = y;
    },
    releaseInput() {
      village.keys = {};
    },
    onKey: handleKey,
    onClick: handleClick,

    get finished() {
      return village.finished;
    },
    get result() {
      return village.result;
    },

    /* HUD 快照：主控 / UI2 需要时读取；无存档时返回全零而不是 null，
     * 调用方无需再判空。 */
    get hudData() {
      const st = village.save;
      const quests = getQuests();
      const spot = village.started ? nearSpot() : null;
      return {
        trust: trustOf(st),
        trustMax: CONFIG.trustBarMax,
        trustNext: CONFIG.villageUnlockTrust,
        unlocked: !!(st && st.village && st.village.unlocked),
        questsTotal: quests.length,
        questsDone: quests.filter(function (q) {
          return q && q.id && isDone(st, q.id);
        }).length,
        cash: st ? num(st.cash, 0) : 0,
        day: st ? num(st.day, 1) : 1,
        chapter: st && st.story ? Math.max(0, Math.round(num(st.story.chapter, 0))) : 0,
        completedChapters: st && st.story && Array.isArray(st.story.completedChapters) ? st.story.completedChapters.slice() : [],
        drone: st ? hasDrone(st) : false,
        arcade: arcadeUnlocked(st),
        near: spot ? spot.id : null,
        panel: village.panel ? village.panel.type : null,
        finished: village.finished,
      };
    },

    checkQuest: (state, ctx) => checkQuest(state ?? village.save, ctx),

    acceptQuest(stIn: GameState | null | undefined, id: string) {
      acceptQuest(id, stIn || village.save);
    },

    /* 交叉模块只读查询：潜水 HUD / 主控判断无人机是否可用 */
    hasDrone: function (st?: GameState | null) {
      return hasDrone((st || village.save) as VillageState | null);
    },

    /* 调试/验收快照：自动化脚本据此确认面板、NPC 与移动状态 */
    get debugState() {
      return {
        started: village.started,
        finished: village.finished,
        trust: trustOf(village.save),
        unlocked: !!(village.save && village.save.village && village.save.village.unlocked),
        panel: village.panel ? village.panel.type : null,
        near: village.started && nearSpot() ? nearSpot()!.id : null,
        player: village.player ? { x: Math.round(village.player.x), y: Math.round(village.player.y) } : null,
        npcs: village.npcs.map(function (n) {
          return { id: n.id, name: n.name, x: n.x };
        }),
        visitCompleted: village.visitCompleted.map(function (q) {
          return q.id;
        }),
      };
    },

    stop: stop,
  } satisfies VillageGame;

  return { api, village, queries };
}
