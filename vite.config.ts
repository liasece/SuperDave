import { existsSync, readFileSync, renameSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * model-specs 注入插件。
 *
 * 构建时读取 scripts/gen-model-specs.ts 生成的模型规格 JSON，在模块求值时
 * 同步挂出 window.MODEL_SPECS 全局（compat A6），供 Model3D 等旧读法兼容，
 * 同时以具名导出供新代码直接 import 取同一份表（单一数据源，不双写）。
 * JSON 缺失时直接报错退出，禁止用过期资源静默构建。全部美术只走模型帧，
 * 不再内嵌任何位图回退资源表。
 */
function readJson<T>(file: string, label: string): T {
  const full = path.join(path.dirname(fileURLToPath(import.meta.url)), file);
  if (!existsSync(full)) {
    throw new Error(`${label} 缺失：${file}（先跑 node scripts/gen-model-specs.ts）`);
  }
  return JSON.parse(readFileSync(full, 'utf8')) as T;
}

function modelSpecsPlugin(): Plugin {
  let specs: Record<string, unknown> | null = null;
  return {
    name: 'model-specs',
    buildStart() {
      specs = readJson<Record<string, unknown>>('src/model-specs.json', '模型规格表');
    },
    resolveId(id) {
      if (id === 'virtual:model-specs') return '\0virtual:model-specs';
      return null;
    },
    load(id) {
      if (id !== '\0virtual:model-specs') return null;
      const s = specs ?? readJson<Record<string, unknown>>('src/model-specs.json', '模型规格表');
      return [
        `export const MODEL_SPECS = ${JSON.stringify(s)};`,
        "if (typeof window !== 'undefined') window.MODEL_SPECS = MODEL_SPECS;",
      ].join('\n');
    },
  };
}

/**
 * Vite 配置 — Vue + TypeScript 单文件构建。
 *
 * 产物直接落到 dist/dave-demo.html（唯一发布入口）。
 * 浏览器目标基线与本机项目一致（es2020 / edge88 / firefox78 / chrome87 / safari14），
 * 因为产物要支持 file:// 双击打开的老浏览器环境。
 */
const outDir = fileURLToPath(new URL('./dist', import.meta.url));
const browserTarget = ['es2020', 'edge88', 'firefox78', 'chrome87', 'safari14'] as const;

export default defineConfig({
  plugins: [
    vue(),
    modelSpecsPlugin(),
    viteSingleFile(),
    {
      name: 'rename-single-file',
      closeBundle() {
        const from = path.join(outDir, 'index.html');
        const to = path.join(outDir, 'dave-demo.html');
        if (existsSync(from)) renameSync(from, to);
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    target: [...browserTarget],
    cssTarget: [...browserTarget],
    outDir,
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
