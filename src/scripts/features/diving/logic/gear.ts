import type { GameState } from '../../../support/types.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { FishEntity } from '../contracts.ts';
import { TOOL_KEYS } from '../model/config.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { CameraSession } from '../model/session.ts';
import type { DivingFishing } from './catch.ts';
import type { DivingEffects } from './effects.ts';

export function createDivingGear(
  dive: CameraSession,
  deps: Pick<GamePorts, 'data' | 'sfx' | 'ui'>,
  queries: DivingQueries,
  fishing: Pick<DivingFishing, 'capture'>,
  { burst }: Pick<DivingEffects, 'burst'>,
) {
  const { toolName, toolUnlocked, toolLockHint, dampK } = queries;
  const { capture } = fishing;

  /** 切换工具：已激活就收回，没解锁就提示。 */
  function toggleTool(name: string): void {
    if (dive.finished || !dive.player) return;
    if (TOOL_KEYS.indexOf(name) < 0) return;
    dive.toolPressed = false;
    dive.keys.Space = false;
    if (dive.activeTool === name) {
      dive.activeTool = null;
      if (dive.player.anim) dive.player.anim.toolT = 0.52;   // 工具切换收拔动画起点（第28条）
      deps.ui.toast('收回' + toolName(name), 'info');
      return;
    }
    if (!toolUnlocked(name)) {
        deps.ui.toast(toolName(name) + '尚未解锁：' + toolLockHint(name), 'bad');
      return;
    }
    dive.activeTool = name;
    if (dive.player.anim) dive.player.anim.toolT = 0.52;   // 新工具弹出：绘制层在此期间绕腰旋转收拔
    dive.photoT = 0; dive.photoTarget = null;
    if (name === 'drone') { dive.dronePos.x = dive.player.x; dive.dronePos.y = dive.player.y - 40; dive.dronePos.t = 0; }
    deps.ui.toast(toolName(name) + ' 已启用', 'good');
  }

  /**
   * updateTools — 每帧推进工具状态。
   *
   * 无人机：跟随玩家移动，左键射出捕获网把命中的鱼直接记三星活捉；
   *         无人机不消耗氧气，但收回后鱼叉冷却照常。
   * 拍照：C 键进取景模式，镜头对准鱼时取景框变绿，按空格拍下来进 S.photos。
   */
  function updateTools(dt: number): void {
    if (dive.activeTool === 'drone') {
      dive.dronePos.t += dt;
      // 无人机悬停在玩家斜上方，缓慢跟随
      dive.dronePos.x += (dive.player.x + 60 - dive.dronePos.x) * dampK(dt, 3);
      dive.dronePos.y += (dive.player.y - 70 - dive.dronePos.y) * dampK(dt, 3);
      /* 无人机尾迹（第25条）：螺旋桨下不断漏出小气泡，工具在场就有来路。 */
      if (dive.effect() < dt * (dive.droneFxT > 0 ? 22 : 9)) {
        dive.bubbles.push({ x: dive.dronePos.x + (dive.effect() - 0.5) * 22, y: dive.dronePos.y + 8, r: 1.4 + dive.effect() * 2, vy: 30 + dive.effect() * 24, life: 1.65, seed: dive.effect() * 6.28 });
      }
      if ((dive.toolPressed || dive.keys.Space) && dive.dronePos.t > 0.4) {
        dive.toolPressed = false;
        dive.dronePos.t = 0;
        droneCapture();
      }
    } else if (dive.activeTool === 'camera') {
      dive.photoT += dt;
      /* 先判定演示拍摄点：点位在 220px 内时优先锁定点位而不是鱼，
       * 这样取景框变绿确实意味着能拍到计入集齐奖励的目标。 */
      dive.photoSpotTarget = null;
      dive.photoTarget = null;
      const spots = (deps.data && Array.isArray(deps.data.demoPhotoSpots)) ? deps.data.demoPhotoSpots : [];
      let spotBest = 220;
      for (const sp of spots) {
        const d = Math.hypot(sp.x - dive.player.x, sp.y - dive.player.y);
        if (d < spotBest) { spotBest = d; dive.photoSpotTarget = sp; }
      }
      if (!dive.photoSpotTarget) {
        // 找镜头附近最近的鱼当取景目标
        let best = 220;
        for (const f of dive.fishes) {
          if (f.isMinion) continue;
          const dx = f.x - dive.player.x, dy = f.y - dive.player.y;
          const d = Math.hypot(dx, dy);
          if (d < best) { best = d; dive.photoTarget = f; }
        }
      }
      if ((dive.toolPressed || dive.keys.Space) && dive.photoT > 0.3) { dive.photoT = 0; dive.toolPressed = false; takePhoto(); }
    }
  }

  /** 无人机捕获：命中的鱼直接算三星活捉，进冰柜与图鉴。 */
  function droneCapture(): void {
    let hit: FishEntity | null = null;
    for (const f of dive.fishes) {
      if (f.isBoss || f.dead) continue;
      const dx = f.x - dive.dronePos.x, dy = f.y - dive.dronePos.y;
      if (Math.hypot(dx, dy) < 70) { hit = f; break; }
    }
    if (!hit) {
      deps.ui.toast('无人机空网', 'info');
      return;
    }
    /* 捕获失败（载重/冰柜已满）时鱼仍留在场上，让玩家看到它被放走，
     * 而不是无人机先把鱼删掉再假装放生。 */
    dive.capGhostKind = 'drone';
    if (!capture(hit, 3)) { dive.capGhostKind = 'bag'; return; }
    dive.fishes = dive.fishes.filter(f => f !== hit);
    burst(dive.dronePos.x, dive.dronePos.y, '#7ce495', 14);
    /* 无人机卷吸上浮（第25条）：capture 已记账，这里把捕获影标记为 drone 型，
     * 绘制层让影子缩小旋转着升向水面（无人机从上方卷走目标的来路）；droneFxT
     * 期间 updateTools 持续在机身下漏气泡尾迹。 */
    dive.droneFxT = 0.9;
    deps.sfx.play('catch');
  }

  /** 拍照：先记演示拍摄点，再记鱼类照片。
   * 鱼类照片写成 {fishId, day, count} 对象：新档从此有明确形状，
   * 旧档的数字形状在 normalizePhotoEntry 里兼容读取，照片册不会把次数误显示为星级。 */
  function normalizePhotoEntry(v: GameState['photos'][string]): { fishId: string | null; day: number; count: number } {
    if (v && typeof v === 'object') {
      return { fishId: v.fishId || null, day: Math.round(Number(v.day) || 0), count: Math.max(1, Math.round(Number(v.count) || 1)) };
    }
    const n = Math.round(Number(v) || 0);
    return { fishId: null, day: 0, count: Math.max(0, n) };
  }

  function takePhoto(): void {
    /* 演示拍摄点优先入账到独立字段，避免污染鱼类照片册的计数口径。 */
    if (dive.photoSpotTarget) {
      if (!dive.save.demoPhotos || typeof dive.save.demoPhotos !== 'object') dive.save.demoPhotos = {};
      const prev = dive.save.demoPhotos[dive.photoSpotTarget.id];
      const prevCount = prev && typeof prev === 'object' && 'count' in prev ? Math.round(Number(prev.count) || 0) : Math.round(Number(prev) || 0);
      const firstSpot = !prev;
      dive.save.demoPhotos[dive.photoSpotTarget.id] = { day: dive.save.day || 1, count: prevCount + 1 };
      burst(dive.player.x, dive.player.y, '#ffcf5c', 12);
      /* 拍照仪式（第26条）：闪光 + 右下角相纸预览，绘制在 drawToolOverlay。 */
      dive.photoFlashT = 0.45; dive.photoPreview = { id: null, t: 1.65 };
      deps.sfx.play('ding');
        deps.ui.toast(firstSpot ? '演示拍摄点入册：' + dive.photoSpotTarget.name : '又拍了演示拍摄点：' + dive.photoSpotTarget.name, firstSpot ? 'good' : 'info');
      return;
    }
    if (!dive.photoTarget) {
      deps.ui.toast('取景框里没有鱼', 'info');
      return;
    }
    const id = dive.photoTarget.id;
    if (!dive.survey.portraits.includes(id)) dive.survey.portraits.push(id);
    if (!dive.save.photos) dive.save.photos = {};
    const prevEntry = normalizePhotoEntry(dive.save.photos[id]);
    const first = !dive.save.photos[id];
    dive.save.photos[id] = { fishId: id, day: dive.save.day || 1, count: prevEntry.count + 1 };
    burst(dive.player.x, dive.player.y, '#ffcf5c', 12);
    /* 拍照仪式（第26条）：闪光 + 相纸预览（相纸上印被拍鱼的小影）。 */
    dive.photoFlashT = 0.45; dive.photoPreview = { id, t: 1.65 };
    deps.sfx.play('ding');
    const fname = (deps.data.fish[id]) ? deps.data.fish[id].name : id;
      deps.ui.toast(first ? '新照片入册：' + fname : '又拍了' + fname, first ? 'good' : 'info');
  }

  return { toggleTool, updateTools };
}

export type DivingGear = ReturnType<typeof createDivingGear>;
