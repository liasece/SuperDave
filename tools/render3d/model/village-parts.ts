import { buildTidePalace } from './reefCity.ts';
/**
 * village-parts.ts — 鲛人村独立组件分发（键 scene:village_* / scene:bg_village）。
 *
 * 2026-12-11 鲛人村场景重构：建筑（village-buildings.ts）、灯笼
 * （village-lanterns.ts）、背景/地面/道具（village-backdrop.ts）三路并行
 * 重新设计为独立单模，本文件只做 subtype → 建造器的分发，把拼合留给
 * 场景层（src/scripts/features/village/view/renderer.ts 按世界坐标逐件摆放），与餐厅
 * restpart、潜水 reefpart 同一口径。构件的 opts.variant/style/kind 由
 * 清单条目给出，palette 只覆盖主色等参数，缺省走各建造器内置配色。
 */
import * as THREE from 'three';
import { buildVillageHut, buildVillageArcade, buildVillageGate, buildVillageSign } from './village-buildings.ts';
import { buildVillageLantern } from './village-lanterns.ts';
import { buildVillageBackdrop, buildVillageGround, buildVillageProp } from './village-backdrop.ts';

/** 鲛人村组件分发：subtype 见 tools/render3d/render.ts 清单条目。
 * 直接返回建造器产物，不再外包 vSway 根组：没有自带子组的墙体与家具类
 * 组件（居民小屋无烟时、木桶/木箱/礁石/珊瑚道具）恒静止成模，有烟气、
 * 灯笼、炉火、悬牌、海草、珍珠的组件由命名子组动。旧外包层会给整件
 * 模型多出一层缓晃并把建造器根组改名，与场景层按名取件的口径冲突。 */
export function buildVillagePart(subtype: string, p: any = {}, opts: any = {}) {
  return buildVillagePiece(subtype, p, opts);
}

function buildVillagePiece(subtype: string, p: any = {}, opts: any = {}) {
  switch (subtype) {
    case 'palace': return buildTidePalace();
    case 'backdrop': return buildVillageBackdrop(p, opts); // 全屏洞窟背景（fixedFrame）
    case 'ground': return buildVillageGround(p, opts); // 横向地面条带（石板路/潮池）
    case 'hut': return buildVillageHut(opts?.variant || 'house', p, opts);
    case 'arcade': return buildVillageArcade(p, opts);
    case 'gate': return buildVillageGate(p, opts);
    case 'sign': return buildVillageSign(p, opts);
    case 'lantern': return buildVillageLantern(opts?.style || 'post', p, opts);
    case 'prop': return buildVillageProp(opts?.kind || 'rocks', p, opts);
    default: return buildVillageProp('rocks', p, opts); // 未知 subtype 落到礁石道具兜底出图，不空白
  }
}

export { buildVillageHut, buildVillageArcade, buildVillageGate, buildVillageSign };
export { buildVillageLantern } from './village-lanterns.ts';
export { buildVillageBackdrop, buildVillageGround, buildVillageProp };
