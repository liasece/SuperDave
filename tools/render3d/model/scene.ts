/**
 * scene.ts — 场景：小船（buildBoat）、水下全屏场景与作物（buildScene/buildCrop）、
 * 姿态驱动（poseAnim）。拆分自原聚合模块（2026-12-11），行为不变。
 * 餐厅全景已拆到 restaurant.ts：buildScene 的 restaurant_day/night 分支只转发
 * buildRestaurant（独立组件组装），旧分支的手工拼装代码随拆分删除——改餐厅
 * 形制去 restaurant.ts，不要在这里另开分支，否则组件与全景会两套坐标打架。
 */
import * as THREE from 'three';
import { mat, mesh, blob, stone, fin, finFan, taperedTube, latheMesh, limbSegment, FARM_CLOUD_TILE_W, FARM_CLOUD_SPEED, REST_CLOUD_TILE_W, REST_CLOUD_SPEED } from './base.ts';
import { horizon, softBox, tintHeight } from './finish.ts';
import { buildRestaurant } from './restaurant.ts';
import { buildReefPart } from './reef-parts.ts';
import { buildSlopePart } from './slope-parts.ts';
import { slopeY } from './slope.ts';
import { buildKelp } from './crops/kelp.ts';
import { buildKelp2 } from './crops/kelp2.ts';
import { buildSeagrape } from './crops/seagrape.ts';
import { buildCoralCrop } from './crops/coral.ts';

/** 船体和救生圈保留暖色，窗玻璃和水线借用海面反光色。 */
export function buildBoat(p: any = {}, opts?: any) {
  const g = new THREE.Group();
  const hull = mat(p.hull ?? 0xe16b4e, .7, {vertexColors:true});
  const deck = mat(p.deck ?? 0xd9b98a, 0.7);
  const white = mat(0xf4efe4, 0.6);
  // 船体：Extrude 侧面轮廓——左端尖船头、右端方艉、底缘上收的龙骨弧，挤出深度成船宽；
  // 甲板线取平，船头尖角与艉部直角同在一层轮廓里，不再压扁球+另贴尖角的拼装
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-1.62, 0.4); // 船头尖（甲板高，朝左）
  hullShape.lineTo(1.48, 0.4); // 平甲板线至艉
  hullShape.quadraticCurveTo(1.56, 0.4, 1.56, 0.16); // 艉封板下收
  hullShape.quadraticCurveTo(1.56, -0.2, 1.15, -0.34); // 艉下弧
  hullShape.lineTo(-0.85, -0.44); // 龙骨底（中段最深）
  hullShape.quadraticCurveTo(-1.3, -0.4, -1.48, -0.1); // 船头下缘上收
  hullShape.quadraticCurveTo(-1.6, 0.14, -1.62, 0.4); // 收回船头尖
  const hullBody = mesh(
    new THREE.ExtrudeGeometry(hullShape, { depth: 0.84, bevelEnabled: true, bevelSize: 0.055, bevelThickness: 0.045, bevelSegments: 2, curveSegments: 16 }),
    hull, 0, 0, -0.42,
  );
  // 弧底处过渡到冷色的吃水线，甲板反射暖光，保留船体原有的红褐色。
  tintHeight(hullBody.geometry, 0x844f87, 0xffdec2);
  g.add(hullBody);
  // 甲板：贴着船体顶缘的薄板，船头端削尖、艉端与船体齐平，上表面 y≈0.5
  const deckShape = new THREE.Shape();
  deckShape.moveTo(-1.56, 0.38);
  deckShape.lineTo(1.5, 0.38);
  deckShape.lineTo(1.54, 0.48);
  deckShape.lineTo(-1.28, 0.48);
  deckShape.quadraticCurveTo(-1.5, 0.47, -1.56, 0.38);
  g.add(mesh(
    new THREE.ExtrudeGeometry(deckShape, { depth: 0.92, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.025, bevelSegments: 1, curveSegments: 10 }),
    deck, 0, 0, -0.46,
  ));
  // 舷侧水线条：船体上缘一道深色压条，勾出甲板与船壳的分界
  g.add(mesh(new THREE.BoxGeometry(2.85, 0.07, 0.98), mat(0x5d3f28, 0.7), 0.02, 0.35, 0));
  // 棚屋：比例收小，底缘坐进甲板（顶面 y≈0.96），占船长约四分之一
  const cabinX = 0.55, cabinW = 0.82, cabinH = 0.48, cabinD = 0.68;
  const cabinBaseY = 0.48;
  g.add(softBox(cabinW, cabinH, cabinD, white, cabinX, cabinBaseY + cabinH / 2, 0, .055));
  // 驾驶舱玻璃（#306）：黄顶棚下整面深蓝玻璃带，正面大窗 + 朝船头侧窗框，玻璃面收进棚壁只留光面
  const winM = mat(0x22303f, 0.35);
  const glassM = mat(0x21869c, 0.24, { metalness: 0.22 });
  g.add(mesh(new THREE.BoxGeometry(0.56, 0.26, 0.02), glassM, cabinX - 0.02, cabinBaseY + 0.3, cabinD / 2 + 0.012));
  g.add(mesh(new THREE.BoxGeometry(0.02, 0.26, 0.42), glassM, cabinX - cabinW / 2 - 0.012, cabinBaseY + 0.3, 0));
  // 舷窗：朝相机侧面一块深色方窗（玻璃带下沿保留，引出舱面层次），位置让开救生圈（窗在左、圈靠右缘）
  g.add(mesh(new THREE.BoxGeometry(0.3, 0.24, 0.03), winM, cabinX - 0.16, cabinBaseY + 0.3, cabinD / 2 + 0.008));
  // 舱门：朝船头的一面（-X 面）一块深色门板，门上小窗带浅框，门边一颗小把手
  const doorM = mat(0x4a3421, 0.7);
  g.add(mesh(new THREE.BoxGeometry(0.035, 0.38, 0.26), doorM, cabinX - cabinW / 2 - 0.012, cabinBaseY + 0.21, 0.02));
  g.add(mesh(new THREE.BoxGeometry(0.04, 0.13, 0.15), white, cabinX - cabinW / 2 - 0.012, cabinBaseY + 0.3, 0.02));
  g.add(mesh(new THREE.BoxGeometry(0.045, 0.09, 0.11), winM, cabinX - cabinW / 2 - 0.014, cabinBaseY + 0.3, 0.02));
  g.add(blob(0.025, 0.025, 0.025, mat(0x8a7a5a, 0.35), cabinX - cabinW / 2 - 0.045, cabinBaseY + 0.2, 0.11));
  // 拱棚跨出驾驶舱，带卷边的遮阳布沿两舷略下垂。
  const canvas = mat(p.roof ?? 0xffb533, .63), cream = mat(0xffedb6, .72);
  const canopyY = cabinBaseY + cabinH;
  g.add(softBox(1.08, .13, .94, canvas, cabinX, canopyY + .065, 0, .057));
  for (let i = -3; i <= 3; i++) {
    const x = cabinX + .15 * i;
    g.add(softBox(.15, .055, .94, i % 2 ? canvas : cream, x, canopyY + .12, 0, .022));
    for (const z of [-.458, .458]) {
      g.add(blob(.078, .084, .036, i % 2 ? canvas : cream, x, canopyY + .01, z));
    }
  }
  // 灯串顺着绳索的垂度落位，顶端固定在桅杆和棚顶。
  const halyard = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-.75, 1.72, -.25), new THREE.Vector3(.21, 1.12, -.25), new THREE.Vector3(1.04, canopyY + .1, -.25),
  );
  g.add(mesh(new THREE.TubeGeometry(halyard, 18, .013, 6, false), winM));
  const pennants = [mat(0xff6a5b), cream, mat(0x31c7bc)];
  for (let i = 1; i <= 7; i++) {
    const a = halyard.getPoint(i / 8);
    const cloth = fin(.15, .156, .025, pennants[i % 3], a.x, a.y - .075, a.z, Math.PI - .17);
    g.add(cloth);
  }
  // 桅 + 三角小旗：桅根坐进甲板，旗向艉侧（右）飘，旗面用 Extrude 小三角带厚度
  g.add(mesh(new THREE.CylinderGeometry(0.04, 0.055, 1.42, 10), deck, -0.75, 1.16, 0));
  const flagShape = new THREE.Shape();
  flagShape.moveTo(0, 0.09);
  flagShape.lineTo(0.44, 0.015);
  flagShape.lineTo(0, -0.09);
  flagShape.closePath();
  // 旗组原点落在桅杆挂旗边，旗面与色条同组供 poseAnim 绕桅摆动（名 flag），条随面走不脱位
  const flagG = new THREE.Group();
  flagG.name = 'flag';
  flagG.position.set(-0.71, 1.78, -0.015);
  const flag = mesh(
    new THREE.ExtrudeGeometry(flagShape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 }),
    mat(0xf7b733, 0.6), 0, 0, 0,
  );
  flagG.add(flag);
  // 旗面色条：三角旗正面两道斜条（红、白），沿旗面向艉收小，不越出旗面轮廓
  // 色条红源改为船身红褐（顶棚已改黄，旗条不再借用顶棚色，保证旗面与新色板同源）
  const stripeM1 = mat(p.hull ?? 0x9e4a32, 0.6);
  const stripeM2 = mat(0xf4efe4, 0.6);
  const stripe1 = mesh(new THREE.BoxGeometry(0.16, 0.032, 0.014), stripeM1, 0.11, 0.035, 0.047);
  stripe1.rotation.z = -0.18;
  flagG.add(stripe1);
  const stripe2 = mesh(new THREE.BoxGeometry(0.12, 0.028, 0.014), stripeM2, 0.14, -0.015, 0.047);
  stripe2.rotation.z = -0.18;
  flagG.add(stripe2);
  g.add(flagG);
  // 桅横杆（吊臂）：自桅身向艉侧伸出的横杆，杆端垂一根短绳，绳下挂小钩
  const boom = mesh(new THREE.CylinderGeometry(0.022, 0.03, 0.72, 8), deck, -0.42, 1.60, 0);
  boom.rotation.z = Math.PI / 2 - 0.22;
  g.add(boom);
  const ropeM = mat(0x6b543a, 0.8);
  g.add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 6), ropeM, -0.1, 1.43, 0));
  const hook = mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 16, Math.PI * 1.35), mat(0x555f6a, 0.4), -0.1, 1.31, 0);
  hook.rotation.z = Math.PI * 0.85;
  g.add(hook);
  // 救生圈三只（#489/#304）：橙白四段环，两只挂棚屋朝相机侧面（右缘与左缘），
  // 第三只挂船头栏立柱朝向相机一侧——首见位回到艇上，不再唯一起在岸屋墙上；
  // 橙改 0xf07d26（旧红白单圈的红源随顶棚改黄后已失效，此处独立落橙色，不再借顶棚色）
  const ringOrangeM = mat(0xff6037, 0.6);
  const addLifeRing = (rx: number, ry: number, rz: number) => {
    g.add(mesh(new THREE.TorusGeometry(0.13, 0.045, 10, 24), white, rx, ry, rz));
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      const patch = mesh(new THREE.TorusGeometry(.13, .047, 8, 6, .76), ringOrangeM, rx, ry, rz);
      patch.rotation.z = a - .38;
      g.add(patch);
    }
  };
  addLifeRing(cabinX + cabinW / 2 - 0.16, cabinBaseY + 0.27, cabinD / 2 + 0.055);
  addLifeRing(cabinX - cabinW / 2 + 0.02, cabinBaseY + 0.27, cabinD / 2 + 0.055);
  // 第三只救生圈挂船头栏：栏立柱与顶杆在下一段才落位（railZ=0.44、顶杆 y=0.8），
  // 圈心取栏中段 (-1.02, 0.66, 0.44)，与栏杆同面朝相机，位置不依赖声明顺序。
  addLifeRing(-1.02, 0.66, 0.44);
  // 甲板栏杆（#305）：朝相机侧纵向一排之外，船头横向绕栏补到船头尖端——
  // 船头段从 x=-1.32 向尖端 -1.58 交错两根立柱并以横杆绕头收口，艉侧不再续栏（跳板区留口）
  const railM = mat(0x825842, 0.65);
  const railZ = 0.405, railTopY = 0.76, deckTopY = 0.5;
  for (let i = 0; i < 8; i++) {
    const px = -1.32 + i * 0.39;
    g.add(mesh(new THREE.CylinderGeometry(0.018, 0.022, railTopY - deckTopY, 8), railM, px, (railTopY + deckTopY) / 2, railZ));
  }
  const topRail = mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.85, 8), railM, 0.05, railTopY, railZ);
  topRail.rotation.z = Math.PI / 2;
  g.add(topRail);
  const midRail = mesh(new THREE.CylinderGeometry(0.014, 0.014, 2.85, 8), railM, 0.05, railTopY - 0.16, railZ);
  midRail.rotation.z = Math.PI / 2;
  g.add(midRail);
  // 船头绕栏（横向）：立柱一根落船头尖内侧，顶杆沿 X 方向横贯船头两舷侧把纵栏绕到船头
  g.add(mesh(new THREE.CylinderGeometry(0.018, 0.022, railTopY - deckTopY, 8), railM, -1.52, (railTopY + deckTopY) / 2, 0));
  const bowRail = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.92, 8), railM, -1.45, railTopY, 0);
  bowRail.rotation.x = Math.PI / 2;
  g.add(bowRail);
  const bowMid = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.92, 8), railM, -1.45, railTopY - 0.16, 0);
  bowMid.rotation.x = Math.PI / 2;
  g.add(bowMid);
  // 船尾跳板（#305）：艉端甲板外伸一块带防滑条的木板，板面略低于甲板线，
  // 两侧各一根斜撑杆回咬船体，跳板旁留栏杆缺口（上下艇口），与艉部两只木箱错开不压叠
  const plankM = mat(0xb08a5c, 0.75);
  const plank = mesh(new THREE.BoxGeometry(0.62, 0.05, 0.56), plankM, 1.78, 0.46, 0);
  g.add(plank);
  for (let i = 0; i < 4; i++) {
    g.add(mesh(new THREE.BoxGeometry(0.04, 0.02, 0.5), mat(0x8a6a42, 0.8), 1.58 + i * 0.13, 0.495, 0));
  }
  for (const sz of [-1, 1]) {
    const brace = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 8), railM, 1.62, 0.28, sz * 0.22);
    brace.rotation.z = 0.85;
    g.add(brace);
  }
  // 甲板陈设：两只木箱（方箱前面加十字条收口）——一只坐艉部甲板，一只小箱叠在旁侧空地
  const crate = (x, y, z, s, rz = 0) => {
    const c = new THREE.Group();
    c.add(mesh(new THREE.BoxGeometry(s, s, s * 0.85), deck, 0, 0, 0));
    const stripM = mat(0x8a5f36, 0.75);
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const bar = mesh(new THREE.BoxGeometry(s * 1.25, s * 0.16, 0.02), stripM, 0, 0, s * 0.44);
      bar.rotation.z = a;
      c.add(bar);
    }
    c.position.set(x, y, z);
    c.rotation.y = rz;
    g.add(c);
  };
  crate(1.24, deckTopY + 0.14, 0.02, 0.28, 0.12);
  crate(1.02, deckTopY + 0.1, -0.24, 0.2, -0.2);
  // 绳圈一盘：平放在船头甲板，圆环加一圈深一号的同心环示意盘绕
  const ropeCoilM = mat(0xa8845c, 0.85);
  const coil = mesh(new THREE.TorusGeometry(0.13, 0.038, 10, 28), ropeCoilM, -1.12, deckTopY + 0.035, 0.08);
  coil.rotation.x = Math.PI / 2;
  g.add(coil);
  const coil2 = mesh(new THREE.TorusGeometry(0.075, 0.028, 10, 24), ropeCoilM, -1.12, deckTopY + 0.075, 0.08);
  coil2.rotation.x = Math.PI / 2;
  g.add(coil2);
  // 油桶一只：立在桅与棚屋之间的空甲板上，桶身两道箍环
  const drumM = mat(0x3f6d8e, 0.5);
  const drumX = -0.32, drumZ = -0.14;
  g.add(mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 18), drumM, drumX, deckTopY + 0.15, drumZ));
  for (const hy of [0.08, 0.22]) {
    const hoop = mesh(new THREE.TorusGeometry(0.113, 0.014, 8, 24), mat(0x2c2f33, 0.45), drumX, deckTopY + hy, drumZ);
    hoop.rotation.x = Math.PI / 2;
    g.add(hoop);
  }
  // 舷侧水线漆条（#491）：船身已改红褐主色，水线带降为辅助深红棕防污漆，
  // 上白下深红两道保留分层，但不再承担「红褐船身」识别（主色在 hull 本身）
  g.add(mesh(new THREE.BoxGeometry(2.6, 0.07, 0.02), mat(0xf4efe4, 0.65), 0.05, 0.26, 0.475));
  g.add(mesh(new THREE.BoxGeometry(2.45, 0.16, 0.02), mat(0x7c3324, 0.7), 0.08, 0.08, 0.475));
  // 船名「Nodens 68」（#490）：船头舷侧白板上以像素 rect 拼字（5×7 点阵，
  // 不引外部字体；字宽按九格船名和两侧留白确定，字面略高于铭牌）
  g.add(mesh(new THREE.BoxGeometry(1.32, 0.20, 0.025), white, -.69, .145, .486));
  const rim = mat(0x203342, .44);
  for (let i = 0; i < 4; i++) {
    const x = .21 + i * .32;
    g.add(mesh(new THREE.TorusGeometry(.073,.016,6,18), rim, x,.133,.491));
    g.add(mesh(new THREE.CircleGeometry(.064,18), glassM, x,.133,.49));
    g.add(blob(.025,.009,.005,white,x-.019,.166,.495));
  }
  for (let i = 0; i < 21; i++) g.add(blob(.012,.012,.008,deck,-1.29+i*.132,-.05,.481));
  g.add(mesh(new THREE.BoxGeometry(2.45,.032,.965), mat(0xffb338), .02,-.127,0));
  // 桅灯与前后舷灯用自发光材质，夜色中仍保留暖色。
  const lamp = new THREE.MeshBasicMaterial({color:0xffe591});
  for (const x of [.33,.55,.77]) {
    g.add(mesh(new THREE.BoxGeometry(.17,.168,.026),lamp,x,.79,.373));
    g.add(mesh(new THREE.BoxGeometry(.17,.018,.028),rim,x,.82,.39));
  }
  g.add(blob(.051,.059,.055,lamp,-.71,1.897,.02));
  const namePxM = mat(0x22303f, 0.6);
  // 5 列 × 7 行点阵字模（行自上而下，'1' 为亮点）：N o d e n s (空) 6 8
  const NAME_FONT: Record<string, string[]> = {
    N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    o: ['00000', '00000', '01110', '10001', '10001', '10001', '01110'],
    d: ['00001', '00001', '01101', '10011', '10001', '10001', '01111'],
    e: ['00000', '00000', '01110', '11111', '10000', '10000', '01110'],
    n: ['00000', '00000', '11010', '10101', '10001', '10001', '10001'],
    s: ['00000', '00000', '01111', '10000', '01110', '00001', '11110'],
    ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
    '6': ['00110', '01100', '11000', '10110', '10001', '10001', '01110'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  };
  const nameText = 'Nodens 68';
  const cellW = 0.021, cellH = 0.02, glyphPitch = cellW * 6.2;
  const nameTotalW = glyphPitch * nameText.length;
  const nameX0 = -.68 - nameTotalW / 2 + cellW / 2;
  const nameY0 = .145 + (cellH * 7) / 2 - cellH / 2;
  for (let gi = 0; gi < nameText.length; gi++) {
    const rows = NAME_FONT[nameText[gi]] || NAME_FONT[' '];
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        if (rows[r][c] !== '1') continue;
        g.add(mesh(
          new THREE.BoxGeometry(cellW * 1.01, cellH * 1.01, 0.012),
          namePxM,
          nameX0 + gi * glyphPitch + c * cellW,
          nameY0 - r * cellH,
          0.507,
        ));
      }
    }
  }
  // 艇上两人（#300）：出航候命站位——白发红衫老人立船头甲板整装备箱旁，
  // 黑衣潜水员戴潜水镜立桅与棚屋之间（整理装备姿，微俯身）；两人同艇同色板，
  // 昼夜两艇共用同一 buildBoat，故一处补齐两处同时到位，均不挂命名动画节点故不摆动。
  const skinM = mat(0xffc397, 0.6);
  const addAwaitFigure = (fx: number, fz: number, shirtColor: number, opts2: { whiteHair?: boolean; goggles?: boolean; lean?: number }) => {
    const fig = new THREE.Group();
    const shirtM = mat(shirtColor, 0.7);
    const pantsM = mat(0x2a2f36, 0.75);
    const footY = deckTopY + 0.02;
    // 双腿（直立站姿，脚面贴甲板）
    for (const lz of [-0.05, 0.05]) {
      fig.add(mesh(new THREE.BoxGeometry(0.07, 0.34, 0.07), pantsM, 0, footY + 0.17, lz));
      fig.add(mesh(new THREE.BoxGeometry(0.13, 0.05, 0.08), mat(0x1c1c1c, 0.7), -0.02, footY + 0.025, lz));
    }
    // 躯干红衫/黑衣：微俯身时整组绕髋前倾（潜水员整理装备 lean>0）
    const torso = new THREE.Group();
    torso.position.set(0, footY + 0.34, 0);
    torso.rotation.z = -(opts2.lean || 0);
    torso.add(blob(.123, .18, .135, shirtM, 0, .146, 0));
    // 双臂：老人双臂自然下垂，潜水员双臂前伸至腰前（整理胸前装备）
    const armFwd = opts2.goggles ? 0.16 : 0.03;
    for (const az of [-0.14, 0.14]) {
      const arm = mesh(new THREE.CapsuleGeometry(.039, .21, 4, 10), shirtM, armFwd, .104, az);
      arm.rotation.z = opts2.goggles ? -0.9 : -0.12;
      torso.add(arm);
    }
    // 头 + 发/镜：白发老人头顶白发块，潜水员额前深色潜水镜横带
    torso.add(blob(.11, .12, .102, skinM, 0, .405, 0));
    torso.add(blob(.036,.029,.032,skinM,-.079,.417,.017));
    torso.add(blob(.015,.018,.012,winM,-.044,.437,.076));
    torso.add(blob(.035,.04,.018,skinM,.04,.412,.081));
    torso.add(blob(.063,.145,.028,shirtM,.033,.151,.103));
    torso.add(blob(.039,.049,.047,skinM,armFwd-(opts2.goggles ? .123 : .018),opts2.goggles ? .011 : -.035,.14));
    if (opts2.whiteHair) {
      torso.add(blob(.078,.052,.085,white,-.032,.36,0));
      torso.add(mesh(new THREE.BoxGeometry(.13,.018,.025),white,0,.198,.119));
      torso.add(blob(0.09, 0.06, 0.09, mat(0xf4f4f4, 0.8), 0.01, 0.5, 0));
      fig.add(torso);
    } else {
      torso.add(blob(.098,.088,.096,rim,.026,.463,-.006));
      torso.add(blob(.045,.035,.014,glassM,-.063,.452,.093));
      torso.add(mesh(new THREE.BoxGeometry(0.1, 0.05, 0.19), mat(0x10222e, 0.35), -0.04, 0.45, 0));
      fig.add(torso);
    }
    fig.position.set(fx, 0, fz);
    g.add(fig);
  };
  // 老人（红衫白发）：船头甲板，立于绳圈与桅之间，面朝船头（-X）
  addAwaitFigure(-1.05, 0.18, 0xc0392b, { whiteHair: true });
  // 潜水员（黑衣潜水镜）：桅与棚屋之间，微俯身整理装备
  addAwaitFigure(-0.18, 0.22, 0x1f242b, { goggles: true, lean: 0.22 });
  return g;
}

/**
 * 全屏场景（1280×720 背景与 1920×150 海底条带）：固定构图，不走自动取景。
 * 用确定性种子散布礁石、海草、珊瑚、浮游点与室内陈设；坐标系即最终画布比例，
 * 因此渲染页必须给 fixedFrame 规格时跳过 fitCamera，否则边距会改变平铺口径。
 * mode: shallow/mid/deep/seafloor/restaurant_day/restaurant_night。
 */
export function buildScene(mode: string, p: any = {}, opts: any = {}) {
  // 清单 subtitle 是游戏键名（bg_shallow/bg_seafloor…），内部模式去掉 bg_ 前缀；
  // 漏了这一步时条带会误入通用海域分支、固定相机下只剩水色（已实测踩过）。
  if (typeof mode === 'string' && mode.startsWith('bg_')) mode = mode.slice(3);
  const g = new THREE.Group();
  const seed = Math.max(1, Math.floor(opts.seed || 7));
  let state = seed >>> 0 || 7;
  const rnd = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const backdropPlane = (w, h, color, x, y, z = -3.2, rough = 0.95) => {
    const m = mesh(new THREE.PlaneGeometry(w, h), mat(color, rough), x, y, z);
    m.name = 'scene-backdrop';
    g.add(m);
    return m;
  };
  /**
   * 组装口径（海域背景重做）：z 只决定图层（-3 远景/-2/-1 中景/0 近景正面），
   * 模型原生贴地 y=0，故落点纵坐标 = 摆放基线 y + 层内抬高量，缩放为 per-group
   * 克隆同一独立建造器产物（克隆树深拷贝几何引用与命名子组，poseAnim 照常命中），
   * 绝不把建造器在同组内改形。珊瑚/礁石/藻类/地标形态只有四份独立文件（corals/rocks/
   * algae/landmarks），这里不拼球体临时模型；深海发光系用发光件（自发光材质）不改色。
   */
  let placedSeq = 0; // 同场景拼多件时命名子组（sway0/glow0/reefBreath…）必须全树唯一
  const ANIM_NAMES = new Set(['sway0', 'fan0', 'tentacle0', 'glow0', 'polyp', 'plume0', 'reefBreath']);
  const isAnimName = (name: string) => ANIM_NAMES.has(name) || /^reefBreath\d+$/.test(name);
  const placed = (subtype: string, x: number, y: number, z: number, s: number, ry = 0, palette?: any, opts?: any) => {
    const part = buildReefPart(subtype, palette || {}, opts || {});
    const n = placedSeq++;
    part.traverse((o) => { if (o.name && isAnimName(o.name)) o.name = o.name.replace(/\d*$/, '') + n; });
    part.position.set(x, y + part.position.y * s, z);
    part.scale.setScalar(s);
    part.rotation.y = ry;
    g.add(part);
    return part;
  };
  /** 斜坡带拼装：地形带本身已带整屏坐标（x∈[-4.8,4.8]），这里只决定 z 图层与色调，
   *  独立预览使用同一条压缩后的轮廓，游戏世界单独使用实体礁台。
   *  命名子组（reefBreath）必须全树唯一，多个带拼同屏时逐件加后缀。 */
  const placedSlope = (subtype: string, z: number, palette?: any, opts?: any) => {
    const part = buildSlopePart(subtype, palette || {}, opts || {});
    const n = placedSeq++;
    part.traverse((o) => { if (o.name && /^reefBreath\d*$/.test(o.name)) o.name = o.name + n; });
    part.position.set(0, subtype === 'slopeFar' ? .52 : subtype === 'slopeMid' ? .2 : 0, z);
    g.add(part);
    return part;
  };
  /** 台地三件套摆放：台地/前景岩/崖柱是自由站立元素（原点在底部中心），
   *  与坡带整带不同，这里按踏面排布给 x/z/scale 并让底座坐进坡面 0.08，
   *  自己仍是一个独立模型件——这正是原作纵深的来源：平台站着崖壁、
   *  崖柱从平台伸起、前景大岩贴镜头压角，三者叠起来就是前中后景。 */
  const placedSlopePart = (subtype: string, x: number, y: number, z: number, s: number, ry = 0, palette?: any, opts?: any) => {
    const part = buildSlopePart(subtype, palette || {}, opts || {});
    const n = placedSeq++;
    part.traverse((o) => { if (o.name && /^reefBreath\d*$/.test(o.name)) o.name = o.name + n; });
    part.position.set(x, y + part.position.y * s, z);
    part.scale.setScalar(s);
    part.rotation.y = ry;
    g.add(part);
    return part;
  };
  // 九个景深参照点横跨整个预览画面，地图宽度和游泳路线的调整不再改变构图。
  const treadModelX = (k: number) => -4.8 + (k+.5) * 9.6/9;
  const treadFootY = (k: number) => slopeY(treadModelX(k)) - .085;


  /** 深海层位着色：按深度把全彩独立模型统一染深（遍历克隆材质后改色），
   *  发光件（带 emissive）保留发光色——与潜水世界层调用 ReefInstance 时的深海染法同口径。 */
  const tintDeep = (root: THREE.Object3D, color: number, k: number) => {
    const c = new THREE.Color(color);
    root.traverse((o: any) => {
      if (!o.isMesh || !o.material) return;
      const src = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!src || (src.emissive?.getHex() && src.emissiveIntensity > 0.05)) return;
      const m2 = src.clone();
      m2.color.lerp(c, k);
      o.material = m2;
    });
  };

  if (mode === 'seafloor') {
    /* 退役登记（#28，本域保留导出仅为预览条带契约）：裁定已删水平沙带世界绘制、改近景三件平铺，
     * diving 运行时已不再引用 bg_seafloor（只取 reef_slope_surface 沙纹与台地多边形）；本条带拼装保留
     * 供 preview 检视斜坡近景切片形制，运行时零引用。删导出须同步 render.ts 清单（他域文件），见回执跨文件规格。 */
    // 条带：水平坐标 -4..4，与固定相机看见的宽度一致（画布宽高比 12.8:1，
    // 垂直可见高度只有 8.4/12.8≈0.66）。所以构图必须压进 y∈[-0.33,0.33]，否则大半被裁掉。
    backdropPlane(8.4, 0.7, 0x2e7fa8, 0, 0.02, -1.8);
    // 海底条带改斜坡近景切片：条带纵高只有约 0.66 模型单位，整条世界坡面（高低约 4.7）
    // 压不进来，所以这里取近景沙面整带后只在纵向压扁拼入条带取景，横向坡向保持左高右低；
    // 物种点缀仍沿坡面脚点摆放（见下方循环的 slopeY 取高），不再贴一条水平线。
    {
      const stripSlope = new THREE.Group();
      const surf = buildSlopePart('slopeSurface', { body: 0xc9a86a, dark: 0xdcc08c, accent: 0x8a7355 }, { seed: 53 });
      const surfN = placedSeq++;
      surf.traverse((o) => { if (o.name && /^reefBreath\d*$/.test(o.name)) o.name = 'reefBreath' + surfN; });
      stripSlope.add(surf);
      stripSlope.scale.set(1, .18, 1);
      stripSlope.position.set(0, 0.12, 0.35);
      g.add(stripSlope);
    }
    // 独立组件克隆拼沙带：岩簇/沙丘打底、藻类与珊瑚点缀的密度与色彩口径同海域近景
    const stripCorals: Array<[string, Record<string, number>]> = [
      ['staghorn', { body: 0xe8836b, tip: 0xf7d9b0, accent: 0x8a6a4a }],
      ['brain', { body: 0xd96a8a, accent: 0xb84a6e, tip: 0xf2c9d4 }],
      ['tubesponge', { body: 0xe0a83c, inner: 0x5a3a1a, tip: 0xf7dd9a }],
      ['anemone', { body: 0xc95f7a, tip: 0xf2b8c6, inner: 0x7a2e4a }],
    ];
    let stripCoralN = 0;
    const stripSeed = () => Math.floor(rnd() * 1000000) + 1;
    for (let x = -3.9; x <= 3.9; x += 0.42) {
      // 脚点跟随斜坡（与上方条带同一次纵向压扁换算），而非贴水平线
      const lift = (slopeY(x) * .18 + 0.12) + 0.02;
      if (rnd() > 0.4) placed('rock', x, lift - 0.06, 0.3 + rnd() * 0.3, 0.14 + rnd() * 0.1, (rnd() - 0.5) * 0.6, { body: 0x6e6252, dark: 0x4a4034, accent: 0xf2e3c6 }, { seed: stripSeed(), variant: 0 });
      if (rnd() > 0.65) placed('dune', x + 0.22, lift - 0.07, 0.48, 0.26 + rnd() * 0.16, (rnd() - 0.5) * 0.4, { body: 0xd9c08a, dark: 0xb9a06e }, { seed: stripSeed() });
      if (rnd() > 0.5) placed(rnd() > 0.45 ? 'seagrass' : 'kelp', x + (rnd() - 0.5) * 0.2, lift + 0.02, 0.55 + rnd() * 0.2, 0.12 + rnd() * 0.08, (rnd() - 0.5) * 0.8, { body: 0x3e9a6a, dark: 0x2a6b45, accent: 0x9db45c }, { seed: stripSeed() });
      if (rnd() > 0.72) {
        const [kind, pal] = stripCorals[stripCoralN++ % stripCorals.length];
        placed(kind, x, lift, 0.42 + rnd() * 0.25, 0.14 + rnd() * 0.08, (rnd() - 0.5) * 0.6, pal, { seed: stripSeed() });
      }
      if (rnd() > 0.85) placed('starfish', x, lift + 0.02, 0.68, 0.14, rnd() * 0.8, { body: 0xe8836b, accent: 0xf2a65a, dark: 0xb96a44 }, { seed: stripSeed() });
      if (rnd() > 0.88) placed('conch', x + 0.1, lift + 0.01, 0.6, 0.16, rnd() * 0.8, { body: 0xe6c9a8, dark: 0xc9a06e, accent: 0xd98a5f }, { seed: stripSeed() });
    }
    placed('starfish', -2.35, slopeY(-2.35) * .18 + 0.14, 0.74, 0.18, 0.4, { body: 0xe8836b, accent: 0xf2a65a, dark: 0xb96a44 }, { seed: 11 });
    placed('scallop', 2.9, slopeY(2.9) * .18 + 0.14, 0.72, 0.17, -0.3, { body: 0xe8a87c, dark: 0xc4744f, accent: 0xf5cfa8 }, { seed: 13 });
    // 碎石粒加密：追加在原散布之后的小点层，尺寸与位置只压在沙带内
    const gravelM = mat(0x6e6252, 0.9);
    for (let i = 0; i < 30; i++) {
      const gx = -3.95 + rnd() * 7.9;
      const gy = slopeY(gx) * .18 + 0.16 + rnd() * 0.05;
      const gs = 0.014 + rnd() * 0.02;
      g.add(stone(gs, gs * 0.6, gs * 0.7, rnd() > 0.5 ? mat(0xe8d9b0, 0.8) : gravelM, gx, gy, 0.45 + rnd() * 0.3, { seed: Math.floor(rnd() * 1000000), detail: 0 }));
    }
    return g;
  }

  if (mode === 'restaurant_day' || mode === 'restaurant_night') {
    // 餐厅全景已拆为独立组件组装（model/restaurant.ts）：每件家具、墙面与外景
    // 各自一个 buildRestXxx 并单独登记成模，这里只按 mode 转发组装结果。
    return buildRestaurant(mode, p, opts);
  }


  // 海域背景：水层底色 + 远景剪影 + 中景礁石/沉船 + 近景海草珊瑚 + 浮游光点
  const cfg = {
    shallow: { top: 0x96f5e6, mid: 0x29bfdb, deep: 0x236cb5, far: 0x62c8dc, rock: 0x377fa3, sand: 0xc9a86a, kelp: 0x3e9a6a, coral: [0xe8836b, 0xf2a65a] },
    mid: { top: 0x399ac2, mid: 0x3259a1, deep: 0x31376a, far: 0x4573ac, rock: 0x40568b, sand: 0x8a7a5a, kelp: 0x2a7a5c, coral: [0xd96a8a, 0x7a9ec9] },
    deep: { top: 0x385687, mid: 0x202859, deep: 0x100f34, far: 0x393e73, rock: 0x242654, sand: 0x4a4238, kelp: 0x1d4a5c, coral: [0x5cc9c9, 0x3a8ab8] },
  }[mode] || { top: 0x2e86b8, mid: 0x155a8a, deep: 0x0a3550, far: 0x1d4a66, rock: 0x2a3f4d, sand: 0x8a7a5a, kelp: 0x2a7a5c, coral: [0xd96a8a, 0x7a9ec9] };
  g.add(horizon(9.6, [[-2.75, cfg.deep], [-.15, cfg.mid], [2.75, cfg.top]], -3.4));
  // 透射光束越向下越散，透明度也随路径衰减，避免水中出现硬边矩形。
  if (mode !== 'deep') {
    const beams = new THREE.Group();
    beams.name = 'beams';
    g.add(beams);
    for (let i = 0; i < 9; i++) {
      const w = .08 + rnd() * .46;
      const geo = new THREE.PlaneGeometry(w, 4.4, 4, 1);
      const points = geo.getAttribute('position');
      const colors: number[] = [];
      for (let j = 0; j < points.count; j++) {
        const u = points.getX(j) / w, top = points.getY(j) > 0;
        points.setX(j, u * w * (top ? 1 : 2.4));
        colors.push(.9, 1, .93, top ? (1 - 2 * Math.abs(u)) * .35 : 0);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
      const beam = mesh(geo, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, depthWrite: false}),
        -3.9 + i * 1.05 + rnd() * .8, .7, -2.53);
      beam.rotation.z = .33;
      beams.add(beam);
    }
  }
  // 远景礁石剪影带（浅/中/深同构）：独立巨砾与石拱压在水色层前，深处按 cfg 深底再压深一层
  // 三层斜坡地形带拼装（远景脊/中景坡面/近景沙面·岩面）：带体坐标已对齐世界坡面，
  // 拼装只决定 z 与各深度带色调；远景浅/中/深同构但色随 cfg 走，深海再压深一层。
  // 近景沙与岩按深度换占比：浅海沙多、中海沙岩各半、深海以岩为主、沙面压暗到深底色。
  // 台地化：远景与中景带体本身已是台地阶梯轮廓（slopeY 量化），带体色走岩色；
  // 近景沙面带不再整层铺沙（它会把台阶压平），深/中用岩面带打底，
  // 浅海只留一层薄沙面补台面帽子——沙只出现在台面上，不铺满整片剖面。
  placedSlope('slopeFar', -2.9, { body: cfg.far, dark: cfg.far }, { seed: 11 });
  placedSlope('slopeMid', -1.6, { body: cfg.rock, dark: cfg.rock }, { seed: 23 });
  // 中景台地层：中景坡面（lift 0.04）台面上再站一排小台地与崖柱，
  // 与远景阶梯同语言但尺度小一圈、色比中景岩深半档——原作那种
  // 「远山是台地、近处也是台地」的纵深就来自这种同构重复。
  for (let k = 0; k < 9; k++) {
    if (k % 2 === 0) continue; // 隔级放一件，中景留白给珊瑚层，避免糊成一堵墙
    const useColumn = k % 4 === 3;
    placedSlopePart(useColumn ? 'slopeColumn' : 'slopeTerrace', treadModelX(k) + (rnd() - 0.5) * 0.15, treadFootY(k) + 0.04, useColumn ? -1.45 : -1.3, useColumn ? 0.42 : 0.38, (rnd() - 0.5) * 0.4, { body: cfg.rock, dark: cfg.far, sand: cfg.sand }, { seed: Math.floor(rnd() * 1000000) + 1 });
  }
  // 近景带：三海都只铺岩面带（浅海多留一点沙帽色在台面上，靠台地件自带沙台面表达）；
  // 沙面整层会把台阶轮廓压平，这是上一版「一张大沙地」的直接原因。
  placedSlope('slopeRock', -0.55, { body: cfg.rock, dark: cfg.rock }, { seed: 53 });
  // 远景台地阶梯带（浅/中/深同构）：每级踏面一件台地（宽填踏面、色随远景），
  // 偶尔换崖柱成礁塔——远景不再是一排等高的巨砾，而是与近景同语言的阶梯礁山。
  // 深处按 cfg 深底再压深一层，色仍走 cfg.far 同源。
  for (let k = 0; k < 9; k++) {
    const useColumn = k % 3 === 1;
    const px = treadModelX(k);
    const far = placedSlopePart(useColumn ? 'slopeColumn' : 'slopeTerrace', px + (rnd() - 0.5) * 0.12, treadFootY(k) , -2.55, useColumn ? 0.62 + rnd() * 0.18 : 0.55, (rnd() - 0.5) * 0.3, { body: cfg.far, dark: cfg.far, sand: cfg.far }, { seed: Math.floor(rnd() * 1000000) + 1 });
    if (mode === 'deep') tintDeep(far, cfg.deep, 0.5);
  }
  // 签名地标（按深度只出对应地标，避免浅海长出深海热泉之类题材错位）
  if (mode === 'shallow') {
    placed('table', -2.7, slopeY(-2.7) + 0.02, -1.9, 0.85, 0.3, { body: 0xc2a15c, tip: 0xe0a83c, accent: 0x9a7a3f }, { seed: 31 });
    placed('brain', 2.9, slopeY(2.9) + 0.02, -1.7, 0.8, -0.4, { body: 0xd96a8a, accent: 0xb84a6e, tip: 0xf2c9d4 }, { seed: 37 });
    placed('broadleaf', -3.9, slopeY(-3.9) + 0.02, -1.5, 0.55, 0.2, { body: 0x3e9a6a, dark: 0x2a6b45, accent: 0x7bc47f }, { seed: 41 });
    placed('arch', 3.8, slopeY(3.8) + 0.02, -2.0, 0.7, 0.15, { body: cfg.rock, dark: cfg.rock, accent: cfg.coral[0] }, { seed: 43 });
  }
  if (mode === 'mid') {
    // 中海沉船地标（独立沉船模型）：船体半埋、锚链垂沙，体量压在深蓝剪影层前一层
    placed('wreck', 1.7, slopeY(1.7) + 0.02, -1.7, 0.72, 0.1, { body: 0x2a3f4d, dark: 0x16222e, accent: 0x4a5a68 }, { seed: 23 });
    placed('anchor', 3.45, slopeY(3.45) + 0.02, -1.35, 0.5, -0.3, { body: 0x2e2a24, dark: 0x1c1814, accent: 0x9a5a34 }, { seed: 29 });
    placed('fan', -3.2, slopeY(-3.2) + 0.02, -1.8, 0.65, 0.25, { body: 0xd96a8a, accent: 0xa35f6e, tip: 0xf2c9d4 }, { seed: 19 });
  }
  if (mode === 'deep') {
    // 深海地标群：两处热泉（独立烟羽组各自呼吸）、沉没石像与鲸落，全部低照度染深
    const ventA = placed('vent', -1.9, slopeY(-1.9) + 0.02, -1.5, 0.55, 0.2, { body: 0x2a3440, dark: 0x141c26, accent: 0xe3b93d }, { seed: 37 });
    const ventB = placed('vent', 2.1, slopeY(2.1) + 0.02, -1.6, 0.44, -0.2, { body: 0x2a3440, dark: 0x141c26, accent: 0xe3b93d }, { seed: 41 });
    tintDeep(ventA, cfg.deep, 0.35); tintDeep(ventB, cfg.deep, 0.35);
    const statue = placed('statue', 3.6, slopeY(3.6) + 0.02, -1.8, 0.85, 0.3, { body: 0x4a4238, dark: 0x2a241e, accent: 0xd97b5a }, { seed: 53 });
    tintDeep(statue, cfg.deep, 0.4);
    const whale = placed('whale', -2.9, slopeY(-2.9) + 0.02, -1.9, 0.8, -0.15, { body: 0x8b8d84, dark: 0x45413b, bone: 0xb8bfa8, accent: 0xa8bfa5 }, { seed: 47 });
    tintDeep(whale, cfg.deep, 0.45);
    placed('glowcoral', -0.6, slopeY(-0.6) + 0.02, -1.4, 0.6, 0.4, { body: 0x46357e, tip: 0x7ef0e0, accent: 0x2c2058 }, { seed: 59 });
    placed('glowalgae', 0.9, slopeY(0.9) + 0.02, -1.3, 0.6, -0.3, { body: 0x2a7a6a, dark: 0x1d4a42, glow: 0x7fe8ff, accent: 0x7fe8ff }, { seed: 61 });
  }
  // （旧底部水平沙带与沙丘连排已删：坡面改由上方三层斜坡带拼装，沙丘形态由近景沙面带自带）
  // 近景礁石环 + 珊瑚/藻海绵簇生：按深度选种（浅珊瑚礁 / 中海岩柱海扇 / 深海发光管虫），
  // 每件走独立建造器克隆（placed），位置/缩放/朝向逐件错开；岩石变体随深度走 variant 0/1/2。
  const reefCorals: Record<string, Array<[string, Record<string, number>]>> = {
    shallow: [
      ['staghorn', { body: 0xe8836b, tip: 0xf7d9b0, accent: 0x8a6a4a }],
      ['brain', { body: 0xd96a8a, accent: 0xb84a6e, tip: 0xf2c9d4 }],
      ['table', { body: 0xc2a15c, tip: 0xe0a83c, accent: 0x9a7a3f }],
      ['anemone', { body: 0xc95f7a, tip: 0xf2b8c6, inner: 0x7a2e4a }],
      ['tubesponge', { body: 0xe0a83c, inner: 0x5a3a1a, tip: 0xf7dd9a }],
      ['fan', { body: 0xd98a5f, accent: 0xa35f3f, tip: 0xf2cba0 }],
    ],
    mid: [
      ['staghorn', { body: 0xd96a8a, tip: 0xf2c9d4, accent: 0xb84a6e }],
      ['fan', { body: 0x7a9ec9, accent: 0x5a7aa8, tip: 0xb8d4e8 }],
      ['tubesponge', { body: 0xc9a86a, inner: 0x4a341a, tip: 0xe8d9a0 }],
      ['brain', { body: 0xa35f7a, accent: 0x8a4a62, tip: 0xd9a8b8 }],
    ],
    deep: [
      ['glowcoral', { body: 0x46357e, tip: 0x7ef0e0, accent: 0x2c2058 }],
      ['brain', { body: 0x5a4a72, accent: 0x463a5c, tip: 0x8a7aa8 }],
      ['tubesponge', { body: 0x8a7a4a, inner: 0x3a2a14, tip: 0xb8a86a }],
    ],
  };
  const reefAlgae: Record<string, string[]> = {
    shallow: ['kelp', 'broadleaf', 'seagrass'],
    mid: ['kelp', 'seagrass'],
    deep: ['glowalgae', 'tubeworms', 'seagrass'],
  };
  const reefRockVariant = mode === 'shallow' ? 0 : mode === 'mid' ? 1 : 2;
  const coralTable = reefCorals[mode] || reefCorals.shallow;
  const algaeTable = reefAlgae[mode] || reefAlgae.shallow;
  let reefN = 0;
  for (let i = 0; i < 26; i++) {
    const x = -4.4 + rnd() * 8.8;
    const y = slopeY(x) + 0.04 + rnd() * 0.03; // 脚点落在中景坡面（lift 0.04 同源），不再贴水平基线
    const z = -0.75 + rnd() * 0.75;
    const ry = (rnd() - 0.5) * 0.7;
    const sd = () => Math.floor(rnd() * 1000000) + 1;
    if (rnd() > 0.45) {
      const rockPart = placed('rock', x, y - 0.04, z, 0.3 + rnd() * 0.3, ry, { body: cfg.rock, dark: cfg.rock, accent: cfg.coral[reefN % cfg.coral.length] }, { seed: sd(), variant: reefRockVariant });
      if (mode === 'deep') tintDeep(rockPart, cfg.deep, 0.3);
    }
    if (rnd() > 0.5) {
      const alg = algaeTable[Math.floor(rnd() * algaeTable.length) % algaeTable.length];
      const algPal = alg === 'tubeworms'
        ? { body: 0xf2ede2, dark: 0x3a3f3a, accent: 0xc23b2e }
        : alg === 'glowalgae'
          ? { body: 0x2a7a6a, dark: 0x1d4a42, glow: 0x7fe8ff, accent: 0x7fe8ff }
          : { body: cfg.kelp, dark: cfg.kelp, accent: cfg.kelp };
      const ax = x + (rnd() - .5) * .3;
      placed(alg, ax, slopeY(ax), z + 0.12, 0.32 + rnd() * 0.3, ry, algPal, { seed: sd() });
    }
    if (rnd() > 0.58) {
      const [kind, pal] = coralTable[reefN++ % coralTable.length];
      const coralPart = placed(kind, x + 0.22, slopeY(x + .22), z - 0.08, 0.36 + rnd() * 0.3, ry + 0.2, pal, { seed: sd() });
      if (mode === 'deep' && kind !== 'glowcoral') tintDeep(coralPart, cfg.deep, 0.42);
    }
  }
  placed('starfish', -3.4, slopeY(-3.4), -0.4, 0.22, 0.3, { body: 0xe8836b, accent: 0xf2a65a, dark: 0xb96a44 }, { seed: 71 });
  placed('starfish', 3.7, slopeY(3.7), -0.45, 0.19, -0.5, { body: 0xf2a65a, accent: 0xe8836b, dark: 0xd98a5f }, { seed: 73 });
  placed('conch', -1.4, slopeY(-1.4), -0.55, 0.24, 0.7, { body: 0xe6c9a8, dark: 0xc9a06e, accent: 0xd98a5f }, { seed: 79 });
  // 前景大岩压角：贴镜头的一整团深岩只从边角探出，放射式压住下左与上右两角，
  // 相机游到哪都能感到近处礁壁擦身——这是截图里最强的「有前景」信号。
  // 色比远景深两档且不染深层色对浅海也成立（前景本身就是近景岩色）。
  for (const side of [-1,1]) {
    const x = side*3.92;
    placed(mode === 'deep' ? 'glowcoral' : 'fan', x, slopeY(x)-.39, .96, .99, side*.25,
      { body: cfg.coral[1], accent: cfg.coral[0], tip: mode === 'deep' ? 0x7ff9fa : 0xffdeab }, {seed:23+side});
    placed('broadleaf', x+side*.42, slopeY(x)-.36, 1.04, .92, side*.14,
      {body:cfg.kelp, dark:cfg.deep, accent:cfg.coral[1]}, {seed:45+side});
  }
  placedSlopePart('slopeForeground', -4.35, slopeY(-4.35) - 1.04, 0.55, 1.09, 0.35, { body: cfg.rock, dark: cfg.deep }, { seed: 91 });
  placedSlopePart('slopeForeground', 4.45, slopeY(4.45) - .88, 0.5, 1.07, -2.9, { body: cfg.rock, dark: cfg.deep }, { seed: 97 });
  if (mode === 'mid' || mode === 'deep') {
    placedSlopePart('slopeForeground', 4.1, slopeY(4.1) - 0.7, 0.45, 1.05, 2.6, { body: cfg.rock, dark: cfg.deep }, { seed: 103 });
  }
  // 浮游光点 / 气泡：全包进 particles 组，poseAnim 平移整组示意水中漂浮
  const particles = new THREE.Group();
  particles.name = 'particles';
  g.add(particles);
  const dotM = mat(mode === 'deep' ? 0x9fe8f2 : 0xd8f4ff, 0.3);
  for (let i = 0; i < 42; i++) {
    particles.add(blob(0.02 + rnd() * 0.035, 0.02 + rnd() * 0.035, 0.02, dotM, -4.6 + rnd() * 9.2, -2.2 + rnd() * 4.4, -2.2 + rnd() * 1.6));
  }
  return g;
}

/**
 * 作物派发（农场生长三阶段共用一只，靠渲染缩放表达生长）。
 * 四种作物的形态已拆到 crops/ 独立组件（2026-12-11）：海带宽带波浪叶、
 * 昆布厚叶高频浪、 海葡萄气囊泡果串、海珊瑚三级两叉分枝；本函数只按
 * subtype 派发到对应组件，未知 kind 退回海带组件保证永不空白。
 */
export function buildCrop(kind: string, p: any = {}) {
  switch (kind) {
    case 'kelp2': return buildKelp2(p);
    case 'seagrape': return buildSeagrape(p);
    case 'coral': return buildCoralCrop(p);
    case 'kelp':
    default: return buildKelp(p);
  }
}

/* ---------- 姿态驱动：相位循环（渲染采样与导 GLB 共用口径） ----------
 * poseAnim(root, phase, opts) 的 phase 是循环相位 u∈[0,1)：所有运动只用整数
 * 周期函数（osc(k)=sin(2πku+p)−sin(p)、pulse(k)=(1−cos(2πku))/2、spin(k)=2πku），
 * 且每个增量在 u=0 时都为 0，所以 phase=1 与 phase=0 的姿态严格一致、首尾无缝，
 * 静止姿就是第 0 帧。增量相对建造器给定的基姿叠加：节点第一次被摆时先把当前
 * 变换记进 userData.__poseBase，之后每次都从基姿重算，重复调用不会累积漂移。
 * opts.style/subtype 来自 loopSpecFor（见 base.ts），决定根部运动与少数部件的
 * 节奏分化（如潜水员手臂划水而站立角色手臂只轻摆）。旧的绝对时间口径
 * （speed/amp）已废弃，不要再按秒传入。 */
const TAU = Math.PI * 2;
const osc = (k: number, u: number, p = 0): number => Math.sin(TAU * k * u + p) - Math.sin(p);
const pulse = (k: number, u: number): number => (1 - Math.cos(TAU * k * u)) / 2;
const spin = (k: number, u: number): number => TAU * k * u;
const zeroDelta = () => ({ px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0, sx: 1, sy: 1, sz: 1 });

function baseOf(o: THREE.Object3D) {
  if (!o.userData.__poseBase) {
    o.userData.__poseBase = {
      p: o.position.clone(), r: o.rotation.clone(), s: o.scale.clone(),
    };
  }
  return o.userData.__poseBase;
}
function applyDelta(o: THREE.Object3D, d: ReturnType<typeof zeroDelta>) {
  const b = baseOf(o);
  o.position.set(b.p.x + d.px, b.p.y + d.py, b.p.z + d.pz);
  o.rotation.set(b.r.x + d.rx, b.r.y + d.ry, b.r.z + d.rz);
  o.scale.set(b.s.x * d.sx, b.s.y * d.sy, b.s.z * d.sz);
}
/** 把所有被摆过的节点恢复到基姿（烘焙 GLB 剪辑前后都需要回到静止帧）。 */
export function resetPose(root: THREE.Object3D) {
  root.traverse((o) => {
    const b = o.userData.__poseBase;
    if (!b) return;
    o.position.copy(b.p);
    o.rotation.copy(b.r);
    o.scale.copy(b.s);
  });
}
/* ---------- 陆地步态曲线（walk/casual 共用，diver 游泳曲线保持原样照旧） ----------
 * 单腿相位 v∈[0,1)：v=0 为足跟着地。步态不再用纯正弦摆动，因为支撑脚
 * 必须以接近身体的速度匀速后扫，而正弦在中位最快、两端停滞，正好与
 * 支撑脚的要求相反。支撑段（前 62%）髋角近线性地由前摆扫到后摆，脚
 * 相对髋的后扫速度近似恒定；摆动段（后 38%）髋角用平滑步进从后摆
 * 回到前摆，膝关节在此期间屈曲抬脚。踝角在支撑期反向补偿髋与膝使
 * 鞋底保持水平，在摆动期叠加脚尖上抬避免拖地。两腿相差半个周期，
 * 所以一侧着地时另一侧处于支撑末段，双支撑短暂重叠接近真实步态。
 * 轮数闭环由分段函数在 v=0 与 v=1 两端同值保证（髋角 +AMP、膝角
 * 约 0.15、踝补偿约 0），phase=1 与 phase=0 仍严格一致。 */
const GAIT_STANCE = 0.62;
const GAIT_AMP = 0.45;
function gaitLeg(v: number) {
  let hipFwd: number, knee: number, toeUp = 0;
  if (v < GAIT_STANCE) {
    const s = v / GAIT_STANCE;
    hipFwd = GAIT_AMP * (1 - 2 * s);
    knee = 0.16 * (1 - Math.sin(Math.PI * s)); // 着地与蹬地时微屈吸收，中位伸直承重
  } else {
    const s = (v - GAIT_STANCE) / (1 - GAIT_STANCE);
    const e = s * s * (3 - 2 * s);
    hipFwd = -GAIT_AMP + 2 * GAIT_AMP * e;
    knee = 0.14 + 0.95 * Math.pow(Math.sin(Math.PI * s), 0.8);
    toeUp = 0.30 * Math.sin(Math.PI * s);
  }
  const hip = -hipFwd; // 朝前（-X）摆腿为绕 Z 负转
  return { hip, knee, ankle: -(hip + knee) - toeUp };
}
const GAIT_BOB = 0.04; // 根部起伏：双支撑着地时最低、单腿支撑中位最高。着地瞬间腿倾斜且膝微屈使竖直行程比中位短约 0.05；根部曲线另用 1.5 次幂收形，让沉降集中在双支撑附近而非支撑末段提前下坠（见 rootDelta）

/** 按节点名给增量：只认各建造器命名的可动部件，未命名的规则一律不摆。返回 null 表示该节点不归动画管。
 * subtype='stand'（站立变体）：腿与膝踝零增量（建造器已把双腿改成中性
 * 直立几何，步态全部由本文件按名分段驱动，不再把劈叉姿烘进几何），
 * 双臂改用站立轻摆；其余节点照常。subtype 经 poseAnim 的 opts 传入，不进建造器几何。 */
/** 单向轮播云的漂移位移（恒向左）：有绝对时间时按云自身速度走、模 tile 宽
 * （速度是云自己的参数，与所在模型的循环时长无关）；无时间时回落相位口径
 * （一轮走满一 tile，供 GLB 烘焙密采样与 loop_check 使用）。农场云两条口径
 * 数值相等（9.6/0.6=16 秒等于其循环周期），餐厅云则按时间口径独立于 3.2 秒
 * 餐厅循环之外慢速漂移。 */
function carouselPx(tSec: number | undefined, speed: number, tile: number, u: number): number {
  if (tSec != null) return (((speed * tSec) % tile) + tile) % tile;
  return tile * u;
}
function partDelta(name: string, u: number, style: string, subtype: string, tSec?: number) {
  const d = zeroDelta();
  const O = (k: number, p?: number): number => osc(k, u, p || 0);
  const P = (k: number): number => pulse(k, u);
  let m: RegExpExecArray | null = null;
  if (name === 'tail') d.ry += 0.5 * O(2);
  else if (name === 'dorsal') d.ry += (style === 'seahorse' ? 0.5 : 0.18) * O(style === 'seahorse' ? 3 : 2, 0.7);
  else if (name === 'pecL') { d.ry += 0.4 * O(2, 1.2); d.rz += 0.25 * O(2, 0.6); }
  else if (name === 'pecR') { d.ry -= 0.4 * O(2, 1.2); d.rz -= 0.25 * O(2, 0.6); }
  else if (name === 'tentacles') { d.ry += 0.22 * O(1); d.rz += 0.08 * O(1, 1.3); }
  else if (name === 'mantle') { const p = P(1); d.sx = 1 + 0.08 * p; d.sz = 1 + 0.08 * p; d.sy = 1 - 0.05 * p; }
  else if (name === 'finL' || name === 'finR') {
    // 潜水员脚蹼与图标脚蹼同名：图标只有 4 帧，蹼拍用 1 周期免得闪烁成残影
    if (style === 'icon') d.rz += 0.3 * O(1, name === 'finL' ? Math.PI : 0);
    else d.rz += 0.3 * O(2, (name === 'finL' ? Math.PI : 0) + 1.2);
  }
  else if (name === 'bell') { const p = P(1); d.sy = 1 - 0.16 * p; d.sx = 1 + 0.1 * p; d.sz = 1 + 0.1 * p; }
  else if (name === 'clawL') d.ry += 0.18 * O(2);
  else if (name === 'clawR') d.ry -= 0.18 * O(2);
  else if ((m = /^walk([LR])(\d)$/.exec(name))) d.ry += 0.3 * O(2, (m[1] === 'R' ? Math.PI : 0) + Number(m[2]) * 0.9);
  else if (name === 'whiskerL') d.ry += 0.15 * O(2, 0.5);
  else if (name === 'whiskerR') d.ry -= 0.15 * O(2, 0.5);
  else if (name === 'tailfan') d.ry += 0.2 * O(2);
  else if (name === 'legL' || name === 'legR') {
    const v = name === 'legR' ? u : (u + 0.5) % 1;
    if (subtype === 'jump' && (style === 'walk' || style === 'casual')) {
      /* 跳跃恒定收腿：一前一后屈膝收起（前腿髋屈+膝曲、后腿微伸），与相位
       * 无关所以任意相位取帧都同姿——空中人物姿态只随起跳/落地切换，不随
       * 循环节拍摆动。侧面模型朝 -X，前摆为 -rz（与 gaitLeg 的 -hipFwd 同号）。 */
      d.rz += name === 'legR' ? -0.55 : 0.28;
    } else if (style === 'person' || style === 'back') {
      // 正面人物（与俯视背面共用骨架）行走：背离/朝向相机迈步，双腿绕 X 前后交替
      if (subtype === 'walk') d.rx += (name === 'legR' ? 1 : -1) * 0.38 * Math.sin(TAU * 2 * u);
    } else if ((style === 'walk' || style === 'casual') && subtype !== 'stand') {
      d.rz += gaitLeg(v).hip;
    } else if (style === 'diver' && subtype !== 'stand') {
      d.rz += 0.3 * O(2, name === 'legL' ? Math.PI : 0); // 潜水踢腿保持原口径，不走陆地步态曲线
    }
  }
  else if (name === 'kneeL' || name === 'kneeR') {
    const v = name === 'kneeR' ? u : (u + 0.5) % 1;
    if (subtype === 'jump' && (style === 'walk' || style === 'casual')) d.rz += name === 'kneeR' ? 0.75 : 0.3;
    else if ((style === 'walk' || style === 'casual') && subtype !== 'stand') d.rz += gaitLeg(v).knee;
    else if ((style === 'person' || style === 'back') && subtype === 'walk') d.rx += 0.32 * Math.max(0, Math.sin(TAU * 2 * u + (name === 'kneeR' ? 0 : Math.PI)));
    else if (style === 'diver' && subtype !== 'stand') d.rz += 0.35 * O(2, (name === 'kneeL' ? Math.PI : 0) + 0.8);
  }
  else if (name === 'ankleL' || name === 'ankleR') {
    const v = name === 'ankleR' ? u : (u + 0.5) % 1;
    if (subtype === 'jump' && (style === 'walk' || style === 'casual')) d.rz += name === 'ankleR' ? -0.25 : -0.12;
    else if ((style === 'walk' || style === 'casual') && subtype !== 'stand') d.rz += gaitLeg(v).ankle;
    else if ((style === 'person' || style === 'back') && subtype === 'walk') d.rx += -0.18 * Math.max(0, Math.sin(TAU * 2 * u + (name === 'ankleR' ? 0 : Math.PI)));
  }
  else if (name === 'armL' || name === 'armR') {
    const ph = name === 'armR' ? Math.PI : 0;
    if (subtype === 'jump' && style === 'casual') {
      /* 跳跃抬臂平衡：双臂侧向抬起约 0.55rad 并前置，与收腿姿势同恒定相位。
       * 外侧（近侧 R）与远侧（L）同幅，肩组绕 Z 的符号按侧别镜像保持对称。 */
      d.rz += (name === 'armL' ? 1 : -1) * -0.55;
      d.rx += 0.12;
    }
    else if (style === 'person' || style === 'back') {
      if (subtype === 'walk') { d.rx += 0.28 * O(2, ph); d.rz += (name === 'armL' ? 1 : -1) * 0.05 * O(2, ph); }
      else { d.rx += 0.06 * O(1, ph * 0.15); d.rz += (name === 'armL' ? 1 : -1) * 0.01 * P(1); } // 正面待机：手臂改前后微摆，绕 Z 左右扇动会读成拍翅膀
    }
    else if (subtype === 'stand') d.rz += 0.05 * O(1, 0.2); // 侧面站立：双臂同向小幅前后摆，与呼吸同频
    else if (style === 'diver') d.rz += 0.4 * O(2, ph); // 潜水划水：双臂交替大摆
    else if (style === 'casual') {
      const vOpp = name === 'armR' ? (u + 0.5) % 1 : u; // 对侧腿相位：右臂随左腿、左臂随右腿
      d.rz += 0.72 * gaitLeg(vOpp).hip; // 人类行走为对侧摆臂；旧正弦写法两臂与同侧腿同向，读成同侧步态
    }
    else if (style === 'walk') d.rz += 0.035 * P(2); // 持鱼叉/托盘：双臂只随步频轻微同步起伏，不自由摆，避免手脱离道具
    else d.rz += (name === 'armL' ? 1 : -1) * 0.12 * O(1, ph * 0.3); // 其余站立角色：垂臂轻摆
  }
  else if (name === 'head') {
    if (style === 'seahorse') { d.rz += 0.1 * O(2, 0.5); d.ry += 0.12 * O(2); }
    else if (subtype === 'jump' && style === 'casual') { d.rz += 0.06; }
    else if ((style === 'person' || style === 'back') && subtype === 'walk') d.py += 0.02 * (1 - P(2));
    else if ((style === 'walk' || style === 'casual') && subtype !== 'stand') {
      d.py += 0.041 * (1 - P(2)); // 头部抗起伏：与根部每步起伏反向，抵消约五成
      d.rz += 0.04 * O(2, 1.2); d.ry += 0.05 * O(1, 0.4);
    }
    else { d.ry += 0.10 * O(1, 0.4); d.rz += 0.03 * O(1); } // 待机与正面人物：只给小幅注视漂移
  }
  else if (name === 'walkTorso') {
    if (subtype === 'jump' && style === 'casual') { d.rz += -0.06; }
    else if (style === 'person' && subtype === 'walk') { d.ry += -0.05 * Math.sin(TAU * u); d.py += 0.015 * (1 - P(2)); }
    else if ((style === 'walk' || style === 'casual') && subtype !== 'stand') {
      d.ry += -0.07 * Math.sin(TAU * u); // 肩部与髋部反向转动，避免躯干像木板被腿推着走
      d.rz += 0.035 * O(2, 0.6);
      d.py += 0.026 * (1 - P(2)); // 肩线抗起伏，与头部同向抵消根部沉降的一部分
    } else {
      d.py += 0.008 * P(1); d.ry += 0.01 * O(1, 0.3); d.rz += 0.02 * O(1, 0.5); // 待机呼吸：抬肩为主，不动双脚
    }
  }
  else if (name === 'torso') {
    const p = P(1);
    d.sy = 1 + 0.015 * p; d.sx = 1 + 0.008 * p; d.sz = 1 + 0.008 * p;
    if (subtype === 'walk') d.rz += 0.03 * O(2, 0.4);
  }
  else if (name === 'harpoon') d.rz += 0.06 * O(2, 1.0);
  else if (name === 'flag') {
    /* 船旗与村庄三角旗同名但支点方向不同：船旗挂在桅杆边向船尾飘（scene.ts
     * buildBoat 里 flagG 原点在桅杆），绕竖轴横摆 0.35rad 会把旗面扫出船体；
     * 村庄三角旗挂在门侧旗杆顶，杆是竖直的，绕竖轴小摆才是飘动。
     * 按 style 分：boat 轻摆、其余（村庄等）保留原来的横摆幅度。 */
    if (style === 'boat') { d.ry += 0.12 * O(2); d.rz += 0.05 * O(2, 0.9); }
    else { d.ry += 0.35 * O(2); d.rz += 0.08 * O(2, 0.9); }
  }
  else if ((m = /^kelp(\d+)$/.exec(name))) d.rz += 0.06 * O(1, Number(m[1]) * 0.7);
  else if ((m = /^lantern(\d+)$/.exec(name))) d.rz += 0.05 * O(1, Number(m[1]) * 1.1);
  else if ((m = /^tankFish(\d+)$/.exec(name))) { const n = Number(m[1]); d.ry += 0.3 * O(2, n * 0.9); d.px += 0.05 * O(1, n * 1.3); }
  else if (name === 'particles') { d.py += 0.06 * O(1); d.px += 0.04 * O(1, 2.0); }
  else if (name === 'beams') d.px += 0.08 * O(1, 0.5);
  else if (name === 'seaGlint') d.px += 0.1 * O(1);
  /* 窗外云：与养鱼场云同一口径按自身速度向左单向漂移并模 tile 宽轮播
   * （tile 平铺盖在窗后，超出窗洞的部分在墙后被墙体遮挡），不回摆。 */
  else if (name === 'restClouds') d.px -= carouselPx(tSec, REST_CLOUD_SPEED, REST_CLOUD_TILE_W, u);
  else if (name === 'vents') d.py += 0.05 * O(1);
  else if ((m = /^leaf(\d+)$/.exec(name))) { const n = Number(m[1]); d.rz += 0.12 * O(1, n * 0.8); d.ry += 0.1 * O(1, n * 0.8 + 0.5); }
  else if (/^berries\d*$/.test(name)) { const p = P(1); d.sx = 1 + 0.03 * p; d.sy = 1 + 0.03 * p; d.sz = 1 + 0.03 * p; }
  else if (name === 'topSlice') { d.rz += 0.06 * O(1); d.py += 0.015 * P(1); }
  else if ((m = /^slice(\d+)$/.exec(name))) { const n = Number(m[1]); d.ry += 0.08 * O(1, n); d.py += 0.01 * P(1); }
  else if ((m = /^makiRoll(\d+)$/.exec(name))) { const n = Number(m[1]); d.rz += 0.04 * O(1, n * 0.9); d.py += 0.008 * P(2); } // 两颗卷逐颗错相位微摆，切面朝向不变（错相只走 O 的相位参）
  else if (name === 'shrimp') d.rz += 0.1 * O(1, 0.7);
  else if (name === 'lure') { const p = P(1); d.sx = 1 + 0.15 * p; d.sy = 1 + 0.15 * p; d.sz = 1 + 0.15 * p; }
  else if (name === 'lid') d.rx -= 0.15 * P(1);
  else if (name === 'lens') { const p = P(2); d.sx = 1 + 0.06 * p; d.sy = 1 + 0.06 * p; d.sz = 1 + 0.06 * p; }
  else if (/^rotor\d+$/.test(name)) d.ry += spin(2, u);
  else if (name === 'lampHead') d.rz += 0.08 * O(1);
  else if (name === 'pages') d.ry -= .18 * P(1);
  else if (name === 'sail') d.ry += 0.15 * O(1, 0.4);
  else if (name === 'gem') d.ry += spin(1, u);
  else if (name === 'hand') d.rz += 0.5 * O(1);
  else if (name === 'bossEye') { const p = P(1); d.sx = 1 + 0.2 * p; d.sy = 1 + 0.2 * p; d.sz = 1 + 0.2 * p; }
  else if (name === 'screen') { const p = P(2); d.sx = 1 + 0.03 * p; d.sy = 1 + 0.03 * p; }
  else if (name === 'prop') d.rx += spin(2, u);
  else if (name === 'dome') d.py += 0.04 * P(1);
  else if (name === 'grenadeOrb') { const p = P(1); d.sx = 1 + 0.12 * p; d.sy = 1 + 0.12 * p; d.sz = 1 + 0.12 * p; }
  // 餐厅独立组件（model/restaurant.ts）：吊扇叶组绕竖轴整转（2 周期整转保证无缝），
  // 盆栽叶组绕叶根轻摇，茶壶蒸汽组整组上下浮动，静态件根组 restSway 极小摆动只为过循环口径。
  else if (name === 'fanBlade') d.ry += spin(2, u);
  else if ((m = /^restLeaf(\d+)$/.exec(name))) d.rz += 0.07 * O(1, Number(m[1]) * 0.9);
  else if (name === 'steam') d.py += 0.03 * P(1);
  else if (name === 'restSway') {
    /* 旧 restSway 是给静态家具凑可动节点的整件微摆（墙面、吧台、吧凳、地板
     * 全跟着在原点转 0.004rad）。这是横向场景里最扎眼的不合理动画：家具会
     * 在地面上慢慢晃、凳脚离地。现在静态件恒静止、只剩带真实可动子组的
     * 组件（灯笼/吊扇/水缸鱼/盆栽叶/蒸汽/波光/云）还动。保留本规则仅为
     * 兼容全景组装时可能残留的同名节点（建造器已不再发出 restSway），
     * 增量恒零，等价于无规则。 */
  }
  // 潜水独立模型（corals/rocks/landmarks/algae）：摇摆支点均在根部，幅度克制不脱位；
  // glow0 光晕呼吸、polyp 脉动、tentacle0 触手轻摆、plume0 烟羽上飘。
  else if (name === 'sway0') { d.rz += 0.045 * O(1, 0.9); d.rx += 0.03 * O(1, 0.2); }
  else if (name === 'fan0') { d.rz += 0.035 * O(1, 0.6); }
  else if (name === 'tentacle0') { d.rz += 0.06 * O(1, 1.4); d.rx += 0.04 * O(1); }
  else if (name === 'glow0') { const p = P(1); d.sx = 1 + 0.08 * p; d.sy = 1 + 0.08 * p; d.sz = 1 + 0.08 * p; }
  else if (name === 'polyp') { const p = P(1); d.sx = 1 + 0.02 * p; d.sy = 1 + 0.035 * p; d.sz = 1 + 0.02 * p; }
  else if (name === 'plume0') { d.py += 0.05 * P(1); d.px += 0.02 * O(1, 0.8); }
  else if (/^reefBreath\d*$/.test(name)) {
    /* 旧 reefBreath 把整块岩石/珊瑚骨/沙丘/峭壁当活物呼吸缩放，是场景里
     * 最不合理的一类：硬质地物会一涨一缩、着地脚在沙面上滑动。现在根组
     * 包裹层恒静止（建造器已不再发 reefBreath，拼装层改名后缀只剩空转
     * 的零增量），合理动效只留在 sway0/fan0/tentacle0 与发光脉冲里。 */
  }
  // 鲛人村独立组件（village-buildings/lanterns/backdrop）：烟气上飘兼微胀、晕光呼吸、
  // 霓虹组高频微脉冲、炉火窗组闪动、悬牌轻摆、灯串整串轻摆、蚌珠脉冲，均只是子组位移不牵连根部。
  else if (name === 'vSmoke') { d.py += 0.09 * P(1); d.px += 0.03 * O(1, 0.5); const s = 1 + 0.07 * P(1); d.sx = s; d.sy = s; d.sz = s; }
  else if (/^vGlow\d+$/.test(name)) { const p = P(1); const s = 1 + 0.13 * p; d.sx = s; d.sy = s; d.sz = s; }
  else if (name === 'vNeon' || /^vNeon\d+$/.test(name)) { const p = P(2); const s = 1 + 0.025 * p; d.sx = s; d.sy = s; }
  else if (name === 'vForge') { const p = P(2); const s = 1 + 0.04 * p; d.sx = s; d.sy = s; d.sz = s; }
  else if (name === 'vSign') d.rz += 0.035 * O(1, 0.3);
  else if (name === 'vLanternString') { d.rz += 0.012 * O(1, 0.8); d.py += 0.015 * O(1, 0.4); }
  else if (name === 'vPearl') { const p = P(1); const s = 1 + 0.05 * p; d.sx = s; d.sy = s; d.sz = s; d.py += 0.012 * P(1); }
  else if (name === 'vSway') {
    /* 村庄根组旧微摆同 restSway：小屋和木桶整件在地面上缓晃。现在墙体
     * 与家具类组件根组恒静止（分发器不再套 vSway），只保留真实子组动效。
     * 本分支留零增量兜底全景里可能残留的同名节点。 */
  }
  // 据点独立组件（hub-buildings/hub-parts）：烟气上飘兼微胀、灯球晕呼吸、霓虹灯球排高频微脉冲、
  // 炉火窗闪动、渡口悬牌轻摆、游戏厅三角旗摆旗，均只是子组位移不牵连根部（与鲛人村 v* 同口径）。
  else if (name === 'hubSmoke') { d.py += 0.09 * P(1); d.px += 0.03 * O(1, 0.5); const s = 1 + 0.07 * P(1); d.sx = s; d.sy = s; d.sz = s; }
  else if (/^hubGlow\d+$/.test(name)) { const p = P(1); const s = 1 + 0.13 * p; d.sx = s; d.sy = s; d.sz = s; }
  else if (name === 'hubNeon') { const p = P(2); const s = 1 + 0.025 * p; d.sx = s; d.sy = s; }
  else if (name === 'hubForge') { const p = P(2); const s = 1 + 0.04 * p; d.sx = s; d.sy = s; d.sz = s; }
  else if (name === 'hubSign') d.rz += 0.035 * O(1, 0.3);
  else if (name === 'hubFlag') d.rz += 0.08 * O(1, 0.4);
  else if (name === 'hubSway') {
    /* 据点根组旧微摆同 vSway：没有自带可动子组的建筑整栋在原点缓晃。
     * 现在建筑根组恒静止（分发器不再套 hubSway），只给烟气、霓虹、炉火、
     * 悬牌和三角旗留子组动效。本分支留零增量兜底残留同名节点。 */
  }
  // 养鱼场独立组件（farm-parts/ 九件与全景组装）：阀门轮整转（2 周期无缝）、出水流脉动生长、
  // 气泡列上行、水面沉浮、顶灯轻摆、三簇水草/两簇床脚野草绕根错相摆；水槽水面平移呼吸、
  // 水门绕竖铰轴单侧开合、滴水脉冲；木牌鱼悬挂轻摆、泵轮整转、表针在一段弧内摆、桶水面脉冲、
  // 桶盖在半开基姿上小幅开合（盖组 rx 基姿 -0.62，增量只叠 ±0.06）、纸签轻摆；
  // 灯笼绕挂点摆、灯芯脉冲；背景太阳晕呼吸、云整组单向漂移满一 tile 宽轮播（见
  // farmClouds）、飞鸟小幅往复浮沉、五棵树冠绕冠脚错相摆。backdrop 周期是 16 秒
  // 长循环（base.ts 的 loopSpecFor 例外），故太阳/飞鸟/树冠用 3 倍频保持原有节奏。
  else if (name === 'tankValve') d.rz += spin(2, u);
  else if (name === 'tankStream') { const p = P(2); d.sy = 0.85 + 0.3 * p; d.sx = 1 + 0.12 * p; d.sz = 1 + 0.12 * p; }
  else if (name === 'tankBubbles') { d.py += 0.045 * P(1); d.px += 0.02 * O(1, 0.5); }
  else if (name === 'tankSurface') { d.py += 0.012 * O(2, 0.4); }
  else if (name === 'tankLight') d.rz += 0.012 * O(1, 0.9);
  else if ((m = /^tankPlant(\d+)$/.exec(name))) d.rz += 0.06 * O(1, Number(m[1]) * 1.1);
  else if (name === 'bedWater') { d.py += 0.01 * O(2, 0.2); d.px += 0.015 * O(1, 0.7); }
  else if (name === 'bedGate') d.ry -= 0.35 * P(1);
  else if (name === 'bedDrip') { const p = P(2); d.sx = 1 + 0.25 * p; d.sy = 1 + 0.25 * p; d.sz = 1 + 0.25 * p; }
  else if (name === 'bedWeed0') d.rz += 0.06 * O(1, 0.5);
  else if (name === 'bedWeed1') d.rz += 0.06 * O(1, 1.8);
  else if (name === 'signFish') d.rz += 0.07 * O(1, 0.3);
  else if (name === 'pumpWheel') d.rz += spin(2, u);
  else if (name === 'pumpGauge') d.rz += 0.3 * O(1, 0.6);
  else if (name === 'pumpBucketWater') { const p = P(1); d.sx = 1 + 0.08 * p; d.sy = 1 + 0.1 * p; d.sz = 1 + 0.08 * p; d.py += 0.008 * P(1); }
  else if (name === 'crateLid') d.rx += 0.06 * O(1, 0.4);
  else if (name === 'crateTag') d.rz += 0.08 * O(1, 1.2);
  else if (name === 'lampLantern') d.rz += 0.05 * O(1, 0.8);
  else if (name === 'lampGlow') { const p = P(1); d.sx = 1 + 0.12 * p; d.sy = 1 + 0.12 * p; d.sz = 1 + 0.12 * p; }
  else if (name === 'farmSun') { const p = P(3); d.sx = 1 + 0.04 * p; d.sy = 1 + 0.04 * p; d.sz = 1 + 0.04 * p; }
  /* 云：一轮内向左单向平移满整屏 tile 宽（px=-TILE_W·u），不回摆。图样在建造器
   * 里按 tile 宽盖了三份，所以平移满一宽后每团云都有下一份复印在原位置，轮首
   * 轮末画面一致、无缝循环（loop_check 按节点比对首尾时 u 已回绕到 0，自然相等）。 */
  else if (name === 'farmClouds') d.px -= carouselPx(tSec, FARM_CLOUD_SPEED, FARM_CLOUD_TILE_W, u);
  else if (name === 'farmBirds') { d.px += 0.08 * O(3); d.py += 0.03 * O(6, 0.5); }
  else if ((m = /^farmCanopy(\d+)$/.exec(name))) d.rz += 0.02 * O(3, Number(m[1]) * 0.8);
  else if (name === 'farmHills' || name === 'farmFence' || name === 'farmGround') {
    /* 三件带状静态件（远山/篱笆/路面）旧缩放呼吸是不可见的假动画：它们
     * 本身没有可动子组，靠根名缩放凑轨道。现在恒静止，backdrop 全景里
     * 的同名带组也不再缩放，只保留云、太阳晕、飞鸟与树冠的真实动效。
     * 本分支留零增量兜底 farm-parts 与 farm-backdrop 的同名组。 */
  }
  else return null;
  return d;
}
/** 根部整体运动：按种类给恰当的小幅漂浮/游动，整屏场景（scene）根部不动以保平铺接缝。 */
function rootDelta(style, subtype, u) {
  const d = zeroDelta();
  const O = (k: number, p?: number): number => osc(k, u, p || 0);
  const P = (k: number): number => pulse(k, u);
  switch (style) {
    case 'fish': case 'shark':
      d.ry += 0.06 * O(1); d.py += 0.03 * O(2, 0.8); d.rz += 0.03 * O(1, 1.1); break;
    case 'cephalopod':
      d.py += 0.06 * O(1); d.px += 0.05 * O(1, 0.4); d.rz += 0.04 * O(1, 0.9); break;
    case 'crustacean':
      d.py += 0.02 * P(2); d.ry += 0.04 * O(1); break;
    case 'jelly':
      d.py += 0.1 * P(1); d.rz += 0.05 * O(1, 0.7); break;
    case 'seahorse':
      d.py += 0.04 * O(2); d.rz += 0.05 * O(1, 0.5); break;
    case 'diver':
      d.px += 0.05 * O(1); d.py += 0.03 * O(2, 0.7); d.rz += 0.03 * O(1, 1.2); break;
    case 'person':
    case 'back':
      // 正面/背面人物待机根部静止：双脚不动，呼吸只由 torso/head/手臂承担，
      // 否则整身沉浮会把鞋底带离地面。walk 段只给极小步频起伏，
      // 顾客自身的场景 bob 已在绘制层叠加，这里不再大动。
      if (subtype === 'walk') d.py += -0.012 * (1 - P(2));
      break;
    case 'walk':
    case 'casual':
      // 陆地行走根部：双支撑着地时最低（两腿前后分开、竖直行程最短），
      // 单腿支撑中位最高（腿近竖直、行程最长），每步起伏一次故用
      // 1-P(2) 的两周期形状；变体 stand 根部全零，双脚钉在地面，
      // 呼吸改由 walkTorso 的抬肩与头部微动承担。
      if (subtype !== 'stand') { d.py += -GAIT_BOB * Math.pow(1 - P(2), 1.5); d.rz += 0.018 * O(2, 0.6); }
      break;
    case 'boat':
      d.py += 0.05 * O(1); d.rz += 0.03 * O(1, 0.9); d.rx += 0.015 * O(1, 2.0); break;
    case 'scene':
      break; // 全屏/条带场景根部静止，动效全在命名子组（海草/光束/灯笼/气泡）里
    case 'reefpart':
    case 'restpart':
    case 'slopepart':
      // 潜水/餐厅/坡带独立组件：根组恒静止保贴地落点与平铺接缝，动效全在
      // 命名子组里；无子组的静态件（岩石/悬空家具/整带地形）就是静态模型。
      // 另外 restpart 的根名本身（restBeach 等）没有 partDelta 规则，必须靠
      // 本分支的零增量短路掉 default 的浮动，否则整件家具会在原点上下沉浮。
      break;
    case 'villagepart':
      // 鲛人村独立组件（建筑/灯笼/背景/地面/道具）：根部静止保地面落点，
      // 动效全在命名子组（lantern/vSmoke/vGlow/vNeon/vForge/vSign/vLanternString/vPearl/kelp/beams/particles）里。
      break;
    case 'hubpart':
      // 据点独立组件（功能建筑/入口大牌/渡口牌）：根部静止保地面落点，
      // 动效全在命名子组（hubSmoke/hubGlow/hubNeon/hubForge/hubSign/hubFlag）里。
      break;
    case 'farm':
      // 养鱼场独立组件（水箱/土床/木牌/泵站/杂物/灯柱/全屏背景）：根部静止保矩形落点，
      // 动效全在命名子组（tankValve/tankStream/tankBubbles/tankSurface/tankLight/tankPlant*、
      // bedWater/bedGate/bedDrip/bedWeed*、signFish/pumpWheel/pumpGauge/pumpBucketWater、
      // crateLid/crateTag、lampLantern/lampGlow、farmSun/farmClouds/farmBirds/farmCanopy*）里。
      break;
    case 'crop':
      d.rz += 0.02 * O(1, 0.3); break;
    case 'sushi':
      d.rz += 0.05 * O(1, 0.6); d.py += 0.02 * P(1); break;
    case 'icon': {
      const st = subtype || '';
      if (st === 'money' || st === 'star') d.ry += spin(1, u);
      else if (st === 'heart') { const s = 1 + 0.1 * P(2); d.sx = s; d.sy = s; d.sz = s; }
      else if (st === 'bubble') { d.py += 0.08 * O(1); d.px += 0.03 * O(1, 1.4); }
      else if (st === 'drone') { d.py += 0.06 * O(2); d.rz += 0.04 * O(1, 0.8); }
      else if (st === 'tank' || st === 'oxygen') d.py += 0.03 * O(1);
      else if (st === 'chest') d.rz += 0.04 * O(1, 0.5);
      else if (st === 'harpoon' || st === 'knife' || st === 'key' || st === 'amulet') { d.rz += 0.08 * O(1, 0.4); d.py += 0.02 * O(1, 1.0); }
      else if (st === 'camera' || st === 'mini') { d.ry += 0.1 * O(1); d.py += 0.02 * O(1, 0.9); }
      else if (st === 'light') d.rz += 0.06 * O(1, 0.4);
      else if (st === 'book') d.ry += 0.12 * O(1, 0.5);
      else if (st === 'shop') d.py += 0.03 * P(1);
      else if (st === 'boatIcon') { d.py += 0.04 * O(1); d.rz += 0.04 * O(1, 0.8); }
      else if (st === 'sub') { d.px += 0.04 * O(1); d.py += 0.03 * O(1, 1.1); }
      else if (st === 'boss') { d.py += 0.03 * P(1); d.rz += 0.03 * O(1, 0.6); }
      else if (st === 'debt') { d.rz += 0.06 * O(1, 0.9); d.ry += 0.1 * O(1); }
      else if (st === 'timer') d.rz += 0.03 * O(1);
      else if (st === 'rocket') { d.py += 0.05 * O(1); d.rz += 0.05 * O(1, 0.7); } // 火箭：竖轴浮动带倾摆，与 sub 的横漂区分
      else if (['rifle', 'shotgun', 'sniper', 'netgun', 'sleepdart', 'grenade'].includes(st)) d.rz += 0.04 * O(1, 0.7);
      else d.py += 0.02 * O(1); // 其余图标默认轻微浮动，保证每个模型都有可动节点
      break;
    }
    default:
      /* 未登记 style 只给极小浮动兜底旧调用（如个别图标/道具的裸根名）；
       * 场景静态件不会走这里——它们各自有 restpart/reefpart 等零增量分支。 */
      d.py += 0.02 * O(1);
  }
  return d;
}
export function poseAnim(root: THREE.Object3D, phase: number, opts: any = {}) {
  if (!root) return root;
  if (!root.name) root.name = 'root'; // GLB 动画轨道按节点名索引，根必须有名
  const u = ((Number(phase) || 0) % 1 + 1) % 1;
  const style = opts.style || '';
  /* 绝对时间（秒，调用方已按帧率量化）：只喂给单向轮播云节点按自身速度漂移，
   * 其余节点仍只认循环相位 u。无 tSec 的旧调用（烘焙/校验）走相位回落口径。 */
  const tSec = typeof opts.tSec === 'number' && Number.isFinite(opts.tSec) ? opts.tSec : undefined;
  root.traverse((o) => {
    if (o === root) {
      // 根名本身也是可动节点名的组件（例如 farmHills）不能只走根部规则：
      // 先按根部规则得到初始增量，再让同名 partDelta 决定实际呼吸。
      // partDelta 会在 phase=0 返回基姿，所以独立带状模型在世界绘制时
      // 使用 phase=0 不会发生位置漂移；只作为子组组装时则保留全景静止根。
      const rootPartDelta = partDelta(o.name, u, style, opts.subtype || '', tSec);
      applyDelta(o, rootPartDelta || rootDelta(style, opts.subtype || '', u));
      return;
    }
    if (!o.name) return;
    const d = partDelta(o.name, u, style, opts.subtype || '', tSec);
    if (d) applyDelta(o, d);
  });
  return root;
}
/** 收集在循环内真正动过的节点（含根）：多相位采样与基姿比对取并集，再恢复静止姿。
 * GLB 烘焙靠它决定轨道节点，loop_check 靠它断言每个模型都有可动部件。 */
export function animatedNodes(root: THREE.Object3D, opts: any = {}) {
  if (!root) return [];
  if (!root.name) root.name = 'root';
  poseAnim(root, 0, opts); // 先建全部基姿
  const found = new Set();
  for (const ph of [0.25, 0.5, 0.37]) {
    poseAnim(root, ph, opts);
    root.traverse((o) => {
      const b = o.userData.__poseBase;
      if (!b || found.has(o)) return;
      const p = o.position, r = o.rotation, s = o.scale;
      if (Math.abs(p.x - b.p.x) > 1e-9 || Math.abs(p.y - b.p.y) > 1e-9 || Math.abs(p.z - b.p.z) > 1e-9
        || Math.abs(r.x - b.r.x) > 1e-9 || Math.abs(r.y - b.r.y) > 1e-9 || Math.abs(r.z - b.r.z) > 1e-9
        || Math.abs(s.x - b.s.x) > 1e-9 || Math.abs(s.y - b.s.y) > 1e-9 || Math.abs(s.z - b.s.z) > 1e-9) {
        found.add(o);
      }
    });
  }
  resetPose(root);
  poseAnim(root, 0, opts);
  return [...found];
}
