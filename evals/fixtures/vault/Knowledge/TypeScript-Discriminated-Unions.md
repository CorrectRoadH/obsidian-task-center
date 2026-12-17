---
tags:
  - typescript
  - type-system
  - frontend
updated: 2026-05-09
---

# TypeScript Discriminated Unions 实战指南

在前端状态管理、表单校验以及后端 API 响应建模中，松散的可选字段组合（例如 `{ loading?: boolean; data?: T; error?: Error }`）往往隐藏着非法状态组合。借助 Discriminated Unions（可辨识联合类型）与 `never` 穷尽性检查，可以把大量运行时防御代码前移到编译期。前端布局与响应式规则可配合 [[CSS-Grid-and-Container-Queries]] 一同查阅。

> [!NOTE] 可辨识联合的三要素
> 1. 联合体内的每个成员拥有一个共同的字面量属性（Discriminant，如 `status` 或 `kind`）。
> 2. 所有成员通过该字面量类型区分彼此，且彼此互斥。
> 3. 分支控制流中利用 `switch` 或 `if` 收窄（Narrowing）出具体子类型。

## 1. 用联合类型替代布尔标志位拼装

反例中可能同时出现 `loading: true` 与 `error: Error`，而明确的状态机联合类型从根源上杜绝非法状态：

```ts
type AsyncState<T> =
  | { status: "idle" }
  | { status: "loading"; startedAt: number }
  | { status: "success"; data: T; fetchedAt: number }
  | { status: "error"; error: Error; retryable: boolean };

function assertNever(value: never): never {
  throw new Error(`Unhandled discriminated union member: ${JSON.stringify(value)}`);
}

export function renderStatus<T>(state: AsyncState<T>): string {
  switch (state.status) {
    case "idle":
      return "等待触发";
    case "loading":
      return `加载中 (${Date.now() - state.startedAt}ms)`;
    case "success":
      return `已加载数据 (${state.fetchedAt})`;
    case "error":
      return state.retryable ? `可重试错误: ${state.error.message}` : state.error.message;
    default:
      return assertNever(state);
  }
}
```

当未来新增 `{ status: "stale"; data: T }` 分支时，所有调用 `assertNever(state)` 的 `switch` 语句都会立即触发 TypeScript 编译报错，提醒开发者补全逻辑。

## 2. 常见重构模式对比

| 场景 | 传统松散接口写法 | Discriminated Union 写法 | 收益 |
| --- | --- | --- | --- |
| 表单字段配置 | 多个可选属性混写在一个 `FieldProps` | 按 `type: "text" \| "select" \| "date"` 拆分 | 避免 `options` 传给文本输入框 |
| 事件总线消息 | `payload: Record<string, unknown>` | `type` + 精确 `payload` 映射 | `switch (event.type)` 自动推导载荷类型 |
| 鉴权结果处理 | `{ ok: boolean; token?: string }` | `{ ok: true; token: string } \| { ok: false; code: AuthError }` | 解构前无需非空断言 `!` |

## 3. 结合 Zod 做运行时边界校验

TypeScript 类型在编译后会被完全擦除，因此外部 API 或本地存储读取的数据仍需通过 Schema 验证后再收窄类型：

```ts
import { z } from "zod";

const TaskEventSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("created"), taskId: z.string(), title: z.string() }),
  z.object({ kind: z.literal("completed"), taskId: z.string(), elapsedMs: z.number().nonnegative() }),
  z.object({ kind: z.literal("archived"), taskId: z.string(), reason: z.string().optional() }),
]);

type TaskEvent = z.infer<typeof TaskEventSchema>;
```

相比普通 `z.union`，`z.discriminatedUnion` 只需读取一次 `kind` 字段即可直接定位对应子 Schema，校验性能和报错信息都显著优于逐一试错匹配。

> [!TIP] 避免过度嵌套
> 若联合类型超过两层嵌套，建议配合自定义 Type Predicate（`isSuccessState(s): s is SuccessState`）或按业务域拆分为独立模块，避免 IDE 悬停提示展开过长难以阅读。OAuth2 回调结果的状态建模可参考 [[OAuth2-PKCE-Flow]]。
