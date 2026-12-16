# 桌面查询与 2.0 迁移

用 `obsidian task-center` 查看帮助，动作遵循 Obsidian 的插件命名空间，如 `obsidian task-center:today`。用 `task-center:list done` 查完成记录，用 `task-center:done ref=...` 完成任务。放弃统一用 abandon，移除旧别名 drop。

## 范围和条数

- `task-center:list` 默认展示前 20 条可执行任务，包括进行中。只传 format 或 limit 不改变范围。显式筛选默认不截断，未指定状态时查可执行任务，按完成日期筛选时查完成记录。limit 是正整数。
- 旧脚本要导出全部记录请改用 `task-center:list all format=json`。all 包含所有原始任务行，包括祖先已终结的任务。六种原始状态（未开始、进行中、已完成、已放弃、已取消、自定义）按 status 精确匹配，英文取值见命令帮助。status=open 表示可执行任务，排除继承终态的子项。all 可与日期、标签等筛选组合。
- today、overdue、inbox 与 brief 共用互斥分组。排期或截止日已过的优先归逾期，余下任一日期是今天的归今日，其余无排期的归收件箱。只看排期用 scheduled=today 或 scheduled=unscheduled，只看截止日逾期用 past-deadline。week 和 tomorrow 按有效排期。快捷词可作独立动作或 list 的选项。next 按 brief 的 nextActions 排序，默认 5 条。
- text、compact、json 选择相同记录。text 截断时给出总数，compact 每行一个完整编号，JSON 成功时为数组。未知选项、冲突条件和歧义动作返回两行错误，首行为 error invalid_arg。脚本应检查输出，宿主退出码可能为零。

## 迁移范围

只变更桌面 CLI。看板、已保存视图、任务原文、持久化配置与写入级联规则保持原状。回退插件版本即可恢复原命令，调用方需要同步切回旧语法。

## 任务引用与重试

固定编号使用 uid: 前缀，路径行号只标识当前快照。带请求键创建及带版本条件累加见[找回任务](../task-board/use-case/workflow.md#identity)。写入下周采用设置中的下周首日，七天后用 +7d。

用 task-center:identify ref=tasks.md:L1 固定编号。show 和 list 的 JSON 提供 uid（如已固定）与 version。使用 actual ref=uid:… minutes=+5m if-version=… 防止在旧版本上累加。add text=Review key=weekly-01 在同一库的插件实例内串行去重，相同键复用已有任务，参数变化会报冲突。移除编号或删除任务后键可再次使用。

## 核对状态与日期（US-205c）

盘点全部待办用 `obsidian task-center:list status=open format=json`。查看历史任务或单查子任务时，用户能分清原文复选框与继承后的状态，避免把随父任务结束的子任务重新列为待办。

- `list` 和 `show` 的 JSON 保留原始 `status`，另给出 `effectiveStatus`。例如已完成父任务下未勾选的子任务返回 `status=todo` 和 `effectiveStatus=done`。筛选或截断隐藏父任务时结果一致。
- 文本复选框显示有效状态，差异标为 `raw=todo` 等。compact 保留原始状态列，差异时在末尾追加 `effective=done` 等。query-run JSON 沿用 status 表示有效状态、rawStatus 表示原始状态。
- 列表、详情与 query-run 文本中的任务日期按偏好显示，例如 `[scheduled:: 2027-11-20]` 或 `⏳ 2027-11-20`。JSON 日期保持 ISO，raw 和写入前后对照保留原文。切换设置不转换旧笔记。
