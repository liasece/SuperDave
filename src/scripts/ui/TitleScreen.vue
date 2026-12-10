<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';

const props = defineProps<{
  onNew(): void;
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
    v-if="uiProjection.panel.id === 'title'"
    class="title-screen"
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
    <div class="title-logo">潜水员戴夫 demo：蓝洞寿司之味</div>
    <div class="title-sub">白天潜水抓鱼，夜晚经营寿司店，尽快还清 500,000 円的债务！</div>
    <div class="title-buttons">
      <button type="button" class="btn btn-primary" @click="props.onNew">新游戏</button>
      <button
        type="button"
        class="btn"
        :disabled="!hasSave"
        :style="!hasSave ? { opacity: '0.45' } : undefined"
        @click="props.onContinue"
      >继续游戏</button>
      <button type="button" class="btn btn-danger" @click="props.onReset">重置存档</button>
    </div>
  </div>
</template>
