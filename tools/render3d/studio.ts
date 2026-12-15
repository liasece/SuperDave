import type * as Three from 'three';

// 色阶只控制模型内部的渐变。玩家选的像素大小仍由场景合成时的采样网格决定。
export const COLOR_STEPS: Record<string, number> = { fish: 32, chars: 32, ui: 32, scene: 48 };

/** 预览页使用 import map 加载 Three.js，因此由各入口传入自己的构造器。 */
export function lightStudio(THREE: typeof Three, renderer: Three.WebGLRenderer, scene: Three.Scene) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.16;

  // 天空与沙滩的漫反射照进眼窝和檐下。暖光照亮朝阳面，蓝绿色逆光标出迎水面。
  scene.add(new THREE.HemisphereLight(0xfff8ed, 0xa2b2ef, 1.68));
  const directional = (color: number, intensity: number, x: number, y: number, z: number) => {
    const light = new THREE.DirectionalLight(color, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  };
  directional(0xffebc9, 2.32, 3.5, 5, 4);
  directional(0x89fffa, 2.15, -5, 2, -4);
  directional(0xd1ebff, 0.68, -2, -1, 5);
}

/** 把整个动作的包围盒投影到相机平面。正交相机对准中心后，视锥自身就以零为中心。 */
export function fitExtent(box: Three.Box3, aspect: number, elevDeg = 0) {
  const { min, max } = box;
  const el = (elevDeg * Math.PI) / 180;
  const sin = Math.sin(el),
    cos = Math.cos(el);
  const height = (max.y - min.y) * Math.abs(cos) + (max.z - min.z) * Math.abs(sin);
  const halfW = Math.max(0.001, (max.x - min.x) * 0.56, height * aspect * 0.56);
  return {
    cx: (min.x + max.x) / 2,
    cy: (min.y + max.y) / 2,
    cz: (min.z + max.z) / 2,
    sin,
    cos,
    halfW,
    halfH: halfW / aspect,
  };
}

export function frameModel(camera: Three.OrthographicCamera, box: Three.Box3, aspect: number, elevDeg?: number) {
  const { cx, cy, cz, sin, cos, halfW, halfH } = fitExtent(box, aspect, elevDeg);
  camera.left = -halfW;
  camera.right = halfW;
  camera.top = halfH;
  camera.bottom = -halfH;
  camera.position.set(cx, cy + 10 * sin, cz + 10 * cos);
  camera.lookAt(cx, cy, cz);
  camera.updateProjectionMatrix();
}
