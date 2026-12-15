import { uiProjection } from '../stores/ui-projection';
import type { GameData } from '../support/types.ts';
import { isRecord as isObj } from '../support/values.ts';
import { clamp, fmtTime } from './ui-format';

export function createDiveHud(dataTable: GameData, modelHas: (key: string) => boolean, zoneBanner: (name: string) => void) {
  let lastZone = '';
  function hud(mode: string, data?: unknown): void {
    if (mode !== 'dive') {
      uiProjection.diveHud.visible = false;
      uiProjection.vignetteOn = false;
      lastZone = '';
      return;
    }
    const d = isObj(data) ? data : {};
    const o2Max = Number(d.oxygenMax) > 0 ? Number(d.oxygenMax) : 100;
    const o2 = clamp(Number(d.oxygen) || 0, 0, o2Max);
    const ratio = o2Max > 0 ? o2 / o2Max : 1;
    /* 演示阈值（无原作据，#217）：low/crit 是投影侧分档标记，盘色另由 ratio 连续插值，
     * 正式阈值须待 systems 氧气机制核定后替换这里这一处。 */
    const low = ratio <= 0.25;
    const crit = ratio <= 0.15;
    const hpMax = Number(d.hpMax) > 0 ? Number(d.hpMax) : 3;
    const hp = clamp(Math.round(Number(d.hp) || 0), 0, hpMax);
    const iceMax = Number(d.iceMax) > 0 ? Number(d.iceMax) : 20;
    const carryRaw = d.carry != null ? d.carry : d.carryWeight;
    const carryW = Number(carryRaw);
    const carryC = Number(d.carryCap);
    const hasCarry = Number.isFinite(carryW) || Number.isFinite(carryC);
    /* 载重一位小数：与深度同精度（#188）；上限缺省时投影保持 0，由 DiveHud 以机制值 185 兜底（#189）。 */
    const cw = Number.isFinite(carryW) ? Math.max(0, carryW) : 0;
    const cc = Number.isFinite(carryC) && carryC > 0 ? carryC : 0;
    const zone = d.zone != null ? String(d.zone) : '';
    const tool = d.tool != null ? String(d.tool) : '';
    const tdef = tool ? dataTable.tools?.[tool] : undefined;

    /* results 整组关停（#209）：结算面板打开时连同捕获卡与横幅投影一起清掉，
     * 不再靠「主控停喂数据」隐含控制整组潜水 HUD 的生命周期。 */
    if (uiProjection.results !== null || uiProjection.panel.id === 'results') {
      uiProjection.diveHud.visible = false;
      uiProjection.captureCard = null;
      uiProjection.zoneBanner.show = false;
      uiProjection.vignetteOn = false;
      return;
    }
    uiProjection.diveHud.visible = true;
    uiProjection.diveHud.oxygen = o2;
    uiProjection.diveHud.oxygenMax = o2Max;
    /* oxygenRatio 是盘色插值与等级投影共用的唯一比例源（#59）：ring 只读这一份，
     * 不再各处拿氧气绝对值重算，氧气瓶升级改变上限也不会让颜色口径漂移。 */
    uiProjection.diveHud.oxygenRatio = ratio;
    uiProjection.diveHud.oxygenLow = low;
    uiProjection.diveHud.oxygenCrit = crit;
    /* vignetteOn 保留写入但不再作为告急通道（#214）：EffectsLayer 已退役暗角元素，
     * crit 的唯一告急级反馈是 WARNING 横幅；这里继续写 false 是为了让旧的暗角
     * 消费方（如有仓库外代码）不会读到残留的 true。 */
    uiProjection.vignetteOn = false;
    /* crit 横幅投影（#46/#203）：show 直接吃 crit 判定，text 是可复用换字接口——
     * 缺氧场景默认填「氧气不足！」；需要其它警告时由喂数侧改 text 即可，
     * 不要绕过这里另做一套告急通道。 */
    uiProjection.diveHud.warningShow = crit;
    uiProjection.diveHud.warningText = '氧气不足！';
    uiProjection.diveHud.hp = hp;
    uiProjection.diveHud.hpMax = hpMax;
    uiProjection.diveHud.depth = Math.max(0, Math.round(Number(d.depth) || 0));
    uiProjection.diveHud.ice = Math.round(Number(d.ice) || 0);
    uiProjection.diveHud.iceMax = iceMax;
    uiProjection.diveHud.hasCarry = hasCarry;
    uiProjection.diveHud.carryText = hasCarry ? '载重 ' + cw.toFixed(1) + '/' + cc.toFixed(1) + '公斤' : '';
    uiProjection.diveHud.carryFull = hasCarry && cc > 0 && cw >= cc;
    uiProjection.diveHud.timeDim = !(Number(d.time) > 0);
    uiProjection.diveHud.timeText = Number(d.time) > 0 ? fmtTime(d.time) : '已下潜 ' + fmtTime(Number(d.elapsed) || 0);
    uiProjection.diveHud.zone = zone;
    uiProjection.diveHud.tool = tool;
    uiProjection.diveHud.toolName = tool ? (tdef?.name ? String(tdef.name) : tool) : '';
    uiProjection.diveHud.toolIcon = tool && tdef?.icon && modelHas(tdef.icon) ? tdef.icon : '';
    const depthFloatRaw = d.depthFloat != null ? Number(d.depthFloat) : Number(d.depth);
    const depthFloat = Number.isFinite(depthFloatRaw) ? Math.max(0, depthFloatRaw) : Math.max(0, Number(d.depth) || 0);
    uiProjection.diveHud.depthText = depthFloat.toFixed(1);
    const zoneId = dataTable.zones.find((z) => z.name === zone)?.id;
    uiProjection.diveHud.depthZoneLabel = zoneId === 'mid' ? 'Mid Depth' : zoneId === 'deep' ? 'Deep Depth' : 'Normal Depth';
    uiProjection.diveHud.carryWeight = cw;
    uiProjection.diveHud.carryCap = cc;
    uiProjection.diveHud.weaponName = d.weapon != null ? String(d.weapon) : '';
    const wv = d.weaponLevel != null ? Number(d.weaponLevel) : 1;
    uiProjection.diveHud.weaponLevel = Number.isFinite(wv) && wv > 0 ? Math.round(wv) : 1;
    uiProjection.diveHud.weaponKind = d.weaponKind != null ? String(d.weaponKind) : 'harpoon';
    /* weaponKind 是武器表里的 type（harpoon/melee/sleep/net/gun），不是武器 id（harpoon/knife/sleepdart…），
     * 所以图标要按 type 在武器库里反查，不能直接拿 kind 当键查表。 */
    const wdef = uiProjection.diveHud.weaponKind
      ? Object.values(dataTable.weapons || {}).find((w) => w.type === uiProjection.diveHud.weaponKind)
      : undefined;
    uiProjection.diveHud.weaponIcon = wdef?.icon && modelHas(wdef.icon) ? wdef.icon : '';
    uiProjection.diveHud.slotMain = uiProjection.diveHud.weaponKind;
    uiProjection.diveHud.slotAuxiliary = tool ? tool : '';
    uiProjection.diveHud.isBoss = !!d.isBoss;
    uiProjection.diveHud.bossName = d.bossName != null ? String(d.bossName) : '';

    if (zone && zone !== lastZone) {
      lastZone = zone;
      zoneBanner(zone);
    }
    if (zone && uiProjection.zoneBanner.show && uiProjection.zoneBanner.name === zone) {
      // 快速下潜时可能在一次横幅内游过上百米。与左下角仪表读同一帧。
      uiProjection.zoneBanner.sub = '深度 ' + uiProjection.diveHud.depthText + '米';
    } else if (!zone) {
      lastZone = '';
    }
  }

  return {
    hud,
    reset() {
      lastZone = '';
      uiProjection.diveHud.visible = false;
    },
  };
}
