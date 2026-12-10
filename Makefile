# dave-demo 便捷命令。构建与验收的真正入口是 npm 与 tools/ 下的 TypeScript 脚本，
# 这里只是把 README 里那串长命令收敛成短目标名，方便日常使用。

.PHONY: build check test test-fast test-full shots serve preview preview-serve pipeline pipeline-models

# 组装单文件版 dist/dave-demo.html（Vite 构建，指纹由内容哈希决定）
build:
	npm run build

# 全量类型检查（美术已全量走模型帧，不再有位图源文件可做结构校验）
check:
	npm run typecheck

# 日常快档（默认）：8 个快套件并发跑（tools/run.ts，
# 每套件独立端口与 PROFILE，可用 DAVE_JOBS 调并发、DAVE_TEST_TIMEOUT_MS 调超时）。
test: test-fast

test-fast:
	npm run build && node tools/run.ts --jobs 4 smoke single tools minigames settle systems panels sceneui

# 全量档（发版前或改状态机/经济口径时）：在快档基础上再跑完整流程与结局迁移
# 两套件（每套件带 240 秒硬超时，超时记失败）。截图套件 shots 不在此档，
# 需要画面留证时单独跑 make shots，或验收时加 DAVE_SHOTS=1 让套件顺带落盘。
test-full:
	npm run build && node tools/run.ts --jobs 4 smoke single tools minigames settle systems panels sceneui flow endings

# 重新生成各画面截图到 tools/shots/（纯截图套件，不进任何验收档；产物不进仓库）
shots:
	npm run build && node tools/shots_test.ts

# 先构建再在 dist/ 上起静态服务器（http://localhost:8000）
serve: build
	cd dist && python3 -m http.server 8000

# 重新生成 preview/ 预览页的清单 preview/manifest.js 与共享脚本 preview/shared.js
# （新增截图或模型后运行；美术只走模型帧，资源清单恒为空，见 preview/README.md）
preview:
	node tools/preview_manifest.ts

# 在仓库根目录起静态服务器打开 preview/ 预览页（http://localhost:8000/preview/；
# 3D 查看器与截图画廊需要服务器读取模型与截图文件，资源页只剩清单计数）
preview-serve:
	python3 -m http.server 8000

# 一键管线（#334）：http 前置 → 离线模型导出 → 清单刷新 → 单文件构建，四步串行不缺步。
# http-server 必须先起再跑 render（render.ts 的页面在 8765 端口），
# 8765 已被占用时命令会失败并停在该步，关掉旧服务再重跑，不要跳过这步直跑后续。
# 模型已最新只需构建时用 npm run build 或 make build；新增/改图后用本目标。
pipeline:
	python3 -m http.server 8765 --bind 127.0.0.1 & \
	node tools/render3d/render.ts --all; \
	STATUS=$$?; \
	kill %%1 2>/dev/null; wait %%1 2>/dev/null; \
	[ $$STATUS -eq 0 ] && node tools/preview_manifest.ts && npm run build || exit $$STATUS

# 只刷模型（不带构建）：改完模型源先在本地起 8765 服务后再跑本目标，
# 或直接用 npm run render3d（同样需要 8765 前置，见上方 pipeline 注）。
pipeline-models:
	node tools/render3d/render.ts --all
