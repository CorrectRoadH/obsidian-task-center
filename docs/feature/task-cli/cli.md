# 桌面查询命令

运行 `obsidian task-center:list` 查看前 20 条待办（含进行中）。仅传 limit 或文本格式仍查待办。显式筛选沿用原范围，不自动截断。加 all 查看所有状态，done 查看已完成，done=日期 按完成日期查询。limit 为正整数，截断时显示总数。

`obsidian task-center:today` 等同于 `obsidian task-center:list today`。today、tomorrow、week 按有效排期，inbox 按未排期，overdue 按截止日早于今天，均限待办。快捷条件可搭配标签、搜索和条数，不能与矛盾的排期或状态混用。`obsidian task-center:next` 返回 brief 的 nextActions，默认 5 条，可传 limit 和 format。

text 展示树和详情，compact 每行一条，均保留完整编号。format=json 返回数组，普通 list 保留原筛选语义和字段，无筛选时包含历史状态。next 的 JSON 元素与简报一致。

宿主传入的未知参数、非法格式和冲突条件返回两行错误，首行为 `error invalid_arg`，日期错误为 `error invalid_date`。脚本需检查输出，宿主退出码可能为零。
