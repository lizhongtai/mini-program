# 小程序 AI 功能完整备份与一键恢复指南

> **说明**：本目录位于 `mini-program/docs/ai-backup/`，`project.config.json` 已配置 `packOptions.ignore` 忽略 `docs` 目录，因此备份文件**不会**被打包上传到微信审核。

## 已备份内容（含微信深度合成合规「AI生成」显著标识）

1. `pages/ai-chat/` — AI 小助手问答页（已内置顶部/气泡底/输入栏底显著「AI生成」声明）
2. `pages/student-analysis/` — AI 档案分析页（已内置「AI生成」徽标与底部声明）
3. `components/sk-ai-bot/` — AI 动态机器人头像组件
4. `utils/ai-intent.js` — 本地意图解析工具
5. `snapshots/` — 移除 AI 前的 `app.json`、`tab-home.index.wxml`、`student-detail.wxml` 原始快照

## 后续重新上线 AI 功能的恢复步骤

待完成「深度合成 - AI问答」类目与算法备案资质后，按以下 4 步即可 1 分钟无损恢复：

1. 将 `pages/ai-chat`、`pages/student-analysis` 复制回 `mini-program/pages/`；
2. 将 `components/sk-ai-bot` 复制回 `mini-program/components/`；
3. 将 `utils/ai-intent.js` 复制回 `mini-program/utils/`；
4. 对照 `snapshots/` 恢复以下 3 处入口：
   - `app.json`：`pages` 数组中补回 `"pages/student-analysis/student-analysis"` 和 `"pages/ai-chat/ai-chat"`；
   - `components/tab-home/index.wxml`：在顶栏 `<view slot="left" class="tb-l">` 中补回 `.tb-ai`（AI 小助手入口）；
   - `pages/student-detail/student-detail.wxml`：在底部 `.sd-footbar` 中补回 `goAnalysis`（「AI 档案分析」按钮）。
