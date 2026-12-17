---
tags:
  - webassembly
  - wasm
  - architecture
updated: 2026-05-08
---

# WebAssembly Component Model 与 WASI Preview 2 笔记

早期 WebAssembly（Core Wasm）只支持整数与浮点数作为函数参数，任何字符串、结构体或网络 I/O 都必须依赖各自语言的定制胶水代码操作线性内存（Linear Memory），导致跨语言模块组合极为困难。**Wasm Component Model** 与 **WASI Preview 2（WASI 0.2）** 通过引入标准化接口描述语言 WIT 与 Canonical ABI，正试图让 Wasm 成为真正可移植的多语言插件与边缘计算组件标准。跨语言契约建模思路也可与 [[TypeScript-Discriminated-Unions]] 对比。

> [!NOTE] Module 与 Component 的本质区别
> Core Wasm **Module** 是底层的代码与线性内存单元，无法直接互操作复杂类型；**Component** 则是在一个或多个 Core Module 之上包裹了强类型接口边界（WIT）与独立线性内存沙箱的组合单元，遵循 **Shared-Nothing（无共享内存）** 原则，彻底隔离彼此堆内存，避免不同语言 GC 或内存分配器互相踩踏。

## 1. WIT（Wasm Interface Type）契约示例

开发者使用 `.wit` 文件声明组件导出（Export）与导入（Import）的强类型接口，支持 `record`、`variant`（可辨识联合）、`result<T, E>`、`resource`（句柄资源）等高级类型：

```wit
package acme:task-filter@0.1.0;

interface evaluator {
    record task-meta {
        id: string,
        tags: list<string>,
        estimate-minutes: option<u32>,
    }

    variant match-outcome {
        matched(u32),
        skipped(string),
    }

    evaluate: func(task: task-meta, query: string) -> result<match-outcome, string>;
}

world filter-plugin {
    import wasi:logging/logging@0.1.0-draft;
    export evaluator;
}
```

## 2. Canonical ABI 与跨语言工具链

不同语言工具链基于同一份 WIT 自动生成绑定代码（Bindings），运行时由 Canonical ABI 负责把数据从组件 A 的线性内存按标准内存布局拷贝转换到组件 B 的线性内存：

| 语言 | 主流绑定生成器 | 适用组件场景 | 产物体积特点 |
| --- | --- | --- | --- |
| Rust | `wit-bindgen` / `cargo-component` | 高性能插件、网络代理过滤（Envoy/Spin） | 极小（几十 KB 起步，无 GC 运行时） |
| Go (TinyGo) | `wit-bindgen-go` | 业务逻辑扩展、规则引擎 | 中等（需 TinyGo 裁减运行时） |
| JavaScript / TS | `jco` (ComponentizeJS) | 前端/边缘规则脚本沙箱 | 较大（内嵌 SpiderMonkey/QuickJS 引擎） |
| Python | `componentize-py` | 数据清洗、轻量推理前置脚本 | 较大（携带 CPython 解释器层） |

## 3. 典型服务端适用场景

1. **多租户插件沙箱**：如在 Markdown 任务引擎、API 网关（Wasmtime 嵌入式宿主）或 CMS 中运行用户提交的过滤脚本，利用 Wasm 基于 Epoch 的抢占式燃料限制（Fuel / Epoch Interruption）防止死循环耗尽宿主 CPU，比起独立 Docker 容器冷启动快几个数量级（亚毫秒级实例化）。
2. **WASI HTTP（`wasi:http/proxy`）**：WASI 0.2 标准化了异步流式 HTTP 请求/响应资源模型，配合 [[HTTP3-and-QUIC-Notes]] 边缘网关，使同一份编译后的 `.wasm` 组件可以无修改部署在本地 Wasmtime、Fermyon Spin 或 Cloudflare Workers 等不同宿主之上。

> [!TIP] 资源生命周期（`resource`）设计
> WIT 中的 `resource` 对应面向对象中的不透明句柄（例如打开的文件流或数据库连接），跨组件边界仅传递整数索引句柄并在退出时自动触发 `drop` 析构函数，既保证了安全性，又避免了序列化整块状态对象带来的冗余拷贝。
