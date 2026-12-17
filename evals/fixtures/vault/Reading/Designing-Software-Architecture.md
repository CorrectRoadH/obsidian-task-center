---
title: Designing Software Architectures
author: Humberto Cervantes, Rick Kazman
status: completed
rating: 4/5
finished: 2026-03-04
tags: [reading, software-architecture, design-methods, quality-attributes]
---

# Designing Software Architectures: A Practical Approach

相比偏重分布式原理的 [[DDIA-Designing-Data-Intensive-Applications]] 和偏重代码微观组织的 [[Philosophy-of-Software-Design]]，这本由 CMU/SEI 背景作者撰写的书聚焦于一个经常被跳过的中间环节：**如何系统化、可追溯地从需求推导出软件架构设计（ADD 方法论）**。

## 核心方法论与章节摘要

### 第 1–3 章：架构驱动力（Architectural Drivers）
- **架构是关键决策的集合**，设计围绕四类驱动力展开：
  1. **Design Purpose**：明确是绿地项目、老系统演进还是参考架构探索。
  2. **Quality Attributes**：可用性、性能、可修改性、安全性、可测试性——**质量属性而非功能需求决定软件结构**。
  3. **Primary Functional Requirements**：核心用例主路径。
  4. **Constraints**：团队技能栈、合规要求、既有平台与交付时间窗。
- **质量属性场景**：拒绝空洞的“高可用、高性能”，改用 **Source → Stimulus → Artifact → Environment → Response → Response Measure** 六元组量化指标（如“正常负载下 P99 响应 < 150ms”）。

### 第 4–7 章：ADD 3.0 迭代设计循环
1. **Review Inputs**：确认并排序本次迭代要处理的架构驱动力。
2. **Establish Iteration Goal**：挑选当前最棘手的少数核心驱动力。
3. **Choose Elements to Refine**：确定本轮细化哪个模块或子系统。
4. **Choose Design Concepts**：从参考架构、架构模式（Layered, Event-Driven）与战术（Heartbeat, Circuit Breaker, Caching）中筛选方案。
5. **Instantiate & Define Interfaces**：分配职责、定义接口契约与数据流向。
6. **Sketch Views & Record ADR**：绘制视图并记录决策依据（Why A over B）。
7. **Analyze Current Design**：对照驱动力检查缺口，决定是否进入下一轮迭代。

### 第 8–10 章：敏捷组织中的架构落地
- 强调借助 Walking Skeleton 增量演进架构，避免回到瀑布式前期过度设计（BDUF），并正视团队结构（Conway's Law）对模块边界的约束。

## 质量属性与典型架构战术对照

| 质量属性 | 核心关注点 | 常用架构战术（Tactics） | 常见冲突与权衡 |
| --- | --- | --- | --- |
| Availability（可用性） | 故障检测、隔离与快速恢复 | 心跳检测、主备切换、熔断降级、幂等重试 | 增加同步复制复杂度，可能牺牲延迟与一致性 |
| Modifiability（可修改性） | 控制变更局部性、减少连锁修改 | 语义内聚、信息隐藏、发布-订阅解耦、适配层 | 过多间接层会带来序列化开销与调用追踪难度 |
| Performance（性能） | 资源需求与资源争用控制 | 批处理、异步队列削峰、索引与多级缓存 | 缓存引入数据一致性维护难题与内存成本 |
| Security（安全性） | 抵抗未授权访问与审计可追溯 | 最小权限、边界鉴权、输入校验、加密隔离 | 额外握手与审计日志可能影响延迟与开发便利 |

## 关键摘录

> "Functional requirements are rarely what make architecture hard; quality attributes and constraints are what drive structural decisions."

> "A quality attribute without a measurable scenario is just a wish, not an engineering requirement."

> "Record your design rationale while the context is still fresh; six months later, nobody remembers the rejected alternatives."

## 个人反思

- **先写量化场景，再画架构图**：技术选型争论往往源于双方假设的吞吐量与容错要求不同。用六元组场景先对齐数字，80% 的争论会自然消失（详见 [[Knowledge/Quality-Attributes]] 与 [[Knowledge/ADR]]）。
- **ADD 3.0 与敏捷并不矛盾**：每次迭代只挑选“最痛的 2–3 个驱动力”做结构推演，并配合 [[Accelerate]] 推崇的松耦合与持续交付验证假设。
- **重视 ADR 沉淀**：架构图只展示结果，ADR 才保留约束、备选方案与放弃原因，避免后来者重复踩坑（参考 [[The-Staff-Engineers-Path]]）。
