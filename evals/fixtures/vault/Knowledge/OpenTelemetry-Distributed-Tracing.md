---
tags:
  - observability
  - opentelemetry
  - tracing
updated: 2026-05-12
---

# OpenTelemetry 分布式追踪落地笔记

在微服务与异步消息架构中，单纯依靠 Prometheus 指标只能发现“哪里变慢了”（见 [[Prometheus-PromQL-Cheatsheet]]），却无法回答“是哪一次下游 RPC、哪一条 SQL 或哪次 GC 拖慢了这条请求”。OpenTelemetry（OTel）提供了统一的 Trace、Metrics 与 Logs 语义约定，让跨进程上下文传播不再绑定特定厂商 SDK。并发场景下的 Context 传参原则可结合 [[Go-Concurrency-Patterns]] 阅读。

> [!NOTE] W3C TraceContext 标准头
> 现代网关与微服务统一使用 `traceparent` HTTP Header 传播链路上下文，格式为 `00-<32位trace_id>-<16位span_id>-<2位flags>`（例如 `00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`），其中末位 `01` 表示上游已决定采样该请求。

## 1. Span 生命周期与跨进程注入提取

在 HTTP / gRPC 边界，通过 `Propagator` 完成上下文提取（Extract）与注入（Inject）；而在异步消息队列（如 [[Kafka-Partition-Rebalancing]] 中的 Producer/Consumer）里，需把 `traceparent` 写入消息 Headers 并在消费端显式建立 `Link` 或子 `Span`：

```go
func HandleOrder(ctx context.Context, tracer trace.Tracer, orderID string) error {
	ctx, span := tracer.Start(ctx, "OrderService.HandleOrder",
		trace.WithAttributes(attribute.String("order.id", orderID)),
	)
	defer span.End()

	if err := reserveInventory(ctx, orderID); err != nil {
		span.RecordError(err)
		span.SetStatus(codes.Error, err.Error())
		return err
	}
	return nil
}
```

## 2. 头部采样 vs 尾部采样策略

全量上报 Trace 在高 QPS 下会产生巨额 Collector 带宽与存储成本，因此必须在采样率与异常保留率之间权衡：

| 采样策略 | 决策时机 | 优点 | 缺点 |
| --- | --- | --- | --- |
| Head-based Sampling | 请求入口处决定（如 1%） | 实现简单、无内存缓冲压力 | 容易漏掉偶发 `500` 或慢请求全链路 |
| Tail-based Sampling | OTel Collector 收集整条 Trace 后 | 可做到 100% 保留异常与 P99 慢请求 | 需按 `trace_id` 一致性哈希路由且占大量内存 |
| 混合分级策略 | 入口 1% + 错误/慢请求 Collector 重采样 | 兼顾常规基线与排障完整性 | 需协调多级 Collector 拓扑配置 |

## 3. OTel Collector 管线实践要点

1. **Always 使用 `batch` Processor**：切忌让业务容器直接把每条 Span 同步打到后端存储（如 Tempo / Jaeger），统一在 Sidecar 或独立 Gateway Collector 中配置 `batch`（如每 512 条或 2s 刷出一次）和 `memory_limiter` 防止流量洪峰打爆 Collector OOM。
2. **Trace 与 Log 关联**：在结构化 JSON 日志框架（如 `zap` / `slog`）中自动注入 `trace_id` 与 `span_id` 字段，运维人员在监控面板点击错误曲线即可直接下钻对应日志与火焰图。
3. **语义属性规范化**：统一遵守 OTel Semantic Conventions（如 `http.request.method`、`db.system`、`rpc.grpc.status_code`），避免同一个字段在不同团队出现 `userId`、`user_id`、`uid` 等碎片命名。

> [!WARNING] 敏感信息脱敏
> 切勿把 Authorization Bearer Token、用户手机号或完整 SQL 明文参数直接塞进 Span Attributes。应在业务插桩层或 Collector 的 `attributes` / `redaction` Processor 中配置正则掩码规则，防止敏感凭证流入可观测平台。
