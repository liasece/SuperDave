/**
 * 界面格式化工具 — 由旧 ui.js/ui2.js 的同名小工具收敛而来。
 *
 * 因为 Vue 组件只负责按投影渲染，所以千分位、秒格式、稳定色块和
 * 数字容错都放在这里供门面与组件共用；这样结算、HUD 和照片册的
 * 文本不会因为每个组件各写一份格式化函数而出现口径漂移。
 */

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function num(v: unknown, d = 0): number {
  const n = typeof v === 'number' ? v : Number.parseFloat(String(v));
  return Number.isFinite(n) ? n : d;
}

export function fmt(n: unknown): string {
  const v = num(n, 0);
  const neg = v < 0;
  const s = String(Math.round(Math.abs(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + s;
}

export function yen(n: unknown): string {
  return fmt(n) + '円';
}

export function fmtTime(sec: unknown): string {
  const v = Math.max(0, Math.ceil(num(sec, 0)));
  const m = Math.floor(v / 60);
  const s = v % 60;
  return m + ':' + (s < 10 ? '0' : '') + s;
}

const PALETTE = ['#2f6fe0', '#9b5de5', '#e07b39', '#3f8f6b', '#c0543d', '#4a7fa5', '#8e5aa8'];

export function hashColor(s: unknown): string {
  const text = String(s == null ? '' : s);
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length] ?? PALETTE[0];
}

export function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

export function pickNum(obj: unknown, keys: string[]): number | null {
  if (!obj || typeof obj !== 'object') return null;
  const o = obj as Record<string, unknown>;
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}
