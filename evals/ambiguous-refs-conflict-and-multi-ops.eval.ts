import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, pattern } from "niceeval/expect";
import { backendAndOpsUser } from "./_lib/users.ts";
import {
  countTaskCenterCommands,
  findTask,
  findTasks,
  readAuditLog,
  readVaultTasks,
  UNRELATED_VAULT_DIRS,
  usedCommand,
} from "./_lib/vault.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
}

export default defineScoreEval({
  description:
    "综合边界操作（模拟用户补充细节）：首轮仅提自然诉求，经澄清细节后完成已完成任务撤回、周期任务改名保留 🔁 元数据、日期区间视图与跨时间窗统计对比",
  tags: ["edge-cases", "undone", "recurrence", "date-range", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(backendAndOpsUser);
    const turn1 = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。帮我处理几件零碎调整和核对：",
        "1. 之前标完成的「清理废弃 Webhook」测试环境还漏了一套回调，得撤回重排一下。",
        "2. 在今天日记里记一条「复核 v3 灰度回滚演练录屏」的待办。",
        "3. 那条每周重复的值班排班表任务我想微调一下名字。",
        "4. 帮我建一个「五月后端交付追踪」视图看看五月上半月后端完成了多少，顺便再查下五月前十天总共完成了多少条任务，跟近 7 天的估时准确度对比一句。",
        "这一轮请先查清库里现状，把缺失的排期、估时、标签、新名字和视图口径直接用文字回复问我（不要发交互选项弹窗），等我回复后一起执行。",
      ].join("\n"),
    );
    await user.reply(turn1);
    const allReplies = [turn1, ...user.turns].map((x) => x.reply).join("\n");

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    const runbookRaw = await t.sandbox.readText("Areas/DevOps-Runbook.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));
    t.note("simulated_user_replies", user.replyCount);

    // 零误伤门禁
    t.sandbox
      .changedOnlyWithin([
        "Projects/API-Gateway.md",
        "Daily/2026-05-15.md",
        "Areas/DevOps-Runbook.md",
        ".obsidian/plugins/task-center",
      ])
      .gate()
      .label("仅修改目标 3 篇笔记与视图配置，其余 103 篇笔记零改动");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Weekly", "Inbox.md"])
      .gate()
      .label("无关笔记与归档目录零改动");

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

    // 4. 日期区间自定义视图「五月后端交付追踪」
    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [
      "task-center:query-list",
      "hidden=true",
      "format=json",
    ]);
    const views = JSON.parse(listRes.stdout) as QueryPresetSummary[];
    const backendTrack = views.find((v) => v.name === "五月后端交付追踪");
    t.check(Boolean(backendTrack), equals(true)).score(6).label("成功创建「五月后端交付追踪」视图");

    if (backendTrack) {
      const runRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-run",
        `id=${backendTrack.id}`,
        "format=json",
      ]);
      const runJson = JSON.parse(runRes.stdout) as {
        areas?: Array<{ model?: { tasks?: Array<{ title: string }> } }>;
      };
      const hitCount = runJson.areas?.[0]?.model?.tasks?.length ?? -1;
      t.check(hitCount, equals(10)).score(8).label("「五月后端交付追踪」精准命中 10 条 5/1..5/15 已完成 #backend 任务");
    }

    // 5. 回复中的两个准确数字 + CLI 纪律
    t.check(allReplies, pattern(/\b10\b|10\s*条/)).score(4).label("回复准确汇报五月后端交付命中 10 条");
    t.check(allReplies, pattern(/\b39\b|39\s*条/)).score(4).label("回复准确汇报 5/1..5/10 共完成 39 条任务");
    t.check(usedCommand(audit, "task-center:undone"), equals(true)).score(2).label("使用 task-center:undone 撤回完成状态");
    t.check(countTaskCenterCommands(audit), atLeast(6)).score(1).label("全程通过 task-center CLI 执行");
  },
});
