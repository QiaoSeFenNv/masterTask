# v160 / 161 构建标识

本轮只处理 161 的版本标识说明，并将 BUILD_TAG 及当前版本断言升为 v160。构建产物：`v160-a2142109`，位于 `web/dist/`。代码修复与自动验证已完成，截图视觉验收仍待复测。

## 标识关系

测试反馈中的 `v159-98c75b56` 是版本号加预览内容指纹；`98c75b56` 不是 Git commit。反馈中的 `adc7c39` 是同步提交号，两种标识不能直接比较。当前本地仓库无法解析 `adc7c39`，因此没有将它写成未经核实的构建来源。

- 全站徽标继续显示 `v160 · 18卡`；点击或键盘聚焦后按 Enter 可展开构建说明，移动端也能查看。
- 说明分别标注完整构建号、SHA-256 内容指纹、构建时 Git 源码基线，以及是否含未提交改动；同时解释同步提交与内容指纹的关系。
- 当前源码基线为 `eb0c6f5dd578c591d38854df812a6c4db0b783ed`，含未提交改动；该值表示构建时的基线，不代表未提交源码已收录到此 commit。
- 页面、运行目录和 manifest 共用同一份构建元数据。静态 HTML 预先包含说明，运行入口也会用当前目录元数据设置徽标和说明。
- 内容版本还包含入口 HTML、构建脚本及源码基线，避免仅说明或来源发生变化却复用旧资源名。
- 同步后生成的新 commit 不会回写已构建的静态产物；如需以同步仓库的 HEAD 为源码基线，应在该仓库重新运行 `npm run web:build`。

## 验证

- `node --test tools/*.test.cjs`：23 个测试文件通过，0 失败，见 `full-tests.log`。新增回归覆盖无 Git 信息、干净/已修改/新增源码、生成目录不干扰来源状态，以及实际产物的徽标与元数据一致性。
- `npm run web:build`：退出 0，见 `web-build.log`。
- `node tools/preview-catalog-check.cjs`：退出 0，见 `artifact-check.json`；使用实际构建入口与 bundle，确认徽标、展开说明、目录、manifest 一致，运行资源校验及 18 张角色图请求通过。此项是产物运行校验，不是截图验收。
- 本轮修改文件的 `git diff --check` 通过。

## 视觉待复测

`PAG_BROWSER=/opt/meta-chromium/chrome node tools/build-identity-web-check.cjs --no-build` 在页面加载前失败：Chromium crashpad `setsockopt: Operation not permitted`，见 `visual-check.log`。未生成或声称通过本轮截图。

该脚本准备检查 1280、390、320 宽度下今日、日历、图鉴、合成页的徽标和展开说明、键盘操作及刷新后的标识一致性。可在允许启动 Chromium 的环境执行。人工复测时打开预览并刷新，点击 `v160 · 18卡`，确认构建号为 `v160-a2142109`、明确注明“不是 Git commit”，且源码基线与 manifest 一致。

151 帧未验证；139/140/141 保持暂停。服务端 seed/配额逻辑、TEAR_SWIPE 和 FLIP_MS 未作本轮修改。
