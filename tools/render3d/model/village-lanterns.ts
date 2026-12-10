/**
 * village-lanterns.ts — 鲛人村灯笼组件（路灯 post、灯串 string、石灯笼 stone）。
 *
 * 统一契约（与全村其他组件一致）：根组原点在地面中心 (0,0,0)，+Y 向上，
 * 正面朝 +Z，底部贴 y=0；全部确定性排布，不用 Math.random。
 * 动画节点命名供主代理在 poseAnim 注册：
 *   - lantern0/lantern1/… 每盏可摆灯笼的挂点组（原点在挂点，灯体垂向 -Y）；
 *   - vGlow0/vGlow1/… 与灯笼一一对应的晕光扁球；
 *   - vLanternString 灯串整串组（string 式专用，原点在索面中点上方，整串轻摆）；
 *   - kelp0 海草小丛（根球 + 三片叶，主代理可让其轻摆）；
 *   - vForge 石灯笼火袋发光窗组（组内两扇窗共用同一 emissive 材质实例，
 *     主代理脉冲该材质的 emissiveIntensity 即可让两窗同明同暗）。
 * 灯体统一画法（全村共用 buildPaperLantern）：顶部短绳 → 小环 → 深色盖扣 →
 * lathe 纸灯身（两端收口、中段饱满，暖纸色带 emissive）→ 三道横向竹骨箍环
 * （torus 细环）→ 下盖扣 + 小环 → 流苏（中心一根长须 + 两侧短须）→ 晕光球。
 */
import * as THREE from 'three';
import { mat, mesh, blob, stone, fin, finFan, taperedTube, latheMesh, limbSegment } from './base.ts';

/* 深色盖扣与绳索全村共用同一色，避免各组件自选深色造成拼合色差。 */
const CAP_COLOR = 0x33261c;
const ROPE_COLOR = 0x6b543a;
const TASSEEL_COLOR = 0x8a4634;

/**
 * 海草小丛：根球压住叶根，三片叶从根球里冒出头，组原点在贴地点。
 * leaf='fin' 用锥形 fin 叶（直立细叶）；leaf='fan' 用 finFan 圆扇叶（宽叶错开角度）。
 * 两式只换叶形不换根球与占位，方便石灯与路灯脚共用同一种「海草」语义。
 */
function buildKelp(name: string, s = 1, leaf: 'fin' | 'fan' = 'fin') {
  const g = new THREE.Group();
  g.name = name;
  const rootM = mat(0x5d6f66, 0.9);
  const leafM1 = mat(0x3e8a5a, 0.7);
  const leafM2 = mat(0x2f7a5e, 0.7);
  g.add(blob(0.075 * s, 0.038 * s, 0.062 * s, rootM, 0, 0.022 * s, 0));
  const tilts = [-0.3, 0.06, 0.34];
  const offs = [-0.045, 0.005, 0.05];
  for (let i = 0; i < 3; i++) {
    const m = i === 1 ? leafM2 : leafM1;
    if (leaf === 'fan') {
      // finFan 形状沿局部 +X 生长，绕 Z 转约 90° 后叶面朝上立起，tilt 决定左右散开角
      g.add(finFan(0.24 * s, 0.08 * s, 0.018 * s, m, offs[i] * s, 0.03 * s, (i - 1) * 0.02 * s, Math.PI / 2 + tilts[i] * 0.7, 'round'));
    } else {
      // fin 是尖端朝上的扁锥：len 给叶宽、hgt 给叶高，rz 小角度让叶尖向两侧散开
      g.add(fin(0.055 * s, (0.24 + (i === 1 ? 0.05 : 0)) * s, 0.02 * s, m, offs[i] * s, 0.16 * s, (i - 1) * 0.022 * s, tilts[i]));
    }
  }
  return g;
}

/**
 * 纸灯笼（全村统一形制）：返回以挂点为原点的组，灯体在 -Y 一侧垂下。
 * scale 为灯身半径倍率（1 时灯身半径约 0.165、高约 0.37，含绳流苏全长约 0.88）；
 * color 为暖纸色（灯身与晕光共用，晕光只降透明度不另选色，保证串上同色相）。
 * opts.groupName / opts.glowName 由调用方传入动画节点名（lanternN / vGlowN）；
 * opts.emissiveIntensity 覆盖发光强度，opts.ropeLen 覆盖绳长，opts.glow=false 时不建晕光。
 */
export function buildPaperLantern(scale: number, color: number, opts: any = {}) {
  const s = Math.max(0.05, scale || 1);
  const g = new THREE.Group();
  if (opts.groupName) g.name = opts.groupName;

  const Rb = 0.165 * s; // 灯身最大半径
  const Hb = 0.185 * s; // 灯身半高（lathe 轴向半长）
  const ropeLen = opts.ropeLen !== undefined ? Math.max(0.02, opts.ropeLen) : 0.18 * s;
  const capM = mat(opts.capColor ?? CAP_COLOR, 0.7);
  const ropeM = mat(ROPE_COLOR, 0.85);
  const tasselM = mat(opts.tasselColor ?? TASSEEL_COLOR, 0.7);

  // ---- 自上而下竖排算位：绳 → 环 → 上盖 → 灯身 → 下盖 → 环 → 流苏，逐级咬合不留缝
  const topRingY = -(ropeLen + 0.018 * s);
  const capH = 0.05 * s;
  const topCapTopY = topRingY - 0.02 * s;
  const topCapY = topCapTopY - capH / 2;
  const bodyTopY = topCapTopY - capH;
  const bodyCenterY = bodyTopY - Hb;
  const bodyBottomY = bodyCenterY - Hb;
  const botCapY = bodyBottomY - capH / 2;
  const botRingY = bodyBottomY - capH - 0.016 * s;
  const tasselTopY = botRingY - 0.02 * s;

  // 顶部短绳：从挂点垂到上环，粗细随 scale 缩放但设下限，避免小灯绳细到不可见
  const ropeR = Math.max(0.004, 0.011 * s);
  g.add(mesh(new THREE.CylinderGeometry(ropeR, ropeR, ropeLen, 8), ropeM, 0, -ropeLen / 2, 0));
  // 上下小环：竖直的 torus 面朝 +Z，读者从正面能看到环孔；环径取盖扣半径一半左右
  const ringGeo = new THREE.TorusGeometry(0.03 * s, Math.max(0.004, 0.009 * s), 8, 20);
  g.add(mesh(ringGeo, capM, 0, topRingY, 0));
  g.add(mesh(ringGeo, capM, 0, botRingY, 0));

  // 深色盖扣：短圆柱两端收口（上盖上窄下宽、下盖反之），盖住纸身收口的尖角
  g.add(mesh(new THREE.CylinderGeometry(Rb * 0.54, Rb * 0.7, capH, 20), capM, 0, topCapY, 0));
  g.add(mesh(new THREE.CylinderGeometry(Rb * 0.7, Rb * 0.54, capH, 20), capM, 0, botCapY, 0));

  // 纸灯身：lathe 纸灯 profile，两端收口到近于尖、中段饱满一段平台，带 emissive 自发光
  const paperM = mat(color, 0.5, { emissive: color, emissiveIntensity: opts.emissiveIntensity ?? 0.55 });
  const profile: [number, number][] = [
    [0.03, -1], [0.42, -0.92], [0.7, -0.66], [0.9, -0.34], [1, -0.1],
    [1, 0.1], [0.9, 0.34], [0.7, 0.66], [0.42, 0.92], [0.03, 1],
  ].map(([r, y]) => [Math.max(0.004, r * Rb), y * Hb] as [number, number]);
  const body = latheMesh(profile, paperM, 36);
  body.position.set(0, bodyCenterY, 0);
  g.add(body);

  // 三道横向竹骨箍环：半径按 profile 在对应高度的实际半径取（略放 0.006 避免陷进纸面）
  const radiusAtFrac = (yf: number) => {
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i];
      const [r1, y1] = profile[i + 1];
      if (yf >= y0 / Hb && yf <= y1 / Hb) {
        const t = (yf - y0 / Hb) / Math.max(0.0001, y1 / Hb - y0 / Hb);
        return r0 + (r1 - r0) * t;
      }
    }
    return Rb;
  };
  const hoopM = mat(color, 0.6, { emissive: color, emissiveIntensity: (opts.emissiveIntensity ?? 0.55) * 0.55 });
  for (const yf of [-0.52, 0, 0.52]) {
    const hoop = mesh(
      new THREE.TorusGeometry(radiusAtFrac(yf) + 0.006 * s, Math.max(0.004, 0.0085 * s), 8, 36),
      hoopM, 0, bodyCenterY + yf * Hb, 0,
    );
    hoop.rotation.x = Math.PI / 2; // torus 默认绕 Z 成环，转 90° 后环面水平、抱住竖直灯身
    g.add(hoop);
  }

  // 流苏：中心一根长须居中，两侧短须微微外撇；顶部压一颗小结球把三须收成一束
  const strandR = Math.max(0.0035, 0.0075 * s);
  const centerLen = 0.17 * s;
  g.add(mesh(new THREE.CylinderGeometry(strandR, strandR * 0.7, centerLen, 6), tasselM, 0, tasselTopY - centerLen / 2, 0));
  for (const sx of [-1, 1]) {
    const sideLen = 0.11 * s;
    const side = mesh(new THREE.CylinderGeometry(strandR, strandR * 0.7, sideLen, 6), tasselM, sx * 0.04 * s, tasselTopY - sideLen / 2, 0);
    side.rotation.z = sx * 0.14; // 侧须根部不动、须尖外撇，读得出是三根分开的须而非一根粗杆
    g.add(side);
  }
  g.add(blob(0.02 * s, 0.016 * s, 0.02 * s, tasselM, 0, tasselTopY, 0));

  // 晕光：扁球罩住灯身，z 向压扁避免向前后探出太远糊住相邻灯笼；depthWrite 关掉防止透明层遮挡纸面排序
  if (opts.glow !== false) {
    const glowM = mat(color, 0.9, {
      transparent: true, opacity: opts.glowOpacity ?? 0.18,
      emissive: color, emissiveIntensity: 0.35, depthWrite: false,
    });
    const glow = blob(Rb * 1.45, Hb * 1.45, Rb * 1.15, glowM, 0, bodyCenterY, 0);
    if (opts.glowName) glow.name = opts.glowName;
    g.add(glow);
  }
  return g;
}

/** 礁石基座：2-3 个扁球石块横向错开叠压，石面统一青灰、深浅两色交替避免整团同色。 */
function addRockBase(g: THREE.Group, spots: [number, number, number, number, number, number][]) {
  const rockM = mat(0x5d6f6a, 0.9);
  const darkM = mat(0x46564f, 0.9);
  spots.forEach(([x, y, z, rx, ry, rz], i) => {
    g.add(stone(rx, ry, rz, i % 2 ? darkM : rockM, x, y, z));
  });
}

/**
 * 路灯（约 W1.0 × H1.9）：礁石基 + 微倾主杆 + 曲臂探出右侧挂一盏大灯笼。
 * 臂端挂点 (0.35, 1.68) 挂 lantern0，灯体中心约 y1.23；杆脚缠 kelp0 海草呼应海底。
 */
function buildPostLantern(p: any, opts: any) {
  const g = new THREE.Group();
  const woodM = mat(p.wood ?? 0x5a4a38, 0.8);
  const woodDarkM = mat(p.woodDark ?? 0x453729, 0.8);
  const ropeM = mat(ROPE_COLOR, 0.85);

  // 礁石基座：三块扁球石以杆脚为中心错开，最左块收到 x=-0.34±0.14 以内，不撑宽包围盒
  addRockBase(g, [
    [-0.16, 0.055, 0, 0.27, 0.11, 0.24],
    [-0.34, 0.04, -0.05, 0.14, 0.08, 0.15],
    [0.05, 0.035, 0.11, 0.16, 0.07, 0.14],
  ]);

  // 主杆：变径圆柱（下粗上细），绕 Z 微倾 -0.06 让杆顶向右侧探出，贴合海底木桩自然歪斜
  const pole = mesh(new THREE.CylinderGeometry(0.034, 0.056, 1.66, 12), woodM, -0.17, 0.94, 0);
  pole.rotation.z = -0.06;
  g.add(pole);
  // 杆脚套环：短圆柱套在杆根，压住杆与礁石的接缝
  const foot = mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.09, 14), woodDarkM, -0.215, 0.14, 0);
  foot.rotation.z = -0.06;
  g.add(foot);
  // 杆身两道绳箍：半径按杆在该高度的变径插值再放 0.006，箍成环抱住杆身
  for (const [hy, hr] of [[0.55, 0.05], [1.25, 0.041]] as [number, number][]) {
    const hx = -0.22 + (hy - 0.11) * (0.1 / 1.66); // 跟随微倾轴线算箍心，避免箍环偏离杆面
    const hoop = mesh(new THREE.TorusGeometry(hr + 0.006, 0.015, 8, 24), ropeM, hx, hy, 0);
    hoop.rotation.x = Math.PI / 2;
    g.add(hoop);
  }

  // 曲臂：taperedTube 沿「杆顶上挑 → 右探 → 臂端下收」的弧线点列渐细，臂尖落在 (0.35, 1.68)
  const arm = taperedTube(
    [[-0.13, 1.68, 0], [-0.05, 1.8, 0], [0.08, 1.845, 0], [0.22, 1.8, 0], [0.35, 1.68, 0]],
    (t) => 0.042 + (0.02 - 0.042) * t,
    woodM, 32, 12,
  );
  g.add(arm);
  // 斜撑：从杆身中上部斜顶到臂腹下，吃掉曲臂悬挑的视觉重量（胶囊节段两端咬进杆与臂）
  g.add(limbSegment([-0.145, 1.42, 0], [0.1, 1.74, 0], 0.024, woodDarkM));
  // 臂尖小圆头收尾，挂点正好落在圆头下缘
  g.add(blob(0.028, 0.028, 0.028, woodDarkM, 0.35, 1.68, 0));

  // 臂端大灯：挂点组 lantern0（绳下垂 0.18 后见灯身），晕光 vGlow0 与灯身同组同摆
  const lampColor = p.color ?? opts.color ?? 0xf3bc66;
  const lamp = buildPaperLantern(1.0, lampColor, { groupName: 'lantern0', glowName: 'vGlow0' });
  lamp.position.set(0.35, 1.68, 0);
  g.add(lamp);

  // 杆脚海草：贴基座前缘（+Z）一丛，根球坐在礁石面上
  const kelp = buildKelp('kelp0', 1, 'fin');
  kelp.position.set(-0.33, 0.03, 0.17);
  g.add(kelp);
  return g;
}

/**
 * 灯串（约 W3.25 × H1.3）：两根短木桩之间抛物线悬索挂 5 盏小灯笼。
 * 索与五灯同包进 vLanternString 组（原点在索面中点高度，整串轻摆时五灯不脱索）。
 */
function buildStringLanterns(p: any, opts: any) {
  const g = new THREE.Group();
  const woodM = mat(p.wood ?? 0x6a5138, 0.8);
  const endM = mat(p.endWood ?? 0xb99a72, 0.75); // 桩顶斜切面露出的浅色木芯
  const ropeM = mat(0x4a3b2c, 0.85);
  const pileX = 1.45;
  const pileTopY = 1.27;
  const cableEndY = 1.16;
  const sag = 0.35;

  // 左右木桩：变径圆柱 + 顶面斜切浅盘 + 顶部两道绳箍 + 礁石基（基石不向外撑超出约 ±1.65）
  for (const sx of [-1, 1]) {
    const px = sx * pileX;
    // 桩顶停在 pileTopY-0.03，斜切盘中心高过桩顶且半径大于桩顶盖住平口，斜面才是可见顶面
    const pile = mesh(new THREE.CylinderGeometry(0.055, 0.078, 1.19, 12), woodM, px, pileTopY - 0.03 - 1.19 / 2, 0);
    g.add(pile);
    const cut = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.028, 14), endM, px, pileTopY - 0.015, 0);
    cut.rotation.z = -0.38; // 切盘整体斜置模拟斜切面：低侧咬进桩顶、高侧露出斜口
    g.add(cut);
    for (const wy of [0.98, 1.07]) {
      const wrap = mesh(new THREE.TorusGeometry(0.066, 0.014, 8, 24), ropeM, px, wy, 0);
      wrap.rotation.x = Math.PI / 2;
      g.add(wrap);
    }
    addRockBase(g, [
      [px, 0.045, 0.01, 0.2, 0.09, 0.19],
      [px - sx * 0.16, 0.03, 0.14, 0.14, 0.065, 0.12],
    ]);
  }

  // 整串组：原点取索面中点高度 (0, cableEndY, 0)，索与五灯都以此为局部原点排布
  const stringG = new THREE.Group();
  stringG.name = 'vLanternString';
  stringG.position.set(0, cableEndY, 0);
  g.add(stringG);

  // 悬索：下垂抛物线点列（两端高、中点低 sag），两端半根略粗（受力端收束）
  const cableYat = (t: number) => cableEndY - sag * (1 - Math.pow(2 * t - 1, 2));
  const cablePts: [number, number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    cablePts.push([-1.38 + 2.76 * t, cableYat(t) - cableEndY, 0]);
  }
  stringG.add(taperedTube(cablePts, (t) => 0.013 + 0.0035 * Math.abs(2 * t - 1), ropeM, 64, 8));

  // 五盏小灯：沿索均匀分挂（挂点落在索面上），颜色轮换暖黄×2/粉/青/白（海村祭灯 muted 配色）
  const colors = [0xf2b95e, 0xe3a6a0, 0x8fc7bd, 0xf3e9d2, 0xf2b95e];
  const hangTs = [0.1, 0.3, 0.5, 0.7, 0.9];
  hangTs.forEach((t, i) => {
    const lamp = buildPaperLantern(0.62, p.colors?.[i] ?? colors[i], {
      groupName: 'lantern' + i, glowName: 'vGlow' + i,
    });
    lamp.position.set(-1.38 + 2.76 * t, cableYat(t) - cableEndY, 0);
    stringG.add(lamp);
  });
  return g;
}

/**
 * 石灯笼（约 W0.66 × H1.08）：五段叠置——方基座 → 圆柱杆 → 承台板 → 火袋 → 四角屋顶+宝珠。
 * 火袋正面（+Z）两扇发光窗共用一枚 emissive 材质进 vForge 组，供烛光脉冲；
 * 石面点缀两块青苔与一丛扇叶海草 kelp0。
 */
function buildStoneLantern(p: any, opts: any) {
  void opts;
  const g = new THREE.Group();
  const stoneM = mat(p.stone ?? 0x8a948e, 0.9);
  const darkM = mat(p.stoneDark ?? 0x6d7a72, 0.9);
  const roofM = mat(p.roof ?? 0x5f7068, 0.85);

  // 第一段·方基座：底层宽板 + 主基（略收）+ 顶面四边倒角条框成方唇
  g.add(mesh(new THREE.BoxGeometry(0.56, 0.045, 0.56), darkM, 0, 0.0225, 0));
  g.add(mesh(new THREE.BoxGeometry(0.52, 0.07, 0.52), stoneM, 0, 0.08, 0));
  for (const sz of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.52, 0.025, 0.045), darkM, 0, 0.11, sz * 0.238));
    g.add(mesh(new THREE.BoxGeometry(0.045, 0.025, 0.52), darkM, sz * 0.238, 0.11, 0));
  }

  // 第二段·圆柱杆身：下粗上细插进基座顶面，杆脚套一道圆环承托
  g.add(mesh(new THREE.CylinderGeometry(0.125, 0.135, 0.05, 20), darkM, 0, 0.14, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.26, 20), stoneM, 0, 0.285, 0));

  // 第三段·承台板：两叠方板（下板略小、上板外扩一道檐唇）托住火袋
  g.add(mesh(new THREE.BoxGeometry(0.48, 0.06, 0.48), stoneM, 0, 0.435, 0));
  g.add(mesh(new THREE.BoxGeometry(0.52, 0.025, 0.52), darkM, 0, 0.4775, 0));

  // 第四段·火袋：方盒身、四角深色角柱收边，正面两扇带十字棂的发光窗同进 vForge 组
  g.add(mesh(new THREE.BoxGeometry(0.38, 0.26, 0.38), stoneM, 0, 0.62, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(mesh(new THREE.BoxGeometry(0.032, 0.26, 0.032), darkM, sx * 0.19, 0.62, sz * 0.19));
  }
  const winGlowM = mat(0xff9a3c, 0.4, { emissive: 0xff8a2a, emissiveIntensity: 0.95 });
  const frameM = mat(0x2e2a24, 0.8);
  const vForge = new THREE.Group();
  vForge.name = 'vForge';
  vForge.position.set(0, 0.62, 0);
  for (const sx of [-1, 1]) {
    const wx = sx * 0.092;
    vForge.add(mesh(new THREE.BoxGeometry(0.135, 0.17, 0.024), frameM, wx, 0, 0.198));
    const pane = mesh(new THREE.BoxGeometry(0.1, 0.135, 0.014), winGlowM, wx, 0, 0.212);
    pane.name = sx < 0 ? 'vForgePane0' : 'vForgePane1';
    vForge.add(pane);
    // 窗棂十字：竖棂 + 横棂压在发光窗面上，火光被分成四格读得出是窗而非亮板
    vForge.add(mesh(new THREE.BoxGeometry(0.018, 0.135, 0.006), frameM, wx, 0, 0.221));
    vForge.add(mesh(new THREE.BoxGeometry(0.1, 0.016, 0.006), frameM, wx, 0, 0.221));
  }
  g.add(vForge);
  // 侧背三面同式开暗窗框（不发光）：转动视角时火袋不空面，框得朝向与正面一致
  for (const [rx, rz, ry] of [[0.198, 0, Math.PI / 2], [-0.198, 0, Math.PI / 2], [0, -0.198, Math.PI]] as [number, number, number][]) {
    const sideFrame = mesh(new THREE.BoxGeometry(0.135, 0.17, 0.02), frameM, rx, 0.62, rz);
    sideFrame.rotation.y = ry;
    g.add(sideFrame);
  }

  // 第五段·屋顶 + 宝珠：檐板压顶，四棱锥四面斜坡（转 45° 使坡面朝四正向），
  // 锥尖上堆 lathe 宝珠与小尖收尾——五段从上看是「面—尖—珠—尖」的收束次序
  g.add(mesh(new THREE.BoxGeometry(0.56, 0.035, 0.56), darkM, 0, 0.7675, 0));
  const pyramid = mesh(new THREE.ConeGeometry(0.453, 0.17, 4), roofM, 0, 0.87, 0);
  pyramid.rotation.y = Math.PI / 4; // 四棱锥默认角朝向斜，转 45° 后四条棱角对到四角、坡面正对四方
  g.add(pyramid);
  const jewelProfile: [number, number][] = [
    [0.008, -0.05], [0.045, -0.038], [0.065, -0.01], [0.067, 0.018], [0.05, 0.044], [0.02, 0.058], [0.006, 0.062],
  ];
  const jewel = latheMesh(jewelProfile, stoneM, 28);
  jewel.position.set(0, 0.968, 0);
  g.add(jewel);
  g.add(mesh(new THREE.ConeGeometry(0.02, 0.055, 12), darkM, 0, 1.048, 0));

  // 石面点缀：基座顶面一块、承台板边一块青苔扁球（深浅两阶绿错开），前脚一丛扇叶海草
  g.add(blob(0.1, 0.028, 0.075, mat(0x4a7a4a, 0.95), -0.17, 0.12, 0.18));
  g.add(blob(0.07, 0.022, 0.06, mat(0x3d6b48, 0.95), 0.2, 0.495, 0.13));
  const kelp = buildKelp('kelp0', 0.75, 'fan');
  kelp.position.set(0.29, 0.005, 0.2);
  g.add(kelp);
  return g;
}

/**
 * 鲛人村灯笼入口：style ∈ 'post' | 'string' | 'stone'（未知值回落到 'post'）。
 * p 为配色覆盖（color / wood / stone 等，缺省用本文件定版配色），opts 预留给主代理。
 */
export function buildVillageLantern(style: string, p: any = {}, opts: any = {}) {
  if (style === 'string') return buildStringLanterns(p, opts);
  if (style === 'stone') return buildStoneLantern(p, opts);
  return buildPostLantern(p, opts);
}
