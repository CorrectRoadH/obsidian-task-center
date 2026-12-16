# 每日查询

## 用户目标

用户在桌面终端快速核对今天、逾期与收件箱任务，并在不同输出格式之间获得一致的结果与安全的错误拦截。

## 起始状态

Obsidian 桌面端已启用 Task Center 与 CLI，仓库包含超过 20 条涵盖未开始、进行中、已完成与已放弃状态的父子任务。

## 完整路径

1. 运行 `obsidian task-center:today`，并与 `obsidian task-center:list today format=compact` 及 `obsidian task-center:brief` 的今日组核对任务编号。 {#today-parity}
   三者返回的今日任务一致；昨天排期而今天截止的任务只出现在逾期组，无排期而今天截止的任务只出现在今日组。
2. 运行 `obsidian task-center:next` 并与 `brief` 的推荐排序核对。 {#next-order}
   返回前 5 条推荐任务，顺序与简报一致。
3. 分别运行 `obsidian task-center:list`、`obsidian task-center:list format=json` 与 `obsidian task-center:list all format=json`。 {#default-and-all}
   前两条返回相同的前 20 条可执行任务；带 `all` 返回全部原始任务行，数量等于六种原始状态的并集。
4. 传入拼错的参数、冲突条件，或给 `list done` 附加写入参数。 {#reject-invalid}
   命令返回两行错误（首行 `error invalid_arg`），不触发任何文件写入。
5. 在父任务和子任务之间插入两层普通列表，用 `show` 分别查询子任务及其父任务。 {#task-parent}
   子任务返回父任务的编号，父任务的直接子任务中包含该子任务。将分组移至顶层后，子任务的 `parent_id` 为 `null`。
