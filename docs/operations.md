# dave-demo 运维文档

## 运行方式

无后端、无网络请求。先运行 `npm run build` 生成产物，再用下面两种方式打开：

1. 直接双击 `dist/dave-demo.html`（file:// 协议，全部资源已是 data URI，可用）。
2. 静态服务器：先运行 `npm run build`，再在仓库根执行
   `python3 -m http.server 8080 --directory dist`，然后访问 `http://127.0.0.1:8080/`。
   （直接对仓库根起服务再打开 `index.html` 看到的只是 Vite 入口模板，没有注入美术，打不开可玩的游戏。）

**分发给他人**：`npm run build` 生成 `dist/dave-demo.html`
（单文件，内嵌全部 CSS/JS/SVG 美术与程序化模型），双击即玩。

## 资源再生成

美术源文件在 `src/assets/`（chars/fish/scene/ui 四组 SVG）。改动后必须重新打包：

```bash
npm run build                  # 重新编译 dist/dave-demo.html
```

美术只走模型帧：模型规格表是生成物 `src/model-specs.json`，不要手改；手改会在下次运行 `node scripts/gen-model-specs.ts` 时被覆盖。

## 验收

```bash
make test                  # 快档验收（默认）：构建 + 7 套件并发
make test-full             # 全量验收（发版前）：再加完整流程与结局迁移
make shots                 # 纯截图留证：17 个画面 → tools/shots/
make check                 # 美术结构校验（84 个 SVG，只查结构不渲染）
```

全部 CDP 套件都使用 Playwright 的 chromium headless shell，
路径由 `tools/shell.ts` 自动发现（环境变量 `DAVE_SHELL` 可覆盖，
安装方法见 README「验收」一节）。CDP 测试用
`--remote-debugging-port` + `--user-data-dir=/tmp/dave-cdp-*`，
每个套件用自己唯一的调试端口与 /tmp PROFILE，结束时自动杀进程并清理。想让某次验收顺带留截图时加环境变量 `DAVE_SHOTS=1`（默认关闭，避免留下几十张难分辨的图片）。
验收口径以 README.md 的「验收」一节为单一来源，这里只保留运维侧需要知道的运行前提。

## 存档

localStorage key `dave_demo_save_v2`（v1 的 `dave_demo_save_v1` 旧档由 create-runtime 的
migrate() 读入后升级，不丢档）。清空浏览器站点数据即删档；
游戏内标题屏也有「重置存档」按钮。

## 常见问题排查

| 现象 | 先查什么 |
| --- | --- |
| 打开后黑屏/无标题 | 浏览器控制台报错；多为构建产物过期，先重新运行 `npm run build` |
| 画面全是色块占位 | 先查 `src/model-specs.json` 是否已由 `node scripts/gen-model-specs.ts` 生成、模型规格是否齐全；再查是否重新打包 |
| 没声音 | 声音默认关闭：存档没设置过时静音，只有存档明确存过开启才出声；想听声音就点右上角的声音开关主动打开。浏览器自动播放策略下第一次点击/按键后 AudioContext 才恢复 |
| 存档损坏 | Save.load 版本不符会自动丢弃重开，属预期行为 |
| 帧率低 | Canvas 每帧全量重绘 + 背景平铺，1280x720 下正常应满帧；核显设备可关抗锯齿 |

## 历史

- 2026-12-09 初版：7 个子智能体并行产出美术（55 SVG）与餐厅/UI 模块，
  lead 完成数据层、潜水玩法、主控状态机与验收工具。
- 2026-12-10 美术整理与开发工具：第二批像素美术回滚后整体重绘为两倍分辨率；
  新增 `preview/` 资源预览页（`make preview` 刷新清单、`make preview-serve` 打开）；
  `dist/` 改为整体忽略并已从提交历史中清除，发布产物改为本地构建。