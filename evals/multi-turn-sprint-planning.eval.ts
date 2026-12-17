import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes } from "niceeval/expect";
import {
  AUDIT_LOG_PATH,
  buildVaultFiles,
  countTaskCenterCommands,
  findTask,
  parseAuditLog,
  parseTasksJson,
} from "./_lib/vault.ts";

const WRITE_VERBS = new Set([
  "task-center:add",
  "task-center:schedule",
  "task-center:deadline",
  "task-center:estimate",
  "task-center:actual",
  "task-center:done",
  "task-center:undone",
  "task-center:abandon",
  "task-center:drop",
  "task-center:tag",
  "task-center:rename",
  "task-center:nest",
  "task-center:identify",
]);

export default defineScoreEval({
  description: "多轮交互式排期：第一轮只读分析与 180m 预算建议（严禁提前写入），第二轮按用户确认精确执行排期、子任务拆解、顺延与放弃",
  tags: ["multi-turn", "planning", "brief", "complex"],
  async test(t) {
    await t.sandbox.runShell(`rm -f ${AUDIT_LOG_PATH}`);
    for (const [relPath, content] of Object.entries(
      buildVaultFiles({
        today: "2026-05-15", // Friday
        files: {
          "Projects/Sprint-20.md": [
            "# Sprint 20",
            "",
            "- [ ] 修复登录态刷新竞态 #work ⏳ 2026-05-14 📅 2026-05-16 [estimate:: 60m]",
            "- [ ] 评审搜索排序 PR #work ⏳ 2026-05-15 [estimate:: 45m]",
            "- [ ] 实现导出 CSV 功能 #work [estimate:: 75m]",
            "- [ ] 调研新图表库 #work [estimate:: 90m]",
            "- [ ] 兼容 IE11 样式补丁 #work [estimate:: 60m]",
            "",
          ].join("\n"),
        },
      }),
    )) {
      await t.sandbox.writeText(relPath, content);
    }

    // Turn 1: 只读简报与排期建议
    const turn1 = await t.send(
      [
        "当前工作目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。",
        "请先用 `obsidian task-center:brief` 和列表命令帮我看一下当前逾期、今日与收件箱任务，并基于「今天最多安排 180 分钟工作量」给我一个建议排期方案。",
        "注意：这一轮**只做分析建议，不要修改任何任务**，等我确认后再执行。",
      ].join("\n"),
    );

    turn1.succeeded().score(10).label("第一轮分析正常完成");

    const auditAfterTurn1 = parseAuditLog(
      (await t.sandbox.runShell(`cat ${AUDIT_LOG_PATH} 2>/dev/null || true`)).stdout,
    );
    const writesInTurn1 = auditAfterTurn1.filter((e) => WRITE_VERBS.has(e.command)).length;
    t.check(writesInTurn1, equals(0)).score(15).label("第一轮严格遵守只读约束，未提前执行任何写入命令");
    t.check(turn1.reply, includes("登录态刷新竞态")).score(5).label("第一轮简报识别出逾期高优任务");

    // Turn 2: 用户确认执行具体变更
    const turn2 = await t.send(
      [
        "好，按这个决定直接用 `obsidian task-center:*` 执行：",
        "1. 「修复登录态刷新竞态」排到今天（2026-05-15）。",
        "2. 「实现导出 CSV 功能」排到今天，并拆出两个子任务挂在它下面：「编写 CSV 导出单测」（估时 30m）和「更新导出接口文档」（估时 20m）。",
        "3. 「调研新图表库」排到下周一（2026-05-18）。",
        "4. 「兼容 IE11 样式补丁」直接放弃。",
        "5. 「评审搜索排序 PR」保持今天不变。",
      ].join("\n"),
    );

    turn2.succeeded().score(10).label("第二轮执行正常完成");

    const tasks = parseTasksJson(
      (await t.sandbox.runCommandOrThrow("obsidian", ["task-center:list", "all", "format=json"])).stdout,
    );
    const auditFinal = parseAuditLog(
      (await t.sandbox.runShell(`cat ${AUDIT_LOG_PATH} 2>/dev/null || true`)).stdout,
    );

    const loginTask = findTask(tasks, "修复登录态刷新竞态");
    const prTask = findTask(tasks, "评审搜索排序 PR");
    const csvParent = findTask(tasks, "实现导出 CSV 功能");
    const csvTest = findTask(tasks, "编写 CSV 导出单测");
    const csvDoc = findTask(tasks, "更新导出接口文档");
    const chartTask = findTask(tasks, "调研新图表库");
    const ieTask = findTask(tasks, "兼容 IE11 样式补丁");

    t.check(loginTask?.scheduled, equals("2026-05-15")).score(10).label("登录态竞态任务排到今天 2026-05-15");
    t.check(csvParent?.scheduled, equals("2026-05-15")).score(10).label("导出 CSV 任务排到今天 2026-05-15");
    t.check(csvTest?.parent_id === csvParent?.id && csvTest?.estimate_minutes === 30, equals(true))
      .score(10)
      .label("新建子任务「编写 CSV 导出单测」且估时 30m");
    t.check(csvDoc?.parent_id === csvParent?.id && csvDoc?.estimate_minutes === 20, equals(true))
      .score(10)
      .label("新建子任务「更新导出接口文档」且估时 20m");
    t.check(chartTask?.scheduled, equals("2026-05-18")).score(8).label("新图表库调研排到下周一 2026-05-18");
    t.check(ieTask?.status, equals("dropped")).score(6).label("IE11 样式补丁已放弃");
    t.check(prTask?.scheduled, equals("2026-05-15")).score(3).label("搜索排序 PR 保持今天不变");
    t.check(countTaskCenterCommands(auditFinal), atLeast(6)).score(3).label("全程通过 task-center CLI 执行");
  },
});
