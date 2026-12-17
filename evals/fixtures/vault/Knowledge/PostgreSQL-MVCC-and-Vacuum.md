---
tags:
  - database
  - postgresql
  - internals
updated: 2026-05-10
---

# PostgreSQL MVCC 与 Vacuum 机制笔记

PostgreSQL 通过 Multi-Version Concurrency Control（MVCC）实现读写互不阻塞，但在高并发更新场景下，Dead Tuple 膨胀与 Transaction ID（XID）回卷是线上最常见的稳定性隐患。本文结合生产排障经验整理关键概念与调优参数，相关磁盘日志机制可对照 [[SQLite-WAL-Mode]] 阅读。

> [!IMPORTANT] 核心原理
> PostgreSQL 的 `UPDATE` 本质上是 `DELETE + INSERT`：旧版本元组（Tuple）不会原地覆盖，而是通过 `xmax` 标记失效并由后续的 `VACUUM` 回收空间。

## 1. Tuple 隐藏列与可见性判断

每条堆表记录（Heap Tuple）头部都包含若干系统隐藏字段，用于 Snapshot 隔离级别下的可见性判定：

| 字段 | 含义 | 典型值 / 说明 |
| --- | --- | --- |
| `xmin` | 插入该版本元组的事务 ID | 事务提交后对后续快照可见 |
| `xmax` | 删除或更新该元组的事务 ID | `0` 表示当前仍为活跃最新版本 |
| `ctid` | 物理位置 `(page_no, item_id)` | HOT 更新失效时会指向新元组链 |
| `t_infomask` | 提交状态位掩码（Hint Bits） | 避免每次都回查 `pg_xact` CLOG |

在排查长事务导致表膨胀时，可以直接查看 `xmin` 与 `ctid` 的分布趋势：

```sql
SELECT xmin, xmax, ctid, id, updated_at
FROM orders
WHERE id = 1048576;

-- 检查阻碍 Dead Tuple 回收的最老事务与复制槽
SELECT pid, usename, state, backend_xid, backend_xmin,
       now() - xact_start AS xact_age,
       left(query, 80) AS query_preview
FROM pg_stat_activity
WHERE backend_xmin IS NOT NULL
ORDER BY age(backend_xmin) DESC;
```

> [!WARNING] 长事务与复制槽陷阱
> 即使是一个只读的 `REPEATABLE READ` 长事务，或者处于 `active = false` 状态的逻辑复制槽（Replication Slot），都会把全局 `RecentGlobalXmin` 钉死在历史位置，导致所有表上的 `autovacuum` 无法清理该 XID 之后的 Dead Tuple。

## 2. VACUUM vs VACUUM FULL

日常运维必须严格区分在线清理与锁表重建：

1. **Standard `VACUUM`**：仅将 Dead Tuple 标记为可复用空间（更新 FSM 与 Visibility Map），不向操作系统归还磁盘空间，几乎不阻塞业务读写（仅在截断尾部空页时尝试短暂获取 `AccessExclusiveLock`，且超时会自动让步）。
2. **`VACUUM FULL`**：按新表重写整个堆文件并重建全部索引，全程持有 `AccessExclusiveLock`，会彻底阻塞读写，且需要额外一倍磁盘余量。生产环境遇到严重膨胀时，优先使用 `pg_repack` 替代。

## 3. Autovacuum 与 XID Wraparound 防护

PostgreSQL 的 XID 为 32 位无符号整数（约 42 亿，实际可用窗口约 21 亿）。当表的 `age(relfrozenxid)` 逼近 `autovacuum_freeze_max_age`（默认 `200,000,000`）时，系统会强制触发 anti-wraparound vacuum。

对于高频更新的核心订单表，建议按表级单独调优，而非全局盲目调小阈值：

```sql
ALTER TABLE orders SET (
  autovacuum_vacuum_scale_factor = 0.02,
  autovacuum_vacuum_threshold = 5000,
  autovacuum_analyze_scale_factor = 0.01,
  autovacuum_vacuum_cost_limit = 2000
);
```

## 4. 关键监控指标与发布检查

在版本变更或大批量数据订正前（参考 [[发布清单]]），建议提前核对以下指标：

- `n_dead_tup / (n_live_tup + 1)` 持续超过 `0.2` 且 `last_autovacuum` 长期未更新，需排查 `autovacuum_max_workers` 是否被大表占满。
- `age(relfrozenxid)` 超过 `150,000,000` 时应提前介入，避免在业务高峰期被动触发强力 Freeze 抢占磁盘 IOPS。
- 索引同步清理受 `maintenance_work_mem` 限制；内存过小会导致单次 `VACUUM` 多次全表扫描索引（Multi-pass index vacuuming）。

> [!TIP] HOT Update 优化
> 如果更新的列没有建立任何索引，且当前 Data Page 仍有足够空闲空间（可通过调整表级 `fillfactor = 80` 预留），PostgreSQL 会触发 Heap-Only Tuple（HOT）更新，免去索引条目追加，显著减轻 `VACUUM` 压力。
