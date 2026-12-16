# 终端任务命令行

终端任务命令行把 Task Center 的全部任务查询、写入、复盘与视图管理能力注册到 Obsidian 内置 CLI（仅桌面端，需开启 CLI），供脚本与 AI Agent 与工作台共享同一批纯 Markdown 任务。

## 你可以做什么

- 快速查看今天、明天、本周、逾期、未排期任务与每日简报。
- 安全执行新建、改期、改截止、完成、取消完成、放弃、记耗时、改标签、重命名与跨文件嵌套。
- 使用[固定编号](../../concepts.md#task-uid)、重试键与版本条件保证 Agent 自动化写入的幂等与并发安全。
- 查询、校验并管理已保存的[视图](../../concepts.md#view)与[视图查询 DSL](../../dsl/zh.md)。

## 上手

1. 确认 Obsidian 桌面端已运行且启用 CLI，运行 `obsidian task-center` 查看全部可用命令与参数。
2. 运行 `obsidian task-center:today format=compact` 或 `obsidian task-center:brief` 查看当前待办与可执行后续命令。
3. 使用返回的任务编号执行写入，例如 `obsidian task-center:schedule ref=Tasks/Inbox.md:L42 date=tomorrow`，核对输出中的改前与改后行。

## 范围与规范

- 完整命令参数、输出格式、引用规则、幂等与并发保护、错误码见[命令行契约](cli.md)。
- 每日查询核对见[每日查询](use-case/daily.md)。
- 典型自动化工作流（快速记事、一天收尾、事后补记、安全并发写入）见[AI Agent 日常工作流](use-case/agent-workflow.md)。
- 配套 AI Skill 可通过 `npx skills add CorrectRoadH/obsidian-task-center` 安装。
