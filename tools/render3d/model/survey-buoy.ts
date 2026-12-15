import * as THREE from 'three';

// 黄色浮筒内侧是深色防撞环，白色立柱把发光镜头托到顶部，深水里也能辨认朝向。
export function buildSurveyBuoy() {
  const root = new THREE.Group();
  const teal = 0x103955, yellow = 0xffac14, white = 0xfff3ca;
  function piece(shape: THREE.BufferGeometry, color: number, y: number, x = 0, z = 0) {
    const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({
      color, flatShading: true, roughness: .47, metalness: .12,
      emissive: color === 0x7bffff ? 0x28dedd : 0,
    }));
    mesh.position.set(x,y,z);
    root.add(mesh);
    return mesh;
  }
  function band(y: number, top: number, bottom: number, height: number, color: number) {
    piece(new THREE.CylinderGeometry(top,bottom,height,16),color,y);
  }
  band(-.59,.16,.085,.35,teal);
  band(-.37,.4,.18,.13,white);
  band(-.22,.53,.4,.19,yellow);
  band(-.09,.53,.54,.08,teal);
  band(.035,.45,.53,.17,yellow);
  band(.16,.21,.36,.1,white);
  band(.25,.21,.21,.1,teal);
  band(.43,.125,.15,.29,0x7bffff);
  band(.61,.2,.225,.09,teal);
  band(.7,.04,.19,.11,yellow);
  for (let i=0; i<4; i++) {
    const a = (i + .5)*Math.PI/2;
    piece(new THREE.CylinderGeometry(.022,.022,.32,6),white,.435,.165*Math.cos(a),.165*Math.sin(a));
    const strip = piece(new THREE.BoxGeometry(.105,.24,.1),white,-.11,.485*Math.sin(a),.485*Math.cos(a));
    strip.rotation.y = a;
  }
  piece(new THREE.TorusGeometry(.11,.025,6,18),teal,-.83);
  return root;
}
