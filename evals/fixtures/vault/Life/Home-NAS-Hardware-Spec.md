---
title: 家庭 NAS 硬件配置与 3-2-1 备份架构
tags:
  - homelab
  - nas
  - storage
  - backup
created: 2026-02-11
updated: 2026-11-25
os: TrueNAS SCALE 24.04
---

# 家庭 NAS 硬件配置与 3-2-1 备份架构

这台自组 NAS 主要承载三个需求：RAW 摄影原片与 4K 家庭视频归档、Obsidian 笔记库和个人文档加密同步、以及 Jellyfin 影视库与几个轻量 Docker 服务。装机核心诉求是**低功耗、静音（放书房角落，见 [[Apartment-Renovation-Notes]] 弱电柜留位）、ECC 内存保障 ZFS 数据完整性**。

## 硬件配置清单

| 部件 | 具体型号与规格 | 采购价格 (CNY) | 选型理由 |
| --- | --- | --- | --- |
| 机箱 | Jonsbo N3（8 盘位 ITX，含背板） | 720 | 体积小巧，前部热插拔方便，换了猫头鹰散热扇 |
| 主板 + CPU | 铭瑄 MS-Terminator B760ITX + Intel i3-12100 | 1,350 | 核显 UHD 730 硬解 AV1/HEVC 够用，待机功耗低 |
| 内存 | Kingston Server Premier 32GB×2 DDR4（或非ECC替代方案：普通 64GB） | 1,100 | 注释：B760 不支持 ECC，若下台换 W680 主板再上 ECC |
| 电源 | 海盗船 SF450 Platinum（全模组 SFX） | 680 | 低负载转换效率高，满载静音，线材柔软好理线 |
| 系统盘 | 两块 Intel Optane P1600X 118GB（M.2 Mirror） | 460 | 高耐久度，专跑 TrueNAS 系统与 Docker/App 池 |
| 存储数据盘 | 4× 西部数据 HC550 16TB（企业级氦气盘，ZFS RAIDZ1） | 4,800 | 可用空间约 43.6 TiB，保留 2 盘位日后扩镜像组 |
| 网卡 | 板载 2.5G + PCIe 转接 Intel X550-T2 双万兆 | 380 | 直连 Mac Studio 万兆剪辑与拷贝素材 |
| UPS 不间断电源 | APC BK650M2-CH（带 USB 通信线） | 450 | 停电后自动触发 TrueNAS 优雅关机，保护 ZFS 池 |

日常整机 4 盘休眠时待机功耗约 26W，全速读写约 58W，放置在弱电柜抽拉托盘内，夜间几乎听不到风扇声。

## 存储池与数据集划分

- **Pool 1: `fast-nvme`（2× 500GB NVMe Mirror）**
  - `/mnt/fast-nvme/apps`：Docker 容器配置（Immich、Jellyfin 元数据、Vaultwarden、Syncthing）。
  - `/mnt/fast-nvme/timemachine-scratch`：临时高速缓存目录。
- **Pool 2: `tank`（4× 16TB RAIDZ1，`ashift=12`，`compression=lz4`）**
  - `/mnt/tank/photos`：Lightroom 目录与历年 RAW 原片（按年份分目录，只读快照）。
  - `/mnt/tank/documents`：个人证件扫描、合同、税务资料（见 [[Tax-Deduction-Rules-2026]]）及 Obsidian 仓库归档。
  - `/mnt/tank/media`：蓝光原盘与剧集（不做异地备份，丢了可重下）。
  - `/mnt/tank/timemachine`：MacBook Pro 与 Mac mini 的 SMB Time Machine 配额限制 2TB。

## 3-2-1 备份策略（关键数据绝不裸奔）

只靠 RAID 不是备份！`photos` 与 `documents` 两个核心数据集严格执行 3-2-1 规则：
1. **本地 1 份（实时快照）**：TrueNAS 每天凌晨 03:00 执行 ZFS Snapshot，保留 14 天每日快照 + 8 周每周快照 + 12 个月每月快照，防误删与勒索病毒篡改。
2. **本地离线冷备 1 份**：每季度把一块 8TB 外置移动硬盘接到前面板 USB 3.2，跑一次 `zfs send / receive` 增量同步后拔出放进防潮箱。
3. **异地加密云备份 1 份**：通过 `rclone crypt`（文件名与内容全加密）每周日凌晨同步 `documents` 和精选 JPG/重要 RAW 到 Backblaze B2 / 阿里云 OSS 归档存储（约 600GB，月费不到 15 元）。

## 维护巡检纪律

- 每月 1 号自动跑一次 `zpool scrub tank`，查看 SMART 属性中的 `Reallocated_Sector_Ct` 和 `Pending_Sector` 是否为 0。
- 每半年模拟拔掉一次 UPS 市电插头，确认 TrueNAS 在电池电量降到 30% 时能顺利完成自动关机脚本。
- Vaultwarden 的数据库每天单独加密打包推一份到个人邮箱和移动硬盘，防止 NAS 主机炸了连密码库也打不开的“鸡生蛋死锁”。
