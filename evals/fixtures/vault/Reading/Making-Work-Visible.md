---
title: Making Work Visible
author: Dominica DeGrandis
status: completed
rating: 4.5/5
finished: 2025-10-22
tags: [reading, kanban, flow, devops, project-management]
---

# Making Work Visible: Exposing Time Thieves to Optimize Work & Flow

Dominica DeGrandis 从精益看板（Kanban）和约束理论出发，揭示了技术团队最常见却最容易忽视的现象：**产能并不是被懒惰拖垮的，而是被“看不见的工作（Invisible Work）”和过高的在制品（WIP）悄悄偷走的**。

## 五大时间窃贼（The Five Thieves of Time）

全书开篇即点出吞噬团队交付速度与士气的五个核心“时间窃贼”：

1. **Too Much Work in Progress (WIP)**：同时开启过多任务，导致上下文频繁切换、代码审查堆积、阻塞滚雪球。
2. **Unknown Dependencies**：隐蔽的跨团队接口、审批、测试环境或第三方依赖，在开发半途才突然暴雷。
3. **Unplanned Work**：线上故障救火、临时插单、低质量交付引发的返工——最隐蔽且最具破坏力的窃贼。
4. **Conflicting Priorities**：缺乏统一排序，每个人手头都有多个“P0 最高优先级”，结果什么都推不动。
5. **Neglected Work**：长期无人维护的基础设施、过期分支、未清理的技术债，默默增加所有新功能的摩擦系数。

## 核心流度量指标与看板机制

- **Flow Metrics（流动指标）**：
  - **Cycle Time（周期时间）**：任务从开始处理到交付上线的时间。
  - **Lead Time（前置时间）**：从需求提出（进入队列）到最终交付的时间，包含排队等待。
  - **Throughput（吞吐量）**：单位时间内真正完成交付的工作项数量。
  - **WIP（在制品数量）**：已开始但尚未完成的工作项。根据 **Little's Law（利特尔法则）**：$\text{Avg Cycle Time} = \frac{\text{Avg WIP}}{\text{Avg Throughput}}$。想缩短交付周期，最立竿见影的方法不是催大家加班，而是限制 WIP。
- **Queue vs Active Columns**：看板列应当显式区分“Waiting / Ready”队列列与“Doing”执行列，否则真实阻塞会被“In Progress”的状态掩盖。
- **Cost of Delay（延迟成本）**：用经济损失随时间变化的曲线（如 Standard、Fixed Date、Urgent、Intangible 四类）决定调度顺序，而不是谁声音大听谁的。

## 五大时间窃贼应对矩阵

| 时间窃贼 | 典型表象 | 可落地的可视化与治理手段 |
| --- | --- | --- |
| 过多 WIP | 人均 4–5 个并行分支，PR 积压 | 设定显式 WIP Limit，优先完成已开始的右列卡片 |
| 未知依赖 | 开发完才发现等安全/DBA 排期 | 在看板上用红色阻塞标签标明依赖方与等待天数 |
| 计划外工作 | 周五下午突发线上回滚或临时插队 | 单独泳道追踪 Unplanned Work 占比，反向倒逼质量 |
| 优先级冲突 | 多个团队认为自己的需求最紧急 | 强制单列排序（Single Ranked Backlog）+ CoD 评估 |
| 被忽视的工作 | 升级工具链与清债永远被延后 | 明确分配固定容量比例（如每迭代 15% 维护额度） |

## 关键摘录

> "If you can't see it, you can't manage it. Making work visible exposes the hidden bottlenecks and queues that silently kill flow."

> "Stop starting, start finishing. Multitasking is the enemy of throughput."

> "Unplanned work is the silent killer of predictable delivery; it is almost always the symptom of earlier shortcuts."

## 个人反思与衔接

- **区分“高利用率”与“高流动性”**：当每个工程师都被塞满 100% 任务时，队列排队时间会呈非线性暴涨（排队论基本规律），这和 [[Thinking-in-Systems]] 中的存量拥堵完全一致。保留适量缓冲（Slack）才能保障整体流转效率。
- **看板不是管理工具，而是诚实工具**：我们团队曾把所有等待外部回复的任务全放在“开发中”，导致 Cycle Time 统计失真；拆出 Blocked 标记并统计阻塞原因后，跨组协调问题立刻浮出水面。参考 [[Knowledge/WIP-Limits]] 与 [[Accelerate]]。
- **个人任务管理同样适用**：限制个人同时推进的笔记或实验不超过两项，远比列几十个并行的待办更有效。
