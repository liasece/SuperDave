/**
 * 模型构建器聚合（ESM 静态 import）。
 *
 * 模型源仍在 tools/render3d/model/*.ts（程序化建模，唯一源），
 * 本文件只做聚合再导出：旧链路由 make_bundle.ts 拼成
 * models.bundle.js 并挂 window.__MODEL3D__；新链路改走静态 import，
 * 构建器与公共常量统一从这里取，不再经 window 中转。
 * 聚合名单与 tools/render3d/models.ts 完全一致（顺序与命名都不改）。
 */
import {
  HEAD_LEFT,
  loopSpecFor,
  animSpecsFor,
  ANIM_FPS,
  CHAR_FPS,
  CHAR_KINDS,
  FARM_CLOUD_TILE_W,
  FARM_CLOUD_SPEED,
  REST_CLOUD_TILE_W,
  REST_CLOUD_SPEED,
} from '../../../tools/render3d/model/base.ts';
import { buildFish, buildShark } from '../../../tools/render3d/model/fish.ts';
import { buildCeph, buildCrustacean, buildJelly, buildSeahorse, buildAnomalocaris } from '../../../tools/render3d/model/ceph.ts';
import { buildDiver } from '../../../tools/render3d/model/diver.ts';
import { buildPerson } from '../../../tools/render3d/model/person.ts';
import { buildWalk } from '../../../tools/render3d/model/walk.ts';
import { buildCasualWalk } from '../../../tools/render3d/model/casual.ts';
import { buildSushi, buildIcon } from '../../../tools/render3d/model/props.ts';
import { buildBoat, buildScene, buildCrop, poseAnim, resetPose, animatedNodes } from '../../../tools/render3d/model/scene.ts';
/* 餐厅独立组件构建器（#4 restpart 分发接线）：与离线 render-page.ts 的 buildRestPart
 * 同一名单、同一 subtype 分发，运行时 model3d.buildBySpec 据此取单件帧。
 * 日/夜形制由各件 opts.mode 决定（规格已分开登记 lantern_day/night 等两版）。 */
import {
  buildRestSea, buildRestSeaGlint, buildRestSunMoon, buildRestStars, buildRestSky, buildRestClouds,
  buildRestWindowFrame, buildRestWall, buildRestBeam, buildRestFloor, buildRestSkirting, buildRestCounter,
  buildRestStool, buildRestTableware, buildRestPrepStation, buildRestShelf, buildRestLantern, buildRestMenuBoard,
  buildRestFishPicture, buildRestFishTank, buildRestPlant, buildRestFan, buildRestTeaSet,
} from '../../../tools/render3d/model/restaurant.ts';
import { buildReefPart } from '../../../tools/render3d/model/reef-parts.ts';
import { buildSlopePart } from '../../../tools/render3d/model/slope-parts.ts';
import { buildFarmPart } from '../../../tools/render3d/model/farm-parts.ts';
import { buildVillagePart } from '../../../tools/render3d/model/village-parts.ts';
import { buildHubPart } from '../../../tools/render3d/model/hub-parts.ts';

export {
  HEAD_LEFT,
  ANIM_FPS,
  CHAR_FPS,
  CHAR_KINDS,
  loopSpecFor,
  animSpecsFor,
  buildFish,
  buildShark,
  buildCeph,
  buildCrustacean,
  buildJelly,
  buildSeahorse,
  buildAnomalocaris,
  buildDiver,
  buildPerson,
  buildWalk,
  buildCasualWalk,
  buildBoat,
  buildScene,
  buildSushi,
  buildIcon,
  buildCrop,
  buildReefPart,
  buildSlopePart,
  buildFarmPart,
  buildVillagePart,
  buildHubPart,
  buildRestSea,
  buildRestSeaGlint,
  buildRestSunMoon,
  buildRestStars,
  buildRestSky,
  buildRestClouds,
  buildRestWindowFrame,
  buildRestWall,
  buildRestBeam,
  buildRestFloor,
  buildRestSkirting,
  buildRestCounter,
  buildRestStool,
  buildRestTableware,
  buildRestPrepStation,
  buildRestShelf,
  buildRestLantern,
  buildRestMenuBoard,
  buildRestFishPicture,
  buildRestFishTank,
  buildRestPlant,
  buildRestFan,
  buildRestTeaSet,
  poseAnim,
  resetPose,
  animatedNodes,
  FARM_CLOUD_TILE_W,
  FARM_CLOUD_SPEED,
  REST_CLOUD_TILE_W,
  REST_CLOUD_SPEED,
};

/** 与旧 window.__MODEL3D__ 尾注逐字相同的聚合对象（compat A7 挂载用）。 */
export const MODEL_BUILDERS = {
  HEAD_LEFT,
  ANIM_FPS,
  CHAR_FPS,
  CHAR_KINDS,
  loopSpecFor,
  animSpecsFor,
  buildFish,
  buildShark,
  buildCeph,
  buildCrustacean,
  buildJelly,
  buildSeahorse,
  buildAnomalocaris,
  buildDiver,
  buildPerson,
  buildWalk,
  buildCasualWalk,
  buildBoat,
  buildScene,
  buildSushi,
  buildIcon,
  buildCrop,
  buildReefPart,
  buildFarmPart,
  buildVillagePart,
  buildHubPart,
  buildSlopePart,
  buildRestSea,
  buildRestSeaGlint,
  buildRestSunMoon,
  buildRestStars,
  buildRestSky,
  buildRestClouds,
  buildRestWindowFrame,
  buildRestWall,
  buildRestBeam,
  buildRestFloor,
  buildRestSkirting,
  buildRestCounter,
  buildRestStool,
  buildRestTableware,
  buildRestPrepStation,
  buildRestShelf,
  buildRestLantern,
  buildRestMenuBoard,
  buildRestFishPicture,
  buildRestFishTank,
  buildRestPlant,
  buildRestFan,
  buildRestTeaSet,
  poseAnim,
  resetPose,
  animatedNodes,
  FARM_CLOUD_TILE_W,
  FARM_CLOUD_SPEED,
  REST_CLOUD_TILE_W,
  REST_CLOUD_SPEED,
} as const;
