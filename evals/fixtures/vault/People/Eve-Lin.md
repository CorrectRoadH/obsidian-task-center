---
title: Eve Lin（林夕）
role: Staff Frontend Engineer - Search & Web Workspace
team: Core Experience
email: eve.lin@example.com
slack: "@eve.lin"
timezone: Asia/Shanghai (UTC+8)
tags:
  - people
  - frontend
  - search
  - workspace
updated: 2026-12-11
---

# Eve Lin（林夕）

前端技术专家，目前主力负责 **全局搜索体验** 与 **Web 工作台（Workbench）** 的架构演进和性能治理。审美和工程能力俱佳，既能跟设计师抠 1px 的键盘焦点框动效，也能自己写 Web Worker + IndexedDB 本地索引把上万条文档的秒级检索做流畅。

## 职责领域与技术栈

- **Search & Discovery**：全局命令面板（Cmd+K）、关键词高亮、防抖与请求竞态取消（AbortController）、搜索结果虚拟列表渲染。
- **Web Workspace**：富文本与 Markdown 混合编辑器、本地乐观更新与冲突合并、多窗口快捷键体系设计。
- **协同关系**：
  - 搜索接口鉴权、速率限制与标准错误码提示对接 [[Bob-Li]] 与 [[API-Error-Code-Standards]]
  - 搜索点击率与无结果率埋点上报对接 [[David-Zhang]]
  - 桌面端与移动端 2.0 交互一致性对齐 [[Alice-Chen]]

## 工作风格与协作细节

| 维度 | 观察记录 |
| --- | --- |
| 工程准则 | 极度重视**可访问性（A11y）与纯键盘操作流畅度**，所有弹窗和工作台面板必须支持 Esc / Tab / 方向键闭环 |
| 接口联调 | 需要后端在 API 尚未写完前先给确定的 OpenAPI / TypeScript 类型定义与 Mock 示例 |
| 性能敏感度 | 对 Bundle 体积和长列表掉帧零容忍，PR 中引入超过 20KB gzipped 的第三方依赖必须说明不可替代性 |
| 沟通节奏 | 线上响应很快，偏好在 PR Comment 或 Figma 标注里异步讨论细节，减少无意义拉会 |

## 近期合作与讨论纪要

### 2026-12-07：Web 工作台错误提示与离线降级改造
- 对照新版 [[API-Error-Code-Standards]]，Eve 重构了前端全局拦截器：针对 `429` 和 `503` 增加带抖动退避的静默重试，针对 `401` 走并发锁单次 Token 刷新，避免页面同时发 8 个请求时弹出 8 个登录过期弹窗。
- 她还给搜索框加上了“网络中断时回退检索本地 IndexedDB 近期缓存”的降级提示，体验提升非常明显。

### 2026-11-21：全局快捷键规范梳理
- 她分享了一套 Web 端快捷键冲突检测思路，帮我顺带优化了自己平时整理笔记的快捷键习惯（参考 [[Obsidian-Shortcuts-Reference]]）。
- 确定 Release v3 发布前，Web 工作台静态资源 CDN 缓存刷新与回滚方案由她和 [[Carol-Wang]] 联合校验后写入 [[发布清单]]。

## 个人备忘

- 也是重度摄影爱好者，主力机是微单配 35mm 定焦扫街，京都红叶季机位和镜头取舍（[[Camera-Lens-Comparison]]）之前跟她聊过一次，她强烈推荐去大原三千院一定要赶早门。
- 找她提前端优化建议时，带上录屏 GIF 或 Chrome Performance Trace 截图，沟通成本几乎为零。
