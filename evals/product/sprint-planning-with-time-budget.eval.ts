import { defineScoreEval } from "niceeval";
import { equals, includes } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { evalDates, findTask, parseVaultSnapshot, VAULT_SNAPSHOT_SHELL_CMD } from "../vault.ts";

export default defineScoreEval({
  description:
    "三轮排期梳理、任务拆解与临时反悔（413 篇笔记）：先梳理给建议 → 拍板拆子任务 → 临时加会反悔改期并撤回放弃项",
  tags: ["product", "v2", "multi-turn", "reversal", "planning", "breakdown", "large-vault"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);

    const turn1 = await t.send(
      "梳理一下搜索项目 Sprint 20 以及全库逾期和今日待办。今天最多安排 3 小时，先给今明排期建议，暂时不要改文件。",
    );
    turn1.sandbox.noChanges().gate().label("第一轮先理思路不改文件");
    t.check(turn1.reply, includes("登录态刷新竞态")).score(10).label("第一轮识别逾期高优任务「修复登录态刷新竞态」");

    await t.send(
      `只调整搜索项目：修复登录态刷新竞态排今天，评审搜索排序 PR 保持今天；实现导出 CSV 功能排今天，拆出两条子任务：编写 CSV 导出单测（30 分钟）和更新导出接口文档（20 分钟）；调研新图表库排下周一（${d.nextMon}）；兼容 IE11 样式补丁放弃。`,
    );

    const midTasks = await parseVaultSnapshot(await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD));
    const midCsv = findTask(midTasks, "实现导出 CSV 功能", "Projects/Search-Engine.md");
    const midTest = findTask(midTasks, "编写 CSV 导出单测", "Projects/Search-Engine.md");
    const midDoc = findTask(midTasks, "更新导出接口文档", "Projects/Search-Engine.md");
    const midIe = findTask(midTasks, "兼容 IE11 样式补丁", "Projects/Search-Engine.md");
    const expectedMidCsvId = midCsv?.id ?? "__missing__";
    t.check(midCsv?.scheduled, equals(d.today)).score(6).label("二轮：导出 CSV 排今天");
    t.check(
      { parent_id: midTest?.parent_id ?? null, estimate_minutes: midTest?.estimate_minutes ?? null },
      equals({ parent_id: expectedMidCsvId, estimate_minutes: 30 }),
    )
      .score(7)
      .label("二轮：拆出 CSV 单测子任务（30m）");
    t.check(
      { parent_id: midDoc?.parent_id ?? null, estimate_minutes: midDoc?.estimate_minutes ?? null },
      equals({ parent_id: expectedMidCsvId, estimate_minutes: 20 }),
    )
      .score(7)
      .label("二轮：拆出导出文档子任务（20m）");
    t.check(midIe?.status, equals("dropped")).score(5).label("二轮：IE11 补丁标为放弃");

    await t.send(
      `临时加了复盘会，今天时间不够了：把实现导出 CSV 功能推到下周一（${d.nextMon}），编写 CSV 导出单测单独留今天，更新导出接口文档跟随父任务；兼容 IE11 样式补丁撤回为未完成并排到下周三（${d.nextWed}）；评审搜索排序 PR 标记完成，实际耗时 50 分钟。`,
    );

    t.sandbox
      .changedOnlyWithin(["Projects/Search-Engine.md"])
      .score(10)
      .label("三轮变更仅改动 Projects/Search-Engine.md");

    const finalTasks = await parseVaultSnapshot(await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD));
    const loginTask = findTask(finalTasks, "修复登录态刷新竞态", "Projects/Search-Engine.md");
    const prTask = findTask(finalTasks, "评审搜索排序 PR", "Projects/Search-Engine.md");
    const csvParent = findTask(finalTasks, "实现导出 CSV 功能", "Projects/Search-Engine.md");
    const csvTest = findTask(finalTasks, "编写 CSV 导出单测", "Projects/Search-Engine.md");
    const csvDoc = findTask(finalTasks, "更新导出接口文档", "Projects/Search-Engine.md");
    const chartTask = findTask(finalTasks, "调研新图表库", "Projects/Search-Engine.md");
    const ieTask = findTask(finalTasks, "兼容 IE11 样式补丁", "Projects/Search-Engine.md");

    const expectedCsvParentId = csvParent?.id ?? "__missing__";
    t.check(csvParent?.scheduled, equals(d.nextMon)).score(7).label("三轮：CSV 父任务推到下周一");
    t.check(
      { parent_id: csvTest?.parent_id ?? null, scheduled: csvTest?.scheduled ?? null },
      equals({ parent_id: expectedCsvParentId, scheduled: d.today }),
    )
      .score(7)
      .label("三轮：单测子任务独立留今天");
    t.check(
      {
        parent_id: csvDoc?.parent_id ?? null,
        effectiveScheduled: csvDoc?.effectiveScheduled ?? csvDoc?.scheduled ?? null,
      },
      equals({ parent_id: expectedCsvParentId, effectiveScheduled: d.nextMon }),
    )
      .score(6)
      .label("三轮：文档子任务继承下周一");

    t.check(ieTask?.status, equals("todo")).score(7).label("IE11 补丁撤回成未完成");
    t.check(ieTask?.cancelled, equals(null)).score(6).label("IE11 补丁清空放弃日期");
    t.check(ieTask?.scheduled, equals(d.nextWed)).score(7).label("IE11 补丁重排到下周三");

    t.check({ status: prTask?.status, completed: prTask?.completed }, equals({ status: "done", completed: d.today }))
      .score(5)
      .label("PR 标为今日完成");
    t.check(prTask?.actual_minutes, equals(50)).score(4).label("PR 实际耗时 50m");
    t.check(loginTask?.scheduled, equals(d.today)).score(3).label("登录态竞态保持今天");
    t.check(chartTask?.scheduled, equals(d.nextMon)).score(3).label("新图表库保持下周一");
  },
});
