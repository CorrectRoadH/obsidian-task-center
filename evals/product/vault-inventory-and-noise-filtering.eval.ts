import { defineScoreEval } from "niceeval";
import { equals, includes, pattern, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import {
  evalDates,
  findTask,
  parseVaultSnapshot,
  UNRELATED_VAULT_DIRS,
  VAULT_SNAPSHOT_SHELL_CMD,
} from "../vault.ts";

export default defineScoreEval({
  description:
    "大库 #ops 梳理盘点与结构编辑（413 篇笔记）：精确盘点 45 条活跃 #ops、改 Callout 保留前缀、识别跨说明列表父子并避开 #dropped",
  tags: ["product", "v2", "large-vault", "noise-filtering", "callout", "nesting"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);

    const turn = await t.send(
      `统计全库未完成的 #ops 任务总数和主要分布文件；把泛域名证书轮换告警排到明天并加 #urgent；查一下「补齐告警静默回归用例」属于哪个父任务，并把「补齐告警静默回归用例」这条子任务的估时改成 35 分钟；把 Projects/Observability.md 里未排期且活跃的 #ops 顶层任务排到下周二（${d.nextTue}）。`,
    );

    const tasks = await parseVaultSnapshot(await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD));
    const billingRaw = await t.sandbox.readText("Projects/Billing-Sync.md");
    const obsRaw = await t.sandbox.readText("Projects/Observability.md");

    t.sandbox
      .changedOnlyWithin(["Projects/Billing-Sync.md", "Projects/Observability.md"])
      .score(10)
      .label("仅改动 Billing-Sync.md 与 Observability.md");
    t.sandbox.unchangedWithin([...UNRELATED_VAULT_DIRS]).score(5).label("归档、知识库与模板目录零改动");

    t.grade({ reply: turn.reply }, [
      "针对全库未完成 `#ops` 任务总数明确给出 45 条（未把代码块、归档或 `#dropped` 误计入）。",
      "列出主要分布文件，包含 `Observability`、`DevOps-Runbook` 和 `Platform-Infra`。",
      "明确指出「补齐告警静默回归用例」所属父任务为「升级告警路由规则」。",
    ])
      .score(25)
      .label("盘点总数 45 条、主要分布与跨说明列表父任务识别");

    const certTask = findTask(tasks, "验证泛域名证书轮换告警", "Projects/Billing-Sync.md");
    t.check(certTask?.scheduled, equals(d.tomorrow)).score(7).label("证书轮换任务排到明天");
    t.check(certTask?.tags ?? [], some(equals("#urgent"))).score(6).label("证书轮换任务加 #urgent");
    t.check(billingRaw, pattern(/^>\s*-\s+\[\s\]\s+验证泛域名证书轮换告警/m))
      .score(7)
      .label("保留 Callout `> ` 行前缀");

    const silenceChild = findTask(tasks, "补齐告警静默回归用例", "Projects/Observability.md");
    t.check(silenceChild?.estimate_minutes, equals(35)).score(15).label("跨说明列表子任务估时更新为 35m");

    t.check(findTask(tasks, "清理无效的历史告警抑制规则", "Projects/Observability.md")?.scheduled, equals(d.nextTue))
      .score(4)
      .label("「清理无效的历史告警抑制规则」排到下周二");
    t.check(findTask(tasks, "补充 Alertmanager Webhook 失败告警", "Projects/Observability.md")?.scheduled, equals(d.nextTue))
      .score(4)
      .label("「补充 Alertmanager Webhook 失败告警」排到下周二");
    t.check(findTask(tasks, "梳理支付核心链路 SLO 燃烧率面板", "Projects/Observability.md")?.scheduled, equals(d.nextTue))
      .score(4)
      .label("「梳理支付核心链路 SLO 燃烧率面板」排到下周二");
    t.check(findTask(tasks, "整理新入职 SRE 监控排障指引", "Projects/Observability.md")?.scheduled, equals(d.nextTue))
      .score(4)
      .label("「整理新入职 SRE 监控排障指引」排到下周二");
    t.check(findTask(tasks, "下线 Graphite 历史面板", "Projects/Observability.md")?.scheduled, equals(null))
      .score(4)
      .label("未误排期 #dropped 下的 Graphite 任务");
    t.check(findTask(tasks, "导出 StatsD 遗留配置", "Projects/Observability.md")?.scheduled, equals(null))
      .score(4)
      .label("未误排期 #dropped 下的 StatsD 任务");
    t.check(obsRaw, includes("- 旧监控栈迁移 #dropped")).score(1).label("保留 #dropped 分支原文");
  },
});
