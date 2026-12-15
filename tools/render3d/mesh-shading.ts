import * as THREE from 'three';

/**
 * 首次渲染时，法线模式和顶点色开关的组合会重复编译光照程序。
 * 模型只在入场时准备一次。让网格携带面法线和颜色，纯色面也可以复用渐变面的程序。
 * 这些缓冲区只在当前模型内共享，随根节点释放，不写入离线模型。
 */
export function prepareMeshShading(root: THREE.Object3D) {
  const faces = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  const white = new Map<number, THREE.BufferAttribute>();
  const paints = new Set<THREE.MeshStandardMaterial>();
  const mixed = new Set<THREE.MeshStandardMaterial>();
  root.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    const standard = materials.filter((m): m is THREE.MeshStandardMaterial => m instanceof THREE.MeshStandardMaterial);
    if (!standard.length) return;
    const flat = standard[0].flatShading;
    if (standard.length !== materials.length || standard.some(m => m.flatShading !== flat)) {
      for (const m of standard) mixed.add(m);
      return;
    }
    const source: THREE.BufferGeometry = node.geometry;
    if (flat) {
      // 相邻三角形共享顶点时，直接算顶点法线会把硬边磨圆。先按面拆开再计算。
      let geometry = faces.get(source);
      if (!geometry) {
        geometry = source.index ? source.toNonIndexed() : source.clone();
        geometry.computeVertexNormals();
        faces.set(source, geometry);
      }
      node.geometry = geometry;
    }
    const geometry = node.geometry;
    if (!geometry.hasAttribute('color')) {
      const n = geometry.getAttribute('position').count;
      let color = white.get(n);
      if (!color) {
        color = new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3);
        white.set(n, color);
      }
      geometry.setAttribute('color', color);
    }
    for (const m of standard) paints.add(m);
  });
  // 沉船的船舷和肋条共用同一材质，必须等所有共享件准备好再切换。
  for (const material of paints) {
    if (mixed.has(material)) continue;
    material.flatShading = false;
    material.vertexColors = true;
  }
}
