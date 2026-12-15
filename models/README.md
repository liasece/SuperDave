# 三维模型与游戏画面

本目录保存开发预览用的二进制 glTF 文件（.glb）。程序化建模源在 `tools/render3d/model/`，聚合入口是 `tools/render3d/models.ts`。游戏将这些 TypeScript 构建器、规格和 Three.js 一起打包，所以玩家打开 `dist/dave-demo.html` 时不需要下载模型或图片。

## 从模型到画面

`tools/render3d/render.ts` 的 `MANIFEST` 和 `specFor` 定义模型、画幅、动作和文字锚点。两个入口使用同一份规格。

- 游戏构建时，`scripts/gen-model-specs.ts` 生成 `src/model-specs.json`。构建工具把取景结果写入内嵌规格。运行时由 `src/scripts/render3d/model-source.ts` 实例化模型，`model3d.ts` 根据相位渲染并缓存模型帧。
- 离线导出时，`tools/render3d/render-page.ts` 在浏览器中生成模型和动画片段，并检查渲染结果。查看器从文件读取网格和动画。查看器导出的图片仅供比图，手工替换这里的文件不会改变游戏里的模型。

2026 年 12 月 12 日的清单包含 222 件模型，维护时请以当前清单为准。

| 导出目录 | 数量 | 建模入口 |
| --- | ---: | --- |
| `chars/` | 19 | `character.ts` 统一脸型、服装和体态，`person.ts`、`casual.ts`、`diver.ts`、`walk.ts`、`back.ts` 负责姿态和装束 |
| `fish/` | 29 | `fish.ts` 构建鱼身、鳍和体表纹样，`ceph.ts` 构建头足类、甲壳类、水母、海马和奇虾 |
| `scene/` | 133 | `scene.ts` 负责船和海底全景，各场景独立构件见下文 |
| `ui/` | 41 | `props.ts`、`sushi.ts` 和 `scene.ts` 分别提供道具、寿司和作物 |

## 场景拼装

- 据点与村庄由 `hub-parts.ts`、`village-parts.ts` 分发。建筑的门窗、檐口和花箱等构件在 `craft.ts`，弧面瓦和屋檐标志在 `tiles.ts`。各自的建筑文件决定配置和尺寸。招牌文字由场景按 `anchors.sign` 投影到画面。
- 餐厅在 `restaurant.ts` 组装 23 件独立构件。日景、夜景和透明营业层共用家具与座位坐标。游戏在营业层后面绘制海湾，`features/restaurant/view/restaurant-light.ts` 叠加灯影。改动座位时要核对 `src/scripts/data/restaurant-layout.ts` 中的交互落点。
- 农场由 `farm-parts.ts` 和 `farm-parts/` 组装。鱼缸玻璃、土层和各类名牌的锚点来自对应构件，场景根据取景结果换算到屏幕。远山、栅栏和路面共用 `FARM_TILE_W`。场景按 `anchors.tile` 指定的宽度平铺，避免把单件预览的透明边距留在地面上。
- 潜水组件由 `tools/render3d/model/reef-parts.ts` 分发。基础生物、岩石和地标分别放在 `corals.ts`、`algae.ts`、`rocks.ts` 和 `landmarks.ts`。地标与植被的摆放由 `src/scripts/features/diving/model/gardens.ts` 负责。
- `reef-shelf.ts` 建造五种可接触的岩层。它们的砂盖与岩身分段投影，薄桥和高柱共用一致的台面高度。`reef-ridge.ts` 提供三组独立的后景石台。`reef-bloom.ts` 建造分枝珊瑚、海草和附着岩壁的片状珊瑚。`reef-grotto.ts` 建造海床石拱。游戏运行时由 `reef-view.ts` 组合这些模型，海水颜色、雾和折射光纹由场景层控制。
- `bg_shallow`、`bg_mid`、`bg_deep`、`bg_seafloor` 和 `reef_slope_*` 仍可独立预览。调整实体地图后，需要同步导出引用地形轮廓的预览模型。

## 渲染规范

- `tools/render3d/studio.ts` 统一游戏、离线导出和查看器的光照。天空补光照亮眼窝和屋檐，暖光与青色轮廓光分开迎光面和背光面。`model/base.ts` 给连续圆面使用光滑法线，保留岩石等物体显式指定的平面着色。`finish.ts` 提供倒角、沿高度插值的顶点色和远景渐变。
- 游戏只在构建模型根节点时调用 `mesh-shading.ts`。它为硬边计算独立的面法线，并把等长的纯白顶点色缓冲区限制在同一模型内共享。这样纯色和渐变表面可以共用着色器，离线模型也能保留原有的索引结构。
- 游戏和离线单件渲染使用正交相机。`frameModel` 把动作包围盒的中心对准相机，`fitExtent` 把俯角产生的深度投影计入画幅。游戏把同一模型的动作合并取景，避免站立与行走切换时人物忽大忽小。固定全景保留原来的世界坐标、地平线和画外延伸。预览页允许用透视相机自由旋转。
- 模型内的默认色阶为鱼类、人物和道具每通道 32 级，场景 48 级。明确关闭量化的水色渐变保留连续色彩。玩家选择的像素块大小由 `src/scripts/runtime/display.ts` 管理，默认值为 1.3。像素块大小与模型内色阶相互独立。
- `model/base.ts` 中的 `loopSpecFor` 和 `animSpecsFor` 管理周期。角色每秒采样 24 帧，其他模型每秒采样 12 帧。`model/scene.ts` 中的 `poseAnim` 驱动命名节点。动件按连接点设置原点，装饰挂在同一组下。每个模型只绑定自己的动作。静态件允许没有动画片段。
- 应先在游戏画幅下看轮廓、遮挡和颜色，再将模型转到侧面检查附着点。鱼鳍、体表花纹和口部使用同一套鱼身截面。人物的发际线和五官取自同一份头部轮廓。场景中的文字和交互区域仍然由其所属场景维护。

## 更新与验收

| 目的 | 在仓库根目录执行的命令 |
| --- | --- |
| 检查依赖和类型 | `make check` |
| 检查动画首尾、复位、正交取景、法线和顶点色 | `node tools/render3d/loop_check.ts` |
| 局部检查并导出 | `node tools/render3d/render.ts --only clownfish,rest_tea_set` |
| 全量导出、刷新预览并生成单文件 | `make pipeline` |
| 检查地形、角色绑定、餐厅座位和其他游戏流程 | `make test-full` |
| 查看模型和动画 | `make preview-serve` |

查看器位于 [本地预览页](http://localhost:8000/preview/model3d.html)。修改共享构件后，需要同步导出引用它的场景。局部导出后，`make preview` 刷新查看器，`npm run build` 更新游戏。
