---
title: Engineering RFC Guidelines（技术 RFC 写作与评审规范）
tags:
  - reference
  - architecture
  - rfc
  - engineering
created: 2026-04-12
updated: 2026-11-30
reviewers: "[[Bob-Li]] / [[Carol-Wang]]"
---

# Engineering RFC Guidelines（技术 RFC 写作与评审规范）

凡是涉及跨团队接口变更、引入新中间件/存储引擎、核心链路架构重构、或预估开发工作量超过 **2 人周** 的技术方案，动工写业务代码前必须先提交一份 RFC（Request for Comments）。写清楚为什么做、不做什么、怎么回滚，能省掉 80% 联调阶段的返工。

## 标准 RFC 文档结构模板

1. **元信息头（Metadata）**：作者、状态（`Draft` / `In Review` / `Accepted` / `Rejected`）、目标上线版本（如 Release v3）、关联产品 PRD、建议评审人。
2. **背景与问题定义（Context & Problem Statement）**：用 3–5 句话说清当前痛点与量化基线（例如：“目前搜索 P99 延迟为 820ms，大租户索引重建期间 CPU 打满导致频繁 503”）。
3. **目标与非目标（Goals & Non-Goals）**：
   - **Goals**：可衡量的成功指标（如 P99 < 150ms、零停机迁移）。
   - **Non-Goals**：明确本期刻意不解决的问题，防止需求蔓延（[[Alice-Chen]] 评审时必看此节）。
4. **备选方案对比（Alternatives Considered）**：至少列出 2 个方案并给出对比表（复杂度、成本、运维负担、长期演进空间），说明为什么淘汰其他方案。
5. **详细设计与数据流（Detailed Design）**：
   - 核心架构图/时序图、接口契约（请求/响应结构及错误码需符合 [[API-Error-Code-Standards]]）。
   - 数据库 Schema 变更与数据迁移/双写回填方案。
6. **可靠性、安全与可观测性（Reliability, Security & Observability）**：
   - 失败模式分析：下游超时、队列积压、缓存击穿时如何降级？
   - 权限校验与 PII 脱敏策略（涉及新增用户数据采集需抄送 [[Frank-Wu]]）。
   - 监控指标、告警阈值（配合 [[Oncall-Escalation-Matrix]]）与埋点事件（配合 [[David-Zhang]]）。
7. **发布与回滚计划（Rollout & Rollback Plan）**：Feature Flag 设计、灰度放量步骤及一键回滚验证方法。

## 评审流程与时间线

| 阶段 | 动作说明 | 建议耗时 |
| --- | --- | --- |
| 1. 起草与预沟通 | 作者完成 Draft，先和直接上下游（如 [[Bob-Li]] 或 [[Eve-Lin]]）私下走查核心难点 | 2–3 天 |
| 2. 公开征求意见 | 发到 `#eng-rfc` 频道，开放异步批注，**强制预留至少 48 小时阅读期**后再开评审会 | 2 个工作日 |
| 3. 同步评审会（30–45min） | 会上**不念文档全文**，默认全员已读，直接针对未收敛的争议点（Open Questions）拍板 | 45 分钟 |
| 4. 定稿归档 | 吸收评审意见补充决议记录（Decision Log），状态改为 `Accepted` 后方可排期开发 | 1 天 |

## 常见驳回原因（评审避坑指南）

- **“唯方案论”**：只写自己想用某个新技术（比如直接上 Kafka 或引入新向量库），却没说清楚为什么现有 Postgres/Redis 扛不住，且未评估运维人力成本（[[Carol-Wang]] 一票否决重灾区）。
- **缺少向后兼容与回滚路径**：上线过程中新老节点必定共存数十分钟，没有写清楚灰度期双版本兼容和紧急回滚后脏数据怎么处理的方案，一律打回重改。
- **忽略性能基线**：声称“性能大幅提升”却没有任何当前 QPS、包体大小或压测数字支撑。
