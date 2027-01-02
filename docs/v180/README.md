# v180 修复与复核

构建：v180-b5c02461

内容指纹：b5c02461c1fa64eafd8961e29f3576095e3cefc266294ab52cd92ee472af152f

- 248：宽屏选包/撕包使用实际画布，缩小上下空白并保留完整封边；详情右栏补入现有故事段落；今日任务靠上、原简介和寄语位于其下、行动区靠下。矮宽屏右栏滚动时左侧大卡保持尺寸，分享入口始终可用。
- 249：18 张角色的今日任务均有悬挂编号 01；正文逐字保留现有任务源。
- 246：20 包各有独立颜色、名称与徽记，Canvas/WebGL/倒影使用相应包面；3D 包面保持 256×512，撕包交接仍沿用原设备分档。
- 242 残留：锁定详情解锁说明与简介有独立行距；未解锁正文和寄语仍不展示。

普绪克文案、角色/故事源与撕包编排文件已按本轮修改前指纹确认未变；146/149 的设备分档与交接策略保留。

验证：全量测试 43/43 文件通过，web:build 通过；新增 21 项页面回归及 3 项 3D/坐标回归。完整日志见 full-tests.log、build.log，原始失败复现见 red-regressions-detail.log。

已用最终构建生成 43 张 Canvas 截图并查看关键场景，元数据见 verification.json。可优先查看 desktop-248-packPick.png、desktop-248-tear.png、desktop-237-detail.png、desktop-242-today-multi.png、phone-249-task.png、desktop-242-locked-detail.png、246-all-20-sleeves.png。

环境限制：浏览器沙箱启动被 unshare 权限拒绝。截图来自最终预览 bundle 的真实 Canvas2D 绘制命令，经 Cairo 重放；实际浏览器的 WebGL 栅格与微信真机输入尚未复测。
