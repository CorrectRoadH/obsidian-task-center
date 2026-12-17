---
tags:
  - project
  - backend
owner: "[[Bob-Li]]"
status: active
---

# API 网关与后端改造

本季度 API 网关改造聚焦三件事：统一 JWT / OAuth2 鉴权中间件、补齐分布式令牌桶限流、以及把历史 OpenAPI 2.0 规范迁移至 OpenAPI 3.1。相关错误码约定见 [[API-Error-Code-Standards]]。

## 架构说明

- 鉴权中间件已剥离旧版 Session 校验逻辑，只保留无状态签发与短期吊销黑名单（参考 [[OAuth2-PKCE-Flow]]）。
- 限流器采用 Redis Lua 滑动窗口（参考 [[Rate-Limiter-Algorithms]]），压测目标为单节点 15k QPS。
- 数据库连接驱动需要从旧版同步驱动升级到支持连接池健康探针的新版本。

## 任务列表

- [ ] 重构鉴权中间件 #backend ⏳ 2026-05-13 [estimate:: 60m]
- [ ] 接口限流压测 #backend ⏳ 2026-05-15 [estimate:: 60m] [actual:: 20m]
- [ ] 迁移 OpenAPI 文档 #backend ⏳ 2026-05-19 [estimate:: 50m]
- [ ] 升级数据库驱动 #backend ⏳ 2026-05-15 📅 2026-05-22 [estimate:: 90m]
- [ ] 清理过期 Redis 键 #backend [scheduled:: 2026-05-16] [due:: 2026-05-20] [estimate:: 30m]
- [ ] 补齐网关超时熔断单元测试 #backend ⏳ 2026-05-19 [estimate:: 45m]
- [ ] 排查慢查询连接池偶发耗尽 #backend ⏳ 2026-05-20 [estimate:: 60m]
- [ ] 评审批量导入接口分页契约 #backend [estimate:: 30m]
- [x] 清理废弃 Webhook #ops ✅ 2026-05-12 [estimate:: 30m] [actual:: 45m]
- [x] 统一网关 TraceID 透传头 #backend ✅ 2026-05-11 [estimate:: 40m] [actual:: 40m]
- [x] 升级 gRPC 健康检查协议 #backend ✅ 2026-05-08 [estimate:: 50m] [actual:: 65m]
- [-] 兼容旧版 XML 签名入口 #backend ❌ 2026-05-10
