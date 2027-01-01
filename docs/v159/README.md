# v159 开包流程

构建：v159-26d85c5e。代码、全量测试和预览构建已完成；本环境 Chromium 在页面加载前退出，截图视觉验收仍待复测。

- 转盘选中一个卡包后直接进入横划撕包，自动使用本次全部可用机会对应的张数。
- 删除开几包数量页、数量按钮、确认步骤、六包多选网格及其已选标签。
- 撕包完成后直接逐张揭晓；点击下一张推进，最后一张确认后进入今日。揭晓过程不重复抽取或扣次。
- 本轮未修改服务端 seed/配额逻辑、TEAR_SWIPE 或 FLIP_MS。139/140/141 保持暂停，146/149 未追加工作。

## 已通过的验证

- node --test tools/*.test.cjs：22 个测试文件通过，0 失败，见 full-tests.log。
- npm run web:build：退出 0，见 web-build.log。
- node tools/direct-pack-web-check.cjs --no-build --no-browser：使用实际构建 bundle 和构建内预览 API，1/2/3/4 次机会均验证选第 20 包直接 opening、横划撕通、逐张揭晓、重复完成不重抽和准确扣次，见 direct-pack-artifact-check.json。
- 实际入口、清空重进、旧两卡历史修复和目录资产核验通过，18 张角色图静态请求均为 200，见 artifact-check.json。

## 视觉验证待复测

PAG_BROWSER=/opt/meta-chromium/chrome node tools/direct-pack-web-check.cjs --no-build 在浏览器启动时报 crashpad setsockopt: Operation not permitted，退出 1，见 visual-check.log；未生成本轮截图。关闭 crashpad 后也遇到 sandbox_host_linux shutdown: Operation not permitted。

可在允许启动 Chromium 的环境设置 PAG_BROWSER 后运行同一命令。脚本覆盖 390×844 的 1/2/3/4 张、320×568 的 2 张、强制 2D 回退的 3/4 张，以及减弱动效；会对转盘、直接撕包和每张揭晓截图。

手动复测可运行 npm run web:preview，确认徽标 v159 · 18卡，然后验证有多次机会时选一个包直接横划撕开，不出现数量页或已选标签，卡牌按下一张逐张揭晓。

web/dist/ 是完整预览构建；构建标识及资源校验信息见 web/dist/manifest.json。
