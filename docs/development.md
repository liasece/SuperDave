# dave-demo 开发文档

## 架构总览

游戏是「数据驱动 + 状态机主控 + 玩法模块自治」的四层结构：

```
┌───────────────────────────────────────────────────────────────┐
│ runtime/create-runtime.ts  状态机 + 主循环（唯一组合根）          │
│   boot→title→hub→[dive|farm|village|minigame]→                 │
│   results→restaurant→night→ending                              │
│   hub 是扩展后的中枢：jump/goHub 是统一跳转入口                 │
├───────────────────────────────────────────────────────────────┤
│ 玩法场景（工厂自治，消费 SceneDeps，只暴露 start/update/render）  │
│   scenes/diving.ts  scenes/restaurant.ts  scenes/farm.ts        │
│   scenes/farm-crops.ts（海藻田纯绘制组件）                        │
│   scenes/village.ts scenes/minigames.ts  scenes/hubscene.ts     │
├───────────────────────────────────────────────────────────────┤
│ UI 层（Vue DOM 覆盖层）App.vue + ui/* 组件，只读 stores 投影      │
│   样式只用 styles/style.css 里已有的 class                        │
├───────────────────────────────────────────────────────────────┤
│ 数据与设施 data/game-data.ts · data/save.ts · data/sfx.ts         │
│ model-specs.json（模型规格表，scripts/gen-model-specs.ts 生成）│
└───────────────────────────────────────────────────────────────┘
```

玩法层通过组合根注入的 `SceneDeps` 通信（data/save/sfx/actors/assets/ui/model/getState），
不 import Vue，也不读全局。`window.DATA`、`Save`、`SFX`、`Assets`、`Diving`、
`Restaurant`、`Farm`、`Village`、`Minigames`、`HubScene`、`UI`、`UI2`、`Game`
只是组合根登记的兼容名（A1–A16），供测试与历史代码断言使用。任何一层都可以单独替换
（例如换一套美术只需重跑 `npm run build`）。

## 关键设计决策

### 为什么画面曾经发糊（两个原因，都已修复）

1. **canvas 未适配高分屏**：画布物理像素曾固定 1280×720，Retina 屏上被 CSS
   拉伸放大，整幅画面都在插值。现在 `main.js setupHiDPI()` 按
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

### 为什么深度是连续映射而不是分层关卡

`depth = (y - SURFACE_Y) / PX_PER_M` 把 2400px 世界高度线性映射到 0~950m，
三个海域只是「深度带 + 鱼种表 + 背景贴图」的区别。玩家从浅游到深是连续
体验，背景在海域边界 60m 内交叉淡化，没有切关的突兀感。

### 为什么鱼行为只有三种原语

`swim`（巡游）/ `hover`（悬停）/ `dash`（巡游+近身冲刺）覆盖全部 19 种普通鱼，
新鱼种只在 DATA.fish 里加一行即可，不需要改玩法代码。Boss 是唯一例外，
它有独立的状态机（enter→roam→telegraph→charge/summon/slam）。

### 经济模型为什么是「70% 自动还债」

玩家每天的可支配现金 = 夜晚营业额+小费的 30%（零花钱，买装备）+ 农场收获现金。
潜水现金（Boss 赏金/宝箱）在上岸结算时直接冲债务，还清债务后的余款才进零花钱；
70% 自动还债保证「认真玩就一定在还债」，同时保留零花钱的
决策空间（买鱼叉还是买手电）。利息 5,000/天保证偷懒会输。
（2026-12-10 阶段 0 校准：配方价翻倍至 800/1400/2400/6000、客流间隔加密、潜水现金改直接还债，
三项一起使 10 天 50 万债务在算术上可赢；口径见 data.js 配方注释与状态报告断点 5。）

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
- 画布海藻田：`src/scripts/scenes/farm-crops.ts`（土床/插牌/进度条与
  作物画布兜底形态），`farm.ts` 只注入存档推导状态与 `fx` 光点回调。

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
`src/scripts/scenes/farm.ts` 的世界绘制优先平铺三个独立带状键，并保留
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

- `UI.dialog(lines, cb)`、`UI.showResults(data, cb)`、`UI.showNight(data, cb)`、
  `UI.showEnding(win, data, cb)`、`UI.showTitle(cb)` 全部是「展示 → 用户操作 → cb」
  模式，组合根在回调里推进状态机；这是唯一允许的 UI→逻辑反向调用。
- 图鉴面板 `showCodex` 没有关闭回调，关闭状态通过 `ui-projection` 投影表达，
  组合根读取投影后回到日终菜单，不再用 DOM 轮询探测。
- 玩法模块用 `finished` 标志通知结束，组合根每帧读取 `Diving.finished` /
  `Restaurant.finished` 并在同一帧完成状态切换，避免玩法反向依赖状态机。
- 全部场景切换只许经组合根的 `transitionTo(next, debugId)`：它依次停掉上一
  场景、调用 `ui-facade` 的 `clearSceneScopedUi()` 清除全部场景作用域界面
  （面板、双 HUD、对话框、餐厅外壳、捕获卡、横幅、奖励飞入与反馈）、清除
  暂停、落新状态并同步调试栏；目的地界面一律在转场返回后显式建立
  （`syncRestaurantChrome`、`show*` 面板或每帧喂数）。禁止在转场点手写
  `state =` 或逐项 hide，因为以前每处手写一份关闭清单，漏一份就有一层 UI
  穿过切换残留到新场景（例如餐厅营业外壳漂进潜水画面）。新增场景级界面
  状态时必须同步登记进 `clearSceneScopedUi`；`toast` 与 `sceneFade` 是跨
  场景通道，故意不在清理范围内。调试跳转与 autostart 同样走 `transitionTo`，
  不再保留单独的清屏旁路；守卫在转场前失败时（例如无人机未解锁）当前场景
  保持不动。回归验收是 `tools/scene_ui_test.ts`（套件名 `sceneui`）。

## 输入路由

- 潜水期间 `scenes/diving.ts` 工厂通过 `bindListeners/unbindListeners` 管理 window/canvas 监听，结束时统一解绑，避免和其他界面抢输入。
- 餐厅与 UI 的输入由组合根全局监听转发（Restaurant.onKey / onClick）。
- 对话框的「点击继续」由 `DialogBox.vue` 处理（点击与空格键都走同一个推进回调）。

## 验收工具

| 工具 | 验证什么 |
| --- | --- |
| `node tools/smoke.ts` | 数据完整性、潜水逻辑帧推进与存档往返（纯 Node，不开浏览器） |
| `node tools/flow_test.ts` | 完整游玩路径：标题 → Hub → 潜水 → 结算 → 寿司店 → 打烊 → 商店 |
| `node tools/systems_test.ts` | 从 Hub 逐个进入养鱼场/海藻农场/鲛人村/迷你游戏，确认状态机切换正确 |
| `node tools/panels_test.ts` | 五个面板画得出内容，且武器研发与强化的按钮真的改存档 |
| `node tools/scene_ui_test.ts` | 场景切换关上一场景 UI：餐厅外壳/菜单在切潜水后消失、结算面板建立与消失、潜水 HUD 退场 |
| `node tools/tools_test.ts` | 无人机/拍照/潜艇的解锁门槛与切换、多阶段 Boss 的阶段推进、残缺存档不崩 |
| `node tools/single_test.ts` | 单文件版能独立跑起来（先 `npm run build`） |
| `node tools/shots_test.ts` | 纯截图留证：17 个画面截图到 `tools/shots/`（不进验收档）；套件截图默认关闭，`DAVE_SHOTS=1` 顺带落盘 |
| `node tools/run.ts` | 套件并发运行器（`make test` / `make test-full` 的调度层，每套件硬超时） |
| `node tools/cdp.ts` | CDP 共享启动层：spawn、端口等待、WebSocket、求值与清理的唯一实现 |
| `node tools/render_check.ts <文件...>` | 手写 SVG 自查：结构校验（XML、禁元素、越界、色数、体积）+ headless 渲染（不透明像素 <1% 判空图）。`--dir`/`--cat` 批量，`--no-render` 只查结构 |
| `node tools/contact_sheet.ts <类别>` | 把一个类别的 SVG 渲染成拼图，肉眼批量检查造型 |

CDP 脚本与 render_check 的渲染都需要 Playwright 自带的 headless shell。验收分两档：`make test` 是快档（8 套件并发），`make test-full` 是全量档（再加 flow 与 endings，每套件 240 秒超时）。`render_check` 按「内容哈希 + 缩放 + shell 路径」缓存渲染结论。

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
- Boss 有四种（巨镰帝王蟹 / 巨齿鲨 / 三阶段巨奇虾 / 限定大白鲨）。加 Boss 要在
  `diving.js` 的 BOSSES 表与 `BOSS_SIZE` 各加一条，`data.js` 的 DATA.bosses 同步，
  再到 `main.js` 的 Boss 排程里给出触发天数。`phases` 大于 1 即多阶段，
  每阶段独立血条并提速，切换时有 1.1 秒硬直。
- 存档从 v1 升到 v2 时由 `main.js` 的 `migrate()` 补字段，不丢档；
  再改结构就递增 `Save.KEY` 的版本号并同步扩展 `migrate()`，
  只有确实不兼容时才作废旧档。
- 无人机、拍照、潜艇三个工具都挂在潜水场景里，用 F / C / T 切换。
  解锁条件分散在三处：无人机看村庄任务 `q2`，相机永久可用，潜艇看 `upgrades.sub`。
  加第四个工具要同时改 `TOOL_KEYS`、`toolUnlocked()`、`updateTools()` 和 HUD 工具条。