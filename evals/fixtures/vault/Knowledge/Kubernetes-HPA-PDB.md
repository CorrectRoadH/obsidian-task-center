---
tags:
  - kubernetes
  - autoscaling
  - reliability
updated: 2026-05-12
---

# Kubernetes HPA 与 PDB 协同配置指南

在 Kubernetes 生产集群中，HorizontalPodAutoscaler（HPA）负责按负载动态扩缩容，而 PodDisruptionBudget（PDB）负责在节点驱逐（Drain）、滚动升级或 Spot 实例回收时守住最小可用副本底线。若两者参数搭配不当，常见后果是缩容抖动（Flapping）或集群自动升级卡死。指标采集查询可对照 [[Prometheus-PromQL-Cheatsheet]]，服务优雅关闭则涉及 [[HTTP3-and-QUIC-Notes]] 中的连接迁移与排空逻辑。

> [!WARNING] 最常见的配置冲突
> 当 Deployment 的 `replicas` 与 PDB 的 `minAvailable` 相等（例如 `replicas: 2` 且 `minAvailable: 2`）时，允许的干扰预算（Allowed Disruptions）为 `0`，将导致节点 `kubectl drain` 永久阻塞，集群安全补丁升级无法推进。

## 1. HPA `autoscaling/v2` 行为与冷却窗口

默认情况下，HPA 缩容稳定窗口（`stabilizationWindowSeconds`）为 300 秒，扩容窗口为 0 秒。对于存在明显周期脉冲或冷启动耗时较长的 Java/Go 服务，务必显式配置 `behavior` 策略，防止流量短暂回落后立即缩容又马上扩容：

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api-gateway-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: api-gateway
  minReplicas: 4
  maxReplicas: 24
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
        - type: Percent
          value: 20
          periodSeconds: 60
    scaleUp:
      stabilizationWindowSeconds: 30
      policies:
        - type: Pods
          value: 4
          periodSeconds: 60
```

## 2. PDB 百分比与绝对值取舍

| 服务副本规模 | 推荐 PDB 配置方式 | 示例值 | 注意事项 |
| --- | --- | --- | --- |
| 固定小副本（2~3 个） | 使用 `maxUnavailable: 1` | `1` | 保证至少能同时驱逐 1 个节点维护 |
| 与 HPA 联动弹性扩容 | 优先 `minAvailable` 百分比 | `75%` 或 `maxUnavailable: 20%` | 避免 `minReplicas` 缩到与固定 `minAvailable` 相等 |
| 有状态集群（如 Kafka/ZK） | 严格对齐 Quorum 容忍度 | `maxUnavailable: 1` | 多可用区部署时配合 Topology Spread Constraints |

## 3. 变更上线前 PR 核对模板

为确保每次新服务接入或修改扩缩容策略时不会遗漏可用性护栏，团队在发布模板（详见 [[发布清单]]）中内嵌了如下检查清单草稿供复制使用：

```markdown
- [ ] 检查生产集群 PDB 配置 #ops
- [ ] 确认 HPA 冷却窗口大于 180s
```

## 4. 线上排障要点

1. 若 `kubectl describe hpa` 显示 `<unknown>/70%`，优先核查 Pod 是否定义了 `resources.requests.cpu`（HPA 按 Request 而非 Limit 计算利用率），并检查 `metrics-server` 连通性。
2. 当 Cluster Autoscaler 无法缩容空闲节点时，通常是因为存在 `minAvailable: 100%` 的 PDB 或带本地存储 `emptyDir` 且未标记可驱逐注解的 Pod。
3. 结合 `terminationGracePeriodSeconds` 与 `preStop: sleep 5`，确保 Pod 在收到 `SIGTERM` 后先从 EndpointSlice 摘除流量再停止监听，避免扩缩容瞬间出现 `502` 尖刺。
