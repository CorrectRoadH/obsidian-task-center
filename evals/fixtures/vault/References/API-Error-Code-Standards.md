---
title: API Error Code Standards（团队 HTTP API 错误码与重试规范）
tags:
  - reference
  - api
  - backend
  - frontend
created: 2026-07-08
updated: 2026-12-06
owner: "[[Bob-Li]] / [[Eve-Lin]]"
---

# API Error Code Standards（团队 HTTP API 错误码与重试规范）

本规范由后端架构（[[Bob-Li]]）与前端工作台（[[Eve-Lin]]）联合制定，适用于所有通过公司 API 网关对外暴露的 REST / JSON HTTP 接口。核心目标是：**HTTP 状态码表达传输/协议语义，业务错误码表达可机器处理的精准原因，前端与客户端严格按规范决定展示文案还是静默重试**。

## 标准错误响应体格式（JSON）

所有 `4xx` / `5xx` 响应必须返回 `Content-Type: application/json`，禁止返回 HTML 报错页或纯字符串，结构如下：

```json
{
  "error": {
    "code": "AUTH_TOKEN_EXPIRED",
    "message": "Access token has expired, please refresh and retry.",
    "request_id": "req_01JF3K9M8P2WXYZ7890",
    "retryable": false,
    "details": {
      "expired_at": "2026-12-06T08:15:00Z"
    }
  }
}
```

- `code`：全大写蛇形命名（`DOMAIN_SPECIFIC_REASON`），面向程序判断，**一经发布永不复用或改变语义**。
- `message`：面向开发者的英文排查说明，**禁止直接透传数据库堆栈、SQL 语句或内网 IP**；终端用户文案由客户端按 `code` 本地化映射。
- `request_id`：网关自动注入的全链路追踪 ID，用户报障截图时必带，便于 [[Carol-Wang]] 与研发秒级检索日志。

## 核心 HTTP 状态码与业务错误码对照表

| HTTP 状态码 | 标准 `code` 示例 | 适用场景 | 客户端/前端处理动作 |
| --- | --- | --- | --- |
| `400 Bad Request` | `INVALID_ARGUMENT` / `SCHEMA_VALIDATION_FAILED` | 参数格式错误、必填缺失、JSON 解析失败 | 绝不重试；高亮表单字段提示修正 |
| `401 Unauthorized` | `AUTH_TOKEN_EXPIRED` / `AUTH_INVALID_CREDENTIALS` | 未登录或 Access Token 过期 | 并发锁静默 Refresh 一次；仍 401 跳登录 |
| `403 Forbidden` | `PERMISSION_DENIED` / `WORKSPACE_READONLY` | 已认证但无权限或租户冻结 | 绝不重试；展示无权限引导与申请入口 |
| `404 Not Found` | `RESOURCE_NOT_FOUND` | 文档/任务已删除或 ID 不存在 | 绝不重试；提示不存在并返回列表 |
| `409 Conflict` | `VERSION_CONFLICT` / `IDEMPOTENCY_MISMATCH` | 乐观锁版本过期、重复提交冲突 | 提示“内容已更新”，引导拉取新版合并 |
| `429 Too Many Requests` | `RATE_LIMIT_EXCEEDED` | 触发用户/IP 级限流 | **尊重 `Retry-After` 头**延迟后重试 |
| `500 Internal Server Error` | `INTERNAL_ERROR` | 未捕获异常或未知系统故障 | 仅幂等 `GET` 退避重试 1 次；写接口报错 |
| `503 Service Unavailable` | `UPSTREAM_UNAVAILABLE` / `CIRCUIT_BREAKER_OPEN` | 依赖熔断、过载保护或维护窗口 | 退避重试（含抖动）；超限切离线兜底 |

## 客户端重试纪律（严防重试风暴）

1. **只对安全/幂等请求自动重试**：`GET`、`HEAD`、`OPTIONS` 以及携带有效 `Idempotency-Key` 的 `POST`/`PUT` 请求，在遇到网络超时、`429`、`502`、`503`、`504` 时才允许自动重试；**严禁对无幂等键的普通 `POST`（如创建订单/扣款）盲目重试**。
2. **指数退避 + 随机抖动（Exponential Backoff with Full Jitter）**：
   - 第 1 次重试等待 `random(500ms, 1000ms)`，第 2 次等待 `random(1000ms, 2500ms)`，**单次用户操作最多重试 2 次**（总尝试不超过 3 次）。
   - 若服务端在 `429` / `503` 中返回了明确的 `Retry-After` 秒数（如 `Retry-After: 5`），必须优先等待至少该时长，不得提前抢跑。
3. **版本上线门禁**：新接口在提交 [[Engineering-RFC-Guidelines]] 评审及走 [[发布清单]] 上线前，必须随带错误码枚举清单并在网关完成注册。
