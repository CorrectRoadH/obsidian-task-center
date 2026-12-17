---
tags:
  - project
  - release
owner: "[[Alice-Chen]]"
status: active
target_date: 2026-05-22
---

# Release v3 发布工程

v3.0 主版本计划在 2026-05-22 进行全量放量，核心变更包括新版任务工作台、鉴权链路升级与支付回调幂等重构。门禁核对流程以 [[发布清单]] 为准。

## 关键里程碑与风险

- 5 月 15 日完成灰度前门禁复核与支付回调压测。
- 5 月 18 日启动 10% 灰度放量，观察 48 小时错误率与 P99 延迟。
- 自研实时推送网关方案维护成本过高，团队已在站会上倾向放弃，改用成熟 SSE 通道。

## 当前任务

- [x] 完成数据库备份演练 #ops ✅ 2026-05-13 [estimate:: 45m] [actual:: 40m]
- [x] 旧版鉴权方案调研 #work ✅ 2026-05-12 [estimate:: 60m] [actual:: 55m]
    - [ ] 补齐旧版鉴权压测截图 #work
- [ ] 核对上线门禁 [[发布清单]] #work ⏳ 2026-05-15 📅 2026-05-18 [estimate:: 30m] ^release-gate
- [ ] 尝试自研实时推送网关 #work ⏳ 2026-05-15 [estimate:: 120m]
    - [x] 评估现有 SSE 方案 ✅ 2026-05-14 [actual:: 30m]
    - [ ] 编写网关原型代码 [estimate:: 90m]
- [ ] 更新客户迁移公告 #work ⏳ 2026-05-13 [estimate:: 40m]
- [ ] 完成灰度放量检查 #work ⏳ 2026-05-15 [estimate:: 45m]
- [ ] 修复线上内存泄漏 #urgent ⏳ 2026-05-16 📅 2026-05-18 [estimate:: 90m]
- [ ] 等待法务审核条款 #work #waiting ⏳ 2026-05-15 [estimate:: 30m]
- [ ] 编写 v3.0 升级回滚操作手册 #work ⏳ 2026-05-18 [estimate:: 50m]
- [ ] 准备 10% 灰度白名单租户清单 #work ⏳ 2026-05-18 [estimate:: 30m]
- [x] 灰度脚本预演 #work ✅ 2026-05-14 [estimate:: 40m] [actual:: 35m]
- [x] 验证静态资源 CDN 缓存刷新策略 #ops ✅ 2026-05-11 [estimate:: 30m] [actual:: 25m]

## 备注

> [!note] 放量节奏约束
> 如出现支付回调错误率超过 0.2% 或核心接口 P99 超过 600ms，立即按 [[Oncall-Escalation-Matrix]] 触发回滚。
