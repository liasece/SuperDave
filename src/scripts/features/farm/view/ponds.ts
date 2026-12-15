import type { SceneView } from '../../../support/ports.ts';
import { grain, pool, oval, wash } from '../../../drawing/coast-light.ts';
import type { GameState } from '../../../support/types.ts';
import type { PondEntry } from '../contracts.ts';
import {
  W,
  PLOT_COUNT,
  FISH_WORLD_W,
  TANK_W,
  TANK_H,
  TANK_BOTTOM,
  KELP_WORLD_W,
  BED_W,
  BED_H,
  BED_Y,
  BED3D_W,
  BED3D_H,
  BED3D_BOTTOM,
  POND_TINT,
} from '../model/config.ts';
import type { FarmLayout } from '../model/layout.ts';
import type { FarmQueries } from '../model/queries.ts';
import type { FarmSession } from '../model/session.ts';
import type { FarmBrushes } from './brushes.ts';
import { flowers } from './coast-farm.ts';
import { drawKelpBed, drawCrop as drawCropModel, type KelpCropPainter } from './farm-crops.ts';

export function createFarmPonds(
  farm: SceneView<FarmSession>,
  brushes: FarmBrushes,
  queries: FarmQueries,
  layout: FarmLayout,
) {
  const {
    drawSprite,
    modelFrameOrNull,
    drawModelRect,
    fillRound,
    roundRect,
    strokeRound,
    modelAnchorPx,
    drawText,
  } = brushes;
  const {
    clamp,
    cropDef,
    pondDepth,
    pondAt,
    pondDef,
    fmt,
    num,
    pondCap,
    pondTotal,
    pondFishSummary,
    zoneName,
    plotAt,
    plotInfo,
  } = queries;
  const { visibleInFarm, pondCenterX, plotCenterX } = layout;

  // 排序层逐床绘制，同一帧共用一个绘制器。
  function kelpPainter(ctx: CanvasRenderingContext2D): KelpCropPainter {
    return {
      drawSprite: (key, cx, cy, w, h) => drawSprite(ctx, key, cx, cy, w, h, false),
      elapsed: farm.elapsed,
      pushSparkle: (cx, cy, size) => {
        // 成熟光点由当前绘制时间直接推算。重绘同一帧不再生成额外粒子。
        for (let i = 0; i < 6; i++) {
          const phase = grain(cx + i * 109);
          const age = (farm.elapsed * 0.76 + phase) % 1;
          ctx.save();
          ctx.fillStyle = '#ffe9a8';
          ctx.globalAlpha *= Math.sin(age * Math.PI);
          ctx.beginPath();
          ctx.arc(cx + (phase - 0.5) * size + age * 5, cy - size - age * 34, 1.5 + phase, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      },
      cropName: (cropId) => {
        const def = cropDef(cropId);
        return def ? (def.name || cropId) : '未知作物';
      },
      cropIcon: (cropId) => {
        const def = cropDef(cropId);
        return def && def.icon ? def.icon : null;
      },
    };
  }

  /* 花簇在行走带前方，复用同一个静态模型帧。 */
  function drawFarmForeground(ctx: CanvasRenderingContext2D) {
    wash(ctx, farm.camera.x, 643, W, 77, '#1b543600', '#16392ed6');
    flowers(ctx, modelFrameOrNull('scene:farm_garden', 180, 200), farm.camera.x);
  }

  function drawFarmProps(ctx: CanvasRenderingContext2D) {
    const place = (key: string, cx: number, bottom: number, w: number, h: number) => {
      if (!visibleInFarm(cx, w)) return;
      const cv = modelFrameOrNull(key, w, h);
      if (!cv) return;
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      drawModelRect(ctx, cv, cx - w / 2, bottom - h, w, h);
      ctx.restore();
    };
    if (farm.mode === 'fish') {
      place('scene:farm_pump', pondCenterX(0) - 260, 500, 140, 150);
      place('scene:farm_crates', pondCenterX(5) + 260, 500, 170, 160);
      place('scene:farm_lamp', 60, 500, 52, 127);
      place('scene:farm_lamp', FISH_WORLD_W - 60, 500, 52, 127);
    } else {
      place('scene:farm_pump', plotCenterX(0) - 240, 520, 140, 150);
      place('scene:farm_crates', plotCenterX(PLOT_COUNT - 1) + 240, 520, 170, 160);
      place('scene:farm_lamp', 80, 520, 52, 127);
      place('scene:farm_lamp', KELP_WORLD_W - 80, 520, 52, 127);
    }
  }

  /* 同一深度的池塘共用一份模型。锁定状态仅改变玻璃水色和价签，
   * 鱼的游动区域和名牌位置保留各自的模型锚点。 */
  function drawPondModel(ctx: CanvasRenderingContext2D, i: number, left: number, top: number, locked: boolean): boolean {
    const depth = pondDepth(i);
    const key = 'scene:farm_tank_' + (depth === 'mid' || depth === 'deep' ? depth : 'shallow');
    const cv = modelFrameOrNull(key, TANK_W, TANK_H);
    if (!cv) return false;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    drawModelRect(ctx, cv, left, top, TANK_W, TANK_H);
    if (locked) wash(ctx,left+52,top+98,TANK_W-104,92,'#032c4b85','#153043b8');
    ctx.restore();
    return true;
  }

  function drawOnePond(ctx: CanvasRenderingContext2D, s: SceneView<GameState> | null, i: number) {
      const pond = pondAt(s, i);
      const def = pondDef(i);
      const near = farm.nearIdx === i;
      const selected = farm.panelOpen && ((farm.mode === 'fish' ? farm.sel.fish : farm.sel.kelp) === i);
      const cx = pondCenterX(i);
      const left = cx - TANK_W / 2;
      const top = TANK_BOTTOM - TANK_H;
      const tint = POND_TINT[pondDepth(i)] || POND_TINT.shallow;
      const locked = !pond || !pond.unlocked;
      pool(ctx,cx-16,TANK_BOTTOM-13,181,32,'#2d1f27bc');
      const hasModel = drawPondModel(ctx, i, left, top, locked);

      /* 水箱本体：优先三维模型（drawPondModel 已上图），取不到才走旧手绘整圈。 */
      if (!hasModel) {
        /* 水箱木架：底座横梁 + 两侧立柱 + 顶梁，箱体站在地面上（底边 TANK_BOTTOM） */
        ctx.fillStyle = '#5d4630';
        ctx.fillRect(left - 10, TANK_BOTTOM - 14, TANK_W + 20, 14);
        ctx.fillRect(left - 10, TANK_BOTTOM - 26, 16, 26);
        ctx.fillRect(left + TANK_W - 6, TANK_BOTTOM - 26, 16, 26);
        ctx.fillRect(left - 10, top - 22, TANK_W + 20, 14);
        /* 箱体：深色边框 + 水体渐变，锁定池塘整体去饱和 */
        fillRound(ctx, left, top, TANK_W, TANK_H, 12, locked ? '#33454f' : '#274b5e');
        const wg = ctx.createLinearGradient(left, top, left, TANK_BOTTOM);
        if (locked) { wg.addColorStop(0, '#4a5a61'); wg.addColorStop(1, '#2c3a40'); }
        else { wg.addColorStop(0, tint[0]); wg.addColorStop(1, tint[1]); }
        ctx.fillStyle = wg;
        roundRect(ctx, left + 8, top + 8, TANK_W - 16, TANK_H - 26, 10);
        ctx.fill();
        /* 玻璃高光斜条 */
        ctx.save();
        ctx.globalAlpha = locked ? 0.05 : 0.12;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(left + 46, top + 10);
        ctx.lineTo(left + 96, top + 10);
        ctx.lineTo(left + 40, top + TANK_H - 20);
        ctx.lineTo(left + 10, top + TANK_H - 20);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      if (near || selected) {
        strokeRound(ctx, left + 21, top+9, TANK_W-42, TANK_H-19, 14, '#ffd166', 4);
      }

      /* 该塘的锚点换算在循环开头统一求好：名牌、玻璃净空与信息行共用同一份
       * 画布像素结果，避免同一模型在不同语句里重复换算后漂移。 */
      const plateAnchor = hasModel ? modelAnchorPx('scene:farm_tank_' + pondDepth(i), TANK_W, TANK_H, 'tankNameplate') : null;
      const glassAnchor = hasModel ? modelAnchorPx('scene:farm_tank_' + pondDepth(i), TANK_W, TANK_H, 'tankGlass') : null;
      if (locked) {
        /* 挂锁（程序化矩形锁体 + 弧形锁梁）与解锁价目 */
        const ly = top + TANK_H / 2;
        const cost = def ? fmt(Math.max(0, num(def.unlockCost, 0))) : '?';
        fillRound(ctx,cx-95,ly-28,190,54,10,'#092337dc');
        ctx.strokeStyle = '#ffdb83';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(cx-65,ly-5,8,Math.PI,0);
        ctx.stroke();
        fillRound(ctx,cx-78,ly-6,26,20,4,'#ffcd6b');
        oval(ctx,'#37291e',cx-65,ly+3,3,4);
        drawText(ctx, '解锁 '+cost+' 円',cx+19,ly,17,'#ffda88','center');
      } else {
        const cap = pondCap(i, pond);
        const total = pondTotal(pond);
        drawPondFish(ctx, { i, x: left, y: top, w: TANK_W, h: TANK_H }, pond);
        const waterY = top + (glassAnchor ? glassAnchor.cy : TANK_H*.48);
        pool(ctx,cx,waterY-12,130,47,'#50faff39');
        for (let b=0;b<16;b++) {
          const bx=cx+grain(i*101+b)*203-102+Math.sin(farm.elapsed+b)*3;
          const by=waterY+34-((b*37+farm.elapsed*(16+b))%71);
          oval(ctx,'#d4ffffbc',bx,by,2,2);
        }
        fillRound(ctx,cx-118,top+200,236,50,9,'#092b39e0');
        drawText(ctx, '容量 ' + total + '/' + cap + ' · Lv.' + Math.max(1, num(pond.level, 1)), cx, top+215, 16, '#ffdf92', 'center');
        drawText(ctx, pondFishSummary(pond), cx, top+236, 15, '#c2f6fb', 'center');
      }

      /* 名牌：水箱顶部木牌，池塘名/深度。
       * 模型版文字中心取 tankNameplate 锚点换算出的画布像素，字叠在牌面
       * 空白上；回落手绘版仍画在箱顶上方 56px 的旧位置，两版共用同一句
       * 名牌文字。 */
      const zname = zoneName(pondDepth(i));
      if (hasModel) {
        drawText(ctx, '池塘 ' + (i + 1) + ' · ' + zname, plateAnchor ? left + plateAnchor.cx : cx, top + (plateAnchor ? plateAnchor.cy : TANK_H * 0.102), 16, '#5d4326', 'center');
      } else {
        fillRound(ctx, cx - 92, top - 56, 184, 34, 8, '#7d5c3d');
        strokeRound(ctx, cx - 92, top - 56, 184, 34, 8, '#54402a', 2);
        drawText(ctx, '池塘 ' + (i + 1) + ' · ' + zname, cx, top - 39, 16, '#ffe9b8', 'center');
      }
  }

  const pondSwim: Record<string, { phase: number; speed: number; dir: number; amp: number }> = {};

  function pondSwimOf(cardI: number, fishId: string, slot: number) {
    const key = cardI + ':' + fishId + ':' + slot;
    let s = pondSwim[key];
    if (!s) {
      /* 确定性伪随机相位（不依赖 Math.random）：同一条鱼每次重进场景轨迹一致 */
      let h = 2166136261;
      const str = key;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
      const rnd = ((h >>> 0) % 1000) / 1000;
      s = { phase: rnd * Math.PI * 2, speed: 0.15 + rnd * 0.21, dir: (slot % 2) ? 1 : -1, amp: 14 + rnd * 18 };
      pondSwim[key] = s;
    }
    return s;
  }

  /* 池塘里的成鱼按物种画真实鱼精灵（'fish:<id>'），而不是统一黄椭圆：
   * 鱼带放在水箱中下部（水面之下），最多展示 3 条（物种顺序取存档键序），
   * 鱼带基线由 tank 矩形（世界坐标）推导，镜头平移自动跟随。
   * #87 塘中游动：每条鱼在水箱内做正弦巡游（x 往复、y 浮沉），
   * 朝向随速度方向翻面；成长体型：同种成鱼越多、个体越大（adults 1→72、
   * ≥3→120 的两档整数尺寸，仍为整数倍，落点取整）。
   * 喂食聚拢：feedPulse 命中本塘头 4.5 秒内向塘中心收拢并加速摆动。
   * 仍只展示 3 条、仍按存档键序，不引入新的存档字段。 */
  function drawPondFish(ctx: CanvasRenderingContext2D, card: { i: number; x: number; y: number; w: number; h: number }, pond: SceneView<PondEntry> | null) {
    if (!pond || !pond.fish) return;
    const cardI = card.i;
    const centerX = card.x + card.w / 2;
    const swimTop = card.y + card.h * 0.42;
    const swimBot = card.y + card.h - 58;
    const centerY = (swimTop + swimBot) / 2;
    const feeding = farm.feedPulse.pond === cardI && farm.feedPulse.age < 4.5;
    const feedK = feeding ? Math.max(0, 1 - farm.feedPulse.age / 4.5) : 0;
    /* 展示裁剪（#296）：单种最多露 3 条、全塘随容量滚动（池塘内按时间轮换物种），
     * 不再固定只画前三条掩盖容量 4/6/8 的真实存量。轮换只改展示，不动存档。 */
    const capShown = Math.max(3, Math.min(pondCap(cardI, pond), 9));
    const ids = Object.keys(pond.fish).filter(id => !!pond.fish[id]);
    const rot = ids.length > 1 ? Math.floor(farm.elapsed / 6) % ids.length : 0;
    const ordered = ids.slice(rot).concat(ids.slice(0, rot));
    let slot = 0;
    for (const id of ordered) {
      const e = pond.fish[id];
      if (!e) continue;
      const adults = Math.max(0, num(e.adults, 0));
      const shown = Math.min(3, adults);
      for (let k = 0; k < shown; k++) {
        const sw = pondSwimOf(cardI, id, slot);
        const wob = farm.elapsed * sw.speed * (feeding ? 1.8 : 1) + sw.phase;
        const slotX = card.x + 84 + (slot % 3) * 76;
        const baseX = slot % 3 === 2 ? card.x + card.w - 84 : slotX;
        const baseY = swimTop + (slot % 2) * 26 + Math.floor(slot / 3) * 30;
        let fx = baseX + Math.sin(wob) * sw.amp * sw.dir;
        let fy = baseY + Math.sin(wob * 1.7 + sw.phase) * 5;
        if (feeding) {
          fx += (centerX - fx) * 0.55 * feedK;
          fy += (centerY - fy) * 0.4 * feedK;
        }
        fx = clamp(Math.round(fx), card.x + 62, card.x + card.w - 62);
        fy = clamp(Math.round(fy), swimTop, swimBot);
        const vxSign = Math.cos(wob) * sw.dir >= 0 ? 1 : -1;
        const flip = vxSign > 0;
        const fw = adults >= 3 ? 120 : 72;
        const fh = adults >= 3 ? 72 : 44;
        const drawn = drawSprite(ctx, 'fish:' + id, fx, fy, fw, fh, flip);
        if (!drawn) {
          ctx.save();
          ctx.translate(Math.round(fx), Math.round(fy));
          ctx.scale(flip ? -1 : 1, 1);
          ctx.fillStyle = '#7cc7e8';
          ctx.beginPath();
          ctx.ellipse(0, 0, fw / 2.2, fh / 3.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(28 * (fw / 120), 0);
          ctx.lineTo(44 * (fw / 120), -10 * (fh / 72));
          ctx.lineTo(44 * (fw / 120), 10 * (fh / 72));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        slot++;
        if (slot >= capShown) return;
      }
    }
  }

  function drawOneKelpBed(ctx: CanvasRenderingContext2D, s: SceneView<GameState> | null, i: number, painter: KelpCropPainter) {
      const plot = plotAt(s, i);
      const info = plotInfo(plot);
      /* 三维土床底座（scene:farm_bed，模型 2.6×1.9）：底边落在旧床底 590，
       * 名牌板中心与土面基点线都由规格锚点换算（bedNameplate / bedSoil），
       * 不再用手写分数，因为取景边距会让分数直接乘画布尺寸时整体上移。
       * 取到模型时 2D 床面只画作物/插牌/进度条与空地文案，底座本身由模型承载；
       * 取不到时 drawKelpBed 画整套旧 2D 床（回落口径不变）。 */
      pool(ctx,plotCenterX(i)-22,BED3D_BOTTOM-8,151,30,'#372023be');
      const bedModelCv = modelFrameOrNull('scene:farm_bed', BED3D_W, BED3D_H);
      if (bedModelCv) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        drawModelRect(ctx, bedModelCv, plotCenterX(i) - BED3D_W / 2, BED3D_BOTTOM - BED3D_H, BED3D_W, BED3D_H);
        ctx.restore();
        const bedTop3 = BED3D_BOTTOM - BED3D_H;
        const plate3 = modelAnchorPx('scene:farm_bed', BED3D_W, BED3D_H, 'bedNameplate');
        const soil3 = modelAnchorPx('scene:farm_bed', BED3D_W, BED3D_H, 'bedSoil');
        const plateCy = plate3 ? plate3.cy : BED3D_H * 0.125;
        const soilBaseY3 = bedTop3 + (soil3 ? soil3.cy : BED3D_H * 0.397);
        const bcx = plotCenterX(i);
        /* 名牌叠字落在模型牌板上，替代 2D 插牌框；
         * 状态行压在牌板正下方（牌中心之下约 46px，即土面 line 上方），
         * 不能再画在 soilBaseY3-24 处（那会盖住名牌板底沿与立柱缝）。 */
        drawText(ctx, '地块 ' + (i + 1), bcx, bedTop3 + plateCy, 15, '#5d4326', 'center');
        if (!info) {
          drawText(ctx, '空地', bcx, soilBaseY3 + 28, 16, '#c9b18a', 'center');
          drawText(ctx, '走近按 E 播种', bcx, soilBaseY3 + 52, 13, '#a8c8b8', 'center');
          if (farm.nearIdx === i || (farm.panelOpen && farm.sel.kelp === i)) strokeRound(ctx, bcx - BED3D_W / 2 - 5, bedTop3 - 5, BED3D_W + 10, BED3D_H + 10, 12, '#ffd166', 4);
        } else {
          /* 模型版只画在土床上的那部分：作物本体 + 状态行 + 进度条，
           * 插牌与四周木框完全由三维底座承担，避免 2D 木框在模型上二次叠框。
           * 作物基点按 drawCrop 的「底边」锚点落在土面顶线上：图标居中于
           * 基点-尺寸/2，脚底恰踩土线、冠顶探入牌板缝隙（自然的种植盘面），
           * 而不是悬在空中。 */
          const cropBaseY = soilBaseY3;
          // 中央留给地块牌，作物从牌子两侧长出。两侧共用一份收获状态。
          const cropCx = bcx;
          const stalkX = 74;
          drawCropModel(ctx, bcx - stalkX, cropBaseY + 6, info.cropId, info.ratio, painter);
          drawCropModel(ctx, bcx + stalkX, cropBaseY + 6, info.cropId, info.ratio, painter);
          const statusLine = info.name + (info.mature ? ' ✓ 可收获' : '');
          const labelY = BED3D_BOTTOM - 67;
          fillRound(ctx,cropCx-95,labelY-19,190,info.mature ? 38 : 54,8,'#172b2cdb');
          drawText(ctx,statusLine,cropCx,labelY,17,info.mature ? '#c4f673' : '#e7fff8','center');
          const progW = BED3D_W - 36;
          fillRound(ctx, cropCx - progW / 2, BED3D_BOTTOM - 14, progW, 9, 4, 'rgba(0,0,0,0.45)');
          if (info.ratio > 0) fillRound(ctx, cropCx - progW / 2, BED3D_BOTTOM - 14, progW * info.ratio, 9, 4, info.mature ? '#7ce495' : '#3fa9d9');
          if (!info.mature) drawText(ctx, '生长 ' + info.stage + '/' + info.days + ' 天', cropCx, labelY + 21, 15, '#aff4ff', 'center');
          if (farm.nearIdx === i || (farm.panelOpen && farm.sel.kelp === i)) strokeRound(ctx, bcx - BED3D_W / 2 - 5, bedTop3 - 5, BED3D_W + 10, BED3D_H + 10, 12, '#ffd166', 4);
          return;
        }
        return;
      }
      drawKelpBed(ctx, {
        x: plotCenterX(i) - BED_W / 2, y: BED_Y, w: BED_W, h: BED_H,
      }, {
        index: i,
        near: farm.nearIdx === i,
        selected: farm.panelOpen && farm.sel.kelp === i,
        cropId: info ? info.cropId : null,
        cropName: info ? info.name : undefined,
        ratio: info ? info.ratio : 0,
        stage: info ? info.stage : undefined,
        days: info ? info.days : undefined,
        mature: info ? info.mature : false,
        painter,
      });
  }

  return { kelpPainter, drawOnePond, drawOneKelpBed, drawFarmProps, drawFarmForeground };
}

export type FarmPonds = ReturnType<typeof createFarmPonds>;
