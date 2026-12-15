# dave-demo 运维文档

## 运行方式

运行 `npm run build` 后，双击 `dist/dave-demo.html` 即可游玩。游戏在这个文件中内嵌了样式、脚本和程序化三维模型，无需后端服务或网络连接。

如果需要通过本地服务器测试，可以运行 `make serve`，然后访问 [本地游戏](http://127.0.0.1:8000/dave-demo.html)。开发时用 `npm run dev` 打开源码入口。

## 资源再生成

建模源位于 tools/render3d/model/。改动后运行 make pipeline。导出器使用本地浏览器打开打包后的渲染页，随后脚本更新规格、预览清单和离线版。只修改玩法时运行 npm run build 即可。开发预览使用 make preview-serve，Three.js 来自已安装的本地依赖。

## 验收

```bash
make test                  # 快档验收（默认）：构建 + 13 套件并发
make test-full             # 全量验收（发版前）：再加航季模拟、模型预览、完整流程与结局迁移
make playthrough           # 在隔离的浏览器中跑完整航季，覆盖中途读档和建设
make shots                 # 纯截图留证：17 个画面 → tools/shots/
make check                 # 模块依赖检查与 TypeScript、Vue 类型检查
```

全部 CDP 套件都使用 Playwright 的 chromium headless shell，
路径由 `tools/shell.ts` 自动发现（环境变量 `DAVE_SHELL` 可覆盖，
安装方法见 README「验收」一节）。CDP 测试用
`--remote-debugging-port` + `--user-data-dir=/tmp/dave-cdp-*`，
Chromium 启动时由系统分配调试端口。每次运行创建独立的临时用户目录，结束时关闭进程并清理。想让某次验收顺带留截图时加环境变量 `DAVE_SHOTS=1`（默认关闭，避免留下几十张难分辨的图片）。
验收口径以 README.md 的「验收」一节为单一来源，这里只保留运维侧需要知道的运行前提。

## 存档

浏览器把进度保存在 `dave_demo_save_v2`。如果只有 `dave_demo_save_v1`，玩家点击「继续游戏」时，运行端调用 `data/migrate.ts` 迁移旧档。像素粒度优先读取 `dave_demo_pixel_size`，缺失时沿用进度中的显示设置。标题屏的「重置存档」会清除以上三个键。

## 常见问题排查

| 现象 | 先查什么 |
| --- | --- |
| 打开后黑屏/无标题 | 浏览器控制台报错；多为构建产物过期，先重新运行 `npm run build` |
| 画面全是色块占位 | 先查 `src/model-specs.json` 是否已由 `node scripts/gen-model-specs.ts` 生成、模型规格是否齐全；再查是否重新打包 |
| 没声音 | 每次启动默认静音。请点击右上角的声音开关，浏览器在用户交互后才允许播放声音。 |
| 存档损坏 | 先备份站点中的两个进度键。检查当前键能否解析为对象，是否包含有效的天数和升级数据。当前键存在但无法解析时，游戏不会自动改读旧档。 |
| 帧率低 | Canvas 每帧全量重绘 + 背景平铺，1280x720 下正常应满帧；核显设备可关抗锯齿 |

## 历史

- 2026-12-09 初版：7 个子智能体并行产出美术（55 SVG）与餐厅/UI 模块，
  lead 完成数据层、潜水玩法、主控状态机与验收工具。
- 2026-12-10 美术整理与开发工具：第二批像素美术回滚后整体重绘为两倍分辨率；
  新增 `preview/` 资源预览页（`make preview` 刷新清单、`make preview-serve` 打开）；
  `dist/` 改为整体忽略并已从提交历史中清除，发布产物改为本地构建。
