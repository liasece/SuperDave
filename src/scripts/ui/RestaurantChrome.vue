<script setup lang="ts">
import { computed } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import { fmt, yen } from './ui-format';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';
import type { GameData } from '../support/types';

const props = defineProps<{
  deps: UiIconDeps;
  data?: GameData;
  onTab(tabId: string): void;
  onCook(index: number): void;
  onSetting?(value: string): void;
  onClose(): void;
  onTravel(target: string): void;
}>();

const chrome = computed(() => uiProjection.restaurantChrome);
const status = computed(() => chrome.value.status);
const pending = computed(() => chrome.value.mode === 'pending');
const shop = computed(() => uiProjection.panel.S?.restaurant);
const ingredients = computed(() => Object.entries(uiProjection.panel.S?.icebox ?? {}).filter(([, count]) => count > 0));
const serviceGoal = computed(() => {
  const goal = chrome.value.goal, v = status.value;
  if (!goal || !v) return '';
  const scores: Record<string, number> = { signature: v.signature, sales: v.revenue, reviews: v.reviews, tips: v.tips, tables: v.tables, tea: v.tea, perfect: v.perfect };
  const n = scores[goal.key] || 0;
  return (Math.max(n,goal.best) >= goal.quota ? '✓ ' : '') + goal.label + ' ' + fmt(n) + ' / ' + fmt(goal.quota);
});
const guide = computed(() => {
  const v = status.value;
  if (!v) return '';
  if (v.cooking) return '指针经过亮区时按空格，共两次';
  if (pending.value) return v.available ? '空菜单会自动供菜。你也可以选菜并设置份数。' : '缺少食材。你可以回港补货，或开店后直接打烊。';
  if (!v.available) return v.outstanding ? '已经售罄。还有客人未结账，请稍候。' : '客人都已离开。你可以打烊结算了。';
  if (v.orders) return '点气泡上茶，有酒杯时再点一次，然后点亮起的菜品。';
  return v.dishes ? '点击脏盘清桌。空闲时长按空格可以加速。' : '客人入座后，点气泡上茶，再按菜品编号。';
});
const finishes = { wood: '暖木色', teal: '孔雀蓝', plum: '梅子红' };
const TAB_ICONS: Record<string, string> = {
  menu: 'ui:sushi_nigiri',
  research: 'ui:icon_material',
  staff: 'ella',
  ingredients: 'fish:sardine',
  decor: 'ui:icon_amulet',
};
const TAB_ICON_LABELS: Record<string, string> = {
  menu: '菜单', research: '研究', staff: '员工', ingredients: '食材', decor: '装修',
};

function clickTab(tabId: string, visual: string): void {
  if (visual === 'locked') return; // 锁死态拦点（图09），不发事件
  props.onTab(tabId);
}
</script>

<template>
  <div v-if="chrome.visible" class="rc-root">
    <div :inert="!!uiProjection.panel.id || uiProjection.topBar.paused">
    <header v-if="status" class="rc-top">
      <b>第 {{ chrome.day }} 晚</b>
      <span>现金 {{ yen(chrome.cash) }}</span>
      <strong>{{ pending ? '准备营业' : status.closing ? '打烊中' : status.seconds + ' 秒' }}{{ status.fastForward ? ' ×3' : '' }}</strong>
      <span>收入 {{ yen(status.revenue) }}</span>
      <span>上菜 {{ status.dishes }} 份 · 结账 {{ status.reviews }} 位</span>
      <span>声誉 {{ fmt(status.reputation) }}</span>
      <span>好评 {{ chrome.goodReviews + status.reviews }}</span>
      <button v-if="!pending && !status.closing" class="rc-close" @click="clickTab('close', 'lit')" :title="status.outstanding ? '未付款的订单不会计入收入' : '结算今晚的收入'">{{ status.outstanding ? '提前打烊' : '打烊' }}</button>
    </header>
    <div v-if="chrome.bannerVisible" class="rc-banner-wrap">
      <button type="button" class="rc-return" @click="onTravel('hub')">回港整备</button>
      <button type="button" class="rc-banner" @click="clickTab('menu','lit')">
        <UiIcon :deps="props.deps" icon-key="ui:sushi_nigiri" :width="26" :height="26" label="店" />
        {{ chrome.bannerText }}
      </button>
      <button type="button" class="rc-start" @click="clickTab('open','lit')">{{ status?.available ? '开始营业' : '开店清点' }}</button>
    </div>
    <div v-if="status && !status.closing" class="rc-hint" :class="{ pending }">
      <b v-if="serviceGoal">{{ serviceGoal }}</b>
      <span>{{ guide }}</span>
    </div>

    <!-- 底部五宫格（四态只读：lit 可点 / dim 让位压暗 / locked 锁死灰，N 角标） -->
    <nav v-if="!status?.closing && !status?.cooking" class="rc-tabs" :data-mode="chrome.mode" aria-label="经营导航">
      <button
        v-for="tab in chrome.tabs"
        :key="tab.id"
        type="button"
        class="rc-tab"
        :class="['rc-tab-' + tab.visual]"
        :disabled="tab.visual === 'locked'"
        :aria-label="tab.label + (tab.visual === 'locked' ? '（已锁）' : '')"
        @click="clickTab(tab.id, tab.visual)"
      >
        <span v-if="tab.badgeN" class="rc-badge">N</span>
        <UiIcon
          :deps="props.deps"
          :icon-key="TAB_ICONS[tab.id]"
          :width="36"
          :height="36"
          :label="TAB_ICON_LABELS[tab.id] ?? tab.label"
          :style="tab.visual !== 'lit' ? { filter: 'grayscale(1) brightness(0.6)' } : undefined"
        />
        <span class="rc-tab-label">{{ tab.label }}</span>
        <span v-if="tab.visual === 'locked'" class="rc-lock" aria-hidden="true">🔒</span>
      </button>
      <div v-if="!pending && status" class="rc-recipes">
        <button
          v-for="(recipe,i) in chrome.recipes" :key="recipe.id"
          class="rc-recipe" :data-order="recipe.id"
          :class="{ wanted: status.orders & (1 << i) }"
          :disabled="!(status.available & (1 << i))"
          @click="props.onCook(i)"
        >
          <UiIcon :deps="props.deps" :icon-key="recipe.icon" :width="32" :height="32" :label="recipe.name" />
          <span>{{ recipe.name }}<small>{{ !(status.available & (1 << i)) ? '停售' : status.orders & (1 << i) ? '点击制作' : yen(recipe.basePrice) }}</small></span>
          <kbd>{{ i + 1 }}</kbd>
        </button>
      </div>
    </nav>
    </div>
    <div v-if="uiProjection.panel.id === 'dining' && shop" class="rc-backdrop" @click.self="props.onClose">
      <section class="rc-sheet" role="dialog" :aria-label="TAB_ICON_LABELS[chrome.tool || 'menu']">
        <button class="rc-exit" @click="props.onClose">关闭</button>
        <template v-if="chrome.tool === 'ingredients'">
          <h2>冰柜库存</h2>
          <p v-if="!ingredients.length">冰柜还是空的。下潜后带回沙丁鱼和青花鱼就可以制作握寿司。</p>
          <div v-for="[id,n] in ingredients" :key="id" class="rc-row">
            <UiIcon :deps="props.deps" :icon-key="'fish:' + id" :width="48" :height="34" :label="id" />
            {{ props.data?.fish[id]?.name ?? id }}<b>{{ n }} 份</b>
          </div>
        </template>
        <template v-else-if="chrome.tool === 'research'">
          <h2>料理研究 · 料理之火 {{ shop.cookingFire }}</h2>
          <p>每份三星料理在打烊时奖励一点料理之火。研究一道菜消耗一点，制作时指针速度降低 15%。</p>
          <div v-for="r in chrome.recipes" :key="r.id" class="rc-row">{{ r.name }}
            <button :disabled="!pending || !shop.cookingFire || shop.researchedRecipeIds.includes(r.id)" @click="props.onSetting?.(r.id)">
              {{ shop.researchedRecipeIds.includes(r.id) ? '已掌握' : '研究' }}
            </button>
          </div>
        </template>
        <template v-else-if="chrome.tool === 'staff'">
          <h2>员工分工</h2>
          <p>班乔负责备菜，戴夫负责料理、送餐和清桌。你可以安排艾拉为入座的客人倒茶。</p>
          <button :disabled="!pending" @click="props.onSetting?.('tea')">{{ shop.teaAssistant ? '让戴夫倒茶' : '让艾拉倒茶' }}</button>
        </template>
        <template v-else>
          <h2>柜台装修</h2>
          <p>你可以免费更换柜台面板的颜色。</p>
          <button v-for="(label, id) in finishes" :key="id" :disabled="!pending || shop.counterFinish === id" @click="props.onSetting?.(id)">{{ label }}</button>
        </template>
        <p v-if="!pending && chrome.tool !== 'ingredients'">营业期间只可查看。下次开店前可以调整。</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.rc-root { position: absolute; inset: 0; pointer-events: none; font-size: 14px; }
.rc-top {
  position: absolute; top: 13px; left: 40px; right: 220px; height: 44px;
  background: #082032ef; color: #e4f6ff; display:flex; align-items:center;
  justify-content:space-around; gap:10px; border-radius: 9px; padding: 0 13px; font-weight: 700;
}
.rc-top strong, .rc-top b { color: #ffdb75; font-size: 17px; }
.rc-return, .rc-close, .rc-sheet button, .rc-banner, .rc-start {
  pointer-events:auto; cursor:pointer; border:1px solid #6090a9; border-radius:8px;
  background:#143950; color:white; padding:6px 16px; font-weight:700;
}
.rc-banner-wrap, .rc-hint {
  position:absolute; left:50%; transform:translateX(-50%); top:61%;
  display:flex; align-items:center; gap:14px; white-space:nowrap;
}
.rc-banner, .rc-start { display:flex; align-items:center; justify-content:center; gap:10px; height:54px; width:185px; font-size:20px; box-shadow:0 4px #16202c80; }
.rc-start { color:#533308; background:linear-gradient(#ffdd84,#ffaf32); border-color:#ffeaa9; }
.rc-root button:not(:disabled):hover { filter:brightness(1.18); }
.rc-hint { top:10%; padding:7px 17px; border-radius:10px; font-size:14px; color:#fff3cd; background:#0a2534de; }
.rc-hint.pending { top:70%; }
.rc-hint b {color:#81f0da}
.rc-return {height:54px; font-size:17px}
.rc-hint {font-size:16px}
.rc-backdrop { position:absolute; inset:0; pointer-events:auto; background:#071120a3; display:grid; place-items:center; z-index:40; }
.rc-sheet { background:#112f43; color:white; padding:26px 32px; width:520px; max-height:550px; overflow:auto; border-radius:16px; border:2px solid #66a2a9; box-shadow:0 16px 42px #0006; }
.rc-sheet h2 { margin:0 0 16px; color:#ffcf67; }
.rc-sheet p { line-height:1.7; color:#c6e0e7; }
.rc-sheet button { margin:4px; }
.rc-sheet button:disabled { opacity:.55; cursor:default; }
.rc-exit { float:right; }
.rc-row { display:flex; align-items:center; gap:15px; padding:6px; border-top:1px solid #ffffff25; }
.rc-row > :last-child { margin-left:auto; }
.rc-tabs {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  justify-content: center;
  gap: 10px;
  padding: 10px 12px calc(10px + env(safe-area-inset-bottom, 0px));
  background: linear-gradient(180deg, transparent, rgba(8, 32, 48, 0.92));
  pointer-events: none;
}
.rc-tab {
  pointer-events: auto;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 104px;
  padding: 8px 6px 6px;
  background: rgba(8, 32, 48, 0.92);
  border: 2px solid rgba(120, 200, 230, 0.35);
  color: #e7f6f8;
  cursor: pointer;
  clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), 0 100%, 0 10px);
}
.rc-tabs[data-mode="service"] {
  align-items:stretch;
  justify-content:center;
  padding:8px 22px 10px 45px;
  gap:7px;
  background:linear-gradient(180deg, transparent, #081e2d 90%);
}
.rc-tabs[data-mode="service"] .rc-tab { width:5.3%; min-width:0; padding:3px; gap:0; }
.rc-tabs[data-mode="service"] .rc-tab-label { font-size:12px; letter-spacing:0; }
.rc-tabs[data-mode="service"] .rc-tab-dim { order:2; opacity:.82; }
.rc-recipes { order:1; display:flex; flex:1; gap:6px; max-width:870px; margin:0 3px; }
.rc-recipe {
  display:flex; align-items:center; justify-content:space-between; text-align:left;
  flex:1; min-width:0; padding:4px 5px; border-radius:9px; background:#172b40f5; border:2px solid #476075;
  color:#f5fbff; font-size:15px; font-weight:700; pointer-events:auto; cursor:pointer;
}
.rc-recipe span { flex:1; margin-left:3px; white-space:nowrap; font-size:14px }
.rc-recipe small { display:block; margin-top:2px; font-size:12px; color:#97bfd4; }
.rc-recipe kbd { border-radius:5px; padding:2px 5px; background:#ffffff20; }
.rc-recipe.wanted { background:#164e54; border-color:#ffda76; }
.rc-recipe.wanted small { color:#ffda76; }
.rc-recipe:disabled { filter:grayscale(.8); opacity:.8; cursor:default; }
.rc-tab-lit:hover { border-color: #ffd84d; }
.rc-tab-dim { opacity: 0.45; background: rgba(0, 0, 0, 0.72); }
.rc-tab-dim:hover { opacity: 0.75; }
.rc-tab-locked { opacity: 0.4; cursor: not-allowed; background: rgba(20, 20, 24, 0.9); }
.rc-badge {
  position: absolute;
  top: 1px;
  right: 1px;
  background: #e53935;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  min-width: 18px;
  height: 18px;
  line-height: 18px;
  border-radius: 50%;
  text-align: center;
  z-index: 1;
}
.rc-tab-label { font-size: 13px; font-weight: 700; letter-spacing: 2px; }
.rc-lock { position: absolute; bottom: 4px; right: 6px; font-size: 12px; }

.rc-sheet { max-width: 100%; }
.rc-recipe span { white-space: normal; overflow-wrap: anywhere; }
@media (max-width: 1150px), (max-height: 650px) {
  .rc-sheet { max-height: 100%; padding: 16px; }
}
@media (max-aspect-ratio: 4/5) and (min-height: 520px) {
  .rc-top { top: 54px; left: 6px; right: 6px; flex-wrap: wrap; height: auto; gap: 5px 10px; padding: 7px; font-size: 12px; }
  .rc-top strong, .rc-top b { font-size: 14px; }
  .rc-banner-wrap, .rc-hint { left: 6px; right: 6px; transform: none; gap: 5px; justify-content: center; }
  .rc-banner-wrap { top: calc(50% + 28.125vw + 4px); }
  .rc-banner-wrap button { height: 40px; padding: 2px 6px; font-size: 14px; width: auto; flex: 1; }
  .rc-banner :deep(img) { display: none !important; }
  .rc-hint, .rc-hint.pending { top: auto; bottom: calc(50% + 28.125vw + 4px); white-space: normal;
    flex-wrap: wrap; padding: 6px; font-size: 13px; }
  .rc-tabs, .rc-tabs[data-mode="service"] { padding: 6px 4px max(8px,env(safe-area-inset-bottom)); flex-wrap: wrap; gap: 4px; }
  .rc-tabs .rc-tab, .rc-tabs[data-mode="service"] .rc-tab { min-width: 0; flex: 1; padding: 3px 0; }
  .rc-tab-label { font-size: 12px; letter-spacing: 0; }
  .rc-recipes { flex: 1 0 100%; display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); order: -1; gap: 4px; }
  .rc-recipe { padding: 3px; }
  .rc-recipe span { font-size: 12px; margin: 0; }
  .rc-recipe :deep(img) { display: none !important; }
}

</style>
