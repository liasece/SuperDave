<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { uiProjection } from '../stores/ui-projection';

const props = defineProps<{
  onPick(n: number): void;
  onClose(): void;
}>();

const pixel = computed(() => uiProjection.pixel);
const value = computed(() => pixel.value?.value ?? 1.3);
const sizes = computed(() => pixel.value?.sizes ?? [1, 2, 3, 4, 5]);

/* 输入框与外部粒度双向同步：面板打开时用当前粒度填充，选按钮时跟着变；
 * 用户直接键入时先不回填，失焦或回车才提交，避免打字中途被重渲染打断。
 * 提交后由运行端把 uiProjection.pixel.value 回写成实际粒度，watch 随即刷新输入框。 */
const inputText = ref('');
const invalid = ref(false);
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
  const text = inputText.value.trim();
  const n = Number(text);
  invalid.value = !/^(?:\d+\.?\d*|\.\d+)$/.test(text) || n < 0.25 || n > 5;
  if (!invalid.value) {
    props.onPick(n);
    inputText.value = formatNum(value.value);
  }
}
</script>

<template>
  <div
    v-if="pixel"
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
          像素块越小，画面越细腻。你可以输入 0.25 到 5 之间的小数，默认值为 1.3。
        </div>
        <div style="display:flex;gap:8px;align-items:center;justify-content:center;margin-bottom:12px;">
          <label for="pixel-size-input" style="font-size:13px;opacity:0.85;">像素粒度</label>
          <input
            id="pixel-size-input"
            v-model="inputText"
            type="text"
            inputmode="decimal"
            placeholder="例如 1.3"
            style="width:110px;padding:6px 10px;font-size:16px;text-align:center;"
            :aria-invalid="invalid"
            @input="invalid = false"
            @focus="isEditing = true"
            @blur="commitInput"
            @keydown.enter.prevent="commitInput"
          />
          <span style="font-size:12px;opacity:0.6;">回车应用</span>
        </div>
        <div class="pixel-presets" style="gap:8px;justify-content:center;">
          <button
            v-for="n in sizes"
            :key="n"
            type="button"
            :class="['btn', n === value ? 'btn-primary' : 'btn-ghost']"
            @click="invalid = false; inputText = formatNum(n); props.onPick(n)"
          >{{ formatNum(n) }}</button>
        </div>
        <div style="text-align:center;font-size:14px;margin-top:12px;">
          <span v-if="invalid" role="alert">请输入 0.25 至 5 的数字，当前设置未变。</span>
          <span v-else>当前粒度为 {{ formatNum(value) }}，点击数字立即应用。</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pixel-presets { display: flex; flex-wrap: wrap; }
</style>
