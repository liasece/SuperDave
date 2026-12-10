# dave-demo 游戏代码契约（GAME_SPEC）

> ⚠️ **已废弃（2026-12-10）**：本文是 v1 时代的契约快照，已被 [`FULL_SPEC.md`](FULL_SPEC.md)（v2 全功能契约）取代，
> 仅作历史参考，**不要按它开发**。文中「只许七个顶层全局」「build_assets.py 生成 assets-data.js」等规定均已失效：
> 现行实现为 11 个 JS 模块经 `build.py` 统一打包。现行接口以 FULL_SPEC、代码注释与 `docs/development.md` 为准。

《潜水员戴夫》HTML demo。纯静态，无构建、无依赖、无 CDN、无外部网络请求；文件系统直接打开 index.html 即可运行（SVG 全部内嵌为 data URI，避免 file:// 的 img 加载问题）。

## 文件与加载顺序

```
index.html
css/style.css
js/assets-data.js   ← 由 build_assets.py 生成：window.ASSET_DATA = { "fish:sardine": "data:image/svg+xml;utf8,...", ... }
js/data.js          ← 游戏数据（鱼种/海域/升级/顾客/对话）
js/save.js          ← 存档
js/sfx.js           ← WebAudio 音效
js/diving.js        ← 白天潜水玩法
js/restaurant.js    ← 夜晚寿司店玩法
js/ui.js            ← 商店/图鉴/对话框/HUD
js/main.js          ← 状态机、主循环、启动（最后加载）
```

所有 js 都是普通 `<script>`（非 module），共享全局命名空间。除 data.js 的 `DATA`、save.js 的 `Save`、sfx.js 的 `SFX`、diving.js 的 `Diving`、restaurant.js 的 `Restaurant`、ui.js 的 `UI`、main.js 的 `Game` 外不得新增顶层全局。

## 核心循环

标题画面 → 第 1 天白天：潜水捕鱼（限时/限氧，装冰柜）→ 回船结算 → 第 1 天夜晚：寿司店经营（用冰柜里的鱼做寿司卖钱）→ 打烊结算：收入还债 → 商店买装备升级 / 看图鉴 → 第 2 天…… 第 7 天或更早还清 500,000 円债务 = 胜利；钱不够还每天利息或氧尽死亡次数用光 = 游戏结束（可重来）。

- 债务：初始 500,000。每天结束（餐厅打烊后）催债人来收 5,000 利息。剩余债务 ≤ 0 即胜利。
- 天数上限 10 天，第 10 天结束仍未还清则游戏结束。
- Boss：第 2 天起夜晚 restaurant 结束后若 `S.bossKingcrab==0` 可触发「巨镰帝王蟹」潜水战（特殊潜水关）；第 5 天起可触发「巨齿鲨」。打赢掉落大量稀有鱼与现金。

## 海域与深度（diving.js）

潜水场景为横向卷轴：相机跟随戴夫，世界宽 3840px。深度 = y 坐标映射：`depth = (y - SURFACE_Y) / PX_PER_M`，SURFACE_Y=140（水面），全图高 2400px ≈ 950m。

| 海域 | 深度带 | 背景 | 出场鱼 |
| --- | --- | --- | --- |
| 浅海 | 0–220m | bg_shallow | sardine, mackerel, clownfish, pufferfish, jellyfish, crab |
| 中海 | 220–560m | bg_mid | yellowtail, octopus, angelfish, moray, squid, bluetang, lobster |
| 深海 | 560–950m | bg_deep | lanternfish, oarfish, anglerfish, vampiresquid, coelacanth, fangtooth |

背景三层视差滚动（远景 0.3x / 中景 0.6x / 海底条带 1.0x），背景图在 y 方向按深度带切换并做亮度渐变。深海需要开手电（icon_light 光圈）否则视野变黑（radial 遮罩）。

## 玩法数值（可在 data.js 调，但接口不变）

- 戴夫移动：WASD/方向键，速度受 `S.upgrades.fins` 加成（1~5 级，每级 +12%）。
- 氧气：上限 `100 + tank*40` 秒；水面自动补满；上浮速度受 fins 加成；氧气 0 后每秒扣 10 生命。
- 生命：3 颗心（受水母蛰、鮟鱇咬、Boss 攻击扣）。归零 = 本次潜水失败，丢失本次未入库的鱼，次日复活（ oxygen 免费）。
- 鱼叉：鼠标瞄准左键/空格发射，冷却 `900 - harpoon*100` ms（harpoon 1~5 级）；鱼叉飞行速度 900px/s，命中半径按鱼体型。等级高可穿透（4 级穿透 1 条，5 级 2 条）。
- 冰柜容量 `10 + codexLevel`？——简化：`S.iceboxCap = 20 + S.upgrades.tank*0`（固定 20，商店不卖容量）。满柜后捕的鱼自动丢弃并 toast 提示。
- 稀有度掉落价：见 data.js `DATA.fish[*].price`。
- Boss 战：Boss 有血条（顶部 HUD），冲刺、召唤小怪、拍地波等 2~3 种攻击，击杀掉 `DATA.fish` 指定稀有鱼 + 现金 30,000~80,000。

## 餐厅玩法（restaurant.js）契约

- 每晚 90 秒。顾客从右侧入场走到吧台前坐 3~5 位。每位顾客头顶气泡显示想吃的寿司类型（nigiri/sashimi/maki/deluxe）与耐心条。
- 制作：按数字键 1~4 或点击对应寿司按钮开始制作，进入 3 段「火候判定」：指针在摆动条上，按空格在绿色区按下（Good），再窄区（Perfect）。两段都 Perfect = 三星料理，一段 Perfect = 二星，否则一星。星级乘顾客耐心系数 = 小费。
- 上菜后顾客吃（动画 2s），付钱 = 单价 × 星级系数（1.0/1.5/2.2）× 耐心系数（0.6~1.2）。缺鱼则无法做该寿司（按钮置灰）。
- 收入累计到 `R.nightResult = { revenue, tips, dishes, perfect }`，打烊后由 main.js 合并进 S.cash 并还债。

## 存档（save.js）契约

```js
Save.defaultState() // → 全新 S
Save.load()  // → S 或 null（解析失败/版本不符返回 null）
Save.save(S)  // localStorage key: 'dave_demo_save_v2'（v1 的 dave_demo_save_v1 由 main.js migrate 升级），JSON
Save.reset()  // 删档
```

S 结构（main.js 持有并传给各模块）：

```js
{
  version: 1,
  day: 1, cash: 0, debt: 500000,
  icebox: { fishId: count },          // 当前冰柜
  upgrades: { harpoon:1, tank:1, fins:1, light:1 },  // 1~5 级
  codex: { fishId: caughtCount },     // 图鉴累计
  bossKingcrab: 0, bossMegalodon: 0,  // 0 未打 1 已打
  stats: { totalCaught, totalRevenue, bestNight },
  settings: { sound: true },
}
```

## 资源访问约定

- `Assets.get('fish:sardine')` → data URI 字符串（assets-data.js 提供 `ASSET_DATA`，main.js 包装成 `Assets`）。
- 图片加载：`new Image()` 一次性预热所有用到的图（main.js `Assets.preload(keys, cb)`）。
- 音效名（sfx.js `SFX.play(name)`）：shoot, hit, catch, hurt, coin, sizzle, ding, perfect, bad, bubble, boss, splash, eat, menu, buy, win, lose。音量小、合成音、无采样。

## UI  screens（main.js 状态机）

`title → intro(对话) → dive → results(结算浮层) → restaurant → night(打烊结算浮层) → shop/codex(可选) → next day … → victory/gameover`

- HUD 统一由 ui.js `UI.hud(mode)` 渲染：dive 模式显示 氧气/生命/深度/冰柜计数/计时；restaurant 模式显示 时间/收入/目标。
- 对话框（戴夫/艾拉/催债人）：`UI.dialog(lines, cb)`，lines 为 `[{name, text}]`，逐条点击继续。
- Toast：`UI.toast(text, type)`。

## 禁止事项

- 不要 `fetch`、不要外部 URL、不要 localStorage 以外存储、不要 eval。
- 不要引入 npm 包、不要生成 package.json。
- 中文文案全部写在 data.js 的文案表里，代码里不硬编码长文案。