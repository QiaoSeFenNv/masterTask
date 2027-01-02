# v177 · 237 / 239

构建标识：`v177-2eb695ea`。完整构建输入的源码快照：`30a1afc51808a03bd020fcba4974b4e14e25eb4d`。

| 项目 | 本轮行为 |
| --- | --- |
| 237 | 桌面今日页、合成页使用完整宽度，左侧大卡，右侧任务或材料操作面板。CSS 移除手机比例宽度上限；Canvas 同步扩展逻辑视口，命中坐标随布局变化。900px 浏览器扣除边距后约剩 850px，统一按 840px 的 Canvas 最小宽度进入双栏。手机继续使用原布局。 |
| 239 | 今日卡、详情卡、全屏欣赏共用可见的白色反光。中央静止按住也有反光，正常投影和无离屏画布的降级路径均绘制。超过 300ms 的按住释放不再作为轻点；取消手势保持当前面，短点仍执行原有翻面或进入欣赏。普卡不启用彩光。 |

146/149 沿用已有实现；未修改服务器 seed/quota、`TEAR_SWIPE` 或 `FLIP_MS`。

- `node --test tools/*.test.cjs`：40 个测试文件全部通过，零失败，见 [full-tests.log](./full-tests.log)。
- `npm run web:build`：通过，见 [web-build.log](./web-build.log)。
- `tools/v177.test.cjs`：19 条定向回归，覆盖桌面 848/850/900/1232/1872 宽度、双栏实际点击、三种卡面入口、有无离屏画布、按住后释放、轻点、取消、正反面。断点问题修改前的 3 条失败见 [red-regressions.log](./red-regressions.log)。
- `node tools/v177-offscreen-check.cjs`：实际构建模块生成 32 张截图，覆盖桌面、临界宽度、桌面短屏和手机长短屏；已逐类查看布局和反光。见 [offscreen-verification.json](./offscreen-verification.json)。
- 桌面/手机的三种卡面入口共六组按住对比，卡面区域平均通道差为 21.6–24.8 / 255；松手后的卡面像素全部与按住前一致，见 [reflection-pixels.json](./reflection-pixels.json)。

截图示例：[桌面今日双栏](./desktop-237-today.png)、[900px 临界宽度的 Canvas 双栏](./desktop-edge-237-today.png)、[桌面合成双栏](./desktop-237-empty-fusion.png)、[今日按住反光](./phone-239-today-held.png)、[详情按住反光](./phone-239-sheet-held.png)、[欣赏按住反光](./phone-239-viewer-held.png)。

浏览器检查脚本为 `tools/v177-web-check.cjs`。本环境 Chromium 启动受限：`hatch-chromium-sandbox: unshare: Operation not permitted`，见 [browser-check.log](./browser-check.log)。截图使用构建后实际 Canvas2D 指令经 Cairo 回放；浏览器 CSS 和真实触摸尚未实测。仅服务器存在的卡背没有抓取，合成空库存截图用于核验卡片几何和操作布局。
