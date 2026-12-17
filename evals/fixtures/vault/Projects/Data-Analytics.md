---
tags:
  - project
  - analytics
owner: "[[David-Zhang]]"
status: active
---

# Data Analytics 数据管道

负责业务事件埋点采集、Kafka 消费清洗与 ClickHouse 聚合看板。日常维护由 [[David-Zhang]] 协调，分区策略见 [[Kafka-Partition-Rebalancing]]。

## 任务清单（Dataview 风格为主）

- [ ] 升级数据库驱动 #analytics [scheduled:: 2026-05-17] [estimate:: 60m]
- [ ] 重构报表导出异步队列 #analytics [scheduled:: 2026-05-19] [estimate:: 90m]
- [ ] 排查移动端埋点偶发重复上报 #analytics [scheduled:: 2026-05-16] [estimate:: 45m]
- [ ] 补齐留存率 SQL 核对脚本 #analytics [estimate:: 50m]
- [ ] 等待业务方确认新版漏斗口径 #analytics #waiting [scheduled:: 2026-05-18] [estimate:: 20m]
- [x] 修复时区切换导致日报偏移 #analytics [completion:: 2026-05-13] [estimate:: 40m] [actual:: 35m]
- [x] 清理过期临时物化视图 #analytics [completion:: 2026-05-10] [estimate:: 30m] [actual:: 25m]
