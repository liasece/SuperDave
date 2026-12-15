import { clamp, num } from '../../../support/values.ts';
import { arcadeUnlocked, hasDrone as droneUnlocked, isDone, trustOf } from '../../../progression/unlocks.ts';
import { BUILDINGS, WALK_BOTTOM, WALK_TOP, type BuildingDef } from '../../../data/hub.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { GameState } from '../../../support/types.ts';
import type { PanelRow } from '../contracts.ts';
import { INTERACT_RANGE, PANEL_RECT, ROW_H } from './config.ts';
import type { HubSession } from './session.ts';

export function createHubQueries(hub: HubSession, deps: Pick<GamePorts, 'data'>) {
  function fmt(n: unknown) {
    return Math.round(Number(n) || 0).toLocaleString('zh-CN');
  }

  function dataTable() {
    if (deps.data) return deps.data;
    return {} as typeof deps.data;
  }

  function nearSpot(): BuildingDef | null {
    if (!hub.player) return null;
    let best: BuildingDef | null = null;
    let bestD = Infinity;
    for (const b of BUILDINGS) {
      const d = Math.hypot(b.x - hub.player.x, (b.y - hub.player.y) * 0.7);
      if (d <= INTERACT_RANGE && d < bestD) {
        best = b;
        bestD = d;
      }
    }
    return best;
  }

  function buildingFrame(b: BuildingDef) {
    /* 回落色块按入口自身 x 画（模型路径 drawHubPiece 也用 b.x）：两个 dock 入口
     * 共用同一布局键，旧版按 lay.x 画会让两个码头都叠在 370、3622 处留空。 */
    return { x: b.x - 94, w: 188 };
  }

  function depthScale(y: number) {
    const raw = (y - WALK_TOP) / Math.max(1, WALK_BOTTOM - WALK_TOP);
    return 0.86 + clamp(raw, 0, 1) * 0.22;
  }

  function completedChaptersOf(st: GameState | null): number[] {
    return st && st.story && Array.isArray(st.story.completedChapters) ? st.story.completedChapters.slice() : [];
  }

  function chapterOf(st: GameState | null) {
    return Math.max(0, Math.round(num(st && st.story ? st.story.chapter : 0, 0)));
  }

  function hasDrone(st: GameState | null) {
    return droneUnlocked(st, deps.data);
  }

  function questsTotal(_st: GameState | null) {
    const d = dataTable();
    return Array.isArray(d.quests) ? d.quests.length : 0;
  }

  function questsDone(st: GameState | null) {
    const d = dataTable();
    if (!st || !Array.isArray(d.quests)) return 0;
    return d.quests.filter(function (q) {
      return q && q.id && isDone(st, q.id);
    }).length;
  }

  function panelVisibleRows() {
    const P = PANEL_RECT;
    const avail = P.y + P.h - 30 - (P.y + 96 + hub.panel!.lines.length * 22);
    return Math.max(1, Math.floor(avail / ROW_H));
  }

  function maxPanelScroll() {
    if (!hub.panel) return 0;
    return Math.max(0, hub.panel.rows.length - panelVisibleRows());
  }

  function rowY(i: number) {
    const startY = PANEL_RECT.y + 96 + hub.panel!.lines.length * 22;
    return startY + (i - hub.panelScroll) * ROW_H;
  }

  function panelRowAt(x: number, y: number): PanelRow | null {
    if (!hub.panel) return null;
    for (let i = hub.panelScroll; i < hub.panel.rows.length && i < hub.panelScroll + panelVisibleRows(); i++) {
      const ry = rowY(i);
      if (x >= PANEL_RECT.x + 26 && x <= PANEL_RECT.x + PANEL_RECT.w - 26 && y >= ry && y <= ry + ROW_H - 8) {
        return hub.panel.rows[i];
      }
    }
    return null;
  }

  return {
    dataTable,
    clamp,
    num,
    fmt,
    isDone,
    trustOf,
    arcadeUnlocked,
    panelRowAt,
    nearSpot,
    depthScale,
    buildingFrame,
    panelVisibleRows,
    maxPanelScroll,
    rowY,
    hasDrone,
    questsDone,
    questsTotal,
    chapterOf,
    completedChaptersOf,
  };
}

export type HubQueries = ReturnType<typeof createHubQueries>;
