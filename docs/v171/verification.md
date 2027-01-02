# v171 回归记录

构建：v171-533fbe90。内容指纹：533fbe902d040b40cffdae8d1d08b4c6972bd5e27929bfa314473a146e4e3dc6。

- 209：搜索弹窗虽设置 rows=1，仍受到通用 textarea 的 min-height:110px 限制。现为单行 textarea 覆盖高度、最小高度、最大高度到 44px，并禁用手动拉高。今日手记继续使用原有 5 行、110px 最小高度和纵向调整大小。
- 210 / 197：合成卡原来沿用今日卡 76 设计像素的提交阈值；640px 预览约需拖动 130px，100px 鼠标拖动不会切卡。现于按下时记录合成卡宽度的 25% 为阈值，限于 28–48 设计像素，避免卡片尺寸及预览缩放放大切卡所需距离。保留方向判断、取消、主指针识别、纵向滚动和首尾边界；今日卡原有 14px 跟手 / 76px 提交参数未改。
- BUILD_TAG、主页面、构建 fallback、独立选包样张及当前版本测试断言同步到 v171。
- 本轮未修改 146/149 的原有实现，未修改服务端 seed/quota、TEAR_SWIPE 或 FLIP_MS；未读取 announcement_tip 文件。

验证：

- 新增 tools/v171.test.cjs，直接运行包含 18 项断言场景。修复前已复现 6 项失败：209 高度覆盖缺失、640px 预览的 pointer/legacy mouse 拖动和仅抬手坐标的拖动；修复后 18 项全部通过，详见 regression-tests.log。
- 回归覆盖 320×568、375×812、390×844、640×900、640×960；生产 wx-bridge → app 输入链路验证连续两次 100px 拖动、反向拖动、未交付移动帧就抬手，以及短距离、抖动、纵向、取消、副指针和首尾保护。库存不变；今日卡阈值保持原值。
- node --test tools/*.test.cjs：34 个测试文件全部通过，0 失败，详见 full-tests.log。
- npm run web:build：退出码 0，详见 web-build.log。
- node --check tools/v171-web-check.cjs 与相关文件 git diff --check：通过。

视觉复验未通过启动门槛：node tools/v171-web-check.cjs 在 Chromium 启动阶段报 sandbox_host_linux.cc:41 / Operation not permitted (1)，未进入页面，未生成截图。详见 browser-launch.log；不能据自动化逻辑测试宣称视觉验收完成。

在允许启动 Chromium 的环境运行 node tools/v171-web-check.cjs，可复验真实 44px 搜索框、切回手记高度、桌面及移动预览连续拖动，并输出截图与 browser-verification.json 到本目录。
