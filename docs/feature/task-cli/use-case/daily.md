# 每日查询

运行 `obsidian task-center:today`，核对今天排期的待办和进行中任务。用 `obsidian task-center:list today format=compact` 得到相同编号。运行 `obsidian task-center:next`，顺序与简报中的下一步一致。

准备超过 20 条待办和一条完成记录。无参数列表应提示截断，`list all` 和未筛选 JSON 能找到完成记录。把 scheduled 拼错后应看到错误，不能返回全库列表。
