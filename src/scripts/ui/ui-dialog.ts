/**
 * 双对话框状态机 — 由旧 ui.js 与 ui2.js 两套打字机收敛而来。
 *
 * 因为旧代码同时保留两套对话框，主控与场景可以分别调用
 * UI.dialog 与 UI2.dialog，两个实现的差异只有打字速度、是否支持
 * 纯字符串行与 icon 覆盖、以及空格之外的 Enter/ESC 处理。因此这里
 * 保留两个 owner 的排队语义，但共用同一份投影和推进逻辑；
 * 这样Vue 组件只需要渲染一份对话框，而调用方仍能按旧签名工作。
 */
import { uiProjection } from '../stores/ui-projection';
import { asArr, asObj } from './ui-format';

export type DialogOwner = 'ui' | 'ui2';

export interface DialogInputLine {
  name: string;
  text: string;
  icon: string;
}

interface DialogState {
  lines: DialogInputLine[];
  idx: number;
  cb: ((arg?: unknown) => void) | null;
  typing: boolean;
  full: string;
  timer: ReturnType<typeof setInterval> | null;
  owner: DialogOwner;
  t0: number;
}

let state: DialogState | null = null;
let keyboardBound = false;
let onSfx: ((name: string) => void) | null = null;

function speedFor(owner: DialogOwner): number {
  return owner === 'ui2' ? 24 : 26;
}

function stopTimer(): void {
  if (state?.timer) clearInterval(state.timer);
  if (state) state.timer = null;
}

function setProjectionFromLine(index: number): void {
  if (!state) return;
  const line = state.lines[index];
  if (!line) return;
  uiProjection.dialog.open = true;
  uiProjection.dialog.owner = state.owner;
  uiProjection.dialog.name = line.name;
  uiProjection.dialog.nameVisible = !!line.name;
  uiProjection.dialog.portraitName = line.name;
  uiProjection.dialog.portraitIcon = line.icon;
  uiProjection.dialog.fullText = line.text;
  uiProjection.dialog.shownText = '';
  uiProjection.dialog.typing = !!line.text.length;
}

function renderLine(index: number): void {
  if (!state) return;
  stopTimer();
  state.idx = index;
  const line = state.lines[index];
  if (!line) return;
  setProjectionFromLine(index);
  state.full = line.text;
  if (!state.full.length) {
    state.typing = false;
    uiProjection.dialog.typing = false;
    return;
  }
  const speed = speedFor(state.owner);
  const owner = state.owner;
  const full = state.full;
  const t0 = Date.now();
  state.t0 = t0;
  state.typing = true;
  state.timer = setInterval(() => {
    if (!state || state.owner !== owner || state.full !== full) {
      if (state?.timer) clearInterval(state.timer);
      return;
    }
    const pos = Math.min(full.length, Math.floor((Date.now() - t0) / speed));
    uiProjection.dialog.shownText = full.slice(0, pos);
    if (pos >= full.length) {
      state.typing = false;
      uiProjection.dialog.typing = false;
      stopTimer();
    }
  }, speed);
}

export function hideDialog(): void {
  stopTimer();
  state = null;
  uiProjection.dialog.open = false;
  uiProjection.dialog.owner = '';
  uiProjection.dialog.typing = false;
  uiProjection.dialog.shownText = '';
}

export function advanceDialog(): void {
  if (!state) return;
  if (state.typing) {
    stopTimer();
    state.typing = false;
    uiProjection.dialog.typing = false;
    uiProjection.dialog.shownText = state.full;
    return;
  }
  onSfx?.('menu');
  if (state.idx + 1 < state.lines.length) {
    renderLine(state.idx + 1);
    return;
  }
  const cb = state.cb;
  hideDialog();
  if (cb) cb();
}

function onDocumentKey(e: KeyboardEvent): void {
  if (!state) return;
  if (e.repeat) return;
  const isUi = state.owner === 'ui';
  const confirm = isUi
    ? e.code === 'Space' || e.key === ' '
    : e.code === 'Space' || e.key === ' ' || e.key === 'Enter';
  if (confirm) {
    e.preventDefault();
    advanceDialog();
  }
}

export function bindUiDialogKeyboard(sfx?: (name: string) => void): void {
  if (sfx) onSfx = sfx;
  if (keyboardBound || typeof document === 'undefined') return;
  document.addEventListener('keydown', onDocumentKey);
  keyboardBound = true;
}

function normalizeLines(lines: unknown, owner: DialogOwner): DialogInputLine[] {
  const out: DialogInputLine[] = [];
  if (owner === 'ui') {
    if (!Array.isArray(lines)) return out;
    for (const raw of lines) {
      const line = asObj(raw);
      if (line.text != null || line.name != null) {
        out.push({
          name: line.name != null ? String(line.name) : '',
          text: line.text != null ? String(line.text) : '',
          icon: typeof line.icon === 'string' ? line.icon : '',
        });
      }
    }
    return out;
  }
  for (const raw of asArr(lines)) {
    if (raw == null) continue;
    if (typeof raw === 'string') {
      out.push({ name: '', text: raw, icon: '' });
      continue;
    }
    const line = asObj(raw);
    if (line.text != null || line.name != null) {
      out.push({
        name: line.name != null ? String(line.name) : '',
        text: line.text != null ? String(line.text) : '',
        icon: typeof line.icon === 'string' ? line.icon : '',
      });
    }
  }
  return out;
}

export function showDialog(
  owner: DialogOwner,
  lines: unknown,
  cb?: (arg?: unknown) => void,
): void {
  stopTimer();
  const list = normalizeLines(lines, owner);
  if (!list.length) {
    hideDialog();
    if (typeof cb === 'function') cb();
    return;
  }
  state = {
    lines: list,
    idx: 0,
    cb: typeof cb === 'function' ? cb : null,
    typing: false,
    full: '',
    timer: null,
    owner,
    t0: 0,
  };
  uiProjection.dialog.open = true;
  renderLine(0);
}

export function hasOpenDialog(): boolean {
  return !!state;
}

export function resetDialogForInit(): void {
  hideDialog();
}
