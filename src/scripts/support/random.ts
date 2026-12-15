// Mulberry32 的状态属于调用方。动作、掉落等玩法与纯表现各自取样，重绘和音量不改变规则。
export function randomSequence(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), seed | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function roundRandom(seed = Math.floor(Math.random() * 4294967296)) {
  return { random: randomSequence(seed), effect: randomSequence(seed ^ 0x9e3779b9) };
}
