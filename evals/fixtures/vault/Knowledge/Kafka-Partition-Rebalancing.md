---
tags:
  - kafka
  - messaging
  - distributed-systems
updated: 2026-05-12
---

# Kafka Consumer Group Rebalance 与稳定性治理

在 Kafka 消费链路中，Rebalance（重平衡）用于在 Consumer Group 成员增减或 Topic 分区数变化时重新分配 Partition 所有权。但在大消费组或长耗时处理场景下，频繁且漫长的 Stop-The-World 式 Rebalance 会导致消费堆积飙升与重复消费。链路追踪上下文注入可配合 [[OpenTelemetry-Distributed-Tracing]] 实施，限流防护可对照 [[Rate-Limiter-Algorithms]]。

> [!WARNING] 最常见的假死诱因
> 消费者线程在一次 `poll()` 拉取到批量消息后，如果单批业务处理耗时超过了 `max.poll.interval.ms`（默认 5 分钟），Broker Coordinator 会认为该消费者已卡死并将其踢出消费组，触发全组 Rebalance；更糟的是，该批次处理完提交 Offset 时会失败，导致下一轮其他实例重复消费同一批消息。

## 1. Eager Rebalance vs Cooperative Sticky 策略

传统的 `Range` 或 `RoundRobin` 分配器采用 Eager（急切）协议：只要触发 Rebalance，组内**所有**消费者必须先撤销自己手里全部 Partition，暂停消费直到全员重新分配完毕。

自 Kafka 2.4 引入 `CooperativeStickyAssignor`（协作粘性分配器）后，重平衡过程变为渐进式：

| 分配策略 | 撤销方式 | 粘性保留 | 适用建议 |
| --- | --- | --- | --- |
| `RangeAssignor` | 全局 Stop-The-World | 否 | 仅适合多 Topic 精确按分区号对齐场景 |
| `StickyAssignor` | 全局 Stop-The-World | 尽量保留原分配 | 早期版本替代默认策略 |
| `CooperativeStickyAssignor` | 仅增量撤销需迁移的分区 | 是，未受影响分区持续消费 | **生产首选**，大幅降低毛刺 |

## 2. 生产核心参数配置示例

同时启用静态成员资格（Static Membership）可以在应用滚动重启或短暂网络抖动期间免去无谓的 Rebalance：

```properties
# 消费者组升级建议配置
partition.assignment.strategy=org.apache.kafka.clients.consumer.CooperativeStickyAssignor

# 静态成员 ID（通常绑定 Pod 固定 hostname，如 StatefulSet 实例名）
group.instance.id=order-consumer-0
session.timeout.ms=45000
heartbeat.interval.ms=3000

# 降低单次拉取批量，保证单批处理远小于 max.poll.interval.ms
max.poll.records=100
max.poll.interval.ms=300000
```

注意从旧的 Eager 策略在线升级到 `CooperativeStickyAssignor` 时，需先执行一次过渡滚动发布（配置双协议逗号分隔列表 `CooperativeStickyAssignor,RangeAssignor`），待全员升级完毕后再移除旧策略，具体变更步骤应写入 [[发布清单]]。

## 3. 避免消费端阻塞的工程模式

1. **计算与拉取解耦（慎用异步提交）**：若单条消息涉及外部第三方 HTTP 调用或复杂 IO，不要直接在 `poll()` 主循环内同步阻塞；可将特定 Partition 的消息投递到内部固定分区队列交由工作线程池处理，同时通过 `consumer.pause(partitions)` / `resume()` 控制背压（Backpressure），避免未处理完就提前错误提交 Offset。
2. **明确心跳线程与 Poll 线程职责**：Kafka 0.10.1+ 已将心跳（`heartbeat.interval.ms`）剥离到独立后台线程，因此心跳超时通常是进程被 JVM Full GC 冻结（STW）或网络断连；而 `max.poll.interval.ms` 超时几乎百分百是业务逻辑慢或死锁。
3. **死信队列（DLQ）兜底**：对于解析失败或永远无法成功处理的毒丸消息（Poison Pill），达到最大本地重试次数后必须投递至 `<topic>.dlq` 并推进 Offset，绝不能让单条坏数据无限阻塞整个分区。
