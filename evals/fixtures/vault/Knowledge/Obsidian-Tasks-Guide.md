---
tags:
  - obsidian
  - workflow
  - productivity
updated: 2026-05-13
---

# Obsidian Tasks 与 Dataview 语法规范笔记

在日常工程知识库中，待办事项往往分散在日报、项目页与会议纪要中。Obsidian Tasks 与 Dataview 插件共用标准 Markdown 任务列表语法，并通过 Emoji 符号或内联属性（Inline Fields）扩展结构化元数据，便于后续聚合检索与排期计算。与自动化变更流程的配合可参考 [[发布清单]] 与 [[Git-Rebase-and-Bisect]]。

> [!IMPORTANT] 解析器边界约定
> 本篇文档仅用于记录语法规范与检索示例。按照知识库解析约定，文档正文中不得出现裸露的任务行，所有示例任务必须严格包裹在围栏代码块（Fenced Code Block）内，以免被任务聚合面板误采集。

## 1. Tasks Emoji 与 Dataview 内联字段对照

两种插件既可以混用，也可以按团队习惯二选一，常见字段约定如下表所示：

| 语义 | Tasks Emoji 写法 | Dataview 内联写法 | 说明 |
| --- | --- | --- | --- |
| 计划日期 (Scheduled) | `⏳ YYYY-MM-DD` | `[scheduled:: YYYY-MM-DD]` | 计划动手处理的时间 |
| 截止日期 (Due) | `📅 YYYY-MM-DD` | `[due:: YYYY-MM-DD]` | 硬性期限，逾期需高亮 |
| 预估耗时 (Estimate) | 无内置标准 | `[estimate:: 45m]` | 用于计算单日时间预算 |
| 优先级 (Priority) | `⏫` / `🔼` / `🔽` | `[priority:: high]` | 高、中、低三档排序依据 |
| 重复周期 (Recurrence) | `🔁 every week` | 不适用 | 完成后自动生成下一期 |

## 2. 标准任务行书写示例

下面这段 Markdown 示例展示了如何把标签（`#ops`、`#mobile`、`#work`）、计划日期与 Dataview 工时预估结合在同一条任务行中：

```markdown
- [ ] 演练灾备切换 #ops ⏳ 2026-05-15 [estimate:: 45m]
- [ ] 演示移动端筛选 #mobile [estimate:: 20m]
- [ ] 示例代码块任务 #work ⏳ 2026-05-14 [estimate:: 30m]
```

在实际项目中，建议将项目标签放在任务描述之后、日期与内联属性之前，这样无论使用纯文本正则 grep 还是插件视图，都能保持稳定的视觉对齐。

## 3. 常用查询块（Tasks Query & DataviewJS）

利用 `tasks` 代码块可以快速构建跨文件夹聚合面板，例如筛选本周未完成且排除归档目录的运维项：

```tasks
not done
scheduled on or before next sunday
path does not include Archive
tag includes #ops
sort by scheduled
```

如果需要统计各个标签的总预估工时或结合 Frontmatter 属性过滤，则可以使用 `dataview` 查询语法：

```dataview
TASK
FROM "Projects"
WHERE !completed AND contains(tags, "work")
GROUP BY file.link
SORT scheduled ASC
```

> [!TIP] 避免循环扫描与性能退化
> 当 Vault 中的 Markdown 文件超过数千篇时，尽量避免在全局查询中使用未限定的正则全文扫描（如无路径限制的 `description regex matches`）。优先结合文件夹路径（`path includes`）与标签索引，保持面板切换的即时响应；相关前端响应式布局设计可参考 [[CSS-Grid-and-Container-Queries]]。
