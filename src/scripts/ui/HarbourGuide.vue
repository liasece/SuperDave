<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import type { GameData, HarbourView } from '../support/types';
import { LEGS, LEG_COUNT, PROJECTS, REGIONS, STATIONS, surveyAt, surveyNames } from '../data/voyages';
import { specialRecipe } from '../data/market';
import { uiProjection } from '../stores/ui-projection';
import UiIcon from './UiIcon.vue';
import type { UiIconDeps } from './ui-icon';
import { yen } from './ui-format';

const props = defineProps<{
  view: HarbourView;
  data: GameData;
  deps: UiIconDeps;
  onTravel(target: string, id?: string): void;
}>();
const tab = ref('航海日志');
const index = computed(() => props.view.log?.length ?? 0);
const l = computed(() => props.view.log ? LEGS[index.value] : undefined);
const night = computed(() => props.view.phase === 'night');
const title = computed(() => l.value ? (index.value + 1) + ' / ' + LEGS.length + '　' + l.value.name
  : props.view.log ? '航线已全部完成' : '十日还债挑战 · 第 ' + props.view.day + ' 天');
const detail = computed(() => {
  const v = props.view;
  if (night.value) return '今天已经打烊。你可以先卖鱼或升级装备，再休息到明早。';
  if (v.onboard >= v.limit) return '冰柜已满。你可以去鱼市卖鱼，或者去寿司店备菜。';
  if (l.value) return v.targets.map(g => (g.done ? '✓ ' : '') + g.text).join('　');
  return v.meals.length ? '今晚能做 ' + v.meals.join('、') : '出海备料，开店还款。每晚未还清的债务会增加 5,000 円利息。';
});
const places = [
  ['shop','装备商店','升级氧气、游速和载重'],['quests','任务板','接委托，赢取现金与信任'],
  ['farm','养鱼场','孵化鱼卵，留种繁殖'],['kelp','海藻场','播种并收获材料'],['landfarm','陆地农场','管理同一批地块'],
  ['village','鲛人村','拜访村民，交付委托'],['minigame','游戏厅','登记海马，选择小游戏'],
  ['materials','材料行','卖出采集物'],['weapons','工坊','研发与换装'],['amulets','护符摊','搭配三枚护符'],
  ['codex','图鉴书屋','查看捕获与收藏奖励'],['camera','相机馆','查看相册和拍摄点'],
];
const transaction = ref('');
const journal = computed(() => uiProjection.panel.id === 'harbour');
function open(name: string) {
  if (!journal.value || tab.value !== name) transaction.value = '';
  tab.value = name;
  uiProjection.panel.id = 'harbour';
}
function close() {
  if (journal.value) uiProjection.panel.id = null;
}
function keys(e: KeyboardEvent) {
  if (e.repeat || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code === 'Escape' && journal.value) close();
  else if (e.code === 'KeyJ') journal.value ? close() : open('航海日志');
}
onMounted(() => window.addEventListener('keydown', keys));
onBeforeUnmount(() => window.removeEventListener('keydown', keys));
function trade(action: string, id?: string) {
  const before = props.view.cash;
  props.onTravel(action,id);
  const after = uiProjection.harbour?.cash ?? before;
  transaction.value = action === 'build' ? '建设支出 ' + yen(before-after) : after > before ? '鱼市收入 +' + yen(after-before) : '主动还款 ' + yen(before-after);
}
</script>

<template>
  <section class="harbour-ui" :class="{ browsing: journal }">
    <div v-if="!journal" class="trip-bar">
      <div class="mission">
        <b>{{ title }}</b><span>余债 {{ yen(view.debt) }}　冰柜 {{ view.onboard }}/{{ view.limit }}</span>
        <p>{{ detail }}</p>
      </div>
      <button class="journal-open" @click="open('航海日志')">航海日志 <kbd>J</kbd></button>
      <button @click="open('港口地图')">港口地图</button>
      <button @click="open('鱼市')">鱼市</button>
      <button v-if="night" class="go" data-port="sleep" @click="onTravel('sleep')">休息到明早</button>
      <template v-else>
        <button v-if="view.canDive" :class="{go: view.phase === 'morning'}" data-port="dive" @click="onTravel('dive')">
          {{ view.phase === 'morning' ? '出海潜水' : '补潜一次' }}
        </button>
        <button :class="{go: view.phase === 'afternoon'}" data-port="restaurant" @click="onTravel('restaurant')">去备菜</button>
      </template>
    </div>
    <div v-else class="shade" @click.self="close">
      <section role="dialog" aria-label="港口" class="book">
        <header>
          <button v-for="name in ['航海日志','港口地图','鱼市']" :key="name" :class="{go:tab===name}" @click="open(name)">{{ name }}</button>
          <button v-if="view.log" :class="{go:tab==='港口建设'}" @click="open('港口建设')">港口建设</button>
          <span>现金 {{ yen(view.cash) }}　余债 {{ yen(view.debt) }}</span>
          <button class="dismiss" @click="close">关闭 Esc</button>
        </header>
        <div v-if="tab === '航海日志'" class="page">
          <h2>{{ title }}</h2>
          <template v-if="l && view.log">
            <p>{{ l.note }}</p>
            <div class="track">
              <strong v-for="g in view.targets" :key="g.text" :class="{done:g.done}">{{ g.done ? '✓' : '○' }} {{ g.text }}</strong>
            </div>
            <p>你要获得两枚印章，并让至少一位客人结账。集齐三枚会多得 3,500 円。每座浮标最多补充 12 点氧气和 {{ view.projects.includes('clinic') ? 2 : 1 }} 点体力。</p>
            <p>招牌菜为{{ specialRecipe(l.fish,data)?.name }}，每份需要一条{{ data.fish[l.fish].name }}。{{ data.fish[l.fish].name }}常在{{ data.zones.find(z => z.id === data.fish[l!.fish].zone)?.name }}活动，请提前预留冰柜空间。</p>
            <div class="route">
              <div v-for="(id,k) in l.route" :key="id"><b>{{ k+1 }}　{{ STATIONS[id].name }}</b><small>{{ surveyAt(l.survey,k)==='lens' ? '相机拍摄' : surveyNames[surveyAt(l.survey,k)] }}</small></div>
            </div>
            <div v-for="(region,i) in REGIONS" :key="region" class="history">
              <b>{{ region }}</b>
              <span v-for="k in LEG_COUNT" :key="k" :class="{now:i*LEG_COUNT+k===index+1}" :title="LEGS[i*LEG_COUNT+k-1].name">
                {{ i*LEG_COUNT+k }} {{ view.log[i*LEG_COUNT+k-1] === 7 ? '★★★' : view.log[i*LEG_COUNT+k-1] ? '★★' : '' }}
              </span>
            </div>
          </template>
          <template v-else>
            <p v-if="view.log">所有航线都已完成。你可以继续经营，用鱼市的还款按钮结清余债。</p>
            <p v-else>请在第十晚打烊前还清 500,000 円。潜水现金先还债，店铺收入的七成用于还款。债务未清时，每晚计息 5,000 円。</p>
          </template>
          <p v-if="view.boss && !night">本航次的首领是{{ view.boss }}。你可以在潜水结算时选择挑战或直接备菜。</p>
          <p v-if="view.log" class="tip">你有 {{ view.coins }} 枚鲛人币。完成航次可得 100 枚，每完成 5 个航次，村庄信任度增加 1 点。</p>
          <p class="tip">你可以按方向键游动，用鼠标点击捕鱼，按住 M 查看海图，按 C 切换相机，按 P 暂停。</p>
        </div>
        <div v-else-if="tab==='港口地图'" class="page places">
          <button v-for="[target,label,desc] of places" :key="target" :data-port="target" @click="onTravel(target)">
            <b>{{ label }}</b><small>{{ desc }}</small>
          </button>
        </div>
        <div v-else-if="tab==='港口建设'" class="page">
          <div class="balance">
            <h2>港口建设　{{ view.projects.length }} / {{ PROJECTS.length }}</h2>
            <span role="status">{{ transaction }}</span>
          </div>
          <p>你可以用经营所得改善港口。每个项目只需付款一次，完成航季时不要求建齐。</p>
          <div v-for="p in PROJECTS" :key="p.id" class="project">
            <div><b>{{ p.name }}</b><small>{{ p.effect }}</small></div>
            <button :data-build="p.id" :disabled="index < p.after || view.projects.includes(p.id) || view.cash < p.cost"
              @click="trade('build',p.id)">{{ view.projects.includes(p.id) ? '✓ 已建成' : index < p.after ? '完成第 ' + p.after + ' 航次开放' : '建设 ' + yen(p.cost) }}</button>
          </div>
        </div>
        <div v-else class="page">
          <div class="balance">
            <h2>冰柜　{{ view.onboard }} / {{ view.limit }}</h2>
            <span role="status">{{ transaction }}</span>
            <button :disabled="!view.cash || !view.debt" @click="trade('repay')">用现金还款 {{ yen(Math.min(view.cash,view.debt)) }}</button>
          </div>
          <p>鱼市按每条鱼的基础价格回收，货款进入钱包。已记录的图鉴、委托和调查进度会保留。</p>
          <p v-if="view.meals.length">现有食材可以做{{ view.meals.join('、') }}。</p>
          <p v-else>厨房暂时没有足够的食材。你可以出海捕鱼，或从养鱼场调入成鱼。</p>
          <div v-for="item of view.stock" :key="item.id" class="stock">
            <UiIcon :deps="deps" :icon-key="'fish:'+item.id" :width="54" :height="34" :label="item.name" />
            <b>{{ item.name }} × {{ item.count }}</b>
            <button @click="trade('sellOne',item.id)">卖一条 {{ yen(item.price) }}</button>
            <button v-if="item.count > 1" @click="trade('sellAll',item.id)">卖出这批 {{ yen(item.price*item.count) }}</button>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.harbour-ui {color:#effaff;font:16px system-ui;position:absolute;inset:0;z-index:16;pointer-events:none}
.trip-bar,.book {border:1px solid #6ea7b7;border-radius:16px;background:#06283cf5;box-shadow:0 7px 22px #001d3666;pointer-events:auto}
.trip-bar,header,.stock,.balance,.history,.track,.route {display:flex;align-items:center;gap:10px}
.trip-bar {position:absolute;bottom:16px;left:24px;right:24px;padding:13px 18px;min-height:58px}
.mission {flex:1;min-width:0}
.mission b,h2,.balance span {color:#ffda78}
.mission b {font-size:20px;margin-right:18px}
.mission span {font-size:14px;color:#aee5ee}
.mission p {margin:5px 0 0;font-size:16px}
button {cursor:pointer;pointer-events:auto;border:1px solid #4a8599;color:#e7ffff;font:700 16px system-ui;background:#12435a;border-radius:9px;padding:12px 16px}
button:hover:not(:disabled),button:focus-visible {background:#23667c;outline:2px solid #b4f3e8}
button:disabled {opacity:.55;cursor:default}
button.go, button.go:hover {color:#42270c;background:#ffd465;border-color:#ffe8a8}
kbd {border:1px solid #91bec6;border-radius:4px;padding:1px 5px;font-size:13px}
.shade {position:absolute;inset:0;display:grid;place-items:center;pointer-events:auto;background:#021529a8}
.book {width:936px;overflow:hidden}
header {background:#0a364b;padding:16px 22px}
header span,.balance span {margin-left:auto}
.page {padding:16px 26px 24px;max-height:516px;overflow-y:auto}
h2 {font-size:23px;margin:2px 0 12px}
.page p {line-height:1.5;margin:10px 0}
.tip,small {color:#aed5df}
.track strong {border-radius:8px;background:#15495e;padding:9px 14px}
.track .done {background:#19554e;color:#baffdf}
.route {margin:16px 0 18px;align-items:stretch}
.route div {border-left:2px solid #fcbd56;padding:4px 10px;flex:1;color:#ffdc91}
small {display:block;margin-top:5px;font-weight:500;font-size:14px}
.history {margin:6px 0;font-size:14px}
.history b {width:98px}
.history span {border-radius:6px;text-align:center;background:#164557;flex:1;padding:6px 0;color:#f6d173}
.history .now {outline:2px solid #8affe6;color:white}
.places {display:grid;grid-template-columns:repeat(3,1fr);gap:12px;padding:25px}
.places button {text-align:left;padding:18px;font-size:18px}
.project {display:flex;justify-content:space-between;align-items:center;gap:20px;border-top:1px solid #29566d;padding:16px 0}
.project b {color:#ffda78;font-size:18px}
.project button {min-width:208px}
.stock {border-top:1px solid #29566d;padding:7px 0}
.stock b {width:240px}
.stock button {padding:8px 15px}

@media (max-width: 1150px), (max-height: 650px) {
  .book { display: flex; flex-direction: column; max-height: 100%; max-width: 100%; min-width: 0; }
  header, .balance, .track, .route, .stock { flex-wrap: wrap; }
  header { gap: 6px; padding: 10px; }
  header span { font-size: 14px; }
  .page { max-height: none; padding: 14px; }
  .route div { flex: 1 0 130px; }
  .history { display: grid; grid-template-columns: repeat(5,1fr); gap: 5px; margin: 15px 0; }
  .history b { grid-column: 1/-1; width: auto; }
  .history span { font-size: 12px; }
  .places { grid-template-columns: repeat(auto-fit,minmax(min(210px,100%),1fr)); }
  .places button { padding: 12px; }
  .book button { font-size: 15px; padding: 9px 10px; }
  .balance span:empty { display: none; }
  .project { flex-wrap: wrap; gap: 10px; }
  .stock b { width: auto; flex: 1 0 60%; }
}
@media (max-width: 640px) {
  header { display: grid; grid-template-columns: 1fr 1fr; }
  header span { grid-column: 1/-1; grid-row: 1; margin: 0; }
  .book .dismiss { grid-column: 1/-1; padding: 6px; }
}
@media (max-aspect-ratio: 4/5) and (min-height: 520px) {
  .trip-bar { bottom: max(8px,env(safe-area-inset-bottom)); left: 6px; right: 6px; padding: 8px;
    display: grid; grid-template-columns: repeat(6,1fr); gap: 6px; max-height: calc(50% - 28.125vw - 12px); overflow: auto; }
  .mission { grid-column: 1/-1; }
  .mission b { display: block; font-size: 16px; }
  .mission p { font-size: 14px; }
  .trip-bar button { grid-column: span 2; padding: 10px 2px; font-size: 14px; }
  .trip-bar [data-port] { grid-column: span 3; }
  .trip-bar button:nth-child(5):last-child { grid-column: 1/-1; }
  kbd { display:none; }
}

</style>
