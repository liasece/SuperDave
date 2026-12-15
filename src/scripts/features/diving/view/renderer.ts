import { drawBuoy, drawSurvey } from './survey.ts';
import { SCROLL, SHARDS } from '../../../data/reef.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import { W, H, PIT_ROLL_X, BOSSES } from '../model/config.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';
import { createDivingOverlays } from './overlays.ts';
import { drawSignals, drawChart } from './reef-expedition.ts';
import { drawReef, drawWater, glow } from './reef-view.ts';
import { createDivingSprites } from './sprites.ts';
import { createDivingSurface } from './surface.ts';

export function createDivingRenderer(
  dive: SceneView<DivingSession>,
  queries: DivingQueries,
  deps: Pick<DrawingPorts, 'actors' | 'model'>,
) {
  const sprites = createDivingSprites(dive, deps, queries);
  const overlays = createDivingOverlays(dive, deps, queries, sprites);
  const surface = createDivingSurface(dive, deps, queries, sprites);
  const { depthOf, clamp, derived, chartOpen } = queries;
  const { drawGardens, drawToolOverlay, drawPhotoFx } = overlays;
  const { drawSurface, drawSnowLayer, drawBossBar, drawSurfaceWave } = surface;
  const { drawFish, drawSprite, drawGhosts, drawPlayer, drawFxLayer } = sprites;

  function render(ctx: CanvasRenderingContext2D): void {
    if (!dive.player) return;
    const depth = depthOf(dive.player.y);

    ctx.save();
    if (dive.shakeT > 0) {
      // 震动由模拟时间决定，暂停时重绘仍然落在同一个位置。
      const t = dive.elapsed;
      ctx.translate(Math.sin(t * 157) * 5, Math.cos(t * 113) * 5);
    }

    drawWater(ctx, deps.model, dive.camera, dive.animT);

    /* --- 世界层（相机偏移） --- */
    ctx.save();
    ctx.translate(-dive.camera.x, -dive.camera.y);

    /* 鱼群剪影层（#150）：画在世界层之前（远景残影），只画轮廓不挂武器标记；
     * 浅带 alpha 高、深带低，与按带密度同向（浅密深疏由生成数决定，此处只控单体透明度）。 */
    for (const s of dive.silhouettes) {
      if (s.x < dive.camera.x - 80 || s.x > dive.camera.x + W + 80 || s.y < dive.camera.y - 80 || s.y > dive.camera.y + H + 80) continue;
      const sa = s.depth === 'shallow' ? 0.32 : (s.depth === 'mid' ? 0.22 : 0.14);
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.translate(Math.round(s.x), Math.round(s.y + Math.sin(dive.elapsed * 0.9 + s.ph) * 3));
      if (s.vx > 0) ctx.scale(-1, 1);
      ctx.fillStyle = '#0e2c42';
      ctx.beginPath();
      ctx.ellipse(0, 0, s.w / 2, s.w * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-s.w / 2, 0);
      ctx.lineTo(-s.w / 2 - s.w * 0.28, -s.w * 0.16);
      ctx.lineTo(-s.w / 2 - s.w * 0.28, s.w * 0.16);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    {
      const vx0 = dive.camera.x - 40, vx1 = dive.camera.x + W + 40;
      drawReef(ctx, deps.model, dive.camera, dive.animT);
      // 浅坑与卷轴（#139/#140）：发光方形浅坑贴台面（PIT_ROLL_X 踏面顶），坑沿亮边加内光源，
      // 坑内黄卷轴随呼吸发光；与金碎片同组暖色跳点（#145）。交互物本体见下方 collectSpread 判定。
      if (dive.mode === 'normal') {
        const pitY = SCROLL.y;
        if (!dive.pitCollected && PIT_ROLL_X > vx0 - 260 && PIT_ROLL_X < vx1 + 260) {
          const breathe = 0.72 + Math.sin(dive.elapsed * 2.1) * 0.28;
          ctx.save();
          ctx.fillStyle = 'rgba(20,16,8,0.55)';
          ctx.fillRect(PIT_ROLL_X - 52, pitY - 8, 104, 10);
          ctx.strokeStyle = 'rgba(255,207,92,' + (0.35 + breathe * 0.45).toFixed(2) + ')';
          ctx.lineWidth = 2;
          ctx.strokeRect(PIT_ROLL_X - 52, pitY - 8, 104, 10);
          const scG2 = ctx.createRadialGradient(PIT_ROLL_X, pitY - 6, 2, PIT_ROLL_X, pitY - 6, 86);
          scG2.addColorStop(0, 'rgba(255,230,150,' + (0.3 * breathe).toFixed(2) + ')');
          scG2.addColorStop(1, 'rgba(255,230,150,0)');
          ctx.fillStyle = scG2;
          ctx.fillRect(PIT_ROLL_X - 86, pitY - 92, 172, 100);
          // 卷轴本体：黄卷方形物（程序化色块，不引用未登记资产键）
          ctx.fillStyle = '#ffd84d';
          ctx.fillRect(PIT_ROLL_X - 11, pitY - 20, 22, 12);
          ctx.fillStyle = '#c9a227';
          ctx.fillRect(PIT_ROLL_X - 11, pitY - 20, 22, 3);
          ctx.fillRect(PIT_ROLL_X - 2, pitY - 20, 4, 12);
          ctx.restore();
        }
        // 金碎片（#145）：暖色小点散在各自石块台面，与浅坑同组引导视线；拾取判定在 collectSpread。
        for (const {x:gx3,y:gTop3} of SHARDS) {
          if (gx3 < vx0 - 40 || gx3 > vx1 + 40) continue;
          if (dive.goldGot[gx3]) continue;
          const gy3 = gTop3 - 10 + Math.sin(dive.elapsed * 1.7 + gx3 * 0.01) * 2;
          ctx.save();
          ctx.fillStyle = 'rgba(255,216,77,0.9)';
          ctx.beginPath();
          ctx.moveTo(gx3, gy3 - 8);
          ctx.lineTo(gx3 + 7, gy3);
          ctx.lineTo(gx3, gy3 + 8);
          ctx.lineTo(gx3 - 7, gy3);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }
    drawGardens(ctx);
    if (dive.mode === 'normal') drawBuoy(ctx, dive, deps);
    if(dive.mode === 'normal') drawSignals(ctx,dive.discovered,dive.elapsed,dive.camera);

    // 水面与船
    drawSurface(ctx);

    /* 海洋雪远层（第54条）：layer<0.7 的远雪在鱼与玩家之前（背景水体中的微粒）；
     * 近层（>=0.7）改在玩家之后画（镜头前的漂浮粒），旧版所有层都在玩家之前，
     * 近雪的遮挡关系不成立。坐标由 updateFx 绕相机环绕，层值只决定透明度与先后。 */
    drawSnowLayer(ctx, 0.7, false);

    // 鱼（本体变换与物种表现全部在 drawFish；第31-49条）
    for (const f of dive.fishes) {
      // 鱼会翻身、膨胀并冒出状态标记。首领的血条需要独立于身体的可见性。
      const pad = Math.max(f.w, f.h) + 60;
      if (!f.isBoss && (f.x < dive.camera.x - pad || f.x > dive.camera.x + W + pad ||
          f.y < dive.camera.y - pad || f.y > dive.camera.y + H + pad)) continue;
      drawFish(ctx, f);
      /* 昏睡标记：鱼群里只有这一条能活捉，头顶 💤 让玩家能找到它 */
      if (f.asleep) {
        ctx.font = '20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('💤', f.x, f.y - f.h / 2 - 8);
        ctx.textAlign = 'left';
      }
      // Boss 血条
      if (f.isBoss) drawBossBar(ctx, f);
    }
    // 宝箱（第57/58条）：未开脉冲呼吸光圈提示可交互；已开的箱保留在场并做盖弹跳沉降。
    for (const c of dive.chests) {
      if (c.opened) {
        const settle = clamp((c.openT || 0) / 0.75, 0, 1);
        const lidSkip = -Math.sin(settle * Math.PI) * 5;
        ctx.globalAlpha = 0.9;
        drawSprite(ctx, 'ui:icon_chest', c.x, c.y + lidSkip + 3, 56, 56, false, dive.elapsed, 8);
        ctx.globalAlpha = 1;
        continue;
      }
      glow(ctx,c.x,c.y,78+Math.sin(c.t*2)*8,'#ffca489e');
      const distToChest = Math.hypot(dive.player.x - c.x, dive.player.y - c.y);
      /* 小框（#141，图07 箱盖半开上方带箭头小框，只比箱宽一点、靠近才现）：
       * 远离 (>=260) 只留极微光呼吸环；靠近时在箱上方挂小框加下箭头，随距离渐入。
       * 框宽比箱体(56) 略宽取 72（演示校准，原作只登记「只比箱宽一点」）。 */
      const nearK = clamp(1 - (distToChest - 120) / 140, 0, 1);
      const pulse = 0.5 + 0.5 * Math.sin(c.t * 1.8);
      if (nearK <= 0.02) {
        ctx.strokeStyle = 'rgba(255,207,92,' + (0.06 + pulse * 0.05).toFixed(2) + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(c.x, c.y + 4, 26, 9, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.save();
        ctx.globalAlpha = nearK;
        const bw4 = 72, bh4 = 26, bx4 = c.x - bw4 / 2, by4 = c.y - 58 + Math.sin(c.t * 2.2) * 2;
        ctx.fillStyle = 'rgba(242,238,220,0.95)';
        ctx.beginPath();
        ctx.moveTo(bx4 + 6, by4);
        ctx.lineTo(bx4 + bw4 - 6, by4);
        ctx.lineTo(bx4 + bw4, by4 + 6);
        ctx.lineTo(bx4 + bw4, by4 + bh4 - 6);
        ctx.lineTo(bx4 + bw4 - 6, by4 + bh4);
        ctx.lineTo(bx4 + 6, by4 + bh4);
        ctx.lineTo(bx4, by4 + bh4 - 6);
        ctx.lineTo(bx4, by4 + 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#5a4632';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#5a4632';
        ctx.beginPath();
        ctx.moveTo(c.x - 7, by4 + bh4);
        ctx.lineTo(c.x + 7, by4 + bh4);
        ctx.lineTo(c.x, by4 + bh4 + 8);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      const bob = Math.sin(c.t * 1.2) * 3;
      drawSprite(ctx, 'ui:icon_chest', c.x, c.y + bob, 56, 56, false, dive.elapsed, 8);
    }
    /* 宝箱光柱（第57条，演示演出 #386）：开启后 1.9s 金色光柱冲天 + 奖励粒子（粒子在 openChest 生成）；
     * 1.9s 为自创开箱演出时长，无原作帧据，原作开箱反馈以武器拾取口径为准（见 #143）。 */
    for (const b3 of dive.chestBeams) {
      const prog = clamp(b3.t / 1.9, 0, 1);
      const gradB = ctx.createLinearGradient(0, b3.y - 150, 0, b3.y);
      gradB.addColorStop(0, 'rgba(255,207,92,0)');
      gradB.addColorStop(1, 'rgba(255,207,92,' + ((1 - prog) * 0.5).toFixed(2) + ')');
      ctx.fillStyle = gradB;
      ctx.fillRect(b3.x - 19, b3.y - 150, 38, 150);
    }

    /* 宝箱挪到鱼之后画：中层鱼游过宝箱区域时被宝箱挡住（宝箱立在海底平面上），
     * 旧版画在鱼之前，鱼会压上宝箱正面。玩家仍在其后画，贴底游过时从宝箱前掠过。 */
    drawGhosts(ctx);

    // 鱼叉（第19/22条）：枪械曳光更长更亮；每发发射物身后拖一条绳索曲线，
    // 绳的垂度随与玩家的距离变化，飞行中带微颤——绳画在发射物之下、玩家之上。
    for (const hp of dive.harpoons) {
      const hx2 = dive.player.x + dive.player.facing * 16, hy2 = dive.player.y + 8;
      const mx2 = (hx2 + hp.x) / 2, my2 = (hy2 + hp.y) / 2;
      const ddx = hp.x - hx2, ddy = hp.y - hy2;
      const dlen = Math.hypot(ddx, ddy) || 1;
      const slack = clamp(1 - dlen / 760, 0.12, 1);
      const tremble = Math.sin(dive.animT * 10.8 + hp.t * 15.6) * (2 + slack * 3);
      ctx.strokeStyle = 'rgba(232,224,196,0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(hx2, hy2);
      ctx.quadraticCurveTo(mx2 - ddy / dlen * tremble, my2 + slack * 11 + ddx / dlen * tremble, hp.x, hp.y);
      ctx.stroke();
    }
    /* 命中拉扯绳（第19条后半/第20条）：绳索期内画绷直且高频震颤的 taut 绳，
     * 与飞行中的松垂绳形成「命中绷直」的明确读法；拖拽位移在 update 中结算。 */
    if (dive.ropeState && dive.ropeState.fish && !dive.ropeState.fish.dead) {
      const rf2 = dive.ropeState.fish;
      const hx3 = dive.player.x + dive.player.facing * 16, hy3 = dive.player.y + 8;
      const ddx3 = rf2.x - hx3, ddy3 = rf2.y - hy3;
      const dl3 = Math.hypot(ddx3, ddy3) || 1;
      const tr3 = Math.sin(dive.animT * 18) * 2.6; // 绷紧绳颤 ω=18，在 12–19 的瞬时反馈区间内（原 26 偏高频）
      ctx.strokeStyle = 'rgba(255,217,160,0.9)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(hx3, hy3);
      ctx.quadraticCurveTo((hx3 + rf2.x) / 2 - ddy3 / dl3 * tr3, (hy3 + rf2.y) / 2 + ddx3 / dl3 * tr3, rf2.x, rf2.y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 4;
    for (const hp of dive.harpoons) {
      const a = Math.atan2(hp.vy, hp.vx);
      const tail = hp.type === 'gun' ? 30 : 18;
      const nose = hp.type === 'gun' ? 20 : 10;
      ctx.beginPath();
      ctx.moveTo(hp.x - Math.cos(a) * tail, hp.y - Math.sin(a) * tail);
      ctx.lineTo(hp.x + Math.cos(a) * nose, hp.y + Math.sin(a) * nose);
      ctx.stroke();
    }

    // 玩家（受伤闪烁）
    /* 戴夫源图（dave_diving 240x192，网格 120x96）头朝左、鱼叉在左（见 ASSETS.md 角色说明），
     * 所以向右（facing>0）时才镜像。旧写法 facing<0 把极性写反了：
     * 按右键向右游时戴夫头朝左（倒着游），现纠正为 facing>0。
     * 导出放大到 240x192（网格 120x96，原 60x48），游戏仍按 120x96 逻辑尺寸绘制并缩小采样，
     * 消除原 60x48 网格的糊团；逻辑尺寸不变，所以玩法、碰撞与鱼体比例都不变。 */
    drawPlayer(ctx);
    drawSurfaceWave(ctx);
    drawSnowLayer(ctx, 0.7, true);
    drawFxLayer(ctx);
    // 世界前景岩层：在玩家之后绘制，所以前景岩会从镜头前掠过、短暂遮住玩家一角——
    // 这是原作贴礁壁游的纵深信号；取不到模型整层跳过。

    // 粒子
    for (const p of dive.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 气泡
    ctx.strokeStyle = 'rgba(200,245,255,0.35)';
    ctx.lineWidth = 1.15;
    for (const b of dive.bubbles) {
      ctx.beginPath();
      const r=b.seed===undefined ? b.r*.58 : b.r;
      ctx.arc(b.x, b.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle='#e7ffff87';
      ctx.fillRect(b.x-r*.5,b.y-r*.78,Math.max(1,r*.58),1);
    }

    ctx.restore(); // 世界层结束

    // 远景模型已按距离雾化，近景只保留薄雾，给灯光与发光珊瑚留出色差。
    {
      const fogA = clamp(depth / 1900, 0, 1) * .16;
      if (fogA > 0.02) {
        const fg = ctx.createLinearGradient(0, 0, 0, H);
        // 蓝通道雾（非黑）：顶部略浅、底部略深，远景岩体随雾变淡变蓝而非变黑。
        fg.addColorStop(0, 'rgba(24,86,128,' + (fogA * 0.7).toFixed(3) + ')');
        fg.addColorStop(1, 'rgba(14,58,94,' + fogA.toFixed(3) + ')');
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, W, H);
      }
      const darkK = clamp((depth - 960) / 640, 0, 1) - derived().lightPower; // 两倍地图：960m 起黑、1600m 全黑，与旧 480/800m 同相对位置
      if (darkK > 0.08) {
        const px = dive.player.x - dive.camera.x, py = dive.player.y - dive.camera.y;
        const r = derived().lightRadius;
        const pa5 = dive.player.anim;
        const ang5 = pa5 ? pa5.torchAng : (dive.player.facing > 0 ? 0 : Math.PI);
        const breathe2 = 1 + Math.sin(dive.elapsed * 1.38) * 0.04;
        const coneL = r * 1.4 * breathe2;
        const cg = ctx.createRadialGradient(px, py, 8, px, py, coneL);
        cg.addColorStop(0, 'rgba(255,244,190,0.34)');
        cg.addColorStop(1, 'rgba(255,244,190,0)');
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.arc(px, py, coneL, ang5 - 0.46, ang5 + 0.46); // 锥半角 0.46rad（演示校准，见上注）
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    /* 低氧反馈（#214/#215 退役暗角）：canvas 不再画边缘暗角——crit 只走 EffectsLayer 的 WARNING 横幅独占告急级，
     * 与 ui-facade 的 crit 通道同口径；本层暗角与横幅双通道同帧播是旧双播，已删（#132 同案）。 */
    void 0;

    ctx.restore(); // shake

    /* --- Boss 模式顶部提示 --- */
    if (dive.mode === 'boss' && dive.boss) {
      ctx.fillStyle = 'rgba(255,107,107,0.9)';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('— ' + BOSSES[dive.boss.id].intro + ' —', W / 2, 96);
      /* 多阶段 Boss 显示当前阶段，让玩家知道还剩几管血 */
      if ((dive.boss.phases || 1) > 1) {
        ctx.fillStyle = '#ffcf5c';
        ctx.font = 'bold 15px sans-serif';
        ctx.fillText('第 ' + dive.boss.phase + ' / ' + dive.boss.phases + ' 阶段', W / 2, 118);
      }
      ctx.textAlign = 'left';
    }

    /* --- 工具画面层：无人机 / 拍照取景框 --- */
    drawToolOverlay(ctx);
    drawPhotoFx(ctx);
    if (dive.mode === 'normal' && !dive.finished) {
      drawChart(ctx, dive.discovered, dive.player, chartOpen());
      drawSurvey(ctx, dive, chartOpen());
    }
  }

  return render;
}
