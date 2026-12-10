/**
 * farm-backdrop.ts — 养鱼场全屏背景（fixedFrame 1280×720 整屏，halfW=4.8 / halfH=2.7）。
 *
 * 坐标口径：模型 x∈[-4.8,4.8]、y∈[-2.7,2.7]，屏幕像素与模型 y 的换算是
 *   y = 2.7 − 屏幕y×(5.4/720)，屏幕 x 换算是 x = −4.8 + 屏幕x×(9.6/1280)。
 * 全部满幅带都取宽 10.6（超屏两边各 0.5），上下带互相搭接，保证整屏无透明边。
 * 根组恒静止（scene 式 fixedFrame 的 poseAnim 根部不动），动效全在下列命名子组，
 * 建造器只建组并给基姿，基姿即 phase=0 的姿态（各增量在 phase=0 时为 0）：
 *   - farmSun      太阳整组（晕圈+核心同组，主 Agent 注册脉冲增量的节点）；
 *   - farmClouds   白云整组（单向轮播：同一屏图样按 tile 宽盖三份，poseAnim
 *     整组向左平移满一 tile 宽复位，见下方云场口径与 scene.ts 的 farmClouds）；
 *   - farmBirds    飞鸟整组（组内三只鸟，增量为整组平移/浮沉）；
 *   - farmCanopy0..farmCanopy4  五棵远景树的树冠组，原点在树冠中心偏下，增量为轻摆。
 * 集成时由主 Agent 在 poseAnim 的 partDelta 注册上述节点名，本文件只负责建组。
 *
 * 关键水平线（模型 y，括号内为对应屏幕 y）：
 *   - 天空带接缝：y=1.30（≈187）、y=0.52（≈291），三张大面 z=−4.0/−3.6/−3.2 分层；
 *   - 远山主脊：基线 y≈0.45（≈300），远脊基线 y≈0.565（≈285），z≈−3.14/−3.02；
 *   - 篱笆带：横杆 y=0.175（≈337）与 y=0.05（≈353），木桩顶 ≈0.26、底 ≈−0.04；
 *   - 草地起：y=−0.825（470）；
 *   - 路肩线：y=−1.155..−1.21（514..521），路面整带 y=−1.155..−2.245（514..659）；
 *   - 草地下沿深色过渡带：y=−2.50..−3.05（≈693 至屏底外）。
 * 色调对照 src/scripts/scenes/farm.ts 的 drawWorldBackdrop：天空取其四级空渐变的
 * 上三级蓝—青—暖雾色，山影取其低饱和蓝绿（略加深成不透明剪影），草地取 #6d8a52、
 * 土路取 #9a8a68，木栅栏与木牌共用同一套木色（见 fenceM 的 0x8a6a45）。
 *
 * opts.mode 为 'fish'|'kelp'，两种模式共用同一几何与同一次散布（种子消耗次序完全
 * 相同），只换调色板：fish 模式天色略蓝（天空前两级更蓝）、kelp 模式草地略绿
 * （草带三级绿色都往绿推），其余元素（山/栅栏/路/太阳/云/鸟/树）同色同位。
 * opts.seed 决定云/树/木桩/路短划的确定性散布，算法与 scene.ts 的 buildScene
 * 同款 LCG（1664525/1013904223），不用 Math.random。
 */
import * as THREE from 'three';
import { mat, mesh, blob, fin, FARM_CLOUD_TILE_W } from './base.ts';
import { buildFarmHills } from './farm-parts/hills.ts';
import { buildFarmFence } from './farm-parts/fence.ts';
import { buildFarmGround } from './farm-parts/ground.ts';

export function buildFarmBackdrop(p: any = {}, opts: any = {}) {
  const kelpMode = opts.mode === 'kelp';
  const seed = Math.max(1, Math.floor(opts.seed || 7));
  let state = seed >>> 0 || 7;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const g = new THREE.Group();

  // 天空以外的草地和道路配色已经移入 ground 独立模型；这里只保留全景自身的
  // 三级天空色。远山、栅栏和地面的数值分别由 hills、fence 与 ground 文件维护。
  const PAL = {
    skyTop: kelpMode ? 0x6aadc2 : 0x63a9db,
    skyMid: kelpMode ? 0xa2c9b0 : 0x94c2cc,
    skyLow: kelpMode ? 0xd9dfa4 : 0xcfdfb9,
  };

  // 背景平色带：用 MeshBasicMaterial 保 2D 对照色不被灯光染偏，几何仍是普通面片，
  // 与 scene.ts 的 backdropPlane 分层做法一致，只是省去逐带的光照差。
  const basic = (color: number) => new THREE.MeshBasicMaterial({ color });
  const flatBand = (w: number, h: number, color: number, x: number, y: number, z: number) => {
    const m = mesh(new THREE.PlaneGeometry(w, h), basic(color), x, y, z);
    m.name = 'farm-band';
    g.add(m);
    return m;
  };
  /* ---------- 天空：三张大 backdropPlane 分层（z=-4.0/-3.6/-3.2），带边互搭接 ----------
   * 上带从屏顶外（y≈3.05）起、压到 y≈1.0；中带顶边成第一道色阶缝（y=1.30）；
   * 低带顶边 y=0.52 贴在远山脊背后，缝基本被山脊盖住。低带下沿到 y=-1.0，
   * 负责填山脚（y≈-0.25）到草地起（y=-0.825）之间的暖雾空场（对应 2D 的 #c9b98a 段）。 */
  flatBand(10.6, 2.05, PAL.skyTop, 0, 2.02, -4.0);
  flatBand(10.6, 1.7, PAL.skyMid, 0, 0.45, -3.6);
  flatBand(10.6, 1.52, PAL.skyLow, 0, -0.24, -3.2);

  /* ---------- 太阳：暖黄圆+双层外晕，核心与晕圈同组 'farmSun' ----------
   * 组原点即太阳中心（屏幕约 1050×90 → 模型 (3.08, 2.03)），晕圈脉冲缩放整组时
   * 核心与晕同呼吸、不会错位；z 放在云层之后、山影之前（天空区不与山脊重叠）。 */
  const sun = new THREE.Group();
  sun.name = 'farmSun';
  sun.position.set(3.08, 2.03, -3.08);
  g.add(sun);
  const glowMat = (color: number, opacity: number) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity });
  sun.add(blob(0.54, 0.54, 0.03, glowMat(0xffd98a, 0.2), 0, 0, -0.02));
  sun.add(blob(0.37, 0.37, 0.03, glowMat(0xffe3a1, 0.35), 0, 0, 0));
  sun.add(blob(0.205, 0.205, 0.045, basic(0xffd95e), 0, 0, 0.01));
  sun.add(blob(0.11, 0.11, 0.03, basic(0xfff3c4), -0.03, 0.03, 0.03));

  /* ---------- 云：单向轮播的平铺云场（tile 宽 = 整屏宽 FARM_CLOUD_TILE_W） ----------
   * 一屏云图样先建成一份规格（5 团积云、每团三排球），再按 -tile/0/+tile 三个
   * 偏移整份盖章进 'farmClouds' 组；poseAnim 让整组在一轮内向左平移满一 tile 宽
   * （scene.ts 的 farmClouds，px=-tile·u），轮末图样与轮首一致所以循环无回跳，
   * 云从左缘出去时其下一份拷贝同时从右缘进来——这就是「一个方向轮播」，
   * 取代旧版整组左右摇摆（±0.09 单位）那种假晃动。跨 tile 边界的云（如 x=4.55
   * 那团）由相邻拷贝在另一侧露头，不用切分、天然无缝。
   * 每团积云三排叠球：底排冷灰白压出阴影面、中顶排纯白，峰略偏右（背风侧）；
   * 旧版一排等高扁椭球看上去像一串白药片，故改用高矮参差的圆球簇。
   * 种子只扰团心/体量/单球，抖动在盖章前定死、三份拷贝共用同一份规格。 */
  const clouds = new THREE.Group();
  clouds.name = 'farmClouds';
  g.add(clouds);
  const cloudTopM = mat(0xffffff, 0.95);
  const cloudShadeM = mat(0xd7e5ef, 0.95); // 近处底排：带蓝灰的阴影面
  const cloudFarM = mat(0xe9eff3, 0.97); // 远处整团：压淡融进雾色
  const cloudFarShadeM = mat(0xcfe0ea, 0.97);
  /* 单团球位规格（相对团心，单位=团体量 s）：[dx, dy, rx, ry, dz, 层]
   * 层 0=底排（阴影面材质）、1=中顶排（纯白）；dz 越大越靠相机。 */
  const PUFF_ROWS: Array<[number, number, number, number, number, number]> = [
    [-0.44, 0.0, 0.29, 0.2, -0.05, 0],
    [-0.15, 0.05, 0.34, 0.23, -0.02, 0],
    [0.17, 0.04, 0.32, 0.22, -0.03, 0],
    [0.44, 0.0, 0.26, 0.18, -0.06, 0],
    [-0.28, 0.16, 0.27, 0.21, 0.01, 1],
    [0.03, 0.2, 0.31, 0.24, 0.02, 1],
    [0.31, 0.14, 0.24, 0.19, 0, 1],
    [0.09, 0.33, 0.22, 0.18, 0.03, 1],
  ];
  const cloudDefs = [
    { x: -3.95, y: 1.96, s: 1.22, far: false }, // 左大团
    { x: -1.55, y: 1.5, s: 0.82, far: true }, // 左下远团（压低避大团）
    { x: 0.55, y: 2.1, s: 0.72, far: false }, // 中央高处小团
    { x: 2.35, y: 1.7, s: 1.02, far: true }, // 中偏右远团
    { x: 4.55, y: 1.92, s: 1.08, far: false }, // 横跨右缘（靠 -tile 拷贝从左缘露头）
  ];
  const tilePuffs: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number; layer: number; far: boolean }> = [];
  for (const def of cloudDefs) {
    const cx = def.x + (rnd() - 0.5) * 0.24;
    const cy = def.y + (rnd() - 0.5) * 0.1;
    const s = def.s * (0.92 + rnd() * 0.16);
    const zBase = def.far ? -3.0 : -2.9;
    for (const [dx, dy, rx, ry, dz, layer] of PUFF_ROWS) {
      tilePuffs.push({
        x: cx + (dx + (rnd() - 0.5) * 0.05) * s,
        y: cy + (dy + (rnd() - 0.5) * 0.04) * s,
        z: zBase + dz * s + (rnd() - 0.5) * 0.02,
        rx: rx * s * (0.9 + rnd() * 0.2),
        ry: ry * s * (0.9 + rnd() * 0.2),
        rz: 0.075 * s,
        layer,
        far: def.far,
      });
    }
  }
  for (const off of [-FARM_CLOUD_TILE_W, 0, FARM_CLOUD_TILE_W]) {
    for (const p of tilePuffs) {
      const m = p.layer === 0 ? (p.far ? cloudFarShadeM : cloudShadeM) : (p.far ? cloudFarM : cloudTopM);
      clouds.add(blob(p.rx, p.ry, p.rz, m, p.x + off, p.y, p.z));
    }
  }

  /* ---------- 飞鸟：三只小剪影收进 'farmBirds' 组 ----------
   * 每只鸟用两片 fin 小翼张成浅 V（翼尖上扬约 28°）加一枚扁球身，翅根被身盖住
   * 不露断口；鸟组在原点、每只鸟用绝对坐标的子组摆放，整组漂移时三只同行。 */
  const birds = new THREE.Group();
  birds.name = 'farmBirds';
  g.add(birds);
  const birdM = mat(0x37434e, 0.8);
  const birdAt = (x: number, y: number, z: number, s: number, tilt: number) => {
    const bg = new THREE.Group();
    bg.position.set(x, y, z);
    bg.rotation.z = tilt;
    birds.add(bg);
    bg.add(blob(0.05 * s, 0.022 * s, 0.014 * s, birdM, 0, 0, 0));
    const wingLen = 0.24 * s;
    for (const side of [-1, 1]) {
      const phi = 0.49; // 翼轴与水平线夹角：V 形上扬
      const dirX = side * Math.cos(phi);
      const dirY = Math.sin(phi);
      const rz = side > 0 ? phi - Math.PI / 2 : Math.PI / 2 - phi;
      bg.add(fin(0.05 * s, wingLen, 0.016 * s, birdM, dirX * wingLen * 0.42, dirY * wingLen * 0.42, 0, rz));
    }
  };
  birdAt(-2.55, 1.78, -2.88, 1.0, 0.06);
  birdAt(-2.0, 1.64, -2.88, 0.78, -0.04);
  birdAt(1.25, 2.1, -2.88, 0.9, 0.03);

  /* ---------- 远山独立模型组装 ----------
   * 远山已经拆到 farm-parts/hills.ts。全景只负责把该组件按原来的位置
   * 放回，所以单独修改山脊时不会再触碰天空、云、树木或路面。独立模型
   * 的原点位于带底中点，因此组装偏移为 y=-0.25。 */
  const hills = buildFarmHills(p, { mode: kelpMode ? 'kelp' : 'fish', seed });
  hills.position.set(0, -0.25, 0);
  g.add(hills);

  /* ---------- 栅栏独立模型组装 ----------
   * 栅栏已经拆到 farm-parts/fence.ts。全景把独立带平移到原来的全景
   * 位置，独立模型的原点位于带底中点，所以组装偏移为 y=-0.04。 */
  const fence = buildFarmFence(p, { seed });
  fence.position.set(0, -0.04, 0);
  g.add(fence);

  /* ---------- 远景树木：只在左右两端与右中远景放 5 棵 ----------
   * 正中央（入口木牌与水箱/土床叠画区）不放树，近景也不加草丛道具留给 world 层；
   * 树干自草地线下（y=-0.98）起、被草带（z=-2.55 在树干 z≈-2.86 之前）压住脚，
   * 看起来落在草地上沿；树冠五团扁球包进 farmCanopyN 组（N=0..4，按 treeDefs 顺序），
   * 组原点取树冠中心偏下（冠心 −0.07·s），绕原点轻摆时冠脚不脱离枝杈。
   * 尺寸/位置种子扰动都压在小幅内，两端大树冠顶约 y≈0.65（屏幕 273），
   * 从山脊上探入天空、低带雾场，成立体剪影的最高一层。 */
  const trunkM = mat(0x5d4630, 0.85);
  const treeDefs = [
    { x: -4.32, s: 1.02, c: 0x4f7350, cd: 0x40613f },
    { x: -3.8, s: 0.78, c: 0x557a52, cd: 0x46684a },
    { x: 2.88, s: 0.66, c: 0x61825c, cd: 0x52704c },
    { x: 3.84, s: 0.8, c: 0x557a52, cd: 0x46684a },
    { x: 4.34, s: 1.02, c: 0x4f7350, cd: 0x40613f },
  ];
  treeDefs.forEach((def, idx) => {
    const tx = def.x + (rnd() - 0.5) * 0.12;
    const s = def.s * (0.94 + rnd() * 0.12);
    const z = -2.86 + (rnd() - 0.5) * 0.08;
    const canopyCY = -0.825 + 1.16 * s;
    const baseY = -0.98;
    const trunkTop = canopyCY - 0.04 * s;
    const trunkH = trunkTop - baseY;
    const trunk = mesh(new THREE.CylinderGeometry(0.032 * s, 0.058 * s, trunkH, 8), trunkM, tx, baseY + trunkH / 2, z);
    trunk.rotation.z = (rnd() - 0.5) * 0.04;
    g.add(trunk);
    for (const side of [-1, 1]) {
      const bl = 0.34 * s;
      const br = mesh(new THREE.CylinderGeometry(0.016 * s, 0.028 * s, bl, 7), trunkM, tx + side * 0.11 * s, trunkTop + 0.06 * s, z + side * 0.01);
      br.rotation.z = -side * 0.62;
      g.add(br);
    }
    const cg = new THREE.Group();
    cg.name = 'farmCanopy' + idx;
    cg.position.set(tx, canopyCY - 0.07 * s, z + 0.03);
    g.add(cg);
    const cm = mat(def.c, 0.9);
    cg.add(blob(0.37 * s, 0.3 * s, 0.11 * s, cm, 0, 0.06 * s, 0));
    cg.add(blob(0.25 * s, 0.21 * s, 0.09 * s, cm, -0.26 * s, -0.02 * s, -0.01));
    cg.add(blob(0.25 * s, 0.21 * s, 0.09 * s, cm, 0.26 * s, -0.03 * s, 0.01));
    cg.add(blob(0.22 * s, 0.18 * s, 0.08 * s, cm, 0.02 * s, 0.26 * s, -0.015));
    cg.add(blob(0.28 * s, 0.16 * s, 0.09 * s, mat(def.cd, 0.95), 0, -0.14 * s, 0.02));
  });

  /* ---------- 路面草坪独立模型组装 ----------
   * 草带和土路已经拆到 farm-parts/ground.ts。全景只负责把独立带按
   * y=-3.05 放回原来的位置，因此草带顶缘仍在全景 y=-0.825，修改路面
   * 纹理时不需要再触碰天空或树木。 */
  const ground = buildFarmGround(p, { mode: kelpMode ? 'kelp' : 'fish', seed });
  ground.position.set(0, -3.05, 0);
  g.add(ground);

  return g;
}
