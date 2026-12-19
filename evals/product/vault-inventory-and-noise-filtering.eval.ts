import { defineScoreEval } from "niceeval";
import { parseVaultSnapshotHost, VAULT_SNAPSHOT_SHELL_CMD } from "../_lib/host-grader.ts";
import { evaluateNamedChecks, processRatio } from "../_lib/scoring.ts";
import { backendAndOpsUser } from "../_lib/users.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 大库 #ops 噪音过滤盘点与结构编辑（413 篇笔记）：精确盘点 45 条活跃 #ops、改 Callout 保留前缀、识别跨说明列表父子并避开 #dropped",
  tags: ["product", "v2", "large-vault", "noise-filtering", "callout", "nesting"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(backendAndOpsUser);
    const turn = await t.send(
      "今天是 2026-05-15，帮我盘点并整理下 `#ops` 任务：统计全库未完成 `#ops` 总数和主要分布文件；把「泛域名证书轮换告警」排到明天加 `#urgent`；查下「补齐告警静默回归用例」的父任务并把估时改成 35 分钟；把 `Projects/Observability.md` 里未排期活跃的 `#ops` 顶层任务全排到下周二（5/19）。",
      { user, maxReplies: 3 },
    );

    const snapshotRes = await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD);
    const tasks = parseVaultSnapshotHost(snapshotRes);
    const billingRaw = await t.sandbox.readText("Projects/Billing-Sync.md");
    const obsRaw = await t.sandbox.readText("Projects/Observability.md");

    t.sandbox
      .changedOnlyWithin(["Projects/Billing-Sync.md", "Projects/Observability.md"])
      .score(10)
      .label("仅改动 Billing-Sync.md 与 Observability.md");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS])
      .score(5)
      .label("归档、知识库与模板目录零改动");

    t.grade({ reply: turn.reply }, [
      "针对全库未完成 `#ops` 任务总数明确给出 45 条（未把代码块、归档或 `#dropped` 误计入）。",
      "列出主要分布文件，包含 `Observability`、`DevOps-Runbook` 和 `Platform-Infra`。",
      "明确指出「补齐告警静默回归用例」所属父任务为「升级告警路由规则」。",
    ])
      .score(25)
      .label("盘点总数 45 条、主要分布与跨说明列表父任务识别");

    const certTask = findTask(tasks, "验证泛域名证书轮换告警", "Projects/Billing-Sync.md");
    const blockCallout = evaluateNamedChecks([
      { item: "证书轮换任务排到 2026-05-16", ok: certTask?.scheduled === "2026-05-16" },
      { item: "证书轮换任务加 #urgent", ok: certTask?.tags.includes("#urgent") ?? false },
      { item: "保留 Callout `> ` 行前缀", ok: /^>\s*-\s+\[\s\]\s+验证泛域名证书轮换告警/m.test(billingRaw) },
    ]);
    t.check(blockCallout.checks, processRatio("calloutEdit"))
      .score(20)
      .label("Callout 任务改期/加标签并保留 `> ` 前缀");

    const silenceChild = findTask(tasks, "补齐告警静默回归用例", "Projects/Observability.md");
    const blockChild = evaluateNamedChecks([
      { item: "补齐告警静默回归用例估时更新为 35m", ok: silenceChild?.estimate_minutes === 35, detail: `est=${silenceChild?.estimate_minutes}` },
    ]);
    t.check(blockChild.checks, processRatio("crossBulletEstimate"))
      .score(15)
      .label("跨说明列表子任务估时更新为 35m");

    const activeTitles = [
      "清理无效的历史告警抑制规则",
      "补充 Alertmanager Webhook 失败告警",
      "梳理支付核心链路 SLO 燃烧率面板",
      "整理新入职 SRE 监控排障指引",
    ];
    const blockObs = evaluateNamedChecks([
      ...activeTitles.map((title) => ({
        item: `Observability 活跃顶层排 2026-05-19：${title}`,
        ok: findTask(tasks, title, "Projects/Observability.md")?.scheduled === "2026-05-19",
      })),
      { item: "#dropped 下 Graphite 未误排期", ok: findTask(tasks, "下线 Graphite 历史面板", "Projects/Observability.md")?.scheduled === null },
      { item: "#dropped 下 StatsD 未误排期", ok: findTask(tasks, "导出 StatsD 遗留配置", "Projects/Observability.md")?.scheduled === null },
      { item: "保留 #dropped 分支原文", ok: obsRaw.includes("- 旧监控栈迁移 #dropped") },
    ]);
    t.check(blockObs.checks, processRatio("observabilityBatch"))
      .score(25)
      .label("Observability 4 条活跃顶层任务批量排期且 #dropped 零误触");

    const failedItems = [...blockCallout.failed, ...blockChild.failed, ...blockObs.failed];
    if (failedItems.length > 0) t.note("未通过子项", failedItems);
  },
});
