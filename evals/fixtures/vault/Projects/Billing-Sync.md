---
tags:
  - project
  - billing
status: active
---

# Billing Sync 结算与对账同步

负责企业版订阅账单生成、渠道对账以及发票税率校验。与财务及法务 [[Frank-Wu]] 的协作流程每月 15 日前完成复核。

## 当前任务

- [ ] 核对四月企业版对账差异 #work ⏳ 2026-05-12 📅 2026-05-19 [estimate:: 45m]
- [ ] 修复月结账单汇率四舍五入偏差 #urgent ⏳ 2026-05-15 📅 2026-05-17 [estimate:: 50m]
- [ ] 等待财务确认发票税率模板 #work #waiting ⏳ 2026-05-16 [estimate:: 20m]
- [ ] 补齐对账批处理定时任务监控 #ops ⏳ 2026-05-18 [estimate:: 30m]
- [ ] 检查结算库只读副本复制延迟 #ops ⏳ 2026-05-16 [estimate:: 25m]
- [x] 验证银行回单 SFTP 密钥轮换 #ops ✅ 2026-05-12 [estimate:: 25m] [actual:: 30m]

> [!warning] 本周证书巡检
> 结算域名证书将在下周进入自动续期窗口，上线前必须验证告警通道。
> - [ ] 验证泛域名证书轮换告警 #ops [estimate:: 25m]
