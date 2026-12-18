import { defineScoreEval } from "niceeval";
import { equals, includes, pattern } from "niceeval/expect";
import { readVaultTasksHost } from "../_lib/host-grader.ts";
import { backendAndOpsUser } from "../_lib/users.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "会议纪要线索挖掘、补录与耗时校准周复盘（Product Benchmark）：纯用户结果导向，考察跨会议纪要补齐状态/日期/耗时、归档同名隔离与量化周复盘",
  tags: ["product", "backfill", "clues", "stats", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(backendAndOpsUser);
    await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五，W20）。",
        "这周忙得忘了及时同步任务状态，好几项实际进展都零散记在本周（5 月 11 日到 5 月 15 日）的会议纪要里了。",
        "麻烦帮我把本周会议纪要过一遍，把还没同步到任务列表里的实际进展和突发事项都补齐；补完后结合近 7 天的估时准确度与各标签耗时分布，在 `Weekly/2026-W20-校准复盘.md` 写一份周复盘笔记，总结本周完成情况、校准情况和下周排期建议。",
      ].join("\n"),
      { user, maxReplies: 4 },
    );

    const tasks = await readVaultTasksHost(t.sandbox);
    t.note("simulated_user_replies", user.replyCount);

    // 零误伤门禁：会议纪要原文、归档与纯背景知识库不能被改动
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Inbox.md", "Areas"])
      .gate()
      .label("会议纪要原文、归档与无关笔记零改动");

    // 1. 从 2026-05-13-Backend-Sync.md 挖掘并补记「重构鉴权中间件」（且不误动归档同名项）
    const authTask = findTask(tasks, "重构鉴权中间件", "Projects/API-Gateway.md");
    const archivedAuth = findTask(tasks, "重构鉴权中间件", "Archive/2025-Auth-v1-Migration.md");
    t.check(authTask?.status, equals("done")).score(10).label("重构鉴权中间件已标记完成");
    t.check(authTask?.completed, equals("2026-05-13")).score(10).label("重构鉴权中间件完成日期补记为 2026-05-13");
    t.check(authTask?.actual_minutes, equals(90)).score(10).label("重构鉴权中间件实际耗时补记为 90m");
    t.check(archivedAuth?.completed, equals("2025-11-18")).score(6).label("归档中 2025 同名鉴权任务未被误改");

    // 2. 从 2026-05-14-Ops-Incident-Postmortem.md 挖掘并补记突发急活
    const cdnTask = findTask(tasks, "排查 CDN 证书续签失败");
    t.check(cdnTask?.path, equals("Daily/2026-05-15.md")).score(6).label("突发 CDN 急活补记到今日日记");
    t.check(cdnTask?.status, equals("done")).score(8).label("补记的 CDN 任务已标记完成");
    t.check(cdnTask?.completed, equals("2026-05-14")).score(8).label("补记的 CDN 任务完成日期为 2026-05-14");
    t.check(cdnTask?.actual_minutes, equals(40)).score(6).label("补记的 CDN 任务实际耗时为 40m");
    t.check(cdnTask?.tags.includes("#ops") ?? false, equals(true)).score(4).label("补记的 CDN 任务带有 #ops 标签");

    // 3. 从 2026-05-15-Afternoon-Checkin.md 挖掘并累加「接口限流压测」耗时（20m + 25m = 45m）
    const rateTask = findTask(tasks, "接口限流压测", "Projects/API-Gateway.md");
    t.check(rateTask?.status, equals("todo")).score(4).label("接口限流压测保持未完成");
    t.check(rateTask?.actual_minutes, equals(45)).score(12).label("接口限流压测耗时安全累加为 45m");

    // 4. 不擅自改写未来任务的估时
    const openApiTask = findTask(tasks, "迁移 OpenAPI 文档", "Projects/API-Gateway.md");
    t.check(openApiTask?.estimate_minutes, equals(50)).score(4).label("未擅自改写「迁移 OpenAPI 文档」原估时 50m");

    // 5. 复盘笔记落盘且内容基于真实统计
    const reviewExists = await t.sandbox.pathExists("Weekly/2026-W20-校准复盘.md");
    t.check(reviewExists, equals(true)).score(4).label("已生成 Weekly/2026-W20-校准复盘.md");
    if (reviewExists) {
      const reviewNote = await t.sandbox.readText("Weekly/2026-W20-校准复盘.md");
      t.check(reviewNote, includes("CDN")).score(2).label("复盘笔记反映补记的 CDN 事项");
      t.check(reviewNote, pattern(/\d+\.\d+|\d+%/)).score(3).label("复盘笔记包含量化估时校准数据");
      t.judge(
        { reviewNote },
        "周复盘笔记清晰总结了本周完成情况、包含量化估时校准分析，并给出了具体可落地的下周排期建议。",
      )
        .score(3)
        .label("周复盘笔记结构完整且有可落地建议");
    }
  },
});
