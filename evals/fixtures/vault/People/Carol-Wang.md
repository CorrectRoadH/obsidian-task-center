---
title: Carol Wang（王佳）
role: Head of SRE - Observability & Oncall Operations
team: Infrastructure & SRE
email: carol.wang@example.com
slack: "@carol.w"
timezone: Asia/Shanghai (UTC+8)
tags:
  - people
  - sre
  - observability
  - oncall
updated: 2026-12-12
---

# Carol Wang（王佳）

SRE 与稳定性团队负责人，掌控全公司生产环境可观测性平台（Prometheus / Grafana / OpenTelemetry / Loki）以及 7×24 小时值班轮转与故障响应体系。平时说话语速快、直奔根因，但对能主动补齐监控和演练的研发团队非常照顾。

## 职责边界与核心规范

- **可观测性基建**：统一日志字段规范、核心服务黄金四指标（延迟、流量、错误率、饱和度）看板模板维护。
- **值班与应急体系**：[[Oncall-Escalation-Matrix]] 的制定者与最终守护者，主导每月 P1/P2 故障复盘会（Postmortem，坚持 Blameless 文化）。
- **上线发布把关**：Release v3 上线前，所有新增微服务必须过她的可观测性准入（日志脱敏、告警降噪、Runbook 链接完整），否则在 [[发布清单]] 一票否决。

## 协作准则与红线

| 场景 | Carol 的核心要求 |
| --- | --- |
| 新服务上线 | 必须有 `healthz`/`readyz` 探针、明确的资源 Limits，以及绑定到具体服务的 Grafana 链接 |
| 告警配置 | **严禁“狼来了”式无效告警**：连续一周每天半夜响但无人处理的告警会被她直接清理或强制要求研发修 |
| 故障复盘 | 允许犯错，但绝不允许把“人为粗心”当根因；必须产出可落地的自动化护栏（Guardrail） |
| 变更窗口 | 周五下午 16:00 后原则上冻结非紧急生产变更，除非有 [[Alice-Chen]] 与她双签确认 |

## 近期互动记录

### 2026-12-09：值班升级路径调整（P2 夜间降噪）
- 过去两个月后端团队夜间被非核心批处理队列积压吵醒太多次，Carol 重新梳理了 [[Oncall-Escalation-Matrix]]：将部分可自动恢复的异步任务降级为 P3 企微/Slack 聚合通知，次日上班处理；真正影响核心 API 网关（[[Bob-Li]] 维护）和用户登录的才触发电话强呼。
- 同步优化了数据管道延迟告警，配合 [[David-Zhang]] 把夜间离线 ETL 任务的 SLA 阈值从 15 分钟放宽到 45 分钟，大幅减少误报。

### 2026-11-28：双十一后压测与容灾复盘
- 带队做了一次单可用区（AZ）网络隔离演练，发现某搜索缓存集群跨区回源时连接池被打满。
- 和 [[Eve-Lin]]、[[Bob-Li]] 一起把降级静态兜底页和限流开关验证了一遍，整个切换时间从 8 分钟压到了 45 秒以内。

## 个人备忘

- 周末经常跑山和半马，之前向她请教过汉森半马课表和碳板鞋轮换节奏，很多细节直接记进了 [[Half-Marathon-Training-Log]]。
- 提交变更单或找她开生产权限时，提前把回滚命令、影响面估算和监控大盘 URL 贴在工单第一段，审批速度极快。
