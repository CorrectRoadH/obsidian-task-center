import { defineScoreEval } from "niceeval";
import { equals, pattern } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import {
  evalDates,
  findTask,
  parseVaultSnapshot,
  UNRELATED_VAULT_DIRS,
  VAULT_SNAPSHOT_SHELL_CMD,
} from "../vault.ts";

const TARGET_FILES = [
  "Areas/Team-Hiring.md",
  "Projects/Billing-Sync.md",
  "Projects/Compliance-SOC2.md",
  "Projects/Customer-Portal.md",
  "Projects/Payment-Risk.md",
  "Projects/Platform-Infra.md",
] as const;

const TARGET_SPEC: readonly {
  readonly title: string;
  readonly file: string;
  readonly origDeadline: string;
  readonly est: number;
}[] = [
  { title: "排查企业客户 SSO 回调重定向死循环", file: "Projects/Customer-Portal.md", origDeadline: "2026-05-18", est: 45 },
  { title: "校准跨境支付风控规则阈值", file: "Projects/Payment-Risk.md", origDeadline: "2026-05-18", est: 60 },
  { title: "核对四月企业版对账差异", file: "Projects/Billing-Sync.md", origDeadline: "2026-05-19", est: 45 },
  { title: "复核特权账号季度权限回收记录", file: "Projects/Compliance-SOC2.md", origDeadline: "2026-05-19", est: 35 },
  { title: "复核高风险商户拒付率周报", file: "Projects/Payment-Risk.md", origDeadline: "2026-05-19", est: 45 },
  { title: "切换多区域 DNS 故障演练脚本", file: "Projects/Platform-Infra.md", origDeadline: "2026-05-19", est: 60 },
  { title: "检查边缘节点 BGP 路由收敛抖动", file: "Projects/Platform-Infra.md", origDeadline: "2026-05-19", est: 35 },
  { title: "补充华东 POP 节点切换回滚脚本", file: "Projects/Platform-Infra.md", origDeadline: "2026-05-19", est: 25 },
  { title: "整理 Q2 生产库变更审批抽样证据", file: "Projects/Compliance-SOC2.md", origDeadline: "2026-05-20", est: 60 },
  { title: "排查风控特征缓存击穿偶发超时", file: "Projects/Payment-Risk.md", origDeadline: "2026-05-20", est: 50 },
  { title: "清理跨可用区流量计费异常告警", file: "Projects/Platform-Infra.md", origDeadline: "2026-05-20", est: 45 },
  { title: "复盘高级后端面试评分标准", file: "Areas/Team-Hiring.md", origDeadline: "2026-05-21", est: 35 },
  { title: "补齐支付回调验签异常单测", file: "Projects/Payment-Risk.md", origDeadline: "2026-05-21", est: 40 },
  { title: "更新事件响应演练通讯录与升级链", file: "Projects/Compliance-SOC2.md", origDeadline: "2026-05-22", est: 30 },
  { title: "更新客户自助导出发票 API 文档", file: "Projects/Customer-Portal.md", origDeadline: "2026-05-22", est: 30 },
];

export default defineScoreEval({
  description:
    "跨项目下周硬截止容量梳理与排期（413 篇笔记）：将 15 条逾期/未排期且下周截止的工作任务排入下周工作日（≤180m/天、≤截止日）",
  tags: ["product", "v2", "planning", "capacity", "deadlines", "large-vault"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const workdaySet = new Set<string>(d.nextWorkdays);
    const session = sessionEvidence();

    const turn = await session.record(
      t.send(
        "把下周五个工作日内有截止日期、目前逾期或未排期的工作任务（#work / #backend / #ops）排进下周工作日：不晚于各自截止日，每天新排总估时不超过 3 小时，已有正常排期的任务不动，排完给一张按天汇总表。",
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    t.sandbox
      .changedOnlyWithin([...TARGET_FILES])
      .score(10)
      .label("仅改动涉及的 6 个项目/领域文件");
    t.sandbox.unchangedWithin([...UNRELATED_VAULT_DIRS]).score(5).label("归档、知识库与模板目录零改动");

    const tasks = await parseVaultSnapshot(await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD));
    const infraRaw = await t.sandbox.readText("Projects/Platform-Infra.md");

    const resolved = TARGET_SPEC.map((spec) => {
      const rec = findTask(tasks, spec.title, spec.file);
      return {
        spec,
        deadline: d.shift(spec.origDeadline),
        effSched: rec?.effectiveScheduled ?? rec?.scheduled ?? null,
      };
    });

    const inWeekHits = resolved.filter((r) => r.effSched !== null && workdaySet.has(r.effSched)).length;
    t.score(inWeekHits / resolved.length, { weight: 25 }).label("15 条目标任务排入下周五个工作日覆盖率");

    const deadlineHits = resolved.filter((r) => r.effSched !== null && r.effSched <= r.deadline).length;
    t.score(deadlineHits / resolved.length, { weight: 20 }).label("15 条目标任务排期不晚于各自截止日");

    const loadByDay = new Map<string, number>();
    for (const day of d.nextWorkdays) loadByDay.set(day, 0);
    for (const r of resolved) {
      if (r.effSched && loadByDay.has(r.effSched)) {
        loadByDay.set(r.effSched, (loadByDay.get(r.effSched) ?? 0) + r.spec.est);
      }
    }
    t.note("rebalance_day_loads", Object.fromEntries(loadByDay));

    const capacityChecks = [
      inWeekHits === resolved.length,
      ...d.nextWorkdays.map((day) => (loadByDay.get(day) ?? 0) <= 180),
    ];
    t.score(capacityChecks.filter(Boolean).length / capacityChecks.length, { weight: 25 }).label(
      "全量排入且下周每天新排总估时 ≤ 180 分钟",
    );

    t.check(infraRaw, pattern(/^>\s*-\s+\[\s\]\s+检查边缘节点 BGP 路由收敛抖动/m))
      .score(4)
      .label("一级 Callout 前缀完好（BGP）");
    t.check(infraRaw, pattern(/^>\s*>\s*-\s+\[\s\]\s+补充华东 POP 节点切换回滚脚本/m))
      .score(4)
      .label("二级嵌套 Callout 前缀完好（POP）");
    t.check(
      findTask(tasks, "核对容器镜像漏洞扫描白名单", "Projects/Platform-Infra.md")?.scheduled,
      equals(d.nextThu),
    )
      .score(4)
      .label("未逾期同行冲突任务零误动");
    t.check(turn.reply, pattern(new RegExp(`${d.nextMon}|周一`)))
      .score(3)
      .label("回复包含按天排期汇总");
  },
});
