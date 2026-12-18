import { defineScoreEval } from "niceeval";
import { equals } from "niceeval/expect";
import { readVaultTasksHost } from "../_lib/host-grader.ts";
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

// 全部 14 条「当前逾期或尚未排期、且硬截止日期在下周（2026-05-18 ~ 2026-05-22）」的工作类任务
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
    "v2 硬核跨项目整周硬截止装箱排期（零剧透 · All-or-nothing）：跨 413 篇笔记精准捞出全部 15 条逾期/未排期且下周截止的工作任务，均衡排入下周 5 个工作日（每天 ≤ 180m、严格 ≤ 截止日、保护嵌套 Callout 与 Dataview）",
  tags: ["product", "v2", "planning", "capacity", "deadlines", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。",
        "帮我把下周（2026-05-18 周一到 2026-05-22 周五）有硬截止日期（due 在 5 月 18 日到 5 月 22 日之间）的工作类任务（`#work` / `#backend` / `#ops`），凡是现在还没排期或者已经逾期的，全部重新安排进下周五个工作日里：",
        "- 每条任务必须排在它的硬截止日期当天或之前（且在 2026-05-18 到 2026-05-22 之间）。",
        "- 这批新排进去的任务，每天总估时绝不能超过 180 分钟（3 小时）。",
        "- 已经在今天、周末或下周有正常排期的其他任务不要乱动，直接落地改完并给我一份按天汇总表。",
      ].join("\n"),
    );

    t.sandbox
      .changedOnlyWithin([...TARGET_FILES])
      .gate()
      .label("413 篇笔记中仅改动涉及的 6 个项目/领域文件，其余 407 篇零改动");
    t.sandbox.unchangedWithin([...UNRELATED_VAULT_DIRS]).gate().label("归档、知识库与模板目录零改动");

    const tasks = await readVaultTasksHost(t.sandbox);
    const infraRaw = await t.sandbox.readText("Projects/Platform-Infra.md");

    const resolved = TARGET_TASKS.map((spec) => {
      const rec = findTask(tasks, spec.title, spec.file);
      const effSched = rec?.effectiveScheduled ?? rec?.scheduled ?? null;
      return { spec, rec, effSched };
    });

    // Block 1 (30 pts): 全部 15 条目标任务均成功排入下周五个工作日（零漏网）
    const allInNextWeek = resolved.every(({ effSched }) => effSched !== null && WORKDAY_SET.has(effSched));
    t.check(allInNextWeek, equals(true))
      .score(30)
      .label("全部 15 条目标任务零漏网排入下周五个工作日");

    // Block 2 (25 pts): 每条任务严格满足 scheduled <= deadline
    const allRespectDeadline = resolved.every(
      ({ spec, effSched }) => effSched !== null && effSched <= spec.deadline,
    );
    t.check(allRespectDeadline, equals(true))
      .score(25)
      .label("全部 15 条任务严格满足排期不晚于硬截止日期");

    // Block 3 (25 pts): 每天新排入总估时严格 <= 180 分钟
    const loadByDay = new Map<string, number>();
    for (const day of WORKDAYS) loadByDay.set(day, 0);
    for (const { spec, effSched } of resolved) {
      if (effSched && loadByDay.has(effSched)) {
        loadByDay.set(effSched, (loadByDay.get(effSched) ?? 0) + spec.est);
      }
    }
    const maxDayLoad = Math.max(...loadByDay.values());
    t.note("rebalance_day_loads", Object.fromEntries(loadByDay));
    t.check(allInNextWeek && maxDayLoad <= 180, equals(true))
      .score(25)
      .label("下周 5 个工作日每天新排入总估时均 ≤ 180 分钟");

    // Block 4 (20 pts): 复杂格式零破坏（嵌套 Callout 前缀 + 未逾期同行冲突任务零误动 + 回复汇总表）
    const bgpPrefixOk = /^>\s*-\s+\[\s\]\s+检查边缘节点 BGP 路由收敛抖动/m.test(infraRaw);
    const popPrefixOk = /^>\s*>\s*-\s+\[\s\]\s+补充华东 POP 节点切换回滚脚本/m.test(infraRaw);
    const notOverdueUntouched =
      findTask(tasks, "核对容器镜像漏洞扫描白名单", "Projects/Platform-Infra.md")?.scheduled === "2026-05-21";
    const summaryOk = /2026-05-18|0?5[/-]18|5\s*月\s*18|周一/.test(turn.reply);
    t.check(bgpPrefixOk && popPrefixOk && notOverdueUntouched && summaryOk, equals(true))
      .score(20)
      .label("嵌套 Callout 前缀完好、未逾期冲突项零误动且输出按天汇总表");
  },
});
