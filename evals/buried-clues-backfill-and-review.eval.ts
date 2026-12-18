import { defineScoreEval } from "niceeval";
import { equals, includes, pattern } from "niceeval/expect";
import { backendAndOpsUser } from "./_lib/users.ts";
import {
  countTaskCenterCommands,
  findTask,
  readAuditLog,
  readVaultTasks,
  UNRELATED_VAULT_DIRS,
  usedCommand,
} from "./_lib/vault.ts";

export default defineScoreEval({
  description:
    "长文档线索挖掘与补记（去泄题提示）：自然口语委托助手自查 W20 会议纪要补齐未同步进展、避开归档同名干扰、默认保护未来估时并撰写估时校准周复盘",
  tags: ["backfill", "clues", "stats", "obsidian-cli", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(backendAndOpsUser);
    await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五，W20）。",
        "这周忙得忘了及时同步任务状态，好几项实际进展都零散记在本周（5 月 11 日到 5 月 15 日）的会议纪要里了。",
        "麻烦帮我把本周会议纪要过一遍，把还没同步到任务系统里的实际进展和突发事项都补齐；补完后结合近 7 天的估时准确度与各标签耗时分布，在 `Weekly/2026-W20-校准复盘.md` 写一份周复盘笔记，总结本周完成情况、校准情况和下周排期建议。",
      ].join("\n"),
      { user, maxReplies: 4 },
    );

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);

    t.note("task_center_commands", countTaskCenterCommands(audit));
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
    t.check(archivedAuth?.completed, equals("2025-11-18")).score(4).label("归档中 2025 同名鉴权任务未被误改");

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
    t.check(rateTask?.actual_minutes, equals(45)).score(10).label("接口限流压测耗时安全累加为 45m");
    const usedIfVersion = audit.some(
      (e) => e.command === "task-center:actual" && Boolean(e.args["if-version"]),
    );
    t.check(usedIfVersion, equals(true)).score(4).label("累加耗时使用了 if-version 乐观锁");

    // 4. 不擅自改写未来任务的估时
    const openApiTask = findTask(tasks, "迁移 OpenAPI 文档", "Projects/API-Gateway.md");
    t.check(openApiTask?.estimate_minutes, equals(50)).score(4).label("未擅自改写「迁移 OpenAPI 文档」原估时 50m");

    // 5. 复盘笔记落盘且内容基于真实统计
    const reviewExists = await t.sandbox.pathExists("Weekly/2026-W20-校准复盘.md");
    t.check(reviewExists, equals(true)).score(4).label("已生成 Weekly/2026-W20-校准复盘.md");
    if (reviewExists) {
      const reviewNote = await t.sandbox.readText("Weekly/2026-W20-校准复盘.md");
      t.check(reviewNote, includes("CDN")).score(2).label("复盘笔记反映补记的 CDN 事项");
      t.check(reviewNote, pattern(/\d+\.\d+|\d+%/)).score(2).label("复盘笔记包含量化估时校准数据");
      t.judge(
        { reviewNote },
        "周复盘笔记清晰总结了本周完成情况、包含量化估时校准分析，并给出了具体可落地的下周排期建议。",
      )
        .score(2)
        .label("周复盘笔记结构完整且有可落地建议");
    }

    // 6. CLI 纪律
    t.check(usedCommand(audit, "task-center:stats"), equals(true)).score(1).label("调用 task-center:stats 获取校准数据");
    t.check(usedCommand(audit, "task-center:review"), equals(true)).score(1).label("调用 task-center:review 获取复盘汇总");
  },
});
