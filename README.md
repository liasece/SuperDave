# dave-demo — 潜水员戴夫 HTML 游戏 Demo

《潜水员戴夫》玩法的纯前端复刻：白天潜水捕鱼，夜晚开寿司店还债。
纯静态实现（Vue DOM 覆盖层 + Canvas 2D 场景 + Three.js 运行时直渲染模型帧），无网络请求；首次游玩前需运行一次 `npm run build` 生成单文件产物。本仓库是《潜水员戴夫》玩法的非商业复刻学习项目，与原作权利方无关；美术与玩法为程序化复刻，仓库内的原作研究文档只登记来源与文字拆解，不包含原作截图原图。
源码在 `src/`，一条命令编译出可双击游玩的单文件 HTML 到 `dist/`。

**游玩**：`npm run build` 生成 `dist/dave-demo.html`，双击即玩（CSS/JS/全部美术都内嵌，不需要任何外部资源）。
**开发调试**：`npm run dev` 起 Vite 开发服务器（热更新，单文件产物仍由 `npm run build` 生成）。

## 玩法循环

```
标题 → Hub 据点（17 项导航，按天阶段开放）
     ├─ 白天潜水（限时下潜：氧气/生命/武器/载重/冰柜；捕获分 1~3 星）
     │    └─ 可选 Boss 战（巨镰帝王蟹 / 巨齿鲨 / 巨奇虾 / 大白鲨）
     ├─ 养鱼场（鱼卵孵化 → 成鱼 → 繁殖，成鱼可卖钱或送进冰柜当食材）
     ├─ 海藻农场（种植，跨天成熟，一键收获）
     ├─ 鲛人村（NPC 好感度、村庄任务、铁匠与游戏厅）
     ├─ 迷你游戏（7 个小游戏，各自记最高分）
     ├─ 武器库 / 护符 / 材料 / 任务（研发、装配、强化）
     └─ 夜晚寿司店（90 秒经营：顾客点单、火候判定、小费）
          → 打烊结算（夜晚收入 70% 自动还债、30% 留作零花钱；潜水现金即 Boss 赏金/宝箱在上岸结算时直接冲债务；有债计息 5,000/天）
          → 日终菜单（商店升级 / 图鉴 / 睡觉）→ 下一天
     还清 500,000 円债务胜利；第 10 天未还清失败
```

时间挂钩的玩法（农场成熟、养鱼场孵化、天数推进）在 Hub 与日终有快速跳转按钮，
不用空等到第二天。

## 目录结构

```
vite.config.ts        Vite + Vue 单文件构建（唯一构建入口，产物 dist/dave-demo.html）
index.html            Vite 根入口模板（#game-root + #game-canvas + #ui-layer）
src/                  全部源码（手改这里）
  main.ts             唯一入口，只调用 createRuntime()
  App.vue             Vue 根组件（面板显隐由 ui-projection 投影驱动）
  styles/style.css    全部界面样式
  scripts/data/       数据层：game-data.ts（鱼种/海域/配方/顾客/升级/武器/护符/任务/对话文案）、save.ts（S v2 存档）、sfx.ts（WebAudio 合成音效）
  scripts/scenes/     六个玩法场景工厂（diving/restaurant/farm/village/minigames/hubscene）
  scripts/render3d/    Three.js 运行时直渲染（model3d/actors/model-registry）
  scripts/ui/         Vue 面板组件与 UI 门面（ui-facade/ui-dialog/ui-panels）
  scripts/stores/     UI 投影层（ui-projection，唯一响应式状态源）
  scripts/support/    契约类型、兼容全局登记、场景依赖端口
  scripts/runtime/    组合根 create-runtime.ts（状态机、主循环、经济结算、兼容全局）
  assets/             （已移除：全部美术改走根目录 models/ 的 3D 模型，运行时直渲染模型帧)
dist/                 产物（Vite 生成，勿手改）
  dave-demo.html      单文件版，双击即玩
tools/                美术自查与验收脚本（全部 TypeScript，见下两节）
preview/              开发期资源预览页（不进构建产物）：全部美术 + 运行时截图 + 3D 模型查看器，见 preview/README.md
docs/                 产品/开发/运维文档、HTML 设计稿、资源报告
  spec/               ASSETS.md（美术规范）、GAME_SPEC.md（已废弃的 v1 快照，仅作历史参考）、FULL_SPEC.md（v2 全功能契约，唯一接口契约）
```

## 资源预览

`preview/` 是开发期用的静态预览页，不进 `dist/` 产物。总览页按清单计数展示模型与截图（资源清单恒为空，因为美术已全量走模型帧），另有鱼类图鉴、角色对照、场景全幅、日夜对比、UI 图标真实尺寸、运行时截图画廊，
以及一个 Three.js 的 3D 模型查看器（拖入 `.glb/.gltf/.obj` 即可看、播动画并渲染导出图片与序列帧；模型源文件单独放在根目录 `models/`，后续美术图片与动作序列帧都由这些模型渲染得到，见 `models/README.md`）。
因为预览直接读取根目录 `models/` 模型与 `tools/shots/` 截图，改图刷新就能看到效果；新增文件后运行
`node tools/preview_manifest.ts`（或 `make preview`）刷新清单，用 `make preview-serve`
在 `http://localhost:8000/preview/` 打开。细节见 `preview/README.md`。

## 验收

| 命令 | 验什么 |
| --- | --- |
| `npm run build` | 编译出 dist/dave-demo.html（后续 CDP 脚本都测这个产物） |
| `node tools/smoke.ts` | 数据完整性、潜水逻辑帧与存档往返（纯 Node，不开浏览器） |
| `node tools/flow_test.ts` | 完整游玩路径：标题 → Hub → 潜水 → 结算 → 寿司店 → 打烊 → 商店 |
| `node tools/systems_test.ts` | 从 Hub 逐个进入养鱼场/海藻农场/鲛人村/迷你游戏，确认状态机切换正确 |
| `node tools/tools_test.ts` | 潜水里的无人机/拍照/潜艇与多阶段 Boss：解锁门槛、切换、拍照入册、阶段推进、首次击杀 Boss 的掉落结算 |
| `node tools/minigames_test.ts` | 迷你游戏定向回归：跑酷起跳、宠物喂食计分、卡片配对押注与 2 倍赔付 |
| `node tools/endings_test.ts` | 胜利与失败结局、四只 Boss 的排程路由、v1 存档经「继续游戏」的逐字段迁移 |
| `node tools/systems_settle_test.ts` | 农场跨天孵化繁殖与收获结算、村庄五任务奖励与解锁、音效静音与启用分支 |
| `node tools/panels_test.ts` | 打开武器库/护符/材料/任务/图鉴面板，确认画得出内容 |
| `node tools/single_test.ts` | 单文件版 dist/dave-demo.html 能独立跑起来（模块齐全、Hub 画得出来） |
| `node tools/shots_test.ts` | 纯截图留证（不进验收档）：17 个画面截图到 `tools/shots/`；或验收时带 `DAVE_SHOTS=1` 让套件顺带落盘 |

日常用 `make test`（快档：7 个快套件并发）；发版前用 `make test-full`（再加完整流程与结局迁移两套件，每套件 240 秒硬超时）。套件通过 `node tools/run.ts` 并发调度，截图默认关闭。`tools/cdp.ts` 是全部 CDP 套件共享的唯一启动层（端口、WebSocket、求值、清理），套件文件只写断言。`render_check` 的渲染结论按内容哈希缓存。

CDP 脚本需要 Playwright 的 chromium headless shell；安装方法：`npx playwright@1.63.0 install chromium`（钉住 Playwright 1.63.0 对应的 Chromium revision 1243，写入 `~/Library/Caches/ms-playwright/`，脚本会自动发现最高版本号）。依赖声明与版本钉子登记在仓库根的 `package.json`，升级 Playwright 时须同步改该文件与本节。也可以设置环境变量 `DAVE_SHELL=/path/to/chrome-headless-shell` 显式指定。shell 路径的解析逻辑只存在 `tools/shell.ts` 一处，不再在各脚本里硬编码。本节是全仓唯一的验收口径来源，其余文档（FULL_SPEC §7、development、operations）只指向这里、不再复述清单。

## 开发约定速览

- 改美术模型：改 `tools/render3d/model/` 下的程序化建模源，然后跑 `npm run render3d` 重新导出 `models/` 下的 GLB，再 `npm run build` 重新编译。全部美术只走模型帧，取不到帧时落占位，不再有位图回退源；建模约束见 `docs/spec/HANDWRITTEN_ART.md` 与 `docs/CustomDesign/3d-pipeline-plan.md`。
- 改数值/文案：只动 `src/scripts/data/game-data.ts`。
- 改玩法逻辑：`src/scripts/scenes/diving.ts` / `restaurant.ts` / `farm.ts` / `village.ts` /
  `minigames.ts` / `hubscene.ts`，接口契约见 `docs/spec/FULL_SPEC.md`。
- 新增面板：在 `src/scripts/ui/` 写 Vue 组件并登记到 `ui-panels.ts` 与 `ui-facade.ts`，
  再在 `create-runtime.ts` 的调试导航里加入口，这样验收脚本才能走真实路径打开它，
  Vite 也会自动把它打进产物。

## 许可证

本仓库代码采用 MIT 许可证（见 `LICENSE`）。《潜水员戴夫》（DAVE THE DIVER）的名称、玩法与视觉风格归其权利方所有；本项目是出于学习目的的非商业复刻，仓库内不包含原作截图、音频或美术原档二进制，仅保留文字研究文档（来源登记与逐图拆解）。请勿将本项目冒充原作官方发行版本。
