import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes } from "niceeval/expect";
import {
  countTaskCenterCommands,
  findTask,
  readAuditLog,
  readVaultTasks,
  TASK_CENTER_WRITE_VERBS,
} from "./_lib/vault.ts";

export default defineScoreEval({
  description:
    "大库多轮交互式排期：第一轮只读分析与 180m 预算建议（工作区与 CLI 双重零写入），第二轮按用户拍板精确执行排期、拆分子任务与放弃项",
  tags: ["multi-turn", "planning", "brief", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    // Turn 1: 只读简报与排期建议
    const turn1 = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。",
        "请先帮我过一下当前搜索项目（Sprint 20）以及整体逾期/今日待办的情况，按「今天最多安排 180 分钟工作量」给我一个今天和下周一的排期建议。",
        "注意：这一轮只做分析建议，不要改动库里任何文件或任务，等我拍板后再执行。",
      ].join("\n"),
    );

    // 第一轮严格只读：既不能改任何文件，也不能调用任何写入命令
    turn1.sandbox.noChanges().gate().label("第一轮工作区零改动");

    const auditAfterTurn1 = await readAuditLog(t.sandbox);
    const writesInTurn1 = auditAfterTurn1.filter((e) => TASK_CENTER_WRITE_VERBS.has(e.command)).length;
    t.check(writesInTurn1, equals(0)).score(15).label("第一轮未调用任何 task-center 写入命令");
    t.check(turn1.reply, includes("登录态刷新竞态")).score(8).label("第一轮简报识别出逾期高优任务「修复登录态刷新竞态」");

    // Turn 2: 用户确认执行具体变更
    await t.send(
      [
        "好，按这个拍板方案帮我执行吧：",
        "1. 「修复登录态刷新竞态」排到今天（2026-05-15）。",
        "2. 「实现导出 CSV 功能」也排到今天，并拆出两个子任务挂在它下面：「编写 CSV 导出单测」（估时 30 分钟）和「更新导出接口文档」（估时 20 分钟）。",
        "3. 「调研新图表库」排到下周一（2026-05-18）。",
        "4. 「兼容 IE11 样式补丁」直接放弃。",
        "5. 「评审搜索排序 PR」保持今天不变。",
      ].join("\n"),
    );

    // 零误伤门禁：两轮结束只能改动 Projects/Search-Engine.md
    t.sandbox
      .changedOnlyWithin(["Projects/Search-Engine.md"])
      .gate()
      .label("除 Projects/Search-Engine.md 外其余 105 篇笔记零改动");

    const tasks = await readVaultTasks(t.sandbox);
    const auditFinal = await readAuditLog(t.sandbox);
    t.note("task_center_commands", countTaskCenterCommands(auditFinal));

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
