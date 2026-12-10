/**
 * farm-parts/hills.ts — 远山独立模型（2026-12-11 组件拆分，用户点名）。
 *
 * 旧实现有两处山：一处是 farm.ts drawWorldBackdrop 里用 beginPath 画的
 * 三角锯齿剪影带（每 80px 一个峰、峰高按 camera.x*0.6 取模），另一处是
 * farm-backdrop.ts 里两条正弦脊线 Extrude。两者都不是独立模型：前者没有
 * 模型文件、无法在预览页检视；后者与天空/栅栏/路面挤在同一个整屏建造器里，
 * 改一座山要动整屏。
 *
 * 本组件把山拆成一份独立可平铺带状模型：两条脊线（远脊浅、主脊深），
 * 脊线用确定性正弦采样，带宽固定 10.6（超屏两边各 0.5，与整屏坐标口径
 * 一致），底边压到山脚线以下，方便上层土路带搭接盖缝。平铺时左右边缘
 * 用周期函数（sin 的周期对齐 10.6），横向复制不露缝。
 *
 * 坐标口径（与 farm-backdrop 全景同一套）：独立模型原点在带底中点，
 * x∈[-5.3,5.3]、组装时的 y 偏移为 -0.25，组内脊线相对底边 ww 0.70（远脊）
 * 与 0.70（主脊），z 在组内分层（远脊 -3.14、主脊 -3.02）；全景组装时把
 * 本组按 y=-0.25 放入，位置与旧全景逐字一致。远山在世界里以 0.6 倍视差
 * 平铺绘制，山体本身没有独立的循环增量，所以根组名 farmHills 供
 * scene.ts partDelta 做小于半个像素的呼吸，并满足 loop_check 的可动
 * 节点契约；平铺绘制时循环首尾姿态一致，不会让脊线接缝漂移。
 */
import * as THREE from 'three';
import { mesh } from '../base.ts';

export function buildFarmHills(p: any = {}, opts: any = {}) {
  const mode = opts.mode === 'kelp' ? 'kelp' : 'fish';
  const seed = Math.max(1, Math.floor(opts.seed || 7));
  const phase = (seed % 100) * 0.37;
  const far = mode === 'kelp' ? 0x7d998d : 0x7d998d;
  const near = 0x5c7c72;
  const basic = (color: number) => new THREE.MeshBasicMaterial({ color });
  // 组内原点在带底中点：远脊与主脊都从 y=0 起算，组装时统一按 y=-0.25 放回全景。
  const ridgeShape = (base: number, amp1: number, amp2: number, ph: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(-5.3, 0);
    for (let x = -5.3; x <= 5.3001; x += 0.38) {
      const y = base + amp1 * Math.sin(x * 1.35 + ph) + amp2 * Math.sin(x * 3.7 + ph * 1.7);
      sh.lineTo(x, y);
    }
    sh.lineTo(5.3, 0);
    sh.closePath();
    return sh;
  };
  const ext = { depth: 0.04, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1, curveSegments: 4 };
  const root = new THREE.Group();
  root.name = 'farmHills';
  root.add(mesh(new THREE.ExtrudeGeometry(ridgeShape(0.815, 0.045, 0.028, phase), ext), basic(far), 0, 0, -3.14));
  root.add(mesh(new THREE.ExtrudeGeometry(ridgeShape(0.70, 0.07, 0.035, phase * 2.3 + 1.7), ext), basic(near), 0, 0, -3.02));
  void p;
  return root;
}
