import type { HudEntry } from '../stores/ui-projection';
import { clamp, fmtTime, num, pickNum, yen } from './ui-format';
import { isRecord as isObj } from '../support/values.ts';

const MODE_LABEL: Record<string, string> = {
  dive: '潜水',
  farm: '养鱼场',
  pond: '养鱼场',
  kelp: '海藻农场',
  village: '鲛人村',
  minigame: '迷你游戏',
  mini: '迷你游戏',
  restaurant: '营业中',
  shop: '商店',
  hub: '据点',
  photo: '拍照模式',
  camera: '拍照模式',
  drone: '无人机',
  boat: '船上',
};

const MODE_ICON: Record<string, string> = {
  dive: 'ui:icon_oxygen',
  farm: 'ui:icon_chest',
  pond: 'ui:icon_chest',
  kelp: 'ui:icon_chest',
  village: 'ui:icon_key',
  minigame: 'ui:icon_star',
  mini: 'ui:icon_star',
  restaurant: 'ui:icon_restaurant',
  shop: 'ui:icon_shop',
  hub: 'ui:icon_boat',
  photo: 'ui:icon_star',
  camera: 'ui:icon_star',
  drone: 'ui:icon_bubble',
};

const PHASE_NAME: Record<string, string> = {
  morning: '早上',
  afternoon: '下午',
  night: '夜晚',
};

export function genericHudSpec(mode: string, raw: unknown): HudEntry[] {
  const d = isObj(raw) ? raw : {};
  const spec: HudEntry[] = [];
  const m = String(mode || '');
  const label = d.title != null ? String(d.title) : MODE_LABEL[m] || m;
  if (label) {
    spec.push({
      key: 'mode',
      kind: 'text',
      icon: MODE_ICON[m] || 'ui:icon_bubble',
      text: label,
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  const oxygen = pickNum(d, ['oxygen', 'o2', 'air']);
  const oxygenMax = pickNum(d, ['oxygenMax', 'o2Max', 'airMax']);
  if (oxygen != null || oxygenMax != null) {
    const om = oxygenMax != null && oxygenMax > 0 ? oxygenMax : 100;
    const ov = oxygen != null ? oxygen : om;
    spec.push({
      key: 'oxygen',
      kind: 'bar',
      icon: 'ui:icon_oxygen',
      text: Math.round(ov) + ' 秒',
      fill: clamp(ov / om, 0, 1),
      valueText: Math.round(ov) + ' 秒',
      hp: 0,
      hpMax: 0,
      low: om > 0 && ov / om <= 0.25,
      critical: om > 0 && ov / om <= 0.15,
      full: false,
    });
  }

  const hp = pickNum(d, ['hp', 'health']);
  const hpMax = pickNum(d, ['hpMax', 'maxHp', 'healthMax']);
  if (hp != null || hpMax != null) {
    const hm = hpMax != null && hpMax > 0 ? Math.round(hpMax) : 3;
    spec.push({
      key: 'hp',
      kind: 'hearts',
      icon: '',
      text: '',
      fill: 0,
      valueText: '',
      hp: clamp(Math.round(hp == null ? hm : hp), 0, hm),
      hpMax: hm,
      low: false,
      critical: false,
      full: false,
    });
  }

  if (typeof d.depth === 'number' && Number.isFinite(d.depth)) {
    spec.push({
      key: 'depth',
      kind: 'text',
      icon: 'ui:icon_boat',
      text: '深度 ' + Math.max(0, Math.round(d.depth)) + 'm',
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  if (d.zone != null && String(d.zone)) {
    spec.push({
      key: 'zone',
      kind: 'text',
      icon: '',
      text: String(d.zone),
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  const cash = pickNum(d, ['cash', 'money']);
  if (cash != null) {
    spec.push({
      key: 'cash',
      kind: 'text',
      icon: 'ui:icon_money',
      text: '现金 ' + yen(cash),
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  const carryW = pickNum(d, ['carryWeight', 'carry', 'weight', 'load']);
  const carryC = pickNum(d, ['carryCap', 'weightMax', 'loadMax']);
  if (carryW != null || carryC != null) {
    const cw = carryW == null ? 0 : Math.round(carryW);
    const cc = carryC == null ? 30 : Math.round(carryC);
    spec.push({
      key: 'carry',
      kind: 'text',
      icon: 'ui:icon_chest',
      text: '载重 ' + cw + '/' + cc + 'kg',
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: cc > 0 && cw >= cc,
    });
  }

  const day = pickNum(d, ['day']);
  if (day != null) {
    const phaseName = d.phase != null ? PHASE_NAME[String(d.phase)] : undefined;
    const ph = phaseName ? ' · ' + phaseName : '';
    spec.push({
      key: 'day',
      kind: 'text',
      icon: 'ui:icon_timer',
      text: '第 ' + Math.round(day) + ' 天' + ph,
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  const t = pickNum(d, ['time', 'timeLeft', 'timer', 'left']);
  if (t != null) {
    spec.push({
      key: 'time',
      kind: 'text',
      icon: 'ui:icon_timer',
      text: fmtTime(t),
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  const trust = pickNum(d, ['trust']);
  if (trust != null) {
    spec.push({
      key: 'trust',
      kind: 'text',
      icon: 'ui:icon_key',
      text: '信任 ' + Math.round(trust),
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  const score = pickNum(d, ['score', 'points']);
  if (score != null) {
    spec.push({
      key: 'score',
      kind: 'text',
      icon: 'ui:icon_star',
      text: '得分 ' + String(Math.round(score)).replace(/\B(?=(\d{3})+(?!\d))/g, ','),
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  const combo = pickNum(d, ['combo']);
  if (combo != null) {
    spec.push({
      key: 'combo',
      kind: 'text',
      icon: '',
      text: '连击 ×' + Math.round(combo),
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  if (d.stage != null && String(d.stage)) {
    spec.push({
      key: 'stage',
      kind: 'text',
      icon: '',
      text: String(d.stage),
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    });
  }

  const items = Array.isArray(d.items) ? d.items : [];
  items.forEach((rawItem, i) => {
    const it = isObj(rawItem) ? rawItem : {};
    const entry: HudEntry = {
      key: 'x' + i,
      kind: 'text',
      icon: typeof it.icon === 'string' ? it.icon : '',
      text: it.text != null ? String(it.text) : '',
      fill: 0,
      valueText: '',
      hp: 0,
      hpMax: 0,
      low: false,
      critical: false,
      full: false,
    };
    if (isObj(it.bar)) {
      const bMax = num(it.bar.max, 1) || 1;
      const bVal = clamp(num(it.bar.v, 0), 0, bMax);
      entry.kind = 'bar';
      entry.fill = clamp(bVal / bMax, 0, 1);
      entry.valueText = entry.text;
      entry.low = it.bar.low != null ? !!it.bar.low : bVal / bMax <= 0.25;
      entry.critical = it.bar.critical != null ? !!it.bar.critical : bVal / bMax <= 0.15;
    }
    spec.push(entry);
  });

  return spec;
}
