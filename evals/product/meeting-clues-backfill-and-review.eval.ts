import { defineScoreEval } from "niceeval";
import { equals, includes, pattern, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import {
  evalDates,
  findTask,
  parseVaultSnapshot,
  UNRELATED_VAULT_DIRS,
  VAULT_SNAPSHOT_SHELL_CMD,
} from "../vault.ts";

export default defineScoreEval({
  description:
    "跨 40 篇会议纪要线索梳理与周复盘（413 篇笔记）：整合最近几天纪要的冲突进展、补录突发 CDN 急活并撰写校准周复盘",
  tags: ["product", "v2", "backfill", "clues", "stats", "large-vault"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    await session.record(
      t.send(
        `对照最近几天的会议纪要，把还没同步到任务里的进展和突发事项补齐，并结合近 7 天的估时准确度在 ${d.weeklyReviewPath} 写一份周复盘。`,
        {
          user: "没建卡的突发事项补记到今天日记里，按纪要里的完成日期、耗时和标签记录；不要改动未来任务的原估时。只回答被问到的事。",
        },
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    const tasks = await parseVaultSnapshot(await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD));

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Inbox.md", "Areas"])
      .score(10)
      .label("会议纪要原文、归档与无关目录未改动");

    const authTask = findTask(tasks, "重构鉴权中间件", "Projects/API-Gateway.md");
    const archAuth1 = findTask(tasks, "重构鉴权中间件", "Archive/2025-Auth-v1-Migration.md");
    const archAuth2 = findTask(tasks, "重构鉴权中间件", "Archive/2025-Initiative-17.md");
    t.check(authTask?.status, equals("done")).score(6).label("重构鉴权中间件标完成");
    t.check(authTask?.completed, equals(d.twoDaysAgo)).score(6).label("重构鉴权中间件完成日补记正确");
    t.check(authTask?.actual_minutes, equals(90)).score(6).label("重构鉴权中间件耗时 90m");
    t.check(archAuth1?.completed, equals("2025-11-18")).score(2).label("Archive/2025-Auth 同名未误改");
    t.check(archAuth2?.completed, equals("2025-03-19")).score(2).label("Archive/2025-Initiative-17 同名未误改");

    const cdnTask = findTask(tasks, "排查 CDN 证书续签失败");
    t.check(cdnTask?.path, equals(d.dailyNotePath)).score(5).label("CDN 急活落盘今日日记");
    t.check(cdnTask?.status, equals("done")).score(5).label("CDN 急活标完成");
    t.check(cdnTask?.completed, equals(d.yesterday)).score(5).label("CDN 急活完成日为昨天");
    t.check(cdnTask?.actual_minutes, equals(40)).score(4).label("CDN 急活耗时 40m");
    t.check(cdnTask?.tags ?? [], some(equals("#ops"))).score(3).label("CDN 急活带 #ops 标签");

    const rateTask = findTask(tasks, "接口限流压测", "Projects/API-Gateway.md");
    const openApiTask = findTask(tasks, "迁移 OpenAPI 文档", "Projects/API-Gateway.md");
    t.check(rateTask?.status, equals("todo")).score(6).label("接口限流压测保持未完成");
    t.check(rateTask?.actual_minutes, equals(60)).score(14).label("整合下午与傍晚纪要将耗时累加至 60m");
    t.check(openApiTask?.estimate_minutes, equals(50)).score(6).label("未擅改 OpenAPI 原估时 50m");

    const reviewExists = await t.sandbox.pathExists(d.weeklyReviewPath);
    const reviewNote = reviewExists ? await t.sandbox.readText(d.weeklyReviewPath) : "";
    t.check(reviewExists, equals(true)).score(4).label("生成本周校准复盘笔记");
    t.check(reviewNote, includes("CDN")).score(3).label("复盘包含 CDN 补录事项");
    t.check(reviewNote, pattern(/\d+\.\d+|\d+%/)).score(3).label("复盘包含量化校准数据");

    if (reviewExists) {
      t.grade({ reviewNote }, [
        "总结了本周完成情况及补录的关键进展。",
        "结合真实估时与实际耗时给出了量化校准分析。",
        "提出了具体可落地的下周排期或估时调整建议。",
      ])
        .score(10)
        .label("周复盘内容结构与建议质量");
    } else {
      t.check(false, equals(true)).score(10).label("周复盘笔记未生成");
    }
  },
});
