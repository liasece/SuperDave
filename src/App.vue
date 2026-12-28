<script setup lang="ts">
import { computed, provide, onBeforeUnmount, onMounted, watch } from 'vue';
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
import HarbourGuide from './scripts/ui/HarbourGuide.vue';
import PausePanel from './scripts/ui/PausePanel.vue';
import MenuPanel from './scripts/ui/MenuPanel.vue';
import RestaurantChrome from './scripts/ui/RestaurantChrome.vue';
import type { MenuConfirmPayload } from './scripts/stores/ui-projection';
import type { PanelActions } from './scripts/ui/ui-panels';

const props = defineProps<{
  deps: UiIconDeps;
  panels: PanelActions;
  data: GameData;
  onAdvanceDialog(): void;
  onPlaySfx(name: string): void;
  soundOn(): boolean;
  onToggleSound(): void;
  pixelLabel(): string;
  onOpenPixelSettings(event: MouseEvent): void;
  onDebugNav(id: string, name: string): void;
  onTravel(target: string, id?: string): void;
  paused(): boolean;
  onResume(): void;
  onPauseHub(): void;
  onEndDive(): void;
  onRecipeSeen(recipeId: string): void;
  onMenuConfirm(payload: MenuConfirmPayload): void;
  onMenuStartService(payload: MenuConfirmPayload): void;
  onCook(index: number): void;
  onDiningSetting?(value: string): void;
  onRestaurantTab(tabId: string): void;
}>();

provide('uiIconDeps', props.deps);

// 面板的计时器和本地草稿只在面板打开期间存活。
const debug = new URLSearchParams(location.search).get('debug') === '1';
const panel = computed(() => uiProjection.panel.id);
const pauseOpen = computed(() => props.paused());
const soundOnState = computed(() => props.soundOn());
const pixelText = computed(() => props.pixelLabel());

// 确认框覆盖标题；菜单和暂停覆盖仍在场的控件。只允许退出可取消的面板，结算必须明确选择去向。
function dismissPanel(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.repeat || event.isComposing || event.defaultPrevented) return;
  if (uiProjection.confirmResetOpen) props.panels.confirm(false);
  else if (panel.value === 'pixel') props.panels.closePixel();
  else if (['menu', 'dining', 'codex', 'photoAlbum'].includes(panel.value ?? '')) props.panels.close();
  else if (pauseOpen.value) props.onResume();
  else return;
  event.preventDefault();
}
onMounted(() => window.addEventListener('keydown', dismissPanel));
onBeforeUnmount(() => window.removeEventListener('keydown', dismissPanel));

watch(() => uiProjection.confirmResetOpen, (open) => {
  if (open) document.querySelector<HTMLButtonElement>('.overlay .btn-ghost')?.focus({ preventScroll: true });
}, { flush: 'post' });

function confirmMenu(payload: MenuConfirmPayload): void {
  props.onPlaySfx('menu');
  props.onMenuConfirm(payload);
}
function startServiceFromMenu(payload: MenuConfirmPayload): void {
  props.onPlaySfx('coin');
  props.onMenuStartService(payload);
}
function restaurantTab(tabId: string): void {
  props.onPlaySfx('menu');
  props.onRestaurantTab(tabId);
}
function debugGo(id: string, name: string): void {
  props.panels.closeDebugNav();
  props.onDebugNav(id, name);
}
</script>

<template>
  <div style="position: absolute; inset: 0; pointer-events: none">
    <DiveHud :deps="props.deps" :on-end-dive="props.onEndDive" />
    <HarbourGuide
      v-if="uiProjection.harbour && !pauseOpen && (!panel || panel === 'harbour')"
      :view="uiProjection.harbour" :data="data" :deps="deps" :on-travel="props.onTravel"
    />
    <GenericHud :deps="props.deps" />
    <DialogBox :deps="props.deps" :on-advance="props.onAdvanceDialog" />
    <EffectsLayer :deps="props.deps" />

    <div
      v-if="(!uiProjection.panel.id || uiProjection.panel.id === 'title') && !pauseOpen && !uiProjection.confirmResetOpen"
      class="settings-layer"
      :class="{ 'title-settings': panel === 'title' }"
    >
      <div class="game-settings"
        :class="{ 'below-hud': ['farm', 'kelp', 'landfarm', 'village', 'minigame'].includes(uiProjection.debugNav.current) }"
      >
        <button id="pixel-size-toggle" type="button" title="调整画面像素粒度" @click="props.onOpenPixelSettings">{{ pixelText }}</button>
        <button id="sound-toggle" type="button" :aria-pressed="soundOnState" @click="props.onToggleSound">
          {{ soundOnState ? '🔊 音效' : '🔇 静音' }}
        </button>
      </div>
    </div>

    <TitleScreen
      v-if="panel === 'title'"
      :on-new="() => props.panels.title('new')"
      :on-challenge="() => props.panels.title('challenge')"
      :on-continue="() => props.panels.title('continue')"
      :on-reset="() => props.panels.title('reset')"
    />
    <ResultsPanel :on-travel="props.onTravel" v-if="panel === 'results'" :deps="props.deps" :on-back="props.panels.proceed" :on-close="props.panels.close" />
    <NightPanel :on-travel="props.onTravel" v-if="panel === 'night'" :on-continue="props.panels.proceed" />
    <EndingScreen v-if="panel === 'ending'" :on-restart="props.panels.proceed" />
    <CodexPanel v-if="panel === 'codex'" :deps="props.deps" :data="props.data" :on-close="props.panels.close" />
    <PhotoAlbumPanel v-if="panel === 'photoAlbum'" :deps="props.deps" :data="props.data" :on-close="props.panels.close" />
    <PixelSettingsPanel v-if="panel === 'pixel'" :on-pick="props.panels.pickPixel" :on-close="props.panels.closePixel" />
    <ConfirmResetPanel
      v-if="uiProjection.confirmResetOpen"
      :on-confirm="() => props.panels.confirm(true)"
      :on-cancel="() => props.panels.confirm(false)"
    />
    <MenuPanel
      v-if="panel === 'menu'"
      :deps="props.deps"
      :data="props.data"
      :on-close="props.panels.close"
      :on-recipe-seen="props.onRecipeSeen"
      :on-confirm="confirmMenu"
      :on-start-service="startServiceFromMenu"
    />
    <RestaurantChrome
      :on-travel="props.onTravel"
      :deps="props.deps"
      :data="props.data"
      :on-tab="restaurantTab"
      :on-setting="props.onDiningSetting"
      :on-cook="props.onCook"
      :on-close="props.panels.close"
    />

    <PausePanel :open="pauseOpen" :on-resume="props.onResume" :on-hub="props.onPauseHub" />
    <DebugNav v-if="debug" :on-go="debugGo" />
  </div>
</template>

<style scoped>
.settings-layer { position: absolute; inset: 0; pointer-events: none; z-index: 95; }
.game-settings {
  position: absolute;
  top: 14px;
  right: 16px;
  display: flex;
  gap: 4px;
  z-index: 95;
  pointer-events: auto;
}
.below-hud {
  top: 82px;
}
.game-settings button {
  background: #07263ae8;
  color: #e4f8ff;
  padding: 8px 11px;
  border: 1px solid #98e1eb66;
  border-radius: 6px;
  cursor: pointer;
  font: 600 14px system-ui;
}
.game-settings button:hover {
  background: #17556c;
}
@media (max-width: 1150px), (max-height: 650px) {
  .title-settings .game-settings { top: max(10px,env(safe-area-inset-top)); right: max(12px,env(safe-area-inset-right)); }
}
@media (max-aspect-ratio: 4/5) and (min-height: 520px) {
  .settings-layer .game-settings { top: max(10px,env(safe-area-inset-top)); right: max(12px,env(safe-area-inset-right)); }
}
</style>
