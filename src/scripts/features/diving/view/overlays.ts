import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import { W, H } from '../model/config.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';
import { glow } from './reef-view.ts';
import type { DivingSprites } from './sprites.ts';

export function createDivingOverlays(
  dive: SceneView<DivingSession>,
  deps: Pick<DrawingPorts, 'model'>,
  queries: DivingQueries,
  sprites: DivingSprites,
) {
  const { currentAt, clamp } = queries;
  const { drawSprite } = sprites;

  function drawGardens(ctx: CanvasRenderingContext2D): void {
    if (!deps.model || !deps.model.modelFrame) return;
    const swayNow = dive.animT;
    for (const inst of dive.reefField) {
      const dx = Math.round(inst.x - inst.w / 2);
      const dy = Math.round(inst.y - inst.h);
      // 洋流和自身摇摆的总转角不超过 0.041 弧度，再给镜头震动和取整留边。
      const luminous = inst.kind === 'glowalgae' || inst.kind === 'glowcoral' || inst.kind === 'bloom_3';
      const pad = 8 + (luminous ? inst.w * 0.88 : (inst.w + inst.h) * 0.041);
      if (dx + inst.w < dive.camera.x - pad || dx > dive.camera.x + W + pad ||
          dy + inst.h < dive.camera.y - pad || dy > dive.camera.y + H + pad) continue;
      const phase = inst.phase * 3.2 + swayNow * .5;
      let cv: HTMLCanvasElement | null = null;
      const modelKey = 'scene:reef_' + inst.kind;
      try { cv = deps.model.modelFrame(modelKey, inst.w, inst.h, phase); } catch (e) { cv = null; }
      if (!cv) continue;
      ctx.save();
      ctx.fillStyle = '#06193457';
      ctx.beginPath();
      ctx.ellipse(inst.x-inst.w*.08,inst.y-inst.h*.054-2,inst.w*.39,Math.min(6,inst.w*.07),0,0,Math.PI*2);
      ctx.fill();
      if (luminous) {
        glow(ctx,inst.x,inst.y-inst.h*.54,inst.w*.88,inst.kind==='glowcoral'?'#c056ff66':'#21f6ed5e');
      }
      if (inst.kind === 'fan' || inst.kind === 'anemone' || inst.kind === 'tubesponge' || inst.kind === 'kelp' || inst.kind === 'seagrass' || inst.kind === 'broadleaf' || inst.kind === 'tubeworms' || inst.kind === 'glowalgae' || inst.kind === 'glowcoral') {
        // 摇摆系物种才加水流微倾，与模型内摆动叠加成两层律动（幅度 ≤0.03rad 不脱位）
        const tilt = Math.sin(swayNow * 0.7 + inst.seed) * 0.03 + currentAt(inst.y) * 0.0004;
        ctx.translate(Math.round(inst.x), Math.round(inst.y));
        ctx.rotate(tilt);
        ctx.translate(-Math.round(inst.x), -Math.round(inst.y));
      }
      if (inst.depthShade > 0.02 && !luminous) {
        ctx.filter = 'brightness(' + (1 - inst.depthShade * 0.45).toFixed(2) + ') saturate(' + (1 - inst.depthShade * 0.3).toFixed(2) + ')';
      }
      let drewPx = false;
      if (inst.flip) {
        ctx.save();
        ctx.translate(dx + inst.w, dy);
        ctx.scale(-1, 1);
        drewPx = !!(deps.model.drawPixelated && deps.model.drawPixelated(ctx, cv, 0, 0, cv.width, cv.height, 0, 0, inst.w, inst.h));
        if (!drewPx) ctx.drawImage(cv, 0, 0, inst.w, inst.h);
        ctx.restore();
      } else {
        drewPx = !!(deps.model.drawPixelated && deps.model.drawPixelated(ctx, cv, 0, 0, cv.width, cv.height, dx, dy, inst.w, inst.h));
        if (!drewPx) ctx.drawImage(cv, dx, dy, inst.w, inst.h);
      }
      ctx.restore();
    }
  }

  /* drawPhotoFx — 拍照闪光与相纸预览（第26条）：闪光白幕 + 右下角相纸（鱼类小影），由 takePhoto 触发。 */
  /* 时序登记（#382）：闪光白幕在 render 末段、深蓝雾与手电锥之后同帧叠印，
   * 闪光瞬间锥光被白幕盖住属预期（相机快门帧）；锥/雾时序不因此改动，登记待办合帧核对。 */
  function drawPhotoFx(ctx: CanvasRenderingContext2D): void {
    if (dive.photoFlashT > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + (dive.photoFlashT / 0.45 * 0.8).toFixed(2) + ')';
      ctx.fillRect(0, 0, W, H);
    }
    if (dive.photoPreview) {
      const pw = 124, ph = 96, px5 = W - pw - 18, py5 = H - ph - 18;
      ctx.fillStyle = 'rgba(250,248,240,0.95)';
      ctx.fillRect(px5, py5, pw, ph);
      ctx.strokeStyle = 'rgba(20,40,60,0.6)'; ctx.lineWidth = 2;
      ctx.strokeRect(px5, py5, pw, ph);
      if (dive.photoPreview.id) {
        drawSprite(ctx, 'fish:' + dive.photoPreview.id, px5 + pw / 2, py5 + ph / 2 - 4, 88, 54, false, dive.elapsed, 8);
      } else {
        ctx.fillStyle = '#336';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('演示拍摄点', px5 + pw / 2, py5 + ph / 2 + 4);
        ctx.textAlign = 'left';
      }
    }
  }

  /**
   * drawToolOverlay — 画当前工具的视觉反馈。
   *
   * 无人机画一个跟随的方块加连线；拍照模式画取景框，取景到鱼时变绿，
   * 让玩家知道按空格能拍。潜艇只在 HUD 上体现，不额外画东西。
   */
  function drawToolOverlay(ctx: CanvasRenderingContext2D): void {
    if (!dive.player) return;

    if (dive.activeTool === 'drone') {
      const dx = dive.dronePos.x - dive.camera.x, dy = dive.dronePos.y - dive.camera.y;
      ctx.strokeStyle = 'rgba(124,228,149,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(dive.player.x - dive.camera.x, dive.player.y - dive.camera.y);
      ctx.lineTo(dx, dy);
      ctx.stroke();
      // 机臂 + 机身 + 捕获网范围
      ctx.fillStyle = '#3fa9d9';
      ctx.fillRect(dx - 14, dy - 4, 28, 8);
      ctx.fillStyle = '#1b4f72';
      ctx.fillRect(dx - 7, dy - 7, 14, 14);
      ctx.strokeStyle = 'rgba(124,228,149,0.35)';
      ctx.beginPath();
      ctx.arc(dx, dy, 70, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (dive.activeTool === 'camera') {
      const lockedSpot = !!dive.photoSpotTarget;
      const locked = lockedSpot || !!dive.photoTarget;
      /* 取景框收拢（第26条）：进入相机模式最初 0.3s 框体由小放大到位，随后闪光/相纸见 drawPhotoFx。 */
      const conv = 0.82 + 0.18 * clamp(dive.photoT / 0.45, 0, 1);
      const cx = W / 2, cy = H / 2, bw = 300 * conv, bh = 200 * conv;
      ctx.strokeStyle = locked ? '#7ce495' : 'rgba(220,238,247,0.55)';
      ctx.lineWidth = 3;
      // 四角取景框
      const corner = 34;
      ctx.beginPath();
      ctx.moveTo(cx - bw / 2, cy - bh / 2 + corner); ctx.lineTo(cx - bw / 2, cy - bh / 2); ctx.lineTo(cx - bw / 2 + corner, cy - bh / 2);
      ctx.moveTo(cx + bw / 2 - corner, cy - bh / 2); ctx.lineTo(cx + bw / 2, cy - bh / 2); ctx.lineTo(cx + bw / 2, cy - bh / 2 + corner);
      ctx.moveTo(cx + bw / 2, cy + bh / 2 - corner); ctx.lineTo(cx + bw / 2, cy + bh / 2); ctx.lineTo(cx + bw / 2 - corner, cy + bh / 2);
      ctx.moveTo(cx - bw / 2 + corner, cy + bh / 2); ctx.lineTo(cx - bw / 2, cy + bh / 2); ctx.lineTo(cx - bw / 2, cy + bh / 2 - corner);
      ctx.stroke();
      ctx.fillStyle = locked ? '#7ce495' : 'rgba(220,238,247,0.7)';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(lockedSpot ? '空格拍摄演示点位' : (locked ? '空格拍照' : '对准鱼或演示拍摄点…'), cx, cy + bh / 2 + 24);
      ctx.textAlign = 'left';
    }
  }

  return { drawGardens, drawToolOverlay, drawPhotoFx };
}

export type DivingOverlays = ReturnType<typeof createDivingOverlays>;
