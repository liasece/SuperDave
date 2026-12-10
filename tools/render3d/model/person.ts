/**
 * person.ts — 站立正面角色（戴夫立绘/厨师/顾客/NPC 共用骨架，2026-12-11 用共享
 * 档案层 character.ts 重写）。此前本文件自带一套写死坐标（髋 ±0.11、肩 ±0.27、
 * 头中心 0.62）与五档面部参数，十一个正面人物共用同一具身体只换颜色；现在体型
 * 与脸型全部来自 CharacterProfile（resolveProfile 解析 palette/opts 覆盖），本文件
 * 只负责骨架搭建与服装层：腿段按 legScale 从地面反推髋高（鞋底 y≈-0.90），肩点、
 * 躯干中心与头中心由档案数值逐段推导，头部交 buildHeadGroup、躯干胶囊交
 * buildTorso、手交 buildHand，五官与表情档位不再在本文件保留（已在 character.ts）。
 *
 * 动画契约：肩组名 armL/armR（原点在肩点、初始旋转为零，姿态烘进组内几何，
 * poseAnim 会覆盖 rotation.z）、躯干胶囊网格名 torso（poseAnim 靠它做呼吸缩放）、
 * 头组名 head（原点在头中心、加入根组，姿态层按 head 名驱动微动，组基姿不变）、
 * 双腿各成 legL/legR 组（原点在对应髋点、初始旋转为零，stand 段时腿零增量保持
 * 基姿，walk 段时姿态层绕髋做前后迈腿；长袍罩住双腿时靠姿态层小幅度避免穿出裙面）。
 *
 * opts：profile（档案名）、face、hairStyle、facialHair（none/goatee/beardShort/
 * beardLong）、hat（cap/straw/chefTall/chefLow）、apron（bool 或颜色）、apronColor、
 * neckerchief、tie、cane、sunglasses、glasses、outfit（top 默认/openShirt/chef/robe）、
 * legs（pants 默认/shorts/skin）、shoeColor。旧 opts.beard=true 映射 beardShort、
 * longHair=true 映射 long、hat=true 映射 chefLow、hairStyle='cap' 映射棒球帽。
 * palette 键 cloth/cloth2/skin/hair/hat/neckerchief 不变，新增可选 shoe/apron/tie。
 *
 * 2026-12-11 全面审计整改：可布拉在未传 hat 时默认白海员帽（深蓝帽檐，
 * 白发由 character.ts 在 cap 下保留）、达飞在未传 pack/backpack 时默认
 * 背部小背包（静态组 pack）、催债人在未显式 cane:false 时默认手杖；
 * 三项均为 profile 驱动默认，显式 opts 优先，smith/elder 等无影响。
 */
import * as THREE from 'three';
import { mat, mesh, blob, fin, taperedTube, limbSegment } from './base.ts';
import {
  resolveProfile, buildHeadGroup, buildTorso, buildHand,
  darkenHex, lightenHex, luminanceOf, lerp3, taperedArc,
} from './character.ts';

export function buildPerson(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();

  /* ---------- opts 兼容：旧形态先映射到新键，再统一解析档案 ----------
   * beard/longHair/hat=true 是旧 MANIFEST 的写法，parent 更新清单后不再出现，
   * 但映射保留在入口一处，避免每个旧调用点都要改。resolveProfile 内部已处理
   * opts.face/facialHair/hairStyle/body 与 palette.skin/hair 覆盖，所以这里只需
   * 把派生键补齐给它。 */
  const effOpts: any = { ...opts };
  if (!effOpts.facialHair && opts.beard) {
    effOpts.facialHair = typeof opts.beard === 'string' ? opts.beard : 'beardShort';
  }
  if (!effOpts.hairStyle && opts.longHair) effOpts.hairStyle = 'long';
  const profile = resolveProfile(p, effOpts, 'dave');

  const outfit = ['top', 'openShirt', 'chef', 'robe'].includes(opts.outfit) ? opts.outfit : 'top';
  const legMode = ['pants', 'shorts', 'skin'].includes(opts.legs) ? opts.legs : 'pants';

  /* 帽子解析：显式 hat 优先；chef 套装缺省低厨师帽（班乔的高帽由清单显式传
   * chefTall）；旧 hairStyle='cap' 与档案 customer_c 的 cap 发型都读作棒球帽，
   * 因为 character.ts 的 cap 是帽型而非发盖样式，壳会被 hat='cap' 抑制。 */
  let hat: string | undefined;
  if (typeof opts.hat === 'string' && opts.hat !== 'none') hat = opts.hat;
  else if (opts.hat === true) hat = 'chefLow';
  else if (opts.hat === 'chef') hat = 'chefLow';
  if (!hat && outfit === 'chef') hat = 'chefLow';
  if (!hat && profile.hairStyle === 'cap') hat = 'cap';
  /* 2026-12-11 审计：可布拉未传 hat 时默认白海员帽（深蓝帽檐在头组装后按帽檐网格改色），
   * 白发为第一标志、帽为第二标志；显式 hat（含 'none'/false/true/字符串）不进此分支，
   * 只有 opts.hat === undefined（清单未写该键）才算未传。 */
  const koburaDefaultCap = opts.profile === 'kobura' && opts.hat === undefined;
  if (!hat && koburaDefaultCap) hat = 'cap';

  /* ---------- 材质与配色（palette 优先于 opts 颜色键，与档案层约定一致） ---------- */
  const clothHex = p.cloth
    ?? (outfit === 'chef' ? 0xf7f3e8 : outfit === 'robe' ? 0x7d6b8a : outfit === 'openShirt' ? 0xa8d8ea : 0x7fb3d5);
  const cloth2Hex = p.cloth2 ?? p.cloth ?? clothHex;
  const skinM = mat(profile.skin, 0.6);
  const hairM = mat(profile.hair, 0.75);
  const clothM = mat(clothHex, 0.7);
  const cloth2M = mat(cloth2Hex, 0.7);
  const seamM = mat(darkenHex(clothHex, 0.72), 0.75);
  const shoeHex = p.shoe ?? opts.shoeColor ?? 0x2a2f38;
  const shoeM = mat(shoeHex, 0.6);

  /* ---------- 骨架：从地面逐段向上推导（总高约 1.8，头身比已含在档案 headH） ----------
   * 鞋底 -0.90、踝关节落在鞋口内（y≈-0.78），大腿/小腿各 0.30*legScale，髋高由此
   * 反推；躯干中心按 hipY+torsoLen/2+0.06 放，肩点在躯干上盖中心略下；头中心取
   * 躯干顶再上抬 0.05*headH——这样下巴与嘴始终在胸盖前表面之外（若按字面
   * hipY+0.72 定头中心，torsoR 大的档案如 Duff 头会被自己的躯干盖吞掉半张脸），
   * 且头中心随 legScale/torsoLen/torsoR/headH 四项共同变化，每人高度都不同。 */
  const ankleY = -0.78;
  const thighLen = 0.30 * profile.legScale;
  const shinLen = 0.30 * profile.legScale;
  const kneeY = ankleY + shinLen;
  const hipY = kneeY + thighLen;
  const torsoCenterY = hipY + profile.torsoLen / 2 + 0.06;
  const capCenterY = torsoCenterY + profile.torsoLen / 2;
  const torsoTopY = capCenterY + profile.torsoR;
  const shoulderY = capCenterY - profile.torsoR * 0.15;
  const headCenterY = torsoTopY + 0.05 * profile.headH;
  const headBottomY = headCenterY - 0.235 * profile.headH;
  const collarY = torsoTopY - profile.torsoR * 0.38;

  /** 躯干胶囊在高 y 处的水平半径（未缩放）；领环与下摆环共用。 */
  const torsoRadiusAt = (y: number): number => {
    const ay = Math.abs(y - torsoCenterY);
    if (ay <= profile.torsoLen / 2) return profile.torsoR;
    const t = ay - profile.torsoLen / 2;
    return Math.sqrt(Math.max(0.0004, profile.torsoR * profile.torsoR - t * t));
  };
  /** 腹前凸出表面（与 character.ts buildTorso 的胶囊顶点变形同公式同参数，禁止两处各算一份）：
   * buildTorso 现在只建一件胶囊并把凸出逐顶点推在表面上，不再叠椭球（叠加必有接缝圈，
   * 2026-12-11 正面截图实测）。此处的 bellyFrontZ 按同一高斯包络复刻凸出量：
   * 竖向宽度 torsoLen*0.62+torsoR*0.7、中心 -bellyDrop、朝向份量 facing^1.35。
   * 胶囊截面在高 y 处半径为 torsoRadiusAt(y)，顶点在 (x, z) 处推出 belly*band*facing^1.35，
   * 正面深度 = 胶囊表面深度 + 该推出量（近似到装饰贴件可接受，贴件再外加 0.004~0.016 偏置）。 */
  const bellyWidth = profile.torsoLen * 0.62 + profile.torsoR * 0.7;
  const bellyFrontZ = (x: number, y: number): number => {
    if (profile.belly <= 0.005) return -Infinity;
    const rh = torsoRadiusAt(y);
    const ex = rh * profile.torsoW;
    const ez = rh * profile.torsoD;
    const t = THREE.MathUtils.clamp(Math.abs(x) / Math.max(0.001, ex), 0, 1);
    const facing = Math.sqrt(Math.max(0, 1 - t * t));
    const dy = (y - torsoCenterY + profile.bellyDrop) / bellyWidth;
    const band = Math.exp(-dy * dy);
    const push = profile.belly * band * Math.pow(facing, 1.35);
    return ez * facing + push;
  };
  /** 躯干正面（+Z）在 (x,y) 处的前表面深度，装饰件贴面共用。 */
  const frontZ = (x: number, y: number): number => {
    const rh = torsoRadiusAt(y);
    const ex = rh * profile.torsoW;
    const t = THREE.MathUtils.clamp(Math.abs(x) / Math.max(0.001, ex), 0, 1);
    const torsoZ = rh * profile.torsoD * Math.sqrt(Math.max(0, 1 - t * t));
    return Math.max(torsoZ, bellyFrontZ(x, y));
  };

  /* ---------- 腿与鞋：每侧 legL/legR 组原点在髋点，组内几何全部相对髋 ----------
   * 姿态层按 legL/legR 名做绕髋前后摆动迈腿；stand 段腿组零增量，组内几何的
   * 世界落点与旧根组直摆完全一致（组平移只把髋点原点化，不改任何落点数值）。 */
  const pantsM = cloth2M;
  for (const s of [-1, 1]) {
    const legGroup = new THREE.Group();
    legGroup.name = s < 0 ? 'legL' : 'legR';
    legGroup.position.set(s * profile.hipX, hipY, 0);
    const hipPt: number[] = [0, 0, 0];
    const kneePt: number[] = [0, kneeY - hipY, 0.008];
    const anklePt: number[] = [0, ankleY - hipY, 0.008];
    if (legMode === 'shorts') {
      // 短裤：大腿上段裤色、下段与小腿裸肤，交界在腿长 45% 处（裤脚口）
      const midPt = lerp3(hipPt, kneePt, 0.45);
      legGroup.add(limbSegment(hipPt, midPt, profile.thighR, pantsM));
      legGroup.add(limbSegment(midPt, kneePt, profile.thighR * 0.94, skinM));
      legGroup.add(blob(profile.thighR * 0.88, profile.thighR * 0.88, profile.thighR * 0.88, skinM, kneePt[0], kneePt[1], kneePt[2]));
      legGroup.add(limbSegment(kneePt, anklePt, profile.calfR, skinM));
    } else if (legMode === 'skin') {
      legGroup.add(limbSegment(hipPt, kneePt, profile.thighR, skinM));
      legGroup.add(blob(profile.thighR * 0.92, profile.thighR * 0.92, profile.thighR * 0.92, skinM, kneePt[0], kneePt[1], kneePt[2]));
      legGroup.add(limbSegment(kneePt, anklePt, profile.calfR, skinM));
    } else {
      legGroup.add(limbSegment(hipPt, kneePt, profile.thighR, pantsM));
      legGroup.add(blob(profile.thighR * 0.92, profile.thighR * 0.92, profile.thighR * 0.92, pantsM, kneePt[0], kneePt[1], kneePt[2]));
      legGroup.add(limbSegment(kneePt, anklePt, profile.calfR, pantsM));
      // 裤脚环：踝上收口一圈深色环，正面读出裤腿下缘而不是小腿截断
      const hemPt = lerp3(kneePt, anklePt, 0.86);
      const hemGeo = new THREE.TorusGeometry(profile.calfR * 1.04, 0.015, 8, 20);
      hemGeo.rotateX(Math.PI / 2);
      legGroup.add(mesh(hemGeo, mat(darkenHex(cloth2Hex, 0.7), 0.7), hemPt[0], hemPt[1], hemPt[2]));
    }
    /* 鞋：保留旧 Extrude 俯视轮廓转平的做法（轮廓 +Y→+Z 鞋头朝相机、拉伸方向
     * 转竖直成鞋身厚度），尺寸按 hipX 放大（鞋长约 0.19），鞋底落在 y≈-0.90。
     * 鞋底复用鞋面几何压扁放宽的深色薄片，轮廓同形只露一条底边。
     * 鞋/鞋底/系带都挂在 legGroup 下，坐标改为相对髋（x 恒 0，y 减去 hipY），
     * 加组平移后世界落点与改前逐字一致。 */
    const k = THREE.MathUtils.clamp(profile.hipX / 0.11, 0.85, 1.18);
    const shoeShape = new THREE.Shape();
    shoeShape.moveTo(0, 0.09);
    shoeShape.quadraticCurveTo(-0.055, 0.06, -0.06, -0.02);
    shoeShape.quadraticCurveTo(-0.06, -0.08, -0.02, -0.09);
    shoeShape.lineTo(0.02, -0.09);
    shoeShape.quadraticCurveTo(0.06, -0.08, 0.06, -0.02);
    shoeShape.quadraticCurveTo(0.055, 0.06, 0, 0.09);
    const shoeGeo = new THREE.ExtrudeGeometry(shoeShape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 1, curveSegments: 10 });
    shoeGeo.rotateX(-Math.PI / 2);
    shoeGeo.scale(k, 1, k);
    legGroup.add(mesh(shoeGeo, shoeM, 0, -0.882 - hipY, 0.01));
    const sole = mesh(shoeGeo, mat(darkenHex(shoeHex, 0.55), 0.7), 0, -0.896 - hipY, 0.01);
    sole.scale.set(1.04, 0.3, 1.04);
    legGroup.add(sole);
    // 系带：鞋面前部顶面两道浅色横条，与深色鞋面拉开对比
    for (const [lz, lw] of [[0.045, 0.075], [0.075, 0.062]]) {
      legGroup.add(mesh(new THREE.BoxGeometry(lw * k, 0.016, 0.026), mat(0xd8d3c8, 0.7), 0, -0.77 - hipY, 0.01 + lz * k));
    }
    g.add(legGroup);
  }
  // 骨盆/裤腰：填住双腿与躯干下盖之间的胯缝，半径随档案胯宽与腿粗
  g.add(blob(
    profile.hipX + profile.thighR * 0.75, profile.thighR * 1.15, profile.torsoR * profile.torsoD * 0.85,
    cloth2M, 0, hipY - profile.thighR * 0.25, 0,
  ));

  /* ---------- 躯干：buildTorso 单件胶囊（肚子已在顶点变形内），子网格命名 torso 供呼吸缩放 ---------- */
  const torsoGroup = buildTorso(profile, clothM, clothM, 'front');
  torsoGroup.position.set(0, torsoCenterY, 0);
  torsoGroup.children[0].name = 'torso'; // buildTorso 的第一个子件即躯干胶囊网格
  g.add(torsoGroup);

  /* ---------- 达飞小背包（2026-12-11 审计第二标志）：profile==='duff' 且未传
   * pack/backpack 附件开关时，在 torsoGroup 后侧挂静态小背包。pack 组名纯静态，
   * 不进 poseAnim；坐标相对 torsoGroup 原点（torsoCenterY），背表面用
   * torsoRadiusAt/frontZ 反推，与其它贴件同一口径；包色取 palette.pack 或
   * 数字型 opts.pack/backpack，缺省橄榄绿。 */
  const duffPackOff = opts.pack === false || opts.pack === 'none' || opts.backpack === false || opts.backpack === 'none';
  if (opts.profile === 'duff' && !duffPackOff) {
    const packHex = p.pack ?? (typeof opts.pack === 'number' ? opts.pack : undefined)
      ?? (typeof opts.backpack === 'number' ? opts.backpack : undefined) ?? 0x67784a;
    const packM = mat(packHex, 0.75);
    const packDarkM = mat(darkenHex(packHex, 0.72), 0.8);
    const pack = new THREE.Group();
    pack.name = 'pack';
    const packCenterZ = -(profile.torsoR * profile.torsoD + 0.055);
    const packW = 0.32, packH = 0.34, packD = 0.15;
    // 包身：主体盒贴背，顶盖半圆柱补圆角（下半截埋进盒内，只露上沿弧面）
    pack.add(mesh(new THREE.BoxGeometry(packW, packH, packD), packM, 0, 0, packCenterZ));
    const lid = mesh(new THREE.CylinderGeometry(packD / 2 + 0.005, packD / 2 + 0.005, packW + 0.02, 20), packDarkM, 0, packH / 2, packCenterZ);
    lid.rotation.z = Math.PI / 2;
    pack.add(lid);
    // 背面外袋与两条竖压条（朝后一面，从侧后读出包体不是一块贴片）
    pack.add(mesh(new THREE.BoxGeometry(0.19, 0.15, 0.035), packDarkM, 0, -0.04, packCenterZ - packD / 2 - 0.014));
    for (const s of [-1, 1]) {
      pack.add(mesh(new THREE.BoxGeometry(0.03, 0.3, 0.016), packDarkM, s * 0.095, 0, packCenterZ - packD / 2 - 0.004));
    }
    // 肩带：固定 x 两侧各一条贴身分段带，自包顶后侧向上越过肩盖弧再沿腹前垂到腰线，
    // 段点全部落在 torsoRadiusAt/frontZ 表面上外加 0.012 偏置，段间短盒拼成连续带身
    const backSurfZ = (x: number, yWorld: number): number => {
      const rh = torsoRadiusAt(yWorld);
      const t = THREE.MathUtils.clamp(Math.abs(x) / Math.max(0.001, rh * profile.torsoW), 0, 1);
      return rh * profile.torsoD * Math.sqrt(Math.max(0, 1 - t * t));
    };
    for (const s of [-1, 1]) {
      const sx = s * profile.torsoR * profile.torsoW * 0.44;
      const kx = Math.min(0.9, Math.abs(sx) / Math.max(0.001, profile.torsoR * profile.torsoW));
      const capR = profile.torsoR * Math.sqrt(Math.max(0.05, 1 - kx * kx));
      const capY = profile.torsoLen / 2;
      const pts: number[][] = [[sx, 0.16, -backSurfZ(sx, torsoCenterY + 0.16) - 0.012]];
      for (const deg of [160, 140, 120, 100, 80, 60, 40, 20]) {
        const a = (deg * Math.PI) / 180;
        pts.push([sx, capY + capR * Math.sin(a) * 1.05, capR * profile.torsoD * Math.cos(a) * 1.05]);
      }
      for (const yr of [0.2, 0.02, -0.16]) pts.push([sx, yr, frontZ(sx, torsoCenterY + yr) + 0.012]);
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i], p1 = pts[i + 1];
        const dy = p1[1] - p0[1], dz = p1[2] - p0[2];
        const seg = mesh(new THREE.BoxGeometry(0.055, Math.hypot(dy, dz) + 0.025, 0.02), packDarkM, sx, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2);
        seg.rotation.x = Math.atan2(dz, dy);
        pack.add(seg);
      }
    }
    torsoGroup.add(pack);
  }

  // 肩头三角肌：半径按上臂粗细放大，让肩宽剪影直接读出档案差异（宽肩胖子 vs 窄肩瘦子）
  const deltR = profile.upperArmR * 1.35;
  for (const s of [-1, 1]) {
    g.add(blob(deltR, deltR * 1.18, deltR, clothM, s * profile.shoulderX, shoulderY, 0));
  }

  /* ---------- 领口与下摆环（随躯干椭圆缩放，贴上盖弧面） ---------- */
  if (outfit !== 'robe') {
    const collarGeo = new THREE.TorusGeometry(torsoRadiusAt(collarY) * 1.01, 0.02, 10, 36);
    collarGeo.rotateX(Math.PI / 2);
    const collar = mesh(collarGeo, mat(lightenHex(clothHex, 0.3), 0.7), 0, collarY, 0);
    collar.scale.set(profile.torsoW, 1.25, profile.torsoD);
    g.add(collar);
  } else {
    // 长袍领口：一圈深色压边环收住颈口，不用上衣立领
    const collarGeo = new THREE.TorusGeometry(torsoRadiusAt(collarY) * 0.94, 0.018, 10, 36);
    collarGeo.rotateX(Math.PI / 2);
    const collar = mesh(collarGeo, mat(darkenHex(clothHex, 0.7), 0.7), 0, collarY, 0);
    collar.scale.set(profile.torsoW, 1.25, profile.torsoD);
    g.add(collar);
  }
  if (outfit !== 'robe') {
    // 下摆线：一根沿 frontZ 表面横走的细管弧线（不是整圈圆环）。
    // 旧整圈环只按胶囊截面缩放，腹前被肚子件吞掉、只在腰侧露出一条悬空白带
    // （2026-12-11 复渲截图实测）；改贴表面走弧线后，前弧始终压在衣面上，
    // 背弧绕到后背看不见，不影响正面读法。
    const hemY = torsoCenterY - profile.torsoLen / 2 + 0.03;
    const hemPts: number[][] = [];
    const hemRx = profile.torsoR * profile.torsoW * 1.01;
    for (let k = 0; k <= 8; k++) {
      const a = -Math.PI / 2 + (k / 8) * Math.PI; // -90°(左腰) → 0°(正前) → +90°(右腰)，只画前面半弧
      const hx = Math.sin(a) * hemRx;
      hemPts.push([hx, hemY, frontZ(hx, hemY) + 0.004]);
    }
    g.add(taperedTube(hemPts, (t) => 0.010 + 0.004 * Math.sin(Math.PI * t), seamM, 24, 8));
  }

  /* ---------- 服装分化：只靠改变轮廓的手段（正面的门襟/口袋/缝线仍保留，
   * 但位置全部由 torsoRadiusAt/frontZ 按档案推导，不再写死旧坐标） ---------- */
  const btnM = mat(luminanceOf(clothHex) > 0.45 ? darkenHex(clothHex, 0.45) : lightenHex(clothHex, 0.5), 0.55);
  const showTie = opts.tie === true || typeof opts.tie === 'number' || p.tie != null;
  if (outfit === 'top') {
    if (!showTie) {
      // 门襟 + 两枚中扣（戴领带时扣子会被领带盖住，跳过省得叠层穿模）
      const placketH = profile.torsoLen * 0.92;
      g.add(mesh(new THREE.BoxGeometry(0.055, placketH, 0.03), seamM, 0, torsoCenterY + 0.01, frontZ(0, torsoCenterY) + 0.002));
      for (const dy of [profile.torsoLen * 0.22, -profile.torsoLen * 0.22]) {
        const by = torsoCenterY + dy;
        g.add(blob(0.017, 0.017, 0.012, btnM, 0, by, frontZ(0, by) + 0.008));
      }
    }
    // 胸袋：门襟侧一块浅色方袋 + 袋口深条，块面对比撑起正面
    const pocketX = profile.torsoR * profile.torsoW * 0.5;
    const pocketY = torsoCenterY + profile.torsoLen * 0.2;
    const pocket = mesh(new THREE.BoxGeometry(0.095, 0.11, 0.02), mat(lightenHex(clothHex, 0.22), 0.7), pocketX, pocketY, frontZ(pocketX, pocketY) - 0.004);
    pocket.rotation.x = -0.1;
    g.add(pocket);
    g.add(mesh(new THREE.BoxGeometry(0.1, 0.022, 0.024), seamM, pocketX, pocketY + 0.058, frontZ(pocketX, pocketY + 0.058) - 0.002));
  }
  if (outfit === 'top' || outfit === 'openShirt') {
    // 肩缝：自领口沿肩弧滑到袖窿顶的斜缝细管，点位沿躯干椭圆表面走，把躯干与袖管接合线读出来
    for (const s of [-1, 1]) {
      const pts: number[][] = [];
      const fr = [0.36, 0.56, 0.78, 0.96];
      for (let i = 0; i < fr.length; i++) {
        const fx = s * profile.torsoR * profile.torsoW * fr[i] * 0.92;
        const fy = collarY - 0.01 - (collarY - shoulderY - 0.01) * (i / (fr.length - 1));
        pts.push([fx, fy, frontZ(fx, fy) - 0.006]);
      }
      g.add(taperedArc(pts, 0.010, seamM, 18, 8));
    }
  }
  if (outfit === 'openShirt') {
    // 戴夫头像：浅蓝衬衫敞开——胸前皮肤 V 口（扁锥倒指，朝 +Z 贴前胸）+ 两片翻领扁盒，
    // 不加门襟扣子，因为敞开的轮廓本身就是识别点；V 口上宽下尖的锥面从领口垂到胸中。
    const vY = collarY - 0.13;
    const vFin = fin(0.17, 0.27, 0.055, skinM, 0, vY, frontZ(0, vY + 0.06) - 0.012, Math.PI);
    vFin.rotation.x = -0.14;
    g.add(vFin);
    for (const s of [-1, 1]) {
      const lapelX = s * profile.torsoR * profile.torsoW * 0.36;
      const lapelY = collarY - 0.09;
      const lapel = mesh(new THREE.BoxGeometry(0.075, 0.17, 0.014), mat(lightenHex(clothHex, 0.18), 0.7), lapelX, lapelY, frontZ(lapelX, lapelY) + 0.004);
      lapel.rotation.z = s * -0.45;
      lapel.rotation.x = -0.12;
      g.add(lapel);
    }
  }
  if (outfit === 'chef') {
    // 厨师上衣：双排扣点（两侧两列小球）+ 中央交叠缝；白色上衣用深扣保对比。
    // 红三角巾与低厨师帽分别走下方 neckerchief 件与 hat=chefLow（班乔的高帽由清单传 chefTall）。
    const seamBoxY = torsoCenterY + 0.01;
    g.add(mesh(new THREE.BoxGeometry(0.02, profile.torsoLen * 0.8, 0.02), seamM, 0, seamBoxY, frontZ(0, seamBoxY) - 0.004));
    const btnX = profile.torsoR * 0.24;
    for (const dyF of [0.3, 0.08, -0.16]) {
      const by = torsoCenterY + profile.torsoLen * dyF;
      for (const s of [-1, 1]) {
        g.add(blob(0.015, 0.015, 0.011, btnM, s * btnX, by, frontZ(s * btnX, by) + 0.004));
      }
    }
  }
  if (outfit === 'robe') {
    // 长老紫长袍：躯干下方加一截收尖圆锥长裙罩住双腿到鞋面，只露鞋尖；
    // 胸前一道深色纵向开襟条读出长袍门面，下摆环收口。
    const skirtTopY = torsoCenterY + 0.02;
    const skirtBotY = -0.74;
    const skirtH = skirtTopY - skirtBotY;
    const rTop = profile.torsoR * 1.0;
    const rBot = profile.torsoR * 1.45;
    const skirt = mesh(new THREE.CylinderGeometry(rTop, rBot, skirtH, 28), clothM, 0, (skirtTopY + skirtBotY) / 2, 0);
    skirt.scale.set(profile.torsoW, 1, profile.torsoD * 1.05);
    g.add(skirt);
    const skirtHemY = skirtBotY + 0.035;
    const rHem = rTop + (rBot - rTop) * ((skirtTopY - skirtHemY) / skirtH);
    const skirtHemGeo = new THREE.TorusGeometry(rHem * 1.01, 0.016, 8, 36);
    skirtHemGeo.rotateX(Math.PI / 2);
    const skirtHem = mesh(skirtHemGeo, seamM, 0, skirtHemY, 0);
    skirtHem.scale.set(profile.torsoW, 1.2, profile.torsoD * 1.05);
    g.add(skirtHem);
    const robeLineY = torsoCenterY + profile.torsoLen * 0.12;
    g.add(mesh(new THREE.BoxGeometry(0.045, profile.torsoLen * 0.68, 0.024), seamM, 0, robeLineY, frontZ(0, robeLineY) + 0.002));
  }

  /* ---------- 红三角巾（厨师）：颈前扁锥 + 结球 + 两端垂翼 ----------
   * chef 套装缺省带上（清单可传 neckerchief=false 关掉）；颜色走 palette.neckerchief
   * 或 opts.neckerchief 数字色，缺省原作红。 */
  const showNeckerchief = opts.neckerchief === true || typeof opts.neckerchief === 'number'
    || (outfit === 'chef' && opts.neckerchief !== false && opts.neckerchief !== 'none');
  if (showNeckerchief) {
    const neckHex = p.neckerchief ?? (typeof opts.neckerchief === 'number' ? opts.neckerchief : undefined) ?? 0xc0392b;
    const neckM = mat(neckHex, 0.7);
    const knotY = collarY - 0.03;
    g.add(blob(0.045, 0.04, 0.03, neckM, 0, knotY, frontZ(0, knotY) + 0.014));
    const triY = knotY - 0.105;
    const tri = fin(0.14, 0.17, 0.05, neckM, 0, triY, frontZ(0, triY) + 0.004, Math.PI);
    tri.rotation.x = -0.1;
    g.add(tri);
    for (const s of [-1, 1]) {
      const wingY = knotY - 0.09;
      const wingX = s * 0.055;
      const wing = mesh(new THREE.BoxGeometry(0.055, 0.17, 0.018), neckM, wingX, wingY, frontZ(wingX, wingY) + 0.006);
      wing.rotation.z = s * -0.42;
      wing.rotation.x = -0.1;
      g.add(wing);
    }
  }

  /* ---------- 领带（催债人）：胸前细长扁盒 + 结，深色西装上靠红色提亮 ---------- */
  if (showTie) {
    const tieHex = p.tie ?? (typeof opts.tie === 'number' ? opts.tie : undefined) ?? opts.tieColor ?? 0x6e2733;
    const tieM = mat(tieHex, 0.6);
    const knotY = collarY - 0.025;
    const knot = mesh(new THREE.BoxGeometry(0.052, 0.062, 0.026), tieM, 0, knotY, frontZ(0, knotY) + 0.012);
    knot.rotation.x = -0.12;
    g.add(knot);
    const bladeY = knotY - 0.19;
    const blade = mesh(new THREE.BoxGeometry(0.06, 0.3, 0.016), tieM, 0, bladeY, frontZ(0, bladeY) + 0.006);
    blade.rotation.x = -0.06;
    g.add(blade);
    const tipY = bladeY - 0.17;
    g.add(fin(0.06, 0.08, 0.03, tieM, 0, tipY, frontZ(0, tipY) + 0.004, Math.PI));
  }

  /* ---------- 前端围裙：扁盒面板贴腹前 + 腰带环 + 颈带 + 前袋 ----------
   * 颜色 palette.apron > opts.apron 数字色 > opts.apronColor > 皮棕（铁匠）；
   * 艾拉的深红布围裙由清单传 palette.apron。面板宽 = torsoR*torsoW*1.5、高 0.42。 */
  const showApron = opts.apron === true || typeof opts.apron === 'number' || opts.apronColor != null
    || (p.apron != null && opts.apron !== false);
  if (showApron) {
    const apronHex = p.apron ?? (typeof opts.apron === 'number' ? opts.apron : undefined) ?? opts.apronColor ?? 0x8a5a3b;
    const apronM = mat(apronHex, 0.65);
    const apronDkM = mat(darkenHex(apronHex, 0.72), 0.7);
    const panelW = profile.torsoR * profile.torsoW * 1.5;
    const panelH = 0.42;
    const panelTopY = torsoCenterY + profile.torsoLen * 0.3;
    const panelCY = panelTopY - panelH / 2;
    const panelZ = frontZ(0, panelCY) + 0.016;
    // 弧面围裙：一张贴合 frontZ 表面的厚布面（参数面逐点贴表面并向后留厚），替代
    // 分段盒子与整块贴墙木板。分段盒子在列间、段间会出现箱板缝（2026-12-11 复渲
    // 截图实测艾拉围裙像红箱子）；薄参数面又会被躯干胶囊的顶点插值吞掉中段，
    // 透出衣身（同轮复测）。故布面整体外推一档：逐点取 frontZ 后再沿 +Z 抬
    // 0.02~0.03，且背面再补一层同形面兜底，保证任意角度都不透。
    {
      const COLS = 8, ROWS = 6;
      const aPos: number[] = [], aNor: number[] = [], aIdx: number[] = [];
      const surf = (fx: number, fy: number): [number, number, number] => {
        const px = fx * panelW;
        const py = panelTopY - fy * panelH;
        return [px, py, frontZ(px, py) + 0.032];
      };
      for (let r = 0; r <= ROWS; r++) {
        for (let c = 0; c <= COLS; c++) {
          const fx = -0.5 + c / COLS;
          const fy = r / ROWS;
          const [px, py, pz] = surf(fx, fy);
          aPos.push(px, py, pz);
          // 近似法线：指向相机方向，避开表面切向计算误差（参数面只在正面可见，
          // 法线取 (px 方向收边, 0, 1) 足够点亮，computeVertexNormals 会被索引绕序带偏，
          // 2026-12-11 复渲实测围裙中间透出衣身就是索引绕序与法线不一致所致）。
          const nx = -fx * 0.6;
          const ny = 0.15;
          const nl = Math.hypot(nx, ny, 1);
          aNor.push(nx / nl, ny / nl, 1 / nl);
        }
      }
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const a0 = r * (COLS + 1) + c, b0 = a0 + 1, c0 = a0 + COLS + 1, d0 = c0 + 1;
          aIdx.push(a0, b0, c0, b0, d0, c0);
        }
      }
      const aGeo = new THREE.BufferGeometry();
      aGeo.setAttribute('position', new THREE.Float32BufferAttribute(aPos, 3));
      aGeo.setAttribute('normal', new THREE.Float32BufferAttribute(aNor, 3));
      aGeo.setIndex(aIdx);
      const aMat = apronM.clone() as THREE.MeshStandardMaterial;
      aMat.side = THREE.DoubleSide;
      const cloth = mesh(aGeo, aMat);
      g.add(cloth);
      void panelZ;
    }
    // 中缝不画：上一版固定 z 的浮线在肚弧上穿模显箱格，贴面细管在小尺寸渲染里
    // 仍读成井字框（2026-12-11 复渲实测）。围裙只保留布面、腰带、颈带与前袋，
    // 中缝靠布面的收边与口袋位置暗示即可，不额外加线。
    const apockY = panelCY - panelH * 0.28;
    g.add(mesh(new THREE.BoxGeometry(panelW * 0.42, 0.1, 0.018), apronDkM, 0, apockY, panelZ + 0.02));
    // 腰带：一根沿围裙面横走的弧线细管（不是整圈圆环）。旧整圈环只按胶囊截面缩放，
    // 肚子前极大时环面会嵌进腹前或在腰侧露出悬空边；改贴弧面走线后，前弧始终
    // 压在围裙面上缘，背面绕到身后看不见，不影响正面读法。
    const waistY = panelTopY - 0.07;
    const waistPts: number[][] = [];
    const waistRx = profile.torsoR * profile.torsoW * 1.04;
    for (let k = 0; k <= 10; k++) {
      const a = -Math.PI / 2 + (k / 10) * Math.PI;
      const wx = Math.sin(a) * waistRx;
      waistPts.push([wx, waistY, frontZ(wx, waistY) + 0.024]);
    }
    g.add(taperedTube(waistPts, (t) => 0.014 + 0.004 * Math.sin(Math.PI * t), apronM, 28, 8));
    // 颈带：自面板上角向后绕颈根，收成挂脖围裙的轮廓
    g.add(taperedTube(
      [
        [-panelW * 0.42, panelTopY, panelZ - 0.01],
        [-profile.neckR * 1.7, collarY + 0.02, profile.torsoR * profile.torsoD * 0.55],
        [0, headBottomY + 0.04, -profile.neckR * 1.5],
        [profile.neckR * 1.7, collarY + 0.02, profile.torsoR * profile.torsoD * 0.55],
        [panelW * 0.42, panelTopY, panelZ - 0.01],
      ],
      () => 0.013, apronM, 48, 8,
    ));
  }

  /* ---------- 手臂：armL/armR 组原点在肩点、初始旋转为零（姿态烘进组内几何） ----------
   * 上臂沿 -Y 略向外（肘点全局 x = ±(shoulderX+0.03)），前臂收向躯干（腕点全局
   * x = ±(shoulderX-0.05)），这样垂臂在正面形成自然的内收三角，不再是两根平行吊杆。 */
  const upperLen = 0.26 * profile.armScale;
  const foreLen = 0.24 * profile.armScale;
  const robeSleeve = outfit === 'robe';
  const foreMat = robeSleeve ? clothM : skinM;
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.name = s < 0 ? 'armL' : 'armR';
    arm.position.set(s * profile.shoulderX, shoulderY, 0);
    const elbow: number[] = [s * 0.03, -upperLen, 0];
    const wrist: number[] = [-s * 0.05, -(upperLen + foreLen), 0.02];
    arm.add(limbSegment([0, 0, 0], elbow, profile.upperArmR, clothM));
    arm.add(blob(profile.upperArmR * 1.02, profile.upperArmR * 1.02, profile.upperArmR * 1.02, clothM, 0, 0, 0));
    arm.add(blob(profile.upperArmR * 0.92, profile.upperArmR * 0.92, profile.upperArmR * 0.92, clothM, elbow[0], elbow[1], elbow[2]));
    // 袖口环：环轴对齐臂段方向贴在袖口收口（普通套装在肘前、长袍长袖在腕前）
    const cuffAt = (a: number[], b: number[], r: number, m: THREE.Material) => {
      const pt = lerp3(a, b, 0.82);
      const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const geo = new THREE.TorusGeometry(r, 0.017, 8, 20);
      geo.rotateX(Math.PI / 2);
      const ring = mesh(geo, m, pt[0], pt[1], pt[2]);
      ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      return ring;
    };
    if (robeSleeve) {
      arm.add(cuffAt(elbow, wrist, profile.forearmR * 1.06, seamM));
    } else {
      arm.add(cuffAt([0, 0, 0], elbow, profile.upperArmR * 1.03, mat(darkenHex(clothHex, 0.62), 0.7)));
      const trimPt = lerp3([0, 0, 0], elbow, 0.7);
      const trimDir = new THREE.Vector3(elbow[0], elbow[1], elbow[2]).normalize();
      const trimGeo = new THREE.TorusGeometry(profile.upperArmR * 1.02, 0.009, 8, 20);
      trimGeo.rotateX(Math.PI / 2);
      const trim = mesh(trimGeo, mat(lightenHex(clothHex, 0.3), 0.7), trimPt[0], trimPt[1], trimPt[2]);
      trim.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), trimDir);
      arm.add(trim);
    }
    arm.add(limbSegment(elbow, wrist, profile.forearmR, foreMat));
    arm.add(blob(profile.forearmR * 0.92, profile.forearmR * 0.92, profile.forearmR * 0.92, skinM, wrist[0], wrist[1], wrist[2]));
    // 手：buildHand 压扁手掌 + 拇指，沿前臂方向探出腕点；右侧镜像让拇指朝内
    const foreDir = new THREE.Vector3(wrist[0] - elbow[0], wrist[1] - elbow[1], wrist[2] - elbow[2]).normalize();
    const hand = buildHand(profile.forearmR * 1.12, skinM);
    hand.position.set(
      wrist[0] + foreDir.x * profile.forearmR * 0.55,
      wrist[1] + foreDir.y * profile.forearmR * 0.55,
      wrist[2] + foreDir.z * profile.forearmR * 0.55,
    );
    if (s > 0) hand.rotation.y = Math.PI;
    arm.add(hand);
    g.add(arm);
  }

  /* ---------- 头：档案驱动的整颗头（头壳+五官+胡须+发盖+帽子，+Z 朝脸） ----------
   * hatMat 缺省按帽型补色（chef 白、cap 红、straw 麦秆），清单给 palette.hat 时以清单为准。 */
  const hatHex = hat === 'chefTall' || hat === 'chefLow' ? (p.hat ?? 0xf5f1e6)
    : hat === 'cap' ? (koburaDefaultCap ? (p.hat ?? 0xf7f5ee) : (p.hat ?? 0xb83a2e))
    : hat === 'straw' ? (p.hat ?? 0xc8bfa8)
    : p.hat;
  const headGroup = buildHeadGroup(profile, {
    skinMat: skinM,
    hairMat: hairM,
    face: profile.face,
    facialHair: profile.facialHair,
    hairStyle: profile.hairStyle,
    hat,
    hatMat: hat ? mat(hatHex ?? 0xf5f1e6, 0.7) : undefined,
    sunglasses: !!opts.sunglasses,
    glasses: !!opts.glasses,
    mask: opts.mask,
  });
  headGroup.position.set(0, headCenterY, 0);
  headGroup.name = 'head'; // 姿态层按 head 名驱动微动；只命名不改组基姿与内部坐标
  /* character.ts 既有缺陷补偿（与上同源）：短胡颌片与棒球帽帽顶钮的 blob 缩放
   * 被后续 scale.set 覆盖成小倍率，单位球残留撑爆包围盒。按各自原半径恢复。
   * 修 character.ts 后此补偿成为无害幂等赋值。 */
  if (profile.facialHair === 'beardShort') {
    headGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || m.geometry?.type !== 'SphereGeometry') return;
      const p = obj.position;
      const isJaw = Math.abs(p.x) < 0.001 && p.y < -0.15 && p.y > -0.22 && p.z > 0.06;
      if (isJaw) obj.scale.set(0.105 * profile.headW * 1.05, 0.085 * profile.headH * 0.95, 0.125 * profile.headD * 0.62);
    });
  }
  if (hat === 'cap') {
    headGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || m.geometry?.type !== 'SphereGeometry') return;
      // buildCap 帽顶钮位置 (0, 0.285*hh, -0.01*hd)，其 blob 原缩放 (0.03,0.02,0.03)
      // 完好无损；真正被 dome 的 `scale.y = 1` 误伤清掉的是帽穹（位置
      // (0, 0.155*hh, -0.01*hd)，原缩放 (0.205*hw, 0.13*hh, 0.205*hd)）。
      // 帽穹 Y 恰与发盖顶端相近，位置判定用两者同在而帽顶钮不在的窗口区分。
      const p = obj.position;
      const domeY = 0.155 * profile.headH;
      const isCapDome = Math.abs(p.x) < 0.001
        && Math.abs(p.y - domeY) < 0.012
        && Math.abs(p.z + 0.01 * profile.headD) < 0.012
        && p.y > 0.1;
      if (isCapDome) obj.scale.set(0.205 * profile.headW, 0.13 * profile.headH, 0.205 * profile.headD);
    });
  }
  if (hat === 'cap' && koburaDefaultCap) {
    // 海员帽深蓝帽檐：buildCap 的帽穹/帽檐/顶钮共用一份白色 hatMat，只把帽檐那只
    // 圆柱网格（位置 y≈0.125*headH）换成深蓝，其余角色的显式 cap 与红色缺省色不动。
    const sailorBrimM = mat(0x1f355e, 0.7);
    const brimY = 0.125 * profile.headH;
    headGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || m.geometry?.type !== 'CylinderGeometry') return;
      if (Math.abs(m.position.x) < 0.01 && Math.abs(m.position.y - brimY) < 0.02) m.material = sailorBrimM;
    });
  }
  g.add(headGroup);

  /* ---------- 手杖（长老）：右手外侧竖直细管自地面到手 + 顶端弯钩小球 ----------
   * 杖挂在根组而不是 armR 组内：poseAnim 摆臂时手只小幅偏移，杖底若随组摆会
   * 在地面拖行；竖直杖与手掌外缘咬合，摆幅内不脱手。 */
  /* 2026-12-11 审计：催债人未显式 cane:false 时默认带杖作第二标志（瘦高档案只换色读不出人）；
   * 长老显式 cane:true 路径不变；杖仍挂根组不随摆臂，理由见上两行。 */
  const showCane = !!opts.cane || (opts.profile === 'collector' && opts.cane !== false);
  if (showCane) {
    const caneX = profile.shoulderX - 0.05 + 0.05;
    const wristWorldY = shoulderY - (upperLen + foreLen);
    const caneTopY = wristWorldY + 0.08;
    const caneM = mat(0x4a3220, 0.6);
    g.add(taperedTube(
      [[caneX, -0.9, 0.035], [caneX, caneTopY, 0.035]],
      () => 0.0155, caneM, 8, 8,
    ));
    const hookPts: number[][] = [
      [caneX, caneTopY, 0.035],
      [caneX + 0.055, caneTopY + 0.03, 0.05],
      [caneX + 0.085, caneTopY - 0.005, 0.055],
      [caneX + 0.07, caneTopY - 0.055, 0.05],
    ];
    g.add(taperedTube(hookPts, (t) => THREE.MathUtils.lerp(0.015, 0.011, t), caneM, 16, 8));
    const endPt = hookPts[hookPts.length - 1];
    g.add(blob(0.021, 0.021, 0.021, caneM, endPt[0], endPt[1], endPt[2]));
  }

  return g;
}
