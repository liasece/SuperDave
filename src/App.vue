<script setup lang="ts">
import { computed, provide } from 'vue';
import { uiProjection } from './scripts/stores/ui-projection';
import type { UiIconDeps } from './scripts/ui/ui-icon';
import type { GameData } from './scripts/support/types';
import DiveHud from './scripts/ui/DiveHud.vue';
import GenericHud from './scripts/ui/GenericHud.vue';
import DialogBox from './scripts/ui/DialogBox.vue';
import EffectsLayer from './scripts/ui/EffectsLayer.vue';
import TitleScreen from './scripts/ui/TitleScreen.vue';
import ResultsPanel from './scripts/ui/ResultsPanel.vue';
import NightPanel from './scripts/ui/NightPanel.vue';
import EndingScreen from './scripts/ui/EndingScreen.vue';
import CodexPanel from './scripts/ui/CodexPanel.vue';
import PhotoAlbumPanel from './scripts/ui/PhotoAlbumPanel.vue';
import PixelSettingsPanel from './scripts/ui/PixelSettingsPanel.vue';
import ConfirmResetPanel from './scripts/ui/ConfirmResetPanel.vue';
import DebugNav from './scripts/ui/DebugNav.vue';
import PausePanel from './scripts/ui/PausePanel.vue';
import MenuPanel from './scripts/ui/MenuPanel.vue';
import RestaurantChrome from './scripts/ui/RestaurantChrome.vue';
import type { MenuConfirmPayload } from './scripts/stores/ui-projection';
import {
  closeConfirmFromVue,
  closeEndingFromVue,
  closePanelsFromVue,
  closePixelFromVue,
  closeTitleFromVue,
  goDebugNavFromVue,
  pickPixelFromVue,
} from './scripts/ui/ui-facade';
import { invokeModalClose } from './scripts/ui/ui-panels';

const props = defineProps<{
  deps: UiIconDeps;
  data: GameData;
  onAdvanceDialog(): void;
  onPlaySfx(name: string): void;
  soundOn(): boolean;
  onToggleSound(): void;
  pixelLabel(): string;
  onOpenPixelSettings(event: MouseEvent): void;
  onDebugNav(id: string, name: string): void;
  paused(): boolean;
  onResume(): void;
  onPauseHub(): void;
  onEndDive(): void;
  onMenuConfirm?(payload: MenuConfirmPayload): void;
  onMenuStartService?(payload: MenuConfirmPayload): void;
  onRestaurantTab?(tabId: string): void;
}>();

provide('uiIconDeps', props.deps);

/* 左侧快速跳转调试栏按产品要求保留，正式构建也始终渲染（用户裁定覆盖 #420/#422 的
 * 隐藏规格）；顶栏像素徽标仍只在开发构建出现，避免正式界面出现调试控件。 */
const showDebug = import.meta.env.DEV;

const pauseOpen = computed(() => props.paused());
const soundOnState = computed(() => props.soundOn());
const pixelText = computed(() => props.pixelLabel());

function closeModal(): void {
  closePanelsFromVue();
}
function closeCodex(): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断关闭。 */
  }
  closePanelsFromVue();
}
function closePhoto(): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断关闭。 */
  }
  closePanelsFromVue();
}
function closeMenu(): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断关闭。 */
  }
  closePanelsFromVue();
}
function confirmMenu(payload: MenuConfirmPayload): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断确认。 */
  }
  props.onMenuConfirm?.(payload);
}
function startServiceFromMenu(payload: MenuConfirmPayload): void {
  try {
    props.onPlaySfx('coin');
  } catch {
    /* 声音失败不阻断开店。 */
  }
  props.onMenuStartService?.(payload);
}
function restaurantTab(tabId: string): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断点格。 */
  }
  props.onRestaurantTab?.(tabId);
}
function backFromResults(): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断结算。 */
  }
  uiProjection.results = null;
  uiProjection.panel.id = null;
  uiProjection.panel.S = null;
  invokeModalClose('back');
}
function continueFromNight(): void {
  try {
    props.onPlaySfx('coin');
  } catch {
    /* 声音失败不阻断结算。 */
  }
  uiProjection.night = null;
  uiProjection.panel.id = null;
  uiProjection.panel.S = null;
  invokeModalClose('continue');
}
function restartFromEnding(): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断重开。 */
  }
  closeEndingFromVue();
}
function titleNew(): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断开局。 */
  }
  closeTitleFromVue('new');
}
function titleContinue(): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断继续。 */
  }
  closeTitleFromVue('continue');
}
function titleResetRequest(): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断确认。 */
  }
  // 与旧版一致：重置先弹确认框，确认后才关闭标题屏并回调 reset。
  const ui = (window as unknown as { UI?: { confirmReset?: (cb?: () => void) => void } }).UI;
  if (ui?.confirmReset) {
    ui.confirmReset(() => closeTitleFromVue('reset'));
  }
}
function confirmResetYes(): void {
  try {
    props.onPlaySfx('bad');
  } catch {
    /* 声音失败不阻断重置。 */
  }
  closeConfirmFromVue(true);
}
function confirmResetNo(): void {
  try {
    props.onPlaySfx('menu');
  } catch {
    /* 声音失败不阻断取消。 */
  }
  closeConfirmFromVue(false);
}
function debugGo(id: string, name: string): void {
  goDebugNavFromVue(
    id,
    name,
    (n) => props.onPlaySfx(n),
    (target, label) => props.onDebugNav(target, label),
  );
}
</script>

<template>
  <div style="position:absolute;inset:0;pointer-events:none;">
    <DiveHud :deps="props.deps" :on-end-dive="props.onEndDive" />
    <GenericHud :deps="props.deps" />
    <DialogBox :deps="props.deps" :on-advance="props.onAdvanceDialog" />
    <EffectsLayer :deps="props.deps" />

    <button
      id="sound-toggle"
      type="button"
      class="btn btn-ghost"
      style="position:absolute;top:10px;right:10px;z-index:50;padding:6px 12px;font-size:14px;pointer-events:auto;"
      @click="props.onToggleSound"
    >{{ soundOnState ? '🔊 音效' : '🔇 静音' }}</button>
    <button
      v-if="showDebug"
      id="pixel-size-toggle"
      type="button"
      class="btn btn-ghost"
      title="打开像素设置；实时应用于全部场景"
      style="position:absolute;top:52px;right:10px;z-index:50;padding:6px 12px;font-size:14px;white-space:nowrap;pointer-events:auto;"
      @click="(ev: MouseEvent) => props.onOpenPixelSettings(ev)"
    >{{ pixelText }}</button>

    <TitleScreen :on-new="titleNew" :on-continue="titleContinue" :on-reset="titleResetRequest" />
    <ResultsPanel :deps="props.deps" :on-back="backFromResults" :on-close="closeModal" />
    <NightPanel :on-continue="continueFromNight" />
    <EndingScreen :on-restart="restartFromEnding" />
    <CodexPanel :deps="props.deps" :data="props.data" :on-close="closeCodex" />
    <PhotoAlbumPanel :deps="props.deps" :data="props.data" :on-close="closePhoto" />
    <PixelSettingsPanel :on-pick="pickPixelFromVue" :on-close="closePixelFromVue" />
    <ConfirmResetPanel :on-confirm="confirmResetYes" :on-cancel="confirmResetNo" />
    <MenuPanel :deps="props.deps" :data="props.data" :on-close="closeMenu" :on-confirm="confirmMenu" :on-start-service="startServiceFromMenu" />
    <RestaurantChrome :deps="props.deps" :data="props.data" :on-tab="restaurantTab" />

    <PausePanel :open="pauseOpen" :on-resume="props.onResume" :on-hub="props.onPauseHub" />
    <DebugNav :on-go="debugGo" />
  </div>
</template>
