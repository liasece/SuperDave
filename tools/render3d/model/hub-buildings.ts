import { crestAt } from './tiles.ts';
/**
 * hub-buildings.ts — 据点功能建筑组件：入口大牌、九栋功能建筑（装备商店、武器工坊、护符摊、
 * 材料行、图鉴书屋、任务板、出海码头、相机馆、养鱼场入口、游戏厅、寿司店、睡觉牌、村庄入口）
 * 与渡口牌，供据点场景按统一契约逐件摆放。
 *
 * 与村庄建筑（village-buildings.ts）分工：村庄建筑是海底居民小屋，据点建筑是地面横街的
 * 商铺。两者共用同一套拼合契约（根组原点在地面中心、正面朝 +Z、确定性 seed、
 * 可动节点只用约定名），但形制与配色各走各的：据点九栋是木框立面加分层檐顶的大店面，
 * 身份靠各自门头陈设读出来——氧气瓶架、锻造焰窗、护符布幡、料筐秤台、书架橱窗、
 * 告示板、码头吊灯与绞盘、小屋海面窗、鱼缸立牌、灯球招牌、寿司卷招牌、月亮牌与灯塔渡口。
 *
 * 拼合契约（本文件单方面保证，与 village-buildings.ts 同口径）：
 * - 根组原点在地面中心 (0,0,0)，+Y 向上，正面朝 +Z（相机侧），底部贴 y=0。
 * - 全部确定性：无 Math.random，变化只来自 opts.seed 派生的线性同余序列。
 * - 可动节点只用约定名：hubSmoke / hubGlowN / hubNeon / hubForge / hubSign /
 *   hubFlag / hubFan / hubWave；其余部件一律匿名，poseAnim 据此补规则即可。
 * - 招牌只做空白 plank 不做文字几何：建筑横牌白板中心固定在建筑高度约 51%、
 *   宽占建筑宽 42%（与村庄居民建筑同一口径），文字由场景层按相对位置用 Canvas
 *   叠加，几何侧不预留别的口径。入口大牌横牌中心约高度 68%，渡口牌横牌中心约
 *   高度 62%。所有建筑宽 1.88、高约 1.95（码头小屋矮一截），拼村时按包围盒
 *   宽高比摆放即可，横牌位置已由本文件写进 hubSignAnchor 供规格透传。
 */
import * as THREE from 'three';
import { mat, mesh, blob, stone, fin, finFan, taperedTube, latheMesh, limbSegment } from './base.ts';
import { CRAFT, craftBox, stripBox, stoneFooting, hipRoof, windowUnit, doorUnit, signBoard, hangingPlanter } from './craft.ts';

/* ---------- 构件小工具（都直接挂 parent，坐标为 parent 本地系） ---------- */
function addBox(parent: THREE.Group, w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number, rz = 0) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  m.rotation.z = rz;
  parent.add(m);
  return m;
}

function addCyl(parent: THREE.Group, rTop: number, rBottom: number, h: number, material: THREE.Material, x: number, y: number, z: number, seg = 16) {
  const m = mesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), material, x, y, z);
  parent.add(m);
  return m;
}

/** 方窗：统一交给 craft.windowUnit，窗套、窗台、窗棂、花箱只有一份实现。 */
function rectWindow(parent: THREE.Group, x: number, y: number, z: number, w: number, h: number, frameMat: THREE.Material, glowColor = 0xffb257, intensity = 1.6, bars: 'cross' | 'vbars' | 'none' = 'cross') {
  return windowUnit(parent, { x, y, z, w, h, frame: frameMat, glowColor, intensity, bars });
}

/** 空白招牌：几何外沿严格等于 w×h，外部叠字规格按这个尺寸换算，板面不得外扩。 */
function namePlank(w: number, h: number, faceMat: THREE.Material, frameMat: THREE.Material, nails = false, seams = false) {
  return signBoard(w, h, faceMat, frameMat, nails, seams);
}

/** 烟气组 hubSmoke：原点在烟口，3 个半透明浅灰球沿漂移方向串升（与村庄 vSmoke 同口径）。 */
function smoke(parent: THREE.Group, x: number, y: number, z: number, drift = 0.09) {
  const g = new THREE.Group();
  g.name = 'hubSmoke';
  g.position.set(x, y, z);
  parent.add(g);
  for (let i = 0; i < 3; i++) {
    const sm = mat(0xdfe5ea, 0.95, { transparent: true, opacity: 0.5 - i * 0.13, depthWrite: false });
    g.add(blob(0.065 + i * 0.03, 0.055 + i * 0.025, 0.06 + i * 0.028, sm, drift * i * 1.6, 0.07 + i * 0.17, i % 2 ? 0.025 : -0.015));
  }
  return g;
}

/** 小灯球组 hubGlowN：灯身本体外罩一层半透明晕球，晕球单成命名组供呼吸脉冲。 */
function glowBall(parent: THREE.Group, name: string, x: number, y: number, z: number, bodyColor = 0xffc06a, r = 0.075) {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  g.add(blob(r, r * 1.08, r, mat(bodyColor, 0.35, { emissive: 0xff9a3c, emissiveIntensity: 1.8 }), 0, 0, 0));
  g.add(blob(r * 2.1, r * 2.1, r * 2.1, mat(0xffc98a, 1, { transparent: true, opacity: 0.16, depthWrite: false, emissive: 0xff9a3c, emissiveIntensity: 0.6 }), 0, 0, 0));
  return g;
}

/** 墙脚小石/贝点缀：扁球石头加一枚扇贝，石头压住墙根避免建筑像浮在地上。 */
function footDressing(parent: THREE.Group, cx: number, cz: number, stoneM: THREE.Material, shellM: THREE.Material) {
  parent.add(stone(0.11, 0.055, 0.08, stoneM, cx, 0.035, cz));
  const shell = blob(0.05, 0.042, 0.02, shellM, cx + 0.09, 0.05, cz + 0.04);
  shell.rotation.z = 0.5;
  parent.add(shell);
}

/* ============================================================
 * 据点功能建筑共用骨架
 * ============================================================ */

/**
 * 配色派生：每栋只登记「墙面主色 / 屋顶主色 / 门色」三个基色，亮面与阴影面
 * 由 tierTone() 统一派生。亮面向奶油白提、阴影面压进靛青紫，这样十四栋的
 * 明度和饱和度天然成族，换色只改一个基色，也不会再出现某一栋单独偏灰发黑。
 * palette 覆盖仍认旧的 light/main/dark/roofLight/roofMain/roofDark 键。
 */
const CREAM_TINT = new THREE.Color(0xfff4de);
const INDIGO_TINT = new THREE.Color(0x3b3464);
function tierTone(base: number) {
  const c = new THREE.Color(base);
  return {
    light: c.clone().lerp(CREAM_TINT, 0.2).getHex(),
    main: c.getHex(),
    dark: c.clone().lerp(INDIGO_TINT, 0.46).multiplyScalar(0.92).getHex(),
  };
}
function roofTone(base: number) {
  const c = new THREE.Color(base);
  return {
    light: c.clone().lerp(CREAM_TINT, 0.30).getHex(),
    main: c.getHex(),
    dark: c.clone().lerp(INDIGO_TINT, 0.44).multiplyScalar(0.84).getHex(),
  };
}
function hubPreset(wallW: number, wallH: number, wallD: number, tiers: number, wallBase: number, roofBase: number, door: number) {
  const wall = tierTone(wallBase);
  const roof = roofTone(roofBase);
  return {
    wallW, wallH, wallD, tiers, door, doorX: 0,
    light: wall.light, main: wall.main, dark: wall.dark,
    roofLight: roof.light, roofMain: roof.main, roofDark: roof.dark,
  };
}

/**
 * 十四栋的基色：暖杏（装备/寿司）、薰衣草（工坊/相机）、海盐薄荷（护符/养鱼场/
 * 村庄）、清透海蓝（材料/码头）、奶油与纸黄（书屋/告示/陆地农场）、靛紫
 * （游戏厅/睡觉）。门色统一走暖木，把整条街串成同一套木作。
 */
const HUB_PRESETS: Record<string, any> = {
  shop: hubPreset(1.88, 1.06, 0.78, 3, 0xe8ac70, 0xec5b42, 0x7a5240),
  workshop: hubPreset(1.88, 1.06, 0.78, 3, 0x9c8ac9, 0x6d5fa8, 0x564a72),
  amulet: hubPreset(1.88, 1.06, 0.78, 3, 0x8fd2c2, 0x58a6b8, 0x70503a),
  material: hubPreset(1.88, 1.06, 0.78, 3, 0xd9c08f, 0x1d90ae, 0x7a5642),
  codex: hubPreset(1.88, 1.06, 0.78, 3, 0xe9cfa6, 0x6756c1, 0x6f4f38),
  board: hubPreset(1.88, 1.06, 0.78, 3, 0xf0dcb0, 0x72b8ae, 0x765846),
  // 码头小屋矮一截：两层屋顶，吊灯与绞盘在门前读出「出海口」
  dock: hubPreset(1.88, 0.92, 0.78, 2, 0x86bdd6, 0x147ab1, 0x4f5f6c),
  camera: hubPreset(1.88, 1.06, 0.78, 3, 0xe3a9a2, 0x8c72b2, 0x6d4c59),
  farm: hubPreset(1.88, 1.06, 0.78, 3, 0x9ad7b8, 0x109a74, 0x5f4c36),
  arcade: hubPreset(1.88, 1.06, 0.78, 3, 0x6f6aa8, 0x504a8a, 0x3b3661),
  restaurant: hubPreset(1.88, 1.06, 0.78, 3, 0xf0a374, 0xd96a5d, 0x6f4737),
  sleep: hubPreset(1.88, 1.06, 0.78, 3, 0x938ac6, 0x615a99, 0x4b4473),
  village: hubPreset(1.88, 1.06, 0.78, 3, 0x82c8b4, 0x199aaf, 0x4c5c4c),
  // 陆地农场入口小屋：麦黄墙配赭色屋顶，与养鱼场的薄荷墙拉开陆水之分
  landfarm: hubPreset(1.88, 1.06, 0.78, 3, 0xe2c179, 0xc07832, 0x6d5134),
};

/** 屋顶总高：与 shared hipRoof 的实际几何同源，招牌牌心 51% 才落得准。
 *  三层形制是「下层腰檐 + 上层小屋面」，两层形制是一整坡大屋顶。 */
export function hubTotalHeight(cfg: any) {
  return cfg.wallH + (cfg.tiers === 3 ? 0.91 : 0.76);
}

// 码头只有两层屋顶。使用与实际木牌同一组几何尺寸，避免字体落在屋檐上。
export function hubSignAnchor(variant: string) {
  const cfg = HUB_PRESETS[variant] || HUB_PRESETS.shop;
  return { x: cfg.doorX, y: hubTotalHeight(cfg) * 0.51, w: (cfg.wallW + 0.42) * 0.42, h: 0.22 };
}

/**
 * 据点功能建筑骨架：石基、竖板墙、分层收分屋顶、居中拱门、双暖光窗与空白横牌 plank
 * 五层共用，与 village-buildings.ts 的居民建筑骨架同语言；变体只在门头陈设、侧墙
 * 身份件与墙边堆物上分化（氧气瓶架 / 焰窗锻台 / 护符布幡 / 料筐秤 / 书橱窗 / 告示板 /
 * 吊灯绞盘 / 海面窗 / 鱼缸立牌 / 灯球招牌 / 寿司卷 / 月亮牌 / 渡口灯塔）。
 * opts.variant 认 shop/workshop/amulet/material/codex/board/dock/camera/farm/landfarm/
 * arcade/restaurant/sleep/village 十四栋；未知变体退回 shop 形制并补齐尺寸，避免整栋塌成 NaN。
 */
export function buildHubBuilding(variant: string, p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const cfg: any = { ...(HUB_PRESETS[variant] || HUB_PRESETS.shop) };
  // palette 传入时覆盖色档：认 wall/roof 主色与 light/dark 明暗档，别名一并兜底
  const pal = p.palette;
  if (pal && typeof pal === 'object') {
    if (pal.wall ?? pal.main ?? pal.wallMain) cfg.main = pal.wall ?? pal.main ?? pal.wallMain;
    if (pal.roof ?? pal.roofMain) cfg.roofMain = pal.roof ?? pal.roofMain;
    if (pal.light ?? pal.wallLight) cfg.light = pal.light ?? pal.wallLight;
    if (pal.dark ?? pal.wallDark) cfg.dark = pal.dark ?? pal.wallDark;
    if (pal.roofLight) cfg.roofLight = pal.roofLight;
    if (pal.roofDark ?? pal.darkRoof) cfg.roofDark = pal.roofDark ?? pal.darkRoof;
    if (pal.door) cfg.door = pal.door;
  }
  if (p.wall) cfg.main = p.wall;
  if (p.roof) cfg.roofMain = p.roof;

  const lightM = mat(cfg.light, 0.75);
  const mainM = mat(cfg.main, 0.8);
  const darkM = mat(cfg.dark, 0.85);
  const roofLightM = mat(cfg.roofLight, 0.78);
  const roofMainM = mat(cfg.roofMain, 0.82);
  const roofDarkM = mat(cfg.roofDark, 0.86);
  const trimM = mat(0xa5764f, 0.76);
  const trimLightM = mat(0xf2d9ae, 0.7);
  const stoneLightM = mat(0xbac2c6, 0.95);
  const stoneDarkM = mat(0x8d99a2, 0.95);
  const ropeM = mat(CRAFT.rope, 0.85);

  const wallW = cfg.wallW, wallH = cfg.wallH, wallD = cfg.wallD;
  const frontZ = wallD / 2;
  const wallBottom = 0.14;
  const wallTop = wallBottom + wallH;

  /* --- 石基座：两级叠石（下级深色宽、上级浅色收分），墙脚一排错位扁石压地 ------ */
  stoneFooting(g, {
    w: wallW, d: wallD, front: frontZ, light: stoneLightM, dark: stoneDarkM,
    doorX: cfg.doorX, doorHalf: 0.34, top: 0.145,
  });

  /* --- 木板墙：上段竖向雨淋板、下段横向墙裙、腰线分界，四角圆角角柱把墙体收住 ------- */
  g.add(craftBox(wallW, wallH, wallD, mainM, 0, wallBottom + wallH / 2, 0, 0.02));
  const plankCount = Math.max(5, Math.floor(wallW / 0.3));
  const plankW = wallW / plankCount;
  for (let i = 0; i < plankCount; i++) {
    const px = -wallW / 2 + plankW * (i + 0.5);
    g.add(stripBox(plankW - 0.026, wallH * 0.7, 0.05, i % 3 === 1 ? lightM : mainM,
      px, wallBottom + wallH * 0.63, frontZ + Math.sin(i * 2.1 + wallW) * 0.004));
  }
  for (let i = 0; i < 2; i++) {
    g.add(stripBox(wallW - 0.06, wallH * 0.09, 0.05, darkM,
      0, wallBottom + 0.07 + i * 0.105, frontZ + 0.004));
  }
  g.add(craftBox(wallW + 0.03, 0.045, 0.07, trimM, 0, wallBottom + wallH * 0.29, frontZ + 0.018, 0.014));
  for (const sx of [-1, 1]) {
    g.add(craftBox(0.1, wallH + 0.02, 0.12, trimM, sx * (wallW / 2 - 0.05), wallBottom + wallH / 2, frontZ - 0.03, 0.02));
    for (const pz of [-0.22, 0.22]) {
      g.add(stripBox(0.04, wallH - 0.06, 0.16, pz > 0 ? darkM : mainM, sx * (wallW / 2 + 0.005), wallBottom + wallH / 2, pz));
    }
  }
  g.add(craftBox(wallW + 0.05, 0.075, 0.1, trimLightM, 0, wallTop - 0.045, frontZ - 0.005, 0.02)); // 墙顶压梁
  g.add(craftBox(wallW + 0.05, 0.06, 0.09, trimM, 0, wallBottom + 0.032, frontZ + 0.002, 0.016)); // 墙脚地梁

  /* --- 屋顶：三层形制走重檐（下层腰檐托起上层小屋面），两层形制走一整坡大屋顶；
   * 檐板外挑、檐下露出三根方椽、正坡铺筒瓦，山墙不再是一个个梯形盒子 ---------- */
  const eaveY = wallTop - 0.02;
  const roofW = wallW + 0.32;
  const roofD = wallD + 0.18;
  let ridgeY: number;
  let roofTopY: number;
  if (cfg.tiers === 3) {
    hipRoof(g, {
      w: roofW, d: roofD, rise: 0.26, ridge: wallW - 0.12, topD: wallD - 0.22, y: eaveY,
      roof: roofMainM, trim: roofLightM, cap: roofDarkM,
    });
    const bandY = eaveY + 0.315;
    g.add(craftBox(wallW - 0.12, 0.14, wallD - 0.2, lightM, 0, bandY + 0.07, 0, 0.03));
    for (const sx of [-1, 1]) {
      g.add(craftBox(0.24, 0.08, 0.03, mat(0xffe6b8, 0.3, { emissive: 0xffb257, emissiveIntensity: 1.2 }),
        sx * 0.26, bandY + 0.08, (wallD - 0.2) / 2 + 0.012, 0.01));
    }
    ridgeY = hipRoof(g, {
      w: wallW - 0.02, d: wallD - 0.06, rise: 0.24, ridge: 0.56, y: bandY + 0.13,
      roof: roofMainM, trim: roofDarkM, cap: roofDarkM, courses: false,
    });
    roofTopY = ridgeY;
  } else {
    ridgeY = hipRoof(g, {
      w: roofW, d: roofD + 0.04, rise: 0.52, ridge: wallW - 0.34, y: eaveY,
      roof: roofMainM, trim: roofLightM, cap: roofDarkM,
    });
    roofTopY = ridgeY;
  }

  /* --- 拱顶门：门套拱、门板拱、三块门芯板、两道门铰与门槛石 -------------------- */
  const doorW = 0.52, doorH = 0.7;
  doorUnit(g, {
    x: cfg.doorX, y: wallBottom, z: frontZ + 0.02, w: doorW, h: doorH,
    leaf: mat(cfg.door, 0.72), frame: trimM, threshold: stoneLightM,
  });

  /* --- 窗：左右对称双窗（锻造焰窗与海面窗在分化段另建时跳过通用窗组） ---------- */
  if (variant !== 'workshop' && variant !== 'camera') {
    const flower = variant === 'shop' || variant === 'material' || variant === 'codex' || variant === 'board' || variant === 'farm' || variant === 'landfarm' || variant === 'village';
    const shutters = variant === 'sleep' || variant === 'restaurant';
    for (const sx of [-1, 1]) {
      windowUnit(g, {
        x: sx * 0.62, y: 0.74, z: frontZ + 0.045, w: 0.42, h: 0.36,
        frame: trimM, flower, shutters,
      });
    }
  }

  crestAt(g,variant,eaveY+(cfg.tiers===3?.416:.319),roofD*.5+.086);

  /* --- 生活细节：门口条纹踏垫 + 檐下一只吊盆（挂边按变体名确定性选侧） ---------- */
  g.add(craftBox(0.56, 0.018, 0.26, mat(CRAFT.coral, 0.85), cfg.doorX, 0.012, frontZ + 0.24, 0.006));
  g.add(craftBox(0.44, 0.02, 0.2, mat(CRAFT.cream, 0.85), cfg.doorX, 0.022, frontZ + 0.24, 0.006));
  const hangSide = (variant.charCodeAt(0) + variant.length) % 2 ? 1 : -1;
  hangingPlanter(g, hangSide * (wallW / 2 - 0.12), wallTop - 0.04, frontZ + 0.1, { scale: 0.9, pot: CRAFT.apricotDeep });

  /* --- 招牌横牌：中心固定高度约 51%、宽占建筑宽 42%（与村庄小屋同一拼合口径），
   * 两根短绳把 plank 吊在墙顶横梁下，绳脚钉点落在横梁高度 ------------------ */
  const { y: signY, w: signW, h: signH } = hubSignAnchor(variant);
  const sign = namePlank(signW, signH, mat(0xf6e7c8, 0.66), trimM, false, true);
  sign.position.set(cfg.doorX, signY, frontZ + 0.14);
  g.add(sign);
  for (const sx of [-1, 1]) {
    g.add(limbSegment([cfg.doorX + sx * signW * 0.42, signY + 0.11, frontZ + 0.12], [cfg.doorX + sx * signW * 0.3, signY + 0.2, frontZ + 0.015], 0.012, ropeM));
  }

  /* ==========================================================
   * 变体分化细节（每栋一个身份符号，认行当不认装饰）
   * ========================================================== */
  if (variant === 'shop') {
    // 装备商店：门左侧氧气瓶架——两只高筒瓶立在木架上、黄阀头在顶，门右侧脚蹼与面镜箱搭在墙根
    const rackX = -0.78;
    addBox(g, 0.5, 0.06, 0.2, trimM, rackX, 0.32, frontZ + 0.12);
    addBox(g, 0.5, 0.06, 0.2, trimM, rackX, 0.72, frontZ + 0.12);
    for (const sx of [-1, 1]) {
      addBox(g, 0.06, 0.78, 0.06, trimM, rackX + sx * 0.22, 0.52, frontZ + 0.06);
    }
    const tankCols = [0xf7b733, 0x4a7d9b];
    for (let i = 0; i < 2; i++) {
      const tx = rackX - 0.11 + i * 0.22;
      const tankM = mat(tankCols[i], 0.35);
      const body = mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.52, 16), tankM, tx, 0.61, frontZ + 0.13);
      g.add(body);
      const shoulder = mesh(new THREE.SphereGeometry(0.075, 16, 10), tankM, tx, 0.87, frontZ + 0.13);
      shoulder.scale.y = 0.6;
      g.add(shoulder);
      addCyl(g, 0.028, 0.028, 0.06, mat(0x8a97a3, 0.35), tx, 0.945, frontZ + 0.13, 10);
      g.add(blob(0.03, 0.03, 0.03, mat(0xf7b733, 0.4, { emissive: 0xd99a26, emissiveIntensity: 0.5 }), tx, 0.985, frontZ + 0.13));
    }
    // 脚蹼箱：门右侧墙根的矮木箱上放一双黄蹼，蹼面朝前
    addBox(g, 0.44, 0.2, 0.3, trimM, 0.78, 0.1, frontZ + 0.16);
    addBox(g, 0.44, 0.05, 0.3, darkM, 0.78, 0.225, frontZ + 0.16);
    for (const sx of [-1, 1]) {
      const finM = mat(0xf7b733, 0.5);
      const blade = addBox(g, 0.1, 0.04, 0.3, finM, 0.78 + sx * 0.1, 0.27, frontZ + 0.16);
      blade.rotation.x = -0.25;
      addBox(g, 0.11, 0.06, 0.08, mat(0x2c2f33, 0.6), 0.78 + sx * 0.1, 0.275, frontZ + 0.03);
    }
    footDressing(g, -0.2, frontZ + 0.24, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'workshop') {
    const steelM = mat(0xa8b2ba, 0.3);
    const steelDarkM = mat(0x555f6a, 0.45);
    // 高石烟囱：四段错缝石块叠成直柱穿过屋顶（与村庄铁匠铺同语言），烟组在盖上出生
    const chimX = 0.68, chimZ = -0.2;
    let chimY = 0.78;
    for (let i = 0; i < 4; i++) {
      const cw = i % 2 ? 0.3 : 0.34;
      addBox(g, cw, 0.3, cw, i % 2 ? stoneLightM : stoneDarkM, chimX + (i % 2 ? 0.012 : -0.01), chimY + 0.15, chimZ);
      chimY += 0.3;
    }
    addBox(g, 0.42, 0.07, 0.42, stoneDarkM, chimX, chimY + 0.035, chimZ);
    addBox(g, 0.2, 0.05, 0.2, mat(0x1c1c1e, 0.9), chimX, chimY + 0.075, chimZ);
    smoke(g, chimX, chimY + 0.1, chimZ, 0.1);
    // 炉火大窗 hubForge：全屋最亮的一块，橙面压火舌，全宽横窗顶到檐下
    const forgeX = -0.55, forgeY = 0.72;
    addBox(g, 0.84, 0.58, 0.08, trimM, forgeX, forgeY, frontZ + 0.03);
    const forge = new THREE.Group();
    forge.name = 'hubForge';
    forge.position.set(forgeX, forgeY, frontZ + 0.075);
    g.add(forge);
    addBox(forge, 0.7, 0.44, 0.035, mat(0xff8a3c, 0.35, { emissive: 0xff7a26, emissiveIntensity: 2.1 }), 0, 0, 0);
    const flameM = mat(0xffd166, 0.3, { emissive: 0xffb02e, emissiveIntensity: 2.6 });
    forge.add(blob(0.1, 0.18, 0.03, flameM, -0.15, -0.03, 0.028));
    forge.add(blob(0.07, 0.14, 0.03, flameM, 0.13, -0.07, 0.028));
    forge.add(blob(0.05, 0.1, 0.03, mat(0xfff3b0, 0.3, { emissive: 0xffd166, emissiveIntensity: 3 }), 0.0, -0.11, 0.03));
    for (let i = 0; i < 4; i++) {
      forge.add(blob(0.016, 0.016, 0.016, flameM, -0.2 + i * 0.13, -0.17, 0.03));
    }
    addBox(g, 0.04, 0.44, 0.02, trimM, forgeX, forgeY, frontZ + 0.115);
    addBox(g, 0.7, 0.04, 0.02, trimM, forgeX, forgeY, frontZ + 0.115);
    addBox(g, 0.92, 0.06, 0.12, stoneDarkM, forgeX, forgeY - 0.34, frontZ + 0.05);
    // 右侧小窗补一扇通用窗（左半全给焰窗，右半只留一扇小窗保持平衡）
    rectWindow(g, 0.62, 0.78, frontZ + 0.045, 0.34, 0.32, trimM);
    // 门前砧台：木桩墩承钢砧，角朝门前空地
    const anvil = new THREE.Group();
    anvil.position.set(0.62, 0, 0.68);
    anvil.rotation.y = -0.35;
    g.add(anvil);
    addCyl(anvil, 0.13, 0.15, 0.24, mat(0x6b4a2f, 0.8), 0, 0.12, 0, 14);
    const stumpRing = mesh(new THREE.TorusGeometry(0.132, 0.013, 8, 22), steelDarkM, 0, 0.2, 0);
    stumpRing.rotation.x = Math.PI / 2;
    anvil.add(stumpRing);
    addBox(anvil, 0.3, 0.07, 0.16, steelDarkM, 0, 0.275, 0);
    addBox(anvil, 0.16, 0.1, 0.12, steelDarkM, -0.02, 0.36, 0);
    addBox(anvil, 0.46, 0.09, 0.15, steelM, 0, 0.45, 0);
    const horn = mesh(new THREE.CylinderGeometry(0.004, 0.055, 0.24, 12), steelM, 0.33, 0.45, 0);
    horn.rotation.z = -Math.PI / 2;
    anvil.add(horn);
    addBox(anvil, 0.1, 0.07, 0.14, steelM, -0.26, 0.445, 0);
    // 门前水桶：两道铁箍加桶口水面
    const bucket = new THREE.Group();
    bucket.position.set(-0.82, 0, 0.62);
    g.add(bucket);
    const bucketM = mat(0xb88452, 0.75, { side: THREE.DoubleSide });
    const bucketBody = mesh(new THREE.CylinderGeometry(0.105, 0.082, 0.2, 18, 1, true), bucketM, 0, 0.1, 0);
    bucket.add(bucketBody);
    addCyl(bucket, 0.09, 0.09, 0.015, mat(0x8a97a3, 0.4), 0, 0.012, 0, 18);
    addCyl(bucket, 0.096, 0.096, 0.012, mat(0x7fb6c9, 0.2), 0, 0.175, 0, 18);
    for (const [hy, hr] of [[0.06, 0.089], [0.16, 0.101]] as const) {
      const hoop = mesh(new THREE.TorusGeometry(hr, 0.012, 8, 24), steelDarkM, 0, hy, 0);
      hoop.rotation.x = Math.PI / 2;
      bucket.add(hoop);
    }
    footDressing(g, -0.45, frontZ + 0.24, stoneLightM, mat(0xf2a65a, 0.55));
  }

  if (variant === 'amulet') {
    // 护符摊：门楣下横杆吊一排布幡，幡面交替色、每幅一片小护符坠在下摆
    // 横杆只跨两侧，中间给招牌留出完整的字面：幡面成对挂在门洞两肩，
    // 既不挡牌面也不挡门洞，读起来还是护符摊的垂布。
    const rodY = 0.96;
    const rod = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 10), trimM, 0, rodY, frontZ + 0.14);
    rod.rotation.z = Math.PI / 2;
    g.add(rod);
    const bannerCols = [0xe8836b, 0xf7b733, 0x7fb6c9, 0xe8836b];
    for (let i = 0; i < 4; i++) {
      const bx2 = (i < 2 ? -1 : 1) * (0.5 + (i % 2) * 0.22);
      const banner = addBox(g, 0.2, 0.24, 0.03, mat(bannerCols[i], 0.85), bx2, rodY - 0.14, frontZ + 0.14 + (i % 2 ? 0.012 : -0.008), (i % 2 ? 0.02 : -0.015));
      addCyl(g, 0.011, 0.011, 0.06, mat(0x8a7a5a, 0.5), bx2, rodY - 0.29, banner.position.z, 8);
      g.add(blob(0.03, 0.038, 0.018, mat(0xf2e3c6, 0.35, { emissive: 0xd9a94f, emissiveIntensity: 0.5 }), bx2, rodY - 0.34, banner.position.z));
    }
    // 摊台：门前矮木台上摊开三枚护符与一只小陶罐
    addBox(g, 0.9, 0.16, 0.36, trimM, -0.55, 0.08, frontZ + 0.3);
    addBox(g, 0.94, 0.04, 0.4, darkM, -0.55, 0.18, frontZ + 0.3);
    for (let i = 0; i < 3; i++) {
      g.add(blob(0.045, 0.06, 0.025, mat(bannerCols[i], 0.45, { emissive: 0xffb257, emissiveIntensity: 0.4 }), -0.75 + i * 0.2, 0.22, frontZ + 0.3));
    }
    const jar = latheMesh(
      [[0.02, 0], [0.09, 0.02], [0.11, 0.1], [0.07, 0.18], [0.085, 0.22]],
      mat(0xb0653a, 0.8), 20,
    );
    jar.position.set(-0.22, 0.2, frontZ + 0.3);
    g.add(jar);
    footDressing(g, 0.85, frontZ + 0.22, stoneDarkM, mat(0xf2a0a8, 0.5));
  }

  if (variant === 'material') {
    // 材料行：门右大秤——立柱横梁吊秤盘，盘上摊着贝壳与矿石；门左两筐物料与墙边料堆
    const steelM = mat(0x8a97a3, 0.35);
    const steelDarkM = mat(0x555f6a, 0.45);
    const scaleX = 0.78, scaleZ = frontZ + 0.22;
    addCyl(g, 0.035, 0.045, 0.62, steelDarkM, scaleX, 0.31, scaleZ, 12);
    addBox(g, 0.34, 0.08, 0.2, steelDarkM, scaleX, 0.04, scaleZ);
    const beam = addBox(g, 0.56, 0.035, 0.035, steelM, scaleX, 0.64, scaleZ);
    beam.rotation.z = -0.06;
    g.add(blob(0.03, 0.03, 0.03, steelM, scaleX - 0.2, 0.63, scaleZ));
    g.add(blob(0.032, 0.032, 0.032, mat(0xf2c14e, 0.35), scaleX + 0.26, 0.61, scaleZ));
    for (const off of [-0.14, 0.14]) {
      g.add(limbSegment([scaleX + off, 0.63, scaleZ], [scaleX + off * 1.6, 0.5, scaleZ], 0.008, steelDarkM));
    }
    const pan = mesh(new THREE.CylinderGeometry(0.19, 0.12, 0.05, 20), steelM, scaleX, 0.48, scaleZ);
    g.add(pan);
    for (let i = 0; i < 3; i++) {
      g.add(blob(0.045, 0.035, 0.04, mat(i % 2 ? 0xf2e3c6 : 0x8a97a3, 0.5), scaleX - 0.08 + i * 0.08, 0.53, scaleZ + (i % 2 ? 0.04 : -0.03)));
    }
    // 料筐两只：藤筐口摊开，筐里灰白石料与贝壳
    const basket = (cx: number, cz: number, fillM: THREE.Material) => {
      const body = mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.22, 16, 1, true), mat(0xb88452, 0.85, { side: THREE.DoubleSide }), cx, 0.11, cz);
      g.add(body);
      addCyl(g, 0.115, 0.115, 0.015, mat(0x8a6a44, 0.8), cx, 0.012, cz, 16);
      const rim = mesh(new THREE.TorusGeometry(0.16, 0.015, 8, 22), mat(0x8a6a44, 0.85), cx, 0.22, cz);
      rim.rotation.x = Math.PI / 2;
      g.add(rim);
      for (let i = 0; i < 4; i++) {
        g.add(blob(0.05, 0.04, 0.045, fillM, cx - 0.08 + (i % 2) * 0.14, 0.23, cz + (i < 2 ? 0.05 : -0.05)));
      }
    };
    basket(-0.82, frontZ + 0.2, mat(0xb9bdc0, 0.9));
    basket(-0.42, frontZ + 0.28, mat(0xf2e3c6, 0.5));
    footDressing(g, 0.3, frontZ + 0.3, stoneLightM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'codex') {
    // 图鉴书屋：门左外窗橱——窗格里竖排书脊三排，门右立书牌（一摞书加鱼形书签）
    addBox(g, 0.56, 0.52, 0.07, trimM, -0.64, 0.72, frontZ + 0.03);
    const bookCols = [0xb23a2e, 0x2e6f8e, 0x8a5a30, 0x4a7d5a, 0xd9a441];
    for (let r2 = 0; r2 < 3; r2++) {
      const sy = 0.58 + r2 * 0.15;
      for (let i = 0; i < 5; i++) {
        addBox(g, 0.075, 0.13, 0.03, mat(bookCols[(i + r2 * 2) % 5], 0.8), -0.82 + i * 0.09, sy, frontZ + 0.075);
      }
    }
    // 立书牌：矮木架上一摞立着的书加一片鱼形书签探出
    addBox(g, 0.42, 0.1, 0.26, trimM, 0.8, 0.05, frontZ + 0.22);
    for (let i = 0; i < 4; i++) {
      addBox(g, 0.07, 0.3, 0.2, mat(bookCols[i % 5], 0.8), 0.66 + i * 0.09, 0.25, frontZ + 0.22);
    }
    const bookmark = finFan(0.16, 0.07, 0.015, mat(0xf2c14e, 0.5), 0.95, 0.36, frontZ + 0.24, 2.2, 'fork');
    g.add(bookmark);
    footDressing(g, -0.3, frontZ + 0.26, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'board') {
    // 任务板：门楣下大告示板——深木框、浅纸面、钉点与三张小告示纸（场景层不在此叠字）
    const boardY = 0.82;
    addBox(g, 1.3, 0.62, 0.06, mat(0x3a2c1c, 0.85), 0, boardY, frontZ + 0.06);
    addBox(g, 1.18, 0.5, 0.03, mat(0xe8dcc0, 0.7), 0, boardY, frontZ + 0.095);
    const paperCols = [0xf7ecca, 0xf2d8d8, 0xd8ecd8];
    for (let i = 0; i < 3; i++) {
      const px = -0.38 + i * 0.38;
      addBox(g, 0.28, 0.34, 0.012, mat(paperCols[i], 0.8), px, boardY + (i % 2 ? 0.03 : -0.02), frontZ + 0.115, (i - 1) * 0.03);
      for (let li = 0; li < 3; li++) {
        addBox(g, 0.2, 0.018, 0.006, mat(0x6b5a44, 0.8), px, boardY + 0.09 - li * 0.08, frontZ + 0.122);
      }
    }
    for (const sx of [-1, 1]) {
      g.add(blob(0.018, 0.018, 0.018, mat(0x8a7a5a, 0.4), sx * 0.58, boardY + 0.26, frontZ + 0.12));
    }
    // 板脚两块压石与一只信筒
    addBox(g, 0.34, 0.1, 0.14, stoneDarkM, -0.5, 0.05, frontZ + 0.14);
    addBox(g, 0.3, 0.1, 0.14, stoneLightM, 0.52, 0.05, frontZ + 0.14);
    const tube = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.34, 14), mat(0xb88452, 0.8), 0.86, 0.17, frontZ + 0.18);
    tube.rotation.z = 0.12;
    g.add(tube);
    addCyl(g, 0.075, 0.075, 0.03, mat(0x8a5a3c, 0.8), 0.86, 0.35, frontZ + 0.18, 14);
    footDressing(g, -0.85, frontZ + 0.2, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'dock') {
    // 出海码头小屋：门楣双吊灯（hubGlow0/1）、门侧绞盘木桩、墙边缆绳盘与救生圈
    const lampM = mat(0x2c2f33, 0.5);
    for (const sx of [-1, 1]) {
      const lx = sx * 0.52;
      addCyl(g, 0.012, 0.012, 0.16, lampM, lx, 1.0, frontZ + 0.18, 8);
      addCyl(g, 0.055, 0.08, 0.04, lampM, lx, 0.9, frontZ + 0.18, 12);
      glowBall(g, sx < 0 ? 'hubGlow0' : 'hubGlow1', lx, 0.8, frontZ + 0.18, 0xffc06a, 0.065);
    }
    // 绞盘：门右矮木桩上横轴加把手，轴端缠两圈缆绳
    const winch = new THREE.Group();
    winch.position.set(0.78, 0, frontZ + 0.3);
    g.add(winch);
    addBox(winch, 0.22, 0.34, 0.22, trimM, 0, 0.17, 0);
    const drum = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 14), mat(0x6b4a2f, 0.7), 0, 0.38, 0);
    drum.rotation.x = Math.PI / 2;
    winch.add(drum);
    for (const dz of [-0.07, 0, 0.07]) {
      const loop = mesh(new THREE.TorusGeometry(0.075, 0.016, 8, 20), ropeM, 0, 0.38, dz);
      winch.add(loop);
    }
    winch.add(limbSegment([0.05, 0.38, 0.16], [0.2, 0.52, 0.16], 0.018, trimM));
    winch.add(blob(0.03, 0.03, 0.03, mat(0xb23a2e, 0.5), 0.2, 0.52, 0.16));
    // 缆绳盘：门左墙根一盘平放的绳圈
    for (let i = 0; i < 3; i++) {
      const ring = mesh(new THREE.TorusGeometry(0.15 - i * 0.035, 0.028, 8, 24), ropeM, -0.8, 0.03 + i * 0.035, frontZ + 0.22);
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
    }
    // 救生圈：红白四瓣环挂在门左墙面
    const ringM = mat(0xf2e3da, 0.5);
    const ringRedM = mat(0xc0392b, 0.5);
    const ring = mesh(new THREE.TorusGeometry(0.14, 0.045, 10, 26), ringM, -0.62, 0.74, frontZ + 0.05);
    g.add(ring);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      g.add(blob(0.055, 0.055, 0.05, ringRedM, -0.62 + Math.cos(a) * 0.14, 0.74 + Math.sin(a) * 0.14, frontZ + 0.05));
    }
    footDressing(g, 0.25, frontZ + 0.26, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'camera') {
    // 相机馆：整面海面窗（天色发光 + 波浪线），门首相机造型招牌（一只相机轮廓加闪光灯）
    const seaX = -0.5, seaY = 0.78;
    addBox(g, 0.92, 0.56, 0.07, trimM, seaX, seaY, frontZ + 0.03);
    const seaWin = new THREE.Group();
    seaWin.position.set(seaX, seaY, frontZ + 0.07);
    g.add(seaWin);
    addBox(seaWin, 0.8, 0.44, 0.03, mat(0x9fd4e8, 0.3, { emissive: 0x6fb8d9, emissiveIntensity: 0.7 }), 0, 0.05, 0);
    addBox(seaWin, 0.8, 0.14, 0.035, mat(0x3a9ab8, 0.3, { emissive: 0x2a8ab0, emissiveIntensity: 0.5 }), 0, -0.13, 0.002);
    for (let i = 0; i < 3; i++) {
      addBox(seaWin, 0.16 - i * 0.03, 0.02, 0.01, mat(0xeaf7fc, 0.4), -0.2 + i * 0.18, -0.02 - i * 0.07, 0.02);
    }
    const sun = blob(0.06, 0.06, 0.02, mat(0xf7e08a, 0.3, { emissive: 0xf2c14e, emissiveIntensity: 1.2 }), 0.26, 0.16, 0.02);
    seaWin.add(sun);
    addBox(g, 0.035, 0.44, 0.02, trimM, seaX, seaY, frontZ + 0.11);
    addBox(g, 0.92, 0.035, 0.02, trimM, seaX, seaY, frontZ + 0.11);
    // 右侧小窗：普通窗补平衡（相机馆跳过通用双窗，左海面窗右小窗）
    rectWindow(g, 0.62, 0.78, frontZ + 0.045, 0.36, 0.34, trimM);
    // 相机招牌：门楣上一只横置相机——机身方盒、镜头圆筒、闪光灯小方头与顶钮
    const camG = new THREE.Group();
    camG.position.set(0, 1.16, frontZ + 0.14);
    g.add(camG);
    addBox(camG, 0.4, 0.22, 0.12, mat(0x2c2f33, 0.45), 0, 0, 0);
    addBox(camG, 0.34, 0.05, 0.13, mat(0xb23a2e, 0.5), 0, 0.07, 0);
    const lens = mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.1, 20), mat(0x3a4a5c, 0.35), 0, -0.01, 0.1);
    lens.rotation.x = Math.PI / 2;
    camG.add(lens);
    const glass = mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 20), mat(0x9fe8f2, 0.15, { emissive: 0x54c8e8, emissiveIntensity: 1.4 }), 0, -0.01, 0.155);
    glass.rotation.x = Math.PI / 2;
    camG.add(glass);
    addBox(camG, 0.09, 0.07, 0.07, mat(0xf2e3c6, 0.3, { emissive: 0xfff2b0, emissiveIntensity: 0.9 }), -0.14, 0.02, 0.07);
    addBox(camG, 0.1, 0.04, 0.08, mat(0x8a97a3, 0.35), 0.12, 0.13, 0);
    // 三脚架 easel 摆在门前：展开三脚加一只小相机
    const easel = new THREE.Group();
    easel.position.set(0.82, 0, frontZ + 0.34);
    easel.rotation.y = -0.3;
    g.add(easel);
    for (const a of [0, 2.1, 4.2]) {
      easel.add(limbSegment([0, 0.42, 0], [Math.cos(a) * 0.16, 0, Math.sin(a) * 0.16], 0.016, mat(0x6b4a2f, 0.6)));
    }
    addBox(easel, 0.18, 0.12, 0.08, mat(0x2c2f33, 0.45), 0, 0.48, 0);
    footDressing(g, -0.25, frontZ + 0.24, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'farm') {
    // 养鱼场入口：门首鱼形招牌（一摞鱼翅鳍尾），门左立鱼缸牌，门右水桶与网兜
    const fishG = new THREE.Group();
    fishG.position.set(0, 1.18, frontZ + 0.12);
    g.add(fishG);
    const fishM = mat(0x4a90b8, 0.4);
    fishG.add(blob(0.22, 0.09, 0.05, fishM, 0, 0, 0));
    fishG.add(finFan(0.16, 0.16, 0.03, mat(0x3a7d9b, 0.45), 0.2, 0, 0, -0.5, 'fork'));
    fishG.add(fin(0.14, 0.1, 0.03, mat(0x3a7d9b, 0.45), -0.02, 0.11, 0, -0.4));
    fishG.add(blob(0.02, 0.02, 0.02, mat(0x1c1c1e, 0.3), -0.15, 0.02, 0.045));
    // 立鱼缸牌：木牌下挂一只小缸，缸里两片水草与一条小鱼
    addBox(g, 0.08, 0.5, 0.08, trimM, -0.86, 0.25, frontZ + 0.24);
    addBox(g, 0.44, 0.36, 0.2, mat(0x9fd4e8, 0.15, { transparent: true, opacity: 0.45, depthWrite: false }), -0.86, 0.68, frontZ + 0.24);
    addBox(g, 0.48, 0.04, 0.24, trimM, -0.86, 0.88, frontZ + 0.24);
    addBox(g, 0.48, 0.04, 0.24, trimM, -0.86, 0.48, frontZ + 0.24);
    for (let i = 0; i < 2; i++) {
      g.add(finFan(0.14, 0.18, 0.02, mat(0x3e9a6a, 0.6), -0.94 + i * 0.16, 0.56, frontZ + 0.24, Math.PI / 2 + (i ? 0.3 : -0.3), 'round'));
    }
    const smallFish = blob(0.09, 0.035, 0.025, mat(0xf7b733, 0.4), -0.82, 0.72, frontZ + 0.25);
    g.add(smallFish);
    // 网兜靠墙：圆环加网面半球，挂在门右墙面
    const hoop = mesh(new THREE.TorusGeometry(0.13, 0.018, 8, 24), mat(0x8a97a3, 0.4), 0.78, 0.78, frontZ + 0.06);
    g.add(hoop);
    const net = mesh(new THREE.SphereGeometry(0.13, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xd9e6c2, 0.8, { transparent: true, opacity: 0.55, side: THREE.DoubleSide }), 0.78, 0.78, frontZ + 0.06);
    net.rotation.x = Math.PI;
    net.scale.set(1, 1, 0.55);
    g.add(net);
    g.add(limbSegment([0.78, 0.91, frontZ + 0.06], [0.88, 1.14, frontZ + 0.04], 0.016, mat(0x6b4a2f, 0.7)));
    footDressing(g, 0.3, frontZ + 0.26, stoneLightM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'arcade') {
    // 游戏厅：门楣横牌上方压一排小球灯（hubNeon 组），门右旗杆三角旗（hubFlag）
    const neon = new THREE.Group();
    neon.name = 'hubNeon';
    neon.position.set(0, 1.18, frontZ + 0.08);
    g.add(neon);
    addBox(neon, 1.7, 0.1, 0.06, mat(0x2a2138, 0.6), 0, 0, 0);
    const bulbPinkM = mat(0xffd1e6, 0.3, { emissive: 0xff5da2, emissiveIntensity: 2.2 });
    const bulbGoldM = mat(0xffe6b0, 0.3, { emissive: 0xffc94f, emissiveIntensity: 2.2 });
    const bulbCyanM = mat(0xd6f6ff, 0.3, { emissive: 0x54c8e8, emissiveIntensity: 2.0 });
    for (let i = 0; i < 9; i++) {
      const bx3 = -0.76 + i * 0.19;
      neon.add(blob(0.038, 0.038, 0.038, i % 3 === 0 ? bulbCyanM : i % 3 === 1 ? bulbPinkM : bulbGoldM, bx3, 0, 0.05));
    }
    // 门侧旗杆：杆立在门右侧石台上，旗面朝门内飘，组原点在旗角挂点供摆旗
    const poleX = 0.94, poleZ = frontZ + 0.18;
    addBox(g, 0.2, 0.1, 0.2, stoneDarkM, poleX, 0.05, poleZ);
    addCyl(g, 0.02, 0.028, 1.3, trimM, poleX, 0.75, poleZ, 10);
    g.add(blob(0.04, 0.04, 0.04, mat(0xd94f86, 0.4, { emissive: 0xff5da2, emissiveIntensity: 0.9 }), poleX, 1.44, poleZ));
    const flagG = new THREE.Group();
    flagG.name = 'hubFlag';
    flagG.position.set(poleX, 1.3, poleZ);
    g.add(flagG);
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0.1);
    flagShape.lineTo(-0.34, 0.01);
    flagShape.lineTo(0, -0.1);
    flagShape.closePath();
    flagG.add(mesh(
      new THREE.ExtrudeGeometry(flagShape, { depth: 0.025, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 }),
      mat(0xd94f86, 0.6), 0, 0, -0.012,
    ));
    addBox(flagG, 0.13, 0.03, 0.014, mat(0x2fa8a0, 0.6), -0.11, 0.018, 0.028);
    // 售票口小窗：门左侧横窗竖栏（与村庄游戏厅售票窗同读法）
    rectWindow(g, -0.62, 0.66, frontZ + 0.06, 0.44, 0.3, trimM, 0x9fe8f2, 1.1, 'vbars');
    footDressing(g, -0.3, frontZ + 0.24, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'restaurant') {
    // 寿司店：门楣寿司卷大招牌（卷本体加两端螺旋纹），门左暖帘，门右寿司台陈设
    const rollG = new THREE.Group();
    rollG.position.set(0, 1.2, frontZ + 0.12);
    rollG.rotation.z = -0.08;
    g.add(rollG);
    // 卷身压成海苔墨绿，两端露出米白切面与珊瑚色鱼生：远看是一枚寿司，
    // 不是一条黑柱；卷下垫一片浅木托板，读作端在牌顶的招牌而不是贴在屋面上。
    addBox(rollG, 0.6, 0.035, 0.2, trimLightM, 0, -0.1, 0);
    const rollBody = mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.46, 20), mat(0x2f4a52, 0.6), 0, 0, 0);
    rollBody.rotation.z = Math.PI / 2;
    rollG.add(rollBody);
    for (const sx of [-1, 1]) {
      const endM = mat(0xf7f0dc, 0.55);
      const end = mesh(new THREE.CylinderGeometry(0.084, 0.084, 0.028, 20), endM, sx * 0.242, 0, 0);
      end.rotation.z = Math.PI / 2;
      rollG.add(end);
      rollG.add(blob(0.046, 0.046, 0.03, mat(CRAFT.coral, 0.5), sx * 0.258, 0, 0));
    }
    g.add(limbSegment([-0.44, 1.24, frontZ + 0.1], [-0.24, 1.26, frontZ + 0.12], 0.014, ropeM));
    g.add(limbSegment([0.44, 1.24, frontZ + 0.1], [0.24, 1.26, frontZ + 0.12], 0.014, ropeM));
    // 暖帘：门洞上沿横杆加两幅短帘，红白条纹
    const curtainRod = mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.8, 10), trimM, 0, 0.98, frontZ + 0.12);
    curtainRod.rotation.z = Math.PI / 2;
    g.add(curtainRod);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        addBox(g, 0.17, 0.16, 0.025, mat(i % 2 ? 0xf2e3da : 0xc0392b, 0.85), sx * (0.1 + i * 0.18), 0.88 - i * 0.001, frontZ + 0.11 + (i % 2) * 0.01, (i ? 1 : -1) * sx * 0.03);
      }
    }
    // 寿司台陈设：门右矮台上摆两只寿司盘
    addBox(g, 0.5, 0.18, 0.28, trimM, 0.82, 0.09, frontZ + 0.24);
    for (let i = 0; i < 2; i++) {
      const plate = mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.03, 20), mat(0xf2e9d8, 0.4), 0.74 + i * 0.16, 0.2, frontZ + 0.24);
      g.add(plate);
      g.add(blob(0.06, 0.035, 0.045, mat(0xf7f3e8, 0.5), 0.74 + i * 0.16, 0.24, frontZ + 0.24));
      g.add(blob(0.055, 0.03, 0.04, mat(0xe8836b, 0.45), 0.74 + i * 0.16, 0.27, frontZ + 0.24));
    }
    footDressing(g, -0.82, frontZ + 0.22, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'sleep') {
    // 睡觉牌：屋脊正中弯月招牌（新月轮廓 Extrude），门侧垂布帘与枕头石
    const moonShape = new THREE.Shape();
    moonShape.absarc(0, 0, 0.22, Math.PI * 0.35, Math.PI * 1.65, false);
    moonShape.absarc(0.09, 0, 0.18, Math.PI * 1.62, Math.PI * 0.38, true);
    moonShape.closePath();
    const moon = mesh(
      new THREE.ExtrudeGeometry(moonShape, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 24 }),
      mat(0xf7e08a, 0.35, { emissive: 0xf2c14e, emissiveIntensity: 0.7 }),
      0, ridgeY + 0.34, -0.025,
    );
    moon.rotation.z = 0.5;
    g.add(moon);
    g.add(limbSegment([-0.06, ridgeY + 0.1, 0], [0, ridgeY + 0.2, 0], 0.025, roofDarkM));
    // 门侧垂布帘：铜杆贯穿门洞上沿，两幅帘各三段错层
    const rod = mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.0, 10), mat(0xa8845a, 0.4), 0, 1.0, frontZ + 0.14);
    rod.rotation.z = Math.PI / 2;
    g.add(rod);
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        addBox(g, 0.2, 0.24, 0.035, mat(i % 2 ? cfg.dark : cfg.light, 0.9), sx * 0.34 + (i % 2 ? sx * 0.012 : -sx * 0.01), 0.86 - i * 0.22, frontZ + 0.13 + Math.sin(i * 1.4 + (sx > 0 ? 0.6 : 0)) * 0.02, (i % 2 ? -1 : 1) * sx * 0.035);
      }
    }
    // 枕头石：门前一块方圆的睡枕石，顶面浅色
    const pillow = addBox(g, 0.34, 0.12, 0.22, stoneLightM, -0.72, 0.06, frontZ + 0.26);
    pillow.rotation.y = 0.3;
    addBox(g, 0.36, 0.05, 0.24, mat(0xe8dcc0, 0.7), -0.72, 0.14, frontZ + 0.26);
    footDressing(g, 0.82, frontZ + 0.2, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'village') {
    // 村庄入口小屋：门楣双渡灯（hubGlow0/1），墙边渡船模型与缆绳桩
    for (const sx of [-1, 1]) {
      const lx = sx * 0.52;
      addCyl(g, 0.012, 0.012, 0.14, mat(0x2c2f33, 0.5), lx, 1.06, frontZ + 0.16, 8);
      glowBall(g, sx < 0 ? 'hubGlow0' : 'hubGlow1', lx, 0.94, frontZ + 0.16, 0xffc06a, 0.07);
    }
    // 渡船模型：门左墙根一只小木船摆件（船体拉伸球加桅杆小帆）
    const boatG = new THREE.Group();
    boatG.position.set(-0.8, 0.06, frontZ + 0.3);
    boatG.rotation.y = 0.4;
    g.add(boatG);
    boatG.add(blob(0.24, 0.09, 0.09, mat(0x8a5a3c, 0.7), 0, 0.05, 0));
    addBox(boatG, 0.4, 0.04, 0.14, mat(0x6b4a2f, 0.7), 0, 0.12, 0);
    addCyl(boatG, 0.014, 0.018, 0.3, trimM, 0, 0.26, 0, 8);
    const sail = finFan(0.2, 0.16, 0.02, mat(0xf2e9d8, 0.7), 0.01, 0.3, 0, Math.PI / 2 - 0.2, 'round');
    boatG.add(sail);
    // 缆绳桩：门右墙根一根斜桩缠两圈绳
    const post = mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.42, 12), mat(0x6b4a2f, 0.8), 0.84, 0.21, frontZ + 0.24);
    post.rotation.z = -0.18;
    g.add(post);
    for (const hy of [0.18, 0.28]) {
      const loop = mesh(new THREE.TorusGeometry(0.062, 0.016, 8, 18), ropeM, 0.84 - Math.sin(-0.18) * (hy - 0.21), hy, frontZ + 0.24);
      loop.rotation.x = Math.PI / 2;
      loop.rotation.y = -0.18;
      g.add(loop);
    }
    footDressing(g, 0.3, frontZ + 0.26, stoneLightM, mat(0xf2e3c6, 0.5));
  }

  if (variant === 'landfarm') {
    // 陆地农场入口：门楣稻穗招牌（金穗束加绿叶辫），门左苗箱架（土箱加苗尖），门右锄叉与水桶。
    // 与养鱼场同为农场双入口，身份件全走「土与苗」语言，与隔壁工坊的炉火件不混。
    const riceG = new THREE.Group();
    riceG.position.set(0, 1.18, frontZ + 0.12);
    g.add(riceG);
    const riceM = mat(0xd9a441, 0.55);
    const leafM = mat(0x5e8a3c, 0.6);
    for (let i = 0; i < 5; i++) {
      const ex2 = -0.2 + i * 0.1;
      riceG.add(finFan(0.09, 0.14, 0.02, riceM, ex2, 0.02, 0, Math.PI / 2 - 0.5 + i * 0.25, 'round'));
      riceG.add(limbSegment([ex2, -0.14, 0], [ex2, 0.02, 0], 0.012, mat(0xb8862e, 0.6)));
    }
    riceG.add(blob(0.05, 0.035, 0.03, mat(0xa63a2e, 0.6), 0, -0.16, 0.01));
    for (const sx of [-1, 1]) {
      riceG.add(finFan(0.12, 0.16, 0.02, leafM, sx * 0.28, -0.06, -0.01, sx < 0 ? 2.2 : 0.9, 'round'));
    }
    // 苗箱架：门左侧两层木架，下层一只土箱探出绿苗尖，上层空箱摞放
    const rackX = -0.82;
    addBox(g, 0.52, 0.05, 0.22, trimM, rackX, 0.28, frontZ + 0.18);
    addBox(g, 0.52, 0.05, 0.22, trimM, rackX, 0.62, frontZ + 0.18);
    for (const sx of [-1, 1]) addBox(g, 0.05, 0.66, 0.05, trimM, rackX + sx * 0.24, 0.45, frontZ + 0.1);
    addBox(g, 0.46, 0.14, 0.2, mat(0x6b4a2f, 0.85), rackX, 0.38, frontZ + 0.18);
    addBox(g, 0.4, 0.03, 0.16, mat(0x4a3626, 0.95), rackX, 0.455, frontZ + 0.18);
    for (let i = 0; i < 4; i++) {
      g.add(finFan(0.06, 0.1, 0.015, leafM, rackX - 0.15 + i * 0.1, 0.5, frontZ + 0.18, Math.PI / 2 - 0.35 + i * 0.22, 'round'));
    }
    addBox(g, 0.4, 0.12, 0.18, mat(0x8a6a44, 0.85), rackX, 0.71, frontZ + 0.18);
    // 锄叉靠墙（门右）：长柄斜倚，叉头三齿朝下，水桶蹲在柄脚
    const hoeG = new THREE.Group();
    hoeG.position.set(0.8, 0.02, frontZ + 0.14);
    hoeG.rotation.z = 0.22;
    g.add(hoeG);
    hoeG.add(limbSegment([0, 0.1, 0], [0, 0.92, 0], 0.022, mat(0x8a6a44, 0.8)));
    for (const tx of [-0.045, 0, 0.045]) {
      hoeG.add(limbSegment([tx * 0.4, 0.3, 0], [tx, 0.1, 0], 0.011, mat(0x8a93a3, 0.4)));
    }
    const bucket = mesh(new THREE.CylinderGeometry(0.11, 0.085, 0.16, 14), mat(0x7a5a3c, 0.8), 0.72, 0.08, frontZ + 0.22);
    g.add(bucket);
    const bucketRim = mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 18), mat(0x5c4430, 0.8), 0.72, 0.155, frontZ + 0.22);
    bucketRim.rotation.x = Math.PI / 2;
    g.add(bucketRim);
    footDressing(g, -0.3, frontZ + 0.26, stoneDarkM, mat(0xf2e3c6, 0.5));
  }

  return g;
}

/**
 * 据点入口大牌：两根木桩夹一张大横牌（中心约高度 68%、宽占全宽 78%，四角钉点），
 * 桩顶横梁分段微弯承住牌身，牌两端各垂一串贝壳饰、梁端各挂一盏小灯球（hubGlow0/1）。
 * 「据点」叠字由场景层按牌心位置叠加，几何侧只保证牌面平整、边框不抢字沿。
 */
export function buildHubEntrance(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const postLightM = mat(0xa8764a, 0.8);
  const postDarkM = mat(0x6e4a2c, 0.85);
  const plankFaceM = mat(0xe8d3a8, 0.65);
  const stoneDarkM = mat(0x767c80, 0.95);
  const stoneLightM = mat(0xa8adb0, 0.95);

  const postXs = [-0.68, 0.68];
  postXs.forEach((px) => {
    const side = px < 0 ? -1 : 1;
    const rz = side * 0.04;
    addBox(g, 0.34, 0.16, 0.34, stoneDarkM, px, 0.08, 0);
    addBox(g, 0.26, 0.1, 0.26, stoneLightM, px - Math.sin(rz) * 0.1, 0.2, 0);
    const post = mesh(new THREE.CylinderGeometry(0.055, 0.088, 1.3, 14), side < 0 ? postLightM : postDarkM, px, 0.87, 0);
    post.rotation.z = rz;
    g.add(post);
    const dirX = -Math.sin(rz), dirY = Math.cos(rz);
    const cut = mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.028, 14), plankFaceM, px + dirX * 0.66, 0.87 + dirY * 0.66, 0);
    cut.rotation.z = rz + 0.42;
    g.add(cut);
    g.add(stone(0.12, 0.07, 0.09, stoneDarkM, px + side * 0.22, 0.05, 0.18));
    const shell = blob(0.045, 0.038, 0.02, mat(0xf2e3c6, 0.5), px - side * 0.18, 0.05, 0.24);
    shell.rotation.z = side * 0.4;
    g.add(shell);
  });

  const beamArcY = (x: number) => 1.44 - 0.12 * Math.pow(x / 0.95, 2);
  for (let i = 0; i < 5; i++) {
    const cx = -0.76 + i * 0.38;
    const ang = Math.atan(-0.24 * cx / 0.9025);
    addBox(g, 0.4, 0.1, 0.14, i % 2 ? postDarkM : postLightM, cx, beamArcY(cx), 0, ang);
  }
  for (const sx of [-1, 1]) {
    g.add(blob(0.05, 0.05, 0.05, postDarkM, sx * 0.97, beamArcY(sx * 0.95) + 0.02, 0));
  }

  const bigPlank = namePlank(1.48, 0.34, plankFaceM, postDarkM, true, true);
  bigPlank.position.set(0, 1.05, 0.1);
  g.add(bigPlank);
  for (const sx of [-1, 1]) {
    addBox(g, 0.07, 0.26, 0.05, postDarkM, sx * 0.68, 1.05, 0.045);
  }

  const shellCols = [0xf2e3c6, 0xf2a0a8, 0xf7d98a];
  for (const sx of [-1, 1]) {
    const stringTopY = 1.3;
    addCyl(g, 0.007, 0.007, 0.34, mat(0xa8845c, 0.85), sx * 0.82, stringTopY - 0.17, 0.12, 6);
    for (let i = 0; i < 4; i++) {
      const s = 0.042 - i * 0.006;
      const bs = blob(s, s * 0.85, 0.02, mat(shellCols[i % 3], 0.5), sx * 0.82 + Math.sin(i * 1.8 + sx) * 0.012, stringTopY - 0.07 - i * 0.085, 0.12);
      bs.rotation.z = sx * (0.3 + i * 0.12);
      g.add(bs);
    }
  }

  for (const sx of [-1, 1]) {
    addBox(g, 0.05, 0.05, 0.2, postDarkM, sx * 0.88, beamArcY(sx * 0.88), 0.1);
    addCyl(g, 0.01, 0.01, 0.1, postDarkM, sx * 0.88, beamArcY(sx * 0.88) - 0.07, 0.2, 8);
    glowBall(g, sx < 0 ? 'hubGlow0' : 'hubGlow1', sx * 0.88, beamArcY(sx * 0.88) - 0.2, 0.2, 0xffc06a, 0.07);
  }

  for (let i = 0; i < 5; i++) {
    const sx2 = -0.5 + i * 0.25;
    g.add(stone(0.08, 0.04, 0.06, i % 2 ? stoneLightM : stoneDarkM, sx2, 0.03, 0.42 + Math.abs(i - 2) * -0.03));
  }

  return g;
}

/**
 * 渡口牌：双石柱夹横梁（同鲛人村村口门语言），梁正中悬一面空白竖牌组 hubSign
 * （双绳 + 空白竖牌，牌心约高度 62%），两柱各垂一串灯球。场景层在牌上叠「鲛人村渡口」。
 */
export function buildHubFerrySign(p: any = {}, opts: any = {}) {
  const g = new THREE.Group();
  const stoneLightM = mat(0xa8adb0, 0.95);
  const stoneDarkM = mat(0x767c80, 0.95);
  const pillarM = mat(0x8b9296, 0.9);
  const woodLightM = mat(0xa8764a, 0.75);
  const woodDarkM = mat(0x6e4a2c, 0.8);
  const ropeM = mat(0xa8845c, 0.85);

  const pillarXs = [-0.62, 0.62];
  pillarXs.forEach((px) => {
    const side = px < 0 ? -1 : 1;
    const rz = side * 0.03;
    addBox(g, 0.44, 0.12, 0.44, stoneDarkM, px, 0.06, 0);
    addBox(g, 0.36, 0.12, 0.36, stoneLightM, px, 0.18, 0);
    const pillar = mesh(new THREE.CylinderGeometry(0.13, 0.18, 1.7, 18), pillarM, px, 1.09, 0);
    pillar.rotation.z = rz;
    g.add(pillar);
    const capM = addBox(g, 0.3, 0.08, 0.3, stoneLightM, px - Math.sin(rz) * 0.85, 1.98, 0, rz);
    capM.scale.set(1, 1, 1);
    g.add(stone(0.14, 0.08, 0.11, stoneDarkM, px + side * 0.26, 0.045, 0.2));
    const shell = blob(0.05, 0.04, 0.02, mat(0xf2e3c6, 0.5), px - side * 0.22, 0.05, 0.26);
    shell.rotation.z = side * 0.5;
    g.add(shell);
  });

  addBox(g, 1.7, 0.14, 0.22, woodDarkM, 0, 1.78, 0);
  for (const sx of [-1, 1]) {
    addBox(g, 0.09, 0.19, 0.28, woodLightM, sx * 0.82, 1.78, 0);
  }
  const arcY = (x: number) => 1.98 - 0.1 * Math.pow(x / 0.85, 2);
  const arcAngle = (x: number) => Math.atan(-0.2 * x / 0.7225);
  for (let i = 0; i < 5; i++) {
    const cx = -0.64 + i * 0.32;
    addBox(g, 0.34, 0.11, 0.22, i % 2 ? woodDarkM : woodLightM, cx, arcY(cx), 0, arcAngle(cx));
  }

  const hubSign = new THREE.Group();
  hubSign.name = 'hubSign';
  hubSign.position.set(0, 1.71, 0.14);
  g.add(hubSign);
  for (const sx of [-1, 1]) {
    hubSign.add(limbSegment([sx * 0.14, 0, 0], [sx * 0.17, -0.09, 0.02], 0.012, ropeM));
  }
  const ferryPlank = namePlank(0.5, 0.36, mat(0xe8d3a8, 0.65), woodDarkM, true);
  ferryPlank.position.set(0, -0.28, 0.02);
  hubSign.add(ferryPlank);
  hubSign.add(blob(0.024, 0.024, 0.024, mat(0x2fa8a0, 0.5, { emissive: 0x2fa8a0, emissiveIntensity: 0.8 }), 0, -0.5, 0.03));

  for (const sx of [-1, 1]) {
    addBox(g, 0.05, 0.05, 0.2, woodDarkM, sx * 0.72, 1.72, 0.14);
    addCyl(g, 0.01, 0.01, 0.1, woodDarkM, sx * 0.72, 1.64, 0.24, 8);
    glowBall(g, sx < 0 ? 'hubGlow0' : 'hubGlow1', sx * 0.72, 1.51, 0.24, 0xffc06a, 0.065);
  }

  addBox(g, 0.6, 0.05, 0.42, stoneLightM, -0.12, 0.025, -0.4);
  addBox(g, 0.52, 0.05, 0.38, stoneDarkM, 0.18, 0.025, -0.78);

  return g;
}
