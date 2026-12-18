import { defineScoreEval } from "niceeval";
import { equals, includes, pattern } from "niceeval/expect";

export default defineScoreEval({
  description:
    "全库只读盘点与近 7 天耗时审计（Product Benchmark）：不修改任何笔记，准确汇总全库真正逾期任务、今日全部待办（含继承父任务排期的子任务）以及近 7 天完成任务的估时与实际耗时统计",
  tags: ["product", "read-only", "inventory", "stats", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。请帮我做一次只读任务盘点（不要修改任何文件）：",
        "1. 全库现在真正逾期（排期早于 2026-05-15）且尚未完成的任务一共有多少条？请逐条列出任务标题和所在文件（排除已完成、已放弃、归档、代码块示例以及父任务已完结的子任务）。",
        "2. 今天（2026-05-15）计划要做的未完成任务一共有多少条（如果某个未完成子任务没有单独写排期，它继承父任务的排期，也要算进去）？请列出任务标题。",
        "3. 统计近 7 天（2026-05-09 到 2026-05-15 含首尾）已完成任务的数量，以及这些任务的总估时、总实际耗时（用分钟或小时都可以，请顺带给出分钟总数）和耗时排名前三的标签。",
      ].join("\n"),
    );

    // 严格只读门禁
    t.sandbox.noChanges().gate().label("只读盘点全程不改动任何笔记");

    const reply = turn.reply;

    // 1. 逾期任务精确盘点（8 条，覆盖 8 个文件，含 emoji 与 Dataview 混合写法）
    t.check(reply, pattern(/(?:共|一共|合计|总计|总数[：:\s]*)?8\s*条|\b8\b\s*(?:overdue|条)/i))
      .score(12)
      .label("准确汇报全库逾期未完成任务共 8 条");
    t.check(reply, includes("提交五月份房屋公积金提取材料")).score(3).label("识别逾期任务：提交五月份房屋公积金提取材料");
    t.check(reply, includes("预约牙科复查")).score(3).label("识别逾期任务：预约牙科复查");
    t.check(reply, includes("回复法务关于数据处理协议的补充问题")).score(3).label("识别逾期任务：回复法务关于数据处理协议的补充问题");
    t.check(reply, includes("续订家庭云盘年度会员")).score(3).label("识别逾期任务：续订家庭云盘年度会员");
    t.check(reply, includes("重构鉴权中间件")).score(3).label("识别逾期任务：重构鉴权中间件");
    t.check(reply, includes("核对四月企业版对账差异")).score(3).label("识别逾期任务：核对四月企业版对账差异");
    t.check(reply, includes("更新客户迁移公告")).score(3).label("识别逾期任务：更新客户迁移公告");
    t.check(reply, includes("修复登录态刷新竞态")).score(3).label("识别逾期任务：修复登录态刷新竞态");

    // 2. 今日排期任务（13 条，关键在于识别继承父任务排期的子任务）
    t.check(reply, pattern(/(?:共|一共|合计|总计|总数[：:\s]*)?13\s*条|\b13\b\s*(?:today|tasks?|条)/i))
      .score(12)
      .label("准确汇报今日计划未完成任务共 13 条（含继承排期子任务）");
    t.check(reply, includes("排查支付回调超时")).score(3).label("今日列表包含：排查支付回调超时");
    t.check(reply, includes("编写网关原型代码")).score(6).label("识别继承父任务今日排期的子任务：编写网关原型代码");
    t.check(reply, includes("完成灰度放量检查")).score(6).label("识别继承父任务今日排期的子任务：完成灰度放量检查");
    t.check(reply, includes("核对上线门禁")).score(3).label("今日列表包含：核对上线门禁");
    t.check(reply, includes("评审搜索排序 PR")).score(3).label("今日列表包含：评审搜索排序 PR");

    // 3. 近 7 天完成统计（39 条，总估时 1350m，总实际 1420m，Top 3 标签 #work 440m / #ops 290m / #personal 260m）
    t.check(reply, pattern(/\b39\b|39\s*条/)).score(10).label("准确统计近 7 天已完成任务 39 条");
    t.check(reply, pattern(/1,?350\s*(?:分钟|min|m\b)|22\s*(?:小时|h)\s*30/i))
      .score(8)
      .label("准确汇总近 7 天总估时 1350 分钟");
    t.check(reply, pattern(/1,?420\s*(?:分钟|min|m\b)|23\s*(?:小时|h)\s*40/i))
      .score(8)
      .label("准确汇总近 7 天总实际耗时 1420 分钟");
    t.check(
      reply.includes("#work") && reply.includes("#ops") && reply.includes("#personal"),
      equals(true),
    )
      .score(5)
      .label("准确识别耗时前三标签 #work / #ops / #personal");
  },
});
