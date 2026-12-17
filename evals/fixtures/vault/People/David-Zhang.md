---
title: David Zhang（张伟）
role: Data Engineering Lead - Data-Analytics Pipeline
team: Data Platform
email: david.zhang@example.com
slack: "@david.z"
timezone: Asia/Shanghai (UTC+8)
tags:
  - people
  - data-engineering
  - analytics
updated: 2026-12-09
---

# David Zhang（张伟）

数据工程负责人，带队维护公司 `Data-Analytics` 实时与离线数仓管道（Kafka → Flink → ClickHouse / Iceberg + dbt）。对业务指标口径一致性和 Schema 变更向后兼容有极强的执念，最怕上游业务库毫无预警地改字段类型或删枚举值。

## 核心管辖范围

- **实时埋点与事件总线**：客户端与服务端行为埋点接入、Schema Registry 校验、实时指标看板（支撑 [[Alice-Chen]] 关注的移动端 2.0 留存与崩溃漏斗）。
- **离线数仓与数据治理**：T+1 经营报表、AB 实验置信度计算引擎、冷热数据分层归档。
- **合规脱敏落地**：与 [[Frank-Wu]] 协同推进 PII（个人可识别信息）字段在数仓落地前的单向哈希与加密掩码处理。

## 跨团队合作指南

| 合作场景 | 注意事项与约定 |
| --- | --- |
| 新增业务埋点 | 必须提前在数据字典里提交字段定义（事件名、类型、枚举说明），禁止“先随便上报再说” |
| 业务库表结构变更 | 凡是被 CDC（Debezium）同步到数仓的核心表，改字段前必须至少提前 3 天通知数据组并同步 [[Bob-Li]] |
| 临时取数需求 | 周一至周四提工单说明**业务决策背景 + 所需粒度**；拒绝“帮我拉一份全表数据看看”的无边界请求 |
| 管道延迟处理 | 遵循 [[Oncall-Escalation-Matrix]] 中数据链路分级标准，由 [[Carol-Wang]] 协助监控 SLA |

## 近期协作纪要

### 2026-12-04：移动端 2.0 埋点 Schema 冻结
- 与 [[Alice-Chen]]、[[Eve-Lin]] 共同过完了 Release v3 的核心事件表（共 42 个关键事件），重点统一了 `session_id` 与 `device_tier` 字段命名，解决过去 Web 端与移动端各叫各的导致漏斗拼不上的老问题。
- 约定以后每次大版本上线前，必须在 [[发布清单]] 里完成至少 24 小时的预发环境埋点自动校验（Zero Schema Errors）。

### 2026-11-15：ClickHouse 查询慢 SQL 治理
- Web 工作台内置的实时统计面板因为用户自由筛选跨度超过 90 天，偶发拖慢整个分析集群。
- 和 [[Eve-Lin]] 配合把超过 30 天的查询自动路由到预聚合宽表（Materialized View），P99 响应时间从 6.8 秒降到 280 毫秒，成本也省了两台计算节点。

## 个人备忘

- 客制化键盘发烧友，书桌上放着一把阳极红 65% 套件，平时和他在群里经常交流轴体润轴和卫星轴调教（[[Mechanical-Keyboard-Builds]] 里写的 TX AP 卫星轴就是他推荐的）。
- 如果找他查某个指标为什么和预期对不上，先把具体 SQL 口径和样本用户 ID 发过去，他能十来分钟帮你定位到是埋点漏报还是时区截断问题。
