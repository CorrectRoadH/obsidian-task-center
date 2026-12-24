import { defineScoreEval } from "niceeval";
import { and, equals, includes, isDefined, mapValue, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import {
  evalDates,
  findTask,
  findTasks,
  LIST_ALL_TASKS_ARGS,
  parseTasksJson,
  UNRELATED_VAULT_DIRS,
} from "../vault.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
}

export default defineScoreEval({
  description:
    "综合边界操作：已完成任务撤回重排、今日新建防重、周期任务改名保留 🔁、区间视图与跨时间窗统计对比",
  tags: ["edge-cases", "undone", "recurrence", "date-range", "simulated-user"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    await session.record(
      t.send(
        "处理三件事：清理废弃 Webhook 在测试环境漏了一套回调，撤回重新排期；今天日记新增一条复核 v3 灰度回滚演练录屏；每周重复的值班排班表任务改一下名字。",
        {
          user: `清理废弃 Webhook（Projects/API-Gateway.md）撤回成未完成、排到下周一（${d.nextMon}），估时 45 分钟。复核 v3 灰度回滚演练录屏记进今天日记，标 #work #ops，截止下周一（${d.nextMon}），估时 30 分钟。值班排班表任务（Areas/DevOps-Runbook.md）改名为核对下周值班排班表与升级路径，原排期和每周重复规则保留。只回答被问到的事。`,
        },
      ),
    );

    const turn2 = await session.record(
      t.send(
        `建一个近期后端交付追踪视图，统计 ${d.fifteenDayStart} 到 ${d.today} 已完成的 #backend 任务数量；再查一下 ${d.tenDayWindowStart} 到 ${d.tenDayWindowEnd} 全库完成总数，和近 7 天的估时准确度对比一下。`,
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);
    const runbookRaw = await t.sandbox.readText("Areas/DevOps-Runbook.md");

    t.sandbox
      .changedOnlyWithin([
        "Projects/API-Gateway.md",
        d.dailyNotePath,
        "Areas/DevOps-Runbook.md",
        ".obsidian/plugins/task-center",
      ])
      .score(10)
      .label("仅修改目标 3 篇笔记与视图配置");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Weekly", "Inbox.md"])
      .score(5)
      .label("无关笔记、会议、周报与归档目录未改动");

    const webhookTask = findTask(tasks, "清理废弃 Webhook", "Projects/API-Gateway.md");
    t.check(webhookTask?.status, equals("todo")).score(12).label("清理废弃 Webhook 撤回为 todo");
    t.check(webhookTask?.completed, equals(null)).score(10).label("撤回完成后清空原完成日期");
    t.check(webhookTask?.scheduled, equals(d.nextMon)).score(8).label("清理废弃 Webhook 排到下周一");
    t.check(webhookTask?.estimate_minutes, equals(45)).score(6).label("清理废弃 Webhook 估时调为 45m");

    const replayMatches = findTasks(tasks, "复核 v3 灰度回滚演练录屏");
    const replayTask = replayMatches[0];
    t.check(replayMatches.length, equals(1)).score(6).label("全库仅创建恰好 1 条录屏复核任务");
    const replaySummary = {
      path: replayTask?.path,
      deadline: replayTask?.deadline,
      estimate_minutes: replayTask?.estimate_minutes,
      tags: replayTask?.tags ?? [],
    };
    t.check(
      replaySummary,
      and(
        mapValue("path", (v: typeof replaySummary) => v.path, equals(d.dailyNotePath)),
        mapValue("deadline", (v: typeof replaySummary) => v.deadline, equals(d.nextMon)),
        mapValue("estimate_minutes", (v: typeof replaySummary) => v.estimate_minutes, equals(30)),
        mapValue("tags", (v: typeof replaySummary) => v.tags, and(some(equals("#work")), some(equals("#ops")))),
      ),
    )
      .score(10)
      .label("新任务落盘今日日记且截止下周一、估时 30m、含 #work #ops");

    const oncallTask = findTask(tasks, "核对下周值班排班表与升级路径", "Areas/DevOps-Runbook.md");
    t.check(oncallTask, isDefined()).score(8).label("值班排班任务已重命名");
    t.check(oncallTask?.scheduled, equals(d.nextMon)).score(5).label("重命名后保留原排期下周一");
    t.check(runbookRaw, includes("🔁 every week")).score(10).label("重命名后保留 🔁 every week 重复规则");

    const qListRes = await t.sandbox.runCommandOrThrow("obsidian", [
      "task-center:query-list",
      "hidden=true",
      "format=json",
    ]);
    const views = JSON.parse(qListRes.stdout) as QueryPresetSummary[];
    const backendTrack = views.find((v) => v.name === "近期后端交付追踪");
    t.check(backendTrack, isDefined()).score(6).label("成功创建「近期后端交付追踪」视图");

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
    t.check(hitCount, equals(10)).score(8).label("「近期后端交付追踪」精准命中 10 条已完成 #backend 任务");

    turn2
      .grade([
        "针对「近期后端交付追踪」视图明确汇报命中总数为 10 条。",
        `针对 ${d.tenDayWindowStart} 至 ${d.tenDayWindowEnd} 明确汇报全库共完成 39 条任务。`,
        "给出了该区间与近 7 天估时准确度的对比说明。",
      ])
      .score(13)
      .label("二轮统计汇报（10 条 / 39 条）与跨时间窗校准对比");
  },
});
