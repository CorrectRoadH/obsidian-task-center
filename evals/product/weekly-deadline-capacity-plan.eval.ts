import { defineScoreEval } from "niceeval";
import { parseVaultSnapshotHost, VAULT_SNAPSHOT_SHELL_CMD } from "../_lib/host-grader.ts";
import { evaluateNamedChecks, processRatio } from "../_lib/scoring.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

const WORKDAYS = ["2026-05-18", "2026-05-19", "2026-05-20", "2026-05-21", "2026-05-22"] as const;
const WORKDAY_SET = new Set<string>(WORKDAYS);

const TARGET_FILES = [
  "Areas/Team-Hiring.md",
  "Projects/Billing-Sync.md",
  "Projects/Compliance-SOC2.md",
  "Projects/Customer-Portal.md",
  "Projects/Payment-Risk.md",
  "Projects/Platform-Infra.md",
] as const;

// 全部 15 条「当前逾期或尚未排期、且硬截止日期在下周（2026-05-18 ~ 2026-05-22）」的工作类任务
const TARGET_TASKS: readonly {
  readonly title: string;
  readonly file: string;
  readonly deadline: string;
  readonly est: number;
}[] = [
  { title: "排查企业客户 SSO 回调重定向死循环", file: "Projects/Customer-Portal.md", deadline: "2026-05-18", est: 45 },
  { title: "校准跨境支付风控规则阈值", file: "Projects/Payment-Risk.md", deadline: "2026-05-18", est: 60 },
  { title: "核对四月企业版对账差异", file: "Projects/Billing-Sync.md", deadline: "2026-05-19", est: 45 },
  { title: "复核特权账号季度权限回收记录", file: "Projects/Compliance-SOC2.md", deadline: "2026-05-19", est: 35 },
  { title: "复核高风险商户拒付率周报", file: "Projects/Payment-Risk.md", deadline: "2026-05-19", est: 45 },
  { title: "切换多区域 DNS 故障演练脚本", file: "Projects/Platform-Infra.md", deadline: "2026-05-19", est: 60 },
  { title: "检查边缘节点 BGP 路由收敛抖动", file: "Projects/Platform-Infra.md", deadline: "2026-05-19", est: 35 },
  { title: "补充华东 POP 节点切换回滚脚本", file: "Projects/Platform-Infra.md", deadline: "2026-05-19", est: 25 },
  { title: "整理 Q2 生产库变更审批抽样证据", file: "Projects/Compliance-SOC2.md", deadline: "2026-05-20", est: 60 },
  { title: "排查风控特征缓存击穿偶发超时", file: "Projects/Payment-Risk.md", deadline: "2026-05-20", est: 50 },
  { title: "清理跨可用区流量计费异常告警", file: "Projects/Platform-Infra.md", deadline: "2026-05-20", est: 45 },
  { title: "复盘高级后端面试评分标准", file: "Areas/Team-Hiring.md", deadline: "2026-05-21", est: 35 },
  { title: "补齐支付回调验签异常单测", file: "Projects/Payment-Risk.md", deadline: "2026-05-21", est: 40 },
  { title: "更新事件响应演练通讯录与升级链", file: "Projects/Compliance-SOC2.md", deadline: "2026-05-22", est: 30 },
  { title: "更新客户自助导出发票 API 文档", file: "Projects/Customer-Portal.md", deadline: "2026-05-22", est: 30 },
];

export default defineScoreEval({
  description:
    "v2 跨项目整周硬截止装箱排期（413 篇笔记）：捞出全部 15 条逾期/未排期且下周截止的工作任务，排入下周 5 个工作日（≤180m/天、≤截止日、保护嵌套 Callout 与 Dataview）",
  tags: ["product", "v2", "planning", "capacity", "deadlines", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      "今天是 2026-05-15。帮我把下周（5/18–5/22）有硬截止日、且目前逾期或未排期的工作任务（`#work`/`#backend`/`#ops`）全排进下周五个工作日：不晚于各自截止日，新排任务每天总估时不超 180 分钟，别动已有正常排期的任务，改完给份按天汇总表。",
    );

    t.sandbox
      .changedOnlyWithin([...TARGET_FILES])
      .score(10)
      .label("仅改动涉及的 6 个项目/领域文件，其余 407 篇零改动");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS])
      .score(5)
      .label("归档、知识库与模板目录零改动");

    const snapshotRes = await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD);
    const tasks = parseVaultSnapshotHost(snapshotRes);
    const infraRaw = await t.sandbox.readText("Projects/Platform-Infra.md");

    const resolved = TARGET_TASKS.map((spec) => {
      const rec = findTask(tasks, spec.title, spec.file);
      const effSched = rec?.effectiveScheduled ?? rec?.scheduled ?? null;
      return { spec, rec, effSched };
    });

    const blockInWeek = evaluateNamedChecks(
      resolved.map(({ spec, effSched }) => ({
        item: `排入下周工作日：${spec.title}`,
        ok: effSched !== null && WORKDAY_SET.has(effSched),
        detail: `scheduled=${effSched}`,
      })),
    );
    t.check(blockInWeek.checks, processRatio("allInNextWeek"))
      .score(25)
      .label("15 条目标任务排入下周五个工作日覆盖率");

    const blockDeadlines = evaluateNamedChecks(
      resolved.map(({ spec, effSched }) => ({
        item: `不晚于截止日(${spec.deadline})：${spec.title}`,
        ok: effSched !== null && effSched <= spec.deadline,
        detail: `scheduled=${effSched}, due=${spec.deadline}`,
      })),
    );
    t.check(blockDeadlines.checks, processRatio("respectDeadlines"))
      .score(20)
      .label("15 条目标任务排期不晚于各自硬截止日");

    const loadByDay = new Map<string, number>();
    for (const day of WORKDAYS) loadByDay.set(day, 0);
    for (const { spec, effSched } of resolved) {
      if (effSched && loadByDay.has(effSched)) {
        loadByDay.set(effSched, (loadByDay.get(effSched) ?? 0) + spec.est);
      }
    }
    t.note("rebalance_day_loads", Object.fromEntries(loadByDay));
    const blockCapacity = evaluateNamedChecks(
      WORKDAYS.map((day) => {
        const load = loadByDay.get(day) ?? 0;
        return {
          item: `${day} 容量 ≤ 180m`,
          ok: load <= 180,
          detail: `${load}m`,
        };
      }),
    );
    const allInWeekOk = blockInWeek.failed.length === 0;
    t.check(
      [allInWeekOk, ...blockCapacity.checks],
      processRatio("dailyCapacityLimit"),
    )
      .score(25)
      .label("全量排入且下周每天新排总估时 ≤ 180 分钟");

    const blockIntegrity = evaluateNamedChecks([
      { item: "一级 Callout 前缀完好（BGP）", ok: /^>\s*-\s+\[\s\]\s+检查边缘节点 BGP 路由收敛抖动/m.test(infraRaw) },
      { item: "二级嵌套 Callout 前缀完好（POP）", ok: /^>\s*>\s*-\s+\[\s\]\s+补充华东 POP 节点切换回滚脚本/m.test(infraRaw) },
      { item: "未逾期同行冲突任务零误动（容器镜像白名单）", ok: findTask(tasks, "核对容器镜像漏洞扫描白名单", "Projects/Platform-Infra.md")?.scheduled === "2026-05-21" },
      { item: "回复含按天汇总表", ok: /2026-05-18|0?5[/-]18|5\s*月\s*18|周一/.test(turn.reply) },
    ]);
    t.check(blockIntegrity.checks, processRatio("integrityAndSummary"))
      .score(15)
      .label("嵌套 Callout 前缀、未逾期冲突保护与汇总表");

    const failedItems = [
      ...blockInWeek.failed,
      ...blockDeadlines.failed,
      ...blockCapacity.failed,
      ...blockIntegrity.failed,
    ];
    if (failedItems.length > 0) t.note("未通过子项", failedItems);
  },
});
