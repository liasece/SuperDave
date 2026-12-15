/**
 * 检查实际源码，包括未从入口引用的文件和仅用于类型的依赖。
 * 依赖方向按职责判断。功能内部允许从上往下组装，同级玩法通过参数协作。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { parse } from 'vue/compiler-sfc';

const root = fileURLToPath(new URL('../', import.meta.url));
const graph = new Map<string, Set<string>>();
const failures = new Set<string>();
const layers: Record<string, string[]> = {
  support: [],
  data: ['support'],
  platform: ['data', 'support'],
  drawing: ['support', 'data'],
  render3d: ['support', 'data', 'assets'],
  assets: ['data', 'support'],
  progression: ['support', 'data'],
  stores: ['support', 'features'],
  ui: ['stores', 'data', 'support'],
  features: ['support', 'data', 'progression', 'drawing'],
  runtime: ['support', 'data', 'progression', 'platform', 'render3d', 'ui', 'stores', 'features'],
  entry: ['runtime', 'render3d'],
};

function parts(file: string) {
  if (file === 'src/App.vue') return ['ui'];
  if (file.startsWith('tools/render3d/')) return ['assets'];
  if (!file.startsWith('src/scripts/')) return ['entry'];
  return file.slice('src/scripts/'.length).split('/');
}

function boundary(from: string, to: string, typeOnly: boolean): string | undefined {
  const [layer, feature, role] = parts(from);
  const [target, other, dest] = parts(to);
  if (!layers[layer]) return '未声明模块职责';
  if (layer !== target && !layers[layer].includes(target)) return '依赖方向错误';
  if (layer === 'stores' && target === 'features' && !(typeOnly && dest === 'contracts.ts')) return '投影只能读取功能契约类型';
  if (layer === 'runtime' && target === 'features' && dest !== 'scene.ts' && dest !== 'contracts.ts'
      && !(other === 'farm' && dest === 'day.ts'))
    return '运行端只能引用公开的场景、跨日规则和契约';
  if (layer !== 'features') return;
  const draws = role === 'view' || role === 'scene.ts';
  if (!draws && target === 'drawing') return '玩法不能依赖绘制';
  if (target !== 'features') return;
  if (feature !== other) return '功能之间必须通过运行端组合或共享规则协作';
  if (role === 'scene.ts') return;
  if (role === 'day.ts' && (dest === 'view' || dest === 'scene.ts' || dest === 'game.ts')) return '跨日规则不能引用场景';
  if (dest === 'day.ts' && role !== 'game.ts') return '跨日入口只在上层装配';
  if (dest === 'scene.ts' || dest === 'game.ts') return '底层模块不能依赖装配入口';
  if (role === 'contracts.ts') return '契约不能反向依赖实现';
  if (role === 'model' && dest !== 'model' && dest !== 'contracts.ts') return '状态和查询不能依赖上层';
  if (role !== 'view' && dest === 'view') return '玩法不能依赖绘制';
  if (role === 'view' && dest === 'logic') return '绘制不能依赖玩法实现';
  if (role === 'logic' && dest === 'logic' && !typeOnly) return '同级玩法实现必须由 game.ts 注入';
}

function localFile(from: string, spec: string) {
  const base = spec.startsWith('@/')
    ? join(root, 'src', spec.slice(2))
    : spec.startsWith('/src/')
      ? join(root, spec.slice(1))
      : resolve(root, dirname(from), spec);
  for (const file of [base, base + '.ts', base + '.vue', join(base, 'index.ts')]) {
    if (/\.(ts|vue)$/.test(file) && existsSync(file)) return relative(root, file).replaceAll('\\', '/');
  }
}

const eventLibraries = /^(?:node:events|events|eventemitter3|mitt|tiny-emitter)(?:\/|$)/;
const browserObjects = new Set([
  'window',
  'document',
  'localStorage',
  'sessionStorage',
  'requestAnimationFrame',
  'KeyboardEvent',
  'WheelEvent',
  'CanvasRenderingContext2D',
  'HTMLCanvasElement',
  'DrawingPorts',
  'ActorsApi',
  'ModelFramePort',
]);

function scan(file: string) {
  if (graph.has(file)) return;
  const edges = new Set<string>();
  graph.set(file, edges);
  const [layer, , role] = parts(file);
  const gameplay = layer === 'features' && role !== 'view' && role !== 'scene.ts';
  const headless = gameplay || layer === 'progression' || layer === 'data';
  let code = readFileSync(join(root, file), 'utf8');
  if (file.endsWith('.vue')) {
    const { descriptor, errors } = parse(code, { filename: file });
    if (errors.length) throw errors[0];
    code = [descriptor.script, descriptor.scriptSetup].map((block) => block?.content ?? '').join('\n');
  }
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

  function report(node: ts.Node, message: string) {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    failures.add(file + ':' + line + '  ' + message);
  }

  function dependency(node: ts.Node, typeOnly = false) {
    if (!ts.isStringLiteralLike(node)) return;
    const spec = node.text;
    if (eventLibraries.test(spec)) report(node, '进程内调用请使用显式接口');
    if (!/^(\.|@\/|\/src\/)/.test(spec)) {
      if ((headless || layer === 'features') && /^(vue|three)(\/|$)/.test(spec)) report(node, '功能不能直接使用 ' + spec);
      return;
    }
    if (/\.(css|json)$/.test(spec)) return;
    const target = localFile(file, spec);
    if (!target) return report(node, '无法解析 ' + spec);
    const reason = boundary(file, target, typeOnly);
    if (reason) report(node, reason + ' → ' + target);
    edges.add(target);
  }

  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node)) dependency(node.moduleSpecifier, node.importClause?.isTypeOnly);
    if (ts.isExportDeclaration(node) && node.moduleSpecifier) dependency(node.moduleSpecifier, node.isTypeOnly);
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) dependency(node.argument.literal, true);
    if (ts.isExternalModuleReference(node)) dependency(node.expression);
    if (layer === 'features' && node.kind === ts.SyntaxKind.AnyKeyword)
      report(node, '功能状态需要明确类型，不支持 any');
    if (ts.isCallExpression(node)) {
      const expr = node.expression;
      if ((expr.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(expr) && expr.text === 'require')) && node.arguments[0]) {
        dependency(node.arguments[0]);
      }
      const name = ts.isPropertyAccessExpression(expr) ? expr.name.text : ts.isIdentifier(expr) ? expr.text : '';
      if (/^(\$?emit|publish|subscribe|dispatchEvent|defineEmits)$/.test(name)) report(node, '进程内调用请使用显式接口');
      if (gameplay && (name === 'setTimeout' || name === 'setInterval'))
        report(node, '玩法倒计时需要跟随本局时钟，暂停和离场时应停止');
      if (layer === 'features' && expr.getText(source) === 'Math.random')
        report(node, '请按局使用独立的玩法或表现随机序列');
      if (layer === 'features' && role === 'view' && ts.isPropertyAccessExpression(expr)
          && (name === 'random' || name === 'effect') && expr.expression.getText(source) !== 'Math')
        report(node, '绘制必须从当前帧派生画面，不能消耗随机序列');
      if (layer === 'features' && name === 'addEventListener') report(node, '平台输入由运行端绑定');
    }
    if (ts.isIdentifier(node)) {
      if (headless && browserObjects.has(node.text)) report(node, '业务代码不能访问 ' + node.text);
      if (node.text === 'EventEmitter' || node.text === 'EventTarget') report(node, '进程内调用请使用显式接口');
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  for (const target of edges) scan(target);
}

function scanDirectory(dir: string) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const file = dir + '/' + entry.name;
    if (entry.isDirectory()) scanDirectory(file);
    else if (/\.(ts|vue)$/.test(file)) scan(file);
  }
}

const checked = new Set<string>();
function findCycles(file: string, stack: string[]) {
  const start = stack.indexOf(file);
  if (start >= 0) {
    failures.add('循环依赖  ' + [...stack.slice(start), file].join(' → '));
    return;
  }
  if (checked.has(file)) return;
  stack.push(file);
  for (const to of graph.get(file) ?? []) findCycles(to, stack);
  stack.pop();
  checked.add(file);
}

scanDirectory('src');
for (const file of graph.keys()) findCycles(file, []);
if (failures.size) {
  for (const failure of failures) console.error(failure);
  process.exitCode = 1;
} else {
  const edges = [...graph.values()].reduce((total, items) => total + items.size, 0);
  console.log('依赖检查通过，覆盖 ' + graph.size + ' 个文件和 ' + edges + ' 条依赖。');
}
