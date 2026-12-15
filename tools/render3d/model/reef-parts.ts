import { buildSurveyBuoy } from './survey-buoy.ts';
/**
 * 潜水独立组件分发。单件生物和地标以底部中心为原点，
 * 岩体、后景石台和深海石拱使用固定相机。各组件由下方对应的建造器独立成模。
 * subtype → 建造器分发（与 restaurant.ts 的 buildRestPart 同构）。
 * 固有静止件（岩石/沙丘/鹿角与桌珊瑚硬骨/沉船/鲸落/船锚/石像）不再套
 * reefBreath 根组：硬质地物整块呼吸缩放是这里删掉的假动画，它们以无轨道
 * 静态模型成模，loop_check 只验首尾一致。有真实子组动效的物种（海绵、
 * 海扇、海葵、管虫、发光梢端、热泉烟羽）照常带命名子组。套层若保留会给
 * 静态件凭空多出一层节点身份，所以分发器现在直接返回建造器产物。
 */
import * as THREE from 'three';
import { buildStaghornCoral, buildBrainCoral, buildTableCoral, buildFanCoral, buildTubeSponge, buildGlowCoral, buildAnemone } from './corals.ts';
import { buildRockCluster, buildRockArch, buildBoulder, buildSandDune, buildConch, buildScallop, buildStarfish } from './rocks.ts';
import { buildKelp, buildSeagrass, buildBroadLeaf, buildTubeWorms, buildGlowAlgae } from './algae.ts';
import { buildWreck, buildWhaleFall, buildVent, buildAnchor, buildSunkenStatue } from './landmarks.ts';
import { buildReefGrotto } from './reef-grotto.ts';
import { buildReefBloom, buildReefPlates } from './reef-bloom.ts';
import { buildReefRidge } from './reef-ridge.ts';
import { buildReefShelf } from './reef-shelf.ts';
import { buildSlopeFar, buildSlopeMid, buildSlopeSurface, buildSlopeRock, buildTerrace, buildForegroundRock, buildCliffColumn } from './slope.ts';

export const REEF_BUILDERS: Record<string, (p: any, opts?: any) => THREE.Group> = {
  staghorn: buildStaghornCoral,
  brain: buildBrainCoral,
  table: buildTableCoral,
  fan: buildFanCoral,
  tubesponge: buildTubeSponge,
  glowcoral: buildGlowCoral,
  anemone: buildAnemone,
  rock: buildRockCluster,
  arch: buildRockArch,
  boulder: buildBoulder,
  dune: buildSandDune,
  conch: buildConch,
  scallop: buildScallop,
  starfish: buildStarfish,
  kelp: buildKelp,
  seagrass: buildSeagrass,
  broadleaf: buildBroadLeaf,
  tubeworms: buildTubeWorms,
  glowalgae: buildGlowAlgae,
  wreck: buildWreck,
  whale: buildWhaleFall,
  vent: buildVent,
  anchor: buildAnchor,
  statue: buildSunkenStatue,
  // 斜坡地形带（横贯整屏的带状模型，fixedFrame 条目走同一分发；拼装口径见 scene.ts）
  shelf: buildReefShelf,
  ridge: buildReefRidge,
  bloom: buildReefBloom,
  plates: buildReefPlates,
  grotto: buildReefGrotto,
  buoy: buildSurveyBuoy,
  slopeFar: buildSlopeFar,
  slopeMid: buildSlopeMid,
  slopeSurface: buildSlopeSurface,
  slopeRock: buildSlopeRock,
  slopeTerrace: buildTerrace,
  slopeForeground: buildForegroundRock,
  slopeColumn: buildCliffColumn,
};

/** 潜水组件分发：清单 subtype（staghorn/rock/kelp/wreck…）→ 对应独立建造器。
 * 不再给静态件补任何根组：返回建造器原样产物（原点在贴地点、基姿即 phase=0）。
 * 旧 ensureReefBreath 已删除；同名再导出只为兼容个别引用点的导入面，
 * 现在是恒等函数，不包层、不改名、不动子树。 */
export function buildReefPart(subtype: string, p: any = {}, opts: any = {}): THREE.Group {
  const fn = REEF_BUILDERS[subtype] || buildStaghornCoral;
  return fn(p, opts);
}
export function ensureReefBreath(root: THREE.Group): THREE.Group { return root; }
