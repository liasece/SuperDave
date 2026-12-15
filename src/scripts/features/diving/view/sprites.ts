import { SURFACE_Y } from '../../../data/reef.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import type { FishEntity } from '../contracts.ts';
import { SPAWN_X, FLOAT_DRAW_DY, SHARK_TARGET_R } from '../model/config.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';

export function createDivingSprites(
  dive: SceneView<DivingSession>,
  deps: Pick<DrawingPorts, 'actors' | 'model'>,
  queries: DivingQueries,
) {
  const { freshPlayerAnim, clamp } = queries;

  function drawSprite(ctx: CanvasRenderingContext2D, key: string, x: number, y: number, w: number, h: number, flip: boolean, frameTime: number | null | undefined, fps?: number): void {
    const baseKey = key;
    const tNow = frameTime == null ? dive.elapsed : frameTime;
    void fps; // 旧雪碧帧率入参已无对应位图源，保留签名兼容调用点
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    if (flip) ctx.scale(-1, 1);
    const dx0 = -Math.round(w / 2), dy0 = -Math.round(h / 2), dw0 = Math.round(w), dh0 = Math.round(h);
    /* 运行时直渲染优先：经统一入口 deps.actors.frame 取模型帧（其内部优先
     * deps.model.modelFrame、其次 Model3D.frameAtSec，与旧直调同源、行为一致），
     * 这样单位在任意像素粒度下都由同一份模型实时生成，不再读序列帧 PNG。 */
    let frameCv: HTMLCanvasElement | null = null;
    if (deps.actors && typeof deps.actors.frame === 'function') {
      try { frameCv = deps.actors.frame(baseKey, dw0, dh0, tNow); } catch (e) { frameCv = null; }
    }
    if (frameCv) {
      const drewPx = (deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, frameCv, 0, 0, frameCv.width, frameCv.height, dx0, dy0, dw0, dh0));
      if (!drewPx) ctx.drawImage(frameCv, dx0, dy0, dw0, dh0);
    } else if (deps.actors && typeof deps.actors.drawPlaceholder === 'function') {
      /* 统一占位：当前 ctx 已 translate 到精灵中心并可能 scale(-1,1) 镜像，
       * 先反向镜像使标签不被翻字，再在局部原点 (0,0) 以 w×h 画占位。 */
      ctx.save();
      if (flip) ctx.scale(-1, 1);
      deps.actors.drawPlaceholder(ctx, 0, 0, w, h, baseKey);
      ctx.restore();
    } else {
      // deps.actors 未就绪时兜底：深色圆角块，保证缺图也不报错、不空白
      ctx.fillStyle = 'rgba(30,60,90,0.85)';
      roundRect(ctx, -w / 2, -h / 2, w, h, 8);
      ctx.fill();
    }
    ctx.restore();
  }

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ================= 动画绘制层（第1-62条的表现渲染） =================
   * 每个 draw 函数只画、不改玩法数值；状态由 update 侧动画机推进。
   * 无专用帧组的条目在此用「旋转/缩放/位移/变速帧裁切」近似，逐处注释说明原因。 */

  /* drawPlayer — 戴夫本体（第1-18、22、28、29条）：
   * 漂浮/死亡上浮/入场跳水均无专用帧组，以仰倾+升沉/翻转不变速近停帧近似：
   * 水面漂浮 -0.95rad 仰身 + 波浪正弦升沉；死亡上浮翻到仰面（PI*0.92）缓升；
   * 入场跳水用正弦抛物线偏移从船边弧入水面，0.55 进度由状态机炸开水花。
   * 漂浮旋转必须随 facing 反号：drawSprite 用 scale(-1) 镜像朝向，
   * rotate 却在镜像之前以屏幕坐标施加；旧写法 rot += -0.95 与 facing
   * 无关，朝右时是仰面、朝左时头朝下扎水。改 sign = facing 的
   * rot += -0.95*facing。逻辑钳位保持 SURFACE_Y-30（顶部常量），
   * 漂浮视觉高度由本节 FLOAT_DRAW_DY 的绘制下沉定，不碰逻辑坐标。
   * 漂浮时还要关掉速度倾斜与负重下沉：入水时 vy 尚为 -900 级别，
   * 倾斜叠加在 -0.95 上会把朝左的仰角顶向 -1.25rad（头朝下扎水）、
   * 朝右顶到 -0.65（竖直出水）；探针实测朝左黄带 y212-217 正是
   * 扎水姿（内容顶端已水下、无换气露出）。漂浮是水面状态，姿态
   * 只由仰倾+升沉决定，不吃水中速度/负重倾斜。 */
  // 出水后逻辑已停。视图按玩家实例计时，重开时不会沿用上一局的时间。
  const exits = new WeakMap<object, number>();

  function drawPlayer(ctx: CanvasRenderingContext2D): void {
    const a = dive.player.anim || freshPlayerAnim();
    if (dive.player.invuln > 0 && Math.floor(dive.player.invuln * 6) % 2 === 0) return;   // 无敌闪烁（第8条）：闪烁频率 10Hz 阶梯已降至 6/s（invuln 秒值本身不变）
    /* 冲刺速度线（第7条）：本体拉伸 6%（下方 scale），身后三道短线随 dashT 淡出。 */
    if (a.dashT > 0) {
      ctx.strokeStyle = 'rgba(190,235,255,' + (0.55 * a.dashT / 0.45).toFixed(2) + ')';
      ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(dive.player.x - dive.player.facing * 78, dive.player.y + i * 20);
        ctx.lineTo(dive.player.x - dive.player.facing * 38, dive.player.y + i * 20);
        ctx.stroke();
      }
    }
    let dx = 0, dy = 0, rot = 0, sx = 1, sy = 1;
    if (a.entryT > 0) {
      const prog = clamp(1 - a.entryT / 1.65, 0, 1);
      dy += -Math.sin(prog * Math.PI) * 66;
      dx += -(1 - prog) * 46 * dive.player.facing;
      rot += -dive.player.facing * 0.5 * (1 - prog);
    }
    if (a.exiting) {
      const now = performance.now();
      const start = exits.get(a) ?? now;
      exits.set(a, start);
      const prog = clamp((now - start) / 750, 0, 1);
      dy += -prog * 44;
      dx += clamp(SPAWN_X - dive.player.x, -160, 160) * prog * 0.35;
    }
    if (a.state === 'surface-float') {
      rot += -0.95 * dive.player.facing;
      /* 绘制下沉只在绘制层（FLOAT_DRAW_DY）：按中心距钳位顶的接近度插值，
       * 刚进入漂浮带（y≈166）时为 0、顶到钳位线（y=110）时全量 67，
       * 上浮途中连续不跳变；逻辑坐标与回氧判定完全不经此偏移。 */
      const sinkK = clamp((SURFACE_Y + 26 - dive.player.y) / 56, 0, 1);
      dy += FLOAT_DRAW_DY * sinkK + Math.sin(dive.animT * 1.3) * 4;
    }
    if (a.state === 'hover') { dy += Math.sin(dive.animT * 0.78) * 3; const br = 1 + Math.sin(dive.animT * 0.78) * 0.02; sx *= br; sy *= br; }
    if (a.deadT > 0) rot += Math.PI * 0.92 * clamp(1 - a.deadT / 1.9, 0, 1);
    if (a.hurtT > 0) {
      const hp3 = 1 - a.hurtT / 0.68;
      rot += Math.PI * 2 * (1 - Math.pow(1 - hp3, 2)) * dive.player.facing;
    }
    /* 速度倾斜（第4条）+ 负重下沉（第11条）：纵向速度决定俯仰，负重越大下沉倾角越大。
     * 漂浮时不叠加（见上方头注）：入水速度倾斜会把仰角顶过头。 */
    const isFloating = a.state === 'surface-float';
    if (!isFloating) {
      rot += clamp(dive.player.vy / 900, -0.38, 0.38) * 0.8;
      rot += 0.24 * (a.carryRatio || 0);
    }
    if (a.turnT > 0) {
      const sq = Math.sin((1 - a.turnT / 0.27) * Math.PI);
      sx *= 1 - 0.22 * sq; sy *= 1 + 0.1 * sq;
    }
    if (a.toolT > 0) rot += Math.sin((1 - a.toolT / 0.52) * Math.PI) * 0.7 * dive.player.facing;
    if (a.bumpT > 0) { const bp = a.bumpT / 0.33; sx *= 1 - 0.12 * bp; sy *= 1 + 0.08 * bp; }
    if (a.state === 'floor') {
      sy *= 0.92; rot += 0.12;
      /* 站立回望（#146）：贴台面时若有鲨在屏，绘制层把头身朝鲨侧偏转（lookAtShark 由 updatePlayerAnim 更新）；
       * 无专用回望帧组，以偏转+停帧近似，帧组到位后只替换此处偏转来源。 */
      if (a.lookAtShark) rot += a.lookAtShark * 0.3 * dive.player.facing;
    }
    if (a.dashT > 0) sx *= 1.06;
    if (a.recoilT > 0) { const rk = clamp(a.recoilT / 0.33, 0, 1); dx += (a.recoilX || 0) * rk; dy += (a.recoilY || 0) * rk; }
    if (a.dryT > 0) rot += Math.sin((0.38 - a.dryT) * 36) * 0.06;
    if (a.splashT > 0) rot += 0.35 * (a.splashT / 0.38) * dive.player.facing;
    ctx.save();
    ctx.translate(Math.round(dive.player.x + dx), Math.round(dive.player.y + dy));
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    /* 渲染管线统一（方案 a）：上方旋转与 sx/sy 拉伸（含冲刺 1.06 倍、转向挤压、
     * 悬停呼吸、落地压扁）保留在本地 ctx 上，deps.actors.drawCharacter 的 opts 没有
     * sx/sy 拉伸口、无法等价表达，故只经 deps.actors.characterFrame 按人物+状态取帧
     * 再走与 drawSprite 相同的像素绘制（模型键与 swim 段查 character-config 唯一表，
     * 本场景不得直写 chars: 键）；取不到帧时回退 drawSprite 的占位。 */
    const daveFlip = dive.player.facing > 0;
    let daveCv: HTMLCanvasElement | null = null;
    if (deps.actors && typeof deps.actors.characterFrame === 'function') {
      try { daveCv = deps.actors.characterFrame('dave', 'swim', 120, 96, a.frameTime == null ? dive.elapsed : a.frameTime, 'diving'); } catch (e) { daveCv = null; }
    }
    if (daveCv) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (daveFlip) ctx.scale(-1, 1);
      const drewPx = (deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, daveCv, 0, 0, daveCv.width, daveCv.height, -60, -48, 120, 96));
      if (!drewPx) ctx.drawImage(daveCv, -60, -48, 120, 96);
      ctx.restore();
    } else {
      /* 取不到潜泳帧时只落统一占位（标签走人物名，不断言模型键）：潜泳状态的
       * 占位尺寸与正常帧同为 120×96，位置与像素口径与 drawSprite 一致。 */
      deps.actors.drawPlaceholder(ctx, 0, 0, 120, 96, 'dave·swim');
    }
    ctx.restore();
  }

  /* drawFish — 鱼类与 Boss 本体（第31-49条）：
   * 物种近似一览（均无新帧组，靠变换+特效）：水母脉冲缩放（33）、河豚等比胀大+立刺（40）、
   * 鱿鱼喷墨拉伸（41）、鮟鱇头灯光点（42）、灯笼鱼腹部光点行（43）、
   * 海马直立旋转 -1.15rad+高频帧（44，翻转时反号）、皇带鱼正弦剪切波浪（45）。 */
  function drawFish(ctx: CanvasRenderingContext2D, f: FishEntity): void {
    const headDir = f.flip ? 1 : -1;
    let sx = 1, sy = 1, rot = f.tilt || 0, ox = 0, oy = 0;
    const inf = f.inflateT || 0;
    if (f.id === 'jellyfish') { const pu = 1 + Math.sin(f.t * 1.8) * 0.13; sx *= pu; sy *= 2 - pu; }
    if (inf > 0.02) { const sc = 1 + 0.5 * inf; sx *= sc; sy *= sc; }
    if ((f.id === 'squid' || f.id === 'vampiresquid') && f.inkT > 0) sx *= 1.18;
    if (f.id && f.id.indexOf('seahorse') >= 0) rot += f.flip ? -1.15 : 1.15;
    if (f.asleep) { rot += 0.45; sy *= 0.94; oy += 3; }
    if (f.wakeT > 0) rot += (1 - f.wakeT / 1.2) * Math.PI * 1.4;
    if (f.struggleT > 0) ox += Math.sin(f.t * 16) * 3.5 * clamp(f.struggleT / 1.05, 0, 1); // 挣扎抖动：ω=16（周期约 0.39 秒），原 24 的高频持续抖动读成震颤
    if (f.behavior === 'dash' && f.state === 'windup') { sx *= 0.9; sy *= 0.94; rot += -headDir * 0.18; }
    if (f.behavior === 'dash' && f.state === 'charge') sx *= 1.08;
    if (f.isBoss) {
      if (f.state === 'enter') { const ep = clamp((f.stateT || 0) / 1.2, 0, 1); sx *= 0.86 + 0.14 * ep; sy *= 0.86 + 0.14 * ep; }
      if (f.state === 'telegraph') { const tp = clamp((f.stateT || 0) / 0.7, 0, 1); sx *= 1 - 0.07 * tp; sy *= 1 - 0.05 * tp; }
      if (f.state === 'rage') { const pu2 = 1 + Math.sin(f.t * 6) * 0.05; sx *= pu2; sy *= pu2; rot += 0.3; }
      if (f.state === 'dying') {
        const dp = clamp((f.stateT || 0) / 1.65, 0, 1);
        rot += dp * Math.PI * 0.9 * (f.flip ? -1 : 1);
      }
    }
    ctx.save();
    ctx.translate(f.x + ox, f.y + oy);
    if (f.id === 'oarfish') ctx.transform(1, Math.sin(f.t * 3.3) * 0.22, 0, 1, 0, 0);
    ctx.rotate(rot);
    ctx.scale(sx, sy);
    if (f.isBoss && f.phaseFxT > 0) {
      ctx.globalAlpha = clamp(f.phaseFxT / 1.65, 0, 1) * 0.35;
      ctx.fillStyle = '#ffcf5c';
      ctx.beginPath(); ctx.ellipse(0, 0, f.w * 0.62, f.h * 0.78, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (f.isBoss && f.state === 'rage') {
      /* 眩晕破防窗口（第48条）：rage 硬直即破防窗口，头顶三颗旋星 + 上方低头姿态（rot+0.3）让窗口可读。 */
      ctx.fillStyle = '#ffe9a3';
      for (let i = 0; i < 3; i++) {
        const aa = (f.animTime || 0) * 3 + i * 2.09;
        ctx.beginPath();
        ctx.arc(Math.cos(aa) * f.w * 0.28, -f.h * 0.72 + Math.sin(aa) * 9, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (f.isBoss && f.state === 'telegraph' && Math.floor(f.t * 4) % 2 === 0) ctx.globalAlpha = 0.6; // 蓄力闪烁从 0.33 秒一轮放慢到 0.5 秒，仍是明确的攻击预警但不再频闪
    if (f.isBoss && f.state === 'dying') ctx.globalAlpha = 1 - clamp((f.stateT || 0) / 1.65, 0, 1) * 0.35;
    drawSprite(ctx, 'fish:' + f.id, 0, 0, f.w, f.h, f.flip, f.animTime != null ? f.animTime : dive.elapsed, 8);
    ctx.globalAlpha = 1;
    /* 鲨背常驻红瞄准点（#137，原作图02鱼背红点）：Boss 位 greatwhite 与野游鲨同挂常驻小红点；
     * Boss 蓄力提示仍走 windup/telegraph 分支，两者分开不混读。 */
    if (f.id === 'greatwhite' && (f.isBoss || f.patrolShark)) {
      ctx.fillStyle = '#e53935';
      ctx.beginPath();
      ctx.arc(-f.w * 0.05, -f.h * 0.42, SHARK_TARGET_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(-f.w * 0.05, -f.h * 0.42, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (f.flashT > 0) {
      ctx.globalAlpha = clamp(f.flashT / 0.45, 0, 1) * 0.75;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(0, 0, f.w * 0.42, f.h * 0.42, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (f.behavior === 'dash' && f.state === 'windup') {
      /* 鳃盖张开（第34条）：蓄力期在头部后侧画一道张开的鳃盖弧线，随蓄力进度张得更开。 */
      const gp = clamp((f.stateT || 0) / 0.5, 0, 1);
      ctx.strokeStyle = 'rgba(255,120,120,' + (0.4 + gp * 0.5).toFixed(2) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(headDir * f.w * 0.18, 0, f.h * (0.28 + gp * 0.18), headDir > 0 ? 2.4 : -0.7, headDir > 0 ? 3.9 : 0.7);
      ctx.stroke();
    }
    if (f.id === 'pufferfish' && inf > 0.35) {
      ctx.strokeStyle = 'rgba(255,233,163,' + inf.toFixed(2) + ')';
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i++) {
        const aa = i / 10 * Math.PI * 2 + f.t * 0.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(aa) * f.w * 0.3, Math.sin(aa) * f.h * 0.3);
        ctx.lineTo(Math.cos(aa) * f.w * 0.52, Math.sin(aa) * f.h * 0.52);
        ctx.stroke();
      }
    }
    if (f.netT > 0) {
      /* 罩网（第23条）：先由小胀大覆盖鱼身、再收紧并随扑腾微颤；网丝用椭圆+十字线近似。 */
      const np = clamp(1 - f.netT / 10, 0, 1);
      const rs = np < 0.15 ? 0.3 + (np / 0.15) * 0.9 : 1.2 - 0.25 * ((np - 0.15) / 0.85) + Math.sin(f.t * 5.4) * 0.035;
      ctx.strokeStyle = 'rgba(160,240,255,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, f.w * 0.55 * rs, f.h * 0.62 * rs, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-f.w * 0.55 * rs, 0); ctx.lineTo(f.w * 0.55 * rs, 0);
      ctx.moveTo(0, -f.h * 0.62 * rs); ctx.lineTo(0, f.h * 0.62 * rs);
      ctx.stroke();
    }
    if (f.id === 'lanternfish') {
      for (let i = 0; i < 5; i++) {
        const al2 = 0.3 + 0.7 * Math.max(0, Math.sin(f.t * 2.4 - i * 1.2));
        ctx.fillStyle = 'rgba(160,255,214,' + al2.toFixed(2) + ')';
        ctx.beginPath();
        ctx.arc(-f.w * 0.3 + i * f.w * 0.15, f.h * 0.26, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (f.id === 'anglerfish') {
      const lx = headDir * f.w * 0.36, ly = -f.h * 0.52 + Math.sin(f.t * 1.32) * f.h * 0.08;
      ctx.strokeStyle = 'rgba(180,220,255,0.7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(headDir * f.w * 0.2, -f.h * 0.3); ctx.lineTo(lx, ly); ctx.stroke();
      const pulse = 0.55 + 0.3 * Math.sin(f.t * 1.8);
      const lg = ctx.createRadialGradient(lx, ly, 1, lx, ly, 20);
      lg.addColorStop(0, 'rgba(220,245,255,' + pulse.toFixed(2) + ')');
      lg.addColorStop(1, 'rgba(220,245,255,0)');
      ctx.fillStyle = lg;
      ctx.beginPath(); ctx.arc(lx, ly, 20, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    if (f.asleep) {
      /* 麻醉倒计时（第24条）：头顶细条随 sleepT 见底，配合既有 💤 标记读出渐变状态。 */
      const bw2 = 44, ratio = clamp((f.sleepT || 0) / 10, 0, 1);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(f.x - bw2 / 2, f.y - f.h / 2 - 22, bw2, 5);
      ctx.fillStyle = '#9fe8ff';
      ctx.fillRect(f.x - bw2 / 2, f.y - f.h / 2 - 22, bw2 * ratio, 5);
    }
  }

  /* drawGhosts — 捕获飞包影与死亡翻肚影（第38/50条）与无人机卷吸影（第25条）。 */
  function drawGhosts(ctx: CanvasRenderingContext2D): void {
    for (const g of dive.capGhosts) {
      const prog = clamp(g.t / g.dur, 0, 1);
      const ease = prog * prog * (3 - 2 * prog);
      let gx = g.ox, gy = g.oy, sc = 1, rot = 0, alpha = 1;
      if (g.kind === 'bag' && dive.player) {
        gx = g.ox + (dive.player.x + 26 - g.ox) * ease;
        gy = g.oy + (dive.player.y - 6 - g.oy) * ease - Math.sin(prog * Math.PI) * 42;
        sc = 1 - prog * 0.82; rot = prog * Math.PI * 2;
      } else if (g.kind === 'drone') {
        gy = g.oy - prog * 260; sc = 1 - prog * 0.55; rot = prog * Math.PI * 1.5;
      } else if (g.kind === 'corpse') {
        gx = g.ox + prog * 16; gy = g.oy - prog * 26 + Math.sin(g.t * 1.8) * 3;
        rot = ease * Math.PI; alpha = 1 - prog * 0.55;
      }
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(gx, gy);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      drawSprite(ctx, 'fish:' + g.id, 0, 0, g.w, g.h, prog > 0.5, dive.elapsed, 8);
      ctx.restore();
    }
  }

  /* drawFxLayer — 涟漪/近战弧光/枪口火光/火花（第2/21/22/30条），队列由 updateFx 推进。 */
  function drawFxLayer(ctx: CanvasRenderingContext2D): void {
    for (const r of dive.ripples) {
      const prog = clamp(r.t / r.dur, 0, 1);
      ctx.globalAlpha = (1 - prog) * 0.7;
      ctx.strokeStyle = '#dff6ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, Math.max(1, r.maxR * prog), Math.max(1, r.maxR * prog * 0.32), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const m of dive.meleeArcs) {
      const prog = clamp(m.t / 0.45, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - prog) * 0.9;
      ctx.translate(m.x, m.y);
      ctx.rotate(m.a);
      ctx.strokeStyle = '#bff1ff'; ctx.lineWidth = 11;
      ctx.beginPath(); ctx.arc(0, 0, 76, -0.95, 0.95); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, 76, -0.7, 0.7); ctx.stroke();
      ctx.restore();
    }
    for (const m of dive.muzzleFx) {
      const prog = clamp(m.t / 0.27, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - prog);
      ctx.translate(m.x, m.y);
      ctx.rotate(m.a);
      if (m.kind === 'gun') {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const rr2 = i % 2 === 0 ? 30 * (1 - prog * 0.4) : 13;
          const aa2 = i / 8 * Math.PI * 2;
          if (i === 0) ctx.moveTo(Math.cos(aa2) * rr2, Math.sin(aa2) * rr2);
          else ctx.lineTo(Math.cos(aa2) * rr2, Math.sin(aa2) * rr2);
        }
        ctx.closePath(); ctx.fill();
      } else {
        ctx.strokeStyle = '#bfe9ff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 7 + prog * 9, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    for (const sm of dive.sparkFx) {
      const prog = clamp(sm.t / 0.5, 0, 1);
      ctx.save();
      ctx.globalAlpha = (1 - prog) * 0.9;
      ctx.translate(sm.x, sm.y);
      ctx.rotate(sm.a + Math.PI);
      ctx.strokeStyle = '#ffb347'; ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(16 + prog * 8, i * 9);
        ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  return { drawSprite, drawFish, drawGhosts, drawPlayer, drawFxLayer, roundRect };
}

export type DivingSprites = ReturnType<typeof createDivingSprites>;
