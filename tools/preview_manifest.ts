/**
 * preview_manifest.ts — 为 preview/ 预览页生成资源清单 preview/manifest.js。
 *
 * 扫描三处来源并汇成一份 window.PREVIEW_MANIFEST：
 * 1. src/assets/{chars,fish,scene,ui}/*.svg —— 本游戏全部美术资源；
 * 2. src/scripts/data/game-data.ts 的 DATA —— 鱼种表、顾客、配方与武器中文名；
 * 3. tools/shots/*.png 与根目录 models/ 的 .glb/.gltf/.obj。
 *
 * 为什么不让预览页直接遍历目录：浏览器不能列本地目录，所以清单必须是预生成的；
 * 为什么清单只存元数据、不内嵌图片：预览页用相对路径直接引用源文件，所以改完美术
 * 双击刷新就是新图，只有新增文件时才需要重跑本脚本把新文件登记进来。
 *
 * 用法：node tools/preview_manifest.ts
 * 产物 preview/manifest.js 请勿手改（文件头有生成标记，重跑即覆盖）。
 * 同时把 preview/shared.ts 用 esbuild 打包成 preview/shared.js（经典脚本产物）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHARACTERS, portraitModelFor } from '../src/scripts/render3d/character-config.ts';
import { DATA } from '../src/scripts/data/game-data.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const ASSETS_DIR = path.join(ROOT, 'src', 'assets');
const OUT = path.join(ROOT, 'preview', 'manifest.js');
const MODEL_DIR = 'models';
const MODEL_EXTS = new Set(['.glb', '.gltf', '.obj']);

/* 角色名跟随状态模型命名 <物体名>_<状态名>：同一人物的不同状态各一行，
 * 侧面行走状态（dave_daily/dave_gear/dave_chef）只登记模型不出 SVG，立绘走 *_front 与配角的 *_daily。 */
const CHAR_NAMES: Record<string, string> = {
  dave_diving: '戴夫·潜泳状态（横向游泳）', dave_daily_front: '戴夫·日常正面立绘', dave_chef_front: '戴夫·帮厨正面立绘',
  dave_daily: '戴夫·日常状态（侧面行走/站立同模双动画）', dave_gear: '戴夫·装备状态（侧面持叉行走/站立同模双动画）',
  dave_landfarm: '戴夫·陆地农场状态（俯视背面行走/站立同模双动画）',
  dave_chef: '戴夫·帮厨状态（端盘行走/站立同模双动画）',
  customer_a_daily: '顾客 A·上班族日常状态', customer_b_daily: '顾客 B·女游客日常状态', customer_c_daily: '顾客 C·豪爽大叔日常状态',
  smith_daily: '铁匠·村庄日常状态', kobura_daily: '柯布拉·村庄日常状态', elder_daily: '村长·村庄日常状态',
  ella_daily: '艾拉·日常状态', collector_daily: '催债人·日常状态', bancho_daily: '班乔·日常状态（墨镜主厨）', duff_daily: '达飞·日常状态（武器商）',
};
const SCENE_NAMES: Record<string, string> = {
  bg_shallow: '浅海背景', bg_mid: '中海背景', bg_deep: '深海背景', bg_seafloor: '海底条带（横向平铺）',
  boat: '渔船', restaurant_day: '寿司店·白天', restaurant_night: '寿司店·夜晚',
};
const UI_PREFIX_NAMES: Record<string, string> = {
  'icon_': '', sushi_nigiri: '握寿司', sushi_sashimi: '刺身', sushi_maki: '海苔卷', sushi_deluxe: '豪华拼盘',
};
const UI_NAME_FALLBACK: Record<string, string> = {
  oxygen: '氧气', money: '金钱', debt: '债务', harpoon: '鱼叉枪', tank: '氧气瓶', fins: '脚蹼',
  light: '手电', timer: '计时', heart: '生命', chest: '宝箱', star: '星', book: '图鉴', shop: '商店',
  boat: '小船', restaurant: '餐厅', bubble: '气泡', boss: 'Boss 警告', key: '钥匙', amulet: '护符',
  camera: '相机', crop: '作物', drone: '无人机', grenade: '榴弹', knife: '短刀', material: '材料',
  mini: '迷你游戏', netgun: '网枪', rifle: '步枪', shotgun: '霰弹枪', sleepdart: '睡眠飞镖',
  sniper: '狙击枪', sub: '潜艇',
};

interface FishInfo { name: string; zone: string; price: number; rarity: number; behavior: string; damage: number; boss: boolean; desc: string }
interface PngSize { w: number; h: number }

function parseFish(): Record<string, FishInfo> {
  const fish: Record<string, FishInfo> = {};
  for (const [id, f] of Object.entries(DATA.fish)) {
    fish[id] = {
      name: f.name, zone: f.zone, price: f.price, rarity: f.rarity,
      behavior: f.behavior, damage: f.damage ?? 0, boss: Boolean((f as { boss?: boolean }).boss), desc: f.desc,
    };
  }
  return fish;
}

/** icon key → 引用它的中文名列表（取最近的一处 name，供详情页显示用途）。 */
function parseIconUsages(): Record<string, string[]> {
  const usages: Record<string, string[]> = {};
  const add = (key: string | undefined, name: string | undefined): void => {
    if (!key || !name) return;
    (usages[key] ||= []).includes(name) || usages[key].push(name);
  };
  for (const u of Object.values(DATA.upgrades)) add(u.icon, u.name);
  for (const r of DATA.recipes) add(r.icon, r.name);
  for (const w of Object.values(DATA.weapons)) {
    const icon = (w as { icon?: string }).icon;
    add(icon, (w as { name?: string }).name);
  }
  /* 顾客/村民只存人物 id：预览清单的图标键统一经 character-config 唯一表查头像状态（chars:<id>_daily 派生只属工具侧，与 actors KEYS 派生同源，不进场景与数据表）。 */
  for (const c of DATA.customers ?? []) add(portraitModelFor(c.char) ?? '', c.name);
  for (const v of DATA.villagers ?? []) add(portraitModelFor(v.char) ?? '', v.name);
  for (const m of Object.values(DATA.materials ?? {})) add(m.icon, m.name);
  return usages;
}

/** 游戏内实际绘制尺寸：与 diving/restaurant 场景常量同口径，改场景时同步改这里。 */
function parseGameScale(fish: Record<string, FishInfo>): Record<string, { w: number; h: number; note: string }> {
  const scale: Record<string, { w: number; h: number; note: string }> = {};
  const SIZE_BY_RARITY: Record<number, number> = { 1: 120, 2: 180, 3: 240, 4: 300 };
  const BOSS_SIZE: Record<string, number> = { kingcrab: 420, megalodon: 540, giantaniso: 480, greatwhite: 540, giantsquid: 480 };
  for (const [fid, f] of Object.entries(fish)) {
    const w = BOSS_SIZE[fid] ?? SIZE_BY_RARITY[f.rarity] ?? 120;
    scale[`fish:${fid}`] = { w, h: Math.round(w * 36 / 60), note: BOSS_SIZE[fid] ? 'Boss 战绘制尺寸' : '潜水里按稀有度档位绘制（源图 60x36 等比例）' };
  }
  scale['chars:dave_diving'] = { w: 120, h: 96, note: '潜水时戴夫本体（潜泳状态模型）' };
  scale['chars:dave_chef_front'] = { w: 176, h: 240, note: '寿司店内厨师戴夫（帮厨正面立绘）' };
  for (const k of ['chars:customer_a_daily', 'chars:customer_b_daily', 'chars:customer_c_daily']) {
    scale[k] = { w: 108, h: 156, note: '寿司店内顾客（三种形象共用尺寸）' };
  }
  for (const fid of ['smith_daily', 'kobura_daily', 'elder_daily']) {
    scale[`chars:${fid}`] = { w: 92, h: 124, note: '鲛人村里 NPC 的基准绘制尺寸（会随场景缩放）' };
  }
  return scale;
}

function pngSize(file: string): PngSize | null {
  try {
    const fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(24);
    const n = fs.readSync(fd, head, 0, 24, 0);
    fs.closeSync(fd);
    if (n !== 24) return null;
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < 8; i++) if (head[i] !== sig[i]) return null;
    return { w: head.readUInt32BE(16), h: head.readUInt32BE(20) };
  } catch { return null; }
}

/** 把逐帧文件名回收到基础 stem：sardine_f01 → sardine，sardine_sheet → sardine。 */
function baseStem(stem: string): string {
  if (/_f\d{2}$/.test(stem)) return stem.slice(0, -4);
  if (stem.endsWith('_sheet')) return stem.slice(0, -6);
  return stem;
}

interface AssetRec {
  cat: string; stem: string; key: string;
  svg: { file: string; path: string; bytes: number } | null;
  png: { file: string; path: string; bytes: number; size: PngSize | null } | null;
  sheet: { file: string; path: string; bytes: number } | null;
  frames: number;
}

function scanAssets(
  fish: Record<string, FishInfo>,
  usages: Record<string, string[]>,
  gameScale: Record<string, { w: number; h: number; note: string }>,
): Array<Record<string, unknown>> {
  const byKey = new Map<string, AssetRec>();
  for (const cat of ['chars', 'fish', 'scene', 'ui']) {
    const cdir = path.join(ASSETS_DIR, cat);
    if (!fs.existsSync(cdir)) continue;
    for (const fn of [...fs.readdirSync(cdir)].sort()) {
      const isSvg = fn.endsWith('.svg');
      const isPng = fn.toLowerCase().endsWith('.png');
      if (!isSvg && !isPng) continue;
      const rawStem = fn.slice(0, -4);
      const stem = baseStem(rawStem);
      const key = `${cat}:${stem}`;
      const full = path.join(cdir, fn);
      let rec = byKey.get(key);
      if (!rec) { rec = { cat, stem, key, svg: null, png: null, sheet: null, frames: 0 }; byKey.set(key, rec); }
      if (isSvg) rec.svg = { file: fn, path: full, bytes: fs.statSync(full).size };
      else if (rawStem.endsWith('_sheet')) {
        rec.sheet = { file: fn, path: full, bytes: fs.statSync(full).size };
        if (rec.png?.size) {
          const sheetH = pngSize(full)?.h;
          const singleH = rec.png.size.h;
          if (singleH && sheetH && sheetH % singleH === 0) rec.frames = Math.max(rec.frames, sheetH / singleH);
        }
      } else if (/_f\d{2}$/.test(rawStem)) rec.frames = Math.max(rec.frames, Number.parseInt(rawStem.slice(-2), 10) + 1);
      else {
        rec.png = { file: fn, path: full, bytes: fs.statSync(full).size, size: pngSize(full) };
        rec.frames = Math.max(rec.frames, 1);
      }
    }
  }
  const assets: Array<Record<string, unknown>> = [];
  for (const key of [...byKey.keys()].sort()) {
    const rec = byKey.get(key) as AssetRec;
    const usePng = rec.png !== null;
    const chosen = usePng ? rec.png : rec.svg;
    if (!chosen) continue;
    const entry: Record<string, unknown> = {
      key, cat: rec.cat, stem: rec.stem, file: chosen.file,
      path: `src/assets/${rec.cat}/${chosen.file}`,
      src: `../src/assets/${rec.cat}/${chosen.file}`,
      bytes: chosen.bytes, frames: rec.frames,
      hasSvg: rec.svg !== null, hasPng: usePng,
    };
    if (usePng && rec.png) entry.px = rec.png.size;
    else if (rec.svg) {
      const text = fs.readFileSync(rec.svg.path, 'utf8');
      const m = text.match(/<svg\b[^>]*\bviewBox\s*=\s*"([\d.\s-]+)"/);
      let vw: number | null = null;
      let vh: number | null = null;
      if (m) {
        const parts = m[1].split(/\s+/).filter(Boolean);
        if (parts.length === 4) { vw = Number.parseFloat(parts[2]); vh = Number.parseFloat(parts[3]); }
      }
      const counts = new Map<string, number>();
      for (const c of text.matchAll(/fill\s*=\s*"#([0-9a-fA-F]{3,8})"/g)) {
        const hex = '#' + c[1].toLowerCase();
        counts.set(hex, (counts.get(hex) ?? 0) + 1);
      }
      entry.viewBox = m ? m[1].trim() : null;
      entry.vbW = vw; entry.vbH = vh;
      entry.rects = (text.match(/<rect\b/g) ?? []).length;
      entry.colorCount = counts.size;
      entry.colors = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([hex, n]) => ({ hex, n }));
    }
    let nameCn: string;
    if (rec.cat === 'fish') nameCn = fish[rec.stem]?.name ?? rec.stem;
    else if (rec.cat === 'chars') nameCn = CHAR_NAMES[rec.stem] ?? rec.stem;
    else if (rec.cat === 'scene') nameCn = SCENE_NAMES[rec.stem] ?? rec.stem;
    else {
      nameCn = UI_PREFIX_NAMES[rec.stem]
        || UI_NAME_FALLBACK[rec.stem.replace(/^icon_/, '')]
        || rec.stem;
      if (usages[key]?.length) nameCn = usages[key][0];
    }
    entry.name = nameCn;
    entry.usage = usages[key] ?? [];
    if (gameScale[key]) entry.gameScale = gameScale[key];
    if (rec.cat === 'fish' && fish[rec.stem]) entry.fish = fish[rec.stem];
    assets.push(entry);
  }
  assets.sort((a, b) => String(a.cat).localeCompare(String(b.cat)) || String(a.stem).localeCompare(String(b.stem)));
  return assets;
}

function scanShots(): Array<Record<string, unknown>> {
  const shots: Array<Record<string, unknown>> = [];
  const sdir = path.join(ROOT, 'tools', 'shots');
  if (fs.existsSync(sdir)) {
    for (const fn of [...fs.readdirSync(sdir)].sort()) {
      if (!fn.toLowerCase().endsWith('.png')) continue;
      const full = path.join(sdir, fn);
      shots.push({ file: fn, src: `../tools/shots/${fn}`, bytes: fs.statSync(full).size, size: pngSize(full) });
    }
  }
  return shots;
}

function scanModels(): Array<Record<string, unknown>> {
  const models: Array<Record<string, unknown>> = [];
  const base = path.join(ROOT, MODEL_DIR);
  if (!fs.existsSync(base)) return models;
  const walk = (dir: string): void => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) { walk(full); continue; }
      const ext = path.extname(name).toLowerCase();
      if (!MODEL_EXTS.has(ext)) continue;
      const rel = path.relative(base, full).split(path.sep).join('/');
      const parts = rel.split('/');
      const cat = parts.length > 1 ? parts[0] : 'root';
      const stem = name.slice(0, name.length - ext.length);
      const char = cat === 'chars' ? CHARACTERS.find(c => c.states.some(s => s.model === 'chars:' + stem)) : undefined;
      const state = char?.states.find(s => s.model === 'chars:' + stem);
      models.push({
        ...(char && state ? { character: char.id, label: char.label, state: state.state, actions: state.anims } : {}),
        file: name, stem, cat,
        rel: `${MODEL_DIR}/${rel}`,
        src: path.relative(path.join(ROOT, 'preview'), full).split(path.sep).join('/'),
        bytes: fs.statSync(full).size, ext: ext.slice(1),
      });
    }
  };
  walk(base);
  models.sort((a, b) => String(a.cat).localeCompare(String(b.cat)) || String(a.stem).localeCompare(String(b.stem)));
  return models;
}

async function main(): Promise<void> {
  const fish = parseFish();
  const usages = parseIconUsages();
  const gameScale = parseGameScale(fish);
  const assets = scanAssets(fish, usages, gameScale);
  const shots = scanShots();
  const models = scanModels();
  // 美术已全量走模型帧，src/assets 下可以没有任何位图源；清单照常生成，
  // 资源类页面显示 0 项即可，不再把「没有 SVG」当成生成失败。

  const count = (cat: string): number => assets.filter((a) => a.cat === cat).length;
  const manifest = {
    assets, fish, shots, models,
    totals: {
      assets: assets.length, chars: count('chars'), fish: count('fish'), scene: count('scene'), ui: count('ui'),
      shots: shots.length, models: models.length,
      bytes: assets.reduce((s, a) => s + Number(a.bytes ?? 0), 0),
    },
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const header = '/* 本文件由 tools/preview_manifest.ts 自动生成，请勿手改。\n'
    + '   改美术后直接刷新预览页即可看到新图；新增资源文件时重跑\n'
    + '   node tools/preview_manifest.ts 把新文件登记进清单。 */\n';
  fs.writeFileSync(OUT, header + 'window.PREVIEW_MANIFEST = ' + JSON.stringify(manifest, null, 1) + ';\n', 'utf8');

  // 预览页共享脚本以普通 <script src> 加载，所以用 esbuild 打包成经典脚本产物。
  const { build } = await import('esbuild');
  await build({
    entryPoints: [path.join(ROOT, 'preview', 'shared.ts')],
    bundle: true, format: 'iife', platform: 'browser', target: 'es2020',
    outfile: path.join(ROOT, 'preview', 'shared.js'),
  });

  const t = manifest.totals;
  console.log(`已生成 preview/manifest.js：${t.assets} 个资源`
    + `（角色 ${t.chars} / 鱼 ${t.fish} / 场景 ${t.scene} / UI ${t.ui}），`
    + `截图 ${t.shots}，3D 模型 ${t.models}`);
}

main().catch((e: unknown) => { console.error('FAIL', e instanceof Error ? e.stack : String(e)); process.exitCode = 1; });
