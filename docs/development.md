# dave-demo 开发文档

## 架构总览

`src/main.ts` 调用 `runtime/create-runtime.ts` 创建一次游戏。下文路径都以 `src/scripts/` 为起点。运行端拥有当前存档和当前场景，每个玩法实例拥有本次游玩的状态。画布和 Vue 界面读取这些状态，用户操作通过显式参数或回调返回玩法。

### 修改入口

| 需求 | 从哪里开始 | 职责 |
| --- | --- | --- |
| 修改某个玩法 | `features/<功能>/game.ts` | 创建本局状态，注入查询和规则，处理输入和时间推进 |
| 调整场景画面 | `features/<功能>/view/renderer.ts` | 组合画面层次，读取状态和查询，调用绘图接口 |
| 调整页面 | `ui/`、`stores/ui-projection.ts`、`src/App.vue` | 显示数据、管理交互和面板回调 |
| 新增场景 | `runtime/scenes.ts`、`runtime/create-runtime.ts` | 创建实例，登记暂停、界面同步和结束后的操作 |
| 修改跨场景流程 | `runtime/game-flow.ts` | 选择目的地，协调任务、结算与存档 |
| 修改跨场景规则 | `progression/` | 计算潜水与营业结算、任务进度、图鉴奖励和解锁条件 |
| 修改跨日生长 | `features/farm/day.ts` | 根据日期和存档推进鱼塘与农作物，返回当日变化 |
| 修改存档 | `platform/save.ts`、`data/default-state.ts`、`data/migrate.ts` | 读写浏览器存储、提供新档默认值并迁移原有版本 |
| 修改模型显示 | `runtime/display.ts`、`render3d/` | 创建绘制能力，管理帧缓存和模型资源 |

### 功能内部

`diving`、`hub`、`farm`、`village`、`minigames` 和 `restaurant` 使用相同的目录约定。`boat-night` 只有定时演出和跳过操作，所以保留单独的 `scene.ts`。共享的数学函数和类型放在 `support/`，地图和配置放在 `data/`，海岸等共用绘制函数放在 `drawing/`。

1. `contracts.ts` 定义玩法接口和局部数据类型。`model/session.ts` 每次创建独立状态，`model/queries.ts` 从当前状态和配置派生结果。碰撞和绘制共用的坐标也放在 `model/`。
2. `logic/` 对状态执行具体操作。需要同级能力时，`game.ts` 先构造提供方，再把需要的操作作为参数传给调用方。玩法可以直接在 Node 中启动和推进。
3. `scene.ts` 将玩法和渲染器组合成场景。`view/` 通过 `SceneView` 读取嵌套状态，渲染器自己持有绘制缓存和点击区域。重绘同一帧不能发奖、推进时钟或消耗随机数。
4. 功能之间没有直接导入。`progression/quests.ts` 根据配置和传入的存档接取任务、累计进度、发奖。潜水、据点和村庄共用这些规则，只有村庄处理本次访问的特效。跨场景共享的解锁条件放在 `progression/unlocks.ts`。

### 本局状态和存档

运行端持有玩家的进度。玩家启动潜水时，`progression/settlement.ts` 复制潜水会改动的库存、图鉴和统计等字段。餐厅在开业时复制当晚的食材和菜品份数。界面和浏览器调试入口 `Game.S` 可以看到当局剩余数量。

| 操作 | 何时写入进度 |
| --- | --- |
| 潜水上岸或死亡 | 结算渔获、还债和任务后，运行端一次写入。死亡时扣回当局渔获。 |
| 餐厅营业 | 打烊时冻结当晚的消耗与收入。运行端结算库存、评价、还债和利息后一次写入。 |
| 休息跨日 | 日期加一后调用 `advanceFarmDay`，由运行端保存一次。农场记录已推进的日期，重复调用不再生长。 |
| 菜单筹备、据点消费等即时操作 | 操作完成时按各自的规则保存。进入据点本身不写存档。 |
| 改变像素粒度 | 显示模块只写偏好键。旧档仍可从 `settings.pixelSize` 读取原有值。 |

潜水的移动、生物、命中、工具和探索在 `features/diving/game.ts` 中按帧依次执行。修改捕获入库时请检查 `logic/outcome.ts`，修改反馈时请检查 `logic/effects.ts`。潜水和餐厅每局从 `support/random.ts` 取得独立的玩法和特效随机序列。声音、震动和重绘不得影响当局结果。

小游戏在 `features/minigames/logic/plays/` 按玩法组织。每个玩法创建自己的状态，接收输入，按游戏时钟推进，并返回调试快照。`model/plays.ts` 定义每种状态及其可用操作，`game.ts` 选择玩法并转发输入，`logic/settlement.ts` 统一处理押注与奖励。渲染器根据状态里的 `control` 选择对应画面。延时操作要随本局时钟推进，以便暂停和重开能终止旧操作。

### 依赖检查

`make check` 运行 `tools/architecture_test.ts` 和类型检查。依赖检查解析 `src/` 下的 TypeScript 和 Vue 脚本，并沿本地导入追踪模型源。类型引用、再导出和使用字符串字面量的动态导入也参与环路检查。同级玩法可以导入类型，实际实现由上层注入。浏览器输入由运行端接收，进程内协作采用显式调用。功能代码需要声明具体类型，不能使用显式 `any`。玩法延时由本局时钟驱动，检查脚本会报告平台计时器和直接使用全局随机数的位置。

2026 年 12 月的整理把原先散在场景工厂中的输入、玩法、绘制和存档操作分开。旧存档的键和版本保持不变。浏览器调试名由 `createRuntime` 统一挂出，声明在 `runtime/globals.d.ts`。内部模块通过参数取得依赖，不从 `window` 查找其他功能。

## 关键设计决策

### 为什么画面曾经发糊（两个原因，都已修复）

1. **canvas 未适配高分屏**：画布物理像素曾固定 1280×720，Retina 屏上被 CSS
   拉伸放大，整幅画面都在插值。现在 `runtime/browser.ts` 的 `setupHiDPI()` 按
   `devicePixelRatio`（上限 2）放大物理像素并 `setTransform` 缩放回逻辑坐标，
   绘制代码仍用 1280×720 逻辑坐标，实际 rasterize 分辨率翻倍。
2. **SVG 固有尺寸偏小**：浏览器解码 SVG 图片时按固有尺寸（width/height）生成
   位图，多数 SVG 只有 viewBox 或尺寸小于绘制尺寸（Boss 最大画到 540px），
   等于先缩小再放大。（注：SVG 源文件与生成脚本已删除，本条仅存档。）当时 `scripts/gen-assets.ts ensureIntrinsicSize()` 在生成资源表时
   把每个 SVG 的固有尺寸提到 viewBox 的 8 倍（沙丁鱼 120×48、背景 5120×2880）。
   坐标系 v6 起统一为「1 viewBox 单位 = 1 像素格 = 1 厘米」，viewBox 数值就是像素格数，
   8 倍恰好复现旧「4 单位/格 viewBox × 2 倍」的固有尺寸，渲染分辨率与重构前一致。

### 为什么曾经用 data URI 打包 SVG（已废弃，仅存档）

游戏要支持 `file://` 直接打开。部分浏览器对 file:// 下 `<img src="相对路径">`
的加载策略不一致，data URI 让游戏成为完全自包含的静态目录。美术曾经全部是矢量
SVG（现已全量改走 3D 模型运行时渲染，SVG 源文件与资源表均已删除），用 percent-encoded 的 UTF-8 data URI（`data:image/svg+xml;utf8,%3Csvg...`）
编码，文件里能直接读到 `<svg>` 标记，不是位图也不是 base64 串。代价是
该资源表已随 SVG 源文件一并删除（原约 4.6MB），单文件产物因此从约 6.0MB 降到约 1.4MB。
注意编码必须完整转义（`#`、`%`、`<`、`>`、`"`、换行等），否则 URI 会被截断。

### 地图、演员与营业的维护入口

- src/scripts/data/hub.ts 保存入口、建筑比例和行走带。`features/hub/view/` 负责海面、岛屿、栈道和遮挡顺序。`features/hub/game.ts` 负责镜头与交互。数据层不引用场景。调整建筑位置后，地形测试会检查各入口的模型、间距和边界。
- src/scripts/data/reef.ts 保存地图尺度和全部礁台。移动碰撞、布景落点、鱼的水层约束与三维坡面共用这份数据。修改地形后运行 node tools/reef_test.ts，程序会从出生点搜索通道并验证每个台面、拍摄点、地标、拾取物和探索点。
- `features/diving/model/gardens.ts` 负责地标与植被的落点。`features/diving/view/reef-view.ts` 按世界高度采样水色并合成近景和后景。后景与实体地形分开建模，只有实体地形参与碰撞。同一横坐标可能有多层台面，拾取与绘制必须引用同一对坐标。
- `features/diving/view/reef-expedition.ts` 绘制海图。`model/expedition.ts` 判断探索进度，`model/session.ts` 保存当次潜水的探索记录。tools/scene_ui_test.ts 使用实际按键检查中央路线、四个探索点、重复到访、切换窗口及重新下潜。
- src/scripts/render3d/character-config.ts 登记人物、状态、动作和头像。场景只提供人物和姿态，明确指定状态时不得借用其他模型。上面的地形测试还会读取导出文件中的动作逐一核对。
- src/scripts/render3d/canvas-cache.ts 按最近使用顺序淘汰画布。渲染帧和像素处理临时画布分别按 RGBA 数据量限制在 128 MiB 和 64 MiB。浏览器实际占用还包括几何、纹理和驱动资源。
- src/scripts/data/restaurant-layout.ts 提供相机参数和座位中心。餐厅人物与点击区域用屏幕坐标，三维模型使用相同座位换算的世界坐标。修改席位后需导出日夜全景、营业层、吧台和餐具。tools/reef_test.ts 会检查三份场景里的实际凳子位置。
- 夜船和店内外景共用 `coast-light.ts`。营业层 `restaurant_veranda` 复用日夜全景的家具和动画，留出透明的外景区域。灯影和木牌由 `restaurant-light.ts` 叠加，茶席进度只在客人结账时推进。经营测试通过同一组订单逐桌对比上茶前后的小费。
- 据点、农场和村庄的布景入口分别为 `hub-view.ts`、`coast-farm.ts` 和 `village-water.ts`。视差只作用于远景。入口、交互范围和排序仍使用场景的世界坐标。静态海岬按画布缓存最近六种轮廓，镜头移动时只改变投影位置。
- MenuPanel.vue 只编辑当次草稿。create-runtime.ts 负责确认、持久化和跨场景清理。restaurant.ts 负责客人预留、开工扣料和当晚结算。RestaurantChrome.vue 读取轻量状态显示唯一的经营栏。相关浏览器验证见 tools/service_test.ts 和 tools/scene_ui_test.ts。

### 模型帧的生命周期与性能验证

模型、导出和预览的维护入口见[三维模型与游戏画面](../models/README.md)。`tools/render3d/studio.ts` 管理共享光照、色阶与正交取景。修改模型后运行 `node tools/render3d/loop_check.ts`，它会核对循环姿态、单件取景和运行时网格的法线与顶点色。修改共用形体后运行 `make pipeline`，确保预览中的单件、拼装场景与游戏使用同一版建模代码。

`render3d/model-source.ts` 负责创建模型并测量同一模型全部动作的联合包围盒。发行构建会把取景结果与静态标记附在内嵌规格上。开发服务器使用相同的测量函数，修改模型后无需手工同步取景数据。

主循环用 `Model3D.beginFrame()` 和 `finishFrame()` 标记一次绘制。WebGL 2 在连续采样时可以提前准备下一张图。角色优先提交，场景分散提交，预测最多占用 12 MiB 像素打包缓冲区。`pixel-readback.ts` 负责读回、颜色量化和释放。实际取图始终匹配模型、动作、尺寸、相位以及云层漂移时间。首次取图、跳帧和 WebGL 1 直接同步绘制。

模型帧发布后必须只读。像素缩放只复用上一次完整采样的同一张模型帧，局部裁切和外部画布会重新采样。切场景时，组合根清理待取的缓冲区、布景几何和缩放画布。暂停减速结束后，主循环保留画面，恢复或调整显示设置时再重绘。

`npm run build` 后可运行 `node tools/perf_test.ts`。对比版本时可用 `DAVE_FRAMES=300 node tools/perf_test.ts dist/dave-demo.html restaurant village` 指定文件和场景。每个场景输出一行 JSON。工具按同一随机种子和每秒 60 步推进，单独记录首帧，预热 36 帧后默认采样 150 帧。`work` 是主循环回调和微任务耗时，`interval` 还包含等待浏览器调度的时间。请在同一设备串行运行，比较慢帧和缓存占用。无头浏览器使用软件渲染，结果不能代表玩家设备的实际帧率。

### 为什么鱼行为只有三种原语

`swim`（巡游）/ `hover`（悬停）/ `dash`（巡游+近身冲刺）覆盖全部 19 种普通鱼，
新鱼种只在 DATA.fish 里加一行即可，不需要改玩法代码。Boss 是唯一例外，
它有独立的状态机（enter→roam→telegraph→charge/summon/slam）。

### 航季、经营和跨日结算

`data/voyages.ts` 定义航线、浮标、印章目标和建设项目。`data/market.ts` 负责时令菜、收购价和冰柜容量。新增普通食材时也要登记单鱼配方。进店时选定的菜谱顺序要保持到打烊，避免扣料改变数字键或客人订单。浮标的三维源在 `tools/render3d/model/survey-buoy.ts`，调查判定与绘制分别在潜水玩法的 `logic/survey.ts` 和 `view/survey.ts`。

`progression/voyage.ts` 在返港时记录调查与渔获，在打烊结算时发放印章、现金和鲛人币。`progression/harbour.ts` 为港口界面提供目标和库存，也处理出售、还款和建设。街道与港口菜单都通过 `runtime/game-flow.ts` 里的 `travel` 检查可用时段。读档和开店都不能重复推进日期。没有航季记录的旧档沿用十日挑战。

`progression/settlement.ts` 在返港时优先用潜水现金还债。营业额和小费合计后，七成按百円取整用于还款，上限是实际欠款，其余收入进入钱包。只有仍有欠款时才计息 5,000 円。十日挑战沿用现有初始债务与期限。鱼市、农场、委托和航季奖金直接进钱包，玩家可以主动还款。

`tools/voyage-player.ts` 只通过玩法快照、鼠标、按键和正常离场入口运行。运行 `node tools/voyage_test.ts` 可从新档验证整个航季。`VOYAGE_SEED` 选择随机种子，`VOYAGE_LOG=1` 逐日记录数据，`VOYAGE_RELAXED=1` 放慢餐厅响应并按绿色区间判定，`VOYAGE_PROJECTS=1` 会在现金足够时建设港口。时间只计潜水和营业的模拟时钟。该路线尽量调查、捕鱼和服务至售罄，抢先打烊会缩短流程。浏览器验收 `make playthrough` 通过发布文件的菜单推进日期，重载存档并核对结局，玩法按固定时间步加速。

### 深海黑暗机制

深度超过 480m 后叠加径向渐变遮罩，光圈半径随 light 升级变大
（150→430px）。这是「升级手电才能下更深」的成长钩子，也让深海稀有鱼
（单价 1800~8000）有获取门槛。

### 海藻场组件拆分（2026-12-11）

海藻场原先有三层简陋：三维作物只有 `fin()` 扁锥拼叶、没有弯曲与中肋；
海藻田只有深色方框加三道横线的色块图；潜水背景海草只有三片扁锥。
现在拆成独立组件，各自可独立设计与重生成：

- 三维作物：`tools/render3d/model/crops/` 下 `shared.ts`（参数化弯曲叶片
  `frondBlade`、固着根、确定性随机）加 `kelp.ts`（海带宽带波浪叶）、
  `kelp2.ts`（昆布厚叶高频浪）、`seagrape.ts`（海葡萄气囊泡果串）、
  `coral.ts`（海珊瑚三级两叉分枝）；`scene.ts` 的 `buildCrop` 只做派发。
- 场景海草：`crops/seagrass.ts` 的 `buildSeagrassClump`（五片弯曲叶扇开），
  组名 `kelpN` 与 `poseAnim` 摆动口径不变。
- `features/farm/view/farm-crops.ts` 绘制土床、插牌、进度条和作物。`view/ponds.ts` 按场景时间推算成熟光点，所以重画同一帧不会额外生成粒子。

改任一组件后重跑 `node tools/render3d/render.ts --only crop_kelp,crop_kelp2,crop_seagrape,crop_coral,bg_shallow,bg_mid,bg_deep,bg_seafloor`
刷新 GLB，并由 `node tools/render3d/loop_check.ts` 校验首尾无缝与可动节点。

### 农场九组件独立拆分（2026-12-11）

农场里用户点名的四项已经各自成为一份独立模型，不再埋在整屏背景
建造器或道具合集里：远山位于 `tools/render3d/model/farm-parts/hills.ts`，
栅栏位于 `fence.ts`，草坪与路面位于 `ground.ts`，入口木牌位于 `sign.ts`。
同日续拆后，泵站、杂物堆和灯柱也从原道具合集拆出，水箱与土床一起移入
同一目录，所以九个农场组件现在都在 `farm-parts/` 下各成一文件：`tank.ts`、
`bed.ts`、`pump.ts`、`crates.ts`、`lamp.ts`、`hills.ts`、`fence.ts`、
`ground.ts` 与 `sign.ts`。旧的 `farm-props.ts`、`farm-tank.ts` 与
`farm-bed.ts` 已经删除。`farm-parts.ts` 只负责按 subtype 分发，
`farm-backdrop.ts` 只保留天空、云、鸟和树木，并按原坐标组装三个带状
组件。全景条目仍保留为鱼场和海藻田的整屏版本，但
`features/farm/view/backdrop.ts` 的世界绘制优先平铺三个独立带状键，并保留
原有画布剪影作为 WebGL 或模型不可用时的回退。

路面按鱼场和海藻田各登记一份，键名是 `scene:farm_ground` 与
`scene:farm_ground_kelp`，只有草带颜色不同。三个带状模型的原点都在带底
中点，组装进全景时远山下移 0.25、栅栏下移 0.04、路面下移 3.05。远山在
世界里按 0.6 倍视差平铺，栅栏按 0.2 倍视差平铺，路面按 2400px 或 2500px
的世界宽度平铺。路牌仍由 `farm.ts` 叠加“养鱼场”或“海藻田”文字，因为
模式文字不能烘焙进 GLB，牌面中心保持空白。三块牌（路牌、水箱名牌和
土床名牌）的文字落点不再由场景层手写分数计算：建模文件导出模型坐标
锚点（`signBoard`、`tankNameplate`、`tankGlass`、`bedNameplate` 与
`bedSoil`），清单生成时把锚点写入 `src/model-specs.json` 的 `anchors`，
运行时由 `Model3D.anchorPx` 按与取帧完全相同的包围盒取景换算到画布
像素。场景层只能消费换算后的像素坐标，因为取景会留 1.12 倍边距，任何
把模型坐标分数直接乘画布尺寸的写法都会让文字系统性偏离牌面中心。

改任意农场组件时，先生成对应清单条目，再同步模型规格并运行循环检查。
九件组件连同两份全景的完整重生成命令是：

```bash
node tools/render3d/render.ts --only farm_tank_shallow,farm_tank_mid,farm_tank_deep,farm_bed,farm_hills,farm_fence,farm_ground,farm_ground_kelp,farm_sign,farm_pump,farm_crates,farm_lamp,farm_backdrop_fish,farm_backdrop_kelp
node scripts/gen-model-specs.ts --force
node tools/render3d/loop_check.ts
```

## 状态机与回调约定

`runtime/create-runtime.ts` 只登记一次场景清单。`runtime/scene-host.ts` 按当前场景推进游戏、绘制并同步界面。场景完成后，运行端先结束模型帧，再执行清单里的完成回调。这样上一帧的模型读回工作可以在释放资源之前完成。

正式流程、调试跳转和自动启动都通过 `scene-host.ts` 的 `enter` 进入玩法，通过 `show` 显示静态页面。宿主先释放持续输入、停止旧场景，换场时释放模型资源，随后清除局部界面并复位暂停状态。新场景启动后，同一访问实例接收输入、更新和绘制。帧末回调只可完成这次访问一次，重启同名场景也会使旧回调失效。

`runtime/debug-scenes.ts` 为浏览器脚本保留直接启动场景的入口。使用独立测试存档时，宿主仍驱动输入和绘制，但跳过玩家的结算回调。暂停菜单的「回据点」经过 `leaveFromPause`，已经开业的餐厅会先打烊，调试跳转则直接丢弃未结算的本局状态。

`ui/ui-panels.ts` 将普通关闭和明确继续分开，调用继续回调前先清除旧回调。`ui/ui-facade.ts` 的 `clearSceneScopedUi` 清理面板、对话框、仪表、餐厅界面和短时反馈。`ui/effects.ts` 负责取消计时器，转场黑场可以跨过清理过程。完整存档写入界面投影时用 `markRaw` 保留原对象，界面只提交用户操作。

据点的商店交易由 `features/hub/logic/transactions.ts` 同步处理一次。离开据点时，流程只读取目的地。图鉴通过 `progression/codex.ts` 记录已领取的分区。餐厅把还款前的债务和计息后的余额交给结算面板，面板只做数字动画。

## 输入路由

`runtime/browser.ts` 绑定窗口和画布的输入。再次启动时，运行端用 `AbortController` 移除旧监听，并停止旧帧循环。对话框先处理确认键，已经处理的按键不会再触发玩法。场景通过 `support/input.ts` 取得按键或滚轮数据。暂停或打开面板后仍需转交松键操作，窗口失焦和离场会释放持续按键。

## 验收工具

| 工具 | 验证什么 |
| --- | --- |
| `npm run check:architecture` | 检查依赖方向、环路和进程内事件分发 |
| `node tools/gameplay_test.ts` | 检查六个玩法的独立运行、任务与生长、重绘一致性和转场回调 |
| `node tools/lifecycle_test.ts` | 用浏览器验证暂停退出、调试跳转、设置、读档、输入和跨日保存 |
| `node tools/smoke.ts` | 数据完整性、潜水逻辑帧推进与存档往返（纯 Node，不开浏览器） |
| `node tools/flow_test.ts` | 完整游玩路径：标题 → Hub → 潜水 → 结算 → 寿司店 → 打烊 → 商店 |
| `node tools/systems_test.ts` | 从 Hub 逐个进入养鱼场/海藻农场/鲛人村/迷你游戏，确认状态机切换正确 |
| `node tools/panels_test.ts` | 五个面板画得出内容，且武器研发与强化的按钮真的改存档 |
| `node tools/scene_ui_test.ts` | 场景切换关上一场景 UI：餐厅外壳/菜单在切潜水后消失、结算面板建立与消失、潜水 HUD 退场 |
| `node tools/tools_test.ts` | 无人机解锁、拍照入册、旧潜艇工具停用、多阶段首领和残缺存档处理 |
| `node tools/single_test.ts` | 单文件版能独立跑起来（先 `npm run build`） |
| `node tools/shots_test.ts` | 纯截图留证：17 个画面截图到 `tools/shots/`（不进验收档）；套件截图默认关闭，`DAVE_SHOTS=1` 顺带落盘 |
| `node tools/perf_test.ts` | 单独测量五个场景的首帧、稳态耗时、读回量和缓存预算，同时检查暂停与恢复 |
| `node tools/run.ts` | 套件并发运行器（`make test` / `make test-full` 的调度层，每套件硬超时） |
| `node tools/cdp.ts` | CDP 共享启动层：spawn、端口等待、WebSocket、求值与清理的唯一实现 |
| `node tools/reef_test.ts` | 检查可达水域、建筑间距、日夜场景席位和角色动作 |
| `node tools/service_test.ts` | 空冰柜开局收集食材并开店，另测多菜订单、扣料和打烊 |
| `node tools/preview_test.ts` | 检查预览筛选、方向键和自动导演 |
| `node tools/render3d/loop_check.ts` | 检查模型的循环动画与接缝 |

浏览器验收脚本使用本机的 Chromium 无头浏览器。`make test` 运行十三个快套件，`make test-full` 还会运行模型预览、跨日游玩和结局测试。每个套件的默认超时为 240 秒。

## 踩过的坑（改这块代码前先看）

这些都是真实发生过的静默故障，共同特点是「文件写得出来、语法也过、截图看着正常」，
只有专门断言才能发现。

**美术产物画成空文件，或造型糊成一团。** 早期用脚本生成美术时出过两类事故：
一是生成脚本的画布与输出比对逻辑对不上，把图标全写成只有注释的空 SVG；
二是角色脸宽太窄，五官挤在一起渲染出来糊成一团深色，读不出眼鼻嘴。
现在美术全部改为手写 `<rect>` 方块（见 `docs/spec/HANDWRITTEN_ART.md`），
每个文件落盘前必须跑 `node tools/render_check.ts`：它既查结构（XML、禁用元素、
越界、色数、体积），又用 headless 渲染数不透明像素，空图（<1%）直接报错，
所以「写得出来但画出来是空的/糊的」这类静默故障现在会被自查拦下。改美术就是直接改
`src/assets/` 下的 SVG 再 `npm run build`，没有生成脚本这一层。

**单文件版少了四个模块。** 旧的 `build_single.py` 自己维护了一份 JS 清单，新增
farm/village/minigames/ui2 时没同步，产出的单文件版打开是空白页，而开发版
那边一直正常，所以 flow_test 完全发现不了。现在清单从 `src/index.html` 的
`src/main.ts` 静态导入，两边不可能再对不上，并有 `single_test.ts` 兜底。

**codex 数字值归一时的引用错位。** v1 存档里 `S.codex[id]` 是数字，v2 要归一成
`{count, bestStars}`。写法上「先赋新对象、再重新读回引用」看着没问题，但只要走过
归一分支，读回的还是替换前的引用，下一行 `.count` 就抛 TypeError 打断整帧。
现在统一成「先判类型再建对象，然后把对象写回 S」。

**配置写了没人读。** Boss 表里 `phases: 3` 早就写好，但 `damageBoss()` 只看
`hp <= 0` 就直接判死，三阶段巨奇虾一阶段就没了。加系统时要顺带确认消费端真的读了。

**面板按钮没有落地逻辑。** 武器库面板画了「研发」「强化」按钮并回调
`settle(id, action)`，但 `openWeapons()` 只处理了装备，另两个按钮点下去什么也不发生。
另外 `knife`/`harpoon` 在 `weaponResearch` 里没有配方，研发按钮永远点不动。

## 已知边界与后续方向

- demo 不做多人、不做音频素材（音效走 WebAudio 合成）、不做移动端触控（键盘+鼠标为基准）。
- 餐厅目前 3 种顾客形象轮换；扩顾客只需在 DATA.customers 加条目。
- 餐厅餐品展示倾斜在配置表里逐菜登记（`DATA.recipes[].tiltDeg` 前倾角、`spinDeg` 平面微旋），
  只有餐厅的 `drawSushiIcon` 读取，其他场景引用配方表时忽略；改角度只改表，不要在场景里另写常量。
  顶部已完成计数小图标不是餐品展示面，保持正向，不要误加倾斜。
- `data/restaurant-layout.ts` 定义餐厅相机和座位坐标。模型清单和 `features/restaurant/model/config.ts` 从这里读取参数。验收点击位置请读 `debugState.bubbleY` 和 `dirtyPlateY`。
- `features/diving/model/config.ts` 定义首领和尺寸。`progression/settlement.ts` 的 `nextBossDue` 按剧情和天数决定下一次遭遇。
- `data/migrate.ts` 的 `migrate` 为旧存档补齐字段。只有发生不兼容变更时才需要更新版本，并验证旧档可以继续。
- 相机初始可用，无人机由 `progression/unlocks.ts` 按任务配置判断。潜水工具的操作在 `features/diving/logic/gear.ts`。此前的潜艇工具已经移除。
