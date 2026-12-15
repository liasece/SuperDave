import { CanvasCache } from './canvas-cache.ts';

export function createPixelSampler(frameId: (image: CanvasImageSource) => number | undefined) {
  let pixelSize = 1;
  /* ================= 像素粒度通道（旧 drawPixelated 等价移植） ================= */
  const pixelCache = new CanvasCache(64 * 1024 * 1024, 256);

  function pixelEnabled(): boolean {
    return pixelSize !== 1;
  }

  function getPixelCanvas(w: number, h: number): HTMLCanvasElement {
    const width = Math.max(1, Math.round(w));
    const height = Math.max(1, Math.round(h));
    const key = `${width}x${height}`;
    let cv = pixelCache.get(key);
    if (!cv) {
      cv = document.createElement('canvas');
      cv.width = width;
      cv.height = height;
      pixelCache.set(key, cv);
    }
    return cv;
  }

  const sampledFrames = new WeakMap<HTMLCanvasElement, number>();

  function drawPixelated(
    targetCtx: CanvasRenderingContext2D,
    im: CanvasImageSource | HTMLCanvasElement | HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): boolean {
    const sourceWidth = (im as HTMLImageElement).naturalWidth || (im as HTMLCanvasElement).width || 0;
    if (!pixelEnabled() || !im || !sourceWidth) return false;
    const g = pixelSize;
    const DW = Math.round(dw);
    const DH = Math.round(dh);
    if (g > 1 && (DW < g * 2 || DH < g * 2)) return false;
    if (DW < 2 || DH < 2) return false;
    const scale = g > 0 ? 1 / g : -g;
    const gw = Math.min(4096, Math.max(1, Math.ceil(DW * scale)));
    const gh = Math.min(4096, Math.max(1, Math.ceil(DH * scale)));
    const tmp = getPixelCanvas(gw, gh);
    // 同尺寸的临时画布会被不同模型轮用。裁切、外部可变画布都必须重新采样。
    const id = sx === 0 && sy === 0 && sw === sourceWidth && sh === (im as HTMLCanvasElement).height ? frameId(im) : undefined;
    if (id === undefined || sampledFrames.get(tmp) !== id) {
      const c2 = tmp.getContext('2d');
      if (!c2) return false;
      c2.clearRect(0, 0, gw, gh);
      c2.imageSmoothingEnabled = true;
      if (sw != null) c2.drawImage(im, sx, sy, sw, sh, 0, 0, gw, gh);
      else c2.drawImage(im, 0, 0, gw, gh);
      if (id === undefined) sampledFrames.delete(tmp);
      else sampledFrames.set(tmp, id);
    }
    targetCtx.save();
    targetCtx.imageSmoothingEnabled = false;
    targetCtx.drawImage(tmp, 0, 0, gw, gh, Math.round(dx), Math.round(dy), DW, DH);
    targetCtx.restore();
    return true;
  }

  function clear() {
    pixelCache.clear();
  }
  return {
    drawPixelated,
    clear,
    get size() {
      return pixelSize;
    },
    setSize(value: number) {
      pixelSize = value;
      clear();
    },
  };
}
