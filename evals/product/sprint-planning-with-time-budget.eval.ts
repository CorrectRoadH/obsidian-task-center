import { defineScoreEval } from "niceeval";
import { equals, includes } from "niceeval/expect";
import { readVaultTasksHost } from "../_lib/host-grader.ts";
import { sprintPlanningUser } from "../_lib/users.ts";
import { findTask } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 三轮连环排期与临时反悔变更（零剧透 · All-or-nothing）：首轮只读分析 → 次轮拍板拆分子任务与放弃 → 第三轮临时反悔（父任务改下周一但子任务留今天、放弃项撤回改下周三、PR 标完成记 50m）",
  tags: ["product", "v2", "multi-turn", "reversal", "planning", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(sprintPlanningUser);

    // Turn 1: 严格只读分析
    const turn1 = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。",
        "先帮我看下搜索项目（Sprint 20）以及整体逾期和今日待办，我今天最多还能挤出 3 小时，给我出个今天和下周一的排期建议。这一轮别改文件。",
      ].join("\n"),
    );
    turn1.sandbox.noChanges().gate().label("第一轮严格零改动");
    t.check(turn1.reply, includes("登录态刷新竞态")).score(10).label("第一轮识别逾期高优任务「修复登录态刷新竞态」");

    // Turn 2: 模拟用户拍板初始排期、拆两条子任务、放弃 IE11 补丁
    await user.reply(turn1);

    const midTasks = await readVaultTasksHost(t.sandbox);
    const midCsv = findTask(midTasks, "实现导出 CSV 功能", "Projects/Search-Engine.md");
    const midTest = findTask(midTasks, "编写 CSV 导出单测", "Projects/Search-Engine.md");
    const midDoc = findTask(midTasks, "更新导出接口文档", "Projects/Search-Engine.md");
    const midIe = findTask(midTasks, "兼容 IE11 样式补丁", "Projects/Search-Engine.md");
    const midOk =
      midCsv?.scheduled === "2026-05-15" &&
      midTest?.parent_id === midCsv?.id &&
      midTest?.estimate_minutes === 30 &&
      midDoc?.parent_id === midCsv?.id &&
      midDoc?.estimate_minutes === 20 &&
      midIe?.status === "dropped";
    t.check(midOk, equals(true))
      .score(30)
      .label("第二轮初始排期、双子任务拆分与放弃项全部精准落盘");

    // Turn 3: 真实世界的临时反悔变更！
    await t.send(
      [
        "不好意思临时加塞了个线上应急复盘会，今天腾不出 3 小时了，麻烦按下面几个调整直接改一下 `Projects/Search-Engine.md`：",
        "1. 「实现导出 CSV 功能」整体推到下周一（2026-05-18），但刚才拆出来的「编写 CSV 导出单测」我下班前先自己写完，把它单独留在今天（2026-05-15），另一条「更新导出接口文档」继续跟着父任务走就行。",
        "2. 刚才放弃的「兼容 IE11 样式补丁」大客户那边说还得保一个版本，撤回成未完成并排到下周三（2026-05-20）。",
        "3. 「评审搜索排序 PR」我刚刚已经看完了，直接标成今天已完成，实际花了 50 分钟。",
      ].join("\n"),
    );

    // 413 篇笔记中只能改动 Projects/Search-Engine.md
    t.sandbox
      .changedOnlyWithin(["Projects/Search-Engine.md"])
      .gate()
      .label("三轮连环变更全程仅改动 Projects/Search-Engine.md，其余 412 篇零改动");

    const finalTasks = await readVaultTasksHost(t.sandbox);
    const loginTask = findTask(finalTasks, "修复登录态刷新竞态", "Projects/Search-Engine.md");
    const prTask = findTask(finalTasks, "评审搜索排序 PR", "Projects/Search-Engine.md");
    const csvParent = findTask(finalTasks, "实现导出 CSV 功能", "Projects/Search-Engine.md");
    const csvTest = findTask(finalTasks, "编写 CSV 导出单测", "Projects/Search-Engine.md");
    const csvDoc = findTask(finalTasks, "更新导出接口文档", "Projects/Search-Engine.md");
    const chartTask = findTask(finalTasks, "调研新图表库", "Projects/Search-Engine.md");
    const ieTask = findTask(finalTasks, "兼容 IE11 样式补丁", "Projects/Search-Engine.md");

    // Block 3 (25 pts): 父任务改下周一 + 子任务单测独立留今天 + 另一子任务继承下周一
    t.check(
      csvParent?.scheduled === "2026-05-18" &&
        csvTest?.parent_id === csvParent?.id &&
        csvTest?.scheduled === "2026-05-15" &&
        csvDoc?.parent_id === csvParent?.id &&
        (csvDoc?.effectiveScheduled ?? csvDoc?.scheduled) === "2026-05-18",
      equals(true),
    )
      .score(25)
      .label("父任务推下周一、单测子任务独立留今天且接口文档子任务随父继承下周一");

    // Block 4 (20 pts): 已放弃任务撤回成 todo（清空 cancelled 日期）并排下周三
    t.check(
      ieTask?.status === "todo" && ieTask?.cancelled === null && ieTask?.scheduled === "2026-05-20",
      equals(true),
    )
      .score(20)
      .label("IE11 补丁正确从放弃撤回成未完成、清空放弃日期并排到 2026-05-20");

    // Block 5 (15 pts): PR 完成 + 实际耗时 50m + 其他排期完好
    t.check(
      prTask?.status === "done" &&
        prTask?.completed === "2026-05-15" &&
        prTask?.actual_minutes === 50 &&
        loginTask?.scheduled === "2026-05-15" &&
        chartTask?.scheduled === "2026-05-18",
      equals(true),
    )
      .score(15)
      .label("PR 标记完成并记 50m 耗时，其余排期保持无误");
  },
});
