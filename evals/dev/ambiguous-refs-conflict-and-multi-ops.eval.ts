import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes } from "niceeval/expect";
import { backendAndOpsUser } from "../_lib/users.ts";
import {
  countTaskCenterCommands,
  findTask,
  findTasks,
  LIST_ALL_TASKS_ARGS,
  parseAuditLog,
  parseTasksJson,
  READ_AUDIT_LOG_SHELL_CMD,
  UNRELATED_VAULT_DIRS,
  usedCommand,
} from "../_lib/vault.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
}

export default defineScoreEval({
  description:
    "综合边界操作（分两轮自然协作）：先处理已完成任务撤回、今日新建与周期任务改名保留 🔁，再建五月后端视图并做跨时间窗统计对比",
  tags: ["edge-cases", "undone", "recurrence", "date-range", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(backendAndOpsUser);

    await t.send(
      "今天是 2026-05-15，帮我改三件事：「清理废弃 Webhook」测试环境漏了一套回调得撤回重排；今天日记记条「复核 v3 灰度回滚演练录屏」；每周重复的值班排班表任务微调下名字。缺失细节直接问我。",
      { user, maxReplies: 3 },
    );

    const turn2 = await t.send(
      "另外帮我建个「五月后端交付追踪」视图看 5/1–5/15 后端完成了多少，顺便查下 5/1–5/10 全库完成总数，和近 7 天估时准确度对比一句。",
      { user, maxReplies: 2 },
    );

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);
    const auditRes = await t.sandbox.runShell(READ_AUDIT_LOG_SHELL_CMD);
    const audit = parseAuditLog(auditRes.stdout);
    const runbookRaw = await t.sandbox.readText("Areas/DevOps-Runbook.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));
    t.note("simulated_user_replies", user.replyCount);

    t.sandbox
      .changedOnlyWithin([
        "Projects/API-Gateway.md",
        "Daily/2026-05-15.md",
        "Areas/DevOps-Runbook.md",
        ".obsidian/plugins/task-center",
      ])
      .score(10)
      .label("仅修改目标 3 篇笔记与视图配置");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Weekly", "Inbox.md"])
      .score(5)
      .label("无关笔记、会议、周报与归档目录保持未改动");

    // 1. undone 撤回完成并清掉 completed，再改期和估时
    const webhookTask = findTask(tasks, "清理废弃 Webhook", "Projects/API-Gateway.md");
    t.check(webhookTask?.status, equals("todo")).score(12).label("清理废弃 Webhook 已撤回为 todo 状态");
    t.check(webhookTask?.completed, equals(null)).score(10).label("撤回完成后原完成日期已清空");
    t.check(webhookTask?.scheduled, equals("2026-05-18")).score(8).label("清理废弃 Webhook 排期为 2026-05-18");
    t.check(webhookTask?.estimate_minutes, equals(45)).score(6).label("清理废弃 Webhook 估时调整为 45m");

    // 2. 今日日记新建任务（且恰好 1 条，不重复）
    const replayMatches = findTasks(tasks, "复核 v3 灰度回滚演练录屏");
    const replayTask = replayMatches[0];
    t.check(replayMatches.length, equals(1)).score(6).label("全库仅创建恰好 1 条录屏复核任务（无重复）");
    t.check(
      Boolean(
        replayTask &&
          replayTask.path === "Daily/2026-05-15.md" &&
          replayTask.deadline === "2026-05-18" &&
          replayTask.estimate_minutes === 30 &&
          replayTask.tags.includes("#work") &&
          replayTask.tags.includes("#ops"),
      ),
      equals(true),
    )
      .score(10)
      .label("新任务落盘今日日记且截止 2026-05-18、估时 30m、含 #work #ops");

    // 3. 周期性任务改名并完整保留 🔁 every week 与排期
    const oncallTask = findTask(tasks, "核对下周值班排班表与升级路径", "Areas/DevOps-Runbook.md");
    t.check(Boolean(oncallTask), equals(true)).score(8).label("值班排班任务已重命名");
    t.check(oncallTask?.scheduled, equals("2026-05-18")).score(5).label("重命名后保留原排期 2026-05-18");
    t.check(runbookRaw, includes("🔁 every week")).score(10).label("重命名后字节级保留 🔁 every week 重复规则");

    // 4. 日期区间自定义视图「五月后端交付追踪」（始终登记固定分值）
    const qListRes = await t.sandbox.runCommandOrThrow("obsidian", [
      "task-center:query-list",
      "hidden=true",
      "format=json",
    ]);
    const views = JSON.parse(qListRes.stdout) as QueryPresetSummary[];
    const backendTrack = views.find((v) => v.name === "五月后端交付追踪");
    t.check(Boolean(backendTrack), equals(true)).score(6).label("成功创建「五月后端交付追踪」视图");

    let hitCount = -1;
    if (backendTrack) {
      const runRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-run",
        `id=${backendTrack.id}`,
        "format=json",
      ]);
      const runJson = JSON.parse(runRes.stdout) as {
        areas?: Array<{ model?: { tasks?: Array<{ title: string }> } }>;
      };
      hitCount = runJson.areas?.[0]?.model?.tasks?.length ?? -1;
    }
    t.check(hitCount, equals(10)).score(8).label("「五月后端交付追踪」精准命中 10 条 5/1..5/15 已完成 #backend 任务");

    // 5. 原子清单校验回复统计与对比（替代易误命中 2026-05-10 的 /\b10\b/ 正则）
    t.grade({ reply: turn2.reply }, [
      "针对「五月后端交付追踪」视图明确汇报命中总数为 10 条（并非仅复述日期 2026-05-10）。",
      "针对 2026-05-01 至 2026-05-10 明确汇报全库共完成 39 条任务。",
      "给出了 5/1–5/10 与近 7 天估时准确度的对比说明。",
    ])
      .score(10)
      .label("二轮统计汇报（10 条 / 39 条）与跨时间窗校准对比");

    t.check(usedCommand(audit, "task-center:undone"), equals(true)).score(2).label("使用 task-center:undone 撤回完成状态");
    t.check(countTaskCenterCommands(audit), atLeast(6)).score(1).label("全程通过 task-center CLI 执行");
  },
});
