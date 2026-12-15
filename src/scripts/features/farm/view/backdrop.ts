import type { SceneView } from '../../../support/ports.ts';
import { W, H, WALK_TOP, WALK_BOTTOM, SKY_CLOUDS, CLOUD_PUFFS } from '../model/config.ts';
import type { FarmLayout } from '../model/layout.ts';
import type { FarmSession } from '../model/session.ts';
import type { FarmBrushes } from './brushes.ts';
import { farmBay, farmPath } from './coast-farm.ts';

export function createFarmBackdrop(
  farm: SceneView<FarmSession>,
  brushes: FarmBrushes,
  layout: FarmLayout,
) {
  const {
    modelFrameOrNull,
    drawModelRect,
    drawTiledBackdropModel,
    modelAnchorPx,
    drawText,
    fillRound,
    strokeRound,
  } = brushes;
  const { worldW } = layout;

  // 行走区按世界坐标移动。裁掉横向留白时保留原有纵向比例，让路面和脚底保持对齐。
  function drawWorldGroundModel(ctx: CanvasRenderingContext2D): boolean {
    const key = farm.mode === 'fish' ? 'scene:farm_ground' : 'scene:farm_ground_kelp';
    return drawTiledBackdropModel(ctx, key, H - 361, 361, 1, 1413, 361);
  }

  function drawPuffCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
    ctx.fillStyle = 'rgba(178,206,228,0.5)';
    for (const [dx, dy, r] of CLOUD_PUFFS) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + (dy + 7) * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [dx, dy, r] of CLOUD_PUFFS) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawWorldBackdrop(ctx: CanvasRenderingContext2D) {
    const cx = farm.camera.x;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, farm.mode === 'kelp' ? '#8a83bd' : '#369ed1');
    g.addColorStop(.28, farm.mode === 'kelp' ? '#ffc17c' : '#baf3df');
    g.addColorStop(.45, '#fff2be');
    g.addColorStop(0.68, '#c9b98a');
    g.addColorStop(1, '#8a7a52');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 40, 0, W + 80, H);

    /* 单向飘云：画在所有远景之前，云底会被山脊盖住，符合远近层次 */
    const cloudTile = W + 420;
    for (const [phase, cy, cs, spd] of SKY_CLOUDS) {
      const sx = (((phase - farm.elapsed * spd - cx * 0.65) % cloudTile) + cloudTile) % cloudTile - 210;
      drawPuffCloud(ctx, cx + sx, cy, cs);
    }

    /* 远山与栅栏优先使用独立带状模型。远山按 0.6 倍视差平铺，栅栏按
     * 0.2 倍视差平铺；任一份模型不可用时，下面保留原来的画布剪影。 */
    const hillsDrawn = drawTiledBackdropModel(ctx, 'scene:farm_hills', 201, 145, 0.6, 1413, 145);
    if (!hillsDrawn) {
      ctx.save();
      ctx.fillStyle = 'rgba(70,100,95,0.55)';
      ctx.beginPath();
      ctx.moveTo(cx - 40, 330);
      for (let x = -40; x <= W + 40; x += 80) {
        const wx = x + cx * 0.6;
        const peak = 300 - ((Math.floor(wx / 80) % 3) * 18) - ((x % 160) < 80 ? 0 : 14);
        ctx.lineTo(cx + x, peak);
        ctx.lineTo(cx + x + 40, 318);
      }
      ctx.lineTo(cx + W + 40, 360);
      ctx.lineTo(cx - 40, 360);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    farmBay(ctx, cx, farm.elapsed, farm.mode === 'kelp');
    const fenceDrawn = drawTiledBackdropModel(ctx, 'scene:farm_fence', 320, 40, 0.2, 1413, 40);
    if (!fenceDrawn) {
      ctx.save();
      ctx.fillStyle = 'rgba(90,70,45,0.75)';
      ctx.fillRect(cx - 40, 344, W + 80, 10);
      for (let x = Math.floor((cx - 40) / 46) * 46; x < cx + W + 40; x += 46) {
        ctx.fillRect(x + cx * 0.2 % 46, 330, 7, 26);
      }
      ctx.restore();
    }

    drawSceneSign(ctx);

    /* 路面与草坪优先使用独立模型，并按整个世界宽度平铺。模型不可用时
     * 保留原来的纯色带和周期短划，所以 WebGL 不可用时画面仍能完整显示。 */
    if (!drawWorldGroundModel(ctx)) {
      ctx.fillStyle = '#6d8a52';
      ctx.fillRect(-40, 470, worldW() + 80, H - 470);
      ctx.fillStyle = '#9a8a68';
      ctx.fillRect(-40, WALK_TOP - 6, worldW() + 80, WALK_BOTTOM - WALK_TOP + 26);
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      for (let x = 0; x < worldW(); x += 96) ctx.fillRect(x, WALK_TOP + 26, 72, 10);
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(-40, WALK_BOTTOM + 14, worldW() + 80, 4);
      for (let x = 40; x < worldW(); x += 137) {
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        ctx.fillRect(x, WALK_TOP - 4, 26, 5);
      }
    }

    /* 浮尘：世界坐标低频粒子，位置由 elapsed 确定性滚动，不写状态 */
    farmPath(ctx, cx, farm.elapsed, farm.mode === 'kelp');
    ctx.fillStyle = 'rgba(255,244,200,0.35)';
    for (let i = 0; i < 26; i++) {
      const px = ((i * 173 + farm.elapsed * 8 * (1 + (i % 3))) % Math.max(1, worldW())); // 连续滚动（平均速度不变），原 floor 量化成 1–3px 的 8Hz 阶跃
      const py = 120 + ((i * 97) % 380);
      ctx.beginPath();
      ctx.arc(px, py + Math.sin(farm.elapsed * 0.7 + i) * 6, 1.6 + (i % 3) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSceneSign(ctx: CanvasRenderingContext2D) {
    /* 场景木牌（模型 scene:farm_sign，模型 1.9×2.0、原点包围盒中心）：
     * 牌面中心由模型锚点 signBoard 给出（建模文件导出、规格透传），经
     * 渲染层按实际取景换算到画布像素后叠字。取景会留边距，所以绝不
     * 能把模型坐标分数直接乘画布尺寸——那正是此前文字偏上牌顶的根因。
     * 世界摆法与旧 2D 牌同位：牌宽取 156px（模型宽 1.9 单位），高按同宽
     * 等比 164px；柱脚落在行走带外不挡路，鱼场牌左移到入口空地避开
     * 第一口塘左缘（cx=300，左缘 140）。取不到模型帧或锚点时回落手绘。 */
    const label = farm.mode === 'fish' ? '养鱼场' : '海藻田';
    const x = farm.mode === 'fish' ? 96 : 150;
    const cv = modelFrameOrNull('scene:farm_sign', 156, 164);
    if (cv) {
      const w = 156, h = 164;
      const left = x - w / 2, bottom = farm.mode === 'fish' ? 470 : 500;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      drawModelRect(ctx, cv, left, bottom - h, w, h);
      const locked = modelAnchorPx('scene:farm_sign', w, h, 'signBoard');
      const anchor = locked || { cx: w / 2, cy: h * 0.285 };
      drawText(ctx, label, left + anchor.cx, bottom - h + anchor.cy, 24, '#5d4326', 'center');
      ctx.restore();
      return;
    }
    const postTop = 330, postBot = farm.mode === 'fish' ? 470 : 500;
    ctx.fillStyle = '#6b4e33';
    ctx.fillRect(x - 6, postTop, 12, postBot - postTop);
    ctx.fillStyle = '#7d5c3d';
    fillRound(ctx, x - 78, postTop - 8, 156, 52, 8, '#7d5c3d');
    strokeRound(ctx, x - 78, postTop - 8, 156, 52, 8, '#54402a', 3);
    drawText(ctx, label, x, postTop + 20, 24, '#ffe9b8', 'center');
    ctx.fillStyle = '#3d2c1c';
    ctx.beginPath(); ctx.arc(x - 62, postTop + 8, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + 62, postTop + 8, 3, 0, Math.PI * 2); ctx.fill();
  }

  return { drawWorldBackdrop };
}

export type FarmBackdrop = ReturnType<typeof createFarmBackdrop>;
