<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { uiProjection } from '../stores/ui-projection';

const props = defineProps<{
  onPick(n: number): void;
  onClose(): void;
}>();

const pixel = computed(() => uiProjection.pixel);
const value = computed(() => pixel.value?.value ?? 2);
const sizes = computed(() => pixel.value?.sizes ?? [1, 2, 3, 4, 5]);

/* 输入框与外部粒度双向同步：面板打开时用当前粒度填充，选按钮时跟着变；
 * 用户直接键入时先不回填，失焦或回车才提交，避免打字中途被重渲染打断。
 * 提交后由 pickPixelFromVue 把 uiProjection.pixel.value 回写成实际粒度，watch 随即刷新输入框。 */
const inputText = ref('');
const isEditing = ref(false);

function formatNum(n: number): string {
  return String(Number(n.toFixed(2)));
}

watch(
  () => value.value,
  (v) => {
    if (!isEditing.value) inputText.value = formatNum(v);
  },
  { immediate: true },
);

function commitInput(): void {
  isEditing.value = false;
  const n = Number.parseFloat(inputText.value);
  if (Number.isFinite(n)) props.onPick(n);
  else inputText.value = formatNum(value.value);
}
</script>

<template>
  <div
    v-if="uiProjection.panel.id === 'pixel' && pixel"
    class="overlay"
    style="position:absolute;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;"
    @click.self="props.onClose"
  >
    <div class="modal" style="width:430px;">
      <div class="modal-title">
        <span>像素设置</span>
        <button type="button" class="modal-close" @click="props.onClose">×</button>
      </div>
      <div class="modal-body">
        <div style="line-height:1.6;opacity:0.9;margin-bottom:14px;">
          选择画面像素块的边长：负数是超采样倍率（越负越细腻平滑），正数是像素块边长（越大越粗），支持小数；选好或输入后立刻应用到全部场景，粒度会记住。
        </div>
        <div style="display:flex;gap:8px;align-items:center;justify-content:center;margin-bottom:12px;">
          <label for="pixel-size-input" style="font-size:13px;opacity:0.85;">像素粒度</label>
          <input
            id="pixel-size-input"
            v-model="inputText"
            type="text"
            inputmode="decimal"
            placeholder="如 1.5 或 -0.5"
            style="width:110px;padding:6px 10px;font-size:14px;text-align:center;"
            @focus="isEditing = true"
            @blur="commitInput"
            @keydown.enter.prevent="commitInput"
          />
          <span style="font-size:12px;opacity:0.6;">回车应用</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">
          <button
            v-for="n in sizes"
            :key="n"
            type="button"
            :class="['btn', n === value ? 'btn-primary' : 'btn-ghost']"
            @click="props.onPick(n)"
          >{{ formatNum(n) }}</button>
        </div>
        <div style="text-align:center;font-size:12px;opacity:0.65;margin-top:12px;">
          当前粒度：像素 {{ formatNum(value) }}（点数字立刻切换，输入后回车应用，点 × 关闭）
        </div>
      </div>
    </div>
  </div>
</template>
