/**
 * crops/coral.ts — 海珊瑚作物组件（独立形态设计，2026-12-11 组件拆分）。
 *
 * 形态目标：海珊瑚作物种的是枝状珊瑚苗——主干上行到节点两叉分枝，
 * 梢端小球收口，整体呈鹿角状。旧 buildCrop 的珊瑚是三根单胶囊直立
 * 再各叉两小管，读起来像三根蜡烛；场景管线里 antlerCoral（scene.ts）
 * 的两叉变径管才是对的珊瑚语言，本组件把同一语言搬进作物并放大三级：
 * 主干→两叉→侧芽，三级分枝、变径收细、梢端球收口，三簇错落。
 * palette 键 leaf 为珊瑚色，缺省退回旧调色（0xe8836b）。
 */
import * as THREE from 'three';
import { mat, blob, stone, taperedTube } from '../base.ts';

export function buildCoralCrop(p: any = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = 'crop_coral';
  const coralM = mat((p.leaf ?? 0xe8836b) as number, 0.6);
  const tipM = mat(0xf2c94c, 0.55);

  const dirOf = (a: number) => [Math.sin(a), Math.cos(a)] as const;
  function branch(x: number, y: number, z: number, lean: number, s: number, depth: number) {
    const [tx, ty] = dirOf(lean);
    const nx = x + tx * s * 0.55, ny = y + ty * s * 0.55;
    g.add(taperedTube(
      [[x, y, z], [x + tx * s * 0.28, y + ty * s * 0.28, z], [nx, ny, z]],
      (t) => s * (0.17 - t * 0.08) * (1 - depth * 0.18), coralM, 12, 8,
    ));
    g.add(blob(s * 0.13, s * 0.13, s * 0.1, coralM, nx, ny, z));
    if (depth >= 2) {
      for (const side of [-1, 1]) {
        const a = lean + side * 0.55;
        const [fx, fy] = dirOf(a);
        const ex = nx + fx * s * 0.75, ey = ny + fy * s * 0.75;
        g.add(taperedTube(
          [[nx, ny, z], [nx + fx * s * 0.4, ny + fy * s * 0.4, z], [ex, ey, z + s * 0.04]],
          (t) => s * (0.09 - t * 0.055), coralM, 10, 8,
        ));
        g.add(blob(s * 0.1, s * 0.1, s * 0.08, tipM, ex, ey, z + s * 0.04));
      }
      return;
    }
    for (const side of [-1, 1]) {
      branch(nx, ny, z + side * 0.02, lean + side * 0.52, s * 0.68, depth + 1);
    }
  }

  branch(-0.28, 0.05, -0.04, 0.22, 0.42, 0);
  branch(0.02, 0.05, 0.07, -0.04, 0.55, 0);
  branch(0.3, 0.05, -0.02, -0.24, 0.4, 0);
  // 基座：珊瑚附着岩，棱面岩块压在三簇底下
  g.add(stone(0.34, 0.09, 0.22, mat(0x6e6252, 0.9), 0, 0.02, 0));
  return g;
}
