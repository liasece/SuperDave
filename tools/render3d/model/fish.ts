import * as THREE from 'three';
import { mat, mesh, blob, taperedTube } from './base.ts';

type Palette = { body?: number; belly?: number; fin?: number; stripe?: number };
type Shape = {
  feature?: string;
  profile?: string;
  height?: number;
  length?: number;
  depth?: number;
  eyeScale?: number;
  round?: number;
  slim?: number;
  stripes?: number;
  stripeMode?: string;
  stripeTilt?: number;
  stripeW?: number;
  finSize?: number;
  mouth?: string;
};
const tau = Math.PI * 2;
const blend = (x: number, lo: number, hi: number) => THREE.MathUtils.smoothstep(x, lo, hi);
const ink = 0x172342;

function surface(positions: number[], colors: number[], indices: number[]) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return mesh(geo, mat(0xffffff, 0.6, { vertexColors: true, flatShading: false, side: THREE.DoubleSide }));
}

function quad(indices: number[], p: number, w: number) {
  indices.push(p - w - 1, p - 1, p, p - w - 1, p, p - w);
}

/** 鳍条从同一段鳍根发散，边缘透亮，中间的深色沿鳍条生长。 */
function fan(w: number, h: number, color: THREE.Color, fork: number, tip: THREE.Color, skew = 0) {
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const count = 24;
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    for (let j = 0; j <= count; j++) {
      const v = (j / count) * 2 - 1;
      const length = 1 - fork * (1 - v * v) - Math.abs(v) ** 6 * 0.18;
      const x = w * t * length,
        y = h * 0.5 * v * (0.21 + 0.79 * Math.sin(t * 1.47)) + skew * t * t;
      const z = 0.038 * w * Math.sin(t * Math.PI) * Math.cos(v * 3) + 0.018 * h * Math.cos(v * 5 * Math.PI) * t;
      const tone = color
        .clone()
        .multiplyScalar(0.68 + 0.42 * t + 0.057 * Math.cos(v * 5 * Math.PI))
        .lerp(tip, t ** 6 * 0.76);
      positions.push(x, y, z);
      colors.push(tone.r, tone.g, tone.b);
      if (i && j) quad(indices, i * (count + 1) + j, count + 1);
    }
  }
  return surface(positions, colors, indices);
}

/** 腹色、侧线和斑纹共用鱼体本身的顶点。所有附着点都以同一个纵向截面为基准。 */
export function buildFish(p: Palette, opts: Shape = {}) {
  const g = new THREE.Group();
  const f = opts.feature;
  const shark = f === 'sharkDetail',
    eel = f === 'morayFin',
    ribbon = f === 'crest',
    clown = f === 'clownBands';
  const tang = f === 'tangKeel',
    angel = f === 'tallDorsal',
    puffer = f === 'spikes',
    angler = f === 'lure';
  const lobed = f === 'lobedFins',
    luminous = f === 'photophores',
    fierce = shark || eel || angler || f === 'fangs';
  const length = (opts.length ?? 2.4) * (puffer ? 0.56 : clown ? 0.78 : angler ? 0.71 : 1);
  const h = (opts.height ?? 0.72) * (shark ? 1.14 : angler ? 1.32 : tang || puffer ? 1.31 : clown ? 1.35 : 1.12);
  const depth = opts.depth ?? 0.47;
  const body = new THREE.Color(p.body);
  const fin = new THREE.Color(p.fin ?? p.body);
  const belly = new THREE.Color(p.belly ?? p.body);
  const light = new THREE.Color(0xfff4d7);
  const dark = body.clone().lerp(new THREE.Color(0x112243), 0.34).multiplyScalar(0.5);
  const stripe = new THREE.Color(p.stripe ?? 0xffeb9d);
  const ocean = new THREE.Color(0x164f86);
  const base = body.clone().multiplyScalar(1.09);
  const back = body
    .clone()
    .lerp(ocean, shark ? 0.31 : clown ? 0.03 : 0.15)
    .multiplyScalar(0.68);
  const head = shark ? 0.365 : eel ? 0.29 : 0.175;

  function section(t: number) {
    const center = eel
      ? Math.sin(t * 7) * h * 0.22
      : ribbon
        ? Math.sin(t * 8) * h * 0.19
        : shark
          ? 0.062 * h * Math.cos(t * 5)
          : 0;
    const k = puffer
      ? 0.49
      : angler
        ? 0.26
        : angel || tang
          ? 0.424
          : shark
            ? 0.388
            : clown
              ? 0.37
              : eel || ribbon
                ? 0.233
                : 0.314;
    const pow = puffer ? 0.47 : shark ? 0.86 : eel || ribbon ? 0.26 : 0.57;
    const profile =
      t <= k
        ? Math.pow(Math.max(0, 1 - ((t - k) / k) ** 2), pow)
        : (1 - blend(t, k, 1)) ** (puffer ? 0.48 : eel || ribbon ? 0.41 : 0.79);
    const peduncle = (puffer ? 0.18 : eel ? 0.08 : ribbon ? 0.13 : 0.14) * (opts.slim ?? 1);
    const radius = profile + (1 - profile) * peduncle * blend(t, k, 0.93);
    return { x: (t - 0.5) * length, center, ry: 0.5 * h * radius, rz: 0.5 * depth * radius };
  }

  function shade(t: number, v: number) {
    const c = base
      .clone()
      .lerp(back, blend(v, 0.07, 0.99))
      .lerp(belly, 1 - blend(v, -0.72, -0.18));
    if (clown || angel || opts.stripeMode === 'back') {
      let gap = 1;
      const n = opts.stripes ?? 3;
      for (let i = 0; i < n; i++) {
        const center = clown ? [0.303, 0.567, 0.854][i] : angel ? [0.29, 0.49, 0.69][i] : 0.34 + i * 0.111;
        const width = clown ? [0.052, 0.067, 0.04][i] : angel ? 0.033 : 0.024;
        const arc = clown ? 0.04 * (1 - v * v) * (i === 1 ? -1 : 1) : angel ? -0.069 * v : 0.019 * Math.cos(8 * v);
        gap = Math.min(gap, Math.abs(t - center - arc) - width);
      }
      const mask = opts.stripeMode === 'back' ? blend(v, 0.01, 0.21) : 1;
      c.lerp(clown ? new THREE.Color(0x973e27) : dark, mask * (1 - blend(gap, 0.008, 0.025)));
      c.lerp(stripe, mask * (1 - blend(gap, -0.008, 0.008)));
    }
    if (tang) {
      const upper = 0.57 - 0.35 * Math.cos(4 * t);
      const broad = 0.26 + 0.47 * Math.exp(-(((t - 0.57) / 0.18) ** 2));
      const inside = blend(v, upper - broad - 0.076, upper - broad) * (1 - blend(v, upper, upper + 0.06));
      c.lerp(new THREE.Color(0x102567), inside * blend(t, 0.21, 0.26));
      if (t > 0.75) c.lerp(fin, 1 - blend(Math.abs(v), (t - 0.75) * 2.29, (t - 0.75) * 2.29 + 0.14));
    }
    if (f === 'lateralStripe') c.lerp(stripe, (1 - blend(Math.abs(v - 0.024), 0.048, 0.136)) * blend(t, 0.14, 0.36));
    else if (!angel && !clown && !tang && !puffer)
      c.lerp(light, (1 - blend(Math.abs(v + 0.055), 0.001, 0.07)) * 0.32 * blend(t, 0.25, 0.42));
    if (ribbon) c.lerp(fin, blend(v, 0.51, 0.98));
    return c;
  }

  // 鱼头处用余弦分布加密，轮廓从圆吻连续过渡到尾柄。
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const sections = clown || angel || opts.stripes ? 100 : 52,
    sides = 32;
  for (let i = 0; i <= sections; i++) {
    const t = 0.5 - 0.5 * Math.cos((Math.PI * i) / sections);
    const { x, center, ry, rz } = section(t);
    for (let j = 0; j <= sides; j++) {
      const a = (tau * j) / sides,
        v = Math.cos(a);
      positions.push(x, center + ry * v, rz * Math.sin(a));
      const c = shade(t, v);
      colors.push(c.r, c.g, c.b);
      if (i && j) quad(indices, i * (sides + 1) + j, sides + 1);
    }
  }
  indices.reverse();
  const end = section(1);
  for (let j = 1; j < sides; j++)
    indices.push(sections * (sides + 1), sections * (sides + 1) + j, sections * (sides + 1) + j + 1);
  g.add(surface(positions, colors, indices));
  const skin = (t: number, v: number, side: number, offset = 0): [number, number, number] => {
    const { x, center, ry, rz } = section(t);
    return [x, center + v * ry, side * (rz * Math.sqrt(Math.max(0, 1 - v * v)) + offset)];
  };

  const tail = fan(
    length * (shark ? 0.248 : eel ? 0.084 : ribbon ? 0.13 : 0.218),
    h * (shark ? 1.34 : puffer ? 0.52 : clown ? 0.69 : 0.95),
    fin,
    shark ? 0.57 : clown || puffer || tang ? 0.038 : eel ? 0.1 : 0.44,
    clown ? dark : fin.clone().lerp(light, 0.4),
    shark ? h * 0.2 : 0,
  );
  tail.name = 'tail';
  tail.position.set(end.x - 0.021, end.center, 0);
  g.add(tail);

  function dorsal(a: number, b: number, height: number, side: number, name: string) {
    const positions: number[] = [],
      colors: number[] = [],
      indices: number[] = [];
    const root = section(a);
    const steps = 32;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps,
        t = a + (b - a) * u,
        s = section(t);
      const outline = shark
        ? Math.min(u * 1.54, (1 - u) * 2.68) ** 1.6
        : ribbon || eel
          ? Math.pow(Math.sin(Math.PI * u), 0.37)
          : Math.sin(Math.PI * u) ** 0.73;
      const shape = outline * (1 + 0.075 * Math.sin(u * 10 * Math.PI));
      for (let j = 0; j < 5; j++) {
        const v = j / 4;
        const x = s.x - root.x + v * v * (angel ? 0.24 : shark ? 0.052 : 0.084) * h * Math.sin(Math.PI * u);
        const y = s.center - root.center + side * (s.ry * 0.84 + v * (height * shape + 0.115 * s.ry));
        positions.push(x, y, 0.011 * v * Math.sin(u * 8 * Math.PI));
        const c = (tang ? ocean : fin)
          .clone()
          .lerp(clown ? dark : light, v ** 4 * (clown ? 0.94 : 0.55))
          .multiplyScalar(0.9 + 0.1 * Math.sin(u * 10 * Math.PI));
        colors.push(c.r, c.g, c.b);
        if (i && j) quad(indices, i * 5 + j, 5);
      }
    }
    const finMesh = surface(positions, colors, indices);
    finMesh.name = name;
    finMesh.position.set(root.x, root.center, 0);
    g.add(finMesh);
  }
  dorsal(
    ribbon || eel ? 0.13 : lobed ? 0.29 : 0.278,
    lobed ? 0.51 : eel || ribbon ? 0.975 : shark ? 0.635 : 0.825,
    h * (puffer ? 0.097 : angel ? 0.407 : shark ? 0.49 : ribbon ? 0.27 : 0.173),
    1,
    'dorsal',
  );
  if (lobed) dorsal(0.59, 0.82, h * 0.19, 1, 'rearFin');
  if (angel || tang || clown || shark || lobed)
    dorsal(0.54, 0.824, h * (angel ? 0.396 : shark ? 0.098 : 0.165), -1, 'analFin');

  const outline = mat(ink, 0.51),
    sheen = mat(0xffffff, 0.25, { emissive: 0xbdeafa, emissiveIntensity: 0.4 });
  const cheek = mat(0xff9572, 0.7);
  const line = mat(dark, 0.63);
  const tooth = mat(0xfff1d5, 0.38);
  const eyeT = shark ? 0.189 : puffer ? 0.182 : angel ? 0.16 : eel ? 0.104 : ribbon ? 0.076 : 0.151;
  const eyeR = (opts.eyeScale ?? 1) * h * (shark ? 0.086 : angel || puffer ? 0.1 : eel || ribbon ? 0.141 : 0.12);
  for (const side of [-1, 1]) {
    const [x, y, z] = skin(eyeT, 0.214, side);
    g.add(blob(eyeR * 1.2, eyeR * 1.22, eyeR * 0.38, mat(fierce ? 0xffba62 : 0xfff3d1), x, y, z));
    g.add(blob(eyeR, eyeR * 1.026, eyeR * 0.39, outline, x - eyeR * 0.07, y, z + side * eyeR * 0.17));
    g.add(
      blob(eyeR * 0.344, eyeR * 0.331, eyeR * 0.13, sheen, x - eyeR * 0.32, y + eyeR * 0.37, z + side * eyeR * 0.518),
    );
    g.add(
      blob(
        eyeR * 0.151,
        eyeR * 0.155,
        eyeR * 0.063,
        mat(0x6eeef0),
        x + eyeR * 0.29,
        y - eyeR * 0.41,
        z + side * eyeR * 0.508,
      ),
    );
    if (!fierce && !ribbon) g.add(blob(h * 0.058, h * 0.026, h * 0.013, cheek, ...skin(eyeT + 0.03, -0.206, side)));
    const grin = fierce;
    const mouthT = shark
      ? 0.225
      : f === 'fangs'
        ? 0.164
        : eel
          ? 0.155
          : ribbon
            ? 0.057
            : puffer
              ? 0.091
              : angler
                ? 0.19
                : 0.119;
    const lip: [number, number, number][] = [];
    for (let j = 0; j <= 10; j++) {
      const v = j / 10;
      lip.push(skin(0.008 + mouthT * v, -0.38 - 0.225 * Math.sin(v * Math.PI) + 0.21 * v, side, 0.004));
    }
    g.add(taperedTube(lip, (u) => h * (0.006 + (grin ? 0.074 : 0.014) * Math.sin(u * Math.PI)), outline, 14, 7));
    if (grin)
      for (let j = 0; j < 4; j++) {
        const v = 0.266 + j * 0.151,
          t = 0.008 + mouthT * v;
        const [tx, ty, tz] = skin(t, -0.38 - 0.225 * Math.sin(v * Math.PI) + 0.21 * v, side, h * 0.062);
        const fang = mesh(
          new THREE.ConeGeometry(h * 0.028, h * (shark ? 0.077 : f === 'fangs' && j % 3 === 0 ? 0.164 : 0.096), 7),
          tooth,
          tx,
          ty + h * 0.022,
          tz,
        );
        fang.rotation.z = Math.PI - 0.15;
        g.add(fang);
      }
    for (let i = 0; i < (shark ? 5 : 1); i++) {
      const t = head + (shark ? i * 0.029 - 0.09 : 0.076);
      g.add(
        taperedTube(
          [skin(t, 0.34, side), skin(t + 0.019, -0.05, side), skin(t + 0.002, -0.46, side)],
          (u) => h * (0.002 + Math.sin(u * Math.PI) * 0.011),
          line,
          10,
          5,
        ),
      );
    }
    if (!eel && !ribbon) {
      const pec = fan(
        h * (shark ? 0.547 : 0.32),
        h * (shark ? 0.33 : 0.24),
        tang ? fin : fin.clone().lerp(light, 0.13),
        0.015,
        clown ? dark : light,
        -h * (shark ? 0.422 : 0.127),
      );
      pec.name = side < 0 ? 'pecL' : 'pecR';
      pec.position.set(...skin(shark ? 0.406 : 0.34, -0.195, side, 0.003));
      pec.rotation.y = -side * 0.48;
      g.add(pec);
    }
    if (lobed) {
      const second = fan(h * 0.237, h * 0.238, fin, 0.053, light, -h * 0.156);
      second.position.set(...skin(0.599, -0.47, side, 0.003));
      second.rotation.y = -side * 0.44;
      g.add(second);
    }
    if (puffer || eel || lobed || luminous || angler || (!f && !opts.stripes)) {
      const spot =
        luminous || angler
          ? mat(0x7cfcef, 0.38, { emissive: 0x16e6cb, emissiveIntensity: 0.63 })
          : mat(puffer ? 0x925832 : eel ? 0xc0dd80 : lobed ? 0xb9e9c1 : 0x3b6882, 0.6);
      const n = eel ? 18 : puffer ? 10 : 8;
      for (let j = 0; j < n; j++) {
        const t = 0.32 + (0.54 * j) / n;
        const v = luminous || angler ? -0.54 : eel || puffer || lobed ? 0.366 + 0.304 * Math.sin(3.81 * j) : 0.284;
        const r = h * (luminous || puffer ? 0.026 : eel ? 0.048 : 0.021) * (1 + 0.17 * Math.cos(j * 3));
        g.add(blob(r * 1.13, r, r * 0.69, spot, ...skin(t, v, side, 0.002)));
      }
    }
  }
  if (puffer) {
    const barb = mat(0xffdf8a, 0.46);
    for (let j = 0; j < 11; j++) {
      const t = 0.185 + (0.68 * j) / 11,
        s = section(t);
      const spike = mesh(new THREE.ConeGeometry(0.032, 0.097, 7), barb, s.x, s.center + s.ry + 0.018, 0);
      spike.rotation.z = (0.46 - t) * -1.1;
      g.add(spike);
    }
  }
  if (angler || ribbon) {
    const count = angler ? 1 : 4;
    for (let i = 0; i < count; i++) {
      const s = section(0.16 + i * 0.034);
      const x = s.x + (angler ? -0.36 : 0.32 + i * 0.054),
        y = s.center + s.ry + (angler ? 0.28 : 0.095 + i * 0.042);
      g.add(
        taperedTube(
          [
            [s.x, s.center + s.ry - 0.02, 0],
            [(s.x + x) * 0.5, y + 0.156, 0],
            [x, y, 0],
          ],
          (t) => (angler ? 0.035 : 0.018) * (1 - 0.46 * t),
          mat(fin),
          16,
          7,
        ),
      );
      if (angler) {
        const lure = blob(
          0.099,
          0.096,
          0.092,
          mat(0xfff5a9, 0.23, { emissive: 0x95edcb, emissiveIntensity: 1 }),
          x,
          y,
          0,
        );
        lure.name = 'lure';
        g.add(lure);
      }
    }
  }
  return g;
}

export function buildShark(p: Palette, opts: Shape = {}) {
  return buildFish(p, { profile: 'shark', height: 0.66, depth: 0.44, ...opts });
}
