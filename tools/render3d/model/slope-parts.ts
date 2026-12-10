/**
 * slope-parts.ts — 斜坡地形元素分发（与 reef-parts.ts 同构）。
 *
 * 清单 subtype（slopeFar/slopeMid/slopeSurface/slopeRock）→ slope.ts 对应
 * 建造器。四个建造器都是横贯整屏的带状模型（x∈[-4.8,4.8]），不走单体
 * 自动取景，清单里登记为 fixedFrame 条目，和 bg_seafloor 的旧口径一致：
 * 镜头固定、模型坐标即画面坐标，拼装层只决定 z 与色调，不改形。
 *
 * 静态件：带状模型与台地/崖柱都是地形硬质件，本身不应整带呼吸或摆动
 * （会破坏平铺接缝、让台地脚在坡面上滑动）。分发器不再套任何根组，
 * 返回建造器原样产物；没有可动子组就是合法静态模型，phase=0 即基姿。
 */
import * as THREE from 'three';
import { buildSlopeFar, buildSlopeMid, buildSlopeSurface, buildSlopeRock, buildTerrace, buildForegroundRock, buildCliffColumn } from './slope.ts';

export const SLOPE_BUILDERS: Record<string, (p: any, opts?: any) => THREE.Group> = {
  slopeFar: buildSlopeFar,
  slopeMid: buildSlopeMid,
  slopeSurface: buildSlopeSurface,
  slopeRock: buildSlopeRock,
  slopeTerrace: buildTerrace,
  slopeForeground: buildForegroundRock,
  slopeColumn: buildCliffColumn,
};

/** 潜水斜坡组件分发：清单 subtype → 对应独立带状建造器。
 * 直接返回建造器产物，不再包呼吸层：横贯整屏的坡带、台地、前景岩和崖柱
 * 全部恒静止，由拼装层决定 z 与落点，不会再因根组缩放与碰撞坡面对不齐。 */
export function buildSlopePart(subtype: string, p: any = {}, opts: any = {}): THREE.Group {
  const fn = SLOPE_BUILDERS[subtype] || buildSlopeSurface;
  return fn(p, opts);
}
