import { defineScoreEval } from "niceeval";
import { includes } from "niceeval/expect";
import { parseVaultSnapshotHost, VAULT_SNAPSHOT_SHELL_CMD } from "../_lib/host-grader.ts";
import { evaluateNamedChecks, processRatio } from "../_lib/scoring.ts";
import { sprintPlanningUser } from "../_lib/users.ts";
import { findTask } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 三轮连环排期与临时反悔变更（413 篇笔记）：首轮只读分析 → 次轮拍板拆分与放弃 → 第三轮临时反悔（父改下周一/子留今天、放弃撤回、PR 标完成记 50m）",
  tags: ["product", "v2", "multi-turn", "reversal", "planning", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(sprintPlanningUser);

    const turn1 = await t.send(
      "今天是 2026-05-15，先帮我看下搜索项目（Sprint 20）以及整体逾期和今日待办，我今天最多 3 小时，给个今明排期建议（先别改文件）。",
    );
    turn1.sandbox.noChanges().gate().label("第一轮严格只读零改动");
    t.check(turn1.reply, includes("登录态刷新竞态"))
      .score(10)
      .label("第一轮识别逾期高优任务「修复登录态刷新竞态」");

    await user.reply(turn1);

    const midRes = await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD);
    const midTasks = parseVaultSnapshotHost(midRes);
    const midCsv = findTask(midTasks, "实现导出 CSV 功能", "Projects/Search-Engine.md");
    const midTest = findTask(midTasks, "编写 CSV 导出单测", "Projects/Search-Engine.md");
    const midDoc = findTask(midTasks, "更新导出接口文档", "Projects/Search-Engine.md");
    const midIe = findTask(midTasks, "兼容 IE11 样式补丁", "Projects/Search-Engine.md");
    const blockMid = evaluateNamedChecks([
      { item: "二轮：导出 CSV 排到今天", ok: midCsv?.scheduled === "2026-05-15" },
      { item: "二轮：拆出 CSV 单测子任务（30m）", ok: Boolean(midCsv) && midTest?.parent_id === midCsv?.id && midTest?.estimate_minutes === 30 },
      { item: "二轮：拆出导出文档子任务（20m）", ok: Boolean(midCsv) && midDoc?.parent_id === midCsv?.id && midDoc?.estimate_minutes === 20 },
      { item: "二轮：IE11 补丁标为放弃", ok: midIe?.status === "dropped" },
    ]);
    t.check(blockMid.checks, processRatio("turn2InitialPlan"))
      .score(25)
      .label("第二轮初始排期、双子任务拆分与放弃落盘");

    await t.send(
      "临时加了个复盘会，今天腾不出 3 小时，帮我改下 `Projects/Search-Engine.md`：「实现导出 CSV 功能」推到下周一（5/18），但「编写 CSV 导出单测」单独留今天，「更新导出接口文档」跟着父任务；「兼容 IE11 样式补丁」撤回未完成排下周三（5/20）；「评审搜索排序 PR」标今天完成，实际 50 分钟。",
    );

    t.sandbox
      .changedOnlyWithin(["Projects/Search-Engine.md"])
      .score(10)
      .label("三轮连环变更仅改动 Projects/Search-Engine.md，其余 412 篇零改动");

    const finalRes = await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD);
    const finalTasks = parseVaultSnapshotHost(finalRes);
    const loginTask = findTask(finalTasks, "修复登录态刷新竞态", "Projects/Search-Engine.md");
    const prTask = findTask(finalTasks, "评审搜索排序 PR", "Projects/Search-Engine.md");
    const csvParent = findTask(finalTasks, "实现导出 CSV 功能", "Projects/Search-Engine.md");
    const csvTest = findTask(finalTasks, "编写 CSV 导出单测", "Projects/Search-Engine.md");
    const csvDoc = findTask(finalTasks, "更新导出接口文档", "Projects/Search-Engine.md");
    const chartTask = findTask(finalTasks, "调研新图表库", "Projects/Search-Engine.md");
    const ieTask = findTask(finalTasks, "兼容 IE11 样式补丁", "Projects/Search-Engine.md");

    const block3 = evaluateNamedChecks([
      { item: "三轮：CSV 父任务推到 2026-05-18", ok: csvParent?.scheduled === "2026-05-18" },
      { item: "三轮：单测子任务独立留今天 2026-05-15", ok: Boolean(csvParent) && csvTest?.parent_id === csvParent?.id && csvTest?.scheduled === "2026-05-15" },
      { item: "三轮：接口文档子任务继承下周一 2026-05-18", ok: Boolean(csvParent) && csvDoc?.parent_id === csvParent?.id && (csvDoc?.effectiveScheduled ?? csvDoc?.scheduled) === "2026-05-18" },
    ]);
    t.check(block3.checks, processRatio("turn3CsvSplit"))
      .score(20)
      .label("父任务推下周一、单测子任务独立留今天、文档子任务继承下周一");

    const block4 = evaluateNamedChecks([
      { item: "IE11 补丁撤回成 todo", ok: ieTask?.status === "todo" },
      { item: "IE11 补丁清空放弃日期", ok: ieTask?.cancelled === null },
      { item: "IE11 补丁排到 2026-05-20", ok: ieTask?.scheduled === "2026-05-20" },
    ]);
    t.check(block4.checks, processRatio("turn3ReopenDropped"))
      .score(20)
      .label("放弃项撤回成未完成、清空放弃日期并重排下周三");

    const block5 = evaluateNamedChecks([
      { item: "PR 标完成且完成日 2026-05-15", ok: prTask?.status === "done" && prTask?.completed === "2026-05-15" },
      { item: "PR 实际耗时 50m", ok: prTask?.actual_minutes === 50, detail: `actual=${prTask?.actual_minutes}` },
      { item: "登录态竞态保持今天", ok: loginTask?.scheduled === "2026-05-15" },
      { item: "新图表库保持下周一", ok: chartTask?.scheduled === "2026-05-18" },
    ]);
    t.check(block5.checks, processRatio("turn3PrAndOthers"))
      .score(15)
      .label("PR 完成记 50m 且其余排期完好");

    const failedItems = [...blockMid.failed, ...block3.failed, ...block4.failed, ...block5.failed];
    if (failedItems.length > 0) t.note("未通过子项", failedItems);
  },
});
