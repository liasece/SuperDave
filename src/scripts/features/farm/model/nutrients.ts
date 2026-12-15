/* 演示营养值（一满一缺交替，仅作木牌视觉对比的占位值）：原作营养按地块
 * 分别计算（图06），但营养如何随生长增减、阈值与公式均未核到，不得当机制
 * 数值使用；存档 plot.nutrient 若存在则优先用存档值，本表只兜底缺字段的旧档。 */
export const DEMO_NUTRIENT: Record<string, number> = {
  kelp: 0.92, kelp2: 1, seagrape: 0.85, coral: 1,
};
export function demoNutrientFor(index: number, cropId: string | null): number {
  if (cropId && typeof DEMO_NUTRIENT[cropId] === 'number') return DEMO_NUTRIENT[cropId];
  return index % 2 === 0 ? 0.9 : 1;
}
