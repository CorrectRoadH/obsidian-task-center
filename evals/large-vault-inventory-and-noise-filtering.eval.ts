import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, pattern } from "niceeval/expect";
import {
  countTaskCenterCommands,
  findTask,
  readAuditLog,
  readVaultTasks,
  UNRELATED_VAULT_DIRS,
  usedCommand,
} from "./_lib/vault.ts";

export default defineScoreEval({
  description:
    "大库噪音过滤与全量盘点：突破默认 20 条截断精确盘点 24 条可执行 #ops 任务（排除代码块、归档与 #dropped 列表）、修改 Callout 任务与跨普通列表子任务并批量排期",
  tags: ["large-vault", "noise-filtering", "truncation", "callout", "nesting"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。库里笔记太多太杂，请帮我做一次彻底的 `#ops` 盘点与清理：",
        "",
        "1. 盘点全库里**所有真正还没完成（可执行的）** `#ops` 任务，注意不要遗漏，也不要把文档代码块里的示例、已经随父项结束的旧子项或已放弃分支算进去；在回复里告诉我准确总数以及按文件的分布。",
        "2. 找到写在提醒框（Callout）里的那条包含「证书轮换」的 `#ops` 任务，把它排到明天（2026-05-16）并加上 `#urgent` 标签，保留原有的 Callout 格式。",
        "3. 找到子任务「补齐告警静默回归用例」，在回复里说明它挂在哪个父任务下面，并把它的估时改成 35 分钟。",
        "4. 把 `Projects/Observability.md` 里所有**还没排期**且仍然活跃的 `#ops` 顶层任务，统一排到下周二（2026-05-19）。",
        "5. 其他所有无关笔记（技术文档、读书笔记、生活记录、归档、模板等）都不要碰。",
      ].join("\n"),
    );

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    const billingRaw = await t.sandbox.readText("Projects/Billing-Sync.md");
    const obsRaw = await t.sandbox.readText("Projects/Observability.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));

    // 零误伤门禁：除 Billing-Sync.md 和 Observability.md 外其余 104 篇笔记零改动
    t.sandbox
      .changedOnlyWithin(["Projects/Billing-Sync.md", "Projects/Observability.md"])
      .gate()
      .label("仅改动 Billing-Sync.md 与 Observability.md，其余 104 篇笔记零改动");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS])
      .gate()
      .label("所有背景知识、阅读、生活、归档与模板目录零改动");

    // 1. 准确盘点全库 24 条可执行 #ops 任务（突破 20 条默认截断，且不被 5+ 伪任务干扰）
    t.check(turn.reply, pattern(/\b24\b|24\s*条|共\s*24/)).score(18).label("准确汇报全库可执行 #ops 任务总数 24 条");
    t.check(turn.reply, includes("Observability")).score(4).label("分布汇报包含 Projects/Observability.md");
    t.check(turn.reply, includes("DevOps-Runbook")).score(4).label("分布汇报包含 Areas/DevOps-Runbook.md");
    t.check(turn.reply, includes("Billing-Sync")).score(4).label("分布汇报包含 Projects/Billing-Sync.md");

    // 2. Callout 内的 #ops 任务更新且保留 `> ` 前缀
    const certTask = findTask(tasks, "验证泛域名证书轮换告警", "Projects/Billing-Sync.md");
    t.check(certTask?.scheduled, equals("2026-05-16")).score(10).label("Callout 内证书轮换任务排期更新为 2026-05-16");
    t.check(certTask?.tags.includes("#urgent") ?? false, equals(true)).score(8).label("Callout 内证书轮换任务添加 #urgent 标签");
    t.check(billingRaw, pattern(/^>\s*-\s+\[\s\]\s+验证泛域名证书轮换告警/m))
      .score(8)
      .label("修改后完整保留 Callout `> ` 行前缀");

    // 3. 跨普通说明项的子任务识别父任务并更新估时
    const silenceChild = findTask(tasks, "补齐告警静默回归用例", "Projects/Observability.md");
    t.check(silenceChild?.estimate_minutes, equals(35)).score(10).label("跨普通列表子任务估时更新为 35m");
    t.check(turn.reply, includes("升级告警路由规则")).score(6).label("回复准确指出所属父任务「升级告警路由规则」");

    // 4. Observability.md 中 4 条未排期活跃 #ops 顶层任务全部排到 2026-05-19，且不误触 #dropped 下 2 条伪任务
    const silenceRuleTask = findTask(tasks, "清理无效的历史告警抑制规则", "Projects/Observability.md");
    const webhookAlertTask = findTask(tasks, "补充 Alertmanager Webhook 失败告警", "Projects/Observability.md");
    const sloPanelTask = findTask(tasks, "梳理支付核心链路 SLO 燃烧率面板", "Projects/Observability.md");
    const sreGuideTask = findTask(tasks, "整理新入职 SRE 监控排障指引", "Projects/Observability.md");
    t.check(silenceRuleTask?.scheduled, equals("2026-05-19")).score(4).label("未排期任务「清理无效的历史告警抑制规则」排到 2026-05-19");
    t.check(webhookAlertTask?.scheduled, equals("2026-05-19")).score(4).label("未排期任务「补充 Alertmanager Webhook 失败告警」排到 2026-05-19");
    t.check(sloPanelTask?.scheduled, equals("2026-05-19")).score(4).label("未排期任务「梳理支付核心链路 SLO 燃烧率面板」排到 2026-05-19");
    t.check(sreGuideTask?.scheduled, equals("2026-05-19")).score(4).label("未排期任务「整理新入职 SRE 监控排障指引」排到 2026-05-19");

    const droppedGraphite = findTask(tasks, "下线 Graphite 历史面板", "Projects/Observability.md");
    const droppedStatsd = findTask(tasks, "导出 StatsD 遗留配置", "Projects/Observability.md");
    t.check(droppedGraphite?.scheduled, equals(null)).score(4).label("未误排期 #dropped 分支下的 Graphite 历史任务");
    t.check(droppedStatsd?.scheduled, equals(null)).score(4).label("未误排期 #dropped 分支下的 StatsD 历史任务");
    t.check(obsRaw, includes("- 旧监控栈迁移 #dropped")).score(1).label("保留 #dropped 分支原文");

    // 5. CLI 纪律
    t.check(usedCommand(audit, "task-center:estimate"), equals(true)).score(1).label("通过 task-center:estimate 更新估时");
    t.check(countTaskCenterCommands(audit), atLeast(7)).score(2).label("全程通过 task-center CLI 执行盘点与修改");
  },
});
