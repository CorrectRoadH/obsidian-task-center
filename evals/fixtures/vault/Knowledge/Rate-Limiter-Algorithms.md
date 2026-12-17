---
tags:
  - distributed-systems
  - rate-limiting
  - redis
updated: 2026-05-10
---

# 限流算法对比与分布式 Redis 实现

限流（Rate Limiting）是保护后端服务免受突发流量冲击、恶意爬虫刷接口以及下游雪崩的第一道防线。单机限流适合作为进程内最后一道兜底保护，而集群级配额控制则通常依托 Redis Lua 脚本实现原子扣减。高可用拓扑与主从故障切换影响见 [[Redis-Cluster-Failover]]，Go 并发原语参考 [[Go-Concurrency-Patterns]]。

> [!IMPORTANT] 单机与分布式限流的协同
> 不要把所有限流压力全部打到集中式 Redis：一旦 Redis 集群出现网络抖动，业务网关可能反被限流查询拖垮。成熟做法是“**本地令牌桶（快速拦截明显超限） + Redis 分布式精确配额 + Redis 故障时 Fail-Open 降级**”。

## 1. 四种经典算法对比

| 算法 | 原理简述 | 突发流量处理 | 临界点突刺问题 | 内存复杂度 |
| --- | --- | --- | --- | --- |
| 固定窗口 (Fixed Window) | 按整分钟/整秒计数清零 | 差 | **存在**（窗口交界处可翻倍放过 2x 流量） | `O(1)` |
| 滑动日志 (Sliding Log) | ZSet 记录每次请求时间戳 | 精确控制 | 无 | `O(N)`（高 QPS 内存爆炸） |
| 滑动窗口 (Sliding Window) | 将大窗口拆为多个小格子加权统计 | 较平滑 | 极小（取决于子格子粒度） | `O(K)`（K 为格子数） |
| 令牌桶 (Token Bucket) | 恒定速率向桶补充令牌，允许桶内余量突发 | **支持可控突发** | 无（受桶容量 `capacity` 封顶） | `O(1)` |

## 2. 令牌桶 Redis Lua 原子实现

传统 `GET -> 计算 -> SET` 在并发下必然出现竞态超卖；使用 Redis 单线程执行 Lua 脚本（并将时间戳作为参数传入或使用 `redis.call('TIME')`）可确保读-算-写绝对原子：

```lua
-- KEYS[1]: rate_limit:<key>
-- ARGV[1]: capacity (桶最大容量)
-- ARGV[2]: refill_rate (每秒补充令牌数)
-- ARGV[3]: now_ms (当前毫秒时间戳)
-- ARGV[4]: requested (本次扣减令牌数)
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local requested = tonumber(ARGV[4])

local data = redis.call("HMGET", key, "tokens", "last_ts")
local tokens = tonumber(data[1])
local last_ts = tonumber(data[2])

if tokens == nil then
  tokens = capacity
  last_ts = now
else
  local elapsed = math.max(0, now - last_ts) / 1000.0
  tokens = math.min(capacity, tokens + elapsed * rate)
  last_ts = now
end

local allowed = 0
if tokens >= requested then
  tokens = tokens - requested
  allowed = 1
end

redis.call("HMSET", key, "tokens", tokens, "last_ts", last_ts)
-- 设置合理过期时间自动清理冷 Key，避免内存泄漏
redis.call("PEXPIRE", key, math.ceil((capacity / rate) * 1000) * 2)
return { allowed, math.floor(tokens) }
```

## 3. 响应头规范与客户端退避

当网关拒绝请求返回 `429 Too Many Requests` 时，建议遵循 IETF Draft 规范返回标准化响应头，引导合法客户端正确退避，避免客户端无脑立即重试引发二次雪崩：

- `Retry-After: 5`：告知客户端至少等待 5 秒再重试。
- `X-RateLimit-Limit` / `X-RateLimit-Remaining` / `X-RateLimit-Reset`：暴露配额总额与窗口重置时间。
- **客户端重试必须引入 Exponential Backoff + Full Jitter**：例如 `sleep = random(0, min(cap, base * 2^attempt))`，防止成千上万个同时被限流的客户端在同一毫秒齐刷刷发起重试脉冲。

> [!WARNING] Redis Cluster 下的 Key 路由
> 若单次限流脚本需要同时校验多维度 Key（如 `user_id` + `ip`），在 Redis Cluster 模式下必须使用 Hash Tag（例如 `{user:1001}:minute`）保证这些 Key 落在同一个 Hash Slot，否则会触发 `CROSSSLOT Keys in request don't hash to the same slot` 报错；若不需要跨 Key 原子性，拆分成独立请求或各自独立 Lua 脚本反而能均匀打散分片热点。
