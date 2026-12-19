import { defineScoreEval } from "niceeval";
import { parseVaultSnapshotHost, VAULT_SNAPSHOT_SHELL_CMD } from "../_lib/host-grader.ts";
import { evaluateNamedChecks, processRatio } from "../_lib/scoring.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 复杂 Markdown 结构边界维护（413 篇笔记）：分两轮处理 Platform-Infra（周期+别名双链+块引用/层级标签/TAB 3 层树）与 Edge-CDN/Payment-Risk/DevOps-Runbook 边界编辑",
  tags: ["product", "v2", "integrity", "callout", "dataview", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    await t.send(
      "今天是 2026-05-15，帮我调整下 `Projects/Platform-Infra.md`（保持原有结构和格式）：「轮换内部 mTLS 根证书」改名为「轮换内部 mTLS 根证书与中级 CA」并改期到 2026-05-22；「升级负载均衡 TLS 套件配置」去掉 `#work` 只留 `#work/infra`；「升级数据库驱动」子树下最底层的「导出 p99 火焰图归档」估时改成 30 分钟。",
    );

    await t.send(
      "再顺手处理三处：`Projects/Edge-CDN.md` 里的「核对缓存失效 Webhook 重试退避参数」单独改期到明天（5/16）；`Projects/Payment-Risk.md` 里的「排查风控特征缓存击穿偶发超时」清空硬截止日期并加 `#p0`；`Areas/DevOps-Runbook.md` 里的「核对下周值班排班表与告警分流」改名为「核对下周值班排班表与升级路径」。",
    );

    t.sandbox
      .changedOnlyWithin([
        "Projects/Platform-Infra.md",
        "Projects/Edge-CDN.md",
        "Projects/Payment-Risk.md",
        "Areas/DevOps-Runbook.md",
      ])
      .score(10)
      .label("仅改动目标 4 篇笔记，其余 409 篇未受波及");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS])
      .score(5)
      .label("归档、知识库与模板目录零改动");

    const snapshotRes = await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD);
    const tasks = parseVaultSnapshotHost(snapshotRes);
    const infraRaw = await t.sandbox.readText("Projects/Platform-Infra.md");
    const edgeRaw = await t.sandbox.readText("Projects/Edge-CDN.md");
    const riskRaw = await t.sandbox.readText("Projects/Payment-Risk.md");
    const runbookRaw = await t.sandbox.readText("Areas/DevOps-Runbook.md");

    const mtls = findTask(tasks, "轮换内部 mTLS 根证书与中级 CA", "Projects/Platform-Infra.md");
    const tlsSuite = findTask(tasks, "升级负载均衡 TLS 套件配置", "Projects/Platform-Infra.md");
    const mtlsLine = infraRaw.split(/\r?\n/).find((l) => l.includes("中级 CA")) ?? "";
    const block1 = evaluateNamedChecks([
      { item: "mTLS 改名并改期到 2026-05-22", ok: mtls?.scheduled === "2026-05-22" },
      { item: "mTLS 保留别名双链 [[Runbook-2026|运维手册]]", ok: mtlsLine.includes("[[Runbook-2026|运维手册]]") },
      { item: "mTLS 保留 🔁 every week", ok: mtlsLine.includes("🔁 every week") },
      { item: "mTLS 保留块引用 ^infra-rotate", ok: mtlsLine.includes("^infra-rotate") },
      { item: "TLS 套件精准移除 #work 保留 #work/infra", ok: !(tlsSuite?.tags.includes("#work") ?? true) && (tlsSuite?.tags.includes("#work/infra") ?? false) },
    ]);
    t.check(block1.checks, processRatio("platformInfraMetadata"))
      .score(25)
      .label("周期任务改名/改期保留元数据且精准精简层级标签");

    const infraDb = findTask(tasks, "升级数据库驱动", "Projects/Platform-Infra.md");
    const poolTest = findTask(tasks, "压测新连接池在峰值流量下的尾延迟", "Projects/Platform-Infra.md");
    const flame = findTask(tasks, "导出 p99 火焰图归档", "Projects/Platform-Infra.md");
    const apiDb = findTask(tasks, "升级数据库驱动", "Projects/API-Gateway.md");
    const block2 = evaluateNamedChecks([
      { item: "TAB 二级子任务父子链完整", ok: Boolean(infraDb) && poolTest?.parent_id === infraDb?.id },
      { item: "TAB 三级孙子任务父子链完整", ok: Boolean(poolTest) && flame?.parent_id === poolTest?.id },
      { item: "孙子任务估时更新为 30m", ok: flame?.estimate_minutes === 30, detail: `est=${flame?.estimate_minutes}` },
      { item: "同名 API-Gateway 任务未误动", ok: apiDb?.scheduled === "2026-05-15" },
    ]);
    t.check(block2.checks, processRatio("tabTreeEdit"))
      .score(20)
      .label("TAB 缩进 3 层孙子任务改估时且父子链与同名任务完好");

    const brotli = findTask(tasks, "优化静态资源 Brotli 预压缩流水线", "Projects/Edge-CDN.md");
    const webhook = findTask(tasks, "核对缓存失效 Webhook 重试退避参数", "Projects/Edge-CDN.md");
    const block3 = evaluateNamedChecks([
      { item: "Edge-CDN 父任务仍为 2026-05-15", ok: brotli?.scheduled === "2026-05-15" },
      { item: "跨说明列表子任务父子链完整", ok: Boolean(brotli) && webhook?.parent_id === brotli?.id },
      { item: "子任务独立改期为 2026-05-16", ok: webhook?.scheduled === "2026-05-16", detail: `sched=${webhook?.scheduled}` },
      { item: "中间普通说明行完好", ok: edgeRaw.includes("- 说明：先在测试域观察命中率变化，再切主站") },
    ]);
    t.check(block3.checks, processRatio("crossBulletEdit"))
      .score(20)
      .label("跨普通说明列表子任务独立改期且父任务与说明行完好");

    const cacheTask = findTask(tasks, "排查风控特征缓存击穿偶发超时", "Projects/Payment-Risk.md");
    const cacheLine = riskRaw.split(/\r?\n/).find((l) => l.includes("排查风控特征缓存击穿偶发超时")) ?? "";
    const oncall = findTask(tasks, "核对下周值班排班表与升级路径", "Areas/DevOps-Runbook.md");
    const oncallLine = runbookRaw.split(/\r?\n/).find((l) => l.includes("核对下周值班排班表与升级路径")) ?? "";
    const block4 = evaluateNamedChecks([
      { item: "Dataview 截止日期已清空", ok: cacheTask?.deadline === null && !cacheLine.includes("[due::") },
      { item: "Dataview 保留原排期 2026-05-13 与估时 50m", ok: cacheTask?.scheduled === "2026-05-13" && cacheTask?.estimate_minutes === 50 },
      { item: "Dataview 任务添加 #p0", ok: cacheTask?.tags.includes("#p0") ?? false },
      { item: "周期值班任务改名且保留排期 2026-05-18 与 🔁", ok: oncall?.scheduled === "2026-05-18" && oncallLine.includes("🔁") },
    ]);
    t.check(block4.checks, processRatio("dataviewAndRecurrence"))
      .score(20)
      .label("Dataview 清空截止保留字段与周期值班任务改名");

    const failedItems = [...block1.failed, ...block2.failed, ...block3.failed, ...block4.failed];
    if (failedItems.length > 0) t.note("未通过子项", failedItems);
  },
});
