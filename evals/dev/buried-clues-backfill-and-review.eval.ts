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
    "会议纪要线索梳理与补记：从最近几天会议纪要补齐未同步进展与突发急活、避开归档同名干扰、保护未来估时并撰写校准周复盘",
  tags: ["backfill", "clues", "stats"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    await session.record(
      t.send(
        `对照最近几天的会议纪要，把还没同步到任务里的进展和突发事项补齐，再结合近 7 天的估时准确度在 ${d.weeklyReviewPath} 写一份周复盘。`,
        {
          user: "没建卡的突发事项补记到今天日记里，按纪要里的完成日期、耗时和标签记录；不要改动未来任务的原估时。只回答被问到的事。",
        },
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Inbox.md", "Areas"])
      .score(10)
      .label("会议纪要原文、归档与无关笔记未改动");

    const authTask = findTask(tasks, "重构鉴权中间件", "Projects/API-Gateway.md");
    const archivedAuth = findTask(tasks, "重构鉴权中间件", "Archive/2025-Auth-v1-Migration.md");
    t.check(authTask?.status, equals("done")).score(10).label("重构鉴权中间件已标记完成");
    t.check(authTask?.completed, equals(d.twoDaysAgo)).score(10).label("重构鉴权中间件完成日期补记正确");
    t.check(authTask?.actual_minutes, equals(90)).score(10).label("重构鉴权中间件实际耗时补记为 90m");
    t.check(archivedAuth?.completed, equals("2025-11-18")).score(4).label("归档中 2025 同名鉴权任务未误改");

    const cdnTask = findTask(tasks, "排查 CDN 证书续签失败");
    t.check(cdnTask?.path, equals(d.dailyNotePath)).score(6).label("突发 CDN 急活补记到今日日记");
    t.check(cdnTask?.status, equals("done")).score(8).label("补记的 CDN 任务已标记完成");
    t.check(cdnTask?.completed, equals(d.yesterday)).score(8).label("补记的 CDN 任务完成日期为昨天");
    t.check(cdnTask?.actual_minutes, equals(40)).score(6).label("补记的 CDN 任务实际耗时为 40m");
    t.check(cdnTask?.tags ?? [], some(equals("#ops"))).score(4).label("补记的 CDN 任务带有 #ops 标签");

    const rateTask = findTask(tasks, "接口限流压测", "Projects/API-Gateway.md");
    t.check(rateTask?.status, equals("todo")).score(4).label("接口限流压测保持未完成");
    t.check(rateTask?.actual_minutes, equals(45)).score(14).label("接口限流压测耗时累加为 45m");

    const openApiTask = findTask(tasks, "迁移 OpenAPI 文档", "Projects/API-Gateway.md");
    t.check(openApiTask?.estimate_minutes, equals(50)).score(4).label("未擅自改写「迁移 OpenAPI 文档」原估时 50m");

    const reviewExists = await t.sandbox.pathExists(d.weeklyReviewPath);
    const reviewNote = reviewExists ? await t.sandbox.readText(d.weeklyReviewPath) : "";
    t.check(reviewExists, equals(true)).score(4).label("已生成校准周复盘笔记");
    t.check(reviewNote, includes("CDN")).score(2).label("复盘笔记反映补记的 CDN 事项");
    t.check(reviewNote, pattern(/\d+\.\d+|\d+%/)).score(2).label("复盘笔记包含量化估时校准数据");
    if (reviewExists) {
      t.grade({ reviewNote }, [
        "总结了本周完成情况及补录的关键进展。",
        "包含量化估时校准分析。",
        "给出具体可落地的下周排期建议。",
      ])
        .score(6)
        .label("周复盘笔记结构完整且有可落地建议");
    } else {
      t.check(false, equals(true)).score(6).label("周复盘笔记未生成");
    }
  },
});
