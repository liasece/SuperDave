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

  function setupHiDPI(): void {
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  function resize(): void {
    const root = document.getElementById('game-root');
    if (!root) return;
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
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
  window.addEventListener(
    'keydown',
    (e) => {
      if (ports.blocked() || ports.handleDialogKey(e)) return;
      if (e.code === 'KeyP' && !e.repeat) {
        ports.togglePause();
        return;
      }
      target()?.onKey(e);
    },
    options,
  );
  // 按下后打开菜单、暂停或切出窗口，松开动作仍需到达原来的场景。
  window.addEventListener('keyup', (e) => controls()?.onKeyUp?.(e), options);
  window.addEventListener('blur', () => controls()?.releaseInput?.(), options);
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
  window.addEventListener('mouseup', () => controls()?.onUp?.(), options);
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
  setupHiDPI();
  resize();
  return {
    ctx,
    dispose() {
      signal.abort();
      controls()?.releaseInput?.();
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
