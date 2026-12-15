export function createVillageBrushes() {

  function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    const rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function setFont(ctx: CanvasRenderingContext2D, size: number, bold?: boolean | string) {
    ctx.font = (bold ? 'bold ' : '') + size + 'px "PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
  }

  /* 统一文本绘制入口：所有坐标都是逻辑像素，对齐方式显式传入，
   * 避免各处 ctx.textAlign 状态泄漏。 */
  function text(ctx: CanvasRenderingContext2D, str: unknown, x: number, y: number, size: number, color?: string, align?: string, bold?: boolean | string) {
    if (str == null) return;
    setFont(ctx, size, bold);
    ctx.fillStyle = color || '#e8f6fb';
    ctx.textAlign = (align || 'left') as CanvasTextAlign;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(str), x, y);
    ctx.textAlign = 'left';
  }

  /* 中文按字符切行：不依赖空格断词，适合本项目的短文案。 */
  function wrapText(ctx: CanvasRenderingContext2D, str: unknown, maxW: number, size: number, bold?: boolean | string) {
    setFont(ctx, size, bold);
    const out: string[] = [];
    let line = '';
    for (const ch of String(str || '')) {
      if (ch === '\n') { out.push(line); line = ''; continue; }
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxW) { out.push(line); line = ch; }
      else line = test;
    }
    if (line) out.push(line);
    return out.length ? out : [''];
  }

  function clipText(ctx: CanvasRenderingContext2D, str: unknown, maxW: number, size: number, bold?: boolean | string) {
    setFont(ctx, size, bold);
    let s = String(str == null ? '' : str);
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  }

  return { text, roundRect, wrapText, clipText };
}

export type VillageBrushes = ReturnType<typeof createVillageBrushes>;
