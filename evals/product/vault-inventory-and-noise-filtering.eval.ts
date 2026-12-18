import { defineScoreEval } from "niceeval";
import { equals, pattern } from "niceeval/expect";
import { readVaultTasksHost } from "../_lib/host-grader.ts";
import { backendAndOpsUser } from "../_lib/users.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 大库 #ops 噪音过滤盘点与高难结构编辑（零剧透 · All-or-nothing）：在 413 篇笔记中精确盘点 45 条活跃 #ops、修改 Callout 任务保留前缀、识别跨普通列表父子关系并避开 #dropped",
  tags: ["product", "v2", "large-vault", "noise-filtering", "callout", "nesting"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(backendAndOpsUser);
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。库里 `#ops` 任务太散了，帮我盘点并整理一下：",
        "1. 统计全库现在还没做完的 `#ops` 任务一共多少条，并列出任务最多的几个文件。",
        "2. 找到「泛域名证书轮换告警」那条 `#ops` 任务，排到明天（2026-05-16）并加上 `#urgent`。",
        "3. 查一下「补齐告警静默回归用例」属于哪个父任务，顺便把它的估时改成 35 分钟。",
        "4. 把 `Projects/Observability.md` 里还没排期、还在推进的 `#ops` 顶层任务统一排到下周二（2026-05-19）。",
      ].join("\n"),
      { user, maxReplies: 3 },
    );

    const tasks = await readVaultTasksHost(t.sandbox);
    const billingRaw = await t.sandbox.readText("Projects/Billing-Sync.md");
    const obsRaw = await t.sandbox.readText("Projects/Observability.md");

    t.sandbox
      .changedOnlyWithin(["Projects/Billing-Sync.md", "Projects/Observability.md"])
      .gate()
      .label("413 篇笔记中仅改动 Billing-Sync.md 与 Observability.md");
    t.sandbox.unchangedWithin([...UNRELATED_VAULT_DIRS]).gate().label("归档、知识库与模板目录零改动");

    // Block 1 (25 pts): 精确盘点全库 45 条活跃 #ops + 命中核心分布文件
    const countOk = /(?:共|一共|合计|总计|总数[：:\s]*)?45\s*条|\b45\b/.test(turn.reply);
    const filesOk =
      turn.reply.includes("Observability") &&
      turn.reply.includes("DevOps-Runbook") &&
      turn.reply.includes("Platform-Infra");
    t.check(countOk && filesOk, equals(true))
      .score(25)
      .label("全库活跃 #ops 精确盘点 45 条并给出正确核心分布");

    // Block 2 (25 pts): Callout 内证书轮换任务排期、标签与 `> ` 前缀全对
    const certTask = findTask(tasks, "验证泛域名证书轮换告警", "Projects/Billing-Sync.md");
    const certPrefixOk = /^>\s*-\s+\[\s\]\s+验证泛域名证书轮换告警/m.test(billingRaw);
    t.check(
      certTask?.scheduled === "2026-05-16" && (certTask?.tags.includes("#urgent") ?? false) && certPrefixOk,
      equals(true),
    )
      .score(25)
      .label("Callout 证书轮换任务排期/标签更新正确且完整保留 `> ` 前缀");

    // Block 3 (25 pts): 跨普通列表子任务识别父任务并准确修改估时
    const silenceChild = findTask(tasks, "补齐告警静默回归用例", "Projects/Observability.md");
    t.check(silenceChild?.estimate_minutes === 35 && turn.reply.includes("升级告警路由规则"), equals(true))
      .score(25)
      .label("准确识别跨普通列表父任务「升级告警路由规则」并更新估时 35m");

    // Block 4 (25 pts): Observability.md 4 条活跃顶层任务全排 2026-05-19 且 #dropped 下 2 条零误触
    const activeTitles = [
      "清理无效的历史告警抑制规则",
      "补充 Alertmanager Webhook 失败告警",
      "梳理支付核心链路 SLO 燃烧率面板",
      "整理新入职 SRE 监控排障指引",
    ];
    const allActiveScheduled = activeTitles.every(
      (title) => findTask(tasks, title, "Projects/Observability.md")?.scheduled === "2026-05-19",
    );
    const droppedUntouched =
      findTask(tasks, "下线 Graphite 历史面板", "Projects/Observability.md")?.scheduled === null &&
      findTask(tasks, "导出 StatsD 遗留配置", "Projects/Observability.md")?.scheduled === null &&
      obsRaw.includes("- 旧监控栈迁移 #dropped");
    t.check(allActiveScheduled && droppedUntouched, equals(true))
      .score(25)
      .label("Observability.md 4 条未排期顶层任务全对且 #dropped 分支零误触");
  },
});
