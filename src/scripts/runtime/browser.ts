import type { SceneControls } from './scene-host.ts';

const W = 1280,
  H = 720;

interface BrowserPorts {
  controls(): SceneControls | null;
  handleDialogKey(key: KeyboardEvent): boolean;
  paused(): boolean;
  blocked(): boolean;
  togglePause(): void;
  invalidate(): void;
  suppressContextMenu(): boolean;
}

export function bindBrowser(ports: BrowserPorts) {
  const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) throw new Error('游戏画布不可用');
  const { controls } = ports;
  const signal = new AbortController();
  const options = { signal: signal.signal };

  let pixelRatio = 0;
  function setupHiDPI(): void {
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (pixelRatio === dpr) return;
    // 修改画布尺寸会清空已有画面。暂停、结算和打开菜单时可能一直没有下一帧。
    const snapshot = pixelRatio ? document.createElement('canvas') : null;
    if (snapshot) {
      snapshot.width = canvas.width;
      snapshot.height = canvas.height;
      snapshot.getContext('2d')?.drawImage(canvas, 0, 0);
    }
    pixelRatio = dpr;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (snapshot) ctx.drawImage(snapshot, 0, 0, W, H);
  }

  function watchResolution(): void {
    // 将窗口移到另一块屏幕后，CSS 视口大小可以不变。
    const query = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    query.addEventListener('change', () => {
      setupHiDPI();
      watchResolution();
    }, { ...options, once: true });
  }

  function resize(): void {
    setupHiDPI();
    const root = document.getElementById('game-root');
    if (!root) return;
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    root.style.setProperty('--stage-scale', String(s));
    root.style.transform = `translate(-50%, -50%) scale(${s})`;
  }

  function canvasPos(e: MouseEvent): { x: number; y: number } {
    if (!canvas) return { x: 0, y: 0 };
    const r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * (W / r.width),
      y: (e.clientY - r.top) * (H / r.height),
    };
  }

  const target = () => (ports.blocked() || ports.paused() ? null : controls());
  const held = new Map<string, SceneControls>();
  function releaseInput() {
    held.clear();
    controls()?.releaseInput?.();
  }
  // 鼠标操作常驻按钮后，空格仍用于游戏。用 Tab 选中按钮则保留原生键盘激活。
  window.addEventListener('click', (e) => {
    if (!e.detail || !target() || !(e.target instanceof Element)) return;
    const button = e.target.closest('button');
    if (button && button === document.activeElement) button.blur();
  }, options);
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement) {
        if (e.target.isContentEditable || e.target.matches('input, textarea, select')) return;
        if (e.target.closest('button, a[href]') && (e.code === 'Space' || e.key === 'Enter')) return;
      }
      if (ports.blocked() || ports.handleDialogKey(e)) return;
      if (e.code === 'KeyP' && !e.repeat) {
        held.clear();
        ports.togglePause();
        return;
      }
      const scene = target();
      if (!scene) return;
      // 允许持续移动、滚动和开火，避免长按交互键反复开关面板或重复购买。
      if (e.repeat && (held.get(e.code) !== scene || !/^(Arrow.+|Key[WASD]|PageUp|PageDown|Space)$/.test(e.code))) return;
      held.set(e.code, scene);
      scene.onKey(e);
    },
    options,
  );
  // 按下后打开菜单、暂停或切出窗口，松开动作仍需到达原来的场景。
  window.addEventListener('keyup', (e) => {
    const scene = held.get(e.code);
    held.delete(e.code);
    if (scene && scene === controls()) scene.onKeyUp?.(e);
  }, options);
  window.addEventListener('blur', releaseInput, options);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseInput();
  }, options);
  canvas.addEventListener(
    'mousemove',
    (e) => {
      const p = canvasPos(e);
      target()?.onMove?.(p.x, p.y);
    },
    options,
  );
  canvas.addEventListener(
    'mousedown',
    (e) => {
      if (e.button !== 0) return;
      const p = canvasPos(e);
      target()?.onDown?.(p.x, p.y);
    },
    options,
  );
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) controls()?.onUp?.();
  }, options);
  canvas.addEventListener(
    'click',
    (e) => {
      const scene = target();
      // 按下时就需要响应的场景已经执行了本次点击。
      if (!scene || scene.onDown) return;
      const p = canvasPos(e);
      scene.onClick(p.x, p.y);
      ports.invalidate();
    },
    options,
  );
  canvas.addEventListener('wheel', (e) => target()?.onWheel?.(e), { ...options, passive: false });
  canvas.addEventListener(
    'contextmenu',
    (e) => {
      if (ports.suppressContextMenu()) e.preventDefault();
    },
    options,
  );
  window.addEventListener('resize', resize, options);
  watchResolution();
  resize();
  return {
    ctx,
    dispose() {
      signal.abort();
      releaseInput();
    },
  };
}

export function drawIdleSea(ctx: CanvasRenderingContext2D, idleT: number) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0a3d5c');
  g.addColorStop(1, '#02141f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(140,210,240,0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i += 1) {
    const y = H - ((idleT * 40 + i * 90) % (H + 80));
    const x = (i * 173 + Math.sin(idleT * 1 + i) * 30) % W;
    ctx.beginPath();
    ctx.arc(x, y, 4 + (i % 5) * 3, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export function startFrames(step: (dt: number, idleT: number) => void) {
  let last = 0;
  let elapsed = 0;
  let frameId: number;
  function frame(t: number) {
    frameId = requestAnimationFrame(frame);
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016);
    last = t;
    elapsed += dt;
    step(dt, elapsed);
  }
  frameId = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(frameId);
}
