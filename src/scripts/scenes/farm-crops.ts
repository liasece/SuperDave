/**
 * farm-crops.ts — 海藻田画布绘制组件（与作物的三维模型组件并列，2026-12-11）。
 *
 * 旧 farm.ts 的海藻田只画一个深色方框加三道横线，空地状态下除“空地”
 * 二字外就是一块木板。玩家扫读 8 块地时分不出已播种未成熟、即将成熟
 * 与可收获的差别。
 *
 * 本文件把海藻田从旧 farm.ts 内嵌绘制段拆出成独立纯绘制组件：
 * - kelpBed：木框土床 + 土面横纹 + 插牌 + 选中金边（与旧口径一致的几何）；
 * - kelpCropCanvas：作物本体优先走三维模型图标（drawSprite），缺图时
 *   按作物形态画程序化画布图形（海带宽带叶/昆布厚叶/海葡萄果串/珊瑚分枝），
 *   不再是四个色块矩形；
 * - 生长三档姿态：幼苗小叶、成株展叶、成熟呼吸光晕，扫读无需读文字，
 *   光晕/光点沿旧口径（fx 池与 elapsed 时钟由调用方注入）。
 *
 * 本组件不持有状态：状态（plots、nearIdx、sel、elapsed、fx）全部由
 * farm.ts 传入，绘制只读不写存档，与旧 drawKelpBeds/drawCrop 逐条对齐。
 * 坐标系：床面矩形为世界坐标（left/top/w/h），作物落点 (cx, baseY)
 * 与旧口径一致（床心 x、床底上方 18px）。
 */
export interface KelpBedRect { x: number; y: number; w: number; h: number }
export interface KelpCropPainter {
  drawSprite: (key: string, cx: number, cy: number, w: number, h: number) => boolean;
  elapsed: number;
  pushSparkle: (cx: number, cy: number, size: number) => void;
  cropName: (cropId: string) => string;
  cropIcon: (cropId: string) => string | null;
}

export const CROP_CANVAS_COLOR: Record<string, string> = {
  kelp: '#63c76a', kelp2: '#2f9e5a', seagrape: '#9adf6a', coral: '#ff8a75',
};

/* 演示营养值（一满一缺交替，仅作木牌视觉对比的占位值）：原作营养按地块
 * 分别计算（图06），但营养如何随生长增减、阈值与公式均未核到，不得当机制
 * 数值使用；存档 plot.nutrient 若存在则优先用存档值，本表只兜底缺字段的旧档。 */
export const DEMO_NUTRIENT: Record<string, number> = {
  kelp: 0.92, kelp2: 1, seagrape: 0.85, coral: 1,
};
export function demoNutrientFor(index: number, cropId: string | null): number {
  if (cropId && typeof DEMO_NUTRIENT[cropId] === 'number') return DEMO_NUTRIENT[cropId];
  return index % 2 === 0 ? 0.9 : 1;
}

/** 颜色混合：把作物纯色按比例染进床面土色，形成「满床纯色分区」读法（#98）。 */
function mixHex(base: string, overlay: string, ratio: number): string {
  const parse = (h: string) => {
    const m = h.replace('#', '');
    const full = m.length === 3 ? m.split('').map(c => c + c).join('') : m;
    const n = parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  try {
    const a = parse(base), b = parse(overlay);
    const r = Math.round(a[0] + (b[0] - a[0]) * ratio);
    const g = Math.round(a[1] + (b[1] - a[1]) * ratio);
    const bl = Math.round(a[2] + (b[2] - a[2]) * ratio);
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  } catch { return base; }
}

/**
 * Nutrient 悬挂木牌（场景内信息件，不是屏幕 HUD）：木牌用两根短绳吊在
 * 床头上方，牌面写英文 Nutrient 与横向营养条（绿条长度即营养比例）。
 * 坐标 (x,y) 为牌面中心；调用方负责按地块摆位，本函数不读存档。
 */
export function drawNutrientSign(ctx: CanvasRenderingContext2D, x: number, y: number, nutrient: number, w?: number) {
  const bw = w || 118, bh = 40;
  const n = Math.max(0, Math.min(1, nutrient));
  ctx.strokeStyle = '#54402a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - bw / 2 + 12, y - bh / 2 - 16);
  ctx.lineTo(x - bw / 2 + 12, y - bh / 2);
  ctx.moveTo(x + bw / 2 - 12, y - bh / 2 - 16);
  ctx.lineTo(x + bw / 2 - 12, y - bh / 2);
  ctx.stroke();
  rr(ctx, x - bw / 2, y - bh / 2, bw, bh, 6);
  ctx.fillStyle = '#7d5c3d';
  ctx.fill();
  ctx.strokeStyle = '#54402a';
  ctx.stroke();
  text(ctx, 'Nutrient', x, y - 8, 12, '#ffe9b8', 'center');
  rr(ctx, x - bw / 2 + 10, y + 4, bw - 20, 9, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  if (n > 0) {
    rr(ctx, x - bw / 2 + 10, y + 4, (bw - 20) * n, 9, 4);
    ctx.fillStyle = '#7ce495';
    ctx.fill();
  }
}

/** 画圆角矩形路径（调用方填充/描边），与 farm.ts 既有 roundRect 口径一致。 */
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function text(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left') {
  ctx.font = 'bold ' + size + 'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
  ctx.textAlign = 'left';
}

/** 程序化作物画布形态（图标缺图兜底）：按作物形态画宽带叶/厚叶/果串/分枝。 */
export function drawCropCanvasShape(
  ctx: CanvasRenderingContext2D, cropId: string, cx: number, baseY: number, ratio: number,
) {
  const color = CROP_CANVAS_COLOR[cropId] || '#63c76a';
  const hgt = 22 + ratio * 58;
  const t = ctx;
  t.fillStyle = color;
  if (cropId === 'seagrape') {
    // 果串：两列错位圆球 + 顶茎，越成熟串越饱满
    const n = 5 + Math.round(ratio * 4);
    for (let k = 0; k < n; k++) {
      const col = k % 2;
      const bx = cx + (col ? 7 : -8) + Math.sin(k * 1.7) * 3;
      const by = baseY - hgt + k * (hgt / Math.max(1, n));
      t.beginPath();
      t.arc(bx, by, 5 + ratio * 3, 0, Math.PI * 2);
      t.fill();
    }
    t.fillRect(cx - 2, baseY - hgt - 8, 4, 12);
  } else if (cropId === 'coral') {
    // 珊瑚分枝：主干上行、顶端两叉，梢端加圆点收口
    t.fillRect(cx - 3, baseY - hgt, 6, hgt);
    t.fillRect(cx - 3 - hgt * 0.28, baseY - hgt - hgt * 0.22, 5, hgt * 0.3);
    t.fillRect(cx + hgt * 0.22, baseY - hgt - hgt * 0.22, 5, hgt * 0.3);
    ctx.beginPath(); ctx.arc(cx - hgt * 0.28, baseY - hgt - hgt * 0.26, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + hgt * 0.22 + 2, baseY - hgt - hgt * 0.26, 4, 0, Math.PI * 2); ctx.fill();
  } else {
    // 海带/昆布：宽带状叶（昆布更宽更厚），中肋竖线 + 叶缘波浪锯齿点
    const wide = cropId === 'kelp2' ? 16 : 12;
    t.fillRect(cx - wide, baseY - hgt, wide * 2, hgt);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(cx - 1.5, baseY - hgt, 3, hgt);
    ctx.fillStyle = color;
    const teeth = Math.max(3, Math.round(ratio * 6));
    for (let k = 0; k < teeth; k++) {
      const ty = baseY - hgt + (k / teeth) * hgt;
      ctx.beginPath(); ctx.arc(cx - wide - 2, ty, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + wide + 2, ty + 5, 2.5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/**
 * 作物本体绘制：三维模型图标优先（32/48/64 三档整数尺寸，与旧口径逐字一致），
 * 缺图退回画布程序化形态；成熟（ratio>=1）时呼吸光晕 + 调用方注入的光点自生。
 * cx 为床心世界 x，baseY 为贴床面落点（底边），size 由生长比例三档决定。
 */
export function drawCrop(ctx: CanvasRenderingContext2D, cx: number, baseY: number, cropId: string, ratio: number, p: KelpCropPainter) {
  const icon = p.cropIcon(cropId);
  const size = ratio < 0.34 ? 32 : (ratio < 0.7 ? 48 : 64);
  const mature = ratio >= 1;
  const swayX = mature ? 0 : Math.sin(p.elapsed * 1.1 + cx * 0.02) * 2;
  if (mature) {
    const pulse = 0.5 + 0.5 * Math.sin(p.elapsed * 1.7 + cx * 0.01);
    ctx.save();
    ctx.globalAlpha = 0.16 + 0.2 * pulse;
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(cx, baseY - size / 2, size * 0.85 + pulse * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.5 + 0.4 * pulse;
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, baseY - size / 2, size * 0.72 + pulse * 3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    p.pushSparkle(cx, baseY, size);
  }
  if (icon && p.drawSprite(icon, cx + swayX, baseY - size / 2, size, size)) return;
  drawCropCanvasShape(ctx, cropId, cx + swayX, baseY, ratio);
}

/**
 * 单块海藻土床绘制（世界坐标）：木框 + 土面横纹 + 插牌 + 选中金边 +
 * 作物本体 + 进度条。info 为空表示空地；ratio/stage/days/mature 由
 * 调用方从存档推导后传入，本函数不读存档、不写状态。
 */
export function drawKelpBed(
  ctx: CanvasRenderingContext2D,
  bed: KelpBedRect,
  opts: {
    index: number;
    near: boolean;
    selected: boolean;
    cropId: string | null;
    cropName?: string;
    ratio?: number;
    stage?: number;
    days?: number;
    mature?: boolean;
    /** 该地块营养比例（0..1），缺省按演示值兜底；木牌按地块分别画（#287）。 */
    nutrient?: number;
    painter: KelpCropPainter;
  },
) {
  const { x: left, y: top, w: bw, h: bh } = bed;
  const cx = left + bw / 2;
  rr(ctx, left, top, bw, bh, 10);
  ctx.fillStyle = '#6b4e33';
  ctx.fill();
  rr(ctx, left + 8, top + 8, bw - 16, bh - 16, 8);
  /* 纯色分区（#98）：已播种地块的床面按作物色染色，未播种保持土色，
   * 一眼先分「种了什么色」，再读株形与文字。 */
  ctx.fillStyle = opts.cropId ? mixHex('#5a4630', CROP_CANVAS_COLOR[opts.cropId] || '#63c76a', 0.42) : '#5a4630';
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let r = 0; r < 3; r++) ctx.fillRect(left + 14, top + 24 + r * 34, bw - 28, 6);
  if (opts.near || opts.selected) {
    rr(ctx, left - 5, top - 5, bw + 10, bh + 10, 12);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  // 插牌：床头木牌（与旧口径同位同字）
  rr(ctx, cx - 70, top - 52, 140, 30, 8);
  ctx.fillStyle = '#7d5c3d';
  ctx.fill();
  ctx.strokeStyle = '#54402a';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, '地块 ' + (opts.index + 1), cx, top - 37, 15, '#ffe9b8', 'center');
  /* Nutrient 悬挂木牌：钉在床头场景内、按地块分别显示（#287），
   * 与床头地块牌错开挂在左上吊绳下，不再依赖任何屏幕 HUD。 */
  drawNutrientSign(ctx, left + 58, top - 80, opts.nutrient != null ? opts.nutrient : demoNutrientFor(opts.index, opts.cropId));

  if (!opts.cropId) {
    text(ctx, '空地', cx, top + 52, 16, '#c9b18a', 'center');
    text(ctx, '走近按 E 播种', cx, top + 76, 13, '#a8c8b8', 'center');
    return;
  }
  const ratio = opts.ratio ?? 0;
  const name = opts.cropName || opts.painter.cropName(opts.cropId);
  /* 满床密排同类株（#98）：同一地块只种一类作物，画三株横排铺满床宽，
   * 三档尺寸口径仍由 drawCrop 内部按 ratio 给出（#484 保留）。 */
  const plantBaseY = top + bh - 18;
  for (const off of [-bw * 0.27, 0, bw * 0.27]) {
    drawCrop(ctx, cx + off, plantBaseY, opts.cropId, ratio, opts.painter);
  }
  text(ctx, name + (opts.mature ? ' ✓ 可收获' : ''), cx, top + 30, 14, opts.mature ? '#7ce495' : '#dceef7', 'center');
  const progW = bw - 36;
  rr(ctx, cx - progW / 2, top + bh - 14, progW, 9, 4);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  if (ratio > 0) {
    rr(ctx, cx - progW / 2, top + bh - 14, progW * ratio, 9, 4);
    ctx.fillStyle = opts.mature ? '#7ce495' : '#3fa9d9';
    ctx.fill();
  }
  if (!opts.mature && opts.stage != null && opts.days != null) {
    text(ctx, '生长 ' + opts.stage + '/' + opts.days + ' 天', cx, top + bh + 18, 13, '#9fd3e8', 'center');
  }
}
