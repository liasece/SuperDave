import { VENTS, WORLD_W, WORLD_H, SURFACE_Y, PLAYER_TERRAIN_MARGIN, MAX_DIVE_Y, reefAt } from '../../../data/reef.ts';
import { W, H, SURFACE_CLAMP_TOP } from '../model/config.ts';
import type { DivingQueries } from '../model/queries.ts';
import type { DivingSession } from '../model/session.ts';
import type { DivingEffects } from './effects.ts';
import type { DivingOutcome } from './outcome.ts';
import type { DivingPopulation } from './population.ts';

export function createDivingMotion(
  dive: DivingSession,
  queries: DivingQueries,
  { finish }: Pick<DivingOutcome, 'finish'>,
  { burst, spawnRipple }: DivingEffects,
  population: Pick<DivingPopulation, 'clampToPlatformTop'>,
) {
  const { currentAt, derived, clamp, dampK } = queries;
  const { clampToPlatformTop } = population;

  function spawnSnow() {
    dive.snow = [];
    for (let i = 0; i < 90; i++) {
      dive.snow.push({
        x: dive.effect() * WORLD_W, y: dive.effect() * WORLD_H,
        r: 1 + dive.effect() * 2.2, ph: dive.effect() * 6.28,
        layer: 0.4 + dive.effect() * 0.6,
      });
    }
  }

  /* updateFx — 特效队列统一推进（每帧由 update 调用）：
   * 涟漪/飞包影/弧光/火光/火花/光柱/横幅/海洋雪/热泉气泡（第2/50/57/53/54/61条）。
   * 区域横幅在这里监测深度带切换并触发，绘制在 render 末尾的 canvas 文字层。 */
  function updateFx(dt: number): void {
    dive.animT += dt;
    for (const r of dive.ripples) r.t += dt;
    dive.ripples = dive.ripples.filter(r => r.t < r.dur);
    for (const g of dive.capGhosts) g.t += dt;
    dive.capGhosts = dive.capGhosts.filter(g => g.t < g.dur);
    for (const m of dive.meleeArcs) m.t += dt;
    dive.meleeArcs = dive.meleeArcs.filter(m => m.t < 0.45);
    for (const m of dive.muzzleFx) m.t += dt;
    dive.muzzleFx = dive.muzzleFx.filter(m => m.t < 0.27);
    for (const m of dive.sparkFx) m.t += dt;
    dive.sparkFx = dive.sparkFx.filter(m => m.t < 0.5);
    for (const b of dive.chestBeams) b.t += dt;
    dive.chestBeams = dive.chestBeams.filter(b => b.t < 1.9);
    if (dive.ropeState) {
      dive.ropeState.t -= dt;
      if (dive.ropeState.t <= 0 || !dive.ropeState.fish || dive.ropeState.fish.dead) dive.ropeState = null;
    }
    dive.photoFlashT = Math.max(0, dive.photoFlashT - dt);
    dive.droneFxT = Math.max(0, dive.droneFxT - dt);
    if (dive.photoPreview) { dive.photoPreview.t -= dt; if (dive.photoPreview.t <= 0) dive.photoPreview = null; }
    updateSilhouettes(dt); // 剪影层位移（#150）：只横游，调用在 updateFx 统一推进
    /* 海洋雪（第54条）：随水流缓慢漂浮，超出相机范围就绕回另一侧，保持密度恒定。 */
    for (const sn of dive.snow) {
      sn.y += (5 + sn.layer * 9) * dt;
      sn.x += (currentAt(sn.y) * 0.6 + Math.sin(dive.animT * 0.3 + sn.ph) * 4) * dt;
      if (sn.x < dive.camera.x - 90) sn.x += W + 180;
      if (sn.x > dive.camera.x + W + 90) sn.x -= W + 180;
      if (sn.y < dive.camera.y - 90) sn.y += H + 180;
      if (sn.y > dive.camera.y + H + 90) sn.y -= H + 180;
    }
    /* 热泉气泡柱（第61条）：三处海底裂口定期冒泡，水温扰动只影响气泡与雪粒观感。 */
    if (dive.effect() < dt * 7) {
      const { x: vx, y: vTop } = VENTS[Math.floor(dive.effect() * VENTS.length)];
      if (Math.abs(vx - (dive.camera.x + W / 2)) < W / 2 + 60) {
        dive.bubbles.push({ x: vx + (dive.effect() - 0.5) * 34, y: vTop - 8, r: 2 + dive.effect() * 3, vy: 75 + dive.effect() * 45, life: 4.8, seed: dive.effect() * 6.28 });
      }
    }
  }

  /* updatePlayerAnim — 戴夫动画状态机（第1-18条的表现层）：
   * 状态优先级：死亡上浮 > 水面漂浮 > 贴底 > 悬停 > 冲刺 > 缺氧 > 负重 > 游泳。
   * 此函数只更新动画计时与帧钟（frameTime 按速度/状态变速累积；有效帧率=速率×12，休闲节奏目标：游泳约6fps、悬停约1fps、冲刺约9-10fps），
   * 不改任何氧气/血量/速度数值；缺氧「动作变慢20%」只落在帧钟上。
   * 新帧组近似：漂浮无专用帧，用 drawPlayer 的仰倾+波浪升沉+慢帧率近似（见该处注释）。 */
  function updatePlayerAnim(dt: number, d: ReturnType<typeof derived>, ax: number, ay: number, dashMul: number): void {
    const a = dive.player.anim; if (!a) return;
    const atSurface = dive.player.y <= SURFACE_Y + 26;
    const standingPf = reefAt(dive.player.x, dive.player.y + PLAYER_TERRAIN_MARGIN);
    // 贴地判定锚到脚下那块石台顶（standingPf.ty），不是全列最浅面：桥下穿游贴低 ledge 时不会误判贴桥面。
    const onFloor = !!standingPf && dive.player.y >= standingPf.ty - PLAYER_TERRAIN_MARGIN - 6;
    const hasInput = ax !== 0 || ay !== 0;
    const o2Ratio = dive.player.oxygenMax > 0 ? dive.player.oxygen / dive.player.oxygenMax : 1;
    a.carryRatio = d.carryCap > 0 ? clamp((dive.save.carryWeight || 0) / d.carryCap, 0, 1) : 0;
    let st = 'swim';
    if (a.deadT > 0) st = 'dead-float';
    else if (atSurface) st = 'surface-float';
    else if (onFloor) st = 'floor';
    else if (!hasInput && Math.hypot(dive.player.vx, dive.player.vy) < 40) st = 'hover';
    else if (dashMul > 1) st = 'dash';
    else if (o2Ratio < 0.15) st = 'low-oxygen';
    else if (a.carryRatio > 0.8) st = 'heavy';
    if (st !== a.state) { a.state = st; a.stateT = 0; } else a.stateT += dt;
    /* 转向预摆（第5条）：朝向反转时给 0.18s 计时，绘制层在此期间挤压缩放掩盖翻面跳变。 */
    if (ax !== 0) {
      const nf = ax > 0 ? 1 : -1;
      if (nf !== a.prevFacing) a.turnT = 0.27;
      a.prevFacing = nf;
    }
    a.turnT = Math.max(0, a.turnT - dt);
    a.hurtT = Math.max(0, a.hurtT - dt);
    a.dryT = Math.max(0, a.dryT - dt);
    a.recoilT = Math.max(0, a.recoilT - dt);
    a.toolT = Math.max(0, a.toolT - dt);
    a.bumpT = Math.max(0, a.bumpT - dt);
    a.bumpCd = Math.max(0, a.bumpCd - dt);
    a.splashT = Math.max(0, a.splashT - dt);
    a.surfCd = Math.max(0, a.surfCd - dt);
    if (a.dashT > 0) a.dashT = Math.max(0, a.dashT - dt);
    /* 帧钟变速（第6条）：水平速度决定基础节奏；垂直方向上浮加快、下潜变慢，
     * 传达努力程度；悬停/漂浮/贴底静止时几乎停帧，对应「静止就该像静止」。 */
    const sp = Math.hypot(dive.player.vx, dive.player.vy);
    let rate = 0.3 + clamp(sp / Math.max(1, d.speed), 0, 1.4) * 0.55;
    if (st === 'dash') rate = 1.2;             // 冲刺独立高档：周期 1.08/1.2≈0.9 秒一轮（约 2.2 蹬/秒）
    else if (st === 'hover') rate = 0.08;      // 悬停：近停，周期放大约 13 倍
    else if (st === 'surface-float') rate = 0.2;
    else if (st === 'floor') rate = hasInput ? 0.42 : 0.05;
    else if (st === 'dead-float') rate = 0.02;
    if (ay < 0) rate *= 1.25; else if (ay > 0) rate *= 0.8;
    if (o2Ratio < 0.15 && st !== 'dead-float') rate *= 0.8;
    a.frameTime += dt * rate;
    /* 冲刺尾迹（第7条）：气泡尾随身体后方生成，冲刺结束后自然消散。 */
    if (st === 'dash') {
      a.dashT = 0.45;
      if (dive.effect() < 0.75 * dt * 60) {   // 每秒概率恒定（dt 乘概率），不再每帧 75%
        dive.bubbles.push({ x: dive.player.x - dive.player.facing * (26 + dive.effect() * 22), y: dive.player.y + (dive.effect() - 0.5) * 30, r: 1.5 + dive.effect() * 3, vy: 26 + dive.effect() * 30, life: 1.2, seed: dive.effect() * 6.28 });
      }
    }
    /* 破水入水（第2条）与冲出水面（第1条）的涟漪触发：穿过水面线时扩散，贴面时小圈。 */
    if (a.wasSurface && !atSurface && dive.player.y > SURFACE_Y + 56) {
      spawnRipple(dive.player.x, SURFACE_Y + 2, 62);
      burst(dive.player.x, SURFACE_Y + 2, '#dff6ff', 9);
      a.splashT = 0.38;
    }
    if (!a.wasSurface && atSurface && a.surfCd <= 0) {
      spawnRipple(dive.player.x, SURFACE_Y + 2, 42);
      a.surfCd = 1.8;
    }
    a.wasSurface = atSurface;
    /* 贴底停靠（第12条）与踢沉积物（第56条）：落地瞬间扬尘，贴底移动时持续轻扬。 */
    if (onFloor && !a.wasFloor && dive.player.vy > 30) {
      for (let i = 0; i < 10; i++) {
        dive.particles.push({ x: dive.player.x + (dive.effect() - 0.5) * 76, y: standingPf.ty - 8, vx: (dive.effect() - 0.5) * 90, vy: -8 - dive.effect() * 34, life: 1.05 + dive.effect() * 0.75, color: '#c2b280', r: 2.5 + dive.effect() * 4, drag: 2.2 });
      }
    }
    if (onFloor && hasInput && Math.abs(dive.player.vx) > 60) {
      a.dustT -= dt;
      if (a.dustT <= 0) {
        a.dustT = 0.14;
        dive.particles.push({ x: dive.player.x - dive.player.facing * 18, y: standingPf.ty - 6, vx: -dive.player.facing * 24, vy: -10 - dive.effect() * 18, life: 1.2, color: '#c2b280', r: 2 + dive.effect() * 3, drag: 2.2 });
      }
    }
    a.wasFloor = onFloor;
    {
      let look = 0;
      if (onFloor) {
        for (const f of dive.fishes) {
          if (f.isBoss || f.patrolShark) { look = 1; break; }
        }
      }
      a.lookAtShark = (a.lookAtShark || 0) + ((look ? 1 : 0) - (a.lookAtShark || 0)) * dampK(dt, 5);
    }
    /* 呼吸气泡节律（第18条）：水下约4s一串小气泡，缺氧时缩短到1.6s。 */
    a.breathT -= dt;
    if (a.breathT <= 0 && st !== 'dead-float') {
      a.breathT = o2Ratio < 0.15 ? 2.4 : 6;   // 呼吸周期按约六成角频率同步延长（仅视觉气泡节律，不动氧气数值）
      for (let i = 0; i < 3; i++) {
        dive.bubbles.push({ x: dive.player.x + dive.player.facing * 22, y: dive.player.y - 26 - i * 7, r: 1.6 + dive.effect() * 2.2, vy: 34 + dive.effect() * 22, life: 3.6, seed: dive.effect() * 6.28 });
      }
    }
    /* 水面换气节拍（第10条）：贴水面回氧时周期性扩散小气泡圈，离开水面即停。 */
    if (atSurface && st !== 'dead-float') {
      a.bregT -= dt;
      if (a.bregT <= 0) { a.bregT = 1.3; spawnRipple(dive.player.x, SURFACE_Y + 4, 27); }
    }
    /* 潜水入场（第15条）：0.55 进度时在水面线炸开水花，此后由绘制层抛物线偏移收尾。入场总时长 1.65s（原 1.1s ×1.5）。 */
    if (a.entryT > 0) {
      a.entryT -= dt;
      const prog = 1 - Math.max(0, a.entryT) / 1.65;
      if (prog > 0.55 && !a.entrySplash) {
        a.entrySplash = true;
        spawnRipple(dive.player.x, SURFACE_Y + 2, 66);
        burst(dive.player.x, SURFACE_Y + 2, '#dff6ff', 12);
      }
    }
    /* 手电光锥扫动（第27条）：光锥角平滑追随准星方向，无准星移动时保持朝向水平。 */
    {
      const wx = dive.mouse.x + dive.camera.x, wy = dive.mouse.y + dive.camera.y;
      const target = Math.hypot(wx - dive.player.x, wy - dive.player.y) > 30
        ? Math.atan2(wy - dive.player.y, wx - dive.player.x)
        : (dive.player.facing > 0 ? 0 : Math.PI);
      let diff = target - a.torchAng;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      a.torchAng += diff * dampK(dt, 4.2);
    }
    /* 死亡上浮（第14条）：仰面缓升到水面，动画播完才结算，不在死亡帧瞬切场景。
     * 上浮速度是表现位移（位置仍走 clamp），氧气/血量数值已在 damagePlayer 置零。 */
    if (a.deadT > 0) {
      a.deadT -= dt;
      dive.player.y = clamp(dive.player.y - 35 * dt, SURFACE_CLAMP_TOP, MAX_DIVE_Y);
      clampToPlatformTop(dive.player, PLAYER_TERRAIN_MARGIN);
      burst(dive.player.x + (dive.effect() - 0.5) * 30, dive.player.y - 20, '#bfe9ff', 1);
      if (a.deadT <= 0) finish(true);
    }
  }

  /** 剪影位移：只更新横游与绕屏，不读 terrainY、不进任何命中判定（#152 与实体编队分开）。 */
  function updateSilhouettes(dt: number): void {
    for (const s of dive.silhouettes) {
      s.x += s.vx * dt;
      s.y += Math.sin(dive.elapsed * 0.7 + s.ph) * 6 * dt;
      if (s.x < -60) s.x += WORLD_W + 120;
      if (s.x > WORLD_W + 60) s.x -= WORLD_W + 120;
    }
  }

  function updateParticles(dt: number) {
    updateFx(dt);
    for (const p of dive.particles) {
      /* drag（可选）：沉积物/墨迹/金币用阻力减速，否则沿用原重力上浮口径。 */
      if (p.drag) { const dk = Math.exp(-p.drag * dt); p.vx *= dk; p.vy *= dk; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt; p.life -= dt;
    }
    dive.particles = dive.particles.filter(p => p.life > 0);
    if (dive.effect() < 0.2 * dt * 60) {   // 环境气泡补给：原每帧 20% 改为每秒恒定概率（≈12 次/秒期望）
      dive.bubbles.push({ x: dive.camera.x + dive.effect() * W, y: dive.camera.y + H + 10, r: 2 + dive.effect() * 4, vy: 30 + dive.effect() * 40, life: 9 });
    }
    for (const b of dive.bubbles) {
      /* 上升气泡摆动（第55条）：水流横推 + 正弦侧摆，越接近水面加速越快，
       * 抵达水面线时破裂成涟漪（spawnRipple）并消亡。 */
      b.x += (currentAt(b.y) * 0.5 + Math.sin(dive.animT * 1.8 + (b.seed || 0)) * 15) * dt;
      if (b.y < SURFACE_Y + 130) b.vy += 55 * dt;
      b.y -= b.vy * dt; b.life -= dt;
      if (b.y < SURFACE_Y + 4 && b.life > 0) { spawnRipple(b.x, SURFACE_Y + 2, 13 + b.r * 3); b.life = 0; }
    }
    dive.bubbles = dive.bubbles.filter(b => b.life > 0 && b.y > dive.camera.y - 20);
  }

  return { spawnSnow, updatePlayerAnim, updateParticles };
}

export type DivingMotion = ReturnType<typeof createDivingMotion>;
