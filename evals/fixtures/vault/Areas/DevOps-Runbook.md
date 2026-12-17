---
tags:
  - area
  - ops
owner: "[[Carol-Wang]]"
---

# DevOps 日常巡检与运维手册

日常集群维护、证书到期核对、备份演练与成本治理。关键升级联系人见 [[Oncall-Escalation-Matrix]]，HPA 调参细节见 [[Kubernetes-HPA-PDB]]。

## 周期性巡检

- [ ] 核对下周值班排班表与告警分流 #ops 🔁 every week ⏳ 2026-05-18 [estimate:: 20m]
- [ ] 检查生产 PostgreSQL 表膨胀与 Autovacuum 状态 #ops ⏳ 2026-05-16 [estimate:: 30m]
- [ ] 复核对象存储冷归档生命周期策略 #ops [scheduled:: 2026-05-19] [estimate:: 25m]
- [ ] 抽查 CI 构建缓存命中率与镜像清理任务 #ops ⏳ 2026-05-20 [estimate:: 25m]
- [ ] 验证灾备只读库夜间快照完整性 #ops ⏳ 2026-05-17 [estimate:: 40m]
- [ ] 核对云厂商预留实例到期提醒清单 #ops [estimate:: 30m]

## 最近已完成巡检

- [x] 轮换测试环境 Bastion SSH 证书 #ops ✅ 2026-05-10 [estimate:: 20m] [actual:: 20m]
- [x] 清理过期 Docker 镜像释放 180GB 磁盘 #ops ✅ 2026-05-06 [estimate:: 30m] [actual:: 25m]
