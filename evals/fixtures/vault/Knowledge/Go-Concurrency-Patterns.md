---
tags:
  - golang
  - concurrency
  - backend
updated: 2026-05-12
---

# Go 并发模式与 Goroutine 生命周期治理

在 Go 服务开发中，启动一个 goroutine 的成本极低，但缺少边界控制的并发往往导致 Goroutine Leak、Context 级联取消失效或 Channel 死锁。结合服务内部链路追踪需求（可对照 [[OpenTelemetry-Distributed-Tracing]]），本文整理生产代码中最常用的四种并发原语组合模式。

> [!IMPORTANT] 所有权原则
> 谁创建（并负责写入）Channel，就由谁负责 `close(ch)`；消费端只读不关，且永远不要在没有退出信号的情况下向无缓冲 Channel 发送数据。

## 1. Fan-Out / Fan-In 与 Bounded Concurrency

面对上游百级并发下游依赖调用（如批量查库存或聚合 RPC），无限制地 `go func()` 会瞬间打穿连接池。通常使用带缓冲信号量（Semaphore）或固定数量的 Worker Pool 收敛并发度：

```go
func FetchAll(ctx context.Context, ids []string, concurrency int) ([]Item, error) {
	g, ctx := errgroup.WithContext(ctx)
	g.SetLimit(concurrency)

	results := make([]Item, len(ids))
	for i, id := range ids {
		i, id := i, id
		g.Go(func() error {
			item, err := fetchOne(ctx, id)
			if err != nil {
				return fmt.Errorf("fetch %s: %w", id, err)
			}
			results[i] = item
			return nil
		})
	}
	if err := g.Wait(); err != nil {
		return nil, err
	}
	return results, nil
}
```

这里通过索引槽位 `results[i]` 写入各自结果，彻底消除了共享切片 `append` 所需的 `sync.Mutex` 锁竞争。

## 2. 模式选型对比

| 模式 | 适用场景 | 取消传播 | 常见陷阱 |
| --- | --- | --- | --- |
| `errgroup.WithContext` | 任一子任务失败即快速失败 | 自动取消派生 `ctx` | 忽略 `ctx.Done()` 导致子任务空跑 |
| `singleflight.Group` | 缓存击穿合并相同 Key 查询 | 需配合 `DoChan` + `select` | 首请求超时拖垮所有等待者 |
| `sync.Pool` | 高频临时对象（Buffer）复用 | 无（受 GC 周期清理） | 归还前未 `Reset()` 导致脏数据泄露 |
| Pipeline Stages | 流式数据分阶段处理 | 依赖下游反向关闭或 `ctx` | 上游阻塞在发送端未监听 `ctx.Done()` |

## 3. Select 阻塞与泄漏预防

在异步通知或超时等待中，如果接收端因超时提前退出，发送端直接向无缓冲 Channel 写入就会永久挂起：

```go
func CallWithTimeout(ctx context.Context, fn func() Result) (Result, error) {
	// 缓冲容量设为 1，保证即便调用方超时退出，后台 goroutine 也能顺利发送后结束
	ch := make(chan Result, 1)
	go func() {
		ch <- fn()
	}()

	select {
	case res := <-ch:
		return res, nil
	case <-ctx.Done():
		return Result{}, ctx.Err()
	}
}
```

> [!TIP] 测试阶段自动捕获泄漏
> 单元测试中建议接入 `go.uber.org/goleak`，在 `TestMain` 中调用 `goleak.VerifyTestMain(m)`，能在 CI 阶段拦截未退出的后台 goroutine、未关闭的 `time.Ticker` 或阻塞的测试 mock server。

## 4. Context 传参边界

- `context.Context` 仅携带请求作用域的 Deadline、取消信号与轻量级 Trace Metadata，禁止用于传递可选业务参数。
- 启动真正异步的后台审计或落盘任务时，不能直接复用 HTTP 请求的 `ctx`（请求返回即被取消），应使用 `context.WithoutCancel(ctx)` 保留 Trace 信息的同时剥离取消信号，再附加独立的超时控制。
- 涉及多级锁时保持固定加锁顺序，并在 CI 中常规开启 `-race` 检测数据竞争；相关限流器并发安全实现见 [[Rate-Limiter-Algorithms]]。
