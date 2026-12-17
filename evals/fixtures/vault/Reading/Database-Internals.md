---
title: Database Internals
author: Alex Petrov
status: completed
rating: 4.5/5
finished: 2026-01-12
tags: [reading, databases, storage-engines, distributed-systems]
---

# Database Internals

如果说 [[DDIA-Designing-Data-Intensive-Applications]] 帮你建立了数据系统的宏观地图，Alex Petrov 这本 *Database Internals* 就是拿着放大镜拆开引擎盖：前半部分专讲单机存储引擎（Storage Engines），后半部分专讲分布式协调（Distributed Systems）。

## 全书结构与章节摘要

### Part I: Storage Engines（第 1–7 章）
- **第 1–2 章：B-Tree 基础与页布局**：数据库页（Slotted Page）如何在定长页内管理变长记录、页分裂（Page Split）与合并，以及磁盘随机 I/O 与顺序 I/O 的物理代价差异。
- **第 3–4 章：文件格式与 B-Tree 并发**：深入讲解 B+Tree、Write-Ahead Log（WAL）与 Shadow Paging 的崩溃恢复语义；并发控制方面介绍了 **Latch Crabbing**（锁耦合）和 B-Link Tree 如何减少根节点锁竞争。
- **第 5–6 章：事务与并发恢复**：剖析 ARIES 恢复协议（Analysis、Redo、Undo 三阶段）以及 Steal / No-Force 缓冲池策略如何在性能与持久性间取得平衡。
- **第 7 章：Log-Structured Storage（LSM-Tree）**：详细分析 MemTable、WAL、SSTable、Bloom Filter 与多种 Compaction 策略（Size-Tiered vs Leveled Compaction），量化写放大（Write Amplification）、读放大（Read Amplification）与空间放大（Space Amplification）的三角博弈（RUM Conjecture）。

### Part II: Distributed Systems（第 8–14 章）
- **第 8–10 章：故障检测与领导者选举**：介绍 Phi Accrual Failure Detector（相较固定超时的自适应心跳检测）、Gossip 协议的传播收敛速度，以及 Bully 与 Raft 风格的 Leader Election。
- **第 11–14 章：复制、共识与分布式事务**：覆盖 Dynamo 风格的 Hinted Handoff 与 Read Repair、Anti-Entropy Merkle Tree 校验、Paxos/Raft 状态机复制，以及 2PC 与 Calvin/Spanner 风格分布式事务的阻塞缺陷与优化路径。

## 存储引擎数据结构对比

| 结构 / 机制 | 读写特征 | 主要代价 | 典型代表 |
| --- | --- | --- | --- |
| B+Tree（原地更新） | 点查与范围扫稳定 $O(\log_B N)$ | 随机写导致页分裂与 WAL 双写 | PostgreSQL, InnoDB |
| LSM-Tree（Size-Tiered） | 写入极快，仅顺序追加 | 空间放大严重（Compaction 峰值翻倍） | Cassandra (STCS) |
| LSM-Tree（Leveled） | 空间占用可控、读放大较低 | 跨层合并带来较高写放大 | RocksDB, LevelDB |
| Hybrid / WiscKey | Key-Value 分离减少重写 | 范围扫描需二次随机读 Value Log | BadgerDB, RocksDB BlobDB |

## 关键摘录

> "Every storage engine optimizes for a specific subset of the RUM conjecture: Read overhead, Update overhead, and Memory (or space) overhead."

> "Failure detection in distributed systems is fundamentally probabilistic; we can only trade off false positives against detection latency."

> "B-Trees and LSM-Trees are not strictly opposites—modern engines increasingly borrow ideas from both sides, such as buffered B-Trees and partitioned LSM levels."

## 个人思考与工程启示

- **排查存储慢查询的新维度**：过去看慢 SQL 只看执行计划和索引命中率；读完第 5–7 章后，理解了 Checkpoint 刷盘抖动、LSM L0 层堆积引发的 Write Stall、以及 Bloom Filter 假阳性率对点查 IOPS 的直接影响。详见 [[Knowledge/LSM-Tree]] 与 [[Knowledge/Write-Amplification]]。
- **WAL 与业务幂等设计**：数据库依靠 LSN（Log Sequence Number）确保 Redo 幂等，这与分布式消息消费中利用单调递增版本号做状态机去重本质同源。
- **阅读门槛提示**：Part I 的细节密度极高，建议配合 RocksDB 或 BoltDB 的源码片段一起对照阅读；Part II 与 [[DDIA-Designing-Data-Intensive-Applications]] 第 8–9 章互为补充，后者重直觉与取舍，本书重算法步骤与状态流转。
