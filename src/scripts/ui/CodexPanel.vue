<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';
import type { GameData } from '../support/types';
import { yen } from './ui-format';

const props = defineProps<{
  deps: UiIconDeps;
  data: GameData;
  onClose(): void;
}>();

const CARD_BONUS: Record<string, number> = { shallow: 5000, mid: 12000, deep: 25000 };
const ZONE_NAMES: Record<string, string> = { shallow: '浅海', mid: '中海', deep: '深海' };

const fishes = computed(() => {
  const table = props.data.fish || {};
  return Object.entries(table).map(([id, raw]) => {
    const f = raw as unknown as Record<string, unknown>;
    return {
      id: String(id),
      name: f.name != null ? String(f.name) : String(id),
      zone: f.zone != null ? String(f.zone) : '',
      boss: !!f.boss,
      seahorse: !!f.seahorse,
      price: Number(f.price) || 0,
      desc: f.desc != null ? String(f.desc) : '',
    };
  });
});

function codexCount(v: unknown): number {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'object') return Number((v as Record<string, unknown>).count) || 0;
  return 0;
}
function codexStars(v: unknown): number {
  return v && typeof v === 'object' ? Number((v as Record<string, unknown>).bestStars) || 0 : 0;
}

const collected = computed(() => {
  const codex = uiProjection.panel.S?.codex ?? {};
  return fishes.value.reduce((n, f) => n + (codexCount(codex[f.id]) > 0 ? 1 : 0), 0);
});
const cardLine = computed(() => {
  const codex = uiProjection.panel.S?.codex ?? {};
  return ['shallow', 'mid', 'deep'].map((zid) => {
    const pool = fishes.value.filter((f) => f.zone === zid && !f.boss && !f.seahorse);
    const have = pool.filter((f) => codexCount(codex[f.id]) > 0).length;
    const mark = pool.length && have === pool.length ? ' ✓ 奖励 ' + CARD_BONUS[zid] + '円' : '';
    return (ZONE_NAMES[zid] || zid) + ' ' + have + '/' + pool.length + mark;
  }).join(' · ');
});
</script>

<template>
  <div
    v-if="uiProjection.panel.id === 'codex'"
    class="overlay"
    style="position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;"
  >
    <div class="modal">
      <div class="modal-title">
        <span>鱼类图鉴（{{ collected }}/{{ fishes.length }}）</span>
        <button type="button" class="modal-close" @click="props.onClose">×</button>
      </div>
      <div class="modal-body" style="max-height:62vh;overflow-y:auto;">
        <div style="font-size:13px;margin-bottom:10px;padding:6px 10px;border:1px solid rgba(255,255,255,0.25);border-radius:6px;">
          Marinca 卡册：{{ cardLine }}
        </div>
        <div class="codex-grid">
          <div
            v-for="f in fishes"
            :key="f.id"
            :class="['codex-card', { locked: codexCount(uiProjection.panel.S?.codex?.[f.id]) <= 0 }]"
          >
            <UiIcon
              :deps="props.deps"
              :icon-key="'fish:' + f.id"
              :width="96"
              :height="56"
              cls="codex-img"
              :label="f.name"
              :style="codexCount(uiProjection.panel.S?.codex?.[f.id]) > 0 ? undefined : { filter: 'brightness(0) opacity(0.35)' }"
            />
            <div class="codex-name">{{ codexCount(uiProjection.panel.S?.codex?.[f.id]) > 0 ? f.name : '？？？' }}<span v-if="codexCount(uiProjection.panel.S?.codex?.[f.id]) === 1" class="codex-new" style="margin-left:6px;color:#ffd84d;font-weight:700;">NEW</span></div>
            <template v-if="codexCount(uiProjection.panel.S?.codex?.[f.id]) > 0">
              <div class="codex-count">
                捕获 {{ codexCount(uiProjection.panel.S?.codex?.[f.id]) }} 条{{ codexStars(uiProjection.panel.S?.codex?.[f.id]) ? ' · ' + codexStars(uiProjection.panel.S?.codex?.[f.id]) + '★' : '' }}
              </div>
              <div style="font-size:12px;opacity:0.9;">单价 {{ yen(f.price) }}</div>
              <div v-if="f.desc" style="font-size:11px;opacity:0.7;line-height:1.35;">{{ f.desc }}</div>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
