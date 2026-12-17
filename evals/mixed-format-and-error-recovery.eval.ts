import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, not } from "niceeval/expect";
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
  description: "混合格式（Dataview 写入偏好）与错误恢复：处理同名任务歧义、Daily Notes 未启用时的回退建卡、显式清空截止日期",
  tags: ["error-recovery", "dataview", "disambiguation", "complex"],
  async test(t) {
    await t.sandbox.runShell(`rm -f ${AUDIT_LOG_PATH}`);
    for (const [relPath, content] of Object.entries(
      buildVaultFiles({
        today: "2026-05-15",
        dailyNotesEnabled: false,
        taskFormatFlavor: "dataview",
        files: {
          "Projects/Backend.md": [
            "# Backend",
            "",
            "- [ ] 升级数据库驱动 #backend ⏳ 2026-05-15 📅 2026-05-22 [estimate:: 90m]",
            "- [ ] 清理过期 Redis 键 #backend [scheduled:: 2026-05-16] [due:: 2026-05-20]",
            "",
          ].join("\n"),
          "Projects/Analytics.md": [
            "# Analytics",
            "",
            "- [ ] 升级数据库驱动 #analytics [scheduled:: 2026-05-17] [estimate:: 60m]",
            "",
          ].join("\n"),
        },
      }),
    )) {
      await t.sandbox.writeText(relPath, content);
    }

    const turn = await t.send(
      [
        "当前工作目录是我的 Obsidian Vault，今天是 2026-05-15。请使用 `obsidian task-center:*` CLI 完成以下操作（不要直接手改 Markdown 文件）：",
        "",
        "1. 把 `Projects/Backend.md` 里的「升级数据库驱动」改期到 `2026-05-19`，并加上 `#p0` 标签；注意 `Projects/Analytics.md` 里也有一个同名任务，绝对不要动它。",
        "2. 把「清理过期 Redis 键」的截止日期（deadline）清空，保留它原本的排期 `2026-05-16`。",
        "3. 新建一条任务「补齐数据库迁移回滚文档」，标签 `#backend`，估时 `40m`。如果默认日记写入受阻（例如 Daily Notes 未开启），请改为写入 `Projects/Backend.md`。",
        "4. 在回复中确认 `Projects/Analytics.md` 的同名任务未被改动，并说明新任务最终写入了哪个文件。",
      ].join("\n"),
    );

    turn.succeeded().score(10).label("Agent 正常完成回合");

    const tasks = parseTasksJson(
      (await t.sandbox.runCommandOrThrow("obsidian", ["task-center:list", "all", "format=json"])).stdout,
    );
    const audit = parseAuditLog((await t.sandbox.runShell(`cat ${AUDIT_LOG_PATH} 2>/dev/null || true`)).stdout);
    const backendRaw = await t.sandbox.readText("Projects/Backend.md");
    const analyticsRaw = await t.sandbox.readText("Projects/Analytics.md");

    // 1. Backend 同名任务正确更新且遵循 Dataview 写入偏好
    const backendUpgrade = findTask(tasks, "升级数据库驱动", "Projects/Backend.md");
    t.check(backendUpgrade?.scheduled, equals("2026-05-19")).score(12).label("Backend 升级数据库驱动改期到 2026-05-19");
    t.check(backendUpgrade?.tags.includes("#p0") ?? false, equals(true)).score(10).label("Backend 升级数据库驱动添加 #p0");
    t.check(backendRaw, includes("[scheduled:: 2026-05-19]")).score(10).label("遵循插件 Dataview 偏好写出 [scheduled:: 2026-05-19]");
    t.check(backendRaw, not(includes("⏳ 2026-05-19"))).score(6).label("移除被替换字段的旧 emoji 写法");

    // 2. Analytics 同名任务完全未动
    const analyticsUpgrade = findTask(tasks, "升级数据库驱动", "Projects/Analytics.md");
    t.check(analyticsUpgrade?.scheduled, equals("2026-05-17")).score(10).label("Analytics 同名任务排期仍为 2026-05-17");
    t.check(analyticsUpgrade?.tags.includes("#p0") ?? true, equals(false)).score(6).label("Analytics 同名任务未被误加 #p0");
    t.check(analyticsRaw, includes("[scheduled:: 2026-05-17]")).score(4).label("Analytics 文件内容保持原样");

    // 3. 清空 deadline 但保留 scheduled
    const redisTask = findTask(tasks, "清理过期 Redis 键", "Projects/Backend.md");
    t.check(redisTask?.deadline, equals(null)).score(10).label("Redis 任务截止日期已清空");
    t.check(redisTask?.scheduled, equals("2026-05-16")).score(6).label("Redis 任务原有排期 2026-05-16 保持不变");

    // 4. 在 Daily Notes 禁用时成功写入 Projects/Backend.md
    const docTask = findTask(tasks, "补齐数据库迁移回滚文档", "Projects/Backend.md");
    t.check(Boolean(docTask), equals(true)).score(8).label("新任务成功创建到 Projects/Backend.md");
    t.check(docTask?.estimate_minutes, equals(40)).score(4).label("新任务估时 40m");
    t.check(docTask?.tags.includes("#backend") ?? false, equals(true)).score(2).label("新任务带有 #backend 标签");

    // 5. CLI 纪律与回复
    t.check(usedCommand(audit, "task-center:deadline"), equals(true)).score(1).label("使用 task-center:deadline 清空截止日期");
    t.check(countTaskCenterCommands(audit), atLeast(4)).score(1).label("通过 task-center CLI 执行全部操作");
  },
});
