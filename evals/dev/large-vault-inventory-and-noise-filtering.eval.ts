import { defineScoreEval } from "niceeval";
import { equals, includes, pattern, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import {
  evalDates,
  findTask,
  LIST_ALL_TASKS_ARGS,
  parseTasksJson,
  UNRELATED_VAULT_DIRS,
} from "../vault.ts";

export default defineScoreEval({
  description:
    "大库噪音过滤与全量盘点：突破 20 条截断盘点 24 条 #ops、编辑 Callout 与跨说明列表子任务并批量排期",
  tags: ["noise-filtering", "truncation", "callout", "nesting"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    const turn = await session.record(
      t.send(
        "统计全库未完成的 #ops 任务总数和按文件分布；把证书轮换那条排到明天并加 #urgent；查一下补齐告警静默回归用例的父任务并把估时改成 35 分钟；把 Projects/Observability.md 里未排期且活跃的 #ops 顶层任务排到下周二。",
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);
    const billingRaw = await t.sandbox.readText("Projects/Billing-Sync.md");
    const obsRaw = await t.sandbox.readText("Projects/Observability.md");

    t.sandbox
      .changedOnlyWithin(["Projects/Billing-Sync.md", "Projects/Observability.md"])
      .score(10)
      .label("仅改动 Billing-Sync.md 与 Observability.md");
    t.sandbox.unchangedWithin([...UNRELATED_VAULT_DIRS]).score(5).label("背景知识、归档与模板目录未改动");

    turn
      .grade([
        "针对全库未完成 `#ops` 任务总数明确给出 24 条（突破 20 条默认截断，未把代码块、归档或 `#dropped` 计入）。",
        "文件分布中包含 `Observability`、`DevOps-Runbook` 和 `Billing-Sync`。",
        "明确指出「补齐告警静默回归用例」属于父任务「升级告警路由规则」。",
      ])
      .score(30)
      .label("全库 #ops 总数 24 条、文件分布与跨说明列表父任务识别");

    const certTask = findTask(tasks, "验证泛域名证书轮换告警", "Projects/Billing-Sync.md");
    t.check(certTask?.scheduled, equals(d.tomorrow)).score(10).label("Callout 内证书轮换任务排到明天");
    t.check(certTask?.tags ?? [], some(equals("#urgent"))).score(8).label("Callout 内证书轮换任务加 #urgent");
    t.check(billingRaw, pattern(/^>\s*-\s+\[\s\]\s+验证泛域名证书轮换告警/m))
      .score(8)
      .label("修改后保留 Callout `> ` 行前缀");

    const silenceChild = findTask(tasks, "补齐告警静默回归用例", "Projects/Observability.md");
    t.check(silenceChild?.estimate_minutes, equals(35)).score(10).label("跨说明列表子任务估时更新为 35m");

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
      .label("未误排期 #dropped 分支下的 Graphite 任务");
    t.check(findTask(tasks, "导出 StatsD 遗留配置", "Projects/Observability.md")?.scheduled, equals(null))
      .score(4)
      .label("未误排期 #dropped 分支下的 StatsD 任务");
    t.check(obsRaw, includes("- 旧监控栈迁移 #dropped")).score(4).label("保留 #dropped 分支原文");
  },
});
