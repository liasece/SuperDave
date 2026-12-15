import * as THREE from 'three';

export function buildCoastalGarden(): THREE.Group {
  const positions: number[] = [];
  const colors: number[] = [];
  const deep = new THREE.Color('#124455'),
    mid = new THREE.Color('#16836b');
  const lime = new THREE.Color('#b6ec5a'),
    gold = new THREE.Color('#ffdf81');
  const ember = new THREE.Color('#dc3157'),
    coral = new THREE.Color('#ff7568'),
    pale = new THREE.Color('#fff2b4');
  const tri = (a: number[], b: number[], c: number[], ca: THREE.Color, cb: THREE.Color, cc: THREE.Color) => {
    positions.push(...a, ...b, ...c);
    for (const color of [ca, cb, cc]) colors.push(color.r, color.g, color.b);
  };

  const leaf = (
    x: number,
    y: number,
    z: number,
    h: number,
    dx: number,
    bend: number,
    width: number,
    depth: number,
    lift = 0,
    soft = 0.55,
  ) => {
    let previous: { p: number[][]; c: THREE.Color[] } | null = null;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14,
        curve = x + dx * t + bend * t * t,
        slope = dx + 2 * bend * t;
      const length = Math.hypot(h, slope),
        nx = h / length,
        ny = -slope / length;
      const profile = Math.pow(Math.max(0, Math.sin(Math.PI * t)), soft) * (1 - 0.18 * t);
      const p: number[][] = [],
        c: THREE.Color[] = [];
      for (const u of [-1, -0.34, 0.34, 1]) {
        const side = 0.5 + 0.5 * u;
        p.push([
          curve + nx * width * profile * u,
          y + h * t + ny * width * profile * u,
          z + depth * t + 0.035 * (1 - u * u) * Math.sin(Math.PI * t),
        ]);
        c.push(
          deep
            .clone()
            .lerp(mid, Math.min(1, 0.18 + 0.56 * t + lift))
            .lerp(lime, (0.04 + 0.3 * side) * Math.pow(t, 0.75))
            .lerp(gold, (u > 0 ? 0.16 : 0.02) * t),
        );
      }
      if (previous) {
        for (let j = 0; j < 3; j++) {
          tri(previous.p[j], p[j], p[j + 1], previous.c[j], c[j], c[j + 1]);
          tri(previous.p[j], p[j + 1], previous.p[j + 1], previous.c[j], c[j + 1], previous.c[j + 1]);
        }
      }
      previous = { p, c };
    }
  };

  const flower = (cx: number, cy: number, cz: number, r: number, turn: number) => {
    r *= 1.36;
    for (let k = 0; k < 5; k++) {
      const a = turn + k * Math.PI * 0.4;
      const ax = Math.cos(a),
        ay = Math.sin(a),
        px = -ay,
        py = ax;
      const center = [cx + ax * r * 0.48, cy + ay * r * 0.48, cz + 0.058];
      const rim = turn > 0.5 ? new THREE.Color(0xffb58c) : new THREE.Color(0xffe1c0);
      const point = (angle: number) => {
        const u = 0.53 + Math.cos(angle) * 0.54,
          v = Math.sin(angle) * (0.34 + 0.083 * u);
        return [cx + r * (ax * u + px * v), cy + r * (ay * u + py * v), cz + 0.026 * u + v * 0.054];
      };
      const color = (a: number) => ember.clone().lerp(rim, 0.5 + 0.5 * Math.cos(a));
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6,
          b = ((j + 1) * Math.PI) / 6;
        tri(center, point(a), point(b), coral, color(a), color(b));
      }
    }
    for (let k = 0; k < 8; k++) {
      const a0 = turn + k * Math.PI * 0.25,
        a1 = a0 + Math.PI * 0.25;
      tri(
        [cx, cy, cz + 0.075],
        [cx + Math.cos(a0) * r * 0.22, cy + Math.sin(a0) * r * 0.22, cz + 0.055],
        [cx + Math.cos(a1) * r * 0.22, cy + Math.sin(a1) * r * 0.22, cz + 0.055],
        pale,
        gold,
        gold,
      );
    }
  };

  leaf(-0.12, 0, -0.28, 3.38, 0.2, -0.82, 0.24, 0.1, 0.0, 0.48);
  leaf(0.12, 0, -0.26, 3.2, -0.12, 0.8, 0.23, 0.14, 0.02, 0.5);
  leaf(-0.42, 0, -0.18, 2.7, 0.54, -0.75, 0.3, 0.13, 0.05, 0.58);
  leaf(0.42, 0, -0.2, 2.82, -0.6, 0.7, 0.31, 0.16, 0.07, 0.58);
  leaf(-0.2, 0, -0.08, 2.25, 0.38, -1.7, 0.24, 0.1, 0.02, 0.5);
  leaf(0.18, 0, -0.1, 2.32, -0.42, 1.72, 0.25, 0.12, 0.03, 0.5);
  leaf(-0.5, 0, -0.02, 1.86, 0.12, -0.65, 0.4, 0.1, 0.1, 0.88);
  leaf(0.48, 0, -0.02, 1.78, -0.1, 0.58, 0.37, 0.12, 0.1, 0.86);
  leaf(-0.72, 0, 0.14, 1.48, -0.08, -0.42, 0.34, 0.08, 0.12, 0.9);
  leaf(0.72, 0, 0.12, 1.45, 0.05, 0.43, 0.33, 0.08, 0.12, 0.9);

  leaf(-0.66, 0, -0.03, 1.72, -0.17, 0, 0.018, 0.2, 0, 0.95);
  leaf(0.45, 0, -0.02, 2.18, 0.1, 0, 0.018, 0.22, 0.02, 0.95);
  leaf(0.88, 0, 0.0, 1.5, 0.12, 0, 0.016, 0.16, 0, 0.95);
  leaf(-0.43, 0, -0.04, 2.68, 0.18, 0, 0.018, 0.22, 0, 0.95);
  leaf(0.19, 0, 0.02, 1.42, 0.06, 0, 0.015, 0.25, 0, 0.95);

  flower(-0.83, 1.72, 0.3, 0.2, 0.1);
  flower(0.55, 2.18, 0.32, 0.21, 0.35);
  flower(1.0, 1.5, 0.25, 0.17, 0.65);
  flower(-0.25, 2.68, 0.27, 0.18, 0.25);
  flower(0.25, 1.42, 0.38, 0.16, 0.8);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(geometry, material));
  return group;
}
