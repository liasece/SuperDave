import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mesh } from './base.ts';

/** 倒角在给定尺寸内切出，台面、门窗和文字的定位仍可直接使用外沿。 */
export function softBox(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  radius = Math.min(w, h, d) * 0.2,
) {
  return mesh(new RoundedBoxGeometry(w, h, d, 1, radius), material, x, y, z);
}

/** 按物体局部高度烘进顶点色，适合水层、玻璃和手工上釉的器物。 */
export function tintHeight(
  geometry: THREE.BufferGeometry,
  bottom: THREE.ColorRepresentation,
  top: THREE.ColorRepresentation,
) {
  const low = new THREE.Color(bottom),
    high = new THREE.Color(top),
    c = new THREE.Color();
  const pos = geometry.getAttribute('position');
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox!;
  const span = Math.max(max.y - min.y, 0.0001);
  const rgb = new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3);
  for (let i = 0; i < pos.count; i++) {
    c.copy(low).lerp(high, (pos.getY(i) - min.y) / span);
    rgb.setXYZ(i, c.r, c.g, c.b);
  }
  geometry.setAttribute('color', rgb);
  return geometry;
}

/** 远景水色不受室内灯影响。每段过渡在同一片网格上插值，避免接缝。 */
export function horizon(width: number, stops: [number, number][], z: number) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  for (const [y, color] of stops) {
    const i = positions.length / 3;
    const c = new THREE.Color(color);
    positions.push(-width / 2, y, 0, width / 2, y, 0);
    colors.push(c.r, c.g, c.b, c.r, c.g, c.b);
    if (i) indices.push(i - 2, i - 1, i, i, i - 1, i + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return mesh(
    geo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }),
    0,
    0,
    z,
  );
}

/** 名牌、承重木料和水缸包角在近景中有倒角。板缝等窄条保留直角，避免增加隐藏面。 */
export function farmBeam(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) {
  if (Math.min(w, h, d) < 0.036 || Math.max(w, h, d) < 0.136)
    return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  return softBox(w, h, d, material, x, y, z, Math.min(0.044, w * 0.244, h * 0.244, d * 0.244));
}
