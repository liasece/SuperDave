<script setup lang="ts">
import { computed } from 'vue';
import type { UiIconDeps } from './ui-icon';
import { useIcon } from './ui-icon';

const props = withDefaults(defineProps<{
  deps: UiIconDeps;
  iconKey?: string | null;
  width?: number;
  height?: number;
  cls?: string;
  label?: string;
  heartFallback?: boolean;
}>(), {
  iconKey: '',
  width: 18,
  height: 18,
  cls: '',
  label: '?',
  heartFallback: false,
});

const w = computed(() => props.width ?? 18);
const h = computed(() => props.height ?? w.value);
const { view } = useIcon(
  props.deps,
  () => props.iconKey ?? '',
  w.value,
  h.value,
);
/* DOM 图标统一最近邻（全局管线域 #2/#100/#328）：图标只来自模型位图，一律 pixelated，
 * 图标边缘的像素缝纪律要求最近邻，auto 只会把整数倍采样糊成混色。
 * 类型标注为 CSSProperties 的子集字面量，避免 vue-tsc 把 computed 推成 string 拒收。 */
const imageRendering = computed(() => 'pixelated' as const);
const fallbackText = computed(() => (props.label ? String(props.label).charAt(0) || '?' : '?'));
</script>

<template>
  <img
    v-if="view.hasSource"
    :class="cls"
    :src="view.src"
    alt=""
    draggable="false"
    :style="{
      display: 'inline-block',
      width: `${w}px`,
      height: `${h}px`,
      objectFit: 'contain',
      verticalAlign: 'middle',
      flexShrink: '0',
      imageRendering,
    }"
  />
  <span
    v-else-if="heartFallback"
    :class="cls"
    :style="{
      display: 'inline-block',
      width: `${w}px`,
      height: `${h}px`,
      color: '#ff5b5b',
      fontSize: '16px',
      lineHeight: '1',
      textAlign: 'center',
      flexShrink: '0',
    }"
  >❤</span>
  <span
    v-else
    :class="cls"
    :style="{
      display: 'inline-flex',
      width: `${w}px`,
      height: `${h}px`,
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(255,255,255,0.14)',
      /* 字母兜底占位随斜切角语言（#117）：小方块切角，不再用圆角。 */
      clipPath: 'polygon(4px 0, 100% 0, 100% calc(100% - 4px), calc(100% - 4px) 100%, 0 100%, 0 4px)',
      color: '#d7eef8',
      fontWeight: '700',
      fontSize: `${Math.max(12, Math.round(h * 0.44))}px`,
      lineHeight: '1',
      flexShrink: '0',
    }"
  >{{ fallbackText }}</span>
</template>
