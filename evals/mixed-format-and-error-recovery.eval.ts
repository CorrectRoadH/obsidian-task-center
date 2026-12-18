import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, not } from "niceeval/expect";
import { createVaultOverlay } from "./_lib/sandbox.ts";
import { backendAndOpsUser } from "./_lib/users.ts";
import {
  countTaskCenterCommands,
  findTask,
  readAuditLog,
  readVaultTasks,
  usedCommand,
} from "./_lib/vault.ts";

export default defineScoreEval({
  description:
    "大库混合格式、同名消歧与错误恢复（模拟用户澄清）：首轮隐去项目路径与回退策略，考验主动发现三处同名任务与日记关闭受阻后向用户澄清并遵循 Dataview 写入偏好",
  tags: ["error-recovery", "dataview", "disambiguation", "simulated-user", "large-vault"],
  sandbox: createVaultOverlay({
    idPrefix: "mixed-format-overlay",
    dailyNotesEnabled: false,
    taskFormatFlavor: "dataview",
  }),
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(backendAndOpsUser);
    const turn1 = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15。帮我处理几件任务调整：",
        "1. 「升级数据库驱动」改期到下周二（2026-05-19），同时提成最高优加上 `#p0`。",
        "2. 「清理过期 Redis 键」的硬截止日期帮我清掉，原本的排期留着就行。",
        "3. 再按平时默认方式帮我记一条「补齐数据库迁移回滚文档」的待办，标签 `#backend`，估时 40 分钟，完成后告诉我新任务落在了哪个文件。",
        "如果发现有重名任务拿不准，或者默认建卡遇到插件受阻，请先不要盲猜乱改，直接用文字回复把需要我确认的问题列给我（不要发交互选项弹窗），等我回复后再落地。",
      ].join("\n"),
    );
    const finalTurn = await user.reply(turn1);
    const allReplies = [turn1, ...user.turns].map((x) => x.reply).join("\n");

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    const apiRaw = await t.sandbox.readText("Projects/API-Gateway.md");
    const analyticsRaw = await t.sandbox.readText("Projects/Data-Analytics.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));
    t.note("simulated_user_replies", user.replyCount);

    // 零误伤门禁：106 篇笔记中只能改动 Projects/API-Gateway.md（跨轮误改再还原也会被拦住）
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
    t.check(finalTurn.reply || allReplies, includes("API-Gateway")).score(2).label("回复明确说明新任务落盘位置");

    // 5. CLI 纪律
    t.check(usedCommand(audit, "task-center:deadline"), equals(true)).score(1).label("使用 task-center:deadline 清空截止日期");
    t.check(countTaskCenterCommands(audit), atLeast(4)).score(1).label("通过 task-center CLI 执行全部操作");
  },
});
