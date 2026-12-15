/** 农场由带状背景与独立摆件组成。整幅预览由 farm-backdrop.ts 组装，
 *  游戏按相同的宽度锚点平铺远山、栅栏和地面。静态带不随动作循环缩放。
 *  花丛由 floral.ts 创建，其他独立组件在 farm-parts/ 目录。 */
import * as THREE from 'three';
import { FARM_TILE_W } from './base.ts';
import { buildCoastalGarden } from './floral.ts';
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
  tile: { x: 0, y: 0, w: FARM_TILE_W },
};

export const FARM_BUILDERS: Record<string, (p: any, opts?: any) => THREE.Group> = {
  garden: buildCoastalGarden,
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
