# 3D 模型源资源（models/）

这里是项目里**单独存放 3D 模型**的文件夹，也是整个美术管线的起点。

以后游戏里用到的资源图片（角色立绘、鱼类贴图、场景与道具图）和动作，
都不再逐张导出序列帧，而是**由这里的 3D 模型在游戏运行时直接渲染得到**。
模型源代码在 `tools/render3d/model/`（TypeScript），构建时由 Vite 静态导入打进单文件，运行时
`src/scripts/render3d/model3d.ts` 按当前相位把模型渲染成位图；模型在这里改一次，游戏画面
就跟着更新。`src/assets/` 已删除，取不到模型帧时直接落占位，不再有位图回退源。

## 管线位置

```
models/                        # 本目录：3D 模型源文件（真源头）
  │  .glb / .gltf / .obj（含动画片段与纹理）
  ▼  preview/model3d.html       # 查看器：旋转检查、播动画、选镜头与光照
  │  运行时直渲染：Model3D 按相位渲染模型位图（不再导出序列帧 PNG）
  ▼
src/scripts/render3d/model3d.ts   # 游戏实际画图入口（Vite 静态导入模型源）
  │  npm run build（资源表与模型规格由 Vite 插件同步进单文件）
  ▼
dist/dave-demo.html            # 玩家双击游玩的单文件产物
```

## 目录布局（与导出目标一一对应）

| 本目录 | 放什么 | 游戏运行时键 |
| --- | --- | --- |
| `models/chars/` | 戴夫、顾客、鲛人村 NPC 等角色模型 | 运行时 `chars:*` 键 |
| `models/fish/` | 鱼类、Boss 与其他生物模型 | 运行时 `fish:*` 键 |
| `models/props/` | 船、武器、寿司台、家具等单体道具 | 运行时 `scene:*` / `ui:*` 键 |
| `models/scenes/` | 场景级模型（水下环境、餐厅内景等） | 运行时 `scene:*` 键 |

单个模型若带有外部纹理（`.gltf` 引用的 `.bin` 与图片），把它们保持在同一个子文件夹里
（例如 `models/fish/sardine/` 下放一组文件），清单生成器会递归登记；
自包含的单文件 `.glb` 可以直接平铺在类别目录里。

## 在预览页里登记与查看

1. 把模型文件放进上面的类别目录。
2. 在仓库根目录运行 `node tools/preview_manifest.ts`（或 `make preview`）刷新清单。
3. 运行 `make preview-serve` 后打开 `http://localhost:8000/preview/model3d.html`，
   页面顶部的三级横栏里就会出现它：先选类型、再选模型、最后选游戏动作（模型自带 GLTF 片段优先，
   其次是与渲染管线同口径的 `poseAnim` 循环，切模型时自动回到第一个动作），点模型即可加载、旋转、播动作，
   并把当前画面渲染导出为图片或整段动作的序列帧雪碧图。

也可以不登记，直接把文件拖进查看器画布；或用网址参数直达：
`model3d.html?model=../models/fish/你的文件.glb`（相对 `preview/`，需要服务器）。

## 当前状态与后续接入（待办）

- 清单共 199 项（规格真源），本目录已落 193 个正式模型文件（2026-12-11；海底斜坡带 `scene:reef_slope_*` 中未生成 GLB 的部分以生成器差集为准，约 6 件）
  已登记在清单但 GLB 尚未生成，生成命令见下方渲染规范）：离线管线已全量替换游戏
  表达（见下方渲染规范）；鲛人村 19 件独立组件（`scene:village_*` 与 `scene:bg_village`）
  的 GLB 已于 2026-12-11 导出并由村庄场景拼装直渲染；据点再增 15 件独立组件
  （入口大牌 `scene:hub_entrance`、13 栋功能建筑 `scene:hub_building_*`、渡口牌
  `scene:hub_ferry`），由 `tools/render3d/model/hub-parts.ts` 分发、场景层按
  `HUB_LAYOUT` 拼装表在世界坐标逐件摆放，招牌文字经规格 `anchors.sign` 锚点
  换算落字（建筑横牌白板中心固定在高度 51%、宽占 42%，入口牌与渡口牌各有
  专属锚点）；`preview/model3d.html` 的方块鱼仅为未选文件时的
  查看器演示，与游戏资源无关。
- 餐厅场景已拆为独立组件（2026-12-11）：`scene:restaurant_day/night` 全景不再是
  一整块拼装，而是 `tools/render3d/model/restaurant.ts` 里 23 件独立组件组装而成——
  外景（海面、波光、日、月、星）、墙面（墙体、窗框、横梁、地板、踢脚线）与家具
  （吧台、吧凳、餐具、料理台、搁架、灯笼、菜单板、鱼挂画、水缸、盆栽、吊扇、茶具）
  各自一个 `buildRestXxx` 并单独登记成一份 `models/scene/rest_*.glb`（键
  `scene:rest_*`，可在预览页逐件旋转检视、也可单独替换形制）。全景只是按固定
  坐标把它们组装起来，组件坐标与全景定位一致，改家具去 `restaurant.ts` 改形制，
  不要在 `scene.ts` 里另开餐厅分支。
- 潜水礁石已拆为独立组件（2026-12-11 重做）：珊瑚（鹿角/脑/桌/海扇/管海绵/发光珊瑚/
  海葵）、岩石与滩物（岩簇三变体/石拱/巨砾/沙丘/海螺/扇贝/海星）、藻类（海带/海草/
  宽叶海藻/管虫/发光藻）与地标（沉船/鲸落/热泉/锚/沉没石像）共 26 项，各自一个
  `buildXxx` 放在 `tools/render3d/model/corals.ts`、`rocks.ts`、`algae.ts`、
  `landmarks.ts` 四个文件，经 `reef-parts.ts` 的 `buildReefPart` 按 subtype 分发，
  单独登记为 `scene:reef_*` 并落 `models/scene/reef_*.glb`。海域远景（`bg_shallow`/
  `bg_mid`/`bg_deep` 与海底条带 `bg_seafloor`）与潜水世界礁石场（`diving.ts` 的
  世界层布景表）是同一批单体的两种摆放：远景用按深度选种的克隆拼装加深层染深，
  世界场用定种子排位逐件直绘且无碰撞纯装饰；改形制只改四个建造器文件，
  摆放表分别在 `scene.ts` 的 `buildScene` 与 `diving.ts` 的 `buildReefField`，
  两处共用 `reefBreath` 呼吸层规则（静态件套根组、摆动件用自身命名子组）。
- 查看器导出的图片/序列帧只用于离线预览对照，不要放进 `src/assets/`；游戏运行时只认模型源与规格表，正式更新
  走离线管线一键入口：`make pipeline`（http 前置→模型导出→清单刷新→单文件构建），或分步 `npm run render3d` 后 `npm run build`。
- `scripts/gen-model-specs.ts` 从离线清单生成 `src/model-specs.json`；模型渲染规范已在本文件下段与
  `docs/CustomDesign/3d-pipeline-plan.md` 定稿。改模型后记得两边一起更新。

## 渲染规范（已落地，2026-12-11 全量替换完成）

完整立项与里程碑见 `docs/CustomDesign/3d-pipeline-plan.md`。当前事实如下：

- 模型源：`tools/render3d/models.ts` 是聚合入口，实现按类别拆在
  `tools/render3d/model/` 下（base 共用原语 / fish 鱼类与鲨鱼 / ceph 头足、
  甲壳、水母、海马 / chars 戴夫与站立角色 / props 寿司与图标 / scene 船、
  全屏背景与作物 / restaurant 餐厅独立组件），程序化建模（Lathe 连续体、Tube 变径管、Capsule 分段
  肢体、Extrude 轮廓），Three.js 0.160.0 来自 npm `three` 包打进单文件，
  无网络依赖；每资产同时导出 `.glb` 到本目录。
  2026-12-11 第三次细化全量美化：每个物种都按 `opts.feature` 长出专属结构
  （侧线/鳃缝/鳍条通则 + 小丑鱼弧带、河豚刺、安康钓竿、鲨鱼五鳃裂齿列、
  章鱼吸盘、鱿鱼斗篷鳍、帝王蟹棘列等），角色按 `hairStyle` 分五种发型并
  加围裙，图标六把枪按 variant 分化；画布与像素网格口径见下条不变。
- 镜头：正交侧视。鱼与潜水戴夫头朝左（横向移动时侧面、游戏内按移动方向镜像）；
  站立角色（戴夫立绘、厨师、顾客、村庄 NPC）正面朝相机（头与发沿 Y 竖直、
  双脚与双臂沿 X 左右分开、鞋头朝 +Z），不镜像。
- 画布口径（按真实显示比例逐类定，采样尺寸见下条像素化）：普通鱼按最大
  显示 300×180、Boss 按 540×324、chars 按各自绘制宽（戴夫 120×96、戴夫闲置
  与厨师 176×240、顾客 216×312、村庄三人 180×352）、scene 全幅背景 1280×720 /
  海底条带 3840×300 / 小船 200×130、ui 图标 160×160、寿司 288×144；全部透明底。
  循环帧数与周期只认 `tools/render3d/model/base.ts` 的 `loopSpecFor`（唯一
  口径来源）：非角色模型 12fps，角色类（walk/casual/person/diver）24fps，
  周期按类别定（陆地步行 0.5 秒一轮、厨师端盘行走 1/3 秒、待机呼吸 2.8 秒、
  游鱼约 1.2 秒、图标与寿司按各自剪辑周期）。
- 像素化（2026-12-11 改为运行时控制，2026-12-11 整数倍锁表收敛）：离线只导出每类最大显示尺寸 2 倍线性
  的采样源图（`cellPx` 恒为 1，不再离线低分渲染）；游戏内像素块边长由右上角设置控制，
  快速按钮已收敛为正整数锁表 1/2/3/4/5（默认 2），任意小数输入按就近整数收敛、负数超采样
  与半档仅作调试值保留（范围与收敛规则见 create-runtime 的 normalizePixelSize 与
  `docs/CustomDesign/gap500-rulings.md`「像素倍数锁表」），实时应用于全部场景，
  包括潜水背景、海底条带和小船。导出画布：普通鱼 600×360、Boss 1080×648、
  背景 2560×1440、海底条带 7680×600、图标 320×320；色阶量化 `quantize`
  在运行时与离线两侧同档执行（鱼/角色/图标 8 档，场景 12 档），离线侧在
  `tools/render3d/render-page.ts`、运行时回落表在 `model3d.ts` 的 QUANTIZE_DEFAULTS。
- 动画：`poseAnim(root, phase)` 按 0..1 循环相位驱动命名节点（tail/dorsal/
  pecL/pecR、tentacles/mantle/bell、clawL/clawR、walk 步足、whiskerL/R、leg/knee/
  fin/arm、kelp/lantern/tankFish 海草灯笼缸鱼、particles/beams 海光浮点、flag、
  leaf/berries、lure/lid/lens/rotor、fanBlade/restLeaf/steam/restSway 餐厅部件等
  部件名，完整口径见 `model/scene.ts` 的
  `partDelta`），只用整数周期运动且相位 0 增量为零，所以 phase=1 与 phase=0
  姿态严格一致、首尾无缝；按 `loopSpecFor` 的采样率播放（非角色 12fps、
  角色类 24fps），游戏运行时直接渲染模型帧并按相位取帧。
  每份 `.glb` 内同时烘焙同周期循环 `AnimationClip`（`loopSpecFor` 的 clip 名），
  静态网格停在第 0 帧姿态。预览页 `preview/model3d.html` 直接 import 管线同一
  `poseAnim`，不再复刻公式。改口径后先跑 `node tools/render3d/loop_check.ts`
  验全清单可动节点与首尾闭合。
- 替换状态：规格共 199 类（真源 `src/model-specs.json`；历史「196 类」为过时口径已纠正）；`models/` 已落 193 个 `.glb`，含鲛人村 19 件独立组件、据点 15 件独立组件与潜水礁石独立组件；海底斜坡带 6 件（`reef_slope_far/mid/surface/rock/terrace/foreground/column` 中已登记未生成 GLB 的部分，以生成器实时差集为准）已登记未生成，不得计入已落数
  （同名 SVG 仍保留在 `src/assets/`。构建优先级按资产类分流：图标与静态立绘相位 SVG 优先、
  其余模型优先，完整保留清单见 `docs/CustomDesign/gap500-rulings.md`）。改模型后运行
  `make pipeline`（内置 http 前置），或分步先在仓库根启动
  `python3 -m http.server 8765 --bind 127.0.0.1` 再 `npm run render3d` 后 `npm run build`。

> 注意：不要把模型文件放回 `preview/` 或 `src/assets/`。`preview/` 只是查看工具的页面，
> `src/assets/` 只放渲染导出的成品，两边都不该成为模型的存放地。


- 台地修订新增三件自由站立地形元素：`scene:reef_slope_terrace` / `reef_slope_column` / `reef_slope_foreground`（源码同在 `tools/render3d/model/slope.ts` 的 `buildTerrace/buildCliffColumn/buildForegroundRock`，清单已登记）。背景三海按远景台地阶梯→中景台地层→近景岩面带→前景大岩压角四层拼装，台地件宽填一个踏面（踏面宽 420 世界像素），`slopeY` 已台地量化，与潜水运行时 `terrainY` 同口径，改任意一边必须同步另一边。
