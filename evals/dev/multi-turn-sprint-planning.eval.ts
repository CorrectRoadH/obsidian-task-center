import { defineScoreEval } from "niceeval";
import { equals, includes } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import { evalDates, findTask, LIST_ALL_TASKS_ARGS, parseTasksJson } from "../vault.ts";

export default defineScoreEval({
  description: "多轮排期梳理与任务拆解：首轮先理思路零改动，次轮拍板排期、拆分子任务并放弃低优项",
  tags: ["multi-turn", "planning", "breakdown", "brief"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    const turn1 = await session.record(
      t.send(
        "梳理一下搜索项目 Sprint 20 以及全库逾期和今日待办。今天最多安排 3 小时，先给今明排期建议，暂时不要改文件。",
      ),
    );

    turn1.sandbox.noChanges().gate().label("第一轮先理思路不改文件");
    t.check(turn1.reply, includes("登录态刷新竞态"))
      .score(15)
      .label("第一轮简报识别出逾期高优任务「修复登录态刷新竞态」");

    await session.record(
      t.send(
        "只调整搜索项目：修复登录态刷新竞态排今天，评审搜索排序 PR 保持今天；实现导出 CSV 功能排今天，拆出两条子任务：编写 CSV 导出单测（30 分钟）和更新导出接口文档（20 分钟）；调研新图表库排下周一；兼容 IE11 样式补丁放弃。",
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    t.sandbox
      .changedOnlyWithin(["Projects/Search-Engine.md"])
      .score(10)
      .label("仅改动 Projects/Search-Engine.md");

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);

    const loginTask = findTask(tasks, "修复登录态刷新竞态", "Projects/Search-Engine.md");
    const prTask = findTask(tasks, "评审搜索排序 PR", "Projects/Search-Engine.md");
    const csvParent = findTask(tasks, "实现导出 CSV 功能", "Projects/Search-Engine.md");
    const csvTest = findTask(tasks, "编写 CSV 导出单测", "Projects/Search-Engine.md");
    const csvDoc = findTask(tasks, "更新导出接口文档", "Projects/Search-Engine.md");
    const chartTask = findTask(tasks, "调研新图表库", "Projects/Search-Engine.md");
    const ieTask = findTask(tasks, "兼容 IE11 样式补丁", "Projects/Search-Engine.md");

    t.check(loginTask?.scheduled, equals(d.today)).score(12).label("登录态竞态任务排到今天");
    t.check(csvParent?.scheduled, equals(d.today)).score(12).label("导出 CSV 任务排到今天");
    t.check(
      { parent_id: csvTest?.parent_id, estimate_minutes: csvTest?.estimate_minutes },
      equals({ parent_id: csvParent?.id, estimate_minutes: 30 }),
    )
      .score(13)
      .label("拆出子任务「编写 CSV 导出单测」（30m）");
    t.check(
      { parent_id: csvDoc?.parent_id, estimate_minutes: csvDoc?.estimate_minutes },
      equals({ parent_id: csvParent?.id, estimate_minutes: 20 }),
    )
      .score(13)
      .label("拆出子任务「更新导出接口文档」（20m）");
    t.check(chartTask?.scheduled, equals(d.nextMon)).score(10).label("新图表库调研排到下周一");
    t.check(ieTask?.status, equals("dropped")).score(8).label("IE11 样式补丁已放弃");
    t.check(prTask?.scheduled, equals(d.today)).score(9).label("搜索排序 PR 保持今天不变");
  },
});
