---
tags:
  - meeting
  - w20
  - architecture
date: 2026-05-12
participants:
  - "[[Bob-Li]]"
  - "[[Carol-Wang]]"
  - "[[David-Zhang]]"
---

# 2026-05-12 双周架构评审会

- 时间：2026-05-12 14:30–16:00
- 主题：可观测性采样策略、PostgreSQL 膨胀治理与数据管道分区调整

## 讨论记录

### 1. OpenTelemetry 尾部采样（Tail Sampling）

- [[Carol-Wang]] 展示了灰度 Collector 的内存占用曲线：当前全量采集在高峰期单实例吃掉 3.8GB 内存，开启按错误率和 >500ms 慢请求尾部采样后可以降到 1.4GB 左右。
- 决定先在非核心服务试跑一周，参数整理进 [[OpenTelemetry-Distributed-Tracing]]。

### 2. 核心账单表 Autovacuum 调优

- 上周账单批处理后出现过短暂死元组堆积（原理见 [[PostgreSQL-MVCC-and-Vacuum]]）。
- [[Bob-Li]] 建议对 `billing_ledger` 表单独设置 `autovacuum_vacuum_scale_factor = 0.02`，并在低峰窗口观察膨胀率变化。

### 3. Kafka 消费组重平衡耗时

- [[David-Zhang]] 同步了 ClickHouse 写入链路的重平衡毛刺，准备切换为 CooperativeStickyAssignor 协议减少全停顿时间（参考 [[Kafka-Partition-Rebalancing]]）。

## 结论

- 本次评审均为中期架构方向讨论，不引入新的紧急发版阻塞项。
