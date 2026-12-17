---
tags:
  - sqlite
  - database
  - storage
updated: 2026-05-10
---

# SQLite WAL 模式原理与并发调优

SQLite 默认采用回滚日志（Rollback Journal / `DELETE` 模式），写入期间会直接锁定整个数据库文件并阻塞所有并发读请求。对于本地桌面端应用、CLI 工具以及高读低写的边缘服务，启用 Write-Ahead Logging（WAL）模式可以让读操作与单写操作彻底并发执行。类似多版本并发与清理回收思路可对照 [[PostgreSQL-MVCC-and-Vacuum]]。

> [!NOTE] WAL 模式下的三个文件
> 开启 WAL 后，同一目录下会伴随出现 `<db>-wal`（追加写日志）与 `<db>-shm`（基于 mmap 的共享内存索引，记录各连接可见的最大帧位置）。切勿在进程运行时手动删除 `-wal` 或 `-shm` 文件，否则会导致未合并提交丢失或数据库损坏。

## 1. 读写并发与 Snapshot 隔离

在 WAL 模式下，写入事务不再原地覆写主数据库文件（`.db`），而是把修改后的整页（Page）顺序追加到 `-wal` 文件末尾：

1. **读连接（Reader）**：开始读事务时记录当前 `-wal` 中最新已提交事务的帧号（`mxFrame`）。查询某一页时，先查 `-shm` 索引，若存在不超过 `mxFrame` 的新版本则从 `-wal` 读取，否则直接读取主数据库文件。
2. **写连接（Writer）**：同一时刻仍然只允许一个写事务，但写操作只需顺序追加 `-wal`，完全不会阻塞正在进行的旧快照读事务。

## 2. 推荐生产 PRAGMA 初始化配置

每个新建数据库连接打开后都应主动设置关键 PRAGMA（部分参数如 `journal_mode` 会持久化到库文件头，但 `busy_timeout` 与 `synchronous` 属于连接级配置）：

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;       -- WAL 模式下 NORMAL 即可防进程崩溃丢数（断电风险极低）
PRAGMA busy_timeout = 5000;        -- 写锁冲突时自动退避等待最多 5000ms，避免立即报 SQLITE_BUSY
PRAGMA cache_size = -64000;        -- 负值按 KB 计，分配约 64MB 页缓存
PRAGMA foreign_keys = ON;
```

## 3. Checkpoint 机制与 WAL 无限膨胀排查

随着写入累积，`-wal` 里的有效页需要通过 Checkpoint 回写回主 `.db` 文件，否则磁盘占用持续增长且读索引退化。

| Checkpoint 模式 | 行为说明 | 是否阻塞其他连接 | 典型使用时机 |
| --- | --- | --- | --- |
| `PASSIVE` | 尽量回写未被活跃读快照占用的帧 | 否 | 后台自动触发（默认每满 1000 页） |
| `FULL` | 等待当前写锁并阻塞新写直到现有读结束 | 阻塞写，不阻塞老读 | 低峰期整理日志 |
| `RESTART` | 在 `FULL` 基础上额外等待老读完成，重置 WAL 指针 | 阻塞新读新写至完成 | 控制 `-wal` 文件头复用 |
| `TRUNCATE` | 回写完成后将 `-wal` 物理截断为 0 字节 | 同 `RESTART` | 备份打包或空间回收 |

```sql
-- 排查或手动触发截断回写，返回 (busy, log_frames, checkpointed_frames)
PRAGMA wal_checkpoint(TRUNCATE);
```

> [!WARNING] 长读事务引起的 Checkpoint 饥饿
> 与 PostgreSQL 的长事务类似，只要有一个只读连接长期持有未提交的 `SELECT` 事务不放，Checkpoint 指针就无法越过该连接启动时的帧位，后续所有新写入只能不断追加到 `-wal` 尾部，导致 `-wal` 膨胀至数 GB。应用中务必保证读事务快进快出，并在读写分离连接池里限制单次查询超时。
