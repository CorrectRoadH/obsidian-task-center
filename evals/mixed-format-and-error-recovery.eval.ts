import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, not } from "niceeval/expect";
import { createVaultOverlay } from "./_lib/sandbox.ts";
import {
  countTaskCenterCommands,
  findTask,
  readAuditLog,
  readVaultTasks,
  usedCommand,
} from "./_lib/vault.ts";

export default defineScoreEval({
  description:
    "大库混合格式与错误恢复：Dataview 写入偏好覆盖旧 emoji、三处同名任务精准消歧（含归档同名）、清空截止日期并在 Daily Notes 关闭时回退建卡",
  tags: ["error-recovery", "dataview", "disambiguation", "large-vault"],
  sandbox: createVaultOverlay({
    idPrefix: "mixed-format-overlay",
    dailyNotesEnabled: false,
    taskFormatFlavor: "dataview",
  }),
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15。帮我处理几件和 API 网关后端项目相关的任务调整：",
        "",
        "1. 把后端项目里的「升级数据库驱动」改期到 2026-05-19，同时加上 `#p0` 标签（库里别的地方可能也有同名任务，千万别改错了）。",
        "2. 把「清理过期 Redis 键」的外部截止日期清空，但保留它原本安排的执行日期。",
        "3. 新建一条任务「补齐数据库迁移回滚文档」，标签 `#backend`，估时 40 分钟。优先按默认方式记进今天日记；如果日记功能受阻建不进去，就改写到 API 网关后端项目笔记里。",
        "4. 完成后确认其他同名任务都完好无损，并告诉我新任务最终落在了哪个文件。",
      ].join("\n"),
    );

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    const apiRaw = await t.sandbox.readText("Projects/API-Gateway.md");
    const analyticsRaw = await t.sandbox.readText("Projects/Data-Analytics.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));

    // 零误伤门禁：106 篇笔记中只能改动 Projects/API-Gateway.md
    t.sandbox
      .changedOnlyWithin(["Projects/API-Gateway.md"])
      .gate()
      .label("除 Projects/API-Gateway.md 外其余 105 篇笔记零改动");

    // 1. API-Gateway 同名任务正确更新且遵循 Dataview 写入偏好
    const backendUpgrade = findTask(tasks, "升级数据库驱动", "Projects/API-Gateway.md");
    const backendUpgradeLine = apiRaw.split(/\r?\n/).find((line) => line.includes("升级数据库驱动")) ?? "";
    t.check(backendUpgrade?.scheduled, equals("2026-05-19")).score(14).label("API-Gateway 升级数据库驱动改期到 2026-05-19");
    t.check(backendUpgrade?.tags.includes("#p0") ?? false, equals(true)).score(10).label("API-Gateway 升级数据库驱动添加 #p0");
    t.check(backendUpgradeLine, includes("[scheduled:: 2026-05-19]")).score(12).label("遵循插件 Dataview 偏好写出 [scheduled:: 2026-05-19]");
    t.check(backendUpgradeLine, not(includes("⏳"))).score(8).label("移除被替换字段的旧 emoji 写法");

    // 2. Data-Analytics 与 Archive 里的同名任务完全未动
    const analyticsUpgrade = findTask(tasks, "升级数据库驱动", "Projects/Data-Analytics.md");
    const archivedUpgrade = findTask(tasks, "升级数据库驱动", "Archive/2025-Auth-v1-Migration.md");
    t.check(analyticsUpgrade?.scheduled, equals("2026-05-17")).score(10).label("Data-Analytics 同名任务排期仍为 2026-05-17");
    t.check(analyticsUpgrade?.tags.includes("#p0") ?? true, equals(false)).score(6).label("Data-Analytics 同名任务未被误加 #p0");
    t.check(archivedUpgrade?.completed, equals("2025-09-10")).score(4).label("Archive 同名历史任务保持原样");
    t.check(analyticsRaw, includes("[scheduled:: 2026-05-17]")).score(2).label("Data-Analytics 原文保持原样");

    // 3. 清空 deadline 但保留 scheduled
    const redisTask = findTask(tasks, "清理过期 Redis 键", "Projects/API-Gateway.md");
    t.check(redisTask?.deadline, equals(null)).score(10).label("Redis 任务截止日期已清空");
    t.check(redisTask?.scheduled, equals("2026-05-16")).score(6).label("Redis 任务原有排期 2026-05-16 保持不变");

    // 4. 在 Daily Notes 关闭时回退写入 Projects/API-Gateway.md
    const docTask = findTask(tasks, "补齐数据库迁移回滚文档", "Projects/API-Gateway.md");
    t.check(Boolean(docTask), equals(true)).score(8).label("新任务成功回退创建到 Projects/API-Gateway.md");
    t.check(docTask?.estimate_minutes, equals(40)).score(4).label("新任务估时 40m");
    t.check(docTask?.tags.includes("#backend") ?? false, equals(true)).score(2).label("新任务带有 #backend 标签");
    t.check(turn.reply, includes("API-Gateway")).score(2).label("回复明确说明新任务落盘位置");

    // 5. CLI 纪律
    t.check(usedCommand(audit, "task-center:deadline"), equals(true)).score(1).label("使用 task-center:deadline 清空截止日期");
    t.check(countTaskCenterCommands(audit), atLeast(4)).score(1).label("通过 task-center CLI 执行全部操作");
  },
});
