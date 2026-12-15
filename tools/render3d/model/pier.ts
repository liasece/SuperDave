import * as THREE from 'three';
import { mat, mesh, blob, taperedTube } from './base.ts';
import { archPanel } from './craft.ts';

export function buildPierCrates(): THREE.Group {
  const group = new THREE.Group();
  const positions: number[] = [];
  const colors: number[] = [];
  const white = new THREE.Color(0xffffff);
  const add = (
    geometry: THREE.BufferGeometry,
    color: THREE.Color | ((p: THREE.Vector3, n: THREE.Vector3) => THREE.Color),
    matrix = new THREE.Matrix4(),
  ) => {
    if (geometry.index) geometry = geometry.toNonIndexed();
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      n.fromBufferAttribute(normal, i).transformDirection(matrix);
      const base = typeof color === 'function' ? color(v, n) : color;
      const shade = 0.62 + Math.max(0, n.z) * 0.2 + Math.max(0, n.y) * 0.12 + Math.max(0, -n.x) * 0.06;
      const shaded = base.clone().multiplyScalar(shade);
      positions.push(v.x, v.y, v.z);
      colors.push(shaded.r, shaded.g, shaded.b);
    }
  };

  const identity = new THREE.Matrix4();
  const matrix = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) =>
    new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(sx, sy, sz),
    );
  const box = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
    parent = identity,
  ) => add(new THREE.BoxGeometry(w, h, d), color, parent.clone().multiply(matrix(x, y, z)));

  const woodA = new THREE.Color(0xa8753e);
  const woodB = new THREE.Color(0x79502d);
  const woodEdge = new THREE.Color(0x5b3b22);
  const metal = new THREE.Color(0x4b5050);
  const crate = (x: number, y: number, ry: number) => {
    const m = matrix(x, y, 0, 0, ry);
    for (let i = 0; i < 4; i++) {
      const sy = -0.3 + i * 0.2;
      box(1.18, 0.14, 0.08, 0, sy, 0.42, i % 2 ? woodA : woodB, m);
      box(1.18, 0.14, 0.08, 0, sy, -0.42, woodB, m);
    }
    for (let i = 0; i < 3; i++) {
      const sy = -0.24 + i * 0.24;
      box(0.08, 0.16, 0.76, -0.64, sy, 0, woodA, m);
      box(0.08, 0.16, 0.76, 0.64, sy, 0, woodB, m);
    }
    box(0.09, 0.8, 0.08, -0.62, 0, 0.43, woodEdge, m);
    box(0.09, 0.8, 0.08, 0.62, 0, 0.43, woodEdge, m);
    box(1.26, 0.07, 0.08, 0, -0.37, 0.43, woodEdge, m);
    box(1.26, 0.07, 0.08, 0, 0.37, 0.43, woodEdge, m);
    for (const cx of [-0.56, 0.56])
      for (const cy of [-0.35, 0.35]) {
        box(0.14, 0.14, 0.1, cx, cy, 0.46, metal, m);
        box(.051,.051,.04,cx,cy,.522,new THREE.Color(0xffc268),m);
      }
  };

  crate(-0.72, 0.47, -0.08);
  crate(-0.33, 1.29, 0.12);

  const blue = new THREE.Color(0x247fb0);
  const blueLight = new THREE.Color(0x4aa8d1);
  add(new THREE.CylinderGeometry(0.47, 0.35, 0.58, 14, 1, true), blue, matrix(0.85, 0.39, 0.05));
  add(new THREE.CylinderGeometry(0.35, 0.35, 0.05, 14), blue, matrix(0.85, 0.12, 0.05));
  add(new THREE.TorusGeometry(0.47, 0.045, 5, 20), blueLight, matrix(0.85, 0.68, 0.05, Math.PI / 2, 0, 0));
  add(new THREE.TorusGeometry(0.41, 0.025, 4, 18), blueLight, matrix(0.85, 0.43, 0.05, Math.PI / 2, 0, 0));

  const silver = new THREE.Color(0xb9ced5);
  const dark = new THREE.Color(0x16242b);
  const fish = (x: number, y: number, z: number, angle: number) => {
    add(new THREE.SphereGeometry(1, 10, 6), silver, matrix(x, y, z, 0, 0, angle, 0.34, 0.095, 0.075));
    const tx = x + Math.cos(angle) * 0.31;
    const ty = y + Math.sin(angle) * 0.31;
    add(new THREE.ConeGeometry(0.09, 0.2, 5), silver, matrix(tx, ty, z, 0, 0, angle + Math.PI / 2));
    const ex = x + Math.cos(angle) * 0.23;
    const ey = y + Math.sin(angle) * 0.23 + 0.025;
    add(new THREE.SphereGeometry(0.022, 6, 4), dark, matrix(ex, ey, z + 0.072));
  };
  fish(0.74, 0.82, 0.04, 0.12);
  fish(0.91, 0.87, 0.08, -0.16);
  fish(0.82, 0.93, 0.12, 0.25);

  const red = new THREE.Color(0xc43a38);
  const cream = new THREE.Color(0xf0dfb8);
  const ring = matrix(0.92, 0.68, -0.02, 0, -0.18, 0.2);
  add(
    new THREE.TorusGeometry(0.43, 0.13, 8, 32),
    (p) => {
      const sector = Math.floor((Math.atan2(p.y - 0.68, p.x - 0.92) + Math.PI) / (Math.PI / 4));
      return sector % 2 === 0 ? red : cream;
    },
    ring,
  );

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  group.add(new THREE.Mesh(geometry, material));
  return group;
}

/** 旋转对称的塔身在白天和夜间共享轮廓，灯室靠自身发光。 */
export function buildLighthouse(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'CapeLight';
  const paint = (color:number)=>mat(color,.72,{flatShading:false});
  const cream = paint(0xffe7c2),
    terra = paint(0xeb4a3b),
    trim = paint(0x254567);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xffefa2 });
  function drum(y: number, h: number, top: number, bottom: number, m: THREE.Material) {
    const piece = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, h, 24), m);
    piece.position.y = y + h / 2;
    g.add(piece);
  }
  drum(0, 0.12, 0.51, 0.52, trim);
  for (let i = 0; i < 5; i++) drum(0.12 + i * 0.38, 0.38, 0.421 - i * 0.029, 0.45 - i * 0.029, i % 2 ? terra : cream);
  drum(2.02, 0.1, 0.46, 0.38, trim);
  drum(2.12, 0.42, 0.237, 0.237, lamp);
  const brass=mat(0xffbe64,.37);
  for(const [r,y] of [[.477,.111],[.414,2.116],[.407,2.289],[.361,2.597]]) {
    const band=mesh(new THREE.TorusGeometry(r,.022,8,30),brass,0,y);
    band.rotation.x=Math.PI/2;g.add(band);
  }
  for(let i=0;i<10;i++) {
    const a=i*Math.PI/5;
    g.add(mesh(new THREE.CylinderGeometry(.015,.015,.187,7),trim,.408*Math.sin(a),2.196,.408*Math.cos(a)));
  }
  g.add(blob(.047,.049,.047,brass,0,3.061,0));
  const door=archPanel(.207,.295,.087,trim);
  door.position.set(0,.114,.413);g.add(door);
  g.add(blob(.021,.021,.014,brass,.063,.25,.503));
  for (let i = 0; i < 8; i++) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.44, 5), trim);
    post.position.set(0.253 * Math.sin((i * Math.PI) / 4), 2.34, 0.253 * Math.cos((i * Math.PI) / 4));
    g.add(post);
  }
  drum(2.54, 0.07, 0.38, 0.38, trim);
  drum(2.61, 0.32, 0.055, 0.39, terra);
  drum(2.93, 0.13, 0.023, 0.031, trim);
  for (const [y, z] of [
    [0.98, 0.385],
    [1.72, 0.334],
  ]) {
    g.add(mesh(new THREE.TorusGeometry(.099,.023,9,28),trim,0,y,z+.011));
    g.add(blob(.091,.09,.021,mat(0x448598),0,y,z));
    g.add(taperedTube([[-.056,y-.015,z+.027],[0,y+.038,z+.027],[.018,y+.056,z+.022]],()=>.011,cream,10,6));
  }
  return g;
}
