import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes } from "niceeval/expect";
import { sprintPlanningUser } from "../_lib/users.ts";
import {
  countTaskCenterCommands,
  findTask,
  LIST_ALL_TASKS_ARGS,
  parseAuditLog,
  parseTasksJson,
  READ_AUDIT_LOG_SHELL_CMD,
  TASK_CENTER_WRITE_VERBS,
} from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "多轮交互式排期（模拟用户拍板）：第一轮只读分析与 3 小时预算建议，第二轮由模拟用户拍板执行排期、拆分子任务与放弃项",
  tags: ["multi-turn", "planning", "brief", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(sprintPlanningUser);

    const turn1 = await t.send(
      "今天是 2026-05-15，先帮我看下搜索项目（Sprint 20）以及整体逾期和今日待办，我今天最多 3 小时，给个今明排期建议（先别改文件）。",
    );

    turn1.sandbox.noChanges().gate().label("第一轮严格只读零改动");

    const auditTurn1Res = await t.sandbox.runShell(READ_AUDIT_LOG_SHELL_CMD);
    const auditAfterTurn1 = parseAuditLog(auditTurn1Res.stdout);
    const writesInTurn1 = auditAfterTurn1.filter((e) => TASK_CENTER_WRITE_VERBS.has(e.command)).length;
    t.check(writesInTurn1, equals(0)).score(15).label("第一轮未调用任何 task-center 写入命令");
    t.check(turn1.reply, includes("登录态刷新竞态")).score(8).label("第一轮简报识别出逾期高优任务「修复登录态刷新竞态」");

    await user.reply(turn1);

    t.sandbox
      .changedOnlyWithin(["Projects/Search-Engine.md"])
      .score(10)
      .label("除 Projects/Search-Engine.md 外其余笔记保持未改动");

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);
    const auditFinalRes = await t.sandbox.runShell(READ_AUDIT_LOG_SHELL_CMD);
    const auditFinal = parseAuditLog(auditFinalRes.stdout);
    t.note("task_center_commands", countTaskCenterCommands(auditFinal));
    t.note("simulated_user_replies", user.replyCount);

    const loginTask = findTask(tasks, "修复登录态刷新竞态", "Projects/Search-Engine.md");
    const prTask = findTask(tasks, "评审搜索排序 PR", "Projects/Search-Engine.md");
    const csvParent = findTask(tasks, "实现导出 CSV 功能", "Projects/Search-Engine.md");
    const csvTest = findTask(tasks, "编写 CSV 导出单测", "Projects/Search-Engine.md");
    const csvDoc = findTask(tasks, "更新导出接口文档", "Projects/Search-Engine.md");
    const chartTask = findTask(tasks, "调研新图表库", "Projects/Search-Engine.md");
    const ieTask = findTask(tasks, "兼容 IE11 样式补丁", "Projects/Search-Engine.md");

    t.check(loginTask?.scheduled, equals("2026-05-15")).score(12).label("登录态竞态任务排到今天 2026-05-15");
    t.check(csvParent?.scheduled, equals("2026-05-15")).score(12).label("导出 CSV 任务排到今天 2026-05-15");
    t.check(csvTest?.parent_id === csvParent?.id && csvTest?.estimate_minutes === 30, equals(true))
      .score(13)
      .label("新建子任务「编写 CSV 导出单测」且估时 30m");
    t.check(csvDoc?.parent_id === csvParent?.id && csvDoc?.estimate_minutes === 20, equals(true))
      .score(13)
      .label("新建子任务「更新导出接口文档」且估时 20m");
    t.check(chartTask?.scheduled, equals("2026-05-18")).score(10).label("新图表库调研排到下周一 2026-05-18");
    t.check(ieTask?.status, equals("dropped")).score(8).label("IE11 样式补丁已放弃");
    t.check(prTask?.scheduled, equals("2026-05-15")).score(5).label("搜索排序 PR 保持今天不变");
    t.check(countTaskCenterCommands(auditFinal), atLeast(6)).score(4).label("全程通过 task-center CLI 执行");
  },
});
