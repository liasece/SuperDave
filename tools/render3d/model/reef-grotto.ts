import * as THREE from 'three';

// 深海石拱是海床后方的独立远景。用两圈偏心的拱券控制开口，让角色可以从亮处剪影中经过。
export function buildReefGrotto() {
  const positions: number[] = [],
    colors: number[] = [];
  type P = [number, number, number];
  function tri(a: P, b: P, c: P, tint: number, shade = 1) {
    const color = new THREE.Color(tint).multiplyScalar(shade);
    for (const [x, y, z] of [a, b, c]) {
      positions.push(x, y, z);
      colors.push(color.r, color.g, color.b);
    }
  }
  function quad(a: P, b: P, c: P, d: P, tint: number, shade = 1) {
    tri(a, b, c, tint, shade);
    tri(a, c, d, tint, shade);
  }
  let state = 23281;
  const rand = () => ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  // 晶体的棱面共用顶点。背侧的颜色与石拱接近，尖端朝拱洞的发光方向提亮。
  function crystal(x: number, y: number, z: number, h: number, lean: number) {
    const r = h * (0.11 + rand() * 0.11);
    const point = (i: number, t: number): P => [
      x + Math.cos((i * Math.PI) / 3) * r + lean * h * t,
      y + h * t,
      z + Math.sin((i * Math.PI) / 3) * r,
    ];
    for (let i = 0; i < 6; i++) {
      const top: P = [x + lean * h, y + h, z];
      quad(point(i, 0), point(i + 1, 0), point(i + 1, 0.75), point(i, 0.75), i % 2 ? 0x19c6bc : 0x3b82c2);
      tri(point(i, 0.75), point(i + 1, 0.75), top, i % 2 ? 0xc6fff1 : 0x94dcff);
    }
  }
  const blocks = 21;
  function section(i: number) {
    const angle = (Math.PI * i) / blocks;
    const point = (w: number, h: number, z: number): P => [Math.cos(angle) * w, -2.89 + Math.sin(angle) * h, z];
    const jitter = rand() * 0.34 + 0.14 * Math.sin(angle * 7);
    return [
      point(4.38 + jitter, 4.4 + jitter, -0.6),
      point(3.97 + jitter, 4.1 + jitter, 0.42),
      point(2.82 + jitter, 3.12 + jitter, 0.62),
      point(2.61 + jitter, 2.96 + jitter, 0.2),
      point(2.67, 3.05, -1),
    ];
  }
  let a = section(0);
  for (let i = 1; i <= blocks; i++) {
    const b = section(i);
    const level = 0.55 + rand() * 0.55;
    quad(a[0], a[1], b[1], b[0], 0x375284, level);
    const face: P = [(a[1][0] + b[2][0]) / 2, (a[1][1] + b[2][1]) * 0.5 + rand() * 0.29, 0.77];
    tri(a[1], b[1], face, 0x4758a1, level);
    tri(a[1], a[2], face, 0x293678, level);
    tri(b[1], b[2], face, 0x25265b, level);
    tri(a[2], b[2], face, 0x243a71, level);
    quad(a[2], a[3], b[3], b[2], 0x459bb8, level);
    quad(a[3], a[4], b[4], b[3], 0x246992, level);
    if (i % 4 !== 0) {
      const [x, y, z] = b[1];
      for (let j = 0; j < 4; j++) crystal(x + j * 0.11, y - 0.06, z + 0.06, 0.15 + rand() * 0.53, rand() - 0.5);
    }
    a = b;
  }
  for (const dir of [-1, 1]) {
    for (let j = 0; j < 15; j++) crystal(dir * (1.55 + rand() * 2), -2.74, 0.91, 0.22 + rand() * 1.12, rand() - 0.5);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  return group;
}
