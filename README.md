# Super 戴夫

这是一款在浏览器中离线运行的潜水和餐厅经营游戏。玩家白天下海收集食材，夜里开店，用营业收入偿还债务。角色和场景使用项目内的程序化三维模型，界面由 Vue 组件和 Canvas 组成。

首次开发需要安装 Node.js 依赖。运行 `npm ci` 后执行 `npm run build`，双击 `dist/dave-demo.html` 即可游玩。构建时会刷新模型规格，游戏启动后不需要网络。开发期间使用 `npm run dev`。

## 玩法循环

新游戏默认进入「月湾航季」。玩家要在同一片海域完成四段共 40 个航次的调查，并还清 500,000 円债务。航季没有十天期限。标题页另有「十日还债挑战」，旧存档继续走这条路线。两个模式共用一个存档，新开游戏会先询问是否覆盖。

玩家用方向键或 WASD 移动，在据点按 E 交互，也可以直接点击港口地图。按 J 查看航海日志，按 P 暂停。每个航次有调查、渔获或摄影、晚市三项目标。玩家拿到至少两枚印章，而且当晚至少有一位客人结账，航次才会完成。未完成的目标会保留已结算的进度。

1. 玩家每天可以普通潜水两次。鼠标点击目标捕鱼，按 C 切换相机，按空格拍照。按住 M 可以暂停并查看海图。黄色编号指示当前浮标，白色星光是额外补氧点。上浮到水面也能补氧。
2. 玩家点击右上角的「结束潜水」就能带回渔获。首领挑战每天最多一次，玩家也可以跳过。港口地图能直达装备商店、任务板、农场、鲛人村和游戏厅等地点。玩家可以在鱼市出售库存、主动还债，或在港口建设页投资设施。
3. 寿司店会按库存提供四道常备菜和至多两道时令菜。玩家可以直接营业，也可以先编排菜单。客人入座后，玩家点击气泡上茶或倒酒，选择亮起的菜品，按两次空格控制火候。客人吃完才会付钱。
4. 每晚最多营业 90 秒。打烊时，店铺把当晚收入的七成用于还款，其余留在钱包里。债务未清时，每晚计息 5,000 円。玩家可以先回港整备，也可以直接休息到明早。农场和鱼卵在换日时推进。

地址参数 `?debug=1` 可打开开发导航。调试切场会放弃当前未结算的活动。完整规则见[产品说明](docs/product.md)。

## 目录结构

```
vite.config.ts        Vite + Vue 单文件构建（唯一构建入口，产物 dist/dave-demo.html）
index.html            Vite 根入口模板（#game-root + #game-canvas + #ui-layer）
src/                  全部源码（手改这里）
  main.ts             唯一入口，只调用 createRuntime()
  App.vue             Vue 根组件（面板显隐由 ui-projection 投影驱动）
  styles/style.css    全部界面样式
  scripts/data/        数据表、共享地图、餐厅菜单和存档迁移
  scripts/platform/    浏览器存档与音效
  scripts/features/    潜水、据点、农场、村庄、小游戏、餐厅和夜海过场
  scripts/progression/ 跨场景结算、图鉴奖励和解锁条件
  scripts/drawing/     多个场景共用的绘画函数
  scripts/render3d/    Three.js 运行时直渲染（model3d/actors/model-registry）
  scripts/ui/         Vue 面板组件与 UI 门面（ui-facade/ui-dialog/ui-panels）
  scripts/stores/     UI 投影层（ui-projection，唯一响应式状态源）
  scripts/support/     跨功能类型、输入和能力接口
  scripts/runtime/     实例装配、浏览器输入、场景生命周期、流程和兼容入口
dist/                 产物（Vite 生成，勿手改）
  dave-demo.html      单文件版，双击即玩
tools/                美术自查与验收脚本（全部 TypeScript，见下两节）
preview/              开发期资源预览页（不进构建产物）：全部美术 + 运行时截图 + 3D 模型查看器，见 preview/README.md
docs/                 产品/开发/运维文档、HTML 设计稿、资源报告
  spec/               ASSETS.md（美术规范）、GAME_SPEC.md（已废弃的 v1 快照，仅作历史参考）、FULL_SPEC.md（v2 全功能契约，唯一接口契约）
```

## 资源预览

`preview/` 是开发期用的静态预览页，不进 `dist/` 产物。总览页按清单计数展示模型与截图（资源清单恒为空，因为美术已全量走模型帧），另有鱼类图鉴、角色对照、场景全幅、日夜对比、UI 图标真实尺寸、运行时截图画廊，
以及一个 Three.js 的 3D 模型查看器（拖入 `.glb/.gltf/.obj` 即可看、播动画并渲染导出图片与序列帧；模型源文件单独放在根目录 `models/`，游戏直接使用建模代码渲染，预览器读取导出文件自带的动画，见 `models/README.md`）。
因为预览直接读取根目录 `models/` 模型与 `tools/shots/` 截图，改图刷新就能看到效果；新增文件后运行
`node tools/preview_manifest.ts`（或 `make preview`）刷新清单，用 `make preview-serve`
在 `http://localhost:8000/preview/` 打开。细节见 `preview/README.md`。

## 验收

| 命令 | 验什么 |
| --- | --- |
| `make check` | 检查类型、循环依赖、功能边界、浏览器访问和进程内事件分发 |
| `node tools/gameplay_test.ts` | 验证玩法独立运行、重绘一致性、任务和跨日规则 |
| `node tools/lifecycle_test.ts` | 在浏览器验证离场结算、设置、读档、输入和跨日写入 |
| `npm run build` | 编译出 dist/dave-demo.html（后续 CDP 脚本都测这个产物） |
| `node tools/smoke.ts` | 数据完整性、潜水逻辑帧与存档往返（纯 Node，不开浏览器） |
| `node tools/voyage_test.ts` | 从新档按输入路线完成 40 个航次，核对玩法耗时、存档、印章、收支和结局 |
| `make playthrough` | 在隔离浏览器中运行完整航季，逐日使用发布版界面，检查市场、建设、重载与结局 |
| `node tools/flow_test.ts` | 完整游玩路径：标题 → Hub → 潜水 → 结算 → 寿司店 → 打烊 → 商店 |
| `node tools/systems_test.ts` | 从 Hub 逐个进入养鱼场/海藻农场/鲛人村/迷你游戏，确认状态机切换正确 |
| `node tools/tools_test.ts` | 检查无人机解锁、相机入册、旧潜艇工具停用与首领阶段及掉落结算 |
| `node tools/minigames_test.ts` | 迷你游戏定向回归：跑酷起跳、宠物喂食计分、卡片配对押注与 2 倍赔付 |
| `node tools/endings_test.ts` | 胜利与失败结局、四只 Boss 的排程路由、v1 存档经「继续游戏」的逐字段迁移 |
| `node tools/systems_settle_test.ts` | 农场跨天孵化繁殖与收获结算、村庄五任务奖励与解锁、音效静音与启用分支 |
| `node tools/panels_test.ts` | 打开武器库/护符/材料/任务/图鉴面板，确认画得出内容 |
| `node tools/single_test.ts` | 离线启动、设置和存档保护 |
| `node tools/reef_test.ts` | 搜索各台面、拍摄点与海底的通路，核对建筑间距、餐厅座位和角色动画 |
| `node tools/scene_ui_test.ts` | 检查转场清理、上浮回氧、海图暂停、四处探索奖励和按键游至 1900 米 |
| `node tools/service_test.ts` | 从空冰柜下潜到首餐开工，另测菜单草稿、订单预留与打烊清账 |
| `node tools/preview_test.ts` | 检查模型预览、方向键与导演开关 |
| `node tools/shots_test.ts` | 纯截图留证（不进验收档）：17 个画面截图到 `tools/shots/`；或验收时带 `DAVE_SHOTS=1` 让套件顺带落盘 |

开发时先运行 `make check`。`make test` 并发运行 13 个快套件，`make test-full` 还会运行航季模拟、模型预览、完整流程与结局迁移，共 17 个套件。每个套件的默认超时为 240 秒。套件通过 `node tools/run.ts` 并发调度，截图默认关闭。`tools/cdp.ts` 是全部 CDP 套件共享的唯一启动层（端口、WebSocket、求值、清理），套件文件只写断言。`render_check` 的渲染结论按内容哈希缓存。

CDP 脚本需要 Playwright 的 chromium headless shell；安装方法：`npx playwright@1.63.0 install chromium`（钉住 Playwright 1.63.0 对应的 Chromium revision 1243，写入 `~/Library/Caches/ms-playwright/`，脚本会自动发现最高版本号）。依赖声明与版本钉子登记在仓库根的 `package.json`，升级 Playwright 时须同步改该文件与本节。也可以设置环境变量 `DAVE_SHELL=/path/to/chrome-headless-shell` 显式指定。shell 路径的解析逻辑只存在 `tools/shell.ts` 一处，不再在各脚本里硬编码。本节是全仓唯一的验收口径来源，其余文档（FULL_SPEC §7、development、operations）只指向这里、不再复述清单。

## 开发约定速览

- 改美术模型：改 `tools/render3d/model/` 下的程序化建模源，然后跑 `npm run render3d` 重新导出 `models/` 下的 GLB，再 `npm run build` 重新编译。全部美术只走模型帧，取不到帧时落占位，不再有位图回退源；建模约束见 `docs/spec/HANDWRITTEN_ART.md` 与 `docs/CustomDesign/3d-pipeline-plan.md`。
- 改数值/文案：只动 `src/scripts/data/game-data.ts`。
- 修改玩法时，先从 `src/scripts/features/<功能>/game.ts` 找到规则和状态。绘制入口是 `view/renderer.ts`，场景装配入口是 `scene.ts`。
- 修改转场或结算时，请阅读[开发文档](docs/development.md#架构总览)。`runtime/scene-host.ts` 管理场景生命周期，`runtime/game-flow.ts` 选择下一站，`progression/` 管理跨场景规则。
- 新增界面时，`src/App.vue` 负责连接组件与操作，`ui/ui-panels.ts` 负责面板的关闭和继续，`stores/ui-projection.ts` 保存显示状态。需要从调试栏进入的页面还要更新 `ui/DebugNav.vue` 和 `runtime/game-flow.ts`。

## 许可证

本仓库代码采用 MIT 许可证（见 `LICENSE`）。《潜水员戴夫》（DAVE THE DIVER）的名称、玩法与视觉风格归其权利方所有；本项目是出于学习目的的非商业复刻，仓库内不包含原作截图、音频或美术原档二进制，仅保留文字研究文档（来源登记与逐图拆解）。请勿将本项目冒充原作官方发行版本。
