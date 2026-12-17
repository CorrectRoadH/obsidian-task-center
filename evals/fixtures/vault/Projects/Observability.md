---
tags:
  - project
  - ops
  - observability
owner: "[[Carol-Wang]]"
status: active
---

# Observability 可观测性平台

统一指标（Prometheus）、链路追踪（OpenTelemetry）与值班告警路由。PromQL 常用表达式见 [[Prometheus-PromQL-Cheatsheet]]，追踪接入见 [[OpenTelemetry-Distributed-Tracing]]。

## 本阶段核心运维任务

- [ ] 升级告警路由规则 #ops ⏳ 2026-05-16 [estimate:: 60m]
  - 需先与值班组对齐静默窗口，避免演练期间误报（参考 [[Oncall-Escalation-Matrix]]）
    - [ ] 补齐告警静默回归用例 [estimate:: 20m]
- [ ] 排查 Prometheus 远端写入偶发重试 #ops ⏳ 2026-05-15 [estimate:: 45m]
- [ ] 核对生产集群 HPA 扩缩容阈值 #ops ⏳ 2026-05-17 [estimate:: 40m]
- [ ] 压缩高基数 HTTP 路径标签 #ops ⏳ 2026-05-18 [estimate:: 50m]
- [ ] 配置核心数据库慢日志采集 #ops ⏳ 2026-05-20 [estimate:: 35m]
- [ ] 检查 Grafana 仪表盘权限分组 #ops ⏳ 2026-05-21 [estimate:: 25m]

## 待排期运维积压

- [ ] 清理无效的历史告警抑制规则 #ops [estimate:: 30m]
- [ ] 补充 Alertmanager Webhook 失败告警 #ops [estimate:: 35m]
- [ ] 梳理支付核心链路 SLO 燃烧率面板 #ops [estimate:: 60m]
- [ ] 整理新入职 SRE 监控排障指引 #ops [estimate:: 45m]

## 已放弃的历史方案

- 旧监控栈迁移 #dropped
    - [ ] 下线 Graphite 历史面板 #ops [estimate:: 40m]
    - [ ] 导出 StatsD 遗留配置 #ops [estimate:: 30m]

## 已完成

- [x] 部署 OpenTelemetry Collector 灰度节点 #ops ✅ 2026-05-13 [estimate:: 60m] [actual:: 70m]
- [x] 修复 Node Exporter 磁盘 IO 指标缺失 #ops ✅ 2026-05-11 [estimate:: 30m] [actual:: 25m]
