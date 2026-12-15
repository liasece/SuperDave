import * as THREE from 'three';

export function buildTidePalace(): THREE.Group {
  const positions: number[] = [];
  const colors: number[] = [];
  const light = new THREE.Vector3(-0.45, 0.86, 0.48).normalize();

  const transform = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );

  const add = (source: THREE.BufferGeometry, matrix: THREE.Matrix4, hex: string, glow = false) => {
    const geometry = source.index ? source.toNonIndexed() : source;
    geometry.applyMatrix4(matrix);
    const attribute = geometry.getAttribute('position') as THREE.BufferAttribute;
    const base = new THREE.Color(hex);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const normal = new THREE.Vector3();

    for (let i = 0; i < attribute.count; i += 3) {
      a.fromBufferAttribute(attribute, i);
      b.fromBufferAttribute(attribute, i + 1);
      c.fromBufferAttribute(attribute, i + 2);
      normal.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
      if (normal.lengthSq() < 1e-8) continue;
      normal.normalize();
      const height = (a.y + b.y + c.y) / 3;
      const shade = glow ? 1 : Math.max(0.45, 0.55 + normal.dot(light) * 0.43 + Math.min(1, height / 2.6) * 0.14);
      const r = Math.min(1, base.r * shade);
      const g = Math.min(1, base.g * shade);
      const blue = Math.min(1, base.b * shade);
      for (const vertex of [a, b, c]) {
        positions.push(vertex.x, vertex.y, vertex.z);
        colors.push(r, g, blue);
      }
    }
    if (geometry !== source) geometry.dispose();
    source.dispose();
  };

  // Uneven seabed and a narrow central plinth establish the distant palace silhouette.
  // 每座塔的外檐、拱窗和穹顶共用半径。窗沿贴着塔身，缩到远景后仍有连续的亮边。
  const gold = '#ffc66b',
    pearl = '#ffefc1',
    jade = '#36c3c4';
  const band = (x: number, y: number, z: number, r: number, h: number, c: string) =>
    add(new THREE.CylinderGeometry(r, r * 1.04, h, 20), transform(x, y, z), c);
  const rotunda = (x: number, z: number, base: number, r: number, rise: number, roof: string, lit: string) => {
    const eave = base + rise;
    band(x, base + 0.5 * rise, z, r, rise, '#375579');
    band(x, base + r * 0.14, z, r * 1.13, r * 0.28, '#568daf');
    band(x, base + r * 0.31, z, r * 1.14, r * 0.076, gold);
    const columns = r > 0.4 ? 10 : 7;
    const w = ((Math.PI * r) / columns) * 0.69;
    for (let i = 0; i < columns; i++) {
      const a = (i * Math.PI * 2) / columns;
      const at = (y: number, d: number, sx = 1, sy = 1, sz = 1, offset = 0) =>
        transform(x + Math.sin(a + offset) * d, y, z + Math.cos(a + offset) * d, sx, sy, sz, 0, a + offset);
      const h = rise * 0.47,
        y = base + rise * 0.32;
      add(new THREE.BoxGeometry(w * 2, h, 0.022), at(y + h / 2, r), lit, true);
      add(new THREE.CircleGeometry(w, 12, 0, Math.PI), at(y + h, r + 0.01), lit, true);
      add(new THREE.TorusGeometry(w, r * 0.054, 5, 10, Math.PI), at(y + h, r + 0.016), pearl);
      add(
        new THREE.CylinderGeometry(0.052 * r, 0.08 * r, rise * 0.79, 7),
        at(base + rise * 0.48, r * 1.01, 1, 1, 1, Math.PI / columns),
        '#97d4de',
      );
    }
    band(x, eave - r * 0.12, z, r * 1.23, r * 0.21, '#477395');
    band(x, eave, z, r * 1.24, r * 0.095, gold);
    const profile = [
      [1.25, 0],
      [1.13, 0.12],
      [1.04, 0.47],
      [0.8, 0.8],
      [0.45, 1.05],
      [0.19, 1.32],
      [0.045, 1.61],
    ];
    const curve = profile.map(([d, h]) => new THREE.Vector2(r * d, r * h));
    add(new THREE.LatheGeometry(curve, 24), transform(x, eave, z), roof);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const ribs = curve.map(({ x: d, y: h }) => new THREE.Vector3(d * Math.sin(a), h, d * Math.cos(a)));
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ribs), 9, 0.037 * r, 5), transform(x, eave, z), gold);
    }
    band(x, eave + 1.41 * r, z, r * 0.19, r * 0.19, gold);
    add(new THREE.SphereGeometry(r * 0.16, 10, 7), transform(x, eave + r * 1.67, z), pearl, true);
  };

  band(0, 0.11, 0, 1.45, 0.22, '#162e5b');
  band(0, 0.212, 0, 1.406, 0.06, '#609cad');
  band(0, 0.269, 0, 1.28, 0.071, '#25809c');
  rotunda(0, 0, 0.29, 0.615, 0.83, '#657bca', '#59e4f3');
  rotunda(0, 0, 1.5, 0.455, 0.89, jade, '#fff0b8');
  for (const side of [-1, 1]) {
    rotunda(0.81 * side, -0.1, 0.27, 0.272, side < 0 ? 1.12 : 0.96, '#1da7b1', '#a3ffff');
    rotunda(1.218 * side, 0.032, 0.218, 0.182, side < 0 ? 0.56 : 0.79, '#827dc4', '#ffdd9f');
    rotunda(0.56 * side, 0.6, 0.235, 0.206, 0.39, '#22b3a8', '#86f6fa');
  }
  // 入口的三重贝壳拱向外展开。梯级在最前面，便于从俯角辨识主门。
  for (let i = 0; i < 3; i++) {
    const r = 0.204 + i * 0.049;
    const tone = [pearl, '#30c7c1', gold][i];
    for (const side of [-1, 1])
      add(new THREE.CylinderGeometry(0.03, 0.03, 0.426, 8), transform(side * r, 0.495, 0.682 - i * 0.014), tone);
    add(new THREE.TorusGeometry(r, 0.029, 6, 18, Math.PI), transform(0, 0.708, 0.682 - i * 0.014), tone);
    add(
      new THREE.BoxGeometry(0.56 + i * 0.14, 0.068, 0.29),
      transform(0, 0.303 - i * 0.06, 0.82 + i * 0.156),
      '#8cbed0',
    );
  }
  add(new THREE.SphereGeometry(0.077, 14, 8), transform(0, 1.066, 0.692), pearl, true);
  add(new THREE.BoxGeometry(0.398, 0.42, 0.052), transform(0, 0.5, 0.644), '#16456f');
  add(new THREE.CircleGeometry(0.2, 16, 0, Math.PI), transform(0, 0.709, 0.67), '#16456f');
  add(new THREE.OctahedronGeometry(0.087), transform(0, 0.651, 0.704, 1, 1.87, 0.5), '#8cfff7', true);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.name = 'TidePalace';
  const group = new THREE.Group();
  group.add(mesh);
  return group;
}
