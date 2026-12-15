/**
 * 存档序列化（S v2）— 由旧 src/js/save.js 迁入，行为逐条对齐。
 *
 * 只做三件事：给默认状态、序列化、反序列化。版本号写死在状态里，
 * 之后若改 S 结构（加字段/改语义），version 递增并由主控的 migrate()
 * 把旧档逐字段补齐后写回新键；只有结构不兼容且无法迁移时才作废旧档，
 * 避免半新半旧的存档把玩法逻辑搞出未知分支。
 *
 * v2 在 v1 基础上新增：phase（一天三段）、carryWeight/carryCap（载重）、
 * carry（装载箱升级线）、weapons/equippedWeapon、amulets、materials、
 * fishEggs、farm（养鱼场 + 海藻农场）、village、quests、miniGames、
 * photos；codex 升级为 { fishId: {count, bestStars} }。
 * 菜单域追加可选 restaurant 切片（员工/美味度历史/Cooksta/料理火/好评/菜单池，
 * 见 RestaurantSlice），不递增 version，旧档缺省由 ensureRestaurantSlice 补齐。
 */
import type { GameState } from '../support/types.ts';
import { defaultGameState } from '../data/default-state.ts';

export interface SaveApi {
  KEY: string;
  LEGACY_KEYS: string[];
  defaultState(): GameState;
  load(): GameState | null;
  save(S: GameState): void;
  loadPixelSize(): number | undefined;
  savePixelSize(size: number): void;
  reset(): void;
}

/** 默认债务读 DATA.meta.startDebt，但本层不 import 数据表（避免环依赖），
 *  由组合根注入债务常量，与旧版「运行期读 DATA」等价。 */
export interface SaveDeps {
  startDebt: number;
}

const PIXEL_KEY = 'dave_demo_pixel_size';

export function createSave(deps: SaveDeps): SaveApi {
  return {
    KEY: 'dave_demo_save_v2',

    defaultState(): GameState {
      return defaultGameState(deps.startDebt);
    },

    /** 认得的旧版键：读到旧档后 load 返回它，由主控的 migrate() 升级成 v2 再写回 KEY。 */
    LEGACY_KEYS: ['dave_demo_save_v1'],

    load(): GameState | null {
      try {
        const raw = localStorage.getItem(this.KEY);
        if (!raw) {
          // 新版本首次启动：旧键里可能还有 v1 存档，按迁移处理而不是当成无档。
          for (const key of this.LEGACY_KEYS) {
            const legacy = localStorage.getItem(key);
            if (legacy) return JSON.parse(legacy) as GameState;
          }
          return null;
        }
        const s = JSON.parse(raw) as GameState;
        if (!s || typeof s.day !== 'number' || !s.upgrades) return null;
        const size = this.loadPixelSize();
        if (size !== undefined) s.settings = { ...(s.settings ?? { sound: false }), pixelSize: size };
        return s;
      } catch {
        return null;
      }
    },

    save(S: GameState): void {
      try {
        localStorage.setItem(this.KEY, JSON.stringify(S));
      } catch {
        /* 隐私模式等场景写入失败不影响游玩 */
      }
    },

    // 显示偏好独立于游戏进度。旧档仍可以从 settings 恢复，修改显示不触碰任何一局的存档。
    loadPixelSize() {
      try {
        const size = Number(localStorage.getItem(PIXEL_KEY));
        return Number.isFinite(size) && size !== 0 ? size : undefined;
      } catch {
        return undefined;
      }
    },

    savePixelSize(size) {
      try {
        localStorage.setItem(PIXEL_KEY, String(size));
      } catch {
        // 存储不可用时仍允许本次游玩使用该设置。
      }
    },

    reset(): void {
      try {
        localStorage.removeItem(this.KEY);
        localStorage.removeItem(PIXEL_KEY);
        // 旧键也一起清：否则删档后 load() 又从 v1 旧档读回来，玩家删不掉档。
        for (const key of this.LEGACY_KEYS) localStorage.removeItem(key);
      } catch {
        /* 忽略 */
      }
    },
  };
}
