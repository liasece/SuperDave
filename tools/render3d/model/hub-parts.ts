import { buildPierCrates, buildLighthouse } from './pier.ts';
/**
 * hub-parts.ts — 据点功能建筑独立组件分发（键 scene:hub_*）。
 *
 * 2026-12-11 据点建筑重构：十三栋功能建筑、入口大牌与渡口牌拆为独立单模
 * （建造器在 hub-buildings.ts），本文件只做 subtype → 建造器的分发，把拼合留给
 * 场景层（src/scripts/features/hub/view/buildings.ts 按世界坐标逐件摆放、Canvas 叠字在
 * plank 上），与村庄 villagepart、餐厅 restpart、农场 farm 同一口径。
 * 构件的 opts.variant 由清单条目给出，palette 只覆盖主色等参数，缺省走各建造器
 * 内置配色。
 *
 * 横牌锚点 hubSignAnchor 是文字落点的唯一来源：清单 specFor 把它写进规格，
 * 运行时渲染层按实际取景换算到画布像素，场景层不再手写分数坐标。
 */
import * as THREE from 'three';
import { buildHubBuilding, buildHubEntrance, buildHubFerrySign, hubSignAnchor } from './hub-buildings.ts';

/** 据点独立组件分发：subtype 见 tools/render3d/render.ts 清单条目。
 * 直接返回建造器产物，不再外包 hubSway 根组：没有自带子组的建筑
 * （材料行/图鉴书屋/商店等）恒静止成模，有烟气、霓虹、炉火、灯球、悬牌
 * 或三角旗的建筑由命名子组动。旧外包层会让整栋建筑在原点缓晃并改掉
 * 建造器根名，与村庄 vSway 是同一类要删的假动画。 */
export function buildHubPart(subtype: string, p: any = {}, opts: any = {}) {
  return buildHubPiece(subtype, p, opts);
}

function buildHubPiece(subtype: string, p: any = {}, opts: any = {}) {
  switch (subtype) {
    case 'lighthouse': return buildLighthouse();
    case 'cargo': return buildPierCrates();
    case 'building': return buildHubBuilding(opts?.variant || 'shop', p, opts);
    case 'entrance': return buildHubEntrance(p, opts);
    case 'ferry': return buildHubFerrySign(p, opts);
    default: return buildHubBuilding('shop', p, opts); // 未知 subtype 落到商店形制兜底出图，不空白
  }
}

export { buildHubBuilding, buildHubEntrance, buildHubFerrySign, hubSignAnchor };
