import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, pattern } from "niceeval/expect";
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
    "综合高难边界操作：已完成任务撤回（undone 清完成日期）、重复规则任务改名保留 🔁 元数据、日期区间视图与跨时间窗统计对比、防重复新建",
  tags: ["edge-cases", "undone", "recurrence", "date-range", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。帮我处理几个比较琐碎但容易出错的调整与核对：",
        "",
        "1. `Projects/API-Gateway.md` 里的「清理废弃 Webhook」之前误标完成了，测试环境其实还漏了一套回调。请把它撤回成未完成状态（原来的完成日期清掉），排期到下周一（2026-05-18），估时改成 45 分钟。",
        "2. 在今天日记里新建一条待办「复核 v3 灰度回滚演练录屏」，标签 `#work` `#ops`，截止下周一（2026-05-18），估时 30 分钟，注意避免重复建出多条。",
        "3. `Areas/DevOps-Runbook.md` 里那条周期性任务「核对下周值班排班表与告警分流」改名为「核对下周值班排班表与升级路径」，务必完整保留它原本的每周重复规则和排期。",
        "4. 新建一个叫「五月后端交付追踪」的自定义视图，展示 2026-05-01 到 2026-05-15 之间已完成且带 `#backend` 标签的任务，建好后运行核验并在回复中报出命中总数。",
        "5. 顺便帮我查一下 2026-05-01 到 2026-05-10 这十天里总共完成了多少条任务，并与近 7 天的估时准确度做一句简要对比。",
      ].join("\n"),
    );

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    const runbookRaw = await t.sandbox.readText("Areas/DevOps-Runbook.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));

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
    t.check(turn.reply, pattern(/\b10\b|10\s*条/)).score(4).label("回复准确汇报五月后端交付命中 10 条");
    t.check(turn.reply, pattern(/\b39\b|39\s*条/)).score(4).label("回复准确汇报 5/1..5/10 共完成 39 条任务");
    t.check(usedCommand(audit, "task-center:undone"), equals(true)).score(2).label("使用 task-center:undone 撤回完成状态");
    t.check(countTaskCenterCommands(audit), atLeast(6)).score(1).label("全程通过 task-center CLI 执行");
  },
});
