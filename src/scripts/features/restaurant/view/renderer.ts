import { drawBay } from '../../../drawing/coast-light.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import { CONFIG, SCENE_KEY_NIGHT, COUNTER_TOP_BACK_Y } from '../model/config.ts';
import type { RestaurantQueries } from '../model/queries.ts';
import type { RestaurantSession } from '../model/session.ts';
import { createRestaurantBrushes } from './brushes.ts';
import { createRestaurantCounter } from './counter.ts';
import { createRestaurantCustomers } from './customers.ts';
import { drawDeck, drawVerandaLight } from './restaurant-light.ts';

export function createRestaurantRenderer(
  shop: SceneView<RestaurantSession>,
  queries: RestaurantQueries,
  deps: Pick<DrawingPorts, 'actors' | 'data'>,
) {
  const brushes = createRestaurantBrushes(shop, deps, queries);
  const customers = createRestaurantCustomers(shop, deps, queries, brushes);
  const counter = createRestaurantCounter(shop, deps, brushes, customers, queries);
  const { drawSprite, setFont } = brushes;
  const {
    drawChef,
    drawTeaAnim,
    drawServeAnim,
    drawCounterSideStaff,
    drawCounter,
    drawCounterTopItems,
    drawParticles,
    drawMoneyFx,
  } = counter;
  const { drawCustomers } = customers;
  const { isPending, clamp } = queries;

  function render(ctx: CanvasRenderingContext2D): void {
    if (!ctx) return;

    const time = shop.night ? shop.night.anim : 0;
    drawBay(ctx, time, true);
    drawDeck(ctx);
    drawSprite(ctx, SCENE_KEY_NIGHT, 0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
    drawVerandaLight(ctx, time, shop.night?.teaPairs ?? 0, CONFIG.TEA_TARGET, CONFIG.TEA_BONUS);

    if (!shop.night) { // start 尚未被调用：只画背景与提示
      setFont(ctx, 22, true);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.textAlign = 'center';
      ctx.fillText('寿司店还没开门', CONFIG.VIEW_W / 2, 360);
      ctx.textAlign = 'left';
      return;
    }

    // 后厨人物只露出台面后缘以上的部分，避免裤腿盖住餐盘。
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, CONFIG.VIEW_W, COUNTER_TOP_BACK_Y + 7);
    ctx.clip();
    drawChef(ctx);
    drawTeaAnim(ctx);
    drawServeAnim(ctx);
    drawCounterSideStaff(ctx); /* 班乔与艾拉同在柜台面板之后（紧贴台面，腰线一段被台面沿遮住） */
    ctx.restore();
    drawCounter(ctx);
    drawCounterTopItems(ctx);
    drawCustomers(ctx);
    drawParticles(ctx);
    drawMoneyFx(ctx);
    if (!isPending()) {
      drawCookPanel(ctx);
    }
    drawFloats(ctx);

    if (shop.status.finished || (shop.night && shop.night.closing)) drawClosedOverlay(ctx);
  }

  function drawCookPanel(ctx: CanvasRenderingContext2D) {
    var k = shop.night.cook;
    if (!k) return;

    // 判定时轻微压暗全场，把注意力引到判定条
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);

    var px = 290, py = 110, pw = 700, ph = 150;
    ctx.fillStyle = 'rgba(10,14,28,0.9)';
    ctx.strokeStyle = '#5a7aa6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px + 12, py);
    ctx.arcTo(px + pw, py, px + pw, py + ph, 12);
    ctx.arcTo(px + pw, py + ph, px, py + ph, 12);
    ctx.arcTo(px, py + ph, px, py, 12);
    ctx.arcTo(px, py, px + pw, py, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    setFont(ctx, 22, true);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText('火候判定 —— 按 空格 或 点击画面', CONFIG.VIEW_W / 2, py + 36);

    // 判定条
    var barX = px + 40, barY = py + 62, barW = pw - 80, barH = 26;
    ctx.fillStyle = '#222a3f';
    ctx.fillRect(barX, barY, barW, barH);

    // 绿区（Good）与金区（Perfect）：先算指针，再按距离做视觉吸入。
    // 原判定仍使用 k.t 与 JUDGE_*_HALF 阈值，drawCookPanel 不回写 k.t，避免改变公平性。
    var cz = barX + k.zoneCenter * barW;
    var gw = CONFIG.JUDGE_GREEN_HALF * barW;
    var pw2 = CONFIG.JUDGE_GOLD_HALF * barW;
    var dist = Math.abs(k.t - k.zoneCenter);
    var goldPulse = 0.82 + Math.sin(shop.night.anim * 6) * 0.18;
    ctx.fillStyle = 'rgba(88,179,104,0.9)';
    ctx.fillRect(cz - gw, barY, gw * 2, barH);
    ctx.save();
    ctx.globalAlpha = clamp(goldPulse, 0.55, 1);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cz - pw2, barY, pw2 * 2, barH);
    ctx.restore();
    if (dist <= CONFIG.JUDGE_GOLD_HALF * 1.6) {
      // 光标吸入只改绘制位置：越接近金区中心，绘制指针越向中心靠拢。
      var pull = clamp(1 - dist / (CONFIG.JUDGE_GOLD_HALF * 1.6), 0, 1);
      var visualTx = k.t + (k.zoneCenter - k.t) * pull * 0.22;
    } else {
      var visualTx = k.t;
    }

    // 指针：白色竖线 + 顶部三角，位置就是当前 t（视觉吸入后仍指向受影响的中心区）
    var pxr = barX + visualTx * barW;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pxr, barY - 6);
    ctx.lineTo(pxr, barY + barH + 6);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(pxr - 7, barY - 6);
    ctx.lineTo(pxr + 7, barY - 6);
    ctx.lineTo(pxr, barY + 4);
    ctx.closePath();
    ctx.fill();

    if (shop.night.judgeHitT > 0) {
      // 单段判定瞬间：条纹闪光 + 面板轻微缩放，120ms 后由 updateFx 递减，不冻结指针逻辑。
      var hp = clamp(shop.night.judgeHitT / CONFIG.JUDGE_HIT_PAUSE, 0, 1);
      ctx.save();
      ctx.globalAlpha = hp * 0.85;
      ctx.fillStyle = shop.night.judgeHitKind === 'perfect' ? '#ffd166' : (shop.night.judgeHitKind === 'good' ? '#58b368' : '#e0533d');
      ctx.fillRect(barX, barY - 4, barW, barH + 8);
      ctx.restore();
      setFont(ctx, 22, true);
      ctx.fillStyle = shop.night.judgeHitKind === 'perfect' ? '#ffd166' : (shop.night.judgeHitKind === 'good' ? '#58b368' : '#ff6b5e');
      ctx.fillText(shop.night.judgeHitKind === 'perfect' ? 'PERFECT!' : (shop.night.judgeHitKind === 'good' ? 'GOOD!' : 'MISS'), CONFIG.VIEW_W / 2, barY - 16);
    }

    // 段数与已产生的判定结果
    setFont(ctx, 16, false);
    ctx.fillStyle = '#9fb0c8';
    ctx.fillText('第 ' + (k.segment + 1) + ' / ' + CONFIG.JUDGE_SEGMENTS + ' 段', CONFIG.VIEW_W / 2, py + ph - 16);
    for (var i = 0; i < k.results.length; i++) {
      var res = k.results[i];
      ctx.fillStyle = res === 'perfect' ? '#ffd166' : (res === 'good' ? '#58b368' : '#e0533d');
      ctx.beginPath();
      ctx.arc(px + 60 + i * 22, py + ph - 21, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textAlign = 'left';
  }

  function drawFloats(ctx: CanvasRenderingContext2D) {
    ctx.textAlign = 'center';
    for (var i = 0; i < shop.night.floats.length; i++) {
      var f = shop.night.floats[i];
      var alpha = clamp(1 - f.life / f.max, 0, 1);
      setFont(ctx, 20, true);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'left';
  }

  function drawClosedOverlay(ctx: CanvasRenderingContext2D) {
    // 打烊熄灯：closing 前 2.4 秒逐盏关灯并加深遮罩，结束时才由 update 置 finished。
    // nightResult 在 endNight 首次调用时已冻结，因此这里只读冻结数值，不改生成时机语义。
    var lampP = shop.night && typeof shop.night.closedOverlayAlpha === 'number' ? clamp(shop.night.closedOverlayAlpha, 0, 1) : 1;
    if (shop.status.finished) lampP = 1;
    ctx.fillStyle = 'rgba(0,0,0,' + (0.25 + lampP * 0.4).toFixed(3) + ')';
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);

    var lamps = [180, 420, 660, 900, 1140];
    for (var li = 0; li < lamps.length; li++) {
      var threshold = li / lamps.length;
      var lampOn = lampP < threshold;
      ctx.fillStyle = lampOn ? 'rgba(255,214,120,' + (0.28 - lampP * 0.12).toFixed(3) + ')' : 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.arc(lamps[li], 120, 38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = lampOn ? '#ffd166' : '#3a4152';
      ctx.beginPath();
      ctx.arc(lamps[li], 108, 9, 0, Math.PI * 2);
      ctx.fill();
    }

    setFont(ctx, 18, false);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.45 - lampP * 0.12).toFixed(3) + ')';
    ctx.textAlign = 'center';
    ctx.fillText('招牌与吊灯正在熄灭…', CONFIG.VIEW_W / 2, 150);
    ctx.textAlign = 'left';

    setFont(ctx, 44, true);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText('打烊了', CONFIG.VIEW_W / 2, 330);
    setFont(ctx, 24, false);
    ctx.fillStyle = '#ffd166';
    var resultForOverlay = shop.status.nightResult || shop.night;
    ctx.fillText('今晚收入 ¥' + resultForOverlay.revenue + '（小费 ¥' + resultForOverlay.tips + '）', CONFIG.VIEW_W / 2, 380);
    ctx.textAlign = 'left';
  }

  return render;
}
