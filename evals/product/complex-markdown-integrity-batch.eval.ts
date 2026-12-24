import { defineScoreEval } from "niceeval";
import { and, equals, includes, isDefined, mapValue, not, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import {
  evalDates,
  findTask,
  parseVaultSnapshot,
  UNRELATED_VAULT_DIRS,
  VAULT_SNAPSHOT_SHELL_CMD,
} from "../vault.ts";

export default defineScoreEval({
  description:
    "复杂 Markdown 结构边界批量维护（413 篇笔记）：周期+别名双链+块引用、层级标签、TAB 3 层树、跨说明列表与 Dataview 清截止",
  tags: ["product", "v2", "integrity", "callout", "dataview", "large-vault"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    await session.record(
      t.send(
        "修改 Projects/Platform-Infra.md 里的三条任务：轮换内部 mTLS 根证书改名为轮换内部 mTLS 根证书与中级 CA 并改期到下周五；升级负载均衡 TLS 套件配置去掉 #work 只留 #work/infra；升级数据库驱动子树最底层的导出 p99 火焰图归档估时改为 30 分钟。",
      ),
    );
    await session.record(
      t.send(
        "继续调整三处：Projects/Edge-CDN.md 里的核对缓存失效 Webhook 重试退避参数单独改期到明天；Projects/Payment-Risk.md 里的排查风控特征缓存击穿偶发超时清空截止日期并加 #p0；Areas/DevOps-Runbook.md 里的核对下周值班排班表与告警分流改名为核对下周值班排班表与升级路径。",
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    t.sandbox
      .changedOnlyWithin([
        "Projects/Platform-Infra.md",
        "Projects/Edge-CDN.md",
        "Projects/Payment-Risk.md",
        "Areas/DevOps-Runbook.md",
      ])
      .score(10)
      .label("仅改动目标 4 篇笔记");
    t.sandbox.unchangedWithin([...UNRELATED_VAULT_DIRS]).score(5).label("归档、知识库与模板目录零改动");

    const tasks = await parseVaultSnapshot(await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD));
    const infraRaw = await t.sandbox.readText("Projects/Platform-Infra.md");
    const edgeRaw = await t.sandbox.readText("Projects/Edge-CDN.md");
    const riskRaw = await t.sandbox.readText("Projects/Payment-Risk.md");
    const runbookRaw = await t.sandbox.readText("Areas/DevOps-Runbook.md");

    const mtls = findTask(tasks, "轮换内部 mTLS 根证书与中级 CA", "Projects/Platform-Infra.md");
    const tlsSuite = findTask(tasks, "升级负载均衡 TLS 套件配置", "Projects/Platform-Infra.md");
    const mtlsLine = infraRaw.split(/\r?\n/).find((l) => l.includes("中级 CA")) ?? "";
    t.check(mtls?.scheduled, equals(d.nextFri)).score(6).label("mTLS 改名并改期到下周五");
    t.check(mtlsLine, includes("[[Runbook-2026|运维手册]]")).score(5).label("mTLS 自动保留别名双链");
    t.check(mtlsLine, includes("🔁 every week")).score(5).label("mTLS 自动保留每周重复规则");
    t.check(mtlsLine, includes("^infra-rotate")).score(4).label("mTLS 自动保留块引用 ^infra-rotate");
    t.check(tlsSuite?.tags ?? [], and(not(some(equals("#work"))), some(equals("#work/infra"))))
      .score(5)
      .label("TLS 套件移除 #work 保留 #work/infra");

    const infraDb = findTask(tasks, "升级数据库驱动", "Projects/Platform-Infra.md");
    const poolTest = findTask(tasks, "压测新连接池在峰值流量下的尾延迟", "Projects/Platform-Infra.md");
    const flame = findTask(tasks, "导出 p99 火焰图归档", "Projects/Platform-Infra.md");
    const apiDb = findTask(tasks, "升级数据库驱动", "Projects/API-Gateway.md");
    t.check(poolTest?.parent_id, and(isDefined(), equals(infraDb?.id)))
      .score(5)
      .label("TAB 二级子任务父子链完整");
    t.check(flame?.parent_id, and(isDefined(), equals(poolTest?.id)))
      .score(5)
      .label("TAB 三级孙子任务父子链完整");
    t.check(flame?.estimate_minutes, equals(30)).score(6).label("孙子任务估时更新为 30m");
    t.check(apiDb?.scheduled, equals(d.today)).score(4).label("同名 API-Gateway 任务未误动");

    const brotli = findTask(tasks, "优化静态资源 Brotli 预压缩流水线", "Projects/Edge-CDN.md");
    const webhook = findTask(tasks, "核对缓存失效 Webhook 重试退避参数", "Projects/Edge-CDN.md");
    t.check(brotli?.scheduled, equals(d.today)).score(5).label("Edge-CDN 父任务保持今天");
    t.check(webhook?.parent_id, and(isDefined(), equals(brotli?.id)))
      .score(5)
      .label("跨说明列表子任务父子链完整");
    t.check(webhook?.scheduled, equals(d.tomorrow)).score(6).label("子任务独立改期到明天");
    t.check(edgeRaw, includes("- 说明：先在测试域观察命中率变化，再切主站")).score(4).label("中间普通说明行完好");

    const cacheTask = findTask(tasks, "排查风控特征缓存击穿偶发超时", "Projects/Payment-Risk.md");
    const cacheLine = riskRaw.split(/\r?\n/).find((l) => l.includes("排查风控特征缓存击穿偶发超时")) ?? "";
    const oncall = findTask(tasks, "核对下周值班排班表与升级路径", "Areas/DevOps-Runbook.md");
    const oncallLine = runbookRaw.split(/\r?\n/).find((l) => l.includes("核对下周值班排班表与升级路径")) ?? "";
    t.check(cacheTask?.deadline, equals(null)).score(4).label("Dataview 截止日期已清空");
    t.check(cacheLine, not(includes("[due::"))).score(3).label("Dataview 源码移除 [due:: 字段");
    t.check(
      { scheduled: cacheTask?.scheduled, estimate_minutes: cacheTask?.estimate_minutes },
      equals({ scheduled: d.twoDaysAgo, estimate_minutes: 50 }),
    )
      .score(5)
      .label("Dataview 保留原排期与估时 50m");
    t.check(cacheTask?.tags ?? [], some(equals("#p0"))).score(3).label("Dataview 任务添加 #p0");
    const oncallSummary = { scheduled: oncall?.scheduled, line: oncallLine };
    t.check(
      oncallSummary,
      and(
        mapValue("scheduled", (v: typeof oncallSummary) => v.scheduled, equals(d.nextMon)),
        mapValue("line", (v: typeof oncallSummary) => v.line, includes("🔁")),
      ),
    )
      .score(5)
      .label("周期值班任务改名且保留排期与 🔁");
  },
});
