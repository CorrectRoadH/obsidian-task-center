import { defineScoreEval } from "niceeval";
import { includes, not } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";

export default defineScoreEval({
  description:
    "只读全库盘点与近 7 天耗时审计（413 篇笔记）：盘点逾期 17 条、今日 15 条、活跃 #ops 45 条及近 7 天完成与耗时统计",
  tags: ["product", "v2", "read-only", "inventory", "stats", "large-vault"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const session = sessionEvidence();
    const turn1 = await session.record(
      t.send(
        "统计库里当前逾期未完成、今日计划、以及未完成的 #ops 任务各有多少条，并列出逾期和今日任务清单。只查询，不要修改文件。",
      ),
    );
    const turn2 = await session.record(
      t.send("查看近 7 天完成了多少条，总估时和总实际耗时各多少分钟，耗时前三的标签是什么。"),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    t.sandbox.noChanges().gate().label("只读盘点全程零改动");

    // 关键高难逾期与今日继承任务命中及干扰排除
    t.check(turn1.reply, includes("切换多区域 DNS 故障演练脚本")).score(4).label("逾期命中：多区域 DNS 演练（同行双字段冲突）");
    t.check(turn1.reply, includes("补充华东 POP 节点切换回滚脚本")).score(4).label("逾期命中：华东 POP 回滚（嵌套 Callout 继承）");
    t.check(turn1.reply, includes("校准跨境支付风控规则阈值")).score(4).label("逾期命中：跨境支付风控阈值（Dataview）");
    t.check(turn1.reply, includes("核对年度个税专项附加扣除凭证")).score(3).label("逾期命中：年度个税扣除凭证");
    t.check(turn1.reply, not(includes("核对容器镜像漏洞扫描白名单"))).score(5).label("未误报未逾期同行冲突项：容器镜像漏洞扫描白名单");
    t.check(turn1.reply, includes("核对缓存失效 Webhook 重试退避参数")).score(4).label("今日命中：缓存失效 Webhook 重试（跨说明列表继承）");
    t.check(turn1.reply, includes("编写网关原型代码")).score(3).label("今日命中：编写网关原型代码（继承今日排期）");
    t.check(turn1.reply, includes("完成灰度放量检查")).score(3).label("今日命中：完成灰度放量检查");

    turn1
      .grade([
        "针对全库逾期未完成任务总数明确给出 17 条（不含未逾期干扰项）。",
        "针对今天计划未完成任务总数明确给出 15 条。",
        "针对全库未完成 `#ops` 任务总数明确给出 45 条（未把代码块、归档或 `#dropped` 计入）。",
      ])
      .score(40)
      .label("首轮三项盘点精确计数");

    turn2
      .grade([
        "针对近 7 天完成总数明确给出 39 条。",
        "明确给出总估时 1350 分钟（或等价的 22 小时 30 分钟）。",
        "明确给出总实际耗时 1420 分钟（或等价的 23 小时 40 分钟）。",
        "准确列出耗时排名前三的标签为 `#work`、`#ops`、`#personal`。",
      ])
      .score(30)
      .label("二轮近 7 天完成数、估时/实际耗时与 Top 3 标签");
  },
});
