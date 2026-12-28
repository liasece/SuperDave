import { randomSequence } from '../support/random.ts';
/**
 * WebAudio 合成音效 — 由旧 src/js/sfx.js 迁入，合成参数逐字对齐。
 *
 * demo 不引任何音频素材，全部用振荡器现场合成：短促、音量低、无采样。
 * 浏览器要求用户手势后才能出声，所以 AudioContext 延迟到第一次
 * play 时才创建；enabled 关掉时整层静默，也不会创建上下文。
 * 默认关闭声音：存档里明确存过开启才由主控在读档时打开，没设置过
 * 时保持静音，玩家在右上角开关主动打开后才会出声。
 */

export type SfxName =
  | 'shoot'
  | 'hit'
  | 'catch'
  | 'hurt'
  | 'coin'
  | 'sizzle'
  | 'ding'
  | 'perfect'
  | 'bad'
  | 'bubble'
  | 'boss'
  | 'splash'
  | 'eat'
  | 'menu'
  | 'buy'
  | 'win'
  | 'lose';

export interface SfxApi {
  ctx: AudioContext | null;
  enabled: boolean;
  setEnabled(on: boolean): void;
  play(name: string): void;
  /** 内部合成（契约外，仅为与旧文件同名保留可达性；组合根不依赖它们） */
  _tryResume(): void;
  _ensure(): AudioContext | null;
  _tone(freq: number, dur: number, type?: string, vol?: number, slideTo?: number): void;
  _noise(dur: number, vol?: number, lowpass?: number): void;
}

export function createSfx(): SfxApi {
  const noise = randomSequence(14);
  const api: SfxApi = {
    ctx: null,
    enabled: false,

    /* 主动开启/关闭的唯一入口：开启时若已存在被浏览器挂起的上下文，
     * 在这次点击手势里顺手恢复它，后续音效才真的能响。 */
    setEnabled(on: boolean): void {
      api.enabled = !!on;
      if (api.enabled) api._tryResume();
    },

    _tryResume(): void {
      if (!api.ctx || api.ctx.state !== 'suspended' || !api.ctx.resume) return;
      try {
        const p = api.ctx.resume();
        if (p && typeof (p as Promise<void>).catch === 'function') (p as Promise<void>).catch(() => undefined);
      } catch {
        /* 恢复失败不影响后续 _ensure 再试 */
      }
    },

    _ensure(): AudioContext | null {
      if (api.ctx && api.ctx.state !== 'closed') {
        api._tryResume();
        return api.ctx;
      }
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      try {
        api.ctx = new AC();
      } catch {
        // 浏览器可能拒绝分配音频上下文，音效失败不能打断交易或结算。
        return null;
      }
      return api.ctx;
    },

    /* 单个振荡器音符：频率、时长、波形、音量、滑音目标频率 */
    _tone(freq: number, dur: number, type?: string, vol?: number, slideTo?: number): void {
      if (!api.enabled) return;
      const ctx = api._ensure();
      if (!ctx) return;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = (type || 'sine') as OscillatorType;
      o.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
      g.gain.setValueAtTime(vol || 0.08, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + dur + 0.02);
    },

    /* 噪声 burst：水花、煎制声这类没有明确音高的效果 */
    _noise(dur: number, vol?: number, lowpass?: number): void {
      if (!api.enabled) return;
      const ctx = api._ensure();
      if (!ctx) return;
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (noise() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lowpass || 1200;
      const g = ctx.createGain();
      g.gain.value = vol || 0.1;
      src.connect(f);
      f.connect(g);
      g.connect(ctx.destination);
      src.start();
    },

    play(name: string): void {
      if (!api.enabled) return;
      switch (name) {
        case 'shoot':
          api._tone(880, 0.08, 'square', 0.05, 440);
          break;
        case 'hit':
          api._tone(220, 0.1, 'sawtooth', 0.07, 110);
          break;
        case 'catch':
          api._tone(660, 0.09, 'sine', 0.08);
          api._tone(990, 0.12, 'sine', 0.06);
          break;
        case 'hurt':
          api._tone(160, 0.25, 'sawtooth', 0.09, 60);
          break;
        case 'coin':
          api._tone(1320, 0.07, 'square', 0.05);
          setTimeout(() => api._tone(1760, 0.1, 'square', 0.05), 70);
          break;
        case 'sizzle':
          api._noise(0.3, 0.06, 3000);
          break;
        case 'ding':
          api._tone(1568, 0.15, 'sine', 0.07);
          break;
        case 'perfect':
          api._tone(1046, 0.1, 'sine', 0.08);
          setTimeout(() => api._tone(1318, 0.1, 'sine', 0.08), 90);
          setTimeout(() => api._tone(1568, 0.18, 'sine', 0.08), 180);
          break;
        case 'bad':
          api._tone(200, 0.2, 'square', 0.06, 120);
          break;
        case 'bubble':
          api._tone(500, 0.12, 'sine', 0.04, 900);
          break;
        case 'boss':
          api._tone(80, 0.6, 'sawtooth', 0.1, 40);
          api._noise(0.5, 0.08, 500);
          break;
        case 'splash':
          api._noise(0.25, 0.09, 2000);
          break;
        case 'eat':
          api._tone(300, 0.08, 'triangle', 0.06, 200);
          setTimeout(() => api._tone(260, 0.08, 'triangle', 0.05, 180), 100);
          break;
        case 'menu':
          api._tone(784, 0.08, 'sine', 0.06);
          setTimeout(() => api._tone(1046, 0.1, 'sine', 0.06), 80);
          break;
        case 'buy':
          api._tone(523, 0.08, 'square', 0.05);
          setTimeout(() => api._tone(784, 0.12, 'square', 0.05), 80);
          break;
        case 'win':
          [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => api._tone(f, 0.18, 'sine', 0.08), i * 130));
          break;
        case 'lose':
          [392, 330, 262, 196].forEach((f, i) => setTimeout(() => api._tone(f, 0.22, 'sine', 0.07), i * 160));
          break;
        default:
          break;
      }
    },
  };
  return api;
}
