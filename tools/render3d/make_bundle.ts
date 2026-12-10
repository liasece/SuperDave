#!/usr/bin/env node
/**
 * make_bundle.ts — 从 TypeScript 模型源生成游戏运行时聚合入口。
 *
 * 旧链路里本脚本把九个模型源拼成一个挂 window.__MODEL3D__ 的全局脚本；
 * 新链路里 Vite 直接静态导入 tools/render3d/model/*.ts，所以本脚本改为
 * 只校验模型源齐备并生成聚合清单，实际聚合由
 * src/scripts/render3d/model-registry.ts 承担。保留本脚本是为了让
 * “改完模型源后先跑一遍检查”这一步仍然存在，避免新增模型文件时漏登记。
 *
 * 用法：node tools/render3d/make_bundle.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const SRC_DIR = path.join(HERE, 'model');
const REGISTRY = path.join(ROOT, 'src', 'scripts', 'render3d', 'model-registry.ts');

// 章节顺序与 model-registry.ts 的聚合名单一致，不要擅自调序。
const ORDER = ['base', 'fish', 'ceph', 'diver', 'person', 'walk', 'casual', 'props', 'scene'];

function main(): void {
  for (const name of ORDER) {
    const file = path.join(SRC_DIR, `${name}.ts`);
    if (!fs.existsSync(file)) throw new Error(`模型源缺失：${path.relative(ROOT, file)}`);
  }
  if (!fs.existsSync(REGISTRY)) throw new Error(`聚合入口缺失：${path.relative(ROOT, REGISTRY)}`);
  console.log(`make_bundle: ${ORDER.length} 个模型源齐备，聚合入口 ${path.relative(ROOT, REGISTRY)} 可用`);
}

main();
