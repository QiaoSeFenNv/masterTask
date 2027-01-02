v173 修改与验证记录（2027-01-02）

构建：`v173-06182e8b`。内容指纹：`06182e8bed2f336ebb1822905e743b34d39a00dc1d4b6d89b34f9219d9b8f9ec`。构建输入 Git 快照：`13d88d66fa7b334f4bab576f0c2c19915c5b935c`。产物位于 `web/dist/`。

本轮只修改 215、216 及版本标识：

- 215：选包轮播的侧包转角从 0.62 收至 0.22 弧度；WebGL 扩大横向取景并拉开侧包，Canvas 限制中包宽度并重新分配间距。完整中包与两侧印刷正面保持间隔。新增测试投影真正的正面材质顶点，排除铝箔侧壁对包围框的干扰，检查露出至少六成侧包正面、至少为中包正面宽度的 54%。覆盖桌面/手机比例、短屏、连续选包及 20→1 首尾切换，并在 Web Three 和微信 r108 两套 Three 实现上执行。
- 216：旧版只下移裁切线，仍可能取到原图右上大脸的下颌。现在把横向取景也限定到原图宽度的 8%–82%，使用同一倍率裁切下方人物，单次绘制同一半身构图。回归测试核对原图中第二张脸残片的区域与取景框不相交，同时保留主体眼睛、下巴与躯干。覆盖两档纹理、naturalWidth/naturalHeight 与显示尺寸不一致的图像；沿用选包、放大、撕包共用印刷面的既有路径。

146/149 相关实现、服务端种子/次数、`TEAR_SWIPE`、`FLIP_MS` 保持原样；未查看 announcement_tip 文件。其余已通过项目保持现状，213 仍待材料。

验证：

- 新增 215/216 回归先在 v172 实现上复现失败，再在修正后通过。
- `node --test tools/*.test.cjs`：退出码 0；36 个测试文件全部通过，0 失败。见 `full-tests.log`。
- `node tools/v173.test.cjs`：2 个新增用例通过，覆盖多组尺寸与纹理组合。见 `regression-tests.log`。
- `node tools/pack3d.test.cjs`：34 个用例全部通过，包含真实印刷面投影和现有 149 纹理分级/交接回归。见 `pack3d-regression-tests.log`。
- `npm run web:build`：退出码 0；18 卡预览构建成功。见 `web-build.log`。

视觉验收尚未完成：`node tools/v173-web-check.cjs` 在启动浏览器时被环境拒绝，报 `hatch-chromium-sandbox: unshare: Operation not permitted`，未产生预览截图，未记为视觉通过。完整错误见 `browser-check.log`。该脚本已补齐桌面及四种手机尺寸的真实侧包点击、五色人物构图、撕包交接、Canvas 回退截图复验；需在允许启动 Chromium 的环境执行并目视检查。
