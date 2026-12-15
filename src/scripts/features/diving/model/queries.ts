import { clamp } from '../../../support/values.ts';
import { hasDrone } from '../../../progression/unlocks.ts';
import { SURFACE_Y, PX_PER_M } from '../../../data/reef.ts';
import type { GamePorts } from '../../../support/ports.ts';
import type { GameData } from '../../../support/types.ts';
import type { PlayerAnim } from '../contracts.ts';
import { PLAYER } from './config.ts';
import type { DivingSession } from './session.ts';

export function createDivingQueries(dive: DivingSession, deps: Pick<GamePorts, 'data'>) {
  const chartOpen = () => dive.mode === 'normal' && !!dive.keys.KeyM;

  /* ---- 武器：由 S.equippedWeapon 决定发射物类型与捕获星级 ----
   * type 决定命中行为；stars 决定捕获时记的星级（1 杀 / 2 叉 / 3 睡眠或网活捉）。
   */
  function curWeapon() {
    const id = dive.save?.equippedWeapon || 'harpoon';
    const base = deps.data.weapons?.[id] ?? deps.data.weapons?.harpoon ?? { type: 'harpoon', dmg: 1, stars: 2 };
    /* 武器等级必须真的影响伤害：面板强化此前只涨等级数字，发射仍按表定 dmg。
     * 每级 +20% 伤害（睡眠/网枪 dmg 为 0，不受影响、不被洗成普通武器）。 */
    let lv = 1;
    const owned = dive.save && dive.save.weapons && dive.save.weapons[id] ? dive.save.weapons[id] : null;
    if (owned && isFinite(Number(owned.level))) lv = Math.min(5, Math.max(1, Math.round(Number(owned.level))));
    if (id === 'harpoon' && dive.save && dive.save.upgrades && isFinite(Number(dive.save.upgrades.harpoon))) {
      lv = Math.max(lv, Math.min(5, Math.max(1, Math.round(Number(dive.save.upgrades.harpoon)))));
    }
    const w = { ...base, level: lv };
    const amuletDamage = amulets().damage || 0;
    w.dmg = (base.dmg || 0) * (1 + 0.2 * (lv - 1)) * (1 + amuletDamage);
    return w;
  }

  /* ---- 护符效果：由 S.amulets.equipped 决定生效的属性加成 ---- */
  function amulets(): {
    speed: number;
    damage: number;
    carry: number;
    oxygen: number;
    collect: number;
    cash: number;
    dash: boolean;
    consumeMul: number;
    grace: number;
  } {
    const out = { speed: 0, damage: 0, carry: 0, oxygen: 0, collect: 0, cash: 0, dash: false, consumeMul: 1, grace: 0 };
    if (!dive.save || !dive.save.amulets || !Array.isArray(dive.save.amulets.equipped)) return out;
    const table = deps.data.amulets ? deps.data.amulets : [];
    for (const aid of dive.save.amulets.equipped) {
      const a = table.find((x) => x.id === aid);
      if (!a) continue;
      if (a.effect === 'speed') out.speed += a.value;
      else if (a.effect === 'damage') out.damage += a.value;
      else if (a.effect === 'carry') out.carry += a.value;
      else if (a.effect === 'oxygen') {
        out.oxygen += a.value;
        /* 两种 oxygen 护符数值口径相反，必须分开读：sharkarm 的 value=10 是
         * 「归零后宽限秒数」，redpearl 的 value=0.2 是「耗氧削减比例」。
         * 旧实现把两者加进同一个 out.oxygen 后无人读取，等于两件护符都没效果。 */
        if (a.value >= 1) out.grace = Math.max(out.grace, a.value);
        else if (a.value > 0) out.consumeMul *= 1 - a.value;
      } else if (a.effect === 'collect') out.collect += a.value;
      else if (a.effect === 'cash') out.cash += a.value;
      else if (a.effect === 'dash') out.dash = true;
    }
    return out;
  }

  function dampK(dt: number, rate: number): number {
    return 1 - Math.exp(-Math.max(0, dt) * rate);
  }

  /* 水流方向场（第59条）：只影响可视化漂移（雪粒/气泡/海草），不推玩家，
   * 因为把水流推力加进移动会改速度数值口径，与本批「只改视觉」约束冲突。 */
  function currentAt(y: number): number {
    return Math.sin(dive.animT * 0.14 + y * 0.0016) * 26;
  }

  /* 戴夫动画状态初值：只属于本次下潜的 player 对象，绝不写进存档 S。 */
  function freshPlayerAnim(): PlayerAnim {
    return {
      state: 'swim',
      stateT: 0,
      frameTime: 0,
      tilt: 0,
      prevFacing: 1,
      turnT: 0,
      hurtT: 0,
      impX: 0,
      impY: 0,
      dashT: 0,
      recoilT: 0,
      recoilX: 0,
      recoilY: 0,
      dryT: 0,
      toolT: 0,
      bumpT: 0,
      bumpCd: 0,
      breathT: 2,
      bregT: 0,
      dustT: 0,
      splashT: 0,
      entryT: 0,
      entrySplash: false,
      exiting: false,
      deadT: 0,
      wasSurface: false,
      wasFloor: false,
      surfCd: 0,
      torchAng: 0,
      carryRatio: 0,
      lookAtShark: 0,
    };
  }

  /* ---- 深度与海域 ---- */
  function depthOf(y: number): number {
    return Math.max(0, (y - SURFACE_Y) / PX_PER_M);
  }

  function zoneAtDepth(d: number): GameData['zones'][number] {
    for (const z of deps.data.zones) if (d >= z.from && d < z.to) return z;
    return deps.data.zones[deps.data.zones.length - 1];
  }

  function zoneById(id: string): GameData['zones'][number] | undefined {
    return deps.data.zones.find((z) => z.id === id);
  }

  /* ---- 玩家升级派生数值（含护符加成与装载箱载重） ----
   * 装载箱购买行已接回 deps.data.upgrades.carry（演示版 5 级、每级 +15kg）：
   * 这里按 max 夹紧等级再算派生上限，避免旧档残留超限值时面板与实际载重不一致。 */
  function derived() {
    const u = dive.save.upgrades;
    const am = amulets();
    /* 五条购买线统一按各自 max 夹紧并把缺失值读成 1 级，避免旧档或调试种子
     * 里的超限、非数字等级污染氧气、移速和冷却。 */
    const upgradeLevel = (key: string) => {
      const row = deps.data.upgrades?.[key];
      const max = Math.max(1, Math.round(Number(row?.max) || 5));
      return Math.min(max, Math.max(1, Math.round(Number(u[key]) || 1)));
    };
    const finsLv = upgradeLevel('fins');
    const tankLv = upgradeLevel('tank');
    const harpoonLv = upgradeLevel('harpoon');
    const lightLv = upgradeLevel('light');
    const carryLv = upgradeLevel('carry');
    const carry = carryLv - 1;
    return {
      speed: PLAYER.baseSpeed * (1 + 0.12 * (finsLv - 1)) * (1 + am.speed),
      oxygenMax: 100 + (tankLv - 1) * 40, // 演示刻度（#373）：100 起每级 +40，非原作氧气瓶逐级表
      cooldown: Math.max(0.4, 0.9 - (harpoonLv - 1) * 0.125),
      pierce: harpoonLv >= 5 ? 2 : harpoonLv >= 4 ? 1 : 0,
      lightRadius: 150 + (lightLv - 1) * 70,
      lightPower: (lightLv - 1) * 0.16, // 抵消黑暗的强度，只由手电升级决定
      damage: 1 + am.damage, // 护符增伤
      carryCap: (dive.save.carryCap || 30) + carry * 15 + am.carry, // 载重上限：演示刻度，基础 30kg 与每级 +15kg 均非原作逐级表
      collect: am.collect, // 采集加成
      cash: am.cash, // 宝箱现金加成
      dash: am.dash, // 冲刺护符
      consumeMul: am.consumeMul, // 耗氧倍率（赤红珍珠）
      sharkGrace: am.grace, // 氧气归零宽限秒数（鲛人手镯）
    };
  }

  /* ================= 工具：无人机 / 拍照 =================
   *
   * 两个工具都挂在潜水场景里，用 F / C 切换，再按一次收回徒手。
   * 解锁判定：无人机看村庄任务 q2 是否完成（deps.data.tools.drone.unlock），相机永久可用。
   * 没解锁就只弹提示。
   */

  /** 工具是否已解锁。缺字段一律当未解锁，不抛错。 */
  function toolUnlocked(name: string): boolean {
    if (!dive.save) return false;
    if (name === 'camera') return true; // 相机初始就有
    return name === 'drone' && hasDrone(dive.save, deps.data);
  }

  function toolName(name: string): string {
    const t = deps.data.tools ? deps.data.tools[name] : null;
    return t && t.name ? t.name : name;
  }

  function toolLockHint(name: string): string {
    if (name === 'drone') return '在鲛人村完成柯布拉的任务';
    return '';
  }

  return {
    currentAt,
    derived,
    clamp,
    dampK,
    chartOpen,
    zoneAtDepth,
    depthOf,
    toolName,
    toolUnlocked,
    toolLockHint,
    freshPlayerAnim,
    curWeapon,
    amulets,
    zoneById,
  };
}

export type DivingQueries = ReturnType<typeof createDivingQueries>;
