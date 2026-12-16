# AI Agent 日常工作流

## 用户目标

AI Agent 或脚本在不直接编辑原始 Markdown 文件的前提下，可靠完成快速记事、一天收尾复盘与事后补记，并在重试与并发场景下避免重复或错位写入。

## 起始状态

Obsidian 桌面端已运行并开启 CLI，Daily Notes 已配置文件夹，仓库内存在待处理任务。

## 完整路径

1. **快速记下一件事**：运行 `obsidian task-center:add text="检查发布清单" tag='#work' scheduled=明天 estimate=30m key=capture-01`。 {#quick-capture}
   任务写入今日日记末尾，输出新编号与写入行；使用相同 `key=capture-01` 重试时复用已创建任务，不产生重复行。
2. **固定编号与带版本记耗时**：运行 `obsidian task-center:identify ref=Tasks/Inbox.md:L42` 获取 `uid:...`，再运行 `obsidian task-center:show ref=uid:... format=json` 读取 `version`，执行 `obsidian task-center:actual ref=uid:... minutes=+15m if-version=<version>`。 {#safe-log-time}
   耗时按最新文件内容累加并输出改前后两行；使用过期 `if-version` 重试时返回 `error write_conflict`。
3. **一天收尾与复盘**：依次对已完成任务执行 `done`、对未完成任务执行 `schedule date=明天`，再运行 `obsidian task-center:review days=1`。 {#end-of-day}
   已完成任务写入完成日期（重复执行 `done` 返回 `unchanged`），复盘输出今日完成、放弃、拖期与估时准确度汇总。
4. **事后补记已完成任务**：运行 `add` 新建任务，随后用返回编号执行 `actual minutes=40m` 与 `done at=2026-05-15`。 {#backfill-done}
   新任务以指定完成日期与实际耗时记录在日记中，并计入对应日期的复盘统计。

## 结果与边界

| 场景 | 预期结果 |
| --- | --- |
| 同一 `key` 传入不同任务参数 | 报错拒绝，不创建第二条任务 |
| 重复编号存在于多处笔记 | 按 `uid:` 写入返回 `error write_conflict`，不猜测目标 |
| 跨文件 `nest` 删除原行失败 | 返回 `error nest_partial` 并输出新旧位置，保留双方不丢任务 |
