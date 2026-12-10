# FULL_SPEC — dave-demo 全功能扩展契约 v2

把 demo 扩展为完整实现《潜水员戴夫》功能报告全部系统。本文件是**唯一接口契约**，
所有子智能体与 lead 按此协作，禁止各自发明接口。违反契约的模块在集成期被打回。

> 章节编号说明（2026-12-10 阶段 1 重排）：本文曾出现 §6 重复、§4/§5/§7/§8 缺失的乱序，
> 现重排为 §0–§7 连续编号。代码注释里对旧编号的引用已同步修正；如再见到「§10 快速跳转」之类的旧引法，按 §6 快速跳转读。
> GAME_SPEC.md 为已废弃的 v1 快照（见其文首横幅），不再作为契约来源。

## 0. 总原则

- 纯静态、无网络请求；先运行一次 `npm run build` 生成 `dist/dave-demo.html`，再以 `file://` 双击打开单文件版即可游玩（直接打开仓库根 `index.html` 看到的是 Vite 入口模板，没有注入美术，打不开可玩的游戏）。
- 美术全部走 3D 模型运行时渲染（`tools/render3d/model/` 模型源经 Vite 打进单文件，运行时按相位取帧）；取不到帧时画占位。
- 每个新系统是独立 TypeScript 工厂模块，由组合根 `create-runtime.ts` 创建并注入 `SceneDeps`，逻辑层不 import Vue；`window.<Name>` 全局只由组合根统一登记（兼容 A1–A14）。
- 所有新 DOM 界面是 Vue 组件（`src/scripts/ui/`），只读 `ui-projection` 投影，不持有玩法状态。
- 任何资源/字段缺失都不抛错：画占位、`UI.toast` 提示、静默跳过。

## 1. 模块与组合顺序（工厂注入，不再有脚本加载顺序契约）

```
src/main.ts → createRuntime()（唯一组合根）
  → data/game-data.ts · data/save.ts · data/sfx.ts
  → render3d/model3d.ts · render3d/actors.ts
  → scenes/{diving,restaurant,farm,village,minigames,hubscene}.ts（六个工厂，消费 SceneDeps）
  → ui/ui-facade.ts（UI/UI2 兼容门面）+ stores/ui-projection.ts（唯一响应式投影）
  → App.vue（Vue 覆盖层）· runtime/create-runtime.ts（状态机/主循环/兼容全局登记）
```
（单文件版由 Vite 生成 `dist/dave-demo.html`；`window.Game/UI/UI2/...` 兼容名仍由组合根登记，测试按兼容名断言。）

## 2. 存档 S v2（save.ts defaultState，version 升到 2；v1 由 create-runtime migrate 迁移，不丢档）

```js
{
  version: 2, day, phase:'morning', cash, debt,
  icebox: {}, carryWeight: 0, carryCap: 30,
  upgrades: { harpoon, tank, fins, light, carry },
  weapons: { harpoon:{level:1,owned:true} }, equippedWeapon:'harpoon',
  amulets: { owned:[], equipped:[] },      // equipped 最多 3（DATA.amuletSlots，演示口径）
  materials: {}, fishEggs: {},
  farm: { ponds:[{unlocked,level,fish:{}},...], plots: [] },
  village: { trust:0, unlocked:false },
  story: { chapter:0, completedChapters:[] },
  quests: { active:{}, done:{} },
  miniGames: { best:{}, unlocked:{}, fishmanCoin:0, daily:{}, seahorseRegistry:{ registered:[], bonusGranted:false } },
  photos: {}, demoPhotos: {}, achievements: { claimed:{} }, // photos: {fishId:{fishId,day,count}}；demoPhotos 为本作演示拍摄点
  codex: {},                       // { fishId:{count,bestStars} }
  bossKingcrab:0, bossMegalodon:0, bossGiantAniso:0, bossGreatWhite:0,
  stats:{ totalCaught, totalRevenue, bestNight, dives },
  settings: { sound:true },
}
```

迁移：main.js `migrate(oldS)` 把 v1 映射到 v2（新增字段给默认值，不丢档）。

任务奖励 `unlock` 字段的语义（village.js 的 `markUnlock` 按此落点，勿在别处另发明）：
`'village'` 点亮 `S.village.unlocked`；`'minigame'`/`'arcade'` 打开游戏厅（`S.miniGames.unlocked.arcade`）；
`'drone'` 不写独立字段，由 `quests.done` 派生（`DATA.tools.drone.unlock = 'q2'`）；
未知解锁键只回传名字、不写存档区。

主线章节推进字段：`S.story.chapter` 表示当前章节（0 为序章），`completedChapters` 记录已经完成的章节编号；村庄任务完成时若任务定义带 `chapterComplete`，`completeQuest` 会把该章节写入完成列表并把当前章节推进到不小于该值。当前 q1/q2 仍是演示版序章任务，帝王蟹不再写入第一章完成；q6「第一章 · 大王鱿鱼」已接入独立 Boss 卷（`giantsquid`，召唤普通鱿鱼，含专属精灵与 `bossGiantSquid` 旗标），击败它才写入第一章完成。迁移时若旧档缺少 `bossGiantSquid` 却误含第一章完成记录，会回退该记录并把当前章节降回序章；完整主线仍只完成第一章这一节，后续章节 Boss 与世界解锁尚未补齐。

升级定价规则：`DATA.upgrades[key].prices` 共 `max` 项，`S.upgrades[key]` 是当前等级（从 1 起），
买下一级取 `prices[cur]`（cur 为当前等级对应的数组下标），已购等级不重复计价、不退款。
若某条升级线只有展示没有效果，应在 §4 现状注记里标明，不要默默留空；`sub` 已按 D5 删除，`carry` 已接回购买行（演示版 5 级、每级 +15kg），派生载重按上限夹紧。

## 3. 通用模块接口（每个玩法模块遵守）

```js
window.X = { start(opts), update(dt), render(ctx), onKey(e), onClick(x,y),
              finished, result, stop(), hudData }
```

## 4. 新系统清单（全部实现 + 可走通路径触达）

| 系统 | 模块 | 触达 |
| --- | --- | --- |
| 潜水（星级/武器/采集/无人机/拍照/多阶段Boss） | Diving | 据点出海码头或南埠码头 |
| 养鱼场 + 海藻农场 | Farm | 据点入口 + 左侧调试栏 |
| 鲛人村 + 任务 | Village | 据点鲛人村渡口 |
| 7+ 迷你游戏 | Minigames | 据点游戏厅面板 |
| 武器研发/护符/材料/载重 | Diving + HubScene | 据点工坊、护符摊与材料行面板 |
| 快速跳转 | UI2 + main | 左侧常驻调试栏（见 §6） |

现状注记（2026-12-10 D5 已拍板并落地）：
相机、无人机、照片册三个入口已在 `jumpTo()` 接通：相机/无人机直接开潜水并启用对应工具，照片册打开相册面板。
潜艇工具与 `sub` 空转字段已经按原作口径删除；旧档残留的 `upgrades.sub` 会被忽略，旧跳转目标 `submarine` 只保留普通潜水兼容。
`carry` 装载箱已接回购买行（演示版 5 级、每级 +15kg），商店经据点面板购买，五条升级线的派生等级均按各自上限夹紧。相机模式下空格只负责快门、不再同时开火；鱼类照片写 `{fishId, day, count}`，照片册显示「拍了 N 次」而不是把次数误显示为星级。演示拍摄点是本作虚构坐标（DATA.demoPhotoSpots 三处），与原作 8 幅壁画位置无关，集齐后在相机馆领取一次奖励并登记 `achievements.claimed.demoPhotoTrio`。赌局三款（卡片配对、鲨鱼牙、寄居蟹找珍珠）统一用鱼人币、2 倍总返还与每日上限：鲨鱼牙每日赢局上限 5、赢得鱼人币上限 500；寄居蟹每日 3 / 300；卡片配对每日 5 / 1000。海马四只已进入浅海鱼种表（`seahorse:true`、`spawnWeight:0.08`，均为演示校准，不进卡册池），捕获后登记参赛，完赛一次（冲线或撞栏）登记贾氏海马一次并置 `bonusGranted`；任务板新增林辰四只逃马独立计数任务，名次→速度系数为演示校准公式；赌注与每日上限为演示校准，不冒充原作数值。护符槽位上限登记在 `DATA.amuletSlots`（当前 3），原作本体 2 槽、丛林任务开第三槽，本演示无丛林故直接开放 3 槽，属演示口径。

餐厅注记（2026-12-10）：做菜两段全失误时必须释放顾客的预定标记并标记红脸，否则顾客会被永久跳过；耐心耗尽愤怒离店按一次差评计数，星级低于期望只记数不改报酬。夜晚结算透传 `badReviews / expectMiss / reputation / tableCleaned / tableTimeout`。等待阶段新增点击气泡倒茶切片（演示校准）：入座时倒茶窗口为耐心 ×0.6，判定占用时暂停计时，点击成功只计 `teaServed` 不改金钱，超时走既有愤怒路径。正常吃完离店后座位进入清桌计时（演示校准 12 秒），判定占用暂停计时，点击脏盘只计 `tableCleaned` 并释放座位，超时只扣一次差评并自动收盘释放座位；跑动上菜、员工四属性、分店、芥末连锁仍未实现，不得宣称复刻原作完整服务。

据点场景化注记（2026-12-10）：`hub` 已改为可走 Canvas 场景 `HubScene`（`src/scripts/scenes/hubscene.ts` 工厂），
旧 `UI2.showHub` 卡片列表不再作为 `hub` 入口（`drawHubScene` 矩形剪影保留为模块缺失时的回退绘制）。
商店、武器工坊、护符摊、材料行、图鉴书屋、任务板、相机馆、游戏厅七台机柜都在据点建筑里以场景内 canvas 面板操作，
出海码头只负责直接进入潜水，动作经 `dispatchHubActions` 以旧结算口径落地
（购买、研发、强化、护符装备、材料出售、任务接受与领取、图鉴卡册发奖）。
图鉴完整浏览与照片册仍是 DOM 只读层（由书屋与相机馆面板的动作打开）。
调试跳转与 `?autostart=` 面板目标经 `goHubSpot` 传送到对应建筑并开面板。

## 5. 像素坐标系规则（v6：1 单位 = 1 像素格 = 1 厘米）

美术坐标系已统一为「1 个 viewBox 单位 = 1 个像素格 = 1 厘米」：viewBox 的数值就是
像素格数（戴夫侧身 `0 0 40 32`、图标 `0 0 32 32`、场景一屏 `0 0 1280 720`），rect 的
x/y/width/height 都是整数格坐标。旧的「4 单位/格 viewBox + 打包期 2×2 细分」方案已
废弃（脚本已删除）：`scripts/gen-assets.ts` 不再做 `subdivide_pixels()`，只把固有尺寸提到 viewBox 的 8 倍保证
rasterize 分辨率（8 倍恰好复现旧方案的固有尺寸，渲染结果与重构前逐像素一致）。
注：SVG 源文件与资源表已删除，游戏只走模型帧，本段的 viewBox 坐标系只在源文件书写时有意义。
（早期 v4/v6 文档出现过的角色 `45×88`、图标 `16×16`、场景 `640×360` 示例是翻倍重绘前的旧网格，
现已随两倍分辨率重绘作废，各类别现行 viewBox 以 ASSETS.md 清单为准。）

## 6. 快速跳转（左侧常驻调试栏）

任意场景都可以通过左侧常驻调试栏跳转到其他功能，点击即调用
`Game.jump(target, true)` 直接进入目标玩法场景；面板型目标经 `goHubSpot` 传送到据点对应建筑并打开场景内 canvas 面板。
旧底部 `UI2.showJumpBar` 已随 DOM 面板迁移删除，不再作为现行入口。

## 7. 验收

验收命令、覆盖范围与通过标准**只在 README.md 的「验收」一节维护**（单一口径来源），本节不再重复列清单，
避免三处文档各自漂移。只有一条原则在本契约里保留：每个系统都必须有「具体游玩路径」能触达
（Hub 按钮 + 快速跳转），§4 现状注记里列出的未接通入口属于待修复项，不算通过。