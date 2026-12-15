export const HUB_SHORE = 470;        // 岸线（水面下沿）
export const HUB_SAND_TOP = 466;     // 沙滩上沿：压在水面下沿之上，读作湿沙
export const HUB_SAND_BOT = 476;     // 沙滩下沿（接草地缓坡）

/* 确定性哈希与平滑噪声：所有远景形状都由坐标算出，跨帧稳定，不写场景状态。 */
export function hubHash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
