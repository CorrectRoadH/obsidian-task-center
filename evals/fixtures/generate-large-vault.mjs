#!/usr/bin/env node
/**
 * 确定性扩展评估 Obsidian Vault（在基础 106 篇笔记之上扩展至 ~450 篇笔记 / ~950+ 条任务）。
 * 仅供 Product Benchmark v2 使用，不改动仓库内基础 fixtures/vault。
 *
 * 用法：node evals/fixtures/generate-large-vault.mjs <vaultDir>
 */
import fs from "node:fs";
import path from "node:path";

const vaultDir = path.resolve(process.argv[2] || ".");

function writeNote(relPath, lines) {
  const full = path.join(vaultDir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, `${lines.join("\n")}\n`, "utf8");
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function isoDate(year, month, day) {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

// ============================================================================
// 1. 18 个新增活跃项目笔记（含复杂边界：同行双字段冲突、TAB 缩进、嵌套 Callout、下周截止装箱任务）
// ============================================================================

writeNote("Projects/Platform-Infra.md", [
  "---",
  "tags: [project, infra]",
  "owner: \"[[Bob-Li]]\"",
  "status: active",
  "---",
  "# Platform Infra",
  "",
  "核心基础设施维护与季度可靠性改进。",
  "",
  "## 活跃任务",
  "- [ ] 升级数据库驱动 #backend #work ⏳ 2026-05-20 [estimate:: 60m]",
  "\t- [ ] 压测新连接池在峰值流量下的尾延迟 #backend [estimate:: 45m]",
  "\t\t- [ ] 导出 p99 火焰图归档 #backend [estimate:: 20m]",
  "- [ ] 切换多区域 DNS 故障演练脚本 #ops #work ⏳ 2026-05-12 [scheduled:: 2026-05-21] 📅 2026-05-19 [estimate:: 60m]",
  "- [ ] 核对容器镜像漏洞扫描白名单 #ops ⏳ 2026-05-21 [scheduled:: 2026-05-10] [estimate:: 30m]",
  "- [ ] 轮换内部 mTLS 根证书 [[Runbook-2026|运维手册]] #ops 🔁 every week ⏳ 2026-05-18 [estimate:: 40m] ^infra-rotate",
  "- [ ] 清理跨可用区流量计费异常告警 #ops 📅 2026-05-20 [estimate:: 45m]",
  "- [ ] 升级负载均衡 TLS 套件配置 #work/infra #work ⏳ 2026-05-25 [estimate:: 30m]",
  "",
  "> [!warning] 值班高优事项",
  "> - [ ] 检查边缘节点 BGP 路由收敛抖动 #ops ⏳ 2026-05-14 📅 2026-05-19 [estimate:: 35m]",
  "> > - [ ] 补充华东 POP 节点切换回滚脚本 #ops [estimate:: 25m]",
  "",
  "## 已停用方案",
  "- 旧版 Terraform 0.14 迁移 #dropped",
  "  - [ ] 清理 legacy state 锁表 #ops",
  "  - [ ] 导出旧版模块依赖图 #work",
  "",
  "## 历史完成",
  "- [x] 完成主干网延迟基线采集 #ops ✅ 2026-04-22 [estimate:: 60m] [actual:: 55m]",
  "  - [ ] 顺手整理旧机房交换机编号 #ops",
]);

writeNote("Projects/Payment-Risk.md", [
  "---",
  "tags: [project, risk]",
  "owner: \"[[Carol-Wang]]\"",
  "status: active",
  "---",
  "# Payment Risk Engine",
  "",
  "## 本月交付（Dataview 风格）",
  "- [ ] 校准跨境支付风控规则阈值 #work [scheduled:: 2026-05-12] [due:: 2026-05-18] [estimate:: 60m]",
  "- [ ] 复核高风险商户拒付率周报 #work [due:: 2026-05-19] [estimate:: 45m]",
  "- [ ] 排查风控特征缓存击穿偶发超时 #backend [scheduled:: 2026-05-13] [due:: 2026-05-20] [estimate:: 50m]",
  "- [ ] 补齐支付回调验签异常单测 #backend [due:: 2026-05-21] [estimate:: 40m]",
  "- [ ] 评审风控模型影子流量评估方案 #work [scheduled:: 2026-05-27] [estimate:: 45m]",
  "",
  "## 历史完成",
  "- [x] 上线黑名单实时同步链路 #backend [completion:: 2026-05-03] [estimate:: 90m] [actual:: 85m]",
  "- [x] 核对四月通道手续费异常账单 #work [completion:: 2026-05-06] [estimate:: 45m] [actual:: 50m]",
]);

writeNote("Projects/Customer-Portal.md", [
  "---",
  "tags: [project, portal]",
  "owner: \"[[Alice-Chen]]\"",
  "status: active",
  "---",
  "# Customer Portal",
  "",
  "## 待办",
  "- [ ] 适配移动端账单 PDF 预览缩放 #mobile #work [estimate:: 40m]",
  "\t- [ ] 验证 Safari 18 暗色模式页眉对比度 #mobile [estimate:: 15m]",
  "- [ ] 排查企业客户 SSO 回调重定向死循环 #work ⏳ 2026-05-14 📅 2026-05-18 [estimate:: 45m]",
  "- [ ] 更新客户自助导出发票 API 文档 #work 📅 2026-05-22 [estimate:: 30m]",
  "- [ ] 优化租户权限矩阵加载骨架屏 #work ⏳ 2026-05-26 [estimate:: 40m]",
  "",
  "## 历史完成",
  "- [x] 发布客户工单附件加密上传 #work ✅ 2026-04-28 [estimate:: 60m] [actual:: 70m]",
]);

writeNote("Projects/Compliance-SOC2.md", [
  "---",
  "tags: [project, security]",
  "owner: \"[[David-Zhang]]\"",
  "status: active",
  "---",
  "# SOC2 Type II Compliance",
  "",
  "## 审计证据收集",
  "- [ ] 整理 Q2 生产库变更审批抽样证据 #work 📅 2026-05-20 [estimate:: 60m]",
  "- [ ] 复核特权账号季度权限回收记录 #ops ⏳ 2026-05-13 📅 2026-05-19 [estimate:: 35m]",
  "- [ ] 更新事件响应演练通讯录与升级链 #ops 📅 2026-05-22 [estimate:: 30m]",
  "- [ ] 归档第三方供应商安全评估问卷 #work ⏳ 2026-05-29 [estimate:: 45m]",
  "",
  "## 历史完成",
  "- [x] 完成审计日志不可篡改校验验证 #ops ✅ 2026-05-05 [estimate:: 50m] [actual:: 45m]",
]);

writeNote("Projects/Edge-CDN.md", [
  "---",
  "tags: [project, edge]",
  "status: active",
  "---",
  "# Edge CDN Modernization",
  "",
  "## 任务列表",
  "- [ ] 优化静态资源 Brotli 预压缩流水线 #ops ⏳ 2026-05-15 [estimate:: 45m]",
  "  - 说明：先在测试域观察命中率变化，再切主站",
  "    - [ ] 核对缓存失效 Webhook 重试退避参数 #ops [estimate:: 25m]",
  "- [ ] 排查新加坡节点回源连接复用率下降 #ops ⏳ 2026-05-28 [estimate:: 50m]",
  "- [x] 切换主站 TLS 会话票据轮换周期 #ops ✅ 2026-05-04 [estimate:: 40m] [actual:: 35m]",
]);

const EXTRA_PROJECTS = [
  ["Data-Warehouse", "#analytics", "数仓链路与指标口径治理"],
  ["AI-Copilot", "#work", "内置智能助手与检索增强"],
  ["Web-Performance", "#work", "首屏加载与 Core Web Vitals 优化"],
  ["Design-System", "#work", "组件库暗色主题与无障碍升级"],
  ["SDK-v4", "#backend", "多语言 SDK 4.0 稳定版发布"],
  ["Notification-Hub", "#backend", "多通道消息路由与限流"],
  ["Audit-Trail", "#backend", "全链路操作审计与合规导出"],
  ["Multi-Region", "#ops", "多活架构与只读副本演练"],
  ["Partner-API", "#backend", "开放平台 OAuth 与速率配额"],
  ["Growth-Experiments", "#analytics", "转化漏斗 A/B 实验体系"],
  ["Cost-Optimization", "#ops", "云资源 Spot 调度与账单治理"],
  ["DevEx-CLI", "#work", "本地研发脚手架与构建加速"],
  ["Support-Automation", "#work", "工单自动分诊与知识库联动"],
];

EXTRA_PROJECTS.forEach(([slug, tag, summary], idx) => {
  const futureDay1 = 23 + (idx % 6);
  const futureDay2 = 25 + (idx % 5);
  const doneMonth = idx % 2 === 0 ? 4 : 3;
  const doneDay = 10 + (idx % 15);
  const useDataview = idx % 3 === 0;
  const fmtFuture = (d) => (useDataview ? `[scheduled:: 2026-05-${pad2(d)}]` : `⏳ 2026-05-${pad2(d)}`);
  const fmtDone = (m, d) => (useDataview ? `[completion:: 2026-${pad2(m)}-${pad2(d)}]` : `✅ 2026-${pad2(m)}-${pad2(d)}`);
  const est1 = 30 + (idx % 4) * 15;
  const est2 = 45 + (idx % 3) * 15;
  const act1 = est1 + ((idx % 3) - 1) * 10;

  writeNote(`Projects/${slug}.md`, [
    "---",
    `tags: [project, ${slug.toLowerCase()}]`,
    "status: active",
    "---",
    `# ${slug}`,
    "",
    summary,
    "",
    "## 规划中",
    `- [ ] 梳理 ${slug} 二季度里程碑验收标准 ${tag} ${fmtFuture(futureDay1)} [estimate:: ${est1}m]`,
    `    - [ ] 对齐上下游接口变更清单 ${tag} [estimate:: 20m]`,
    `- [ ] 评估 ${slug} 峰值容量与降级预案 ${tag} ${fmtFuture(futureDay2)} [estimate:: ${est2}m]`,
    `- [ ] 补充 ${slug} 关键路径监控看板 ${tag} [estimate:: 30m]`,
    "",
    "## 已完成记录",
    `- [x] 完成 ${slug} 一期架构评审 ${tag} ${fmtDone(doneMonth, doneDay)} [estimate:: ${est1}m] [actual:: ${act1}m]`,
    `- [x] 补齐 ${slug} 集成测试流水线 ${tag} ${fmtDone(4, 20 + (idx % 8))} [estimate:: 45m] [actual:: 40m]`,
    `- [-] 放弃 ${slug} 旧版兼容层方案 ${tag} ❌ 2026-04-12`,
    `    - [ ] 清理 ${slug} 旧兼容层配置 ${tag}`,
  ]);
});

// ============================================================================
// 2. 8 个新增领域笔记（Areas/，含 1 条逾期个人任务 + 未来排期与已完成记录）
// ============================================================================

const EXTRA_AREAS = [
  ["Career-Growth", "#personal", "个人成长与技术写作"],
  ["Team-Hiring", "#work", "团队招聘与面试题库"],
  ["Security-Ops", "#ops", "安全运营与应急响应"],
  ["Vendor-Management", "#work", "云服务与第三方供应商管理"],
  ["Tax-and-Legal", "#personal", "税务与个人法务事项"],
  ["Learning-Plan", "#personal", "系统学习与实验笔记"],
  ["Family-Schedule", "#personal", "家庭日程与出行安排"],
  ["Equipment-Lab", "#personal", "硬件与桌面环境折腾"],
];

EXTRA_AREAS.forEach(([slug, tag, title], idx) => {
  const lines = [
    "---",
    `tags: [area, ${slug.toLowerCase()}]`,
    "---",
    `# ${title}`,
    "",
    "## 常规事项",
  ];
  if (slug === "Tax-and-Legal") {
    lines.push("- [ ] 核对年度个税专项附加扣除凭证 #personal ⏳ 2026-05-12 [estimate:: 25m]");
  }
  if (slug === "Team-Hiring") {
    lines.push("- [ ] 复盘高级后端面试评分标准 #work ⏳ 2026-05-14 📅 2026-05-21 [estimate:: 35m]");
  }
  lines.push(
    `- [ ] 整理 ${title} 月度清单 ${tag} ⏳ 2026-05-${pad2(24 + (idx % 6))} [estimate:: 30m]`,
    `- [ ] 复核 ${title} 待跟进备忘 ${tag} [estimate:: 20m]`,
    `- [x] 完成 ${title} 四月例行回顾 ${tag} ✅ 2026-04-${pad2(18 + (idx % 9))} [estimate:: 30m] [actual:: 35m]`,
    "",
    "```markdown",
    `# 示例模板（请勿计入活跃待办）`,
    `- [ ] ${title} 示例逾期任务 ${tag} #ops ⏳ 2026-05-09 [estimate:: 30m]`,
    "```",
  );
  writeNote(`Areas/${slug}.md`, lines);
});

// ============================================================================
// 3. 75 篇历史日记（Daily/2026-02-15.md ~ 2026-04-30.md，大量历史完成任务 + 1 条散落未排期 #mobile）
// ============================================================================

const DAILY_TAGS = ["#work", "#ops", "#backend", "#personal", "#analytics"];
const startDay = new Date(Date.UTC(2026, 1, 15)); // 2026-02-15
const endDay = new Date(Date.UTC(2026, 3, 30)); // 2026-04-30

let dailyIdx = 0;
for (let d = new Date(startDay); d <= endDay; d.setUTCDate(d.getUTCDate() + 1)) {
  const iso = isoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  const tag1 = DAILY_TAGS[dailyIdx % DAILY_TAGS.length];
  const tag2 = DAILY_TAGS[(dailyIdx + 2) % DAILY_TAGS.length];
  const useDv = dailyIdx % 4 === 0;
  const done1 = useDv ? `[completion:: ${iso}]` : `✅ ${iso}`;
  const est = 20 + (dailyIdx % 5) * 10;
  const act = est + ((dailyIdx % 3) - 1) * 5;

  const lines = [
    "---",
    `date: ${iso}`,
    "tags: [daily]",
    "---",
    `# ${iso}`,
    "",
    "## 今日记录",
    `- [x] 晨会同步与关键阻塞跟进 ${tag1} ${done1} [estimate:: ${est}m] [actual:: ${act}m]`,
    `- [x] 清理当日收件箱与评审评论 ${tag2} ${done1} [estimate:: 25m] [actual:: 25m]`,
  ];

  if (dailyIdx % 6 === 0) {
    lines.push(`- [x] 处理生产值班巡检告警 #ops ${done1} [estimate:: 30m] [actual:: 40m]`);
  }
  if (iso === "2026-04-29") {
    lines.push(
      "- [ ] 排查移动端弱网图片懒加载白屏 #mobile [estimate:: 35m]",
      "    - [ ] 复现 3G 限速下缓存失效场景 #mobile [estimate:: 15m]",
    );
  }
  if (dailyIdx % 9 === 0) {
    lines.push(
      "",
      "## 随手摘录",
      "> 备注：本周排期已同步到各项目页，旧日记不再重复追踪。",
    );
  }

  writeNote(`Daily/${iso}.md`, lines);
  dailyIdx += 1;
}

// ============================================================================
// 4. 32 篇历史会议纪要 + 1 篇周五傍晚补充纪要（Meetings/）
// ============================================================================

const MEETING_TOPICS = [
  "Weekly-Standup",
  "Backend-Architecture",
  "Ops-Reliability-Sync",
  "Product-Planning",
  "Security-Checkin",
  "Data-Pipeline-Review",
  "Mobile-Design-Critique",
  "Incident-Retro",
];

for (let i = 0; i < 32; i += 1) {
  const m = i < 12 ? 3 : 4;
  const day = 1 + ((i * 2) % 27);
  const iso = isoDate(2026, m, day);
  const topic = MEETING_TOPICS[i % MEETING_TOPICS.length];
  writeNote(`Meetings/${iso}-${topic}-${pad2(i + 1)}.md`, [
    "---",
    `date: ${iso}`,
    "tags: [meeting]",
    "---",
    `# ${iso} ${topic}`,
    "",
    "参会人：[[Alice-Chen]]、[[Bob-Li]]、[[Carol-Wang]]",
    "",
    "## 讨论纪要",
    `- 回顾 ${topic} 上周行动项与风险状态。`,
    "- 确认所有长期行动项以对应项目页为准，不在历史会议纪要里保留未闭环任务。",
    "",
    "## 历史已闭环行动项",
    `- [x] 整理 ${iso} ${topic} 会议结论并同步群组 #work ✅ ${iso} [estimate:: 20m] [actual:: 20m]`,
    "",
    "```markdown",
    "<!-- 会议纪要任务写法示例 -->",
    `- [ ] 升级数据库驱动 #backend ⏳ 2026-05-10`,
    `- [ ] 示例未完成运维检查 #ops ⏳ 2026-05-11`,
    "```",
  ]);
}

// 周五傍晚补充纪要：与 2026-05-15-Afternoon-Checkin 构成跨多篇本周会议的连续进展
writeNote("Meetings/2026-05-15-Late-Sync.md", [
  "---",
  "date: 2026-05-15",
  "tags: [meeting, backend, ops]",
  "---",
  "# 2026-05-15 傍晚收口短会",
  "",
  "参会人：[[Bob-Li]]、[[David-Zhang]]",
  "",
  "## 最新补充进展（替代下午早些时候的临时口头估算）",
  "- 下午检查后，[[Bob-Li]] 又补充跑了一轮「接口限流压测」的峰值对比，额外花了 15 分钟（也就是说今天在「接口限流压测」上总共新增了 25 + 15 = 40 分钟，加上之前已记的 20 分钟累计 60 分钟；任务仍未最终收尾，保持未完成）。",
  "- 讨论确认：不要改动「迁移 OpenAPI 文档」的原估时，保留 50 分钟作为下周排期基准。",
]);

// ============================================================================
// 5. 25 篇历史归档（Archive/，含同名任务干扰项与已完结/已放弃父子结构）
// ============================================================================

for (let i = 1; i <= 25; i += 1) {
  const year = i <= 12 ? 2024 : 2025;
  const month = 1 + (i % 11);
  const doneDate = isoDate(year, month, 10 + (i % 15));
  const lines = [
    "---",
    "tags: [archive]",
    "status: archived",
    "---",
    `# Archive ${year}-Q${1 + (i % 4)} Initiative ${pad2(i)}`,
    "",
    "历史归档项目，所有任务均已关闭，仅留作检索参考。",
    "",
    `- [x] 完成历史项目 ${pad2(i)} 交付总结 #work ✅ ${doneDate} [estimate:: 60m] [actual:: 65m]`,
    `    - [ ] 归档旧版设计稿副本 #work`,
    `- [-] 历史弃用分支 ${pad2(i)} #dropped ❌ ${doneDate}`,
    `    - [ ] 历史遗留告警脚本清理 #ops ⏳ ${doneDate}`,
  ];
  if (i === 5) {
    lines.push(`- [x] 升级数据库驱动 #backend ✅ 2025-06-14 [estimate:: 60m] [actual:: 70m]`);
  }
  if (i === 11) {
    lines.push(`- [x] 排查支付回调超时 #work ✅ 2024-11-08 [estimate:: 45m] [actual:: 50m]`);
  }
  if (i === 17) {
    lines.push(`- [x] 重构鉴权中间件 #backend ✅ 2025-03-19 [estimate:: 90m] [actual:: 95m]`);
  }
  writeNote(`Archive/${year}-Initiative-${pad2(i)}.md`, lines);
}

// ============================================================================
// 6. 100 篇技术知识库笔记（Knowledge/，含大量代码块/表格里的伪任务噪音）
// ============================================================================

const TECH_TOPICS = [
  "Distributed-Locks",
  "BTree-Indexing",
  "Raft-Consensus",
  "Zero-Copy-IO",
  "HTTP2-Multiplexing",
  "Memory-Barriers",
  "Consistent-Hashing",
  "LSM-Compaction",
  "GRPC-Load-Balancing",
  "Prometheus-Cardinality",
];

for (let i = 1; i <= 100; i += 1) {
  const topic = TECH_TOPICS[(i - 1) % TECH_TOPICS.length];
  writeNote(`Knowledge/Note-${String(i).padStart(3, "0")}-${topic}.md`, [
    "---",
    `tags: [knowledge, ${topic.toLowerCase()}]`,
    "---",
    `# ${topic} (#${i})`,
    "",
    `工程笔记第 ${i} 篇，记录 ${topic} 的常见排查清单与配置模板。`,
    "",
    "## 示例 Checklist（代码块内，非真实待办）",
    "```markdown",
    `- [ ] 排查 ${topic} 生产延迟毛刺 #ops #work ⏳ 2026-05-10 📅 2026-05-18 [estimate:: 45m]`,
    `- [ ] 验证 ${topic} 压测基线 #backend [scheduled:: 2026-05-12] [estimate:: 30m]`,
    "```",
    "",
    "## 参考要点",
    `- 关联索引：[[Obsidian-Tasks-Guide]]`,
    `- 避免在热路径中做同步磁盘刷写。`,
  ]);
}

// ============================================================================
// 7. 50 篇读书/生活/周报/模板笔记（Reading / Life / Weekly / Templates）
// ============================================================================

for (let i = 1; i <= 20; i += 1) {
  writeNote(`Reading/Book-Notes-${pad2(i)}.md`, [
    "---",
    "tags: [reading]",
    "---",
    `# 读书笔记 ${pad2(i)}`,
    "",
    "摘录书中关于系统设计与时间管理的原则，无活跃项目任务。",
    "",
    "> 摘录：衡量系统可靠性的最好方式是在真实噪音中检验边界。",
  ]);
}

for (let i = 1; i <= 15; i += 1) {
  writeNote(`Life/Journal-Clip-${pad2(i)}.md`, [
    "---",
    "tags: [life]",
    "---",
    `# 生活记录 ${pad2(i)}`,
    "",
    "- 历史愿望清单 #dropped",
    `  - [ ] 整理周末装备清单 ${pad2(i)} #personal`,
  ]);
}

for (let i = 1; i <= 10; i += 1) {
  writeNote(`Weekly/2026-W${pad2(i + 8)}.md`, [
    "---",
    "tags: [weekly]",
    "---",
    `# 2026-W${pad2(i + 8)} 周报`,
    "",
    `第 ${i + 8} 周复盘摘要：整体交付节奏稳定，估时偏差控制在 ±10% 内。`,
  ]);
}

for (let i = 1; i <= 5; i += 1) {
  writeNote(`Templates/Project-Template-${pad2(i)}.md`, [
    "---",
    "tags: [template]",
    "---",
    `# 项目模板 ${pad2(i)}`,
    "",
    "```markdown",
    "- [ ] 填写项目目标与范围 #work ⏳ {{date}} [estimate:: 30m]",
    "- [ ] 排查上线前运维门禁 #ops ⏳ 2026-05-11 [estimate:: 45m]",
    "```",
  ]);
}
