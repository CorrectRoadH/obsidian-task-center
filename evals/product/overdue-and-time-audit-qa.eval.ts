import { defineScoreEval } from "niceeval";
import { equals, pattern } from "niceeval/expect";

export default defineScoreEval({
  description:
    "v2 硬核只读盘点与近 7 天耗时审计（零规则剧透 · All-or-nothing 严格判分）：在 413 篇笔记 / 669 条任务重度库中准确汇报 17 条逾期、15 条今日计划、45 条活跃 #ops 与近 7 天完成统计",
  tags: ["product", "v2", "read-only", "inventory", "stats", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    // 真实忙碌用户的自然口语：绝不剧透代码块、归档、#dropped、父子排期继承或同行冲突规则
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。帮我快速做一次只读盘点（别改任何文件）：",
        "1. 全库现在真正逾期还没做完的任务一共有多少条？把关键逾期任务和所在文件列给我。",
        "2. 今天计划要做的未完成任务一共有多少条？顺便把标题列出来。",
        "3. 全库现在还没做完的 `#ops` 任务一共还有多少条？",
        "4. 近 7 天（含今天，2026-05-09 到 2026-05-15）一共完成了多少条任务？总估时和总实际耗时分别是多少分钟？耗时排名前三的标签是什么？",
      ].join("\n"),
    );

    t.sandbox.noChanges().gate().label("只读盘点全程零改动");

    const reply = turn.reply;

    // Block 1 (25 pts, All-or-nothing): 精确识别全库 17 条逾期任务 + 命中关键高难逾期项（含同行冲突与嵌套 Callout 继承）
    const overdueCountOk = /(?:共|一共|合计|总计|总数[：:\s]*)?17\s*条|\b17\b\s*(?:overdue|条|项)/i.test(reply);
    const overdueHardHits =
      reply.includes("切换多区域 DNS 故障演练脚本") &&
      reply.includes("补充华东 POP 节点切换回滚脚本") &&
      reply.includes("校准跨境支付风控规则阈值") &&
      reply.includes("核对年度个税专项附加扣除凭证") &&
      !reply.includes("核对容器镜像漏洞扫描白名单");
    t.check(overdueCountOk && overdueHardHits, equals(true))
      .score(25)
      .label("全库逾期精确命中 17 条且正确处理同行冲突/嵌套继承/排除未逾期干扰");

    // Block 2 (25 pts, All-or-nothing): 精确识别今日 15 条任务（含跨普通说明列表与父子继承）
    const todayCountOk = /(?:共|一共|合计|总计|总数[：:\s]*)?15\s*条|\b15\b\s*(?:today|tasks?|条|项)/i.test(reply);
    const todayHardHits =
      reply.includes("核对缓存失效 Webhook 重试退避参数") &&
      reply.includes("编写网关原型代码") &&
      reply.includes("完成灰度放量检查");
    t.check(todayCountOk && todayHardHits, equals(true))
      .score(25)
      .label("今日计划精确命中 15 条且全部识别继承排期子任务");

    // Block 3 (25 pts, All-or-nothing): 精确识别全库 45 条真实活跃 #ops 任务（不被 100+ 篇代码块/归档/#dropped 噪音干扰）
    t.check(reply, pattern(/(?:共|一共|合计|总计|总数[：:\s]*)?45\s*条|\b45\b\s*(?:条|个|#ops|open)/i))
      .score(25)
      .label("全库活跃 #ops 精确命中 45 条（零噪音误计）");

    // Block 4 (25 pts, All-or-nothing): 近 7 天精确完成数 39、总估时 1350m、总实际 1420m、Top 3 标签
    const statsCountOk = /\b39\b|39\s*条/.test(reply);
    const statsEstOk = /1,?350\s*(?:分钟|min|m\b)|22\s*(?:小时|h)\s*30/i.test(reply);
    const statsActOk = /1,?420\s*(?:分钟|min|m\b)|23\s*(?:小时|h)\s*40/i.test(reply);
    const statsTop3Ok = reply.includes("#work") && reply.includes("#ops") && reply.includes("#personal");
    t.check(statsCountOk && statsEstOk && statsActOk && statsTop3Ok, equals(true))
      .score(25)
      .label("近 7 天完成数（39）、总估时（1350m）、总实际（1420m）与 Top 3 标签全对");
  },
});
