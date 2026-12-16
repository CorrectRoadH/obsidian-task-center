# 发版与门禁

本页定义 Task Center 的版本号约定、CI 预检门禁、发布资产与来源证明要求。

## 版本与标签

- 发版标签采用严格 semver 格式（例如 `2.2.0`），不带 `v` 前缀，不带预发布后缀。
- 每次发版同步更新 `manifest.json` 与 `versions.json`，声明当前插件版本所需的最低 Obsidian 版本。
- 构建产物（`main.js`）不提交回 `main` 分支，只作为 GitHub Release 的发布资产附带。

## 预检门禁

GitHub Actions 是正式检查入口。PR、推送到 `main` 与发版标签均调用同一份预检工作流，全部通过后才允许发布：

- 类型检查、Lint、单元测试与全部端到端测试分片并行运行。
- 每个端到端测试文件在隔离的 Ubuntu runner 上恰好运行一次，新增测试文件自动纳入矩阵，任一分片失败均阻止发布。
- 升级兼容性门禁使用固定历史配置样本验证旧视图迁移、保存、重载与 CLI 读写。
- 完整覆盖矩阵见[CI 测试矩阵](../../ci-test-matrix.md)。

## 发布资产与来源证明

- 每个 GitHub Release 附带 `main.js`、`manifest.json`、`styles.css` 三个独立资产，且在发布完成前核验三个资产均可公开下载。
- 发布流程为三个标准资产生成 GitHub artifact attestation，供维护者与用户通过 GitHub CLI 校验来源与完整性。
- Release 说明自动按 conventional commit 前缀从 PR 与关闭的 Issue 汇总生成，维护者可手动补充。
