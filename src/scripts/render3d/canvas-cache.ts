/** 场景帧和小图标相差数百倍。按 RGBA 像素估算占用，并保留最近用过的帧。 */
export class CanvasCache {
  private readonly frames = new Map<string, HTMLCanvasElement>();
  bytes = 0;
  constructor(readonly maxBytes: number, private readonly maxCount: number) {}

  get size() { return this.frames.size; }

  get(key: string) {
    const frame = this.frames.get(key);
    if (frame) {
      this.frames.delete(key);
      this.frames.set(key, frame);
    }
    return frame;
  }

  set(key: string, frame: HTMLCanvasElement) {
    const previous = this.frames.get(key);
    if (previous) this.drop(key, previous);
    this.frames.set(key, frame);
    this.bytes += frame.width * frame.height * 4;
    while (this.bytes > this.maxBytes || this.size > this.maxCount) {
      const oldest = this.frames.entries().next().value!;
      this.drop(...oldest);
    }
  }

  delete(key: string) {
    const frame = this.frames.get(key);
    if (frame) this.drop(key, frame);
  }

  private drop(key: string, frame: HTMLCanvasElement) {
    this.frames.delete(key);
    this.bytes -= frame.width * frame.height * 4;
  }

  clear() {
    this.frames.clear();
    this.bytes = 0;
  }
}
