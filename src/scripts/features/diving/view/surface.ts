import { SURFACE_Y } from '../../../data/reef.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import type { BossEntity } from '../contracts.ts';
import { W, H, SPAWN_X, SURFACE_CLOUDS, SURFACE_CLOUD_PUFFS } from '../model/config.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';
import { glow } from './reef-view.ts';
import type { DivingSprites } from './sprites.ts';

export function createDivingSurface(
  dive: SceneView<DivingSession>,
  deps: Pick<DrawingPorts, 'model'>,
  queries: DivingQueries,
  sprites: DivingSprites,
) {
  const { clamp } = queries;
  const { roundRect } = sprites;

  /* 水面波浪：双频叠加的正弦剖面。drawSurface 的水面带填充、水线高光与
   * 焦散三处共用同一剖面（同相位），避免边缘各画各的错位；幅度合计约 ±9px，
   * 不改 SURFACE_Y 水力学钳位（氧气回复线仍按 player.y 判定，与视觉波浪无关）。 */
  function surfaceWaveY(x: number): number {
    return SURFACE_Y + Math.sin(x * 0.02 + dive.elapsed * 1.2) * 5 + Math.sin(x * 0.008 - dive.elapsed * 0.7) * 4;
  }

  function drawPuffCloud(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
    ctx.fillStyle = 'rgba(178,206,228,0.5)';
    for (const [dx, dy, r] of SURFACE_CLOUD_PUFFS) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + (dy + 7) * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (const [dx, dy, r] of SURFACE_CLOUD_PUFFS) {
      ctx.beginPath(); ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  /* 海洋雪分层（#381 相关，演示校准）：threshold=0.7 为分界——near=true（玩家前画）取 layer<0.7 近层，
   * near=false（世界前画）取 layer>=0.7 远层；数值无原作据，仅为景深可读（远雪大而稀、近雪小而密的错位由层值决定）。 */
  function drawSnowLayer(ctx: CanvasRenderingContext2D, threshold: number, near: boolean): void {
    for (const sn of dive.snow) {
      if (near ? sn.layer < threshold : sn.layer >= threshold) continue;
      if (sn.y < SURFACE_Y || sn.x < dive.camera.x - 20 || sn.x > dive.camera.x + W + 20 || sn.y < dive.camera.y - 20 || sn.y > dive.camera.y + H + 20) continue;
      ctx.fillStyle = 'rgba(240,250,255,' + (0.16 + sn.layer * 0.3).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(sn.x, sn.y, sn.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  /* 水面波浪带：从 drawSurface 拆出，画在玩家之后。戴夫出入水时波浪线压过其
   * 身体，水下与水面上部分的读法才成立（旧版整段水面都在玩家之前）。 */
  function drawSurfaceWave(ctx: CanvasRenderingContext2D): void {
    // 水面波浪面：上缘沿双频波浪剖面、高光线贴上缘，下方 46px 渐变罩住所描的浪面，
    // 使水面成为有起伏的实体而非一条平直线（剖面与焦散同源，见 surfaceWaveY）。
    {
      ctx.beginPath();
      for (let x = dive.camera.x; x <= dive.camera.x + W; x += 8) {
        const y = surfaceWaveY(x);
        if (x === dive.camera.x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.lineTo(dive.camera.x + W, SURFACE_Y + 46);
      ctx.lineTo(dive.camera.x, SURFACE_Y + 46);
      ctx.closePath();
      const wg = ctx.createLinearGradient(0, SURFACE_Y - 10, 0, SURFACE_Y + 46);
      wg.addColorStop(0, 'rgba(210,245,255,0.5)');
      wg.addColorStop(0.35, 'rgba(140,220,245,0.22)');
      wg.addColorStop(1, 'rgba(90,180,220,0)');
      ctx.fillStyle = wg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = dive.camera.x; x <= dive.camera.x + W; x += 8) {
        const y = surfaceWaveY(x);
        if (x === dive.camera.x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  function drawSurface(ctx: CanvasRenderingContext2D): void {
    // 水面上方的天空与船
    const skyTop = dive.camera.y;
    if (skyTop < SURFACE_Y) {
      const g = ctx.createLinearGradient(0, skyTop, 0, SURFACE_Y);
      g.addColorStop(0, '#57bff2');
      g.addColorStop(1, '#ffefd0');
      ctx.fillStyle = g;
      ctx.fillRect(dive.camera.x, skyTop, W, SURFACE_Y - skyTop);
      ctx.save();
      ctx.beginPath();
      ctx.rect(dive.camera.x, skyTop, W, SURFACE_Y - skyTop);
      ctx.clip();
      glow(ctx,dive.camera.x+995,49,202,'#fff6c9da');
      ctx.fillStyle = 'rgba(255,240,180,0.9)';
      ctx.beginPath();
      ctx.arc(dive.camera.x + 995, 49, 29, 0, Math.PI * 2);
      ctx.fill();
      // 远处的岛屿只占地平线上一小条，给水面和船提供比例参照。
      for (let n=0;n<2;n++) {
        ctx.fillStyle=n?'#347d97a8':'#64aabc99';
        ctx.beginPath();
        ctx.moveTo(dive.camera.x,SURFACE_Y);
        for (let px=0;px<=W;px+=4) {
          const a=px+dive.camera.x*(.08+n*.11)+n*130;
          const h=Math.max(0,Math.cos(a*.011)*22+Math.sin(a*.031)*9+Math.sin(a*.071)*3+7);
          ctx.lineTo(dive.camera.x+px,SURFACE_Y-4-h);
        }
        ctx.lineTo(dive.camera.x+W,SURFACE_Y);ctx.fill();
      }
      const cloudTile = W + 360;
      for (const [phase, above, cs, spd] of SURFACE_CLOUDS) {
        const sx = (((phase - dive.elapsed * spd - dive.camera.x * 0.5) % cloudTile) + cloudTile) % cloudTile - 180;
        drawPuffCloud(ctx, dive.camera.x + sx, SURFACE_Y - above, cs);
      }
      ctx.restore();
    }
    /* 船锚在出生点 SPAWN_X（地图水平中心）：入场相机 = SPAWN_X - W/2，所以船和角色
     * 都落在画面正中。船仍是世界物体，玩家向左右游开时会随相机平移出画，不是屏幕贴图。
     * 只画运行时模型帧，取不到帧时跳过船体只留水面倒影与锚链线条。 */
    let boatCv: HTMLCanvasElement | null = null;
    if (deps.model && deps.model.modelFrame && dive.camera.y < SURFACE_Y + 24 &&
        Math.abs(SPAWN_X - dive.camera.x - W / 2) <= W / 2 + 115) {
      try { boatCv = deps.model.modelFrame('scene:boat', 200, 130, dive.elapsed); } catch (e) { boatCv = null; }
    }
    // 取景留白与龙骨都在水线以下，船体自身的起伏由模型动画负责。
    const bx = SPAWN_X, by = SURFACE_Y - 43;
    if (boatCv) {
      /* 源图 400x260 以 260x170（0.65 倍）非整数绘制船身会有细线；
       * 改为 200x130（0.5 倍）并取整落点，代价是小一号，但像素干净整齐。
       * 0.65→0.5 的视觉差异在水面船上不明显（船在画面上沿，本就是背景）。 */
      ctx.imageSmoothingEnabled = false;
      /* 船体水面摇曳（第60条）：船身绕吃水线小幅滚转（相位错开既有 bob），
       * 下方画模糊倒影椭圆与一截摆动锚链；船图多帧切片绘制口径保持不变。 */
      const boatRot = Math.sin(dive.elapsed * 2.5 + 0.6) * 0.045; // 与上方升沉同角频率、相位错开 0.6
      ctx.save();
      ctx.translate(bx, by + 52);
      ctx.rotate(boatRot);
      ctx.translate(-bx, -(by + 52));
      const drewBoatPx = !!(deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, boatCv, 0, 0, boatCv.width, boatCv.height, Math.round(bx - 100), Math.round(by - 65), 200, 130));
      if (!drewBoatPx) ctx.drawImage(boatCv, Math.round(bx - 100), Math.round(by - 65), 200, 130);
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(20,60,90,0.22)';
    ctx.beginPath();
    ctx.ellipse(bx, SURFACE_Y + 12, 118, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,70,80,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + 74, by + 54);
    ctx.quadraticCurveTo(bx + 88 + Math.sin(dive.elapsed * 1.14) * 6, by + 76, bx + 92 + Math.sin(dive.elapsed * 1.14 + 0.7) * 8, SURFACE_Y + 16);
    ctx.stroke();
  }

  function drawBossBar(ctx: CanvasRenderingContext2D, b: BossEntity): void {
    const bw = 300, bh = 14;
    /* 入场滑入（第46条）：enter 阶段血条从下方 46px 处滑入到位，alpha 同步淡入。 */
    const introP = b.state === 'enter' ? clamp((b.stateT || 0) / 1.2, 0, 1) : 1;
    ctx.globalAlpha = introP;
    const x = b.x - bw / 2, y = b.y - b.h / 2 - 30 - (1 - introP) * 46;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    roundRect(ctx, x - 2, y - 2, bw + 4, bh + 4, 6);
    ctx.fill();
    ctx.fillStyle = '#e53935';
    const ratio = Math.max(0, b.hp / b.hpMax);
    roundRect(ctx, x, y, bw * ratio, bh, 5);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  return { drawSurface, drawSnowLayer, drawBossBar, drawSurfaceWave };
}

export type DivingSurface = ReturnType<typeof createDivingSurface>;
