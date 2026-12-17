---
title: Bob Li（李博）
role: Principal Backend Architect - API Gateway & Auth
team: Platform Engineering
email: bob.li@example.com
slack: "@bob.li"
timezone: Asia/Shanghai (UTC+8)
tags:
  - people
  - architecture
  - backend
  - security
updated: 2026-12-11
---

# Bob Li（李博）

后端架构组灵魂人物，主导公司 **API 网关（Envoy / 自研路由层）** 与 **统一鉴权体系（OAuth2 / JWT + 设备指纹）**。写设计文档极度严谨，是公司里最常在 [[Engineering-RFC-Guidelines]] 评审会上挑出并发边界问题和向后兼容性漏洞的人。

## 职责边界与核心系统

- **API Gateway**：限流（Token Bucket / 自适应熔断）、灰度流量染色、全链路 TraceID 注入、统一错误码包装（规范维护者之一，见 [[API-Error-Code-Standards]]）。
- **Auth & Identity**：SSO 单点登录、Refresh Token 轮换与防重放、多租户 RBAC 权限校验引擎。
- **跨团队协作**：
  - 网关指标、熔断报警阈值和容灾演练配合 [[Carol-Wang]]
  - 用户授权合规审计日志格式对接 [[Frank-Wu]]
  - 前端 Token 无感刷新与搜索鉴权态透传对接 [[Eve-Lin]]

## 技术偏好与合作心得

| 方面 | 具体表现与合作建议 |
| --- | --- |
| RFC 评审习惯 | 极其看重**压测基线数据、降级开关和回滚路径**；没有写清楚 DB 索引变更锁表风险的 RFC 会被直接打回 |
| 代码评审关注点 | 幂等性（Idempotency-Key）、超时传递（Context Deadline）、重试风暴防护（禁止无退避盲目重试） |
| 沟通方式 | 白天习惯连续块状写代码（10:00–12:00 免打扰）；下午 15:00 后在白板前画架构图聊问题效率最高 |
| 排期风格 | 保守但极其靠谱，他说“三天能交付并上线”，通常两天半就能在 Staging 跑通全量集成测试 |

## 近期协作纪要

### 2026-12-06：API 错误码收敛与客户端重试规范定稿
- 和 Bob 逐条核对了网关层透传给客户端的错误码结构，最终敲定把 `429 Rate Limit` 与 `503 Service Unavailable` 的 `Retry-After` 响应头标准化，写进了 [[API-Error-Code-Standards]]。
- Bob 提醒移动端 2.0 升级时一定要把老版本兼容层保留至少两个大版本周期，否则直接切新鉴权 Header 会把旧版用户踢下线，已同步给 [[Alice-Chen]]。

### 2026-11-24：JWT 密钥轮换演练复盘
- 上次预发环境轮换 JWKS 公钥时，某下游微服务本地缓存了 24 小时且未处理 `kid` 未命中回源刷新，导致短暂 401 抖动。
- Bob 当场写了统一的 Go/TypeScript SDK 缓存刷新中间件，并把“密钥双挂期至少 7 天 + 自动回源刷新测试”加进 [[发布清单]] 的安全检查条目里。

## 个人备忘

- 家里也在折腾 TrueNAS 和万兆内网，上次和他交流过 ZFS 内存与 UPS 自动关机脚本，很多思路直接参考了他的脚本改写进 [[Home-NAS-Hardware-Spec]]。
- 找他帮忙 Review 复杂接口设计时，提前半天把 RFC 链接丢给他，别临时拉会让人盲审。
