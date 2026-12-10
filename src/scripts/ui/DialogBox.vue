<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import { hashColor } from './ui-format';
import type { UiIconDeps } from './ui-icon';
import { resolveIconView } from './ui-icon';

const props = defineProps<{
  deps: UiIconDeps;
  onAdvance: () => void;
}>();

const dialog = computed(() => uiProjection.dialog);

const portraitKey = computed(() => {
  if (dialog.value.portraitIcon) return dialog.value.portraitIcon;
  return props.deps.actors.portraitKeyForName(dialog.value.portraitName);
});
const portraitView = computed(() => resolveIconView(props.deps, portraitKey.value ?? '', 72, 72));
const portraitSrc = computed(() => portraitView.value.src);
const portraitRender = computed(() => {
  if (!portraitKey.value || !portraitView.value.hasSource) return 'fallback';
  return 'image';
});
const portraitImageRendering = computed(() => {
  const v = portraitView.value;
  if (v.modelUrl) return 'auto';
  return 'pixelated';
});
const fallbackLetter = computed(() => String(dialog.value.portraitName || '？').charAt(0) || '？');
const fallbackColor = computed(() => hashColor(dialog.value.portraitName));
</script>

<template>
  <div
    v-if="dialog.open"
    class="dialog-advance-layer"
    style="position:absolute;inset:0;display:flex;align-items:flex-end;justify-content:center;padding:0 16px 26px;box-sizing:border-box;user-select:none;cursor:pointer;"
    :style="{ zIndex: dialog.owner === 'ui2' ? 70 : 20 }"
    @click="props.onAdvance"
  >
    <div class="dialog-box" style="display:flex;align-items:center;pointer-events:auto;">
      <div style="flex-shrink:0;display:flex;align-items:center;margin-right:12px;">
        <div style="display:flex;align-items:center;">
          <img
            v-if="portraitRender === 'image'"
            :src="portraitSrc"
            :alt="dialog.portraitName"
            draggable="false"
            class="dialog-portrait"
            :style="{
              width: '72px',
              height: '72px',
              objectFit: 'contain',
              imageRendering: portraitImageRendering,
            }"
          />
          <div
            v-else-if="portraitRender === 'fallback'"
            class="dialog-portrait"
            :style="{
              width: '72px',
              height: '72px',
              borderRadius: '50%',
              background: fallbackColor,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontWeight: '700',
              fontSize: '30px',
            }"
          >{{ fallbackLetter }}</div>
        </div>
      </div>
      <div style="flex:1;min-width:0;">
        <div v-if="dialog.nameVisible" class="dialog-name">{{ dialog.name }}</div>
        <div class="dialog-text" style="min-height:1.4em;">{{ dialog.shownText }}</div>
      </div>
    </div>
  </div>
</template>
