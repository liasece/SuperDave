/**
 * fish.ts — 鱼类与鲨鱼（Lathe 连续鱼身 + 贴体条纹 + 鳍扇）。
 * 拆分自原聚合模块（2026-12-11），行为不变；细化改动直接在本文件进行。
 * 2026-12-11 细化：通则侧线、鳃盖缝、背臀鳍鳍条、下颌阴影与贴体收放条纹带，
 * 以及按 opts.feature 分派的物种特征（小丑鱼弧带、河豚刺、黄尾金线、神仙鱼高帆、
 * 海鳝连续长鳍、蓝吊刺鞘、灯笼鱼发光点、皇带鱼红冠、安康鱼钓竿、腔棘鱼叶鳍、
 * 尖牙鱼獠牙、鲨鱼鳃裂与齿列）；动画节点名 tail/dorsal/pecL/pecR 与挂载不变。
 * 2026-12-11 全面审计整改：新增五张分物种轮廓（spindle/disc/ribbon/eel/shark，
 * fishBodyGeometry 与 bodyRadii 共用 profilePoints，叠加 round 与 slim 后段衰减）；
 * 眼睛改为按 H 比例并用 bodyRadii 反查嵌入三分之一，嘴裂改为 Torus 细弯管
 * （smile/fierce/o 三式，由 mouth/features 选式）；鳍厚按 Depth 比例化；条纹袖筒
 * 生成前移到腹壳之前并把 boost 提到 1.06，新增 stripeMode 'back'（背侧弧）与
 * stripeTilt（弧带倾斜，沿 clownBands 推广）；河豚刺加长加粗并改深色、蝰鱼獠牙
 * 重排到下颌缘外挑、鮟鱇钓竿与发光球放大并加 fierce 嘴与口角牙、鲨鱼改 shark
 * 背鳍样式并放大齿列且移到侧面可见；蓝吊刺鞘放大、海鳝连续鳍改深色并加高且加
 * 体表浅斑、黄尾加尾柄侧斑、灯笼鱼双列发光点、皇带鱼红冠刺与背鳍丝加长、腔棘
 * 鱼双背鳍团加宽间距并加中叶小尾鳍。
 */
import * as THREE from 'three';
import { mat, mesh, blob, finFan, taperedTube, limbSegment } from './base.ts';

/**
 * 鱼类通用拼装 v2：Lathe 旋转体鱼身（连续纺锤轮廓，不再用三只球拼接出断裂感）
 * + 与尾柄咬合的尾鳍 + 贴体弧形条纹带。
 * 轮廓点自头（-X）到尾柄（+X），lathe 绕 Y 轴生成后旋转到 X 轴，
 * 再按鱼种的宽高比压扁（scale.z < scale.y 就是侧面扁、正面薄的鱼身）。
 * p = {body, belly, fin, stripe} 色板；opts: length/height/depth/stripes/
 *   tailStyle('fork'|'round'|'shark')/finSize/feature（物种特征名，见 render.ts）。
 */
// Lathe 轮廓点列 [半径比, 轴向]：既供建模，也供 bodyRadii 反查体表（同一份轮廓，免得两处口径飘移）。
// 『spindle』即旧 BODY_PROF 原表（缺省 opts 时行为不变）；其余四表口径与之一致（轴向约 -0.52..0.7）。
const BODY_PROF: Record<string, number[][]> = {
  spindle: [
    [0.015, -0.52], [0.1, -0.5], [0.24, -0.45], [0.42, -0.38], [0.6, -0.28],
    [0.74, -0.15], [0.84, -0.02], [0.91, 0.1], [0.95, 0.22], [0.97, 0.36],
    [0.96, 0.5], [0.92, 0.64], [0.84, 0.76], [0.74, 0.85], [0.62, 0.92],
    [0.47, 0.96], [0.33, 0.97], [0.22, 0.95], [0.14, 0.9], [0.07, 0.82],
    [0.028, 0.7],
  ],
  // 圆盘体（神仙鱼/蓝吊）：最粗点前移到轴向约 -0.1，头端钝圆（起点半径比 0.05），
  // 尾柄段先收窄到 0.55 以下的平台、再陡收到尾尖。
  disc: [
    [0.05, -0.52], [0.32, -0.48], [0.55, -0.4], [0.76, -0.3], [0.92, -0.19],
    [1.0, -0.1], [0.97, 0.0], [0.88, 0.1], [0.76, 0.2], [0.62, 0.3],
    [0.52, 0.4], [0.46, 0.5], [0.38, 0.62], [0.24, 0.74], [0.12, 0.84],
    [0.05, 0.9], [0.02, 0.94], [0.05, 0.9], [0.1, 0.82], [0.05, 0.76],
    [0.02, 0.7],
  ],
  // 带鱼体（皇带鱼）：上下近平行，中段 0.85 平台长段，头端半径比自 0.25 起（头小但不尖），尾端渐细。
  ribbon: [
    [0.25, -0.52], [0.42, -0.46], [0.6, -0.36], [0.74, -0.24], [0.83, -0.1],
    [0.86, 0.04], [0.86, 0.18], [0.85, 0.3], [0.83, 0.44], [0.79, 0.56],
    [0.73, 0.66], [0.64, 0.74], [0.53, 0.81], [0.41, 0.87], [0.28, 0.92],
    [0.15, 0.95], [0.06, 0.96], [0.12, 0.92], [0.2, 0.86], [0.1, 0.79],
    [0.04, 0.72],
  ],
  // 鳗体（海鳝）：半径比近乎均匀（0.75..0.95 缓变），钝头起点 0.35。
  eel: [
    [0.35, -0.52], [0.52, -0.47], [0.66, -0.4], [0.77, -0.3], [0.85, -0.18],
    [0.9, -0.05], [0.93, 0.08], [0.94, 0.22], [0.93, 0.36], [0.91, 0.5],
    [0.88, 0.62], [0.84, 0.72], [0.79, 0.8], [0.73, 0.86], [0.66, 0.91],
    [0.57, 0.95], [0.46, 0.97], [0.33, 0.96], [0.2, 0.91], [0.09, 0.83],
    [0.03, 0.72],
  ],
  // 鲨体：钝吻起点半径比 0.3，最粗点前移到轴向约 -0.25，尾柄双棱处收窄陡。
  shark: [
    [0.3, -0.52], [0.5, -0.47], [0.68, -0.4], [0.83, -0.32], [0.94, -0.25],
    [0.99, -0.16], [1.0, -0.06], [0.99, 0.06], [0.96, 0.18], [0.91, 0.3],
    [0.85, 0.42], [0.77, 0.52], [0.66, 0.62], [0.54, 0.7], [0.4, 0.77],
    [0.26, 0.83], [0.14, 0.88], [0.07, 0.9], [0.1, 0.85], [0.06, 0.79],
    [0.02, 0.72],
  ],
};

/**
 * 分物种轮廓的唯一选择点：fishBodyGeometry 的 lathe 点列与 bodyRadii 的反查表
 * 都经这里取表（含河豚 round 变换与 slim 尾段衰减的叠加层），保证建模与反查
 * 永不漂移。轴向 y 仍是 lathe 原生口径（头在 -Y 端），半径比 r 不变。
 */
function profilePoints(opts: any = {}) {
  const src = BODY_PROF[opts.profile ?? 'spindle'] ?? BODY_PROF.spindle;
  const round = opts.round ?? 0;
  const slim = opts.slim ?? 1;
  return src.map(([r, y]) => {
    let rr = r;
    let yy = y;
    // 河豚：轴向向体心（约 0.09）压缩到 62%、半径向最大值 0.97 混合——端点变钝、最粗处不变，
    // 长宽比真正变圆。旧写法半径同步 ×0.62 只把鱼压细不压短，渲染实测仍是长纺锤（集成复渲发现）。
    if (round) { yy = 0.09 + (yy - 0.09) * (1 - round * 0.38); rr = rr * (1 - round * 0.35) + round * 0.35 * 0.97; }
    // slim：轴向 >0.3 的尾段平滑衰减半径（0.3 处 ×1、0.9 处 ×slim，slim=1 不动）
    if (slim !== 1 && yy > 0.3) rr *= (1 - (1 - slim) * Math.min(1, (yy - 0.3) / 0.6));
    return [rr, yy];
  });
}

function fishBodyGeometry(L, H, D, opts: any = {}) {
  const prof = profilePoints(opts).map(([r, x]) => new THREE.Vector2(Math.max(0.001, r), x));
  const geo = new THREE.LatheGeometry(prof, 36);
  // lathe 绕 Y：长轴目前是 Y，需要转到 X（头朝 -X）
  geo.rotateZ(Math.PI / 2);
  const m = new THREE.Mesh(geo);
  m.scale.set(L, H * 0.5, D * 0.5);
  return m;
}

/**
 * 体表半径反查：给定世界 X，按与建模完全相同的轮廓（含河豚 round 变换）插值出
 * 该处的高/宽半轴。旧条纹用一条近似公式估半径，尾段高估约两成，环带会浮在体表外；
 * 改走真实轮廓后，侧线、鳃缝、刺、发光点才能贴着身体走、不穿不浮。
 */
function bodyRadii(xWorld, L, H, D, opts: any = {}) {
  // 与 fishBodyGeometry 共用 profilePoints：含物种表、河豚 round 与 slim 尾段衰减
  const table = profilePoints(opts).map(([r, y]) => [-y, r]).sort((a, b) => a[0] - b[0]);
  const xr = xWorld / L;
  let r = table[0][1];
  for (let i = 1; i < table.length; i++) {
    if (xr <= table[i][0]) {
      const [x0, r0] = table[i - 1];
      const [x1, r1] = table[i];
      r = x1 === x0 ? r1 : r0 + (r1 - r0) * ((xr - x0) / (x1 - x0));
      break;
    }
    r = table[i][1];
  }
  return { r, ry: r * H * 0.5, rz: r * D * 0.5 };
}

/** 色板加深/提亮一阶：侧线、鳃缝、鳍条等描边细节都由体色派生，避免另定一套色造成违和。 */
function shade(hex, f) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return c;
}

/** 两点间的圆锥（刺、牙、刺鞘）：基埋进体表、尖朝外，与 limbSegment 的胶囊节段分工（尖锐件用锥）。 */
function coneAt(a, b, rBase, material) {
  const A = new THREE.Vector3(a[0], a[1], a[2] ?? 0);
  const B = new THREE.Vector3(b[0], b[1], b[2] ?? 0);
  const dir = B.clone().sub(A);
  const len = Math.max(0.001, dir.length());
  const m = mesh(new THREE.ConeGeometry(1, 1, 10), material);
  m.scale.set(rBase, len, rBase);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return m;
}

/** 确定性伪随机（河豚刺排布）：同种子每次结果一致，渲染可复现，不用 Math.random。 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 贴体条纹的一段袖筒：两端半径分别取轮廓在该两处 X 的真值，故条纹随体形收放（细化通则 5）；
 * 旧直筒环两端同径，在体形收窄处必然浮空或陷没。xOff 供带组在局部坐标里拼装。
 */
function stripeSleeve(L, H, D, x1, x2, material, opts, boost, xOff = 0, yOff = 0, ryScale = 1) {
  const a = bodyRadii(x1, L, H, D, opts);
  const b = bodyRadii(x2, L, H, D, opts);
  // 圆柱第一半径在 +Y 端（rotateZ 后落到 -X 头侧），故传 (头端, 尾端) 使两端与轮廓一一对应、锥度不反
  const m = mesh(new THREE.CylinderGeometry(a.r * boost, b.r * boost, 1, 28, 1, true), material, (x1 + x2) / 2 - xOff, yOff, 0);
  m.rotation.z = Math.PI / 2; // 圆柱顶端朝头侧，与轮廓半径的先后对应
  m.scale.set(H * 0.5 * ryScale, Math.max(0.005, x2 - x1), D * 0.5);
  return m;
}

/**
 * 一条完整色带：主体随轮廓收放，两侧各留一道窄边（比带色深一阶），解决「白硬块直上直下」。
 * tilt 让整环斜切成弧面观感（小丑鱼弧带用）；edgeHeadM/tailEdgeM 可分别改色（如小丑鱼迎光侧浅橙边）。
 */
function stripeBandGroup(L, H, D, xc, width, mainM, edgeHeadM, edgeTailM, opts, tilt = 0) {
  const grp = new THREE.Group();
  grp.position.set(xc, 0, 0);
  grp.rotation.z = tilt;
  // boost 取 1.06（审计口径）：袖筒端半径用 bodyRadii 真值 ×1.06，盖过下层腹壳不被截断
  grp.add(stripeSleeve(L, H, D, xc - width / 2, xc + width / 2, mainM, opts, 1.06, xc));
  const ew = width * 0.26; // 窄边宽约带宽四分之一
  if (edgeHeadM) grp.add(stripeSleeve(L, H, D, xc - width / 2, xc - width / 2 + ew, edgeHeadM, opts, 1.07, xc));
  if (edgeTailM) grp.add(stripeSleeve(L, H, D, xc + width / 2 - ew, xc + width / 2, edgeTailM, opts, 1.07, xc));
  return grp;
}

/**
 * 沿体侧走的变径细管（侧线、黄尾金线、鲨鱼侧棱共用）：点列逐点贴椭圆体表取 Z，
 * 故管子中段不会像直线弦那样陷进身体；zf<1 时管心内埋、只露浅盖，呈扁平贴条状。
 */
function lateralTube(L, H, D, material, opts, from, to, r0f, r1f, zf = 0.985) {
  const outs: any[] = [];
  for (const s of [-1, 1]) {
    const pts: any[] = [];
    for (let i = 0; i <= 10; i++) {
      const x = L * (from + (to - from) * (i / 10));
      pts.push([x, 0, s * bodyRadii(x, L, H, D, opts).rz * zf]);
    }
    outs.push(taperedTube(pts, (t) => H * (r0f + (r1f - r0f) * t), material, 48, 8));
  }
  return outs;
}

/**
 * 鳃盖缝：头部后缘一道弧，弧心向尾凸出（鳃盖后缘的真实走向），两端收细消失；
 * 细深弧把头与躯干分开，是侧面读图时最强的头/身分界。鲨鱼放大成五道鳃裂时复用同一弧形。
 */
function gillArcs(L, H, D, xc, material, opts, rScale = 1) {
  const { ry, rz } = bodyRadii(xc, L, H, D, opts);
  const outs: any[] = [];
  for (const s of [-1, 1]) {
    const pts: any[] = [];
    for (let i = 0; i <= 8; i++) {
      const th = -1.15 + 2.3 * (i / 8); // 从 +Z 侧上缘扫到下缘
      pts.push([xc + L * 0.028 * Math.cos(th), ry * Math.sin(th) * 1.01, s * rz * Math.cos(th) * 1.01]);
    }
    outs.push(taperedTube(pts, (t) => H * 0.028 * rScale * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, Math.max(0.02, t)))), material, 40, 8));
  }
  return outs;
}

/**
 * 鳍条：贴在扇面迎光侧（+Z 面）的三根细条，根埋进鳍根、梢停在扇缘内侧八成处。
 * 坐标按 finFan 'round' 轮廓的真实贝塞尔参数取（1.4t-0.4t², 1.1t(1-t)），避免凭感觉估高导致穿出鳍缘。
 */
function addFinRays(fan, w, h, thick, material) {
  const zSurf = thick * 0.62;
  for (const t of [0.3, 0.5, 0.7]) {
    const xt = w * (1.4 * t - 0.4 * t * t);
    const yt = h * 1.1 * t * (1 - t);
    fan.add(limbSegment([xt * 0.8, -h * 0.02, zSurf], [xt * 0.97, yt * 0.84, zSurf], Math.max(0.011, zSurf * 0.5), material));
  }
}

/**
 * 海鳝连续长鳍：背鳍—尾—臀鳍一条弧面鳍片。顶部曲线沿背线抬高、底部曲线沿腹线下探，
 * 两曲线在尾尖绕接成环，中间段埋在体内，故只在体表外露出一道连续鳍褶（而非三片扇硬拼的接缝）。
 */
function morayContinuousFin(L, H, D, material, opts, finHK = 1) {
  const x0 = -L * 0.36;
  const x1 = L * 0.52;
  const s = new THREE.Shape();
  const top: any[] = [];
  for (let i = 0; i <= 16; i++) {
    const x = x0 + (x1 - x0) * (i / 16);
    const u = i / 16;
    const finH = H * (0.04 + 0.15 * Math.sin(Math.PI * Math.min(1, u * 1.05))) * finHK;
    top.push([x, bodyRadii(x, L, H, D, opts).ry + finH]);
  }
  s.moveTo(top[0][0], top[0][1]);
  for (const p of top) s.lineTo(p[0], p[1]);
  const lastRy = bodyRadii(x1, L, H, D, opts).ry;
  s.quadraticCurveTo(x1 + L * 0.03, 0, x1 - L * 0.02, -(lastRy + H * 0.06)); // 尾尖处背腹两缘绕接
  for (let i = 14; i >= 2; i--) {
    const x = x0 + (x1 - x0) * (i / 16);
    const f = Math.max(0, Math.sin(Math.PI * (i - 2) / 12)); // 腹鳍中段饱满、两端收没
    s.lineTo(x, -(bodyRadii(x, L, H, D, opts).ry + H * 0.11 * f * finHK));
  }
  s.closePath(); // 前缘斜穿体内收口，不露在体表外
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1, curveSegments: 10 });
  geo.translate(0, 0, -0.0225);
  return mesh(geo, material);
}

/** 鳍片：用 Extrude 的扁平扇形（带厚度与圆滑边），替代圆锥切出的硬三角。 */

export function buildFish(p: any, opts: any = {}) {
  const g = new THREE.Group();
  const L = opts.length ?? 2.4;
  const H = opts.height ?? 0.72;
  const D = opts.depth ?? 0.38;
  const F = opts.feature;
  const isMoray = F === 'morayFin';
  const isAngelfish = F === 'tallDorsal';
  const isLobed = F === 'lobedFins';
  const isSharkDetail = F === 'sharkDetail';
  const isTang = F === 'tangKeel';
  const bodyM = mat(p.body, 0.5);
  const bellyM = mat(p.belly ?? p.body, 0.55);
  const finM = mat(p.fin ?? p.body, 0.6);
  const stripeM = p.stripe ? mat(p.stripe, 0.55) : null;
  const rayM = mat(shade(p.fin ?? p.body, 0.68), 0.6); // 鳍条色：鳍色深一阶

  const body = fishBodyGeometry(L, H, D, opts);
  body.material = bodyM;
  g.add(body);

  /* 条纹（审计整改：移到腹壳之前，boost 1.06 盖过下层腹色，不被截断）：
   * sleeve 用 bodyRadii 真值半径；'back' 模式袖筒上移只露背侧弧（青花鱼）。
   * tilt 沿 clownBands 推广：feature==='clownBands' 默认 0.13，其余读 opts.stripeTilt。 */
  const isClown = F === 'clownBands';
  const isLateralGold = F === 'lateralStripe' && opts.stripes === 1;
  let earlyStripe: any[] = [];
  if (stripeM && opts.stripes && !isLateralGold) {
    const n = opts.stripes;
    const edgeM = mat(shade(p.stripe, 0.72), 0.6);
    const tiltBase = isClown ? 0.13 : (opts.stripeTilt ?? 0);
    const backMode = (opts.stripeMode ?? 'full') === 'back';
    const backY = backMode ? H * 0.05 : 0; // 集成复渲：0.16H 把袖筒顶出背线成深色方块，0.05H 只让筒顶薄薄贴过体表
    const backRy = backMode ? 0.82 : 1;
    const baseW = opts.stripeW ?? 0.09;
    for (let i = 0; i < n; i++) {
      let xc: number;
      let w: number;
      let ehM: any = edgeM;
      let etM: any = edgeM;
      if (isClown) {
        const lightEdgeM = mat(shade(p.belly ?? p.stripe, 1.12), 0.45);
        const tailEdgeM = mat(shade(p.stripe, 0.82), 0.55);
        ehM = lightEdgeM; etM = tailEdgeM;
        const f = n === 1 ? 0 : i / (n - 1);
        xc = L * (-0.27 + 0.46 * f);
        w = L * baseW * (1.3 - 0.55 * f);
      } else {
        const t = n === 1 ? -0.05 : -0.32 + i * (0.55 / (n - 1));
        xc = L * t * 0.5;
        w = L * baseW;
      }
      // stripeBandGroup 内部 boost 已取 1.06；backMode 时再做袖筒上移与 ry 收缩（下半身埋进体内）
      const grp = stripeBandGroup(L, H, D, xc, w, stripeM, ehM, etM, opts, tiltBase);
      if (backMode) {
        grp.children.forEach((ch: any) => {
          ch.position.y += backY + H * 0.0;
          ch.scale.x *= backRy;
        });
      }
      earlyStripe.push(grp);
    }
  } else if (isLateralGold) {
    // 黄尾金线提前占位（实际 tubes 在后段共用同一条路径生成并加入组根；此处仅保留标记位，见下）
    earlyStripe = [];
  }
  for (const s of earlyStripe) g.add(s);

  // 腹：下半身贴一层浅色薄壳（沿轮廓下移裁切，直接用小一号 lathe 的下半）
  const bellyProfile = [
    [0.02, -0.5], [0.3, -0.42], [0.55, -0.3], [0.75, -0.12], [0.9, 0.05], [0.99, 0.2],
  ].map(([r, x]) => new THREE.Vector2(r, x));
  const bellyGeo = new THREE.LatheGeometry(bellyProfile, 32);
  bellyGeo.rotateZ(Math.PI / 2);
  const belly = mesh(bellyGeo, bellyM, 0, -H * 0.1, 0);
  belly.scale.set(L * 0.97, H * 0.44, D * 0.47);
  g.add(belly);

  // 尾鳍与尾柄咬合：tail 组原点放在尾柄根部，鳍面向后展开并留 30% 重叠进身
  const tail = new THREE.Group();
  tail.position.set(L * 0.44, 0, 0);
  tail.name = 'tail';
  const tailStyle = opts.tailStyle ?? 'fork';
  const finSize = opts.finSize ?? 1;
  // 鳍厚比例化（审计整改）：所有 finFan 的 thick 调用点统一乘 clamp(D/0.38, 0.5, 1.2)
  const thickK = Math.min(1.2, Math.max(0.5, D / 0.38));
  if (isMoray) {
    // 海鳝无独立叉尾：尾组内只放一片嵌入连续长鳍尾段的小圆桨，动画摆动时不与长鳍脱节
    tail.add(finFan(L * 0.15 * finSize, H * 0.55 * finSize, 0.055 * thickK, finM, -L * 0.03, 0, 0, 0, 'round'));
  } else if (tailStyle === 'shark') {
    tail.add(finFan(L * 0.34 * finSize, H * 0.62 * finSize, 0.07 * thickK, finM, -L * 0.08, 0.06, 0, 0.22, 'shark'));
    const lower = finFan(L * 0.24 * finSize, H * 0.45 * finSize, 0.07 * thickK, finM, -L * 0.06, -0.05, 0, Math.PI - 0.3, 'shark');
    tail.add(lower);
  } else {
    if (isTang) {
      // 蓝吊尾鳍深色后缘：先在稍后位置放一片大一号的深色扇打底，主扇盖住其前部，只在后缘与上下尖露出一圈深边
      const darkTailM = mat(shade(p.fin ?? p.body, 0.45), 0.6);
      tail.add(finFan(L * 0.315 * finSize, H * 0.89 * finSize, 0.045 * thickK, darkTailM, -L * 0.062, 0, 0, 0, tailStyle === 'round' ? 'round' : 'fork'));
    }
    tail.add(finFan(L * 0.3 * finSize, H * 0.85 * finSize, 0.06 * thickK, finM, -L * 0.07, 0, 0, 0, tailStyle === 'round' ? 'round' : 'fork'));
  }
  tail.rotation.y = 0;
  g.add(tail);
  // 尾柄肌肉：把身-鳍交界补圆（短粗椎体）
  const ped = mesh(new THREE.CylinderGeometry(H * 0.09, H * 0.2, L * 0.14, 18), bodyM, L * 0.42, 0, 0);
  ped.rotation.z = Math.PI / 2;
  ped.scale.z = D / Math.max(0.05, H);
  g.add(ped);

  // 背鳍与臀鳍：贴着背线的小扇；物种特例在此换形（高帆/深裂/鲨鱼背），节点名与鳍条口径不变
  if (isMoray) {
    // 审计整改：海鳝连续鳍材质改深色 shade(body,0.62) 且鳍高系数 ×1.4（在 morayContinuousFin 参数）
    const morayFinM = mat(shade(p.body, 0.62), 0.6);
    g.add(morayContinuousFin(L, H, D, morayFinM, opts, 1.4));
    // 连续长鳍本身是静止挂在组根上的几何，不能直接挂 dorsal 名（poseAnim 按组根摆会把整条长鳍甩离体表）；
    // 故在背线中段另放一小段与长鳍顶线齐平的扇承接 dorsal 节点名，摆动时只在鳍褶内微晃、不脱节
    const dorsalSeg = finFan(L * 0.18, H * 0.5, 0.055 * thickK, morayFinM, -L * 0.16, H * 0.34, 0, 0.32, 'round');
    dorsalSeg.name = 'dorsal';
    g.add(dorsalSeg);
    // 体表浅色斑点：3 枚扁 blob 沿侧线确定性位置，色 belly 提亮
    const spotM2 = mat(shade(p.belly ?? p.body, 1.12), 0.5);
    for (let i = 0; i < 3; i++) {
      const x = L * (-0.18 + i * 0.18);
      const { ry, rz } = bodyRadii(x, L, H, D, opts);
      for (const s of [-1, 1]) {
        g.add(blob(H * 0.22, H * 0.1, rz * 0.14, spotM2, x, ry * (0.1 - i * 0.08), s * rz * 1.0));
      }
    }
  } else {
    let dorsal;
    let anal;
    let dw;
    let dh;
    let dt = 0.05 * thickK;
    let aw;
    let ah;
    if (isAngelfish) {
      // 神仙鱼：背鳍大幅增高并后延、臀鳍同步对称加高——根下沉进体、扇高放大才越得过背线
      // （round 扇的可见高度只有参数的约四分之一，须按可见高度反推参数）
      dw = L * 0.32; dh = H * 1.35;
      dorsal = finFan(dw, dh, dt, finM, -L * 0.2, H * 0.14, 0, 0.62, 'round');
      aw = L * 0.3; ah = H * 1.2;
      anal = finFan(aw, ah, dt, finM, L * 0.1, -H * 0.14, 0, Math.PI - 0.62, 'round');
    } else if (isLobed) {
      // 腔棘鱼：双背鳍团间距加宽（第二团 x 再后移 0.08L），前团承 dorsal 节点名；
      // 尾组中叶加一枚小号 round 扇（见 tail 段后补，见下 anal 处）
      dw = L * 0.15; dh = H * 1.05;
      dorsal = finFan(dw, dh, dt, finM, -L * 0.16, H * 0.3, 0, 0.68, 'round');
      const rear = finFan(L * 0.16, H * 0.95, dt, finM, L * 0.02 + L * 0.08, H * 0.3, 0, 0.18, 'round');
      addFinRays(rear, L * 0.16, H * 0.95, dt, rayM);
      g.add(rear);
      aw = L * 0.15; ah = H * 0.3;
      anal = finFan(aw, ah, dt, finM, L * 0.16, -H * 0.42, 0, Math.PI - 0.35, 'round');
    } else if (isSharkDetail) {
      // 鲨鱼：背鳍改 'shark' 样式并加高 dh=H*0.72（审计口径）
      dw = L * 0.22; dh = H * 0.72; dt = 0.055 * thickK;
      dorsal = finFan(dw, dh, dt, finM, -L * 0.1, H * 0.2, 0, 0.4, 'shark');
      aw = L * 0.15; ah = H * 0.3;
      anal = finFan(aw, ah, 0.05 * thickK, finM, L * 0.16, -H * 0.42, 0, Math.PI - 0.35, 'round');
    } else {
      dw = L * 0.2; dh = H * 0.42;
      dorsal = finFan(dw, dh, dt, finM, -L * 0.05, H * 0.4, 0, 0.35, 'round');
      aw = L * 0.15; ah = H * 0.3;
      anal = finFan(aw, ah, dt, finM, L * 0.16, -H * 0.42, 0, Math.PI - 0.35, 'round');
    }
    dorsal.name = 'dorsal';
    g.add(dorsal);
    g.add(anal);
    addFinRays(dorsal, dw, dh, dt, rayM);
    addFinRays(anal, aw, ah, dt, rayM);
    if (isLobed) {
      // 腔棘鱼尾部中叶小鳍：小号 round 扇于中线。必须挂进 tail 组（原点在 L*0.44）：
      // 挂根组时尾摆会把中叶与尾扇根部撕开，挂组内局部坐标归零则整扇随摆保住三叶轮廓。
      const midFin = finFan(L * 0.14, H * 0.34, 0.045 * thickK, finM, 0, 0, 0, 0, 'round');
      tail.add(midFin);
    }
  }

  // 胸鳍：两侧各一，根部贴在鳃盖下缘（头部约 1/3 处），向后下扇
  for (const s of [-1, 1]) {
    if (isLobed) {
      // 腔棘鱼肉叶鳍：短柄（体色、带肉感）自体侧伸出，末端接圆形扇；组仍名 pecL/pecR 供 poseAnim 摆
      const pec = new THREE.Group();
      pec.position.set(-L * 0.34, -H * 0.15, s * D * 0.3);
      pec.rotation.y = s * 0.5;
      pec.name = s < 0 ? 'pecL' : 'pecR';
      pec.add(limbSegment([0, 0, 0], [-L * 0.02, -H * 0.05, s * D * 0.1], H * 0.055, bodyM));
      pec.add(finFan(L * 0.13 * 1.25, H * 0.55 * 1.25, 0.045 * thickK, finM, -L * 0.02, -H * 0.05, s * D * 0.12, -0.9, 'round'));
      g.add(pec);
    } else if (isSharkDetail) {
      // 鲨鱼胸鳍加长镰形：扇拉长、根略后移，尖向后下方收
      const pec = finFan(L * 0.22, H * 0.42, 0.05 * thickK, finM, -L * 0.36, -H * 0.16, s * D * 0.34, -0.95 + (s < 0 ? 0.15 : -0.08), 'round');
      pec.rotation.y = s * 0.5;
      pec.name = s < 0 ? 'pecL' : 'pecR';
      g.add(pec);
    } else {
      const pec = finFan(L * 0.16, H * 0.32, 0.045 * thickK, finM, -L * 0.34, -H * 0.18, s * D * 0.36, -0.75 + (s < 0 ? 0.18 : -0.1), 'round');
      pec.rotation.y = s * 0.5;
      pec.name = s < 0 ? 'pecL' : 'pecR';
      g.add(pec);
    }
  }
  if (isLobed) {
    // 腹鳍同为肉叶：短柄自腹侧伸出接圆扇，与胸鳍成对（腔棘鱼的陆生四肢雏形）
    for (const s of [-1, 1]) {
      g.add(limbSegment([L * 0.06, -H * 0.32, s * D * 0.15], [L * 0.04, -H * 0.43, s * D * 0.25], H * 0.05, bodyM));
      g.add(finFan(L * 0.11 * 1.25, H * 0.42 * 1.25, 0.045 * thickK, finM, L * 0.04, -H * 0.43, s * D * 0.25, -1.25, 'round'));
    }
  }

  // 条纹环带已前移到腹壳之前生成（见 buildFish 开头）；此处只处理黄尾金线与尾柄侧斑
  if (isLateralGold && stripeM) {
    // 黄尾：单条时不做环带，改沿侧线一条金色长条——管心内埋只露浅盖，呈扁平贴鳞的金线而非突起的管
    for (const t of lateralTube(L, H, D, stripeM, opts, -0.3, 0.44, 0.055, 0.03, 0.9)) g.add(t);
    // 尾柄侧斑（审计整改：lateralStripe 分支加一枚尾柄侧斑 blob，色 shade(fin,0.7)）
    const spotM = mat(shade(p.fin ?? p.body, 0.7), 0.55);
    for (const s of [-1, 1]) {
      const x = L * 0.36;
      const { ry, rz } = bodyRadii(x, L, H, D, opts);
      g.add(blob(H * 0.16, H * 0.11, rz * 0.12, spotM, x, ry * 0.12, s * rz * 1.0));
    }
  }

  // 通则细节：侧线（鳃后至尾柄、根粗梢细）与鳃盖缝。鲨鱼的侧线由侧棱承担、黄尾由金线承担，不重复叠画。
  const lineM = mat(shade(p.body, 0.55), 0.6);
  if (isSharkDetail) {
    // 侧线棱：沿体侧后半一道低棱（鲨鱼尾柄侧棱的体侧延伸）
    const ridgeM = mat(shade(p.body, 0.72), 0.55);
    for (const t of lateralTube(L, H, D, ridgeM, opts, -0.02, 0.44, 0.032, 0.018)) g.add(t);
  } else if (!isLateralGold) {
    for (const t of lateralTube(L, H, D, lineM, opts, -0.28, 0.44, 0.04, 0.016)) g.add(t);
  }
  if (isSharkDetail) {
    // 鲨鱼五道鳃裂：五条细深弧自鳃盖后缘平行排开，代替单道缝
    const slitM = mat(shade(p.body, 0.48), 0.65);
    for (let i = 0; i < 5; i++) {
      for (const t of gillArcs(L, H, D, -L * 0.36 + i * L * 0.03, slitM, opts, 0.8)) g.add(t);
    }
  } else {
    const gillM = mat(shade(p.body, 0.5), 0.65);
    for (const t of gillArcs(L, H, D, -L * 0.3, gillM, opts, 1)) g.add(t);
  }

  /* ---------- 按 feature 的物种特征 ---------- */
  if (F === 'spikes') {
    // 河豚（审计整改）：刺 22 根、加长加粗、改深色 shade(body,0.55) 在黄身上看得见尖
    const rng = mulberry32(20261211);
    const spikeM = mat(shade(p.body, 0.55), 0.6);
    let placed = 0;
    let guard = 0;
    while (placed < 22 && guard++ < 400) {
      const x = L * (-0.38 + rng() * 0.76);
      const th = (rng() * 2 - 1) * 2.45;
      if (Math.abs(th) > 2.35) continue;
      const { ry, rz } = bodyRadii(x, L, H, D, opts);
      const sy = Math.cos(th);
      const sz = Math.sin(th);
      let ny = sy / Math.max(ry, 0.01);
      let nz = sz / Math.max(rz, 0.01);
      const nl = Math.hypot(ny, nz) || 1;
      ny /= nl;
      nz /= nl;
      const len = H * (0.13 + rng() * 0.08);
      g.add(coneAt(
        [x, ry * sy * 0.8, rz * sz * 0.8],
        [x + (rng() - 0.5) * L * 0.02, ry * sy + ny * len, rz * sz + nz * len],
        H * 0.038,
        spikeM,
      ));
      placed++;
    }
  }

  if (isTang) {
    // 蓝吊标志（审计整改：刺鞘放大小一号）：长 ×1.8、基半径 0.035，尖朝后
    const keelM = mat(0xf5f2e8, 0.4);
    for (const s of [-1, 1]) {
      const { rz } = bodyRadii(L * 0.36, L, H, D, opts);
      g.add(coneAt([L * 0.35, 0, s * rz * 0.72], [L * 0.35 + L * 0.12 * 1.8, H * 0.02, s * (rz * 0.72 + D * 0.045 * 1.8)], 0.035, keelM));
    }
  }

  if (F === 'photophores') {
    // 灯笼鱼（审计整改）：双列发光点——主列 + 第二排（y 偏移 -0.16H、x 错位半个间距、半径 ×0.8）
    const phM = mat(0xcfeaff, 0.3, { emissive: new THREE.Color(0x8fc9ff), emissiveIntensity: 1.1 });
    const phi = 1.0; // 约 57°：腹侧偏下、侧面图可逐颗数清
    for (let i = 0; i < 7; i++) {
      const x = L * (-0.26 + i * 0.1);
      const { ry, rz } = bodyRadii(x, L, H, D, opts);
      for (const s of [-1, 1]) {
        g.add(blob(H * 0.045, H * 0.045, H * 0.03, phM, x, -ry * Math.sin(phi) * 1.02, s * rz * Math.cos(phi) * 1.02));
      }
    }
    // 第二排错开半步、更低更小
    for (let i = 0; i < 6; i++) {
      const x = L * (-0.26 + (i + 0.5) * 0.1);
      const { ry, rz } = bodyRadii(x, L, H, D, opts);
      for (const s of [-1, 1]) {
        g.add(blob(H * 0.045 * 0.8, H * 0.045 * 0.8, H * 0.03 * 0.8, phM, x, -ry * Math.sin(phi) * 1.02 - H * 0.16, s * rz * Math.cos(phi) * 1.02));
      }
    }
  }

  if (F === 'crest') {
    // 皇带鱼（审计整改）：红冠刺加长（长 H*0.24、基半径 H*0.06、颜色 0xd94f3d）、背鳍丝 5 根最长 H*0.85
    const redM = mat(0xd94f3d, 0.5);
    for (let i = 0; i < 6; i++) {
      const x = L * (-0.44 + i * 0.028);
      const { ry } = bodyRadii(x, L, H, D, opts);
      g.add(coneAt([x, ry * 0.66, 0], [x + L * 0.012, ry + H * 0.24, 0], H * 0.06, redM));
    }
    const bases = [[-0.14, 0.44], [-0.1, 0.44], [-0.06, 0.47], [-0.02, 0.49], [0.02, 0.48]];
    const tips = [[-0.28, 0.95], [-0.21, 1.06], [-0.14, 1.13], [-0.06, 1.1], [0.0, 1.0]];
    for (let i = 0; i < 5; i++) {
      g.add(limbSegment([L * bases[i][0], H * bases[i][1], 0], [L * tips[i][0], H * tips[i][1], 0], Math.max(0.008, L * 0.004), finM));
    }
  }

  if (F === 'lure') {
    // 安康鱼（审计整改）：钓竿管半径 ×1.8、发光球 H*0.16 下移到竿端 H*0.78-0.12H、加口角两枚外探针牙（小一号）
    const rodTop = bodyRadii(-L * 0.3, L, H, D, opts).ry;
    const rodM = mat(shade(p.body, 0.55), 0.6);
    const pts = [[-L * 0.3, rodTop * 0.5, 0], [-L * 0.33, H * 0.78, 0], [-L * 0.42, H * 0.9, 0], [-L * 0.52, H * 0.78, 0]];
    g.add(taperedTube(pts, (t) => H * (0.045 - 0.028 * t) * 1.8, rodM, 32, 8));
    const bulbM = mat(0xd8f2ff, 0.25, { emissive: new THREE.Color(0xa8ddff), emissiveIntensity: 1.3 });
    const lureBulb = blob(H * 0.16, H * 0.16, H * 0.16, bulbM, -L * 0.53, H * 0.78 - H * 0.12, 0);
    lureBulb.name = 'lure'; // poseAnim 按名脉冲发光球，示意诱饵明灭
    g.add(lureBulb);
    const toothM = mat(0xf5f2e8, 0.35);
    for (const s of [-1, 1]) {
      g.add(coneAt([-L * 0.66, -H * 0.24, s * D * 0.12], [-L * 0.9, -H * 0.02, s * D * 0.12], H * 0.032, toothM));
    }
  }

  if (F === 'fangs') {
    // 蝰鱼 fangtooth（审计整改）：牙根下颌缘 (-0.68L,-0.28H)、牙尖 (-0.90L,+0.50H) 高过吻端头顶轮廓——
    // 集成复渲发现旧尖点埋在头部内（头半高于尖点y），侧面完全读不出牙；新尖点探出体表约 0.17H，
    // 象牙色 0xf5ead0；保留下颌扁球。
    g.add(blob(L * 0.06, H * 0.09, D * 0.2, mat(shade(p.body, 0.6), 0.6), -L * 0.8, -H * 0.36, 0));
    const toothM = mat(0xf5ead0, 0.3);
    for (const s of [-1, 1]) {
      g.add(coneAt([-L * 0.68, -H * 0.28, s * D * 0.14], [-L * 0.90, H * 0.50, s * D * 0.15], H * 0.05, toothM));
    }
  }

  if (isSharkDetail) {
    const darkM = mat(shade(p.body, 0.5), 0.65);
    // 鼻孔：一对小深点落在吻侧下方的体表上（按轮廓取 Z 贴面，埋深了只会剩一团暗影）
    const nosRz = bodyRadii(-L * 0.55, L, H, D, opts).rz;
    for (const s of [-1, 1]) {
      g.add(blob(H * 0.04, H * 0.028, D * 0.035, darkM, -L * 0.55, -H * 0.12, s * nosRz * 0.97));
    }
    // 尾柄上下棱：沿尾柄背腹各一道低棱，鲨鱼尾柄的标志性收尾（ped 圆柱本身没有这条棱）
    const keelM = mat(shade(p.body, 0.78), 0.55);
    for (const sg of [-1, 1]) {
      const pts: any[] = [];
      for (let i = 0; i <= 6; i++) {
        const x = L * (0.26 + i * (0.2 / 6));
        pts.push([x, sg * bodyRadii(x, L, H, D, opts).ry * 0.9, 0]);
      }
      g.add(taperedTube(pts, (t) => H * (0.038 - 0.018 * t), keelM, 32, 8));
    }
    // 齿列（审计整改）：放大牙锥（基半径 H*0.055、长 H*0.16）移到侧面可见（z=±D*0.30、牙尖探出嘴裂线以下）
    const toothM = mat(0xf7f3e6, 0.35);
    for (let i = -2; i <= 2; i++) {
      const z = i * D * 0.12;
      g.add(coneAt([-L * 0.72, -H * 0.08, z], [-L * 0.88, -H * 0.08 - H * 0.16, z * 1.05], H * 0.055, toothM));
    }
    for (const s of [-1, 1]) {
      const zSide = s * D * 0.30;
      g.add(coneAt([-L * 0.68, -H * 0.06, zSide * 0.85], [-L * 0.82, -H * 0.06 - H * 0.16, zSide], H * 0.055, toothM));
    }
  }

  /* 眼睛（审计整改：比例化并用 bodyRadii 反查嵌入三分之一）：
   * 直径 = clamp(H*0.17, 0.09, 0.22) * eyeScale；中心 z = rz - eyeR*0.35（嵌入三分之一），杜绝鼓眼珠。 */
  const eyeM = mat(0x14181f, 0.22);
  const hiM = mat(0xffffff, 0.18);
  const eyeScale = opts.eyeScale ?? 1;
  const eyeD = Math.min(0.22, Math.max(0.09, H * 0.17)) * eyeScale;
  const eyeR = eyeD * 0.5;
  const eyeX = -L * 0.4;
  const eyeY = H * 0.13;
  const eyeRz = bodyRadii(eyeX, L, H, D, opts).rz;
  // 中心 z = rz - eyeR*0.35：眼睛半径有约三分之一埋进体表，不鼓眼珠
  const eyeCenterZ = Math.max(0.01, eyeRz - eyeR * 0.35);
  for (const s of [-1, 1]) {
    // blob 参数是半径：rx=ry=eyeR，rz 半径取 eyeR*0.72
    g.add(blob(eyeR, eyeR, eyeR * 0.72, eyeM, eyeX, eyeY, s * eyeCenterZ));
    // 高光按比例：半径取 eyeR*0.36，置于眼面外侧上方（凸出眼面约 0.35*eyeR）
    g.add(blob(eyeR * 0.36, eyeR * 0.36, eyeR * 0.3, hiM, eyeX - eyeR * 0.18, eyeY + eyeR * 0.28, s * (eyeCenterZ + eyeR * 0.72)));
  }
  // 嘴（审计整改：Torus 细弯管嘴裂，色 shade(body,0.5）；位置在吻端下侧）
  const mouthStyle: string = opts.mouth ?? ((F === 'spikes') ? 'o' : (F === 'lure' || F === 'fangs' || isSharkDetail) ? 'fierce' : 'smile');
  // 头端轴向真值（河豚 round 压缩后吻端后撤，嘴部附件须跟着走，否则 o 环与下颌影脱离头部悬空）
  const headAxialMax = Math.max(...profilePoints(opts).map((q) => q[1]));
  const mouthM = mat(shade(p.body, 0.5), 0.6);
  const lipBlob = blob(L * 0.035, H * 0.06, D * 0.16, mat(p.belly ?? p.body, 0.6), -L * 0.49, -H * 0.05, 0);
  g.add(lipBlob);
  if (mouthStyle !== 'none') {
    if (mouthStyle === 'o') {
      // 河豚小圆环：直径 H*0.14 位于吻尖
      const ringR = H * 0.07;
      const ring = mesh(new THREE.TorusGeometry(ringR, H * 0.016, 8, 20), mouthM, -headAxialMax * L - L * 0.02, -H * 0.1, 0);
      ring.rotation.y = Math.PI / 2;
      g.add(ring);
    } else if (mouthStyle === 'fierce') {
      // fierce 宽弧：半径向量覆盖 L*0.12（鲨鱼侧面可见），锚点在下颌缘；其余鱼同理略小
      const arcR = isSharkDetail ? Math.max(H * 0.085, L * 0.12) : Math.max(H * 0.085, L * 0.09);
      const tube = Math.max(0.008, H * 0.016);
      const arc = mesh(new THREE.TorusGeometry(arcR, tube, 8, 24, 1.15), mouthM, -L * 0.86, -H * 0.16, 0);
      arc.rotation.set(0, Math.PI / 2, Math.PI * 0.92);
      g.add(arc);
      // 侧面补弧（让嘴裂在侧视图中可见到颊侧）
      for (const s of [-1, 1]) {
        const cheekZ = bodyRadii(-L * 0.74, L, H, D, opts).rz * 0.97;
        const sideArc = mesh(new THREE.TorusGeometry(arcR * 0.82, tube, 8, 20, 0.9), mouthM, -L * 0.74, -H * 0.18, s * cheekZ);
        sideArc.rotation.set(0, 0, -0.5);
        g.add(sideArc);
      }
    } else {
      // smile：细弧（管径 H*0.016，半径 H*0.085）
      const arcR = H * 0.085;
      const tube = Math.max(0.008, H * 0.016);
      const arc = mesh(new THREE.TorusGeometry(arcR, tube, 8, 20, 1.8), mouthM, -L * 0.92, -H * 0.14, 0);
      arc.rotation.set(0, Math.PI / 2, Math.PI * 0.6);
      g.add(arc);
    }
  }
  // 一小团下颌阴影（保留旧口径）：压到下颌缘骑跨面线，侧面图里读作唇环下方的下颌影
  g.add(blob(L * 0.055, H * 0.09, D * 0.19, mat(shade(p.body, 0.55), 0.65), -headAxialMax * L + L * 0.15, -H * 0.36, 0));
  return g;
}

/** 鲨鱼（审计整改）：通用鱼体 + 鲨鱼异形尾 + shark 分物种轮廓；背鳍/齿列/五鳃裂细节由 sharkDetail 开关带入。 */
export function buildShark(p: any, opts: any = {}) {
  return buildFish(p, { height: 0.66, depth: 0.44, tailStyle: 'shark', profile: 'shark', ...opts });
}
