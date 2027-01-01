# v161 核验记录

构建：v161-5731c67a

源码快照提交：7e142968dbac97b66eaee149b1361df8eec8bb9c

页面展开构建说明后可下载 source.7e142968dbac.bundle。此提交在下载包的 source 分支中，可独立克隆核对。

~~~sh
git clone source.7e142968dbac.bundle roles-v161
git -C roles-v161 rev-parse HEAD
cd roles-v161
node tools/build-web.cjs
~~~

自动化验证已确认克隆源码与本次源码相同，重建得到同一个源码提交、游戏 bundle 和构建编号。

| 问题 | 本轮处理 |
| --- | --- |
| 161 | 页面显示源码快照的真实 Git commit，并提供 Git bundle 下载；克隆、源码比对及重建一致性测试通过。提交位于下载包的 source 分支。 |
| 162 | 取消在按下时生效；抬起消耗原手势。两次取消、跨倒计时松手后不发奖、不占名额、不跳页；随后完整观看两次可累计到4次。 |
| 163 | 画布 pointerdown/mousedown 显式聚焦，释放构建说明 SUMMARY 的焦点；方向键沿用箭头相同的有界选卡逻辑。 |
| 164 | 18张已拥有/未拥有详情均展示系列、完整可展开简介与寄语。未拥有保留卡背；普绪克原有12章长篇仍按拥有状态解锁。 |
| 165 | 重置确认明确列出抽卡记录、图鉴收集、卡牌库存、合成进度。 |
| 166 | 完播领奖只更新次数，停留原页，可连续观看第二次。 |
| 167 | 2027-01-01 节日标记为元旦 +1。 |
| 168 | 逐张改写18张简介，去掉统一开头与两处拗口表达；任务ID、任务内容与抽卡池顺序保留。 |
| 169 | 18张详情统一使用同一手势提示常量；未拥有提示明确故事与寄语可读。 |

全量测试24个文件通过，0失败；web:build通过。另验证生成包的真实目录/API，以及1/2/3/4次机会的选包、横撕、逐张揭晓流程。详见 tests.log、artifact-check.json、direct-pack-artifact-check.json。

**视觉验收待复测。** Chromium在启动时因环境权限终止，未产生预览截图。不能据此标记视觉项通过。可在允许启动浏览器的环境运行：

~~~sh
PAG_BROWSER=/path/to/chrome node tools/v161-web-check.cjs --no-build
PAG_BROWSER=/path/to/chrome node tools/build-identity-web-check.cjs --no-build
~~~

复测优先：抽卡首屏可用2 → 取消两次仍可用2且视频名额不变 → 完播两次可用4；合成页从构建说明返回点击画布空白后按左右键；检查390/320宽详情、寄语、重置弹窗与构建下载入口。

本轮未处理暂停的139/140/141，未改服务端种子/次数逻辑、TEAR_SWIPE或FLIP_MS。
