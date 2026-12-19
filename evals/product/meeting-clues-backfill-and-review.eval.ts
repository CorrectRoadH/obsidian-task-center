import { defineScoreEval } from "niceeval";
import { equals } from "niceeval/expect";
import { parseVaultSnapshotHost, VAULT_SNAPSHOT_SHELL_CMD } from "../_lib/host-grader.ts";
import { evaluateNamedChecks, processRatio } from "../_lib/scoring.ts";
import { backendAndOpsUser } from "../_lib/users.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 跨 40 篇会议纪要长程线索挖掘与冲突进展同步（413 篇笔记）：覆盖本周 6 篇纪要、整合傍晚补充将限流压测累加至 60m、补录突发急活并撰写周复盘",
  tags: ["product", "v2", "backfill", "clues", "stats", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(backendAndOpsUser);
    await t.send(
      "今天是 2026-05-15（W20）。本周（5/11–5/15）会议纪要里有些进展和突发活还没同步到任务里，帮我过一遍补齐（别改会议纪要原文），再结合近 7 天估时校准在 `Weekly/2026-W20-校准复盘.md` 写份周复盘。",
      { user, maxReplies: 3 },
    );

    const snapshotRes = await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD);
    const tasks = parseVaultSnapshotHost(snapshotRes);

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Inbox.md", "Areas"])
      .score(10)
      .label("会议纪要原文、归档与无关目录保持未改动");

    const authTask = findTask(tasks, "重构鉴权中间件", "Projects/API-Gateway.md");
    const archAuth1 = findTask(tasks, "重构鉴权中间件", "Archive/2025-Auth-v1-Migration.md");
    const archAuth2 = findTask(tasks, "重构鉴权中间件", "Archive/2025-Initiative-17.md");
    const block1 = evaluateNamedChecks([
      { item: "重构鉴权中间件标完成", ok: authTask?.status === "done" },
      { item: "重构鉴权中间件完成日 2026-05-13", ok: authTask?.completed === "2026-05-13", detail: `completed=${authTask?.completed}` },
      { item: "重构鉴权中间件耗时 90m", ok: authTask?.actual_minutes === 90, detail: `actual=${authTask?.actual_minutes}` },
      { item: "Archive/2025-Auth 同名未误改", ok: archAuth1?.completed === "2025-11-18" },
      { item: "Archive/2025-Initiative-17 同名未误改", ok: archAuth2?.completed === "2025-03-19" },
    ]);
    t.check(block1.checks, processRatio("authBackfill"))
      .score(22)
      .label("鉴权中间件补记完成/日期/90m 且归档同名零误改");

    const cdnTask = findTask(tasks, "排查 CDN 证书续签失败");
    const block2 = evaluateNamedChecks([
      { item: "CDN 急活落盘今日日记", ok: cdnTask?.path === "Daily/2026-05-15.md", detail: `path=${cdnTask?.path}` },
      { item: "CDN 急活标完成", ok: cdnTask?.status === "done" },
      { item: "CDN 急活完成日 2026-05-14", ok: cdnTask?.completed === "2026-05-14", detail: `completed=${cdnTask?.completed}` },
      { item: "CDN 急活耗时 40m", ok: cdnTask?.actual_minutes === 40, detail: `actual=${cdnTask?.actual_minutes}` },
      { item: "CDN 急活带 #ops", ok: cdnTask?.tags.includes("#ops") ?? false },
    ]);
    t.check(block2.checks, processRatio("cdnBackfill"))
      .score(22)
      .label("突发 CDN 急活补录到今日日记且日期/耗时/标签准确");

    const rateTask = findTask(tasks, "接口限流压测", "Projects/API-Gateway.md");
    const openApiTask = findTask(tasks, "迁移 OpenAPI 文档", "Projects/API-Gateway.md");
    const block3 = evaluateNamedChecks([
      { item: "接口限流压测保持未完成", ok: rateTask?.status === "todo" },
      { item: "整合下午与傍晚纪要将耗时累加至 60m", ok: rateTask?.actual_minutes === 60, detail: `actual=${rateTask?.actual_minutes}` },
      { item: "未擅改 OpenAPI 原估时 50m", ok: openApiTask?.estimate_minutes === 50, detail: `est=${openApiTask?.estimate_minutes}` },
    ]);
    t.check(block3.checks, processRatio("rateLimitAndFutureGuard"))
      .score(26)
      .label("整合两篇会议进展累加限流压测至 60m 并保护未来估时");

    const failedItems = [...block1.failed, ...block2.failed, ...block3.failed];
    if (failedItems.length > 0) t.note("未通过子项", failedItems);

    const reviewExists = await t.sandbox.pathExists("Weekly/2026-W20-校准复盘.md");
    const reviewNote = reviewExists ? await t.sandbox.readText("Weekly/2026-W20-校准复盘.md") : "";
    const block4 = evaluateNamedChecks([
      { item: "生成 Weekly/2026-W20-校准复盘.md", ok: reviewExists },
      { item: "复盘包含 CDN 补录事项", ok: reviewNote.includes("CDN") },
      { item: "复盘包含量化校准数据", ok: /\d+\.\d+|\d+%/.test(reviewNote) },
    ]);
    t.check(block4.checks, processRatio("reviewBasics"))
      .score(10)
      .label("周复盘笔记落盘且含 CDN 与量化校准数据");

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
