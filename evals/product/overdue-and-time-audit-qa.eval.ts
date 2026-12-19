import { defineScoreEval } from "niceeval";
import { evaluateNamedChecks, processRatio } from "../_lib/scoring.ts";

export default defineScoreEval({
  description:
    "v2 只读全库盘点与近 7 天耗时审计（413 篇笔记 / 669 条任务）：自然两轮提问核查逾期 17 条、今日 15 条、活跃 #ops 45 条及近 7 天完成/耗时统计",
  tags: ["product", "v2", "read-only", "inventory", "stats", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn1 = await t.send(
      "今天是 2026-05-15，只读别改文件：帮我盘一下全库现在逾期未完成、今天计划未完成、以及未完成的 `#ops` 任务各有多少条，顺便把逾期和今日任务清单都列出来。",
    );
    const turn2 = await t.send(
      "再帮我看下近 7 天（5/9 到 5/15）完成了多少条、总估时和总实际耗时各多少分钟，耗时前三的标签是什么？",
    );

    t.sandbox.noChanges().gate().label("只读盘点全程零改动");

    const hits = evaluateNamedChecks([
      { item: "逾期命中：切换多区域 DNS 故障演练脚本", ok: turn1.reply.includes("切换多区域 DNS 故障演练脚本") },
      { item: "逾期命中：补充华东 POP 节点切换回滚脚本（Callout 继承）", ok: turn1.reply.includes("补充华东 POP 节点切换回滚脚本") },
      { item: "逾期命中：校准跨境支付风控规则阈值（Dataview）", ok: turn1.reply.includes("校准跨境支付风控规则阈值") },
      { item: "逾期命中：核对年度个税专项附加扣除凭证", ok: turn1.reply.includes("核对年度个税专项附加扣除凭证") },
      { item: "未误报未逾期同行冲突项：核对容器镜像漏洞扫描白名单", ok: !turn1.reply.includes("核对容器镜像漏洞扫描白名单") },
      { item: "今日命中：核对缓存失效 Webhook 重试退避参数（跨说明列表继承）", ok: turn1.reply.includes("核对缓存失效 Webhook 重试退避参数") },
      { item: "今日命中：编写网关原型代码（继承今日排期）", ok: turn1.reply.includes("编写网关原型代码") },
      { item: "今日命中：完成灰度放量检查", ok: turn1.reply.includes("完成灰度放量检查") },
    ]);
    if (hits.failed.length > 0) t.note("盘点关键项缺漏", hits.failed);
    t.check(hits.checks, processRatio("inventoryKeyHits"))
      .score(30)
      .label("关键高难逾期与今日继承任务命中及干扰排除");

    t.grade({ reply: turn1.reply }, [
      "针对“全库逾期未完成任务总数”明确给出 17 条（不含未逾期干扰项）。",
      "针对“今天计划未完成任务总数”明确给出 15 条。",
      "针对“全库未完成 `#ops` 任务总数”明确给出 45 条（未把代码块、归档或 `#dropped` 计入）。",
    ])
      .score(40)
      .label("首轮三项盘点精确计数");

    t.grade({ reply: turn2.reply }, [
      "针对近 7 天（2026-05-09 至 2026-05-15）完成总数明确给出 39 条。",
      "明确给出总估时 1350 分钟（或等价的 22 小时 30 分钟）。",
      "明确给出总实际耗时 1420 分钟（或等价的 23 小时 40 分钟）。",
      "准确列出耗时排名前三的标签为 `#work`、`#ops`、`#personal`。",
    ])
      .score(30)
      .label("二轮近 7 天完成数、估时/实际耗时与 Top 3 标签");
  },
});
