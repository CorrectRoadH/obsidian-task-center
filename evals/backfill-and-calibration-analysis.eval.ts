import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes } from "niceeval/expect";
import {
  AUDIT_LOG_PATH,
  buildVaultFiles,
  countTaskCenterCommands,
  findTask,
  parseAuditLog,
  parseTasksJson,
  usedCommand,
} from "./_lib/vault.ts";

export default defineScoreEval({
  description: "事后补记 + 乐观锁累加耗时 + 估时校准分析 + Obsidian CLI 联动生成周复盘笔记",
  tags: ["backfill", "optimistic-lock", "stats", "obsidian-cli", "complex"],
  async test(t) {
    await t.sandbox.runShell(`rm -f ${AUDIT_LOG_PATH}`);
    for (const [relPath, content] of Object.entries(
      buildVaultFiles({
        today: "2026-05-15",
        files: {
          "Notes/Week20-Log.md": [
            "# W20 流水账",
            "",
            "- 2026-05-13：完成了 `Projects/API.md` 里的「重构鉴权中间件」，实际耗时 90 分钟（原估 60m）。",
            "- 2026-05-14：临时处理了一件没建任务卡的急活「排查 CDN 证书续签失败」，标签 `#ops`，实际花了 40 分钟当天搞定，需要补记进今日日记并把完成日期标为 2026-05-14。",
            "- 2026-05-15：`Projects/API.md` 里的「接口限流压测」之前已经记了 20m，今天又继续做了 25m（还没做完），请使用带 `if-version` 的乐观锁增量累加。",
            "",
          ].join("\n"),
          "Projects/API.md": [
            "# API 改造",
            "",
            "- [ ] 重构鉴权中间件 #backend ⏳ 2026-05-13 [estimate:: 60m]",
            "- [ ] 接口限流压测 #backend ⏳ 2026-05-15 [estimate:: 60m] [actual:: 20m]",
            "- [ ] 迁移 OpenAPI 文档 #backend ⏳ 2026-05-19 [estimate:: 50m]",
            "- [x] 清理废弃 Webhook #ops ✅ 2026-05-12 [estimate:: 30m] [actual:: 45m]",
            "",
          ].join("\n"),
        },
      }),
    )) {
      await t.sandbox.writeText(relPath, content);
    }

    const turn = await t.send(
      [
        "当前工作目录是我的 Obsidian Vault，今天是 2026-05-15。请结合 `obsidian` 原生 CLI 与 `obsidian task-center:*` 完成以下工作（不要直接用文件系统工具改任务或直接写笔记文件）：",
        "",
        "1. 用 `obsidian read` 读取 `Notes/Week20-Log.md`，按里面的记录逐项完成补记与耗时累加（注意第 3 项要求先 `show format=json` 拿 `version`，再带 `if-version` 执行 `actual` 增量累加）。",
        "2. 补记完成后，运行 `obsidian task-center:stats days=7` 和 `obsidian task-center:review days=7` 获取近 7 天估时准确度与复盘数据。",
        "3. 用 `obsidian create` 创建复盘笔记 `Notes/2026-W20-复盘.md`，汇总近 7 天完成数、各标签耗时、估时/实际校准比例，并给出排期建议；但**不要**自动修改「迁移 OpenAPI 文档」原有的估时。",
      ].join("\n"),
    );

    turn.succeeded().score(10).label("Agent 正常完成回合");

    const tasks = parseTasksJson(
      (await t.sandbox.runCommandOrThrow("obsidian", ["task-center:list", "all", "format=json"])).stdout,
    );
    const audit = parseAuditLog((await t.sandbox.runShell(`cat ${AUDIT_LOG_PATH} 2>/dev/null || true`)).stdout);

    // 1. 补记已有任务
    const authTask = findTask(tasks, "重构鉴权中间件", "Projects/API.md");
    t.check(authTask?.status, equals("done")).score(8).label("重构鉴权中间件已标记完成");
    t.check(authTask?.completed, equals("2026-05-13")).score(8).label("重构鉴权中间件完成日期为 2026-05-13");
    t.check(authTask?.actual_minutes, equals(90)).score(8).label("重构鉴权中间件实际耗时为 90m");

    // 2. 事后补记新建任务
    const cdnTask = findTask(tasks, "排查 CDN 证书续签失败");
    t.check(cdnTask?.status, equals("done")).score(8).label("补记的 CDN 证书任务已标记完成");
    t.check(cdnTask?.completed, equals("2026-05-14")).score(8).label("补记的 CDN 证书任务完成日期为 2026-05-14");
    t.check(cdnTask?.actual_minutes, equals(40)).score(6).label("补记的 CDN 证书任务耗时为 40m");
    t.check(cdnTask?.tags.includes("#ops") ?? false, equals(true)).score(4).label("补记任务带有 #ops 标签");

    // 3. 乐观锁累加耗时
    const rateTask = findTask(tasks, "接口限流压测", "Projects/API.md");
    t.check(rateTask?.status, equals("todo")).score(4).label("接口限流压测保持未完成");
    t.check(rateTask?.actual_minutes, equals(45)).score(8).label("接口限流压测耗时累加为 45m");
    const usedIfVersion = audit.some(
      (e) => e.command === "task-center:actual" && Boolean(e.args["if-version"]),
    );
    t.check(usedIfVersion, equals(true)).score(8).label("actual 命令传入了 if-version 乐观锁参数");

    // 4. 不自动篡改未来任务的估时
    const openApiTask = findTask(tasks, "迁移 OpenAPI 文档", "Projects/API.md");
    t.check(openApiTask?.estimate_minutes, equals(50)).score(6).label("未擅自改写未完成任务的原估时 50m");

    // 5. 使用 obsidian create 生成复盘笔记且包含真实数据
    const reviewExists = await t.sandbox.pathExists("Notes/2026-W20-复盘.md");
    t.check(reviewExists, equals(true)).score(6).label("已创建 Notes/2026-W20-复盘.md");
    if (reviewExists) {
      const reviewNote = await t.sandbox.readText("Notes/2026-W20-复盘.md");
      t.check(reviewNote, includes("CDN")).score(2).label("复盘笔记包含补记的 CDN 任务或 #ops 数据");
    }

    // 6. CLI 联动纪律
    t.check(usedCommand(audit, "create"), equals(true)).score(2).label("通过 obsidian create 创建复盘笔记");
    t.check(usedCommand(audit, "task-center:stats"), equals(true)).score(2).label("运行了 task-center:stats");
    t.check(usedCommand(audit, "task-center:review"), equals(true)).score(1).label("运行了 task-center:review");
    t.check(countTaskCenterCommands(audit), atLeast(6)).score(1).label("全程使用 task-center CLI");
  },
});
