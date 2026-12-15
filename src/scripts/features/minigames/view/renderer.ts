import type { PlayStateMap } from '../model/plays.ts';
import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import { W, H } from '../model/config.ts';
import type { MinigamesQueries } from '../model/queries.ts';
import type { MinigamesSession } from '../model/session.ts';

export function createMinigamesRenderer(
  round: SceneView<MinigamesSession>,
  queries: MinigamesQueries,
  deps: Pick<DrawingPorts, 'actors' | 'data'>,
) {
  const { clamp } = queries;

  function renderRunner(ctx: CanvasRenderingContext2D, state: SceneView<PlayStateMap['jump']>) {
    ctx.fillStyle = '#0a3d5c'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1b4f72'; ctx.fillRect(0, H - 120, W, 120);
    // 障碍：保留原矩形打法边界，只补箱面分色与描边，让它读起来是
    // 可跳箱子而不是一整块红色遮罩；尺寸/落点与旧绘制逐像素一致。
    for (const o of state.obstacles) {
      const oy = H - 120 - o.h;
      ctx.fillStyle = '#b5453c'; ctx.fillRect(o.x, oy, o.w, o.h);
      ctx.fillStyle = '#d97b6a'; ctx.fillRect(o.x, oy, o.w, Math.min(10, o.h));
      ctx.strokeStyle = '#5c211c'; ctx.lineWidth = 3; ctx.strokeRect(o.x, oy, o.w, o.h);
      ctx.strokeStyle = 'rgba(92,33,28,0.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(o.x, oy + o.h); ctx.lineTo(o.x + o.w, oy); ctx.stroke();
    }
    /* 障碍画在玩家之前：跳跃中与箱子重叠时人应盖住箱子（人在空中、箱子在地面平面之后），旧版障碍后画会把人藏到箱子后面；金币留在最后画，吃币一帧不被箱子挡。 */
    // 玩家：Dave 日常模型。feet 锚在玩家 x 与脚底 y+50（旧色块底边），
    // 模型尺寸只是画面放大量，不进入碰撞——碰撞仍用旧 40×50 判定盒。
    // 地面时 pose='walk' 且 state='daily'（模型朝左，跑酷向右跑所以 flip:true：
    // 旧版漏传 flip 使戴夫倒着跑，与障碍滚动方向相反）；空中切 jump 段
    // （收腿抬臂恒定姿），tSec 传场景钟 t 而非冻结的 walkT——jump 段姿势
    // 与相位无关，喂任何相位都同姿，所以过渡是「脚步姿势→悬空姿势」的
    // 单次切换而不是相位冻结。落地后 walkT 从冻结相位续跑，起跳前步态不跳变。
    // st.speed 起始 380 px/s 且每秒 +8，滚动速度远大于按步长标定的一轮
    // 行进距离，残余滑步是可接受的取舍——speed 同时决定障碍横移与本局
    // 难度，不在此为贴合步态而改动。
    if (deps.actors && typeof deps.actors.drawCharacter === 'function') {
      const airborne = !state.player.onGround;
      deps.actors.drawCharacter(ctx, 'dave', airborne ? 'jump' : 'walk', {
        state: 'daily',
        x: state.player.x + 20, y: state.player.y + 50, w: 72, h: 92,
        anchor: 'feet', flip: true,
        tSec: airborne ? round.t : (state.walkT || 0),
        transition: true, transKey: 'runnerDave',
        shadow: state.player.onGround,
      });
    }
    // 金币：统一走星形图标入口（模型→SVG→占位三级回退由 Actors 内部处理）。
    // drawIcon 是 topleft 锚：给 (x-17, y-17) 让图标中心落在旧金币圆心上，
    // 34px 只是视觉边界，吃币判定仍在 updateRunner 里按中心点 40/50 距离。
    for (const c of state.coins) {
      if (deps.actors && typeof deps.actors.drawIcon === 'function') {
        deps.actors.drawIcon(ctx, 'ui:icon_star', c.x - 17, c.y - 17, 34, round.t);
      }
    }
    hudText(ctx, "Leah's Run  分数 " + round.score + '  距离 ' + Math.floor(state.dist));
  }

  function renderPet(ctx: CanvasRenderingContext2D, state: SceneView<PlayStateMap['feed']>) {
    ctx.fillStyle = '#123a52'; ctx.fillRect(0, 0, W, H);
    // 宠物：jellyfish 模型自带钟体脉冲动画，并用 sin 把 w/h 一宽一窄 reciprocal
    // 挤压，复现毫米水母「胀—缩」呼吸感。两路同周期：程序化 sin(t×1.8) 周期 3.49 秒，
    // 模型侧以 t×0.57 喂入（水母模型周期 2.0 秒，2.0/0.57≈3.5 秒），原直喂 t 时
    // 模型以 5 倍速于程序化挤压收缩、本体像在抖动。
    // 旧绿色圆盘直径 180，这里取 230×230 居中于旧圆心，视觉略大但不改判定——
    // 本游戏没有位置判定，状态条/喂食键全部不动。squash 只读 t，不写状态。
    if (deps.actors && typeof deps.actors.draw === 'function') {
      const pu = 1 + Math.sin(round.t * 1.8) * 0.13;
      deps.actors.draw(ctx, 'fish:jellyfish', {
        x: W / 2, y: H / 2, w: 230 * pu, h: 230 * (2 - pu), anchor: 'center', tSec: round.t * 0.57,
      });
    }
    // 状态条
    bar(ctx, 60, 60, '饱食', state.hunger); bar(ctx, 60, 100, '心情', state.happy); bar(ctx, 60, 140, '精力', state.energy);
    hudText(ctx, 'GYAO!  1喂食 2玩耍 3睡觉  存活 ' + Math.max(0, Math.ceil(40 - state.ticks)) + 's');
  }

  function renderShooter(ctx: CanvasRenderingContext2D, state: SceneView<PlayStateMap['shoot']>) {
    ctx.fillStyle = '#020a12'; ctx.fillRect(0, 0, W, H);
    if (deps.actors && typeof deps.actors.draw === 'function') {
      const tilt = clamp((state.offsetX || 0) * -0.0016, -0.32, 0.32);
      deps.actors.draw(ctx, 'ui:icon_rocket', {
        x: state.px, y: state.py + 15, w: 64, h: 80, anchor: 'center', rot: tilt, tSec: round.t,
      });
    }
    ctx.fillStyle = '#ffcf5c'; for (const b of state.bullets) ctx.fillRect(b.x - 3, b.y - 10, 6, 16);
    // 敌人：旧红色矩形 40×30 的位置不变，改绘鱼模型居中覆盖其范围。
    // spawn 时写入的 species 决定种类、缺省（旧存档/测试构造）回退 sardine，
    // 敌人下落方向恒向下：模型朝左（HEAD_LEFT=-1）需 rotate 90° 让头朝下，
    // rot=π/2 即上→下（与 canvas rotate 方向：正角顺时针，上箭头转正指下）。
    for (const e of state.enemies) {
      if (deps.actors && typeof deps.actors.draw === 'function') {
        deps.actors.draw(ctx, 'fish:' + (e.species || 'sardine'), {
          x: e.x, y: e.y, w: 56, h: 40, anchor: 'center', rot: Math.PI / 2, tSec: round.t,
        });
      }
    }
    hudText(ctx, 'Space Diver  分数 ' + round.score + '  目标 400');
  }

  function renderTooth(ctx: CanvasRenderingContext2D, state: SceneView<PlayStateMap['tap']>) {
    ctx.fillStyle = '#0d2a3d'; ctx.fillRect(0, 0, W, H);
    // 大白鲨：side-profile 模型朝左（HEAD_LEFT=-1），旧版黄圆牌正好在
    // 屏幕中央 (W/2, 380)、直径 180。把鲨鱼头居中对到黄圆同一锚点、
    // 整鲨约 520×220 横置——头落在牌左、牌数字正压在口腔区，
    // 视觉上是「鲨鱼张口含着牙数牌」。整鲨长尾会穿出左右边距，靠
    // y=380 的深色背景与 hud 顶栏自然裁切（不另加 clip，保持旧牌可读）。
    if (deps.actors && typeof deps.actors.draw === 'function') {
      deps.actors.draw(ctx, 'fish:greatwhite', {
        x: W / 2, y: 380, w: 520, h: 220, anchor: 'center', tSec: round.t,
      });
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#dceef7'; ctx.font = 'bold 28px sans-serif';
    ctx.fillText('鲨鱼牙', W / 2, 160);
    ctx.font = '20px sans-serif'; ctx.fillStyle = '#9fc4d8';
    if (state.phase === 'player') {
      ctx.fillText('对手报了 ' + state.enemyNum + ' 颗牙，按 ' + (4 - state.enemyNum) + ' 回应（数字键 1–4）', W / 2, 250);
      // 数字牌：旧逻辑的黄圆半径 90 还原为「牙数牌」本体，落点/大小与原版
      // 一致（(W/2,380) r=90）。鲨鱼口腔在牌后透出，牌面数字是唯一判读源，
      // 与 tap() 的 need 计算无关。牌面轻度半透让鲨纹透出但数字仍清晰。
      ctx.fillStyle = 'rgba(255,207,92,0.88)'; ctx.beginPath(); ctx.arc(W / 2, 380, 90, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#071a26'; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = '#071a26'; ctx.font = 'bold 48px sans-serif';
      ctx.fillText(String(state.enemyNum), W / 2, 398);
      ctx.font = '18px sans-serif'; ctx.fillStyle = '#dceef7';
      ctx.fillText('剩余 ' + Math.max(0, Math.ceil(state.stateT)) + ' 秒 · 第 ' + (state.round + 1) + '/' + state.roundsTotal + ' 轮', W / 2, 540);
    } else {
      ctx.fillText('准备下一轮…', W / 2, 320);
    }
    ctx.textAlign = 'left';
    hudText(ctx, '鲨鱼牙  分数 ' + round.score + '  第 ' + Math.min(state.roundsTotal, (state.round || 0) + 1) + '/' + state.roundsTotal + ' 轮');
  }

  function renderCrab(ctx: CanvasRenderingContext2D, state: SceneView<PlayStateMap['dodge']>) {
    ctx.fillStyle = '#123a52'; ctx.fillRect(0, 0, W, H);
    // 沙滩（珍珠藏在沙面下，只在猜中时现形）
    ctx.fillStyle = '#c9a86a'; ctx.fillRect(0, H - 120, W, 120);
    if (state.pearl && state.pearl.found) {
      // 珍珠现形：统一走 bubble 图标入口（模型→SVG→占位三级回退由 Actors 处理）。
      // drawIcon 是 topleft 锚：给 (x-16, y-16) 让图标中心落在旧珍珠圆心
      // (pearl.x, H-96) 上，32px 与旧圆直径 32 一致；只在 found 时绘图，
      // 翻沙命中判定（±42px）在 dodgeDig 里，未动。
      if (deps.actors && typeof deps.actors.drawIcon === 'function') {
        deps.actors.drawIcon(ctx, 'ui:icon_bubble', state.pearl.x - 16, H - 96 - 16, 32, round.t);
      }
    }
    // 静止时沿用上一次移动的方向。同一帧重复绘制不能改变下一帧的姿态。
    {
      const facing = state.facing === -1 ? -1 : 1;
      if (deps.actors && typeof deps.actors.draw === 'function') {
        deps.actors.draw(ctx, 'fish:crab', {
          x: state.px, y: H - 50, w: 92, h: 64, anchor: 'center',
          flip: facing < 0, tSec: round.t, shadow: true,
        });
      }
    }
    ctx.fillStyle = '#ff6b6b'; for (const d of state.drops) ctx.fillRect(d.x - 12, d.y - 12, 24, 24);
    for (const p of (state.dust || [])) { ctx.globalAlpha = Math.max(0, 1 - p.t * 2); ctx.fillStyle = '#e8d5a3'; ctx.fillRect(p.x - 14, p.y - 8, 28, 14); ctx.globalAlpha = 1; }
    hudText(ctx, '寄居蟹找珍珠  空格翻沙  分数 ' + round.score + '  剩余 ' + Math.ceil(30 - state.time) + 's');
  }

  function renderCards(ctx: CanvasRenderingContext2D, state: SceneView<PlayStateMap['flip']>) {
    ctx.fillStyle = '#0d2a3d'; ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const c of state.cards) {
      ctx.fillStyle = c.flipped || c.matched ? '#1b4f72' : '#0a3d5c';
      ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = '#3fa9d9'; ctx.lineWidth = 2; ctx.strokeRect(c.x, c.y, c.w, c.h);
      if (c.flipped || c.matched) {
        // 牌面：模型居中在卡牌矩形内，取矩形内缩 12px 的区域（140×120 牌 → 116×96）。
        // tSec 用本局时钟，翻开的牌会有轻微游动相位；无 Actors 时由其内部占位兜底。
        if (deps.actors && typeof deps.actors.draw === 'function') {
          deps.actors.draw(ctx, c.icon, {
            x: c.x + c.w / 2, y: c.y + c.h / 2, w: c.w - 24, h: c.h - 24, anchor: 'center', tSec: round.t,
          });
        }
      }
      else { ctx.font = '40px sans-serif'; ctx.fillStyle = '#3fa9d9'; ctx.fillText('?', c.x + c.w / 2, c.y + c.h / 2); }
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    hudText(ctx, '卡片配对  分数 ' + round.score + '  点击翻牌');
  }

  function renderRace(ctx: CanvasRenderingContext2D, state: SceneView<PlayStateMap['mash']>) {
    ctx.fillStyle = '#0a3d5c'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#1b4f72'; ctx.fillRect(0, H - 120, W, 120);
    // 登记提示：当前参赛海马来自 st.activeSeahorse（start 时按登记册末位
    // 写入），画面左上与顶部进度条同区显示其名——只读展示，登记/发奖
    // 链路在 start()/endGame() 与主模块 registerSeahorse，不在此改动。
    {
      const horseDef = (deps.data && Array.isArray(deps.data.seahorses) && state.activeSeahorse)
        ? deps.data.seahorses.find(h => h && h.id === state.activeSeahorse) : null;
      const label = horseDef ? horseDef.name : (state.activeSeahorse || '未登记');
      ctx.fillStyle = '#dceef7'; ctx.font = '16px sans-serif'; ctx.textAlign = 'left';
      ctx.fillText('参赛海马：' + label, 60, 78);
    }
    // 海马（玩家）：当前登记海马的模型。模型默认朝左（HEAD_LEFT=-1，
    // 朝 -X），竞速方向向右，故 flip=true 让海马朝右；质心取旧黄色块
    // 中心 (185, groundY+60)——旧块 50×60 在 (160, H-170)，其中心即
    // (185, H-140)；地面 H-120 之上留约 20px 水花间隙与 hurdle 高度对齐。
    // 海马模型竖长，取 64×80；滑铲时整只下沉 30px（与旧块 +30 一致），
    // hurdle 判定（120–200 窗口）用的是 hurdle.x 与按键状态，不读绘制位置。
    {
      const hid = state.activeSeahorse || 'csv_seahorse';
      const cx = 185, cy = H - 140 + (state.slide > 0 ? 30 : 0);
      if (deps.actors && typeof deps.actors.draw === 'function') {
        deps.actors.draw(ctx, 'fish:' + hid, {
          x: cx, y: cy, w: 64, h: 80, anchor: 'center', flip: true, tSec: round.t,
        });
      }
    }
    /* 跨栏改在海马之后画：滑铲时海马从栏下钻过，栏杆压住其身上段读作「从栏下擦过」；旧版栏在前、海马盖住栏，像从栏上蹭过去。 */
    // 跨栏（保留：位置仍由 updateRace 的 hurdle.x 驱动，滑铲窗口 120–200 不变）
    if (state.hurdle) { ctx.fillStyle = '#ff6b6b'; ctx.fillRect(state.hurdle.x, H - 160, 20, 50); }
    // 进度条（保留：仍是 pos/3000 的官方进度读数，mash/冲线结算不变）
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(60, 40, W - 120, 16);
    ctx.fillStyle = '#7ce495'; ctx.fillRect(60, 40, (W - 120) * clamp(state.pos / 3000, 0, 1), 16);
    hudText(ctx, '海马赛跑  连打空格 + ↓滑铲  进度 ' + Math.floor(clamp(state.pos / 3000, 0, 1) * 100) + '%');
  }

  function hudText(ctx: CanvasRenderingContext2D, text: string) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0, 0, W, 34);
    ctx.fillStyle = '#dceef7'; ctx.font = 'bold 18px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(text, 16, 24);
  }

  function bar(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, val: number) {
    ctx.fillStyle = '#dceef7'; ctx.font = '16px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(label, x, y + 14);
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(x + 60, y, 200, 18);
    ctx.fillStyle = val > 30 ? '#7ce495' : '#ff6b6b'; ctx.fillRect(x + 60, y, 200 * clamp(val / 100, 0, 1), 18);
  }

  function drawCountdown(ctx: CanvasRenderingContext2D) {
    if (round.finished || round.cntT >= 1.58) return;
    const step = 0.53;
    const n = 3 - Math.floor(round.cntT / step);
    if (n < 1) return;
    const local = (round.cntT % step) / step;           // 0→1 本数字的一拍
    const ease = 1 - Math.pow(1 - local, 2);      // 缓出
    const scale = 1.35 - 0.35 * ease;             // 每拍从大弹回正常
    const alpha = round.cntT > 1.28 ? Math.max(0, 1 - (round.cntT - 1.28) / 0.3) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(W / 2, H / 2 - 60);
    ctx.scale(scale, scale);
    ctx.font = '900 110px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(2,20,32,0.85)';
    ctx.strokeText(String(n), 0, 0);
    ctx.fillStyle = '#ffcf5c';
    ctx.fillText(String(n), 0, 0);
    ctx.restore();
  }

  function render(ctx: CanvasRenderingContext2D): void {
    const state = round.play?.state;
    if (!state) return;
    switch (state.control) {
      case 'jump': renderRunner(ctx, state); break;
      case 'feed': renderPet(ctx, state); break;
      case 'shoot': renderShooter(ctx, state); break;
      case 'tap': renderTooth(ctx, state); break;
      case 'dodge': renderCrab(ctx, state); break;
      case 'flip': renderCards(ctx, state); break;
      case 'mash': renderRace(ctx, state); break;
    }
    drawCountdown(ctx);
  }

  return render;
}
