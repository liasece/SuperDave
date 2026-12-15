/**
 * corals.ts — 珊瑚与海葵类程序化模型（7 个建造器，独立成组）。
 *
 * 通用约定：原点在底部中心贴地（y=0），向上 +Y 生长，正面朝 +Z，
 * 名义尺寸约 1 单位；palette 键 body/tip/accent/inner（主理人清单传色，
 * 各建造器带原作色系缺省值）；确定性由 opts.seed 派生 LCG（缺省 7）。
 * 可动子组按 poseAnim 规约命名且原点落在支点：sway0（整株）、fan0（扇面，
 * 基部支点）、polyp（脑珊瑚沟纹，根心支点）、tentacle0（海葵触手冠，盘面
 * 支点）、glow0（发光梢端，根心收纳）。珊瑚多为硬质分枝，仅海绵整簇、
 * 海扇扇面、海葵触手与发光点需要动，命名只落在真正可动的物种上。
 */
import * as THREE from 'three';
import { tintHeight } from './finish.ts';
import { mat, mesh, blob, stone, taperedTube, latheMesh } from './base.ts';

type V3 = [number, number, number];

/** 确定性随机：缺省 seed=7，与全仓模型同口径，禁止 Math.random。 */
function seededRnd(opts: any) {
  let s = (((opts || {}).seed) >>> 0) || 7;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** 由倾角（离竖直）与方位角生成的单位方向，方位 0 朝 +X。 */
function dirVec(tilt: number, az: number): V3 {
  return [Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az)];
}
function addScaled(p: V3, d: V3, s: number): V3 {
  return [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s];
}
/** 三点变径管：起、中、梢，半径由 r0 线性收至 r1。 */
function addTube(parent: THREE.Group, pts: V3[], r0: number, r1: number, material: any, tub = 14, rad = 10) {
  const m = taperedTube(pts as any, (t: number) => r0 + (r1 - r0) * t, material, tub, rad);
  parent.add(m);
  return m;
}

/* ---------- 1. 鹿角珊瑚：三簇主干三级分枝，梢端浅色球收口 ---------- */
export function buildStaghornCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'staghorn_coral';
  const bodyM = mat(p.body ?? 0xe8836b, 0.6);
  const tipM = mat(p.tip ?? 0xf7d9b0, 0.5);
  const baseM = mat(p.accent ?? 0x8a7a68, 0.9);

  // 砾石底盘：棱面砾石压地，附几粒小石点出礁石附着感（灰褐由 accent 给）
  g.add(stone(0.40, 0.09, 0.32, baseM, 0, 0.045, 0));
  for (let i = 0; i < 3; i++) {
    const a = i * 2.15 + 0.5;
    g.add(stone(0.09, 0.045, 0.07, baseM, Math.cos(a) * 0.30, 0.03, Math.sin(a) * 0.24));
  }

  // 三簇主干错落：中簇略高，两侧簇方位朝外展开；每簇主干→两叉→侧芽三级
  const stalks = [
    { x: -0.22, z: -0.03, az: Math.PI, sc: 0.95 },
    { x: 0, z: 0.09, az: 0.9, sc: 1.12 },
    { x: 0.22, z: -0.03, az: 0, sc: 0.9 },
  ];
  for (const st of stalks) {
    const base: V3 = [st.x, 0.06, st.z];
    const len0 = 0.38 * st.sc * (0.92 + rnd() * 0.16);
    const d0 = dirVec(0.22 + rnd() * 0.12, st.az + (rnd() - 0.5) * 0.3);
    const node0 = addScaled(base, d0, len0);
    addTube(g, [base, addScaled(base, d0, len0 * 0.52), node0], 0.058 * st.sc, 0.046 * st.sc, bodyM);
    g.add(blob(0.062 * st.sc, 0.062 * st.sc, 0.058 * st.sc, bodyM, node0[0], node0[1], node0[2]));
    const joint = addScaled(base,d0,len0*.54);
    const elbow: V3 = [joint[0] + (st.x<0?-.14:.16),joint[1]+.04,st.z+.071];
    const finger: V3 = [elbow[0]+.025,elbow[1]+.145+rnd()*.071,elbow[2]];
    addTube(g,[joint,elbow,finger],.036,.021,bodyM,10,7);
    g.add(blob(.032,.042,.032,tipM,...finger));
    for (const side of [-1, 1]) {
      const tilt1 = 0.55 + rnd() * 0.2;
      const az1 = Math.PI * (side<0 ? 1 : 0) + st.az*.18 + (rnd()-.5)*.52;
      const d1 = dirVec(tilt1, az1);
      const len1 = 0.30 * st.sc * (0.9 + rnd() * 0.2);
      const mid1 = addScaled(node0, d1, len1 * 0.52);
      mid1[0] += side*.039;
      const end1 = addScaled(node0, d1, len1);
      addTube(g, [node0, mid1, end1], 0.042 * st.sc, 0.026 * st.sc, bodyM, 12);
      // 侧芽自分叉中段探出，鹿角的密感来自这一级短叉而非主干数量
      const dB = dirVec(tilt1 + 0.45 + rnd() * 0.2, az1 + side * 0.35);
      const lenB = 0.17 * st.sc * (0.85 + rnd() * 0.3);
      const endB = addScaled(mid1, dB, lenB);
      addTube(g, [mid1, addScaled(mid1, dB, lenB * 0.5), endB], 0.024 * st.sc, 0.014 * st.sc, bodyM, 8, 8);
      g.add(blob(0.032 * st.sc, 0.034 * st.sc, 0.032 * st.sc, tipM, endB[0], endB[1], endB[2]));
      g.add(blob(0.046 * st.sc, 0.05 * st.sc, 0.044 * st.sc, tipM, end1[0], end1[1], end1[2]));
    }
  }
  return g;
}

/* ---------- 2. 脑珊瑚：扁半球本体 + 蜿蜒沟纹沟脊，沟纹组 polyp ---------- */
export function buildBrainCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'brain_coral';
  const bodyM = mat(0xffffff,.56,{vertexColors:true});
  const grooveM = mat(new THREE.Color(p.tip ?? 0xffbd9c).lerp(new THREE.Color(p.body ?? 0xff9268), .48), .62);
  const polyp = new THREE.Group();
  polyp.name = 'polyp';
  g.add(polyp);

  // 脑珊瑚沿经线绕到背面。用同一球面放置沟脊，让侧面与顶部在呼吸时一起起伏。
  const dome = mesh(tintHeight(new THREE.SphereGeometry(1, 48, 24), p.accent ?? 0x983451,
    p.body ?? 0xff9b79), bodyM, 0, .171, 0);
  dome.scale.set(.513, .374, .483);
  const pos = dome.geometry.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setY(i, Math.max(-.455, pos.getY(i)));
  dome.geometry.computeVertexNormals();
  polyp.add(dome);

  const phase = rnd() * 6;
  const onDome = (a: number, b: number): V3 => {
    const r = Math.cos(b);
    return [.512 * r * Math.sin(a), .171 + .372 * Math.sin(b), .482 * r * Math.cos(a)];
  };
  const path: V3[] = [];
  for (let j = 0; j <= 320; j++) {
    const t = j / 320;
    const a = t * 5.2 * Math.PI * 2;
    const b = -.284 + t * 1.821 + (.103 * Math.sin(a * 7 + phase) + .048 * Math.sin(a * 11)) * (1-t*t);
    path.push(onDome(a + .095 * Math.sin(a * 7.2), b));
  }
  polyp.add(taperedTube(path, t => .0275 * (.82 + .2 * Math.cos(t * 3)), grooveM, 416, 8));
  for (let j = 0; j < 25; j++) {
    const a = j * 2.384, b = -.138 + 1.431 * rnd();
    const [x,y,z] = onDome(a, b);
    polyp.add(blob(.024, .024, .024, grooveM, x, y, z));
  }
  return g;
}

/* ---------- 3. 桌珊瑚：短粗干 + 宽大薄盘 + rim 环 + 盘底放射肋 ---------- */
export function buildTableCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'table_coral';
  const bodyM = mat(p.body ?? 0xd98a5f, 0.6);
  const tipM = mat(p.tip ?? 0xf7d9b0, 0.5);
  const accentM = mat(p.accent ?? 0xa35f3f, 0.65);

  // 盘缘随半径起伏，幼盘从主干两侧错层生出。
  const trunkM = latheMesh([
    [0.001, 0], [0.21, 0], [0.185, 0.10], [0.155, 0.28], [0.17, 0.44], [0.21, 0.52], [0.001, 0.54],
  ], bodyM, 36);
  g.add(trunkM);
  function ripple(geometry: THREE.BufferGeometry) {
    const positions = geometry.getAttribute('position');
    for(let i=0;i<positions.count;i++){
      const x=positions.getX(i), z=positions.getZ(i), a=Math.atan2(z,x), r=Math.hypot(x,z);
      const k = 1+.115*Math.sin(7*a)*r+.083*Math.cos(4*a)*r;
      positions.setXYZ(i,x*k,positions.getY(i)+Math.cos(a*7)*.17*r*r,z*k);
    }
    geometry.computeVertexNormals();
  }

  // 桌面盘：轮廓自盘底心沿下表面出至缘口再回折上表面，顶微凸、缘向下薄收
  const disc = latheMesh([
    [0.001, 0.52], [0.18, 0.53], [0.34, 0.55], [0.48, 0.57], [0.58, 0.60], [0.60, 0.63],
    [0.56, 0.67], [0.40, 0.70], [0.20, 0.71], [0.001, 0.72],
  ], bodyM, 56);
  ripple(disc.geometry);
  g.add(disc);

  const rim = mesh(new THREE.TorusGeometry(.571,.021,6,56).rotateX(Math.PI/2),tipM,0,.658,0);
  ripple(rim.geometry);
  g.add(rim);
  for (const side of [-1,1]) {
    const tier = new THREE.Group();
    tier.add(disc.clone(),rim.clone());
    tier.scale.setScalar(side < 0 ? .58 : .49);
    tier.position.set(side*.32,side < 0 ? -.08 : .091,.12);
    tier.rotation.z = side*.19;
    g.add(tier);
  }
  // 盘底放射肋：细管自干顶向缘口斜下，背面结构在侧下视角才显形
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const cx = Math.cos(a), sz = Math.sin(a);
    addTube(g, [
      [cx * 0.08, 0.53, sz * 0.08],
      [cx * 0.30, 0.548, sz * 0.30],
      [cx * 0.50, 0.588, sz * 0.50],
    ], 0.02, 0.012, accentM, 10, 8);
  }

  // 盘面疹粒环：小扁球散布上表面，近看是珊瑚虫口、远看是盘面肌理
  const topProf: [number, number][] = [[0, 0.72], [0.20, 0.71], [0.40, 0.70], [0.56, 0.67]];
  const topY = (r: number) => {
    for (let i = 1; i < topProf.length; i++) {
      if (r <= topProf[i][0]) {
        const [r0, y0] = topProf[i - 1], [r1, y1] = topProf[i];
        return y0 + (y1 - y0) * ((r - r0) / Math.max(0.001, r1 - r0));
      }
    }
    return 0.67;
  };
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rnd() * 0.3;
    const r = 0.30 + rnd() * 0.18;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    g.add(blob(0.028, 0.016, 0.028, i % 3 === 0 ? tipM : accentM, x, topY(r) + .17*r*r*Math.cos(a*7), z));
  }
  return g;
}

/* ---------- 4. 海扇：透空的放射肋网，整扇 fan0 ---------- */
export function buildFanCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'fan_coral';
  const fanM = mat(p.body ?? 0xc95f7a, 0.65, { side: THREE.DoubleSide });
  const ribM = mat(p.accent ?? 0xe88aa0, 0.6);
  const baseM = mat(p.tip ?? 0x8a7a68, 0.9);

  // 岩基：扁石压地垫住扇柄，扇体质量感落在基座而非扇面根部
  g.add(stone(0.19, 0.08, 0.14, baseM, 0, 0.04, 0));
  g.add(stone(0.07, 0.04, 0.05, baseM, -0.17, 0.025, 0.08));
  g.add(stone(0.06, 0.035, 0.05, baseM, 0.16, 0.02, -0.07));
  g.add(blob(0.10, 0.09, 0.09, fanM, 0, 0.08, 0));

  // 在相邻的放射枝间长出细枝，保留真正的透光孔。支点留在基座上。
  const fan = new THREE.Group();
  fan.name = 'fan0';
  fan.position.y = .09;
  g.add(fan);
  const tip = mat(p.tip ?? 0xffd692);
  const ribs: V3[][] = [];
  for (let j=0;j<=10;j++) {
    const theta = (j-5)*.215;
    const length = .85 + rnd()*.13 - Math.abs(theta)*.17;
    const points: V3[] = [];
    for (let k=0;k<=6;k++) {
      const t = k/6, a = theta*(1.26-.36*t) + .033*Math.sin(k*3+j);
      points.push([Math.sin(a)*t*length,Math.cos(a)*length*t,.065*Math.sin(j*.9+t*4.7)*t]);
    }
    const end=points[6];
    addTube(fan,points,.031,.011,fanM,14,7);
    fan.add(blob(.019,.027,.019,tip,...end));
    if (j) {
      for (let k=2;k<=6;k++) {
        const a = ribs[j-1][k], b = points[k], c:V3=[(a[0]+b[0])/2,(a[1]+b[1])/2+.043*(k%2?-1:1),(a[2]+b[2])/2];
        addTube(fan,[a,c,b],.010,.008,k%3?fanM:ribM,6,5);
        if (k>=4) addTube(fan,[points[k-1],c,[c[0],c[1]+.071,c[2]]],.011,.006,fanM,6,5);
      }
    }
    ribs.push(points);
  }
  return g;
}

/* ---------- 5. 管海绵：五根 lathe 竖管错落，口缘环 + 深色内盘，整簇 sway0 ---------- */
export function buildTubeSponge(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'tube_sponge';
  const bodyM = mat(0xffffff, .63, { side: THREE.DoubleSide,vertexColors:true });
  const innerM = mat(p.inner ?? 0x5a3a1a, 0.85);
  const rimM = mat(p.tip ?? 0xf7d9b0, 0.55);
  const baseM = mat(p.accent ?? 0xb97f2a, 0.85);

  // 整簇同组摇摆：管束根心即支点，管子只绕基部小幅倾摆
  const sway0 = new THREE.Group();
  sway0.name = 'sway0';
  g.add(sway0);
  sway0.add(stone(0.46, 0.07, 0.36, baseM, 0, 0.035, 0));

  // 单管轮廓：外壁上行、越口缘、贴内壁下行至内底心，一件 lathe 成壶嘴管
  const tubeProf = (h: number, r: number): [number, number][] => [
    [0.001, 0], [r * 0.92, 0], [r, h * 0.06], [r * 0.96, h * 0.45], [r * 0.88, h * 0.8],
    [r * 0.92, h * 0.96], [r * 0.86, h], [r * 0.68, h * 0.98], [r * 0.60, h * 0.75],
    [r * 0.58, h * 0.45], [r * 0.40, h * 0.30], [0.001, h * 0.28],
  ];
  const tubes = [
    { x: 0, z: 0, h: 0.92, r: 0.17, rz: 0.02 },
    { x: -0.29, z: -0.06, h: 0.68, r: 0.13, rz: 0.09 },
    { x: 0.28, z: -0.04, h: 0.78, r: 0.14, rz: -0.07 },
    { x: 0.15, z: 0.17, h: 0.50, r: 0.11, rz: -0.05 },
    { x: -0.13, z: -0.19, h: 0.56, r: 0.11, rz: 0.06 },
  ];
  for (const t of tubes) {
    const tg = new THREE.Group();
    tg.position.set(t.x, 0.03, t.z);
    tg.rotation.set(.26+rnd()*.21, 0, t.rz*1.7 + (rnd() - .5)*.11);
    const tube = latheMesh(tubeProf(t.h,t.r),bodyM,24);
    tintHeight(tube.geometry,p.accent ?? 0xd8653d,p.body ?? 0xffb73b);
    tg.add(tube);
    for (let i=0;i<8;i++){
      const x = Math.sin(i*2.32)*t.r*.72, y = t.h*(.19+i*.087);
      const z = Math.sqrt((t.r*(1-y*.14))**2-x*x);
      tg.add(blob(.016,.018,.014,rimM,x,y,z));
    }
    // 管口内盘：沉在内腔中段的深色圆面，俯看时给出管深而不是见底反光
    tg.add(mesh(new THREE.CylinderGeometry(t.r * 0.55, t.r * 0.55, 0.015, 20), innerM, 0, t.h * 0.38, 0));
    const rim = mesh(new THREE.TorusGeometry(t.r * 0.82, 0.02, 10, 32), rimM, 0, t.h * 0.99, 0);
    rim.rotation.x = Math.PI / 2;
    tg.add(rim);
    sway0.add(tg);
  }
  return g;
}

/* ---------- 6. 深海发光珊瑚：贴地密枝 + 发光梢端收进 glow0 ---------- */
export function buildGlowCoral(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'glow_coral';
  const bodyM = mat(0xffffff, .55, {vertexColors:true});
  const joints = mat(p.body ?? 0x46357e,.53);
  const baseM = mat(p.accent ?? 0x2c2058, 0.85);
  const glowC = p.tip ?? 0x7ef0e0;
  const glowM = mat(glowC, 0.3, { emissive: glowC, emissiveIntensity: 1.6 });

  // 暗色岩丘垫底：深海珊瑚贴地生长，丘体压低让发光点成为视觉重心
  g.add(stone(0.38, 0.11, 0.32, baseM, 0, 0.055, 0));
  g.add(stone(0.10, 0.05, 0.08, baseM, -0.30, 0.03, 0.14));
  g.add(stone(0.08, 0.045, 0.07, baseM, 0.28, 0.025, -0.12));

  // 发光件全数收进 glow0（根心支点），后续可只脉动发光点而不动枝体
  const glow0 = new THREE.Group();
  glow0.name = 'glow0';
  g.add(glow0);

  // 五簇短枝围拢：中心一簇略挺、四周向外摊，比鹿角短而密、贴地展开
  const stalks: { x: number; z: number; az: number; sc: number }[] = [
    { x: 0, z: 0.02, az: 0.7, sc: 1.1 },
  ];
  for (let i = 0; i < 4; i++) {
    const a = 0.4 + i * (Math.PI / 2) + 0.35;
    stalks.push({ x: Math.cos(a) * 0.16, z: Math.sin(a) * 0.16, az: a, sc: 0.9 + rnd() * 0.15 });
  }
  for (const st of stalks) {
    const base: V3 = [st.x, 0.08, st.z];
    const len0 = 0.34 * st.sc * (0.9 + rnd() * 0.2);
    const d0 = dirVec(0.34 + rnd() * 0.15, st.az + (rnd() - 0.5) * 0.3);
    const node0 = addScaled(base, d0, len0);
    const arm = addTube(g,[base,addScaled(base,d0,len0*.52),node0],.052*st.sc,.042*st.sc,bodyM,12);
    tintHeight(arm.geometry,p.accent ?? 0x322068,p.body ?? 0x6351bc);
    g.add(blob(0.052 * st.sc, 0.052 * st.sc, 0.05 * st.sc, joints, node0[0], node0[1], node0[2]));
    for (const side of [-1, 1]) {
      const tilt1 = 0.62 + rnd() * 0.25;
      const az1 = st.az + side * (0.55 + rnd() * 0.25);
      const d1 = dirVec(tilt1, az1);
      const len1 = 0.26 * st.sc * (0.9 + rnd() * 0.2);
      const mid1 = addScaled(node0, d1, len1 * 0.5);
      const end1 = addScaled(node0, d1, len1);
      mid1[0] += side*.031;
      const shoot = addTube(g,[node0,mid1,end1],.036*st.sc,.022*st.sc,bodyM,10);
      tintHeight(shoot.geometry,p.body ?? 0x6351bc,glowC);
      glow0.add(blob(0.045, 0.048, 0.045, glowM, end1[0], end1[1], end1[2]));
      glow0.add(blob(0.028, 0.03, 0.028, glowM, mid1[0], mid1[1], mid1[2]));
    }
  }
  return g;
}

/* ---------- 7. 海葵：圆柱基座 + 盘面 + 向外弯垂触手冠 tentacle0 ---------- */
export function buildAnemone(p: any = {}, opts: any = {}): THREE.Group {
  const rnd = seededRnd(opts);
  const g = new THREE.Group();
  g.name = 'anemone';
  const bodyM = mat(p.body ?? 0xd96a8a, .58);
  const tendril = mat(0xffffff,.51,{vertexColors:true});
  const accentM = mat(p.accent ?? 0xb84a6e, 0.6);
  const tipM = mat(p.tip ?? 0xf7d9b0, 0.5);
  const innerM = mat(p.inner ?? 0x7a2e4a, 0.7);

  // 圆柱基座：lathe 直筒略收至盘沿，足盘扁环外扩贴地，柱身给触手冠立足
  g.add(latheMesh([
    [0.001, 0], [0.34, 0], [0.36, 0.08], [0.32, 0.22], [0.30, 0.30], [0.34, 0.34], [0.001, 0.36],
  ], bodyM, 40));
  g.add(stone(0.38, 0.05, 0.38, accentM, 0, 0.025, 0));
  // 盘面与中心口：盘面浅盖柱顶，深色口居中，触手自盘面外圈生出
  g.add(mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.05, 32), accentM, 0, 0.35, 0));
  g.add(blob(0.09, 0.028, 0.09, innerM, 0, 0.375, 0));

  // 触手冠：支点落盘面中心，外圈八根向外弯垂、内圈五根较直上探
  const crown = new THREE.Group();
  crown.name = 'tentacle0';
  crown.position.set(0, 0.36, 0);
  g.add(crown);
  const tentacle = (az: number, ringR: number, len: number, droop: boolean) => {
    const radial: V3 = [Math.cos(az), 0, Math.sin(az)];
    const start: V3 = [radial[0] * ringR, 0.015, radial[2] * ringR];
    const mid: V3 = droop
      ? [start[0] + radial[0] * len * 0.30, 0.015 + len * 0.55, start[2] + radial[2] * len * 0.30]
      : [start[0] + radial[0] * len * 0.12, 0.015 + len * 0.55, start[2] + radial[2] * len * 0.12];
    const tip: V3 = droop
      ? [start[0] + radial[0] * len * 0.88, 0.015 + len * 0.40, start[2] + radial[2] * len * 0.88]
      : [start[0] + radial[0] * len * 0.28, 0.015 + len * 0.85, start[2] + radial[2] * len * 0.28];
    const section = addTube(crown,[start,mid,tip],.042,.022,tendril,12,8);
    tintHeight(section.geometry,p.accent ?? 0xa83467,p.tip ?? 0xffc1b2);
    crown.add(blob(0.042, 0.046, 0.042, tipM, tip[0], tip[1], tip[2]));
  };
  for (let i = 0; i < 8; i++) {
    tentacle((i / 8) * Math.PI * 2 + rnd() * 0.2, 0.24, 0.31 + rnd() * 0.21, true);
  }
  for (let i = 0; i < 5; i++) {
    tentacle((i / 5) * Math.PI * 2 + 0.4 + rnd() * 0.2, 0.10, 0.30 + rnd() * 0.06, false);
  }
  return g;
}
