<script setup lang="ts">
import { LEGS, REGIONS } from '../data/voyages';
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';

const props = defineProps<{
  onNew(): void;
  onChallenge(): void;
  onContinue(): void;
  onReset(): void;
}>();

const hasSave = computed(() => uiProjection.title.hasSave);

const fishes = Array.from({ length: 5 }, (_, i) => ({
  top: `${80 + i * 110}px`,
  duration: `${21 + i * 4.5}s`,
  delay: `${-i * 5.55}s`,
}));
const bubbles = Array.from({ length: 9 }, (_, i) => ({
  left: `${50 + i * 145}px`,
  size: `${7 + (i % 4) * 4}px`,
  duration: `${10.5 + (i % 5) * 2.4}s`,
  delay: `${-i * 2.1}s`,
}));
</script>

<template>
  <div
    class="title-screen"
    :inert="uiProjection.confirmResetOpen"
    style="position:absolute;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;text-align:center;box-sizing:border-box;padding:24px;background:linear-gradient(180deg,#0e5e91 0%,#0a3f6b 45%,#06263f 75%,#031424 100%);"
  >
    <div class="title-scene">
      <span
        v-for="(fish, i) in fishes"
        :key="'fish-' + i"
        class="title-fish"
        :style="{ top: fish.top, animationDuration: fish.duration, animationDelay: fish.delay }"
      />
      <span
        v-for="(bubble, i) in bubbles"
        :key="'bubble-' + i"
        class="title-bubble"
        :style="{
          left: bubble.left,
          width: bubble.size,
          height: bubble.size,
          animationDuration: bubble.duration,
          animationDelay: bubble.delay,
        }"
      />
    </div>
    <div class="title-logo">Super 戴夫</div>
    <div class="title-sub">沿着浮标完成四段航线，把白天的渔获变成晚市的招牌菜。</div>
    <div class="route-sample">
      <span v-for="(name, i) of REGIONS" :key="name">
        <b>0{{ i + 1 }}</b> {{ name }}
      </span>
    </div>
    <div class="title-buttons">
      <button type="button" class="btn btn-primary" @click="props.onNew">月湾航季 · {{ LEGS.length }} 航次</button>
      <button
        type="button"
        class="btn"
        :disabled="!hasSave"
        :style="!hasSave ? { opacity: '0.45' } : undefined"
        @click="props.onContinue"
      >继续游戏</button>
      <button type="button" class="btn" @click="props.onChallenge">十日还债挑战</button>
      <button type="button" class="btn btn-danger" @click="props.onReset">重置存档</button>
    </div>
    <small>两个模式共用一个存档。每次返港和打烊都会自动保存。</small>
  </div>
</template>
<style scoped>
.route-sample {display:flex;align-items:center;gap:32px;margin:12px 0 20px;color:#d0f7ff;font-weight:700}
.route-sample b {color:#ffc964;margin-right:7px}
.title-screen small {color:#b2d5e6;font-size:15px}
</style>
