/**
 * models.ts — 程序化三维模型源（聚合入口，兼容 render.html 的既有引用）。
 *
 * 2026-12-11 按类别拆分：共享原语在 model/base.ts，鱼类在 model/fish.ts，
 * 头足/甲壳/水母/海马在 model/ceph.ts，角色在 model/chars.ts，
 * 寿司与图标在 model/props.ts，船/场景/作物在 model/scene.ts。
 * 本文件只再导出，渲染页与管线无需改动；细化改动进对应类别文件，不要改这里。
 */
export { HEAD_LEFT } from './model/base.ts';
export { buildFish, buildShark } from './model/fish.ts';
export { buildCeph, buildCrustacean, buildJelly, buildSeahorse, buildAnomalocaris } from './model/ceph.ts';
export { buildDiver, buildPerson, buildWalk, buildCasualWalk } from './model/chars.ts';
export { buildBoat, buildScene, buildCrop } from './model/scene.ts';
export { buildRestaurant, buildRestSea, buildRestSeaGlint, buildRestSunMoon, buildRestStars, buildRestSky, buildRestClouds, buildRestWindowFrame, buildRestWall, buildRestBeam, buildRestFloor, buildRestSkirting, buildRestCounter, buildRestStool, buildRestTableware, buildRestPrepStation, buildRestShelf, buildRestLantern, buildRestMenuBoard, buildRestFishPicture, buildRestFishTank, buildRestPlant, buildRestFan, buildRestTeaSet } from './model/restaurant.ts'; // 餐厅独立组件（每件家具/墙面/外景单模，键 scene:rest_*）
export { buildSushi, buildIcon } from './model/props.ts';
export { buildReefPart } from './model/reef-parts.ts'; // 潜水独立组件分发（珊瑚/岩石/藻类/地标四类单模，键 scene:reef_*）
export { buildSlopePart } from './model/slope-parts.ts'; // 潜水斜坡地形元素分发（远景脊/中景坡面/近景沙面/岩面四件带状模型，键 scene:reef_slope_*）
export { buildFarmPart, FARM_ANCHORS } from './model/farm-parts.ts'; // 养鱼场独立组件分发（水箱三深度/土床/背景/木牌/泵站/杂物/灯柱单模，键 scene:farm_*）；FARM_ANCHORS 是牌面锚点唯一来源
export { buildVillagePart } from './model/village-parts.ts'; // 鲛人村独立组件分发（建筑/灯笼/背景/地面/道具单模，键 scene:village_* 与 scene:bg_village）
export { buildHubPart, HUB_SIGN_ANCHOR } from './model/hub-parts.ts'; // 据点独立组件分发（功能建筑/入口大牌/渡口牌单模，键 scene:hub_*）；HUB_SIGN_ANCHOR 是横牌文字锚点唯一来源
export { poseAnim, resetPose, animatedNodes } from './model/scene.ts'; // 姿态驱动随场景模块一同拆出，渲染页只经聚合入口取用。
export { loopSpecFor, animSpecsFor, ANIM_FPS, CHAR_FPS, CHAR_KINDS, LOOP_TARGET_SECONDS, LOOP_ICON_TARGET_SECONDS, FARM_CLOUD_TILE_W, FARM_CLOUD_SPEED, REST_CLOUD_TILE_W, REST_CLOUD_SPEED } from './model/base.ts'; // 循环周期契约单一来源（见 base.ts），渲染管线与 loop_check 共用；animSpecsFor 给同模型多动画展开（见 base.ts）。
