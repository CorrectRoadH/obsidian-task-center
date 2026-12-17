---
tags:
  - prometheus
  - observability
  - monitoring
updated: 2026-05-11
---

# Prometheus PromQL 常用查询速查表

在生产排障与告警规则编写中，准确区分 Counter、Gauge 与 Histogram 指标类型是避免误报与计算失真的前提。本文整理了日常值班高频使用的 PromQL 模式与性能调优要点；分布式链路追踪的关联分析可参考 [[OpenTelemetry-Distributed-Tracing]]，扩缩容阈值设计见 [[Kubernetes-HPA-PDB]]。

> [!IMPORTANT] `rate()` 与 `irate()` 的选择原则
> 告警规则（Alerting Rules）与长期趋势面板应始终使用 `rate()`（取时间窗口首尾两点估算平均速率，抗抖动）；`irate()` 仅取窗口最后两个采样点计算瞬时速率，只适合短时高精度排障图，若用于告警极易产生噪音抖动。

## 1. 指标类型与核心函数映射

| 指标类型 | 语义特征 | 推荐聚合函数 | 常见错误用法 |
| --- | --- | --- | --- |
| `Counter` | 只增不减（重启归零） | `rate()`, `increase()` | 直接绘制原始值或先 `sum` 后 `rate` |
| `Gauge` | 可增可减的瞬时快照 | `avg_over_time()`, `max_over_time()` | 对 Gauge 调用 `rate()` 导致负数或无意义值 |
| `Histogram` | 分桶累计计数器（`_bucket`） | `histogram_quantile()` | 先算单实例分位数再求平均 |
| `Summary` | 客户端预计算分位数 | 直接展示原始分位标签 | 多实例之间直接求平均值（数学上错误） |

## 2. 四大黄金信号（Golden Signals）模板

### 错误率（Error Ratio）

注意使用 `ignoring` 或先按相同维度 `sum by (...)` 对齐，防止分母无数据导致结果缺失：

```promql
sum by (service) (
  rate(http_requests_total{status=~"5.."}[5m])
)
/
sum by (service) (
  rate(http_requests_total[5m])
)
```

### P99 延迟（Histogram Quantile）

必须在 `histogram_quantile()` 内部先对所有实例的 `_bucket` 求 `sum by (le, ...)` 再估算分位数，切忌在外面求均值：

```promql
histogram_quantile(
  0.99,
  sum by (le, route) (
    rate(http_request_duration_seconds_bucket[5m])
  )
)
```

### CPU 节流率（Throttling Ratio）

排查容器明明未打满 Limit 却出现尾部延迟毛刺时，重点观察 CFS 节流比例：

```promql
sum by (pod) (rate(container_cpu_cfs_throttled_periods_total{namespace="prod"}[5m]))
/
sum by (pod) (rate(container_cpu_cfs_periods_total{namespace="prod"}[5m]))
```

## 3. Recording Rules 与高基数治理

当 Dashboard 查询跨度超过 6 小时且包含大量 `pod` 或 `user_id` 标签时，即时计算会明显拖慢 Prometheus：

1. **禁止高基数标签**：永远不要把 `request_id`、`user_id` 或完整 URL 路径放入 Metric Label，高基数详情应交给 [[OpenTelemetry-Distributed-Tracing]] 的 Span 属性承担。
2. **预聚合 Recording Rule**：对高频被 Grafana 或 HPA 引用的复杂表达式（如 P99 延迟与 QPS 汇总），配置每 30s 预计算一次并按 `level:metric:operations` 命名（如 `route:http_request_duration_seconds:p99_5m`）。
3. **时间窗口下限**：`rate(metric[range])` 的时间窗口长度至少应为抓取间隔（`scrape_interval`）的 **4 倍**（例如 15s 抓取间隔对应 `[1m]` 起步），防止单次抓取丢包导致曲线断裂。

> [!TIP] `absent()` 检测目标丢失
> 普通阈值告警在 Exporter 彻底宕机时因序列消失而无法触发。对关键服务应补充 `absent(up{job="payment-api"} == 1)` 或 `up == 0` 的兜底规则。
