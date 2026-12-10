/**
 * farm-parts.ts — 养鱼场独立组件分发（2026-12-11）。
 *
 * 九个独立组件都在 farm-parts/ 目录下各成一文件：水箱、土床、泵站、杂物堆、
 * 灯柱、远山、栅栏、路面草坪和入口木牌。每个组件都有一份清单条目、一份预览
 * 尺寸和一份 GLB。本文件只负责按照 subtype 选择建造器，不改变各组件的原点
 * 和坐标口径。全景组装仍位于 farm-backdrop.ts，它只调用三个带状建造器。
 *
 * 水箱的 depth 和全景背景的 mode 都从 opts 透传。这样清单可以为浅海、
 * 中海和深海水箱分别登记规格，而实际世界调用仍能在同一个分发入口得到
 * 正确的形制。静态带状组件依靠根组名 farmHills、farmFence 和 farmGround
 * 获得小于半个像素的循环呼吸；木牌的 signFish、水箱和土床的命名子组以及
 * 泵站、杂物堆和灯柱的子组也都会由 scene.ts 的 partDelta 驱动，因此每个
 * 单独模型都有可动节点，不会因为静态而无法通过 loop_check。
 */
import * as THREE from 'three';
import { buildFarmTank, TANK_NAMEPLATE_ANCHOR, TANK_GLASS_ANCHOR } from './farm-parts/tank.ts';
import { buildFarmBed, BED_NAMEPLATE_ANCHOR, BED_SOIL_ANCHOR } from './farm-parts/bed.ts';
import { buildFarmBackdrop } from './farm-backdrop.ts';
import { buildFarmPump } from './farm-parts/pump.ts';
import { buildFarmCrates } from './farm-parts/crates.ts';
import { buildFarmLamp } from './farm-parts/lamp.ts';
import { buildFarmHills } from './farm-parts/hills.ts';
import { buildFarmFence } from './farm-parts/fence.ts';
import { buildFarmGround } from './farm-parts/ground.ts';
import { buildFarmSign, SIGN_BOARD_ANCHOR } from './farm-parts/sign.ts';

/** 牌面与玻璃、土面叠字锚点（模型坐标）：渲染清单把它们写进模型规格，
 *  运行时渲染层按实际取景换算成画布像素。每个模型的几何建造与文字定位
 *  共用同一份常量，这是文字不会在牌形调整后脱位的唯一保证。 */
export const FARM_ANCHORS = {
  tankNameplate: TANK_NAMEPLATE_ANCHOR,
  tankGlass: TANK_GLASS_ANCHOR,
  bedNameplate: BED_NAMEPLATE_ANCHOR,
  bedSoil: BED_SOIL_ANCHOR,
  signBoard: SIGN_BOARD_ANCHOR,
};

export const FARM_BUILDERS: Record<string, (p: any, opts?: any) => THREE.Group> = {
  tank: buildFarmTank,
  bed: buildFarmBed,
  backdrop: buildFarmBackdrop,
  hills: buildFarmHills,
  fence: buildFarmFence,
  ground: buildFarmGround,
  sign: buildFarmSign,
  pump: buildFarmPump,
  crates: buildFarmCrates,
  lamp: buildFarmLamp,
};

/** 养鱼场组件分发：清单 subtype 对应独立建造器，四项点名组件使用 hills、fence、ground 和 sign。 */
export function buildFarmPart(subtype: string, p: any = {}, opts: any = {}): THREE.Group {
  const fn = FARM_BUILDERS[subtype] || buildFarmTank;
  return fn(p, opts);
}
