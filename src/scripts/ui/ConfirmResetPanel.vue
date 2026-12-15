<script setup lang="ts">
import { uiProjection } from '../stores/ui-projection';

const props = defineProps<{
  onConfirm(): void;
  onCancel(): void;
}>();
</script>

<template>
  <div
    class="overlay"
    style="position:absolute;inset:0;z-index:120;display:flex;align-items:center;justify-content:center;"
  >
    <div class="modal">
      <div class="modal-title">
        <span>{{ uiProjection.confirmOverwrite ? '开始新游戏' : '重置存档' }}</span>
        <button type="button" class="modal-close" @click="props.onCancel">×</button>
      </div>
      <div class="modal-body">
        <div style="line-height:1.6;opacity:0.9;">{{ uiProjection.confirmOverwrite ? '开始新游戏会覆盖现有存档，之前的进度将无法恢复。' : '删除存档后，所有进度都将丢失，无法恢复。' }}</div>
        <div style="display:flex;gap:10px;justify-content:center;margin-top:16px;">
          <button type="button" class="btn btn-danger" @click="props.onConfirm">{{ uiProjection.confirmOverwrite ? '覆盖并开始' : '确定删除' }}</button>
          <button type="button" class="btn btn-ghost" @click="props.onCancel">取消</button>
        </div>
      </div>
    </div>
  </div>
</template>
