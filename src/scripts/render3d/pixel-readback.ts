/**
 * WebGL 2 可以先把结果拷进显存里的缓冲区，等游戏真的需要这一帧时再取回。
 * 每个请求用完整的位图缓存键标识。跳帧、换动作和切场景都不能拿旧图代替。
 */
export class PixelReadback {
  private readonly pending = new Map<
    string,
    { gpu: WebGL2RenderingContext; handle: WebGLBuffer; bytes: number }
  >();
  private readonly palettes = new Map<number, Uint8Array>();
  private buffer = new Uint8Array(0);
  readonly limit = 12 * 1024 * 1024;
  bytes = 0;

  has(key: string) {
    return this.pending.has(key);
  }

  clear() {
    for (const key of this.pending.keys()) this.discard(key);
  }

  discard(key: string) {
    const slot = this.pending.get(key);
    if (!slot) return;
    slot.gpu.deleteBuffer(slot.handle);
    this.bytes -= slot.bytes;
    this.pending.delete(key);
  }

  prepare(gpu: WebGL2RenderingContext, key: string, w: number, h: number) {
    const bytes = w * h * 4;
    if (this.bytes + bytes > this.limit || this.has(key)) return;
    const handle = gpu.createBuffer();
    if (!handle) return;
    gpu.bindBuffer(gpu.PIXEL_PACK_BUFFER, handle);
    try {
      gpu.bufferData(gpu.PIXEL_PACK_BUFFER, bytes, gpu.STREAM_READ);
      gpu.readPixels(0, 0, w, h, gpu.RGBA, gpu.UNSIGNED_BYTE, 0);
      this.pending.set(key, { gpu, handle, bytes });
      this.bytes += bytes;
    } finally {
      gpu.bindBuffer(gpu.PIXEL_PACK_BUFFER, null);
      if (!this.has(key)) gpu.deleteBuffer(handle);
    }
  }

  capture(gl: WebGLRenderingContext, key: string, w: number, h: number, levels: number) {
    if (this.buffer.length < w * h * 4) this.buffer = new Uint8Array(w * h * 4);
    const buffer = this.buffer;
    const pending = this.pending.get(key);
    if (pending) {
      const { gpu, handle } = pending;
      gpu.bindBuffer(gpu.PIXEL_PACK_BUFFER, handle);
      try {
        gpu.getBufferSubData(gpu.PIXEL_PACK_BUFFER, 0, buffer, 0, w * h * 4);
      } finally {
        gpu.bindBuffer(gpu.PIXEL_PACK_BUFFER, null);
        this.discard(key);
      }
    } else {
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
    }
    let table = this.palettes.get(levels);
    if (!table) {
      const max = levels - 1;
      table = Uint8Array.from({ length: 256 }, (_, v) =>
        max > 0 ? Math.round((Math.round((v / 255) * max) / max) * 255) : v,
      );
      this.palettes.set(levels, table);
    }
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d')!;
    const img = ctx.createImageData(w, h);
    const d = img.data;
    // WebGL 从左下角读回预乘色。翻转行序时一并还原透明度、量化颜色。
    for (let y = 0; y < h; y++) {
      let j = (h - y - 1) * w * 4;
      const end = (y + 1) * w * 4;
      for (let i = y * w * 4; i < end; i += 4, j += 4) {
        const a = buffer[i + 3];
        if (!a) continue;
        d[j + 3] = a;
        if (a === 255) {
          d[j] = table[buffer[i]];
          d[j + 1] = table[buffer[i + 1]];
          d[j + 2] = table[buffer[i + 2]];
        } else {
          const inv = 255 / a;
          d[j] = table[Math.min(255, Math.round(buffer[i] * inv))];
          d[j + 1] = table[Math.min(255, Math.round(buffer[i + 1] * inv))];
          d[j + 2] = table[Math.min(255, Math.round(buffer[i + 2] * inv))];
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    return out;
  }
}
