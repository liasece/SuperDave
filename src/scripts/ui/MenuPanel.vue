<script setup lang="ts">
/**
 * 今日菜单三栏（图04，菜单域 #85-#94）：左今日菜单 / 中菜谱网格 / 右单品详情。
 * 单一数据源在本组件：中栏点选即刷右栏详情并落进左栏当前高亮槽（#86/#88），
 * 材料持有读 S.icebox 与配方 fishCost 同源（#456），菜单份量池 portions 与物理
 * 冰柜双账分离（#93/#270/#458）；真开店、扣料与售罄由宿主（骨架域）接
 * onConfirm/onStartService 或 ui-panels 的 menu 回调，本组件不碰 restaurant.ts。
 * 美味度/等级为演示标定（RECIPE_MENU_META 明确标注待核），不是原作逐菜表。
 */
import { computed, ref, watch } from 'vue';
import { uiProjection } from '../stores/ui-projection';
import type { MenuConfirmPayload } from '../stores/ui-projection';
import { ensureRestaurantSlice } from '../data/save';
import type { GameState, GameData, RecipeDef } from '../support/types';
import {
  RECIPE_MENU_META,
  FISH_ORIGIN_DEPTH,
  MENU_STAR_PRICE_FACTORS,
  sortRecipeIdsForMenu,
} from '../data/game-data';
import { invokeMenuAction } from './ui-panels';
import { yen } from './ui-format';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';

const props = defineProps<{
  deps: UiIconDeps;
  data: GameData;
  onClose(): void;
  onConfirm?(payload: MenuConfirmPayload): void;
  onStartService?(payload: MenuConfirmPayload): void;
}>();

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
  return props.data.recipes.find((r) => r.id === id) ?? null;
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

function writeBack(): void {
  const S = saveState();
  if (S) {
    const slice = ensureRestaurantSlice(S);
    slice.menu.slots = [...slots.value];
    slice.menu.portions = { ...portions.value };
    slice.menu.autoSupply = autoSupply.value;
    slice.menu.openedRecipeIds = [...openedIds.value];
    slice.menu.seenNewRecipeIds = [...seenNew.value];
  }
  uiProjection.menu = {
    selectedRecipeId: selectedId.value,
    activeSlotIndex: activeSlot.value,
    sortKey: sortKey.value,
    autoSupply: autoSupply.value,
  };
}
function payload(extra?: Partial<MenuConfirmPayload>): MenuConfirmPayload {
  return {
    slots: [...slots.value],
    portions: { ...portions.value },
    autoSupply: autoSupply.value,
    selectedRecipeId: selectedId.value,
    ...extra,
  };
}
function announce(kind: 'confirm' | 'startService' | 'discardPool' | 'autoSupply'): void {
  const p = payload(kind === 'discardPool' ? { discardOnly: true } : undefined);
  // 单通道：App 已接线 onConfirm/onStartService 时只走 prop；未接线才走 ui-panels 桥接，
  // 否则同一次确认会通知宿主两次（双份保存与双份开店），是点「营业」卡死的同源回路。
  const via = kind === 'startService' ? props.onStartService : props.onConfirm;
  if (via) via(p);
  else invokeMenuAction(kind === 'discardPool' ? 'discardPool' : kind === 'startService' ? 'startService' : kind === 'autoSupply' ? 'autoSupply' : 'confirm', p);
}

function syncFromExternal(): void {
  const S = saveState();
  const slice = S ? ensureRestaurantSlice(S) : null;
  const proj = uiProjection.menu;
  const m = slice?.menu;
  slots.value = Array.from({ length: SLOT_COUNT }, (_, i) => m?.slots?.[i] ?? null);
  portions.value = { ...(m?.portions ?? {}) };
  autoSupply.value = m?.autoSupply ?? proj?.autoSupply ?? false;
  openedIds.value = [...(m?.openedRecipeIds ?? [])];
  seenNew.value = [...(m?.seenNewRecipeIds ?? [])];
  activeSlot.value = proj?.activeSlotIndex ?? slots.value.findIndex((s) => s == null);
  if (activeSlot.value < 0) activeSlot.value = 0;
  sortKey.value = proj?.sortKey ?? 'obtained';
  selectedId.value =
    proj?.selectedRecipeId ??
    slots.value.find((s) => s != null) ??
    props.data.recipes[0]?.id ??
    null;
}
watch(
  () => uiProjection.panel.id,
  (id) => {
    if (id === 'menu') syncFromExternal();
  },
  { immediate: true },
);

const sortedRecipes = computed<RecipeDef[]>(() => {
  const S = saveState();
  const slice = S ? ensureRestaurantSlice(S) : null;
  const ids = props.data.recipes.map((r) => r.id);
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
  const S = saveState();
  if (S) {
    const slice = ensureRestaurantSlice(S);
    slice.menu.seenNewRecipeIds = [...seenNew.value];
    slice.menu.openedRecipeIds = [...openedIds.value];
    if (slice.menu.obtainedAt[recipeId] == null) {
      const next = Math.max(0, ...Object.values(slice.menu.obtainedAt)) + 1;
      slice.menu.obtainedAt[recipeId] = next;
    }
  }
}

function clickSlot(index: number): void {
  activeSlot.value = index;
  const rid = slots.value[index];
  if (rid) selectedId.value = rid;
  writeBack();
}
function clickRecipe(recipe: RecipeDef): void {
  selectedId.value = recipe.id;
  markSeen(recipe.id);
  const servings = servingsOf(recipe);
  if (servings > 0) {
    const replaced = slots.value[activeSlot.value];
    if (replaced && replaced !== recipe.id) portions.value[replaced] = 0;
    slots.value[activeSlot.value] = recipe.id;
    portions.value[recipe.id] = servings;
    const nextEmpty = slots.value.findIndex((s, i) => i !== activeSlot.value && s == null);
    if (nextEmpty >= 0) activeSlot.value = nextEmpty;
  }
  writeBack();
}
function clearSlot(index: number): void {
  const rid = slots.value[index];
  if (rid) portions.value[rid] = 0;
  slots.value[index] = null;
  activeSlot.value = index;
  selectedId.value = props.data.recipes[0]?.id ?? null;
  writeBack();
}
function toggleAutoSupply(): void {
  autoSupply.value = !autoSupply.value;
  writeBack();
  announce('autoSupply');
}
function discardPool(): void {
  // 营业结束废弃（#93）：只清菜单池账，不扣已由宿主管理的物理冰柜。
  for (const k of Object.keys(portions.value)) portions.value[k] = 0;
  writeBack();
  announce('discardPool');
}

const selectedRecipe = computed(() => recipeById(selectedId.value));
const selectedMeta = computed(() => (selectedId.value ? RECIPE_MENU_META[selectedId.value] : undefined));
const selectedServings = computed(() => (selectedRecipe.value ? servingsOf(selectedRecipe.value) : 0));
const selectedTastiness = computed(() => {
  const S = saveState();
  const slice = S ? ensureRestaurantSlice(S) : null;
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
    origin: FISH_ORIGIN_DEPTH[c.id] ?? '产地待核',
    short: iceboxOf(c.id) < c.n,
    iconKey: 'fish:' + c.id,
  }));
  for (const c of selectedMeta.value?.extraMaterials ?? []) {
    rows.push({
      id: c.id,
      name: props.data.materials[c.id]?.name ?? c.id,
      held: materialHeld(c.id),
      need: c.n,
      origin: FISH_ORIGIN_DEPTH[c.id] ?? '产地待核',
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
    v-if="uiProjection.panel.id === 'menu'"
    class="overlay mp-overlay"
    style="position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;"
  >
    <div class="mp-shell">
      <div class="mp-title">
        <span>今日菜单 · 菜单编排（演示标定值见右栏与页脚）</span>
        <button type="button" class="modal-close" aria-label="关闭菜单" @click="props.onClose">×</button>
      </div>
      <div class="mp-body">
        <!-- 左栏：今日菜单 -->
        <section class="mp-col mp-left" aria-label="今日菜单">
          <h3>今日菜单</h3>
          <p class="mp-note">※营业结束时，菜单上剩余料理都将被废弃。</p>
          <div
            v-for="(rid, i) in slots"
            :key="i"
            class="mp-slot"
            :class="{ active: activeSlot === i, filled: rid != null }"
            @click="clickSlot(i)"
          >
            <template v-if="rid && recipeById(rid)">
              <UiIcon :deps="props.deps" :icon-key="recipeById(rid)?.icon" :width="34" :height="34" :label="recipeById(rid)?.name" />
              <span class="mp-slot-main">
                {{ recipeById(rid)?.name }}
                <small>份量 {{ portions[rid] ?? servingsOf(recipeById(rid)!) }} · 售价 {{ yen(recipeById(rid)?.basePrice ?? 0) }}</small>
              </span>
              <button type="button" class="mp-mini" aria-label="移除该菜" @click.stop="clearSlot(i)">×</button>
            </template>
            <span v-else class="mp-empty">+ 请添加料理</span>
          </div>
          <div class="mp-left-actions">
            <button type="button" class="btn btn-ghost" :class="{ 'mp-on': autoSupply }" @click="toggleAutoSupply">
              自动供应{{ autoSupply ? '：开' : '：关' }}
            </button>
            <button
              type="button"
              class="btn btn-ghost"
              disabled
              title="强化轨逐级成本未核（单料满10级累计221为示例），先留落点"
            >
              强化料理（待核）
            </button>
          </div>
          <button type="button" class="btn btn-ghost mp-discard" @click="discardPool">
            营业结束：废弃菜单池（演示交互）
          </button>
        </section>

        <!-- 中栏：菜谱网格 -->
        <section class="mp-col mp-mid" aria-label="菜谱">
          <div class="mp-mid-head">
            <h3>菜谱</h3>
            <label>
              排序
              <select v-model="sortKey" aria-label="菜谱排序" @change="writeBack">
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
              class="mp-cell"
              :class="{ selected: selectedId === r.id, zero: servingsOf(r) === 0 }"
              @click="clickRecipe(r)"
            >
              <span v-if="isNew(r.id)" class="mp-new">NEW</span>
              <span class="mp-lv">Lv.{{ RECIPE_MENU_META[r.id]?.levelDemo ?? r.difficulty }}</span>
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
                  <span>{{ selectedTastiness ?? '—' }}<small>美味度{{ selectedTastiness != null ? '（历史最高，演示标定）' : '（待核）' }}</small></span>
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
              <div><dt>获取约束</dt><dd>{{ selectedMeta?.starRule ?? '待核' }}</dd></div>
              <div><dt>难度</dt><dd>难度 {{ selectedRecipe.difficulty }}（判定段细节以餐厅演出为准）</dd></div>
              <div>
                <dt>解锁</dt>
                <dd>
                  {{ selectedMeta?.unlockKind === 'base' ? '起始演示池' : '研究上架（待核）' }}
                  <span v-if="selectedMeta && selectedMeta.researchFireCost == null"> · 料理之火耗待核</span>
                </dd>
              </div>
            </dl>
          </template>
          <p v-else class="mp-note">请选择一道菜查看详情。</p>
        </section>
      </div>
      <div class="mp-actions">
        <span class="mp-foot">美味度、等级角标与星级价差为演示标定（系数镜像餐厅 STAR_FACTORS），改价须复跑还清算术；原作 306 配方未录入。</span>
        <button type="button" class="btn btn-ghost" @click="() => { announce('confirm'); props.onClose(); }">确定编排</button>
        <button type="button" class="btn btn-primary" @click="() => { announce('startService'); props.onClose(); }">开始营业</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mp-shell {
  width: 1120px;
  max-width: 96vw;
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
  grid-template-columns: 300px 1fr 330px;
  gap: 12px;
  padding: 14px;
  min-height: 430px;
}
.mp-col { border: 2px solid #8a6a3d; padding: 10px; background: #fffaf0; }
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
  padding: 16px 6px 10px;
  background: #5d4128;
  color: #f6ecd7;
  border: 2px solid #8a6a3d;
  cursor: pointer;
  min-height: 118px;
}
.mp-cell.selected { border-color: #ffd84d; box-shadow: 0 0 0 2px #ffd84d inset; background: #6d5030; }
.mp-cell.zero { opacity: 0.55; }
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
.mp-cell.zero .mp-servings { color: #9a9a9a; }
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
</style>
