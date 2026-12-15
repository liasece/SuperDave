<script setup lang="ts">
import { uiProjection } from '../stores/ui-projection';
const props = defineProps<{
  open: boolean;
  onResume(): void;
  onHub(): void;
}>();
</script>

<template>
  <div v-if="props.open" class="pause-panel" style="display:flex;position:absolute;inset:0;z-index:105;">
    <div class="pause-card">
      <h2>暂停</h2>
      <p>按 P 或点「继续」恢复</p>
      <button type="button" class="btn btn-primary" @click="props.onResume">继续</button>
      <button type="button" class="btn btn-ghost" @click="props.onHub">{{ uiProjection.diveHud.visible ? '结束潜水并回港' : uiProjection.restaurantChrome.mode === 'service' ? '打烊结算并回港' : '回到港口' }}</button>
    </div>
  </div>
</template>
