<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { uiProjection, type RewardFlyItem } from '../stores/ui-projection';
import { diveHudExt } from './ui-facade';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';

const props = defineProps<{ deps: UiIconDeps }>();

interface LandedStars {
  flyId: number;
  left: number;
  top: number;
  delay: number;
}

const landedStars = ref<LandedStars[]>([]);
const flyHosts = ref(new Map<number, HTMLElement>());
const started = new Set<number>();

function setFlyHost(id: number, el: Element | null): void {
  if (el instanceof HTMLElement) flyHosts.value.set(id, el);
  else flyHosts.value.delete(id);
}

const flies = computed(() => uiProjection.rewardFlies);

/* WARNING 横幅投影（#46/#203/#204/#205）：文案可复用换字，缺氧由 facade 填「氧气不足！」，
 * 其它系统（背包满、无信号）后续只需改 diveHud.warningText 并把 warningShow 打开。
 * 纯视觉组件：不写任何时间暂停或游戏时钟断言，图 02 里鲨鱼仍在游动就是这个约束。 */
const warningShow = computed(() => diveHudExt().warningShow && uiProjection.diveHud.visible && !uiProjection.results);
const warningText = computed(() => diveHudExt().warningText || '氧气不足！');
/* 紧急度分级（#212）：警告横幅 > 捕获卡 > 切区横幅 > 普通 toast。
 * 捕获卡与 zone 横幅互斥（#211/#395）：卡面在场时压住 zone 横幅等卡面退场，
 * 不新增队列，退场后 zone 由 facade 的 4.35 秒计时自然收口(already shown 剩余时间)。 */
const captureActive = computed(() => uiProjection.captureCard !== null);
const zoneShow = computed(() => uiProjection.zoneBanner.show && !captureActive.value && !warningShow.value);

function logicalCenter(node: HTMLElement | null | undefined): { x: number; y: number } | null {
  if (!node) return null;
  const root = document.getElementById('game-root');
  if (!root) return null;
  const rr = root.getBoundingClientRect();
  const r = node.getBoundingClientRect();
  const scale = rr.width ? rr.width / 1280 : 1;
  if (!scale) return null;
  return {
    x: (r.left + r.width / 2 - rr.left) / scale,
    y: (r.top + r.height / 2 - rr.top) / scale,
  };
}

/* 奖励飞入落点（#64）：顶条已降为调试开关，正式单轨落点锚左下信息板载重行；
 * querySelector 优先取 .dive-depth-stack，调试条在场时再退回首个 .hud-item。 */
function fallbackTarget(): HTMLElement | null {
  return document.querySelector<HTMLElement>('.dive-depth-stack') ?? document.querySelector<HTMLElement>('.hud .hud-item');
}

function startFly(fly: RewardFlyItem): void {
  if (started.has(fly.id)) return;
  started.add(fly.id);
  const host = flyHosts.value.get(fly.id);
  if (!host) return;

  const toEl = fly.toEl ?? fallbackTarget();
  const to = { x: fly.toX, y: fly.toY };
  const dx = to.x - fly.fromX;
  const dy = to.y - fly.fromY;
  const arc = fly.arc;
  let finished = false;

  const finish = (): void => {
    if (finished) return;
    finished = true;
    const idx = uiProjection.rewardFlies.findIndex((x) => x.id === fly.id);
    if (idx >= 0) uiProjection.rewardFlies.splice(idx, 1);
    const target = fly.bumpEl ?? toEl;
    if (target) {
      target.classList.add('hud-bump');
      setTimeout(() => target.classList.remove('hud-bump'), 560);
    }
    for (let i = 0; i < fly.stars; i++) {
      landedStars.value.push({
        flyId: fly.id,
        left: to.x - 30 + i * 16,
        top: to.y - 34,
        delay: i * 126,
      });
      setTimeout(() => {
        const at = landedStars.value.findIndex((s) => s.flyId === fly.id && s.delay === i * 126);
        if (at >= 0) landedStars.value.splice(at, 1);
      }, 600 + i * 126); // 与 CSS reward-star-pop 0.55s 对齐（原 980ms 会让星星以静态终态多停约 0.4 秒）
    }
    started.delete(fly.id);
  };

  if (typeof host.animate === 'function') {
    const anim = host.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      {
        transform: `translate(calc(-50% + ${dx * 0.5}px), calc(-50% + ${dy * 0.5 - arc}px)) scale(1.1)`,
        opacity: 1,
        offset: 0.55,
      },
      {
        transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.7)`,
        opacity: 0.9,
      },
    ], { duration: 1000, easing: 'cubic-bezier(0.23,1,0.32,1)', fill: 'forwards' });
    if (anim && anim.finished && typeof anim.finished.then === 'function') {
      anim.finished.then(finish, finish);
    } else if (anim) {
      (anim as Animation).onfinish = finish;
    }
  } else {
    host.style.transition = 'transform 1s cubic-bezier(0.23,1,0.32,1), opacity 1s ease';
    requestAnimationFrame(() => {
      host.style.transform = `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(0.7)`;
    });
  }
  setTimeout(finish, 1150); // 兜底 finish 对齐飞行时长 1000ms + 宽限（原 1400ms 在无 WAAPI 路径下会让节点以终态多停）
}

watch(flies, async (list) => {
  await nextTick();
  for (const fly of list) {
    if (!fly.toEl) {
      const center = logicalCenter(fallbackTarget());
      if (center) {
        fly.toX = center.x;
        fly.toY = center.y;
      }
    }
    startFly(fly);
  }
});
</script>

<template>
  <!-- 低氧暗角已退役（#214/#215）：crit 只走 WARNING 横幅独占告急级，不再暗角+toast 双通道。
       vignetteOn 投影字段保留在 store 里兼容旧消费方，但本层不再渲染暗角元素。 -->
  <div
    v-if="warningShow"
    class="dive-warning-banner"
    style="position:absolute;left:50%;top:25%;transform:translateX(-50%);z-index:60;pointer-events:none;"
    role="alert"
  >
    <span class="dive-warning-arrow" aria-hidden="true">»</span>
    <span class="dive-warning-word">WARNING</span>
    <span class="dive-warning-sub">{{ warningText }}</span>
    <span class="dive-warning-arrow" aria-hidden="true">«</span>
  </div>

  <div
    v-if="zoneShow"
    :key="uiProjection.zoneBanner.key"
    class="zone-banner show"
    style="position:absolute;left:36px;top:168px;z-index:45;pointer-events:none;"
  >
    <div class="zone-banner-name">{{ uiProjection.zoneBanner.name }}</div>
    <div class="zone-banner-sub">{{ uiProjection.zoneBanner.sub }}</div>
  </div>

  <div
    v-if="uiProjection.sceneFade.active"
    :key="uiProjection.sceneFade.key"
    class="scene-fade is-active"
    style="position:absolute;inset:0;z-index:110;pointer-events:none;"
  />

  <div
    style="position:absolute;top:64px;left:0;right:0;z-index:80;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;"
  >
    <div
      v-for="t in uiProjection.toasts"
      :key="t.id"
      :class="['toast', `toast-${t.type}`]"
      :style="{
        position: 'relative',
        top: 'auto',
        left: 'auto',
        transform: t.shown ? 'translateY(0)' : 'translateY(-14px)',
        opacity: t.shown ? '1' : '0',
        transition: 'opacity .33s ease-out,transform .33s ease-out',
        maxWidth: '86%',
      }"
    >{{ t.text }}</div>
  </div>

  <div
    v-for="fly in flies"
    :key="fly.id"
    :ref="(el) => setFlyHost(fly.id, el as Element | null)"
    class="reward-fly"
    style="position:absolute;z-index:65;pointer-events:none;display:flex;align-items:center;gap:4px;"
    :style="{ left: `${fly.fromX}px`, top: `${fly.fromY}px` }"
  >
    <UiIcon
      v-if="fly.icon"
      :deps="props.deps"
      :icon-key="fly.icon"
      :width="26"
      :height="26"
      :label="fly.text"
    />
    <span v-if="fly.text">{{ fly.text }}</span>
  </div>

  <div
    v-for="(star, i) in landedStars"
    :key="`${star.flyId}-${star.delay}`"
    class="reward-star"
    :style="{ left: `${star.left}px`, top: `${star.top}px`, animationDelay: `${star.delay}ms` }"
  >★</div>

  <div
    v-for="fb in uiProjection.feedbacks"
    :key="fb.id"
    :class="['mini-feedback', fb.win ? 'win' : 'lose']"
    style="position:absolute;left:0;right:0;top:42%;z-index:85;pointer-events:none;text-align:center;"
  >{{ fb.text }}</div>
</template>

<style scoped>
/* WARNING 横幅（#46/#203/#204）：黄虚线上下边、中央 WARNING 大字带中文小字、两侧双箭头。
 * 高度 72px = 720 画高十分之一；top 25% 落在图 02 的「上四分之一」位置，不遮鲨与戴夫中部主体。
 * 组件无全局类名依赖，样式全量收在本 scoped 块里，style.css 只需登记规格不用落码。 */
.dive-warning-banner {
  display: flex; align-items: center; gap: 14px;
  min-width: 560px; height: 72px; padding: 0 22px;
  background: rgba(20, 16, 2, 0.78);
  border-top: 3px dashed #ffd84d;
  border-bottom: 3px dashed #ffd84d;
  border-radius: 4px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
}
.dive-warning-arrow { color: #ffd84d; font-size: 30px; font-weight: 900; line-height: 1; }
.dive-warning-word { color: #ffd84d; font-size: 34px; font-weight: 900; letter-spacing: 0.14em; line-height: 1; }
.dive-warning-sub { color: #fff3b0; font-size: 18px; font-weight: 800; line-height: 1.1; }
</style>
