# 命令行契约

命令注册在 Obsidian 内置插件命名空间下，调用形式为 `obsidian task-center:<命令> key=value ...`。运行 `obsidian task-center` 输出全部命令与参数清单，帮助与实际实现保持一致。

## 查询与统计命令

- **列表查询**：`task-center:list` 默认返回前 20 条可执行任务（包含未开始与进行中）。显式传入筛选条件时默认不截断；传入 `all` 导出全部原始任务行（含已终结祖先下的子任务）。
- **快捷动作**：`today`、`tomorrow`、`week`、`inbox`、`overdue`、`next` 可作为独立动作或 `list` 选项。`today`、`overdue`、`inbox` 与 `brief` 共用互斥分组（排期或截止已过归逾期，余下任一日期在今天归今日，其余无排期归收件箱）；仅查截止逾期使用 `past-deadline`；`next` 默认返回前 5 条推荐任务。
- **筛选参数**：支持 `scheduled=` / `done=`（`today`、`tomorrow`、`yesterday`、`week`、`next-week`、`month`、`next-month`、`unscheduled`、`YYYY-MM-DD`、`FROM..TO`）、`status=open|todo|in_progress|done|dropped|cancelled|custom`、`tag=`、`search=`、`overdue`、`past-deadline`、`has-deadline`、`parent=<ref>`、`limit=<正整数>`。排期按[有效排期](../../concepts.md#effective-scheduled)计算，`week` 范围跟随全局一周起始日。
- **单条详情**：`task-center:show ref=<ref>` 输出完整原文、状态、各日期、标签、估时与实际耗时、父子任务编号、标题摘要与 `version`。
- `list` 和 `show` 的 `parent_id` 指向最近的任务祖先，无任务祖先时为 `null`。父任务的 `children_ids` 包含跨普通列表分组的直接子任务。
- **简报、复盘与统计**：
  - `task-center:brief [today=] [limit=] [format=json]`：按逾期、今日、未排期候选三组输出数量、样例与可直接执行的后续命令，不遗漏排期或截止落在今天及以前的任何未完成任务。
  - `task-center:review [today=] [days=7] [limit=] [format=json]`：输出今天与最近 N 天的完成、放弃、拖期任务及估时与实际耗时对比。
  - `task-center:stats [days=7] [from=] [to=] [group=] [format=json]`：统计滚动窗口内的实际/估时比例与按标签耗时排行；`group=` 按子串汇总同类标签。

## 写入命令

所有写入命令遵循[任务格式规范](../task-format/format.md)的格式风味与字节级保留规则，执行修改后输出每条受影响行的引用、标题、`before` 与 `after`。自然语言日期（中英文如 `tomorrow`、`friday`、`周六`、`next week`、`下周`、`+7d`）先转为 ISO `YYYY-MM-DD` 再写入。英文星期使用全称，不区分大小写；中英文星期都指今天之后最近的那一天，当天的星期名指下一周的同一天。

- `add text= [to=] [tag=] [scheduled=] [deadline=] [estimate=] [parent=] [stamp-created=true|false] [key=]`：默认写入今日日记；指定 `parent=` 时追加为目标任务的子任务。
- `schedule ref= date=` / `deadline ref= date=`：设置排期或截止日期，`date=null` 清空。
- `done ref= [at=]` / `undone ref=` / `abandon ref=`：切换状态并按父子规则级联，清理旧状态日期。
- `actual ref= minutes=` / `estimate ref= minutes=`：设置耗时（如 `45m`、`1h30m`）或按最新文件内容增减（`+30m`、`-15m`，最低到 0）；`estimate` 传 `minutes=null` 清除。
- `tag ref= tag=#x [remove=true|false]`：增删完整标签，不误伤子级标签。
- `rename ref= title=`：仅改标题，保留所有字段与块引用。
- `nest ref=A under=B`：将 A 连同子树移至 B 下方（支持跨文件），清空 A 自身排期以继承 B 的有效排期。
- `identify ref=`：为任务写入并返回持久的[固定编号](../../concepts.md#task-uid)。

## 视图管理命令

视图命令与看板共用同一套存储与[视图查询 DSL](../../dsl/zh.md)校验规则，均按稳定视图 `id` 定位：

- `query-list [hidden=true] [format=json]`、`query-show id=`、`query-run id= [view=list|week|month] [anchor=] [format=json]`。
- `query-create dsl=`（别名 `query-save`）、`query-update id= dsl=`、`query-rename id= name=`、`query-copy id= [name=]`、`query-hide id= hidden=true|false`、`query-delete id=`、`query-set-default id=<id>|null`。

## 引用、幂等与并发安全

- **引用解析**：`ref=` 接受 `path:Lnn`、标题摘要或 `uid:...`。行号偏移时按身份校验找回目标，绝不猜测写入其他行；跨文件 `nest` 后，移动前的行号仍指向同一任务，可安全重试；复制导致重复编号时拒绝写入。
- **幂等**：状态设定类命令（`schedule`、`deadline`、`done`、`undone`、`abandon`、`tag`、`estimate`、`rename`、`nest`、固定值 `actual` 与视图管理命令）在目标已是期望状态时返回 `ok ... unchanged` 且不写文件。
- **防重复新建与乐观锁**：`add` 传入 `key=` 在同一插件实例内串行去重，同键参数冲突时报错；累加 `actual` 传入来自 `show format=json` 的 `if-version=`，版本不匹配时拒绝写入。

## 输出格式与错误码

- `format=text`（默认）、`format=compact`（每行一条带完整编号）、`format=json`（结构化数据）选中完全相同的记录集合。
- 失败时输出两行：首行为英文 `error <code>`，次行为跟随 Obsidian 语言的处理说明。因宿主退出码可能为零，脚本必须检查首行是否为 `error`。

| 错误码 | 含义 |
| --- | --- |
| `not_found` | 找不到目标任务或视图 |
| `ambiguous_slug` | 标题摘要命中多条任务，返回候选列表不猜测 |
| `missing_arg` | 缺少必填参数 |
| `invalid_arg` | 参数值非法、选项拼错或条件冲突 |
| `invalid_date` | 日期无法识别或不存在 |
| `invalid_query` | 视图 DSL 非法，指出具体区域与字段 |
| `daily_notes_missing` / `daily_notes_folder_missing` | Daily Notes 未启用或未配置文件夹 |
| `write_conflict` | 目标行被外部修改、版本号过期或编号重复 |
| `nest_partial` | 跨文件嵌套已写入新位置但删除原行失败，输出新旧位置供恢复 |

## 核对状态与日期（US-205c）

盘点全部待办用 `obsidian task-center:list status=open format=json`。查看历史任务或单查子任务时，用户能分清原文复选框与继承后的状态，避免把随父任务结束的子任务重新列为待办。

- `list` 和 `show` 的 JSON 保留原始 `status`，另给出 `effectiveStatus`。例如已完成父任务下未勾选的子任务返回 `status=todo` 和 `effectiveStatus=done`。筛选或截断隐藏父任务时结果一致。
- 文本复选框显示有效状态，差异标为 `raw=todo` 等。compact 保留原始状态列，差异时在末尾追加 `effective=done` 等。query-run JSON 沿用 status 表示有效状态、rawStatus 表示原始状态。
- 列表、详情与 query-run 文本中的任务日期按偏好显示，例如 `[scheduled:: 2027-11-20]` 或 `⏳ 2027-11-20`。JSON 日期保持 ISO，raw 和写入前后对照保留原文。切换设置不转换旧笔记。
