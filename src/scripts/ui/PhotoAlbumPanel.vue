<script setup lang="ts">
import { computed } from 'vue';
import { num } from './ui-format';
import { uiProjection } from '../stores/ui-projection';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';
import type { GameData } from '../support/types';

const props = defineProps<{
  deps: UiIconDeps;
  data: GameData;
  onClose(): void;
}>();

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

interface PhotoInfo {
  id: string;
  name: string;
  fishId: string | null;
  meta: string;
  note: string;
  icon: string;
}

const infos = computed<PhotoInfo[]>(() => {
  const st = isObj(uiProjection.photoAlbum?.S) ? uiProjection.photoAlbum.S : {};
  const rawPhotos = st.photos;
  const entries: Array<{ key: string; value: unknown }> = [];
  if (Array.isArray(rawPhotos)) {
    rawPhotos.forEach((v, i) => entries.push({ key: String(i), value: v }));
  } else if (isObj(rawPhotos)) {
    Object.keys(rawPhotos).forEach((k) => entries.push({ key: k, value: rawPhotos[k] }));
  }

  const fishTable = props.data.fish || {};
  return entries.map(({ key, value }) => {
    const o = isObj(value) ? value : {};
    const isObjectPhoto = !!value && typeof value === 'object';
    const fishId = o.fishId != null ? String(o.fishId) : (fishTable[key] ? key : null);
    // 修复旧版裸全局 fishName 的崩溃路径：统一从 DATA.fish 查名。
    const name = o.name != null
      ? String(o.name)
      : (fishId ? (fishTable[fishId]?.name ? String(fishTable[fishId].name) : fishId) : key);
    const count = isObjectPhoto
      ? Math.max(0, Math.round(num(o.count, 0)))
      : Math.max(0, Math.round(num(value, 0)));
    const stars = isObjectPhoto ? Math.round(num(o.stars, 0)) : 0;
    const day = Math.round(num(o.day, 0));
    const metaParts: string[] = [];
    if (count > 0) metaParts.push('拍了 ' + count + ' 次');
    else if (stars > 0) metaParts.push(stars + '★');
    if (day > 0) metaParts.push('第 ' + day + ' 天');
    return {
      id: key,
      name,
      fishId,
      meta: metaParts.length ? metaParts.join(' · ') : '已入册',
      note: o.note != null ? String(o.note) : '',
      icon: typeof o.icon === 'string' && o.icon
        ? o.icon
        : (fishId ? 'fish:' + fishId : 'ui:icon_star'),
    };
  });
});

const fishShotCount = computed(() => infos.value.filter((e) => !!e.fishId).length);
</script>

<template>
  <div
    v-if="uiProjection.panel.id === 'photoAlbum'"
    class="overlay"
    style="position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;"
  >
    <div class="modal" style="width:900px;">
      <div class="modal-title">
        <span>照片册（{{ infos.length }} 张）</span>
        <button type="button" class="modal-close" @click="props.onClose">×</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
          <div class="hud-item">
            <UiIcon :deps="props.deps" icon-key="ui:icon_star" :width="18" :height="18" label="照片" />
            <span>照片 {{ infos.length }} 张</span>
          </div>
          <div class="hud-item">
            <UiIcon :deps="props.deps" icon-key="ui:icon_bubble" :width="18" :height="18" label="鱼类" />
            <span>鱼类照片 {{ fishShotCount }} 张</span>
          </div>
        </div>

        <div v-if="!infos.length" class="shop-desc" style="padding:18px 6px;text-align:center;opacity:0.8;">
          还没有照片。潜水时按 F 进入拍照模式，取景框变绿时按下快门，照片会自动入册。
        </div>
        <div v-else class="codex-grid">
          <div v-for="info in infos" :key="info.id" class="codex-card">
            <UiIcon
              :deps="props.deps"
              :icon-key="info.icon"
              :width="120"
              :height="74"
              cls="codex-img"
              :label="info.name"
            />
            <div class="codex-name">{{ info.name }}</div>
            <div class="codex-count">{{ info.meta }}</div>
            <div v-if="info.note" class="codex-desc">{{ info.note }}</div>
          </div>
        </div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:16px;">
          <button type="button" class="btn btn-ghost" @click="props.onClose">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>
