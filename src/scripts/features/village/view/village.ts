import type { DrawingPorts, SceneView } from '../../../support/ports.ts';
import { W, H, WORLD_W, WALK_TOP, WALK_BOTTOM, CONFIG, ARCADE, EXIT } from '../model/config.ts';
import type { VillageQueries } from '../model/queries.ts';
import type { VillageSession } from '../model/session.ts';
import type { VillageBrushes } from './brushes.ts';

export function createVillageBuildings(
  village: SceneView<VillageSession>,
  deps: Pick<DrawingPorts, 'model'>,
  brushes: VillageBrushes,
  queries: VillageQueries,
) {
  const { text } = brushes;
  const { arcadeUnlocked } = queries;

  function drawBackdrop(ctx: CanvasRenderingContext2D) {
    /* 村庄专属洞窟背景模型优先：固定取景整屏（洞顶钟乳、两侧岩框、远景屋脊、
     * 光束与浮游点，中央留空让前景建筑站立），按村庄时钟直渲染。
     * 取不到模型（WebGL 不可用）才落到下面的 Canvas 色带兜底——旧版直接借
     * 浅海图 bg_shallow 的做法已退役，村庄不再与潜水背景同图。 */
    let bgCv: HTMLCanvasElement | null = null;
    if (deps.model && deps.model.modelFrame) {
      try { bgCv = deps.model.modelFrame('scene:bg_village', W, H, village.t); } catch (e) { bgCv = null; }
    }
    if (bgCv) {
      ctx.imageSmoothingEnabled = false;
      const drewBgPx = !!(deps.model && deps.model.drawPixelated && deps.model.drawPixelated(ctx, bgCv, 0, 0, bgCv.width, bgCv.height, 0, 0, W, H));
      if (!drewBgPx) ctx.drawImage(bgCv, 0, 0, W, H);
      /* 只轻压一层底色统一明暗：洞窟背景本身已按「衬前景」配色，不再用旧版对浅海图的重压 */
      ctx.fillStyle = 'rgba(3,22,30,0.20)';
      ctx.fillRect(0, 0, W, H);
      return;
    }
    const bands = ['#062a3a', '#08394c', '#0a475e', '#0c5470', '#0e6383', '#107291'];
    const bh = Math.ceil(H / bands.length);
    for (let i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(0, i * bh, W, bh + 1);
    }

    /* 水面光柱：随时间轻微摇摆，给静态背景一点生命感 */
    for (let i = 0; i < 4; i++) {
      const x = ((i * 397 + 140) % (W + 260)) - 120;
      const wob = Math.sin(village.t * 0.4 + i) * 26;
      ctx.fillStyle = 'rgba(150,230,255,' + (0.045 + 0.02 * Math.sin(village.t * 0.6 + i)).toFixed(3) + ')';
      ctx.beginPath();
      ctx.moveTo(x - 46 + wob, 0);
      ctx.lineTo(x + 46 + wob, 0);
      ctx.lineTo(x + 132 + wob, H);
      ctx.lineTo(x - 16 + wob, H);
      ctx.closePath();
      ctx.fill();
    }

    /* 远景岩壁：视差最慢的一层，用大块深色阶梯轮廓 */
    const offset = -(village.camera.x * 0.25);
    ctx.fillStyle = 'rgba(3,19,26,0.6)';
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i <= 14; i++) {
      const x = i * 120 + offset % 240;
      const h = 150 + Math.sin(i * 1.7) * 60 + Math.cos(i * 0.9) * 34;
      ctx.lineTo(x, H - h);
    }
    ctx.lineTo(W + 240, H);
    ctx.closePath();
    ctx.fill();
  }

  function drawGround(ctx: CanvasRenderingContext2D) {
    ctx.fillStyle = '#9c8557';
    ctx.fillRect(-200, WALK_TOP, WORLD_W + 400, H);
    ctx.fillStyle = '#b39a67';
    ctx.fillRect(-200, WALK_TOP, WORLD_W + 400, 24);
    ctx.fillStyle = '#7d6844';
    ctx.fillRect(-200, WALK_BOTTOM + 20, WORLD_W + 400, H);

    /* 地面条带模型覆盖其上：波浪沙丘顶缘 + 横贯全带的石板路 + 潮池，石板路正压在
     * 行走带下沿（视觉中心约 y609），角色脚底落在板面上而不是沙地里。
     * 与潜水海底条带同一画法（整条一次生成、横向拉伸覆盖全世界宽），横向分辨率
     * 由模型帧上限决定、靠像素化通道收口。取不到模型时保留下方的 Canvas 石板矩形兜底。 */
    const drewGroundModel = drawVillagePiece(ctx, 'scene:village_ground', WORLD_W / 2, 750, 262, 5.77, false, 0);
    if (!drewGroundModel) {
      /* 石板路兜底：用错位矩形拼出砖缝，不画平滑线 */
      for (let x = -120; x < WORLD_W + 120; x += 96) {
        const row = Math.abs((x / 96) | 0) % 2;
        ctx.fillStyle = 'rgba(255,244,214,0.06)';
        ctx.fillRect(x, WALK_TOP + 40 + row * 14, 82, 10);
        ctx.fillStyle = 'rgba(24,20,10,0.10)';
        ctx.fillRect(x + 6, WALK_TOP + 54 + row * 14, 70, 3);
      }
    }

    /* 潮池反光：缓慢左右漂移的椭圆亮点 */
    for (let i = 0; i < 14; i++) {
      const x = (i * 137 + 60) % WORLD_W;
      const y = WALK_TOP + 50 + (i % 4) * 24;
      ctx.fillStyle = 'rgba(180,245,255,0.08)';
      ctx.beginPath();
      ctx.ellipse(x + Math.sin(village.t * 0.5 + i) * 10, y, 26, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* 按拼装表把一件组件模型画到世界坐标：模型帧优先（按村庄时钟 + 相位偏移直渲染），
   * 取不到返回 false 由调用方走 Canvas 兜底。
   * 取景补偿：非固定取景模型由 Model3D 按包围盒并集 + 1.12 padding 取景，
   * 请求矩形的高宽比必须不小于模型宽高比（aspect*1.05），高度才是限制维，
   * 模型脚底才会贴请求矩形下沿（再减去 padding 的半边距），横向居中于 cx。
   * 这样拼装表里的 baseY/h 就是地面落点与视觉高，摆放表不用反推画面边距。 */
  function drawVillagePiece(ctx: CanvasRenderingContext2D, key: string, cx: number, baseY: number, visualH: number, aspect: number, flip: boolean, phaseOff: number): boolean {
    if (!deps.model || !deps.model.modelFrame) return false;
    const rectH = Math.max(8, Math.round(visualH * 1.12));
    const rectW = Math.max(8, Math.round(rectH * aspect * 1.05));
    // 画面之外视作已经处理，避免调用方又去画备用的二维建筑。
    if (Math.abs(cx - village.camera.x - W / 2) > (W + rectW) / 2 + 2) return true;
    let cv: HTMLCanvasElement | null = null;
    try { cv = deps.model.modelFrame(key, rectW, rectH, village.t + phaseOff); } catch (e) { cv = null; }
    if (!cv) return false;
    const top = baseY - visualH - (rectH - visualH) / 2;
    ctx.save();
    ctx.translate(Math.round(cx), 0);
    if (flip) ctx.scale(-1, 1);
    ctx.imageSmoothingEnabled = false;
    const drewPx = !!(deps.model.drawPixelated && deps.model.drawPixelated(ctx, cv, 0, 0, cv.width, cv.height, -Math.round(rectW / 2), Math.round(top), rectW, rectH));
    if (!drewPx) ctx.drawImage(cv, -rectW / 2, top, rectW, rectH);
    ctx.restore();
    return true;
  }

  /* NPC 身份 → 专属小屋模型键：三位村民各有身份建筑，其余（数据扩展时）落居民小屋 */
  function hutKeyFor(id: string): string {
    if (id === 'kobura') return 'scene:village_hut_kobura';
    if (id === 'smith') return 'scene:village_hut_smith';
    if (id === 'elder') return 'scene:village_hut_elder';
    return 'scene:village_hut_house';
  }

  function drawHut(ctx: CanvasRenderingContext2D, cx: number, baseY: number, w: number, h: number, pal: string[], label: string) {
    const left = cx - w / 2;
    /* 墙体与明暗：三档色阶，靠色块而非渐变表现体积 */
    ctx.fillStyle = pal[1];
    ctx.fillRect(left, baseY - h, w, h);
    ctx.fillStyle = pal[0];
    ctx.fillRect(left, baseY - h, w, 18);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(left, baseY - h, 12, h);
    ctx.fillStyle = pal[2];
    ctx.fillRect(left, baseY - 16, w, 16);

    /* 阶梯屋顶：三层收窄，避免平滑三角形 */
    ctx.fillStyle = pal[2];
    ctx.fillRect(left - 18, baseY - h - 20, w + 36, 20);
    ctx.fillStyle = pal[1];
    ctx.fillRect(left - 10, baseY - h - 36, w + 20, 18);
    ctx.fillStyle = pal[0];
    ctx.fillRect(left + 10, baseY - h - 52, w - 20, 18);

    /* 门与窗：窗口暖光，夜间辨识度高 */
    const doorW = 46;
    const doorH = 62;
    ctx.fillStyle = pal[2];
    ctx.fillRect(cx - doorW / 2, baseY - doorH, doorW, doorH);
    ctx.fillStyle = 'rgba(255,214,120,0.25)';
    ctx.fillRect(cx - doorW / 2 + 6, baseY - doorH + 8, doorW - 12, 4);

    const winY = baseY - h + 36;
    ctx.fillStyle = pal[3] || '#f2c14e';
    ctx.fillRect(left + 24, winY, 34, 28);
    ctx.fillRect(left + w - 58, winY, 34, 28);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(left + 39, winY, 4, 28);
    ctx.fillRect(left + w - 43, winY, 4, 28);

    /* 招牌：木牌 + 名字，比把名字浮在空中更贴合村庄 */
    ctx.fillStyle = '#4a3a22';
    ctx.fillRect(cx - 54, baseY - 74, 108, 28);
    ctx.fillStyle = '#6b5330';
    ctx.fillRect(cx - 50, baseY - 71, 100, 22);
    text(ctx, label, cx, baseY - 54, 16, '#ffe9b8', 'center', 'bold');
  }

  function drawArcade(ctx: CanvasRenderingContext2D) {
    const open = arcadeUnlocked(village.save);
    const cx = ARCADE.x;
    const baseY = ARCADE.y - 4;
    const w = 240;
    const h = 150;
    const left = cx - w / 2;

    ctx.fillStyle = '#1d3b52';
    ctx.fillRect(left, baseY - h, w, h);
    ctx.fillStyle = '#2b5a78';
    ctx.fillRect(left, baseY - h, w, 22);
    ctx.fillStyle = '#122736';
    ctx.fillRect(left, baseY - 18, w, 18);

    /* 霓虹招牌：灯的明暗随时间错开，像真的在闪 */
    const on = Math.sin(village.t * 1.8) > -0.4;
    ctx.fillStyle = open ? (on ? '#ff5fa2' : '#a03465') : '#5b6570';
    ctx.fillRect(left + 20, baseY - h - 26, w - 40, 30);
    text(ctx, '游戏厅', cx, baseY - h - 4, 22, open ? '#fff3f8' : '#c7d3da', 'center', 'bold');

    /* 门洞与门帘 */
    ctx.fillStyle = '#0b1a24';
    ctx.fillRect(cx - 38, baseY - 92, 76, 92);
    ctx.fillStyle = open ? '#ffd166' : '#3b4a55';
    ctx.fillRect(cx - 26, baseY - 82, 52, 6);

    /* 招牌下的小灯串 */
    for (let i = 0; i < 7; i++) {
      const lx = left + 24 + i * 32;
      const lit = open && Math.sin(village.t * 2.5 + i * 0.9) > -0.2;
      ctx.fillStyle = lit ? '#ffe27a' : '#4d5b63';
      ctx.fillRect(lx, baseY - 106, 8, 8);
    }

    text(ctx, open ? '营业中' : '信任度 ' + CONFIG.arcadeTrust + ' 开放',
      cx, baseY - 34, 14, open ? '#8fe3d6' : '#c98b8b', 'center', 'bold');
  }

  function drawExitGate(ctx: CanvasRenderingContext2D) {
    const cx = EXIT.x;
    const baseY = EXIT.y + 6;
    ctx.fillStyle = '#6d4b32';
    ctx.fillRect(cx - 64, baseY - 140, 18, 146);
    ctx.fillRect(cx + 46, baseY - 140, 18, 146);
    ctx.fillStyle = '#8a6440';
    ctx.fillRect(cx - 88, baseY - 156, 176, 18);
    ctx.fillStyle = '#5a3c26';
    ctx.fillRect(cx - 74, baseY - 176, 148, 16);
    text(ctx, '村口', cx, baseY - 132, 18, '#ffe9b8', 'center', 'bold');
    text(ctx, '离开', cx, baseY - 72, 13, 'rgba(255,233,184,0.7)', 'center');
  }

  function drawLanterns(ctx: CanvasRenderingContext2D) {
    for (let x = 160; x < WORLD_W - 80; x += 280) {
      ctx.fillStyle = '#4a3a22';
      ctx.fillRect(x, 400, 8, 150);
      ctx.fillStyle = '#6b5330';
      ctx.fillRect(x - 18, 398, 44, 8);
      /* #88：灯体绕挂点(x+4,406)摆动而非整体平移，摆角由位置错相；
       * 杆身不动、仅灯体与光晕随摆，光晕再叠呼吸明灭。 */
      const sway = Math.sin(village.t * 1.0 + x * 0.013);
      const lx = x + 4 + sway * 5;
      const ly = 424 + Math.abs(sway) * 1.5;
      const glow = 0.55 + 0.25 * Math.sin(village.t * 1.2 + x);
      ctx.globalAlpha = 0.35 * glow;
      ctx.fillStyle = '#ffb04a';
      ctx.beginPath();
      ctx.arc(lx, ly, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(74,58,34,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x + 4, 406);
      ctx.lineTo(lx, ly - 14);
      ctx.stroke();
      ctx.fillStyle = '#ffcf7a';
      ctx.fillRect(lx - 10, ly - 10, 20, 20);
      ctx.fillStyle = '#ff9a3c';
      ctx.fillRect(lx - 10, ly + 2, 20, 8);
    }
  }

  function drawBubbles(ctx: CanvasRenderingContext2D) {
    for (const b of village.bubbles) {
      ctx.strokeStyle = 'rgba(190,240,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  return {
    drawBackdrop,
    drawGround,
    drawBubbles,
    drawVillagePiece,
    drawHut,
    hutKeyFor,
    drawArcade,
    drawExitGate,
    drawLanterns,
  };
}

export type VillageBuildings = ReturnType<typeof createVillageBuildings>;
