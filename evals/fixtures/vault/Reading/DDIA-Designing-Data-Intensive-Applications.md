---
title: Designing Data-Intensive Applications
author: Martin Kleppmann
status: completed
rating: 5/5
finished: 2025-11-18
tags: [reading, distributed-systems, databases, architecture]
---

# Designing Data-Intensive Applications (DDIA)

数据密集型应用系统设计的百科全书级作品。全书从单机存储引擎一路讲到分布式共识与衍生数据系统（Derived Data），核心主线是如何在 **Reliability（可靠性）**、**Scalability（可扩展性）** 与 **Maintainability（可维护性）** 之间做权衡。

## 核心章节摘要

### Part I: Foundations of Data Systems
- **第 1–2 章：数据模型与查询语言**：比较了关系模型、文档模型与图模型在多对多关系、Schema 演进（Schema-on-read vs Schema-on-write）和局部性（Data Locality）上的取舍。
- **第 3 章：存储与检索**：系统拆解了面向 OLTP 的两大家族——以追加写为核心的 **LSM-Tree / SSTable**，以及以原地更新为核心的 **B-Tree**；同时对比了行存与面向 OLAP 的列式存储（Column-Oriented Storage）。更底层的实现细节可交叉参考 [[Database-Internals]]。
- **第 4 章：编码与演化**：阐述前向兼容与后向兼容在滚动升级中的意义，对比 JSON/XML 与 Protobuf/Avro 等二进制编码在字段标签演化上的差异。

### Part II: Distributed Data
- **第 5–6 章：复制与分区**：涵盖主从复制中的 Read-your-writes 与 Monotonic reads 异常、多主冲突解决（LWW 与 CRDT）、无主复制（Dynamo 风格 Quorum $W + R > N$），以及 Range Partitioning 与 Hash Partitioning 的热点（Hot Spot）处理。
- **第 7 章：事务**：细致区分 Read Committed、Snapshot Isolation（MVCC）、Write Skew 与 Serializable（2PL、SSI）。
- **第 8–9 章：分布式系统的麻烦与共识**：指出不可靠网络、时钟漂移（NTP 与 TrueTime）与进程暂停（GC Pause）会让“直觉上的同步”彻底失效，进而引出 Linearizability、Total Order Broadcast 与 Raft/Paxos 共识。延伸阅读 [[Knowledge/Distributed-Consensus]] 与 [[Knowledge/Isolation-Levels]]。

### Part III: Derived Data
- **第 10–12 章：批处理、流处理与数据系统未来**：提出用 **System of Record** 与 **Derived Data**（缓存、索引、物化视图）的视角重构应用架构，Event Sourcing 与 CDC（Change Data Capture）成为连接状态与事件的桥梁。

## 存储与一致性对比速查

| 维度 | 方案 A | 方案 B | 核心权衡 |
| --- | --- | --- | --- |
| 存储引擎 | LSM-Tree（RocksDB / Cassandra） | B-Tree（InnoDB / PostgreSQL） | 写吞吐高但有 Compaction 放大 vs 读延迟稳定且事务锁粒度成熟 |
| 一致性模型 | Linearizability（线性一致性） | Causal Consistency（因果一致性） | 强实时序保证但受 CAP 约束 vs 弱全局序但容忍分区且低延迟 |
| 并发控制 | 2PL（悲观锁） | SSI（可串行化快照隔离） | 阻塞开销大、易死锁 vs 无锁读高并发、冲突时回滚重试 |

## 关键摘录

> "The only thing that is constant in software is change, and data systems must be designed to evolve gracefully over time."

> "Linearizability is a recency guarantee on reads and writes of a register; serializability is an isolation property of transactions."

> "Derived data systems are often much easier to reason about when treated as deterministic functions of an immutable log."

## 个人思考与实践映射

1. **别把“事务”当成黑盒**：业务中常见的超卖、重复扣款往往发生在 Read Committed 或未加防线的 Snapshot Isolation 下（典型的 Write Skew）。审查关键资金与配额链路时，必须明确写明所依赖的隔离级别与唯一约束。
2. **用不可变日志思考同步问题**：跨服务对账与搜索索引同步，与其靠双写加补偿，不如围绕 CDC + 幂等消费者建立单一事实源（[[Knowledge/Event-Driven-Architecture]]）。
3. **复杂系统的演进视角**：DDIA 强调用简洁原语组合复杂系统，这与 [[Philosophy-of-Software-Design]] 中控制认知复杂度的思路不谋而合，也和 [[Designing-Software-Architecture]] 对质量属性（Quality Attributes）的权衡一致。
