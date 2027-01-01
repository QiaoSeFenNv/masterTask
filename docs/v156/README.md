# v156 · 希腊 18 卡接入 + 153 完整卡名

2027-01-01。代码与自动验证已完成；预览截图和微信真机视觉验收仍待复测，不能据此标为视觉完成。

## 本轮行为

- shared/roles.json 从 2 卡测试池扩为立意清单中的 18 张，卡名使用“名称·属性”，首张为“普绪克×厄洛斯·正源之爱”。身份简介、属性、今日任务和揭晓台词按定版立意编写。
- 保留既有 athena、psycheeros 的 ID、前两个位置和 at-/pe- 任务 ID，库存、故事与旧记录继续按原 ID 解析；72 个任务步骤沿用现有任务数据结构。
- 今日抽卡、图鉴、合成共用同一份角色数据和卡图映射。合成页在大卡池下用左右箭头切换角色并显示序号，18 → 1 连续；仍保留单卡焦点。
- 修复 153：已拥有卡的图鉴详情在大卡上方绘制完整卡名，字号按宽度适配。未拥有详情的全名也按宽度适配。最长卡名无需省略号。
- 旧版 Web 预览中已保存的雅典娜记录保留次数、任务和库存，显示当前的“雅典娜·勇气”及身份文案。
- BUILD_TAG、预览入口和构建默认值升到 v156；当前构建为 v156-9ebfa35e。

## 资源与发布

18 张用户提供的 WebP 转为 768×1152 JPEG，Lanczos 缩放、quality=84、progressive、optimize，无裁切。卡面合计 4,598,678 字节（4.39 MiB），单张最大 326,975 字节（319.3 KiB）。未增加 game/assets 中的卡面；卡图继续由服务器托管。

仓库位置：static/cards/greek18-v156/01-psyche-eros.jpg 至 18-pothos.jpg。cards.json 包含逐卡名称、路径、尺寸、字节数和校验值。

- develop：使用本地 API 的 /static/cards/greek18-v156/ 路径。
- trial / release：使用既有卡图服务器 /cards/greek18-v156/ 路径。
- Web 预览：构建将 18 张卡面复制到 web/dist/cards/greek18-v156/，ROLE_BASE_URL 仅重定向角色图。包面、卡背和专属图层沿用各自路径。
- 上线时须把该资源目录同步到现有卡图服务器的 cards 根目录，并正常部署共享角色数据；本轮未向线上服务器上传或部署。使用新版本目录避免服务器长期缓存命中旧卡面。

## 验证证据

- node --test tools/*.test.cjs：22/22 个测试文件通过，0 失败，完整输出见 full-tests.log。
- 逐文件执行 node tools/对应文件.test.cjs 统计：339/339 个用例通过，0 失败，详见 test-results.json。
- 新增 greek18.test.cjs 的 6 个用例覆盖：18 个定稿名称/立意、前后端/小游戏数据一致、72 个唯一任务 ID、18 张 JPEG 尺寸和体积、各环境 URL、真实 18 卡池可抽到全体、刷新稳定、旧记录名称更新、三个入口逐张使用正确卡面、合成身份与档位规则。
- 153 用例先复现“未绘制卡名”再验证修复：18 张 × 4 种高度（568/667/812/844），全名在原画上方、安全区内，避开关闭按钮。
- npm run web:build：成功，18 roles，v156-9ebfa35e。
- 使用实际静态 HTTP handler 逐张读取构建卡图：18/18 返回 200、image/jpeg，与 static/cards 中的文件逐字节相同。受容器端口限制，该项通过内存 HTTP 连接执行，并非浏览器视觉验收。
- 已查看压缩后的雅典娜图片；这只能验证图片观感，不替代预览截图。

旧两卡交互测试显式使用两卡夹具，新增套件单独验证真实 18 卡池；服务器测试适配既有 10 张候选数，预览保持既有 9 张候选数。计数测试改为选择实际已拥有卡，避免随机抽到另一张时把锁定详情误作已拥有详情。

对本轮前快照逐文件比对：server/src 全部未变，TEAR_SWIPE、FLIP_MS 及撕包/轮播实现未变。139/140 测试仅更新版本断言；没有推进 139/140/141 暂停项或 146/149 未定项。

## 改动文件

数据与小游戏：

- shared/roles.json
- game/data/roles.js（由 tools/sync-roles.cjs 同步）
- game/js/config.js
- game/js/assets.js
- game/js/role-lines.js
- game/js/render.js
- static/cards/greek18-v156/ 下 18 张 JPEG

Web 与构建：

- web/main.js
- web/index.html
- web/pack3d.html
- web/preview-api.js
- tools/build-web.cjs
- web/dist/（重新生成的预览及 18 张卡面）

测试与复测工具：

- tools/greek18.test.cjs（新增）
- tools/greek18-web-check.cjs（新增）
- tools/animation.test.cjs
- tools/collection.test.cjs
- tools/draw-count.test.cjs
- tools/fusion.test.cjs
- tools/pag-reveal.test.cjs
- tools/parallax-card.test.cjs
- tools/role-video.test.cjs
- tools/se139.test.cjs（版本断言）
- tools/se140.test.cjs（版本断言）
- tools/story.test.cjs
- docs/v156/README.md、cards.json、test-results.json、full-tests.log

## 复测方法

1. 运行 npm run web:build，再运行 npm run web:preview，在浏览器打开 http://127.0.0.1:4173/，确认显示 v156。
2. 今日正常选包、撕包、揭晓，检查卡名与卡面对应；向下滚动核对身份/今日任务立意。抽卡机会和扣次沿用原逻辑。
3. 图鉴确认总数为 18，向下滚动到最后一张；未拥有卡维持卡背。打开已拥有卡详情，检查完整名称，重点复测“普绪克×厄洛斯·正源之爱”。
4. 合成页用左右箭头切换，确认可遍历 18 张、18 → 1 回环，当前卡名与原画一致；有两张普卡时正常合成一张彩光卡。
5. 在 390×844、320×568 以及微信开发者工具/真机复查标题不压原画、按钮不重叠、图片可以加载。

可在有可启动 Chromium 的环境运行自动截图与真实指针复测：

    PAG_BROWSER=/实际/Chrome路径 node tools/greek18-web-check.cjs

脚本只在独立浏览器预览中放入 18 张普卡夹具，不修改服务器。它检查图片加载、合成页实际点击遍历、首尾回环，并输出 390/320 宽度下的图鉴首尾、完整长名详情、合成、今日截图到 docs/v156/。此脚本在当前容器中尚未完成执行，不能声称已经通过。

当前环境：TCP listen 返回 EPERM；Chromium 使用现有浏览器域策略启动后，在 crashpad setsockopt 报 Operation not permitted。自动截图脚本退出 1，未生成预览截图。视觉验收保留为待复测。
