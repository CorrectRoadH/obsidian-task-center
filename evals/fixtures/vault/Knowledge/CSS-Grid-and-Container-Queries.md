---
tags:
  - css
  - frontend
  - layout
updated: 2026-05-06
---

# CSS Grid 与 Container Queries 现代布局笔记

传统的 `@media (min-width: ...)` 媒体查询只能响应整个浏览器视口（Viewport）宽度，一旦同一个卡片组件同时出现在宽敞的主内容区和狭窄的侧边栏（Sidebar），组件内部排布往往会失真。结合 CSS Grid 的二维轨道分配与 Container Queries（`@container`），我们可以构建真正独立于外部环境的自适应组件。前端类型安全约束可与 [[TypeScript-Discriminated-Unions]] 配合。

> [!TIP] 心智模型切换
> **Media Queries** 负责宏观页面骨架（例如导航栏折叠、侧边栏显隐）；**Container Queries** 负责组件自身的微观形态切换（例如卡片从上下堆叠变为左右混排）。

## 1. CSS Grid 零媒体查询自适应网格

利用 `auto-fit` 与 `minmax()` 配合 `min(100%, ...)`，即使在极窄屏幕（如 280px）下也不会发生横向溢出：

```css
.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
  gap: 1rem;
  align-items: start;
}
```

### `auto-fit` 与 `auto-fill` 区别

- `auto-fill`：即使剩余空间里没有实际子元素，也会保留隐式空轨道占位，导致现有卡片不会自动拉伸占满整行。
- `auto-fit`：自动折叠空轨道，让已有的卡片均匀铺满可用行宽，适合大多数仪表盘与任务卡片列表。

## 2. Subgrid 对齐跨卡片内部元素

当相邻卡片标题行数不同时，若希望每张卡片的标签栏或底部操作按钮仍然保持严格水平对齐，可以在子项中启用 `subgrid`：

```css
.task-card {
  display: grid;
  grid-template-rows: subgrid;
  grid-row: span 3; /* 共享父网格的标题、正文、页脚三行轨道 */
}
```

## 3. Container Queries 实战写法

先在容器父级声明 `container-type: inline-size`（仅查询内联宽度，避免高度循环依赖死锁），再在内部子元素编写 `@container` 规则：

```css
.panel-slot {
  container-type: inline-size;
  container-name: widget-slot;
}

.task-summary {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

@container widget-slot (min-width: 420px) {
  .task-summary {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
```

| 特性 / 单位 | 含义 | 适用场景 | 浏览器支持 |
| --- | --- | --- | --- |
| `container-type: inline-size` | 开启宽度查询容器上下文 | 绝大多数卡片、侧栏组件 | 主流现代浏览器全支持 |
| `cqw` / `cqi` | 容器宽度的 1%（逻辑内联宽） | 随容器等比缩放标题字号 `clamp()` | 同上（注意降级回退） |
| `style(--variant: compact)` | 容器样式查询（Style Queries） | 根据自定义 CSS 变量切换样式 | Chromium 系已支持，Firefox 推进中 |

> [!WARNING] 避坑提示
> 对某个元素设置 `container-type: inline-size` 会使其成为一个布局隔离上下文（Layout & Style Containment），它的宽度将不再由内部子元素反向撑开。因此**不要**把 `container-type` 直接加在 `display: inline` 或依赖内容决定宽度的 `width: fit-content` 弹性子项上，否则该容器可能塌缩为 `0px`。
