<script setup lang="ts">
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
      <button type="button" class="btn btn-ghost" @click="props.onHub">回据点</button>
    </div>
  </div>
</template>
