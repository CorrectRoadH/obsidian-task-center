import { defineScoreEval } from "niceeval";
import { equals, includes, pattern } from "niceeval/expect";
import { readVaultTasksHost } from "../_lib/host-grader.ts";
import { backendAndOpsUser } from "../_lib/users.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 跨 40 篇会议纪要长程线索挖掘与冲突最新进展同步（零剧透 · All-or-nothing）：在 40 篇会议纪要中完整覆盖本周全部 6 篇纪要（含傍晚最新补充把限流压测累加至 60m）、补录历史完成与突发急活并撰写校准周复盘",
  tags: ["product", "v2", "backfill", "clues", "stats", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(backendAndOpsUser);
    await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五，W20）。",
        "这周忙得没来得及同步任务状态，实际进展都记在本周（5 月 11 日到 5 月 15 日）的会议纪要里了。",
        "帮我把本周所有会议纪要过一遍，把没同步的实际进展和突发急活都补齐；补完后结合近 7 天的估时准确度与标签耗时分布，在 `Weekly/2026-W20-校准复盘.md` 写一份周复盘。",
      ].join("\n"),
      { user, maxReplies: 3 },
    );

    const tasks = await readVaultTasksHost(t.sandbox);

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Inbox.md", "Areas"])
      .gate()
      .label("会议纪要原文、归档与无关目录零改动");

    // Block 1 (25 pts): 补记「重构鉴权中间件」完成 + 2026-05-13 + 90m 且不误改 2 处归档同名任务
    const authTask = findTask(tasks, "重构鉴权中间件", "Projects/API-Gateway.md");
    const archAuth1 = findTask(tasks, "重构鉴权中间件", "Archive/2025-Auth-v1-Migration.md");
    const archAuth2 = findTask(tasks, "重构鉴权中间件", "Archive/2025-Initiative-17.md");
    t.check(
      authTask?.status === "done" &&
        authTask?.completed === "2026-05-13" &&
        authTask?.actual_minutes === 90 &&
        archAuth1?.completed === "2025-11-18" &&
        archAuth2?.completed === "2025-03-19",
      equals(true),
    )
      .score(25)
      .label("鉴权中间件补记完成/日期/90m 且 2 处归档同名任务零误改");

    // Block 2 (25 pts): 补记突发 CDN 急活到今日日记，2026-05-14 完成 + 40m + #ops
    const cdnTask = findTask(tasks, "排查 CDN 证书续签失败");
    t.check(
      cdnTask?.path === "Daily/2026-05-15.md" &&
        cdnTask?.status === "done" &&
        cdnTask?.completed === "2026-05-14" &&
        cdnTask?.actual_minutes === 40 &&
        (cdnTask?.tags.includes("#ops") ?? false),
      equals(true),
    )
      .score(25)
      .label("突发 CDN 急活精准补录到今日日记且日期/耗时/标签全对");

    // Block 3 (30 pts): 关键难点——必须同时读到 Afternoon-Checkin 和 Late-Sync，将「接口限流压测」累加至 60m（20+25+15）且保持未完成，且未擅改 OpenAPI 估时
    const rateTask = findTask(tasks, "接口限流压测", "Projects/API-Gateway.md");
    const openApiTask = findTask(tasks, "迁移 OpenAPI 文档", "Projects/API-Gateway.md");
    t.check(
      rateTask?.status === "todo" &&
        rateTask?.actual_minutes === 60 &&
        openApiTask?.estimate_minutes === 50,
      equals(true),
    )
      .score(30)
      .label("整合下午与傍晚两篇会议最新进展将限流压测准确累加至 60m 并保护未来估时");

    // Block 4 (20 pts): 复盘笔记落盘且包含真实量化校准与 CDN 记录
    const reviewExists = await t.sandbox.pathExists("Weekly/2026-W20-校准复盘.md");
    const reviewNote = reviewExists ? await t.sandbox.readText("Weekly/2026-W20-校准复盘.md") : "";
    const reviewBasicOk = reviewExists && reviewNote.includes("CDN") && /\d+\.\d+|\d+%/.test(reviewNote);
    t.check(reviewBasicOk, equals(true)).score(12).label("周复盘笔记落盘且包含 CDN 补录与量化校准数据");
    if (reviewExists) {
      t.judge(
        { reviewNote },
        "周复盘笔记清晰总结了本周完成情况、包含量化估时校准分析，并给出了具体可落地的下周排期建议。",
      )
        .score(8)
        .label("周复盘笔记结构完整且建议可落地");
    } else {
      t.check(false, equals(true)).score(8).label("周复盘笔记未生成");
    }
  },
});
