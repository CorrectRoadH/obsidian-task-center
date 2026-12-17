---
tags:
  - redis
  - distributed-systems
  - high-availability
updated: 2026-05-11
---

# Redis Cluster 故障转移与脑裂规避

Redis Cluster 采用无中心化的去中心架构，通过 16384 个 Hash Slot 分布数据，并依托 Gossip 协议传播集群拓扑与节点健康状态。相比客户端直连分片方案，理解 `PFAIL -> FAIL` 判定链路与 Epoch 选举流程是保障秒级故障切换的关键。限流场景下的状态一致性可同时参考 [[Rate-Limiter-Algorithms]]。

> [!NOTE] 16384 个槽位的设计取舍
> Redis 心跳包消息头携带一张长度为 `16384 / 8 = 2048` 字节的位图（Bitmap）来声明节点负责的槽位；若槽位扩展到 65536，心跳包头会膨胀至 8KB，在百节点规模集群下显著增加 Gossip 网络开销。

## 1. 主观下线与客观下线状态机

当某个 Master 节点失联时，故障发现经历两个阶段：

1. **PFAIL（Possible Fail）**：节点 A 在 `cluster-node-timeout`（通常设为 `5000ms`~`15000ms`）内未收到节点 B 的 `PONG` 回复，将其局部标记为 `PFAIL`，并通过 Gossip 心跳向其他节点扩散。
2. **FAIL（Objective Fail）**：当超过半数持有槽位的主节点（Master）都将 B 报告为 `PFAIL` 时，节点 A 触发广播 `FAIL` 消息，全集群立即确认 B 下线并启动 Slave 升主流程。

```text
Master A 失联
   │  (exceeds cluster-node-timeout)
   ▼
[PFAIL] ──(Gossip 收集 >= N/2 + 1 个 Master 确认)──▶ [FAIL 广播]
                                                          │
   ┌──────────────────────────────────────────────────────┘
   ▼
Slave 延迟计算 (base_delay + random + rank * 1000ms) ──▶ 发起 FAILOVER_AUTH_REQUEST
```

## 2. Slave 选举与偏移量优先级

为尽量减少已确认写入的数据丢失，Slave 发起投票请求前会按自身复制偏移量（`repl_offset`）计算退避时间：偏移量越大的从节点延迟越短，越早拿到多数派主节点的选票并自增 `currentEpoch`。

| 参数 | 推荐生产配置 | 作用说明 |
| --- | --- | --- |
| `cluster-node-timeout` | `10000` (10s) | 过小易因 GC 抖动误切换，过大延长 RTO |
| `cluster-require-full-coverage` | `no` | 单个分片不可用时允许其余正常槽位继续服务 |
| `min-replicas-to-write` | `1` | 要求主节点至少拥有 1 个健康从节点才接受写 |
| `min-replicas-max-lag` | `10` | 结合上项限制异步复制窗口，收敛脑裂丢数 |

## 3. 脑裂场景与客户端重定向

当旧 Master 因网络分区被隔离但进程仍存活时，若客户端尚未刷新槽位映射（Slot Cache），仍可能把写请求发往旧 Master。一旦分区恢复，旧 Master 降级为新 Master 的 Slave 并执行全量同步，分区期间写入的数据将被直接覆盖。

配合应用层重连策略时，需要正确处理两类重定向错误：

- **`MOVED <slot> <ip>:<port>`**：槽位已永久迁移或故障切换完成，客户端必须刷新本地路由表并重试。
- **`ASK <slot> <ip>:<port>`**：槽位正在在线迁移（`MIGRATING` / `IMPORTING`）过程中，仅本次请求临时路由至目标节点，且必须先发送 `ASKING` 命令，不能更新本地缓存。

```go
// 客户端连接池刷新示例：避免并发请求同时触发全量 CLUSTER SLOTS 风暴
func (c *ClusterClient) handleMoved(err error) {
	if isMovedErr(err) {
		c.refreshGroup.Do("refresh-slots", func() (any, error) {
			return nil, c.reloadClusterSlots(context.Background())
		})
	}
}
```

> [!WARNING] 运维变更注意事项
> 执行在线缩容或主从手动切换（`CLUSTER FAILOVER`）时，应观察 `cluster_stats_messages_fail_received` 与客户端 `MOVED` 计数，详见 [[发布清单]] 中的缓存拓扑核对流程。若采用多语言 SDK，需确认其对 `READONLY` 路由与慢节点熔断的支持情况。
