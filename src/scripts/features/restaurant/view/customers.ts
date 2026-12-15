import { SEAT_XS } from '../../../data/restaurant-layout.ts';
import { pool } from '../../../drawing/coast-light.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import type { Customer } from '../contracts.ts';
import { CONFIG, CUSTOMER_IDS, CUSTOMER_FEET_Y, BUBBLE_Y, COUNTER_PLATE_Y, ANGRY_CHAIR_Y } from '../model/config.ts';
import type { RestaurantQueries } from '../model/queries.ts';
import type { RestaurantSession } from '../model/session.ts';
import type { RestaurantBrushes } from './brushes.ts';

export function createRestaurantCustomers(
  shop: SceneView<RestaurantSession>,
  deps: Pick<DrawingPorts, 'actors' | 'data'>,
  queries: RestaurantQueries,
  brushes: RestaurantBrushes,
) {
  const { clamp } = queries;
  const { drawSushiIcon, starPath, drawSprite } = brushes;

  function drawCustomers(ctx: CanvasRenderingContext2D) {
    for (var i = 0; i < shop.night.customers.length; i++) {
      var c = shop.night.customers[i];
      /* 顾客源图是 36x52，旧尺寸 117x169 不是整数倍（3.25 倍），细线在此处
       * 比潜水更明显。改用 3 倍的 108x156，并保持落点取整。 */
      var w = 108, h = 156;
      var baseBob = Math.round(Math.sin(shop.night.anim * 1.3 + c.phase) * 4);
      var walkBob = 0;
      var walkLean = 0;
      var lookLean = 0;
      var celebrateY = 0;
      var patienceRatio = c.patienceMax > 0 ? clamp((c.patience || 0) / c.patienceMax, 0, 1) : 1;
      var impatient = clamp(1 - patienceRatio, 0, 1);

      /* 左右倾摆幅度统一收小：旋转枢轴在脚底（groundY），身高 156px 时
       * 0.1 rad 会让头顶横移约 16px，所以正常状态峰值压到 0.04 rad
       * 以内（约 6px），愤怒状态保留到 0.065 rad 的明显倾身但不再夸张；
       * 竖直 bob（baseBob/walkBob）不受影响，频率也保持原样。 */
      if (c.state === 'walkin' || c.state === 'leaving' || c.state === 'angry') {
        walkBob = Math.round(Math.abs(Math.sin(c.walkPhase || 0)) * 5);
        walkLean = Math.sin(c.walkPhase || 0) * 0.018;
        if (c.state === 'walkin') lookLean = (c.lookDir || 0) * 0.03;
        if (c.state === 'walkin' && c.settleTimer > 0) {
          walkLean = -0.02;
          lookLean = Math.sin(shop.night.anim * 2.4 + c.phase) * 0.035;
        }
      }
      if (c.state === 'waiting') {
        walkLean = Math.sin(shop.night.anim * (1.2 + impatient * 2.4) + c.phase) * (0.012 + impatient * 0.028);
        baseBob += Math.round(Math.sin(shop.night.anim * (3 + impatient * 5.4) + c.phase) * impatient * 3);
        if (patienceRatio < 0.3) baseBob += Math.round(Math.sin(shop.night.anim * 6.8 + c.phase) * 1.5); // 焦躁颤动 ω=6.8（周期约 0.92 秒），原 11 已超敲腿类目标区间上限
      }
      if (c.state === 'eating') {
        baseBob += Math.round(Math.sin(shop.night.anim * 3.8 + c.phase) * 3);
        walkLean = Math.sin(shop.night.anim * 3.8 + c.phase) * 0.015;
      }
      if (c.state === 'angry' && c.angryTimer > 0) {
        var ap = clamp(1 - c.angryTimer / CONFIG.ANGRY_STAND_DURATION, 0, 1);
        walkLean = ap < 0.45 ? 0.065 : 0.065 - (ap - 0.45) / 0.55 * 0.065;
        if (ap < 0.45) baseBob += Math.round(Math.sin(shop.night.anim * 6.2) * 2); // 拍桌起身颤动 ω=6.2（周期约 1.0 秒），原 9.6 偏快
      }
      if (c.celebrateTimer > 0) {
        var cp = clamp(c.celebrateTimer / (c.celebrateKind === 3 ? 1.19 : 0.63), 0, 1);
        celebrateY = -Math.abs(Math.sin((1 - cp) * Math.PI * 3)) * (c.celebrateKind === 3 ? 13 : 7);
        walkLean += Math.sin((1 - cp) * Math.PI * 2) * 0.025;
      }

      var bob = baseBob + walkBob;
      var x = Math.round(c.x) - w / 2;
      var y = CUSTOMER_FEET_Y - h + bob + celebrateY; // 顶行 = 顾客车道脚线减身高；后续 mood UI 仍以 y 为相对原点
      /* 入场/离场走顾客座椅前面的过道（脚线比坐姿低 26px）：离座位远时在过道里
       * 走，接近自己座位时才回到坐姿落点。否则全程与已坐下的顾客同一地面线、
       * 同一画法，会从他们和凳腿上面横穿过去。 */
      if (c.state === 'walkin' || c.state === 'leaving') {
        var laneDip = clamp((Math.abs(c.x - c.targetX) - 40) / 160, 0, 1) * 26;
        y += laneDip;
      }
      /* 愤怒起身：整只上抬 16px，与坐姿读出区别（无专用起身姿势帧时的程序化近似）。 */
      if (c.state === 'angry') y -= 16;
      var groundY = y + h; // 本地落点 (x, y) 的底边中点，feet 锚与旧落点等价
      /* 顾客人物以数据表声明为准：variant 只选同序条目，人物 id 读
       * DATA.customers[该条目].char。数据缺失才回落本地 CUSTOMER_IDS，
       * 保证数据表改 char 时画面跟着改，而不是两份名单各自为政。 */
      var custIdx = c.variant % CUSTOMER_IDS.length;
      var custDefForChar = (deps.data && Array.isArray(deps.data.customers) && deps.data.customers[custIdx]) || null;
      var charId = (custDefForChar && custDefForChar.char) ? custDefForChar.char : CUSTOMER_IDS[custIdx];
      ctx.save();
      pool(ctx, c.x, groundY - 5, 69, 16, '#150e1fbd');
      ctx.translate(Math.round(c.x), Math.round(groundY));
      ctx.rotate(walkLean + lookLean);
      ctx.translate(-Math.round(c.x), -(Math.round(groundY)));
      var lowPatience = c.state === 'waiting' && c.patienceMax > 0 && patienceRatio < 0.3;
      /* 顾客步态时钟标定：正面人物新增 walk 段，周期 0.5 秒。顾客入场
       * 速度 260px/s、离场 300px/s（CONFIG.WALK_IN_SPEED/WALK_OUT_SPEED），
       * 绘制高度 156 时每轮行进约 83 像素，严格匹配的 tSec 速率约为
       * 1.6–1.8（真实秒倍率），但那会把步频推到每秒 6 步以上读成原地
       * 快踩，所以除数取 4.5 把速率压到入场 1.33、离场 1.07 的急促步态，
       * 残余滑步可接受。walkPhase 在 walkin 以 dt*6、leaving 以 dt*4.8
       * 递增且横幅摆动等其他读取点仍依赖它，所以只在绘制侧除以 4.5。
       * 其余状态（含 angry 与
       * 等待）传站立呼吸：pose 用 'stand'、tSec 用 R.anim，angry 的既有
       * 红色脉冲在下方原样保留。注册表中顾客没有 walk_pose 键时回落到
       * stand 键取帧，但动画名仍正确取到 walk 段，这是预期行为。 */
      var custWalking = c.state === 'walkin' || c.state === 'leaving';
      var custT = custWalking ? (c.walkPhase || 0) / 4.5 : shop.night.anim;
      var ActorsRef = deps.actors || null;
      if (ActorsRef && typeof ActorsRef.drawCharacter === 'function') {
        try {
          /* charId 即注册表人物 id；缺帧由 Actors 画统一占位并标短名。 */
          ActorsRef.drawCharacter(ctx, charId, custWalking ? 'walk' : 'stand', {
            x: c.x, y: groundY, w: w, h: h, anchor: 'feet',
            alpha: c.alpha, tSec: custT,
          });
        } catch (e) { /* Actors 异常时本帧跳过顾客本体，mood UI 仍画 */ }
      }
      if (lowPatience) {
        // #66 双通道：顾客本体泛红抖动与气泡条脉冲同时发生，数值阈值不改。
        var pulse = 0.18 + Math.sin(shop.night.anim * 6 + c.phase) * 0.08;
        ctx.save();
        ctx.globalAlpha = clamp(pulse, 0.08, 0.32);
        ctx.fillStyle = '#ff3b30';
        ctx.beginPath();
        ctx.ellipse(c.x, y + h * 0.48, w * 0.52, h * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,59,48,0.55)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 3, y + 3, w - 6, h - 6);
      }
      if (c.state === 'waiting' && c.teaNeed && !c.teaDone) {
        // 等待敲桌：耐心消耗时在桌面带画短促敲击线，幅度随耐心比例递增。
        var tap = Math.sin(shop.night.anim * (2.4 + impatient * 4.8) + c.phase);
        if (tap > 0.55) {
          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(c.x + 24, COUNTER_PLATE_Y + 14); // 敲桌线落在台面前缘盘位旁（新台面行），与 tap dust 同线
          ctx.lineTo(c.x + 42, COUNTER_PLATE_Y + 14 - tap * 6);
          ctx.stroke();
        }
      }
      if (c.state === 'eating' && c.dish && c.dish.stars === 3 && (shop.night.anim % 2.1) < 0.33) {
        // 偶尔举拇指的程序化近似：茶杯旁竖起小拇指线，不新造动作帧。
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(c.x + 38, y + 64);
        ctx.lineTo(c.x + 38, y + 42);
        ctx.stroke();
      }
      ctx.restore();

      if (c.state === 'angry') {
        // 漫画式怒气符号：头顶三条红短线
        ctx.strokeStyle = '#e0533d';
        ctx.lineWidth = 3;
        for (var a = 0; a < 3; a++) {
          var ax = c.x + 30 + a * 8;
          ctx.beginPath();
          ctx.moveTo(ax, y - 6);
          ctx.lineTo(ax + 6, y - 16);
          ctx.stroke();
        }
        if (c.angryTimer > 0) {
          // 拍桌冲击线只在起身前半段出现，与 angryTimer 同步，不改变离席速度。
          var ap2 = clamp(1 - c.angryTimer / CONFIG.ANGRY_STAND_DURATION, 0, 1);
          if (ap2 < 0.5) {
            ctx.strokeStyle = 'rgba(255,255,255,0.8)';
            ctx.lineWidth = 2;
            for (var b = 0; b < 4; b++) {
              var bx2 = c.x - 28 + b * 18;
              ctx.beginPath();
              ctx.moveTo(bx2, COUNTER_PLATE_Y + 14); // 拍桌冲击线在台面前缘，与敲桌线同线
              ctx.lineTo(bx2 + (b % 2 ? 8 : -8), COUNTER_PLATE_Y + 2);
              ctx.stroke();
            }
          }
        }
        if (c.angryChairTimer > 0 && c.seat >= 0 && c.seat < SEAT_XS.length) {
          // 倒椅：座位旁倾倒的凳影保留至 angryChairTimer 结束，座位释放仍按原离屏逻辑。
          var seatX = SEAT_XS[c.seat];
          ctx.save();
          ctx.translate(seatX - 48, ANGRY_CHAIR_Y); // 倒椅影落顾客车道行（旧行 668 同车道换算）
          ctx.rotate(-0.9);
          ctx.fillStyle = 'rgba(92,58,30,0.9)';
          ctx.fillRect(-28, -8, 56, 10);
          ctx.fillRect(-22, 2, 8, 24);
          ctx.fillRect(14, 2, 8, 24);
          ctx.restore();
        }
      }

      if (c.state === 'pickup' && c.dish) {
        // 待取餐：料理盘浮在客人头顶，取走后进食
        drawSushiIcon(ctx, shop.recipes[c.dish!.recipe], c.x - 20, y - 46, 40);
        if (c.dish.stars === 3) {
          ctx.fillStyle = '#ffd166';
          ctx.font = 'bold 13px sans-serif';
          ctx.textAlign = 'center';
          var starPulse = 1 + Math.sin(shop.night.anim * 5) * 0.08;
          ctx.save();
          ctx.translate(c.x + 30, y - 34);
          ctx.scale(starPulse, starPulse);
          starPath(ctx, 0, 0, 9);
          ctx.fill();
          ctx.restore();
          ctx.textAlign = 'left';
        }
      }
      if (c.state === 'eating' && c.dish) {
        // 进食：料理图标在脸侧越吃越小，配合缩放脉动与本体点头节拍。
        var shrink = 1 - (c.eatTimer / CONFIG.EAT_DURATION) * 0.6;
        var chew = 1 + Math.sin(shop.night.anim * 4.6 + c.phase) * 0.045; // 咀嚼 ω=4.6（周期约 1.4 秒），落在自然咀嚼 1.2–1.8 秒区间（原 7 偏快）
        var pulse = 1 + Math.sin(shop.night.anim * 6) * 0.06;
        var iw = 34 * shrink * pulse * chew;
        drawSushiIcon(ctx, shop.recipes[c.dish!.recipe], c.x + 34, y + 30, iw);
        if (c.dish.stars === 3 && (shop.night.anim % 1.65) < 0.45) {
          ctx.fillStyle = '#ffd166';
          starPath(ctx, c.x + 62, y + 20, 7);
          ctx.fill();
        }
      }

      if ((c.state === 'angry' || (c.expectMissFx && c.state !== 'angry')) && c.x > 40 && c.x < CONFIG.VIEW_W - 40) {
        // 差评心碎只画在顾客附近的屏幕内区域，黑气粒子由 updateCustomerAnim 生成。
        var brokenY = y - 28 + Math.sin(shop.night.anim * 1.8 + c.phase) * 3;
        ctx.strokeStyle = '#ff6b5e';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(c.x - 10, brokenY);
        ctx.lineTo(c.x, brokenY + 9);
        ctx.lineTo(c.x + 10, brokenY);
        ctx.lineTo(c.x, brokenY - 8);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(c.x, brokenY - 8);
        ctx.lineTo(c.x - 2, brokenY + 2);
        ctx.lineTo(c.x + 3, brokenY + 9);
        ctx.stroke();
      }

      if (c.state === 'waiting') drawOrderBubble(ctx, c);
    }
  }

  /* 脏盘画在吧台台面带内，与清桌命中区同心；细条按剩余比例由绿转红，
   * 让玩家在不打开调试快照的情况下也能判断哪张桌子快要超时。 */
  function drawDirtyPlates(ctx: CanvasRenderingContext2D) {
    for (var seat = 0; seat < CONFIG.MAX_SEATS; seat++) {
      if (!shop.night.seatDirty[seat]) continue;
      var cx = SEAT_XS[seat];
      ctx.fillStyle = '#e8e4f0';
      ctx.strokeStyle = '#3a2a20';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, COUNTER_PLATE_Y, 32, 13, 0, 0, Math.PI * 2); // 脏盘在台面盘位行：俯视露出顶面带后盘子搁在台面上
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffb27a';
      ctx.beginPath();
      ctx.ellipse(cx, COUNTER_PLATE_Y - 3, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      var ratio = Math.max(0, Math.min(1, (Number(shop.night.dirtyTimer[seat]) || 0) / CONFIG.TABLE_DIRTY_TIMEOUT));
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(cx - 32, COUNTER_PLATE_Y + 16, 64, 5); // 计时条在盘下 16（旧行 504 = 旧盘行 488+16）
      ctx.fillStyle = ratio > 0.5 ? '#7ce495' : (ratio > 0.25 ? '#ffd166' : '#ff6b5e');
      ctx.fillRect(cx - 32, COUNTER_PLATE_Y + 16, 64 * ratio, 5); // 同盘位行口径，与上行同高
    }
  }

  function drawOrderBubble(ctx: CanvasRenderingContext2D, c: Customer) {
    var bw = 150, bh = 64;
    var bx = c.x - bw / 2;
    var by = BUBBLE_Y; // 顶行 = 顾客车道换算行，与 tryServeTea/Beer 命中同源常量
    // 气泡主体 + 指向头顶的尾巴
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.strokeStyle = '#c9d0dd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx + 10, by);
    ctx.arcTo(bx + bw, by, bx + bw, by + bh, 10);
    ctx.arcTo(bx + bw, by + bh, bx, by + bh, 10);
    ctx.arcTo(bx, by + bh, bx, by, 10);
    ctx.arcTo(bx, by, bx + bw, by, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(c.x - 8, by + bh);
    ctx.lineTo(c.x + 8, by + bh);
    ctx.lineTo(c.x, by + bh + 12);
    ctx.closePath();
    ctx.fill();

    // 几道时令菜会共用图标。订单直接标出当晚菜名和数字键，避免相邻座位点不同菜时认错。
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    const r = shop.recipes[c.orderRecipe];
    if (r) {
      drawSushiIcon(ctx, r, bx + 6, by + 21, 26);
      ctx.fillStyle = '#173d52';
      ctx.beginPath(); ctx.roundRect(bx + 8, by + 5, 20, 17, 4); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui';
      ctx.textAlign = 'center'; ctx.fillText(String(c.orderRecipe + 1), bx + 18, by + 18);
      ctx.fillStyle = '#163343'; ctx.textAlign = 'left';
      ctx.fillText(r.name, bx + 33, by + 18, 68);
    }
    // 两种饮品同时出现时，前两次点击分别对应茶和酒。
    if (c.teaNeed && !c.teaDone) {
      var tx = bx + 41, ty = by + 29;
      ctx.fillStyle = '#7fc4e8';
      ctx.fillRect(tx, ty, 18, 12);
      ctx.fillStyle = '#e8f6ff';
      ctx.fillRect(tx + 2, ty + 2, 14, 4);
      ctx.strokeStyle = '#3a2a20';
      ctx.lineWidth = 2;
      ctx.strokeRect(tx, ty, 18, 12);
      ctx.fillStyle = '#2b3540';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('茶', tx + 24, ty + 12);
    }
    if (c.beerNeed && !c.beerDone) {
      var gx = bx + 94, gy = by + 29;
      ctx.fillStyle = '#f2c14e';
      ctx.fillRect(gx, gy, 18, 12);
      ctx.fillStyle = '#fff3c9';
      ctx.fillRect(gx + 2, gy + 2, 14, 4);
      ctx.strokeStyle = '#3a2a20';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx, gy, 18, 12);
      ctx.fillStyle = '#2b3540';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('酒', gx + 24, gy + 12);
    }

    // 星级期望：小星排列在气泡右上
    for (var s = 0; s < c.starExpect; s++) {
      var sx = bx + bw - 12 - s * 12;
      if (!drawSprite(ctx, 'ui:icon_star', sx - 7, by + 6, 14, 14)) {
        ctx.fillStyle = '#f5a623';
        starPath(ctx, sx, by + 13, 7);
        ctx.fill();
      }
    }

    ctx.restore();

    // 耐心条：比例决定颜色（绿→黄→红），玩家一眼读出还剩多少时间
    var ratio = clamp(c.patience / c.patienceMax, 0, 1);
    var barX = bx + 10, barY = by + bh - 16, barW = bw - 20, barH = 8;
    var lowPulse = ratio < 0.3 ? (0.72 + Math.sin(shop.night.anim * 6 + c.phase) * 0.28) : 1;
    ctx.fillStyle = '#2b3040';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.save();
    ctx.globalAlpha = clamp(lowPulse, 0.45, 1);
    ctx.fillStyle = ratio > 0.5 ? '#58b368' : (ratio > 0.25 ? '#f2c14e' : '#e0533d');
    ctx.fillRect(barX, barY, barW * ratio, barH);
    ctx.restore();
    if (ratio < 0.3) {
      ctx.strokeStyle = 'rgba(224,83,61,0.85)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(barX - 1, barY - 1, barW + 2, barH + 2);
    }
  }

  return { drawCustomers, drawDirtyPlates };
}

export type RestaurantCustomers = ReturnType<typeof createRestaurantCustomers>;
