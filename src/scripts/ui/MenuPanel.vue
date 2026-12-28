<script setup lang="ts">
// 菜单编辑只改草稿。查看菜谱、确认份量和开店分别交给宿主处理。
import { computed, ref } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import type { MenuConfirmPayload } from '../stores/ui-projection';
import type { GameState, GameData, RecipeDef } from '../support/types';
import {
  RECIPE_MENU_META,
  FISH_ORIGIN_DEPTH,
  MENU_STAR_PRICE_FACTORS,
  sortRecipeIdsForMenu,
} from '../data/menu';
import { yen } from './ui-format';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';

const props = defineProps<{
  deps: UiIconDeps;
  data: GameData;
  onClose(): void;
  onRecipeSeen(recipeId: string): void;
  onConfirm(payload: MenuConfirmPayload): void;
  onStartService(payload: MenuConfirmPayload): void;
}>();

const recipes = uiProjection.restaurantChrome.recipes.length ? uiProjection.restaurantChrome.recipes : props.data.recipes;
const SLOT_COUNT = 5; // 图04 左栏一行已选 + 四行空槽（接口事实，非店级上限，#450 待核）

const slots = ref<Array<string | null>>(Array.from({ length: SLOT_COUNT }, () => null));
const portions = ref<Record<string, number>>({});
const selectedId = ref<string | null>(null);
const activeSlot = ref(0);
const sortKey = ref<'obtained' | 'tastiness'>('obtained');
const autoSupply = ref(false);
const seenNew = ref<string[]>([]);
const openedIds = ref<string[]>([]);

function saveState(): GameState | null {
  return uiProjection.panel.S;
}
function iceboxOf(id: string): number {
  const n = saveState()?.icebox?.[id];
  return typeof n === 'number' && n > 0 ? n : 0;
}
function materialHeld(id: string): number {
  const n = saveState()?.materials?.[id];
  return typeof n === 'number' && n > 0 ? n : 0;
}
function recipeById(id: string | null): RecipeDef | null {
  if (!id) return null;
  return recipes.find((r) => r.id === id) ?? null;
}
/** 可做份数：逐材料 floor(持有/需求) 取最小（#91/#447，份数 0 时中栏数字变灰）。 */
function servingsOf(recipe: RecipeDef): number {
  let best = Number.POSITIVE_INFINITY;
  for (const c of recipe.fishCost) {
    const need = c.n > 0 ? c.n : 1;
    best = Math.min(best, Math.floor(iceboxOf(c.id) / need));
  }
  const meta = RECIPE_MENU_META[recipe.id];
  for (const c of meta?.extraMaterials ?? []) {
    const need = c.n > 0 ? c.n : 1;
    best = Math.min(best, Math.floor(materialHeld(c.id) / need));
  }
  return Number.isFinite(best) ? best : 0;
}

// 槽位与份数属于当前草稿，只有确认或开店才交给存档。
function payload(extra?: Partial<MenuConfirmPayload>): MenuConfirmPayload {
  return {
    slots: [...slots.value],
    portions: { ...portions.value },
    autoSupply: autoSupply.value,
    selectedRecipeId: selectedId.value,
    ...extra,
  };
}
function announce(kind: 'confirm' | 'startService'): void {
  const via = kind === 'startService' ? props.onStartService : props.onConfirm;
  via(payload());
}

const editing = computed(() => uiProjection.restaurantChrome.mode === 'pending');
function changePortions(id: string, delta: number) {
  const recipe = recipeById(id);
  if (recipe) portions.value[id] = Math.max(1, Math.min(servingsOf(recipe), (portions.value[id] || 1) + delta));
}

const menu = saveState()?.restaurant?.menu;
slots.value = Array.from({ length: SLOT_COUNT }, (_, i) => menu?.slots?.[i] ?? null);
portions.value = { ...(menu?.portions ?? {}) };
autoSupply.value = menu?.autoSupply ?? false;
openedIds.value = [...(menu?.openedRecipeIds ?? [])];
seenNew.value = [...(menu?.seenNewRecipeIds ?? [])];
activeSlot.value = Math.max(0, slots.value.findIndex((s) => s == null));
selectedId.value = slots.value.find((s) => s != null) ?? props.data.recipes[0]?.id ?? null;

const sortedRecipes = computed<RecipeDef[]>(() => {
  const S = saveState();
  const slice = S?.restaurant;
  const ids = recipes.map((r) => r.id);
  const sorted = sortRecipeIdsForMenu(ids, sortKey.value, slice?.menu.obtainedAt ?? {}, slice?.tastinessBest ?? {});
  return sorted.map((id) => recipeById(id)).filter((r): r is RecipeDef => r != null);
});

function isNew(recipeId: string): boolean {
  if (seenNew.value.includes(recipeId)) return false;
  if (openedIds.value.length > 0) return openedIds.value.includes(recipeId);
  return props.data.recipes[0]?.id === recipeId; // 演示首批默认首格 NEW（#448）
}
function markSeen(recipeId: string): void {
  if (!seenNew.value.includes(recipeId)) seenNew.value.push(recipeId);
  if (!openedIds.value.includes(recipeId)) openedIds.value.push(recipeId);
  props.onRecipeSeen(recipeId);
}

function clickSlot(index: number): void {
  activeSlot.value = index;
  const rid = slots.value[index];
  if (rid) selectedId.value = rid;
}
function clickRecipe(recipe: RecipeDef): void {
  selectedId.value = recipe.id;
  markSeen(recipe.id);
  const servings = servingsOf(recipe);
  const existing = slots.value.indexOf(recipe.id);
  if (existing >= 0) activeSlot.value = existing;
  else if (editing.value && servings > 0) {
    const replaced = slots.value[activeSlot.value];
    if (replaced && replaced !== recipe.id) portions.value[replaced] = 0;
    slots.value[activeSlot.value] = recipe.id;
    portions.value[recipe.id] = 1;
    const nextEmpty = slots.value.findIndex((s, i) => i !== activeSlot.value && s == null);
    if (nextEmpty >= 0) activeSlot.value = nextEmpty;
  }
}
function clearSlot(index: number): void {
  const rid = slots.value[index];
  if (rid) portions.value[rid] = 0;
  slots.value[index] = null;
  activeSlot.value = index;
  selectedId.value = props.data.recipes[0]?.id ?? null;
}
function toggleAutoSupply(): void {
  autoSupply.value = !autoSupply.value;
}
function discardPool(): void {
  slots.value.fill(null);
  portions.value = {};
  activeSlot.value = 0;
}

const selectedRecipe = computed(() => recipeById(selectedId.value));
const selectedMeta = computed(() => (selectedId.value ? RECIPE_MENU_META[selectedId.value] : undefined));
const selectedServings = computed(() => (selectedRecipe.value ? servingsOf(selectedRecipe.value) : 0));
const selectedTastiness = computed(() => {
  const S = saveState();
  const slice = S?.restaurant;
  const best = selectedId.value ? slice?.tastinessBest[selectedId.value] : undefined;
  return typeof best === 'number' && best > 0 ? best : (selectedMeta.value?.tastinessDemo ?? null);
});
const materialRows = computed(() => {
  const r = selectedRecipe.value;
  if (!r) return [];
  const rows = r.fishCost.map((c) => ({
    id: c.id,
    name: props.data.fish[c.id]?.name ?? c.id,
    held: iceboxOf(c.id),
    need: c.n,
    origin: FISH_ORIGIN_DEPTH[c.id] ?? props.data.zones.find(z => z.id === props.data.fish[c.id]?.zone)?.name ?? '海域',
    short: iceboxOf(c.id) < c.n,
    iconKey: 'fish:' + c.id,
  }));
  for (const c of selectedMeta.value?.extraMaterials ?? []) {
    rows.push({
      id: c.id,
      name: props.data.materials[c.id]?.name ?? c.id,
      held: materialHeld(c.id),
      need: c.n,
      origin: FISH_ORIGIN_DEPTH[c.id] ?? '海域',
      short: materialHeld(c.id) < c.n,
      iconKey: props.data.materials[c.id]?.icon ?? 'ui:icon_material',
    });
  }
  return rows;
});
const starPriceText = computed(() => {
  const r = selectedRecipe.value;
  if (!r) return '';
  return MENU_STAR_PRICE_FACTORS.map((f, i) => `${i + 1}星 ${yen(Math.round(r.basePrice * f))}`).join(' · ');
});
</script>

<template>
  <div
    class="overlay mp-overlay"
    style="position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;"
  >
    <div class="mp-shell">
      <div class="mp-title">
        <span>{{ editing ? '编排今晚的菜单' : '今晚的菜单' }}</span>
        <button type="button" class="modal-close" aria-label="关闭菜单" @click="props.onClose">×</button>
      </div>
      <div class="mp-body">
        <!-- 左栏：今日菜单 -->
        <section class="mp-col mp-left" aria-label="今日菜单">
          <h3>今日菜单</h3>
          <p class="mp-note">{{ slots.some(Boolean) ? '打烊后清空菜单，未用的食材留在冰柜里。' : '没有选菜时，客人可以点冰柜材料足够的所有菜。' }}</p>
          <div
            v-for="(rid, i) in slots"
            tabindex="0"
            @keydown.enter.self.prevent="clickSlot(i)"
            @keydown.space.self.prevent="clickSlot(i)"
            :key="i"
            class="mp-slot"
            :class="{ active: activeSlot === i, filled: rid != null }"
            @click="clickSlot(i)"
          >
            <template v-if="rid && recipeById(rid)">
              <UiIcon :deps="props.deps" :icon-key="recipeById(rid)?.icon" :width="34" :height="34" :label="recipeById(rid)?.name" />
              <span class="mp-slot-main">
                {{ recipeById(rid)?.name }}
                <small>{{ autoSupply ? servingsOf(recipeById(rid)!) : portions[rid] }} 份 · 售价 {{ yen(recipeById(rid)?.basePrice ?? 0) }}</small>
              </span>
              <template v-if="editing && !autoSupply">
                <button class="mp-mini" aria-label="减少一份" @click.stop="changePortions(rid,-1)">−</button>
                <button class="mp-mini" aria-label="增加一份" @click.stop="changePortions(rid,1)">+</button>
              </template>
              <button v-if="editing" type="button" class="mp-mini" aria-label="移除该菜" @click.stop="clearSlot(i)">×</button>
            </template>
            <span v-else class="mp-empty">+ 请添加料理</span>
          </div>
          <div v-if="editing" class="mp-left-actions">
            <button type="button" class="btn btn-ghost" :class="{ 'mp-on': autoSupply }" @click="toggleAutoSupply">
              自动供应{{ autoSupply ? '：开' : '：关' }}
            </button>
            <button type="button" class="btn btn-ghost" @click="discardPool">清空菜单</button>
          </div>
        </section>

        <!-- 中栏：菜谱网格 -->
        <section class="mp-col mp-mid" aria-label="菜谱">
          <div class="mp-mid-head">
            <h3>菜谱</h3>
            <label>
              排序
              <select v-model="sortKey" aria-label="菜谱排序">
                <option value="obtained">按获得</option>
                <option value="tastiness">按美味度</option>
              </select>
            </label>
          </div>
          <div class="mp-grid">
            <button
              v-for="r in sortedRecipes"
              :key="r.id"
              type="button"
              class="mp-cell" :data-recipe="r.id"
              :class="{ selected: selectedId === r.id, zero: servingsOf(r) === 0 }"
              @click="clickRecipe(r)"
            >
              <span v-if="isNew(r.id)" class="mp-new">NEW</span>
              <span class="mp-lv">{{ r.id.startsWith('coast_') ? '时令' : '等级 ' + r.difficulty }}</span>
              <UiIcon :deps="props.deps" :icon-key="r.icon" :width="52" :height="52" :label="r.name" />
              <span class="mp-cell-name">{{ r.name }}</span>
              <span class="mp-servings">{{ servingsOf(r) }} 份</span>
              <span v-if="servingsOf(r) === 0" class="mp-soldout" :title="slots.includes(r.id) ? '菜单池份量为零' : '材料不足或未上架'">✕</span>
            </button>
            <p v-if="sortedRecipes.length === 0" class="mp-note">暂无菜谱（配方池结构待录入）</p>
          </div>
        </section>

        <!-- 右栏：单品详情 -->
        <section class="mp-col mp-right" aria-label="单品详情">
          <h3>单品详情</h3>
          <template v-if="selectedRecipe">
            <div class="mp-detail-head">
              <UiIcon :deps="props.deps" :icon-key="selectedRecipe.icon" :width="64" :height="64" :label="selectedRecipe.name" />
              <div>
                <strong>{{ selectedRecipe.name }}</strong>
                <div class="mp-three">
                  <span>{{ yen(selectedRecipe.basePrice) }}<small>售价</small></span>
                  <span>{{ selectedTastiness ?? '—' }}<small>美味度</small></span>
                  <span>{{ selectedServings }}<small>份数</small></span>
                </div>
              </div>
            </div>
            <p class="mp-flavor">{{ selectedMeta?.flavorText ?? selectedRecipe.desc }}</p>
            <ul class="mp-mats">
              <li v-for="row in materialRows" :key="row.id">
                <UiIcon :deps="props.deps" :icon-key="row.iconKey" :width="22" :height="22" :label="row.name" />
                <span class="mp-mat-main">
                  {{ row.name }}<small>{{ row.origin }}</small>
                </span>
                <span :class="{ 'mp-short': row.short }">{{ row.held }}/{{ row.need }}</span>
              </li>
            </ul>
            <dl class="mp-facts">
              <div><dt>星级售价</dt><dd>{{ starPriceText }}</dd></div>
              <div><dt>难度</dt><dd>{{ selectedRecipe.difficulty }} 级</dd></div>
              <div><dt>制作</dt><dd>按两次空格控制火候。两次都命中金色区就能获得三星。</dd></div>
            </dl>
          </template>
          <p v-else class="mp-note">请选择一道菜查看详情。</p>
        </section>
      </div>
      <div class="mp-actions">
        <span class="mp-foot">{{ editing ? '点击菜谱上架。自动供应开启后，选中的菜会一直供应到食材用完。' : '客人已经下单，今晚的菜单只能查看。' }}</span>
        <button v-if="editing" type="button" class="btn btn-ghost" @click="() => { announce('confirm'); props.onClose(); }">确定编排</button>
        <button v-if="editing" type="button" class="btn btn-primary" @click="() => { announce('startService'); props.onClose(); }">开始营业</button>
        <button v-else type="button" class="btn btn-primary" @click="props.onClose">继续营业</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mp-shell {
  width: 1120px;
  max-width: 96%;
  max-height: 96%;
  display: flex;
  flex-direction: column;
  background: #f6ecd7;
  color: #3a2a16;
  border: 3px solid #6b4a25;
  clip-path: polygon(18px 0, 100% 0, 100% calc(100% - 18px), calc(100% - 18px) 100%, 0 100%, 0 18px);
  box-shadow: 0 18px 60px rgba(0, 0, 0, 0.55);
  font-size: 14px;
}
.mp-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 16px;
  background: #4a3320;
  color: #ffd84d;
  font-weight: 700;
  letter-spacing: 1px;
}
.mp-body {
  display: grid;
  grid-template-columns: 310px 1fr 330px;
  gap: 12px;
  padding: 14px;
  overflow: auto;
  min-height: 0;
}
.mp-col { min-width: 0; border: 2px solid #8a6a3d; padding: 10px; background: #fffaf0; }
.mp-col h3 { font-size: 16px; margin-bottom: 8px; text-align: center; }
.mp-note { font-size: 11px; color: #7a5c33; margin-bottom: 8px; }
.mp-slot {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 52px;
  border: 2px dashed #a98a5b;
  margin-bottom: 8px;
  padding: 4px 8px;
  cursor: pointer;
}
.mp-slot.filled { border-style: solid; background: #fff; }
.mp-slot.active { border: 3px solid #ffd84d; box-shadow: 0 0 0 2px #b8860b inset; background: #fff6d8; }
.mp-slot-main { flex: 1; display: flex; flex-direction: column; }
.mp-slot-main small { color: #7a5c33; }
.mp-empty { color: #9a7b4f; margin: 0 auto; }
.mp-mini { border: 1px solid #a98a5b; background: #fff; min-width: 24px; height: 24px; cursor: pointer; }
.mp-left-actions { display: flex; gap: 8px; margin-top: 10px; }
.mp-left-actions .btn, .mp-discard { color: #3a2a16; background: #e8d5ae; }
.mp-left-actions .mp-on { background: #ffd84d; }
.mp-discard { width: 100%; margin-top: 8px; }
.mp-mid { background: #4a3320; color: #f6ecd7; }
.mp-mid-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.mp-mid-head h3 { margin: 0; }
.mp-mid-head select { margin-left: 6px; }
.mp-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.mp-cell {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 20px 4px 22px;
  background: #5d4128;
  color: #f6ecd7;
  border: 2px solid #8a6a3d;
  cursor: pointer;
  min-height: 118px;
}
.mp-cell.selected { border-color: #ffd84d; box-shadow: 0 0 0 2px #ffd84d inset; background: #6d5030; }
.mp-cell.zero { color: #dfd1be; background: #433323; }
.mp-lv { position: absolute; left: 6px; top: 4px; font-size: 11px; color: #ffd84d; }
.mp-new {
  position: absolute;
  left: 6px;
  top: 18px;
  background: #e53935;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  padding: 1px 5px;
}
.mp-servings { position: absolute; right: 6px; bottom: 4px; font-size: 12px; color: #ffd84d; }
.mp-cell.zero .mp-servings { color: #deceb7; }
.mp-soldout { position: absolute; right: 6px; top: 4px; color: #ff5252; font-weight: 700; }
.mp-right { background: #eceff3; color: #24303c; border-color: #5a6d80; }
.mp-detail-head { display: flex; gap: 12px; align-items: center; background: #33475e; color: #fff; padding: 10px; margin: -10px -10px 10px; }
.mp-three { display: flex; gap: 14px; margin-top: 6px; }
.mp-three span { display: flex; flex-direction: column; font-size: 18px; font-weight: 700; color: #ffd84d; }
.mp-three small { font-size: 10px; font-weight: 400; color: #cfe0ef; }
.mp-flavor { line-height: 1.6; margin-bottom: 10px; }
.mp-mats { list-style: none; }
.mp-mats li { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px solid #c3cedb; }
.mp-mat-main { flex: 1; display: flex; flex-direction: column; }
.mp-mat-main small { color: #637386; font-size: 11px; }
.mp-short { color: #d32f2f; font-weight: 700; }
.mp-facts { margin-top: 10px; font-size: 12px; }
.mp-facts div { display: flex; gap: 8px; padding: 4px 0; border-bottom: 1px dotted #aebccb; }
.mp-facts dt { min-width: 56px; color: #637386; }
.mp-facts dd { flex: 1; }
.mp-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: #4a3320;
}
.mp-foot { flex: 1; font-size: 11px; color: #e8d5ae; }

.mp-title, .mp-actions { flex: none; }
.mp-mini { color: #38240c; }
.mp-grid { grid-template-columns: repeat(3,minmax(0,1fr)); }
.mp-left-actions .btn { padding: 10px 12px; }
@media (max-width: 1150px), (max-height: 650px) {
  .mp-shell { max-width: 100%; max-height: 100%; }
  .mp-body { grid-template-columns: repeat(2,minmax(0,1fr)); padding: 8px; gap: 8px; }
  .mp-right { grid-column: 1/-1; }
  .mp-grid { grid-template-columns: repeat(auto-fit,minmax(90px,1fr)); }
  .mp-slot { gap: 4px; padding: 4px; }
  .mp-mini { min-width: 30px; height: 34px; }
  .mp-left-actions .btn { margin: 0; flex: 1; padding: 10px 3px; font-size: 14px; }
  .mp-title, .mp-actions { padding: 6px 12px; }
  .mp-foot, .mp-note { font-size: 13px; }
}
@media (max-width: 710px) {
  .mp-body { grid-template-columns: minmax(0,1fr); }
  .mp-mid { order: -1; }
  .mp-actions { justify-content: center; flex-wrap: wrap; gap: 6px; }
  .mp-actions .btn { flex: 1; padding: 11px 4px; margin: 0; }
  .mp-foot { flex-basis: 100%; }
  .mp-three { gap: 10px; }
  .mp-three span { font-size: 15px; }
  .mp-detail-head { gap: 6px; }
}
@media (max-height: 400px) { .mp-foot { display:none; } }

</style>
