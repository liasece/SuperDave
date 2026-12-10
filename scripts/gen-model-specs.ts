#!/usr/bin/env node
/**
 * gen-model-specs.ts — 由 tools/render3d/render.ts 清单生成 src/model-specs.json。
 *
 * 与旧 build.py 的 regenerate_model_specs() 逐条对齐：
 *  - 清单来源仍是 MANIFEST + specFor，键为 <cat>:<id>；
 *  - node 不可用或清单加载失败时报错退出，而不是用过期规格静默构建
 *    （过期规格会画错模型，与旧版注释口径一致）。
 *
 * 产物 src/model-specs.json 由 Vite 构建时读入并同步挂出 window.MODEL_SPECS，
 * 供 render3d/model3d 读取；单文件 bundle 内的 __MODEL3D__ 构建器走 ESM 静态 import，
 * 不再经 models.bundle.js 与 window 全局中转。
 *
 * 用法：node scripts/gen-model-specs.ts [--force]
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT = path.join(ROOT, 'src', 'model-specs.json');

async function main() {
  const force = process.argv.includes('--force');
  const { MANIFEST, specFor } = await import(path.join(ROOT, 'tools', 'render3d', 'render.ts'));
  const specs = {};
  for (const e of MANIFEST) specs[`${e.cat}:${e.id}`] = specFor(e);

  if (!force && existsSync(OUT)) {
    try {
      const existing = JSON.parse(readFileSync(OUT, 'utf8'));
      if (JSON.stringify(existing) === JSON.stringify(specs)) {
        console.log(`model-specs.json 未变（${Object.keys(specs).length} 个规格），跳过重写（加 --force 可强制重建）`);
        return;
      }
    } catch { /* 读坏了就重建 */ }
  }
  writeFileSync(OUT, JSON.stringify(specs) + '\n');
  console.log(`model-specs.json：${Object.keys(specs).length} 个规格（tools/render3d/render.ts 清单）`);
}

main().catch((err) => {
  console.error('model-specs 生成失败（需要 node 与清单可加载）：' + (err && err.stack ? err.stack : String(err)));
  process.exit(1);
});
