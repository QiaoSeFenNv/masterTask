v167 核验记录（2027-01-02）

构建徽标：`v167 · 18卡`  
构建标识：`v167-27023e5b`  
内容指纹（SHA-256）：`27023e5be569734fa4b17cc878c4c60aeca017e722c8ea85a65e71393207b370`  
源码快照提交：`ac753e18c3aac9ca7e2ab5cc8e86b26d3864c4bc`

本轮改动：

- 139：以标题、卡面、首屏信息和阅读入口作为一组排布，卡面上移；440/568/812/960 高度覆盖回归。卡面绘制与点击仍共用同一几何，未拥有卡仍锁住全文和寄语。
- 140：多张逐张确认后进入“本次收获”，展示本轮全部卡、完整名称和数量，重复角色分别保留；点“去今日”才离开。静置不跳张、不自动离开汇总，不重复请求或扣次；单张沿用原流程。覆盖 2/3/4 张、实际触摸及旧流程。
- 141：雅典娜特效档恢复静置动态，校准到现版 2:3 原画的头盔、猫头鹰双眼、肩甲和胸前宝石。支持离屏画布时，先与卡面合成再共用 3D 投影；同尺寸连续帧复用画布。仅合成的特效档启用；普卡、彩光档、背面不叠专属动态，关闭、离屏和减弱动效有回归覆盖。保留无离屏画布时的绘制回退。
- 176：20 包位使用苍蓝、绯红、翡翠、紫晶、鎏金五种封装，侧饰、封签纹样和配色可区分，计数与系列保持明确。Canvas 与 WebGL 使用同一绘制模块；网页和微信 Three.js 均验证仅共享五份包面与五份相应倒影，未新增角色图片请求。

验证：

- `node --test tools/*.test.cjs`：30 个测试文件全部通过，0 失败（tests.log）。
- 新增 v167 回归 10 项；首批 9 项在修改前复现失败，修改后通过；另补离屏材质复用和减弱动效检查。pack3d 回归新增网页/微信双版本五种材质共享检查，SE140 补实际触摸汇总退出。
- `npm run web:build`：退出码 0（build.log）。
- `node tools/preview-catalog-check.cjs`：构建徽标、指纹、入口、18 张角色图和实际目录检查通过（artifact-check.json）。
- `node --check tools/v167-web-check.cjs`：语法通过。

范围保护：对本轮起点源码逐文件/函数比对，146/149 涉及的现有撕法与加载提示保持原样；renderOpening/renderTear/renderTearFinish/paintPackArtStatus 完全相同。assets.js、packet-surface.js、PAG/撕包辅助模块、pack-flow.js、两端 host、server/src、TEAR_SWIPE 和 FLIP_MS 均未改（scope-check.json）。未打开或查看 announcement_tip 文件。

预览验收与发布尚未完成：当前环境启动 Chromium 报 sandbox_host_linux.cc / Operation not permitted；官方沙箱启动器也报 unshare / Operation not permitted。监听公网预览端口报 listen EPERM 0.0.0.0:4173。尚未收到现有公网地址或发布入口。因此本轮没有截图、没有公网指纹核对，不能声称视觉通过或公网已同步；此状态未以 se 确认为前置条件。

静态预览包：`roles-v167-27023e5b-preview.tar.gz`（含 manifest、18 卡图、版本化入口和可下载源码 Git 包）。后续具备发布入口时可上传其中的 preview 目录，并检查页面徽标及上方指纹。云浏览器可运行 `PREVIEW_URL=<公网地址> node tools/v167-web-check.cjs`；脚本覆盖桌面、短屏桌面、触屏、小屏触屏的 139/140/141/176 截图，保留截图后仍需逐项实看。
