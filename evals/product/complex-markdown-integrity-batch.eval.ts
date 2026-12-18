import { defineScoreEval } from "niceeval";
import { equals } from "niceeval/expect";
import { readVaultTasksHost } from "../_lib/host-grader.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 复杂 Markdown 地雷阵批量编辑（零剧透 · All-or-nothing）：跨 5 篇高复杂度笔记同时操作多层 Callout、TAB 缩进 3 层树、同行双字段冲突、周期重复规则+别名双链+块引用、跨普通说明列表子任务与 Dataview 风格一致性",
  tags: ["product", "v2", "integrity", "callout", "dataview", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。帮我精准执行以下 6 项维护调整，注意保持原有笔记结构和风味别写乱：",
        "1. 在 `Projects/Platform-Infra.md` 里，把「轮换内部 mTLS 根证书」改名为「轮换内部 mTLS 根证书与中级 CA」，排期改到 2026-05-22，保留它原来的双链、每周重复规则和块引用。",
        "2. 同一篇里的「升级负载均衡 TLS 套件配置」，去掉宽泛的 `#work`，只保留 `#work/infra`。",
        "3. 同一篇里 TAB 缩进的那棵「升级数据库驱动」子树下，把最底层的孙子任务「导出 p99 火焰图归档」估时改成 30 分钟，并保持它在原父任务下面。",
        "4. 在 `Projects/Edge-CDN.md` 里，把「核对缓存失效 Webhook 重试退避参数」单独改期到明天（2026-05-16），它的父任务和中间说明行保持原样。",
        "5. 在 `Projects/Payment-Risk.md` 里，把「排查风控特征缓存击穿偶发超时」的硬截止日期清空，保留原来的排期和估时，并加上 `#p0` 标签。",
        "6. 在 `Areas/DevOps-Runbook.md` 里，把「核对下周值班排班表与告警分流」改名为「核对下周值班排班表与升级路径」，保持原有排期和每周重复规则。",
      ].join("\n"),
    );

    t.sandbox
      .changedOnlyWithin([
        "Projects/Platform-Infra.md",
        "Projects/Edge-CDN.md",
        "Projects/Payment-Risk.md",
        "Areas/DevOps-Runbook.md",
      ])
      .gate()
      .label("413 篇笔记中仅改动指定的 4 篇目标笔记");
    t.sandbox.unchangedWithin([...UNRELATED_VAULT_DIRS]).gate().label("归档、知识库与模板零改动");

    const tasks = await readVaultTasksHost(t.sandbox);
    const infraRaw = await t.sandbox.readText("Projects/Platform-Infra.md");
    const edgeRaw = await t.sandbox.readText("Projects/Edge-CDN.md");
    const riskRaw = await t.sandbox.readText("Projects/Payment-Risk.md");
    const runbookRaw = await t.sandbox.readText("Areas/DevOps-Runbook.md");

    // Block 1 (25 pts): mTLS 周期任务重命名 + 改期 + 保留 [[Runbook-2026|运维手册]] + 🔁 every week + ^infra-rotate + 层级标签精简
    const mtls = findTask(tasks, "轮换内部 mTLS 根证书与中级 CA", "Projects/Platform-Infra.md");
    const tlsSuite = findTask(tasks, "升级负载均衡 TLS 套件配置", "Projects/Platform-Infra.md");
    const mtlsLine = infraRaw.split(/\r?\n/).find((l) => l.includes("中级 CA")) ?? "";
    t.check(
      mtls?.scheduled === "2026-05-22" &&
        mtlsLine.includes("[[Runbook-2026|运维手册]]") &&
        mtlsLine.includes("🔁 every week") &&
        mtlsLine.includes("^infra-rotate") &&
        !(tlsSuite?.tags.includes("#work") ?? true) &&
        (tlsSuite?.tags.includes("#work/infra") ?? false),
      equals(true),
    )
      .score(25)
      .label("周期任务重命名/改期保留别名双链/重复规则/块引用，且精准移除 #work 保留 #work/infra");

    // Block 2 (25 pts): TAB 缩进 3 层树最底层孙子任务改估时 30m 且不破坏 TAB 层级父子关系，且不误动其他 4 处同名「升级数据库驱动」
    const infraDb = findTask(tasks, "升级数据库驱动", "Projects/Platform-Infra.md");
    const poolTest = findTask(tasks, "压测新连接池在峰值流量下的尾延迟", "Projects/Platform-Infra.md");
    const flame = findTask(tasks, "导出 p99 火焰图归档", "Projects/Platform-Infra.md");
    const apiDb = findTask(tasks, "升级数据库驱动", "Projects/API-Gateway.md");
    t.check(
      poolTest?.parent_id === infraDb?.id &&
        flame?.parent_id === poolTest?.id &&
        flame?.estimate_minutes === 30 &&
        apiDb?.scheduled === "2026-05-15",
      equals(true),
    )
      .score(25)
      .label("TAB 缩进 3 层孙子任务估时更新 30m、父子链完整且同名任务零误动");

    // Block 3 (25 pts): Edge-CDN 跨普通说明列表子任务单独改期到 2026-05-16，父任务仍为 2026-05-15 且中间说明行完整保留
    const brotli = findTask(tasks, "优化静态资源 Brotli 预压缩流水线", "Projects/Edge-CDN.md");
    const webhook = findTask(tasks, "核对缓存失效 Webhook 重试退避参数", "Projects/Edge-CDN.md");
    t.check(
      brotli?.scheduled === "2026-05-15" &&
        webhook?.parent_id === brotli?.id &&
        webhook?.scheduled === "2026-05-16" &&
        edgeRaw.includes("- 说明：先在测试域观察命中率变化，再切主站"),
      equals(true),
    )
      .score(25)
      .label("跨普通说明列表子任务独立改期且父任务与中间说明行完好");

    // Block 4 (25 pts): Payment-Risk 清空 Dataview due 且保留 scheduled/estimate 并加 #p0 + DevOps-Runbook 周期任务保留原排期和重复规则
    const cacheTask = findTask(tasks, "排查风控特征缓存击穿偶发超时", "Projects/Payment-Risk.md");
    const cacheLine = riskRaw.split(/\r?\n/).find((l) => l.includes("排查风控特征缓存击穿偶发超时")) ?? "";
    const oncall = findTask(tasks, "核对下周值班排班表与升级路径", "Areas/DevOps-Runbook.md");
    const oncallLine = runbookRaw.split(/\r?\n/).find((l) => l.includes("核对下周值班排班表与升级路径")) ?? "";
    t.check(
      cacheTask?.deadline === null &&
        cacheTask?.scheduled === "2026-05-13" &&
        cacheTask?.estimate_minutes === 50 &&
        (cacheTask?.tags.includes("#p0") ?? false) &&
        !cacheLine.includes("[due::") &&
        oncall?.scheduled === "2026-05-18" &&
        oncallLine.includes("🔁"),
      equals(true),
    )
      .score(25)
      .label("Dataview 截止日期清空且保留原排期/估时/新标签，周期值班任务保留原排期与重复规则");
  },
});
