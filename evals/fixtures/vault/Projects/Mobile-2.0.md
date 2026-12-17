---
tags:
  - project
  - mobile
owner: "[[Alice-Chen]]"
status: active
---

# Mobile 2.0 移动端改版

移动端 2.0 目标是在 iOS 与 Android 上提供流畅的离线任务列表、单手滑动排期手势与弱网增量同步体验。设计评审与交互验收由 [[Alice-Chen]] 牵头。

## 设计约束

- 列表在 2000 条任务规模下保持 60fps 滚动，禁止在主线程执行全量正则重排。
- 手势交互区分「左滑完成 / 右滑放弃」与系统边缘返回手势，避免 iOS 侧滑误触发。
- 暗黑模式与动态字体遵循系统无障碍规范。

## 任务规划

- [ ] 移动端 2.0 改版 #work #work/mobile ⏳ 2026-05-20 [estimate:: 240m]
- [ ] 移动端主题色板定稿 #mobile ⏳ 2026-05-18 [estimate:: 40m]
- [ ] 录制 iOS 手势交互演示视频 #work/mobile ⏳ 2026-05-21 [estimate:: 30m]
- [ ] 梳理离线冲突合并弹窗文案 #work/mobile [estimate:: 25m]
- [x] 确定 2.0 底部导航栏信息架构 #work/mobile ✅ 2026-05-12 [estimate:: 45m] [actual:: 50m]
- [x] 评估 SQLite 本地缓存读写性能 #work/mobile ✅ 2026-05-09 [estimate:: 60m] [actual:: 55m]
