import { nextFeedbackId, nextFlyId, nextToastId, uiProjection } from '../stores/ui-projection';
import { isRecord as isObj } from '../support/values.ts';
import { clamp } from './ui-format';

export function createEffects() {
  let lastBannerName = '';
  let lastBannerAt = 0;
  let lastBannerDepth = 0;
  let bannerRollToken = 0;
  let bannerTimer: ReturnType<typeof setTimeout> | null = null;
  let fadeTimer: ReturnType<typeof setTimeout> | null = null;

  // 转场时取消旧场景的延时回调。黑场过渡本身需要跨场景完成。
  const timers = new Set<ReturnType<typeof setTimeout>>();
  function later(run: () => void, delay: number) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, delay);
    timers.add(timer);
  }

  function clearScene() {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    clearToasts();
    uiProjection.zoneBanner.show = false;
    bannerRollToken += 1;
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = null;
    lastBannerName = '';
    lastBannerAt = 0;
    lastBannerDepth = 0;
    uiProjection.feedbacks.splice(0, uiProjection.feedbacks.length);
    uiProjection.rewardFlies.splice(0, uiProjection.rewardFlies.length);
    uiProjection.rewardStars.length = 0;
  }

  function resetFade() {
    if (fadeTimer) clearTimeout(fadeTimer);
    fadeTimer = null;
    uiProjection.sceneFade.active = false;
  }

  function toast(text: string, type?: string): void {
    const t = type === 'good' || type === 'bad' ? type : 'info';
    const id = nextToastId();
    uiProjection.toasts.push({ id, text: text != null ? String(text) : '', type: t, shown: false });
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
    const show = (): void => {
      const item = uiProjection.toasts.find((x) => x.id === id);
      if (item) item.shown = true;
    };
    if (raf) raf(() => raf(show));
    else show();
    later(() => {
      const item = uiProjection.toasts.find((x) => x.id === id);
      if (item) item.shown = false;
      later(() => {
        const idx = uiProjection.toasts.findIndex((x) => x.id === id);
        if (idx >= 0) uiProjection.toasts.splice(idx, 1);
      }, 380);
    }, 2800);
  }

  function clearToasts(): void {
    uiProjection.toasts.splice(0, uiProjection.toasts.length);
  }

  function zoneBanner(name: string, sub?: string): void {
    if (name == null || String(name) === '') return;
    const n = String(name);
    const now = Date.now();
    if (n === lastBannerName && now - lastBannerAt < 4200) return;
    lastBannerName = n;
    lastBannerAt = now;
    uiProjection.zoneBanner.name = n;
    uiProjection.zoneBanner.sub = sub != null ? String(sub) : '';
    uiProjection.zoneBanner.show = true;
    uiProjection.zoneBanner.key += 1;

    bannerRollToken += 1;
    const token = bannerRollToken;
    const m = sub != null ? String(sub).match(/^(.*?)(\d+)(\D*)$/) : null;
    if (m) {
      const target = Number.parseInt(m[2], 10);
      const from = lastBannerDepth;
      lastBannerDepth = target;
      if (target !== from) {
        const t0 = Date.now();
        const step = (): void => {
          if (token !== bannerRollToken) return;
          const k = Math.min(1, (Date.now() - t0) / 900);
          const eased = 1 - Math.pow(1 - k, 3);
          uiProjection.zoneBanner.sub = m[1] + Math.round(from + (target - from) * eased) + m[3];
          if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }
    }

    if (bannerTimer) clearTimeout(bannerTimer);
    /* 演示时长 4.35 秒（#211/#395）：与捕获卡 4.2 秒同长易叠层，正式版应缩至约 1.6 秒
     * 或与捕获卡互斥排队；当前互斥由 EffectsLayer 的渲染优先级承担（捕获卡优先时
     * 压住 zone 横幅），确认策略前先标注演示值，不抢跑改短。 */
    bannerTimer = setTimeout(() => {
      uiProjection.zoneBanner.show = false;
    }, 4350);
  }

  function sceneFade(): void {
    uiProjection.sceneFade.active = true;
    uiProjection.sceneFade.key += 1;
    if (fadeTimer) clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => {
      uiProjection.sceneFade.active = false;
    }, 400); // 场景已在输入回调里切换，只淡出遮罩，避免新场景先亮起再变黑。
  }

  function feedbackBurst(win: boolean, text?: string): void {
    const id = nextFeedbackId();
    uiProjection.feedbacks.push({
      id,
      win: !!win,
      text: text != null ? String(text) : win ? '★ 成功！' : '✕ 失败',
    });
    later(() => {
      const idx = uiProjection.feedbacks.findIndex((x) => x.id === id);
      if (idx >= 0) uiProjection.feedbacks.splice(idx, 1);
    }, 1850); // 与 CSS mini-feedback 1.8s 总时长对齐，避免在淡出段中途消失
  }

  function rewardFly(opts?: unknown): void {
    const o = isObj(opts) ? opts : {};
    const fromRaw = isObj(o.from) ? o.from : null;
    const toRaw = isObj(o.to) ? o.to : null;
    const from =
      fromRaw && Number.isFinite(Number(fromRaw.x)) && Number.isFinite(Number(fromRaw.y))
        ? { x: Number(fromRaw.x), y: Number(fromRaw.y) }
        : { x: 640, y: 360 };
    const toEl = (o.toEl as HTMLElement | null | undefined) ?? null;
    const bumpEl = (o.bumpEl as HTMLElement | null | undefined) ?? null;
    const to =
      toRaw && Number.isFinite(Number(toRaw.x)) && Number.isFinite(Number(toRaw.y))
        ? { x: Number(toRaw.x), y: Number(toRaw.y) }
        : { x: 100, y: 40 };
    const dx = to.x - from.x;
    const arc = Math.min(160, Math.max(40, Math.abs(dx) * 0.3));
    const stars = clamp(Math.round(Number(o.stars) || 0), 0, 5);
    const id = nextFlyId();
    uiProjection.rewardFlies.push({
      id,
      fromX: from.x,
      fromY: from.y,
      toX: to.x,
      toY: to.y,
      arc,
      icon: typeof o.icon === 'string' ? o.icon : '',
      text: o.text != null ? String(o.text) : '',
      stars,
      toEl: toEl ?? null,
      bumpEl: bumpEl ?? null,
    });
    /* 兜底清理只对齐到飞行时长（WAAPI 1000ms + 宽限）：落点回弹由 EffectsLayer
     * 的 finish 独占触发，此处不再重复加 hud-bump——原两边各弹一次会在 1400ms 再跳一下。 */
    later(() => {
      const idx = uiProjection.rewardFlies.findIndex((x) => x.id === id);
      if (idx >= 0) uiProjection.rewardFlies.splice(idx, 1);
    }, 1500);
  }

  return { toast, zoneBanner, sceneFade, feedbackBurst, rewardFly, clearScene, clearToasts, resetFade };
}
