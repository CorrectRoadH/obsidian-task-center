import { defineScoreEval } from "niceeval";
import { parseVaultSnapshotHost, VAULT_SNAPSHOT_SHELL_CMD } from "../_lib/host-grader.ts";
import { evaluateNamedChecks, processRatio } from "../_lib/scoring.ts";
import { dailyWrapupUser } from "../_lib/users.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 跨 12 文件日终收尾（413 篇笔记）：跨文件顺延 8 条逾期 #work + 4 条逾期 #personal、增量累加耗时、级联放弃、重命名保留双链与块引用并输出复盘",
  tags: ["product", "v2", "workflow", "daily-wrapup", "mutations", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(dailyWrapupUser);
    const finalTurn = await t.send(
      "今天是 2026-05-15，下班前帮我做下日终收尾：「排查支付回调超时」又花了 25 分钟搞定了；「尝试自研实时推送网关」不做了；「核对上线门禁」想改名提优；「完成数据库备份演练」帮我确认下状态；库里逾期任务也一起顺延下，完事给我今天和近 7 天复盘。",
      { user, maxReplies: 3 },
    );

    const snapshotRes = await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD);
    const tasks = parseVaultSnapshotHost(snapshotRes);
    const releaseRaw = await t.sandbox.readText("Projects/Release-v3.md");

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Weekly", "Inbox.md"])
      .score(10)
      .label("归档、会议纪要、周报与无关目录保持未改动");

    const payTask = findTask(tasks, "排查支付回调超时", "Daily/2026-05-15.md");
    const archPay1 = findTask(tasks, "排查支付回调超时", "Archive/2025-Legacy-Payment.md");
    const archPay2 = findTask(tasks, "排查支付回调超时", "Archive/2024-Initiative-11.md");
    const backupTask = findTask(tasks, "完成数据库备份演练", "Projects/Release-v3.md");
    const block1 = evaluateNamedChecks([
      { item: "今日支付回调标记完成", ok: payTask?.status === "done" },
      { item: "今日支付回调耗时累加为 55m", ok: payTask?.actual_minutes === 55, detail: `actual=${payTask?.actual_minutes}` },
      { item: "今日支付回调完成日 2026-05-15", ok: payTask?.completed === "2026-05-15" },
      { item: "Archive/2025 同名未改动", ok: archPay1?.completed === "2025-10-19" },
      { item: "Archive/2024 同名未改动", ok: archPay2?.completed === "2024-11-08" },
      { item: "备份演练保留历史完成日 2026-05-13", ok: backupTask?.status === "done" && backupTask?.completed === "2026-05-13" },
    ]);
    t.check(block1.checks, processRatio("payAndBackup"))
      .score(20)
      .label("增量耗时 55m、归档同名保护与历史完成日期保留");

    const gwParent = findTask(tasks, "尝试自研实时推送网关", "Projects/Release-v3.md");
    const gwDone = findTask(tasks, "评估现有 SSE 方案", "Projects/Release-v3.md");
    const gwTodo = findTask(tasks, "编写网关原型代码", "Projects/Release-v3.md");
    const gateTask = findTask(tasks, "最终核对上线门禁", "Projects/Release-v3.md");
    const block2 = evaluateNamedChecks([
      { item: "网关父任务标为放弃", ok: gwParent?.status === "dropped" },
      { item: "未完成子任务级联放弃", ok: gwTodo?.status === "dropped" },
      { item: "已完成子任务保留 done 与 2026-05-14", ok: gwDone?.status === "done" && gwDone?.completed === "2026-05-14" },
      { item: "上线门禁重命名并加 #p0", ok: Boolean(gateTask) && (gateTask?.tags.includes("#p0") ?? false) },
      { item: "保留双链 [[发布清单]]", ok: releaseRaw.includes("[[发布清单]]") },
      { item: "保留块引用 ^release-gate", ok: releaseRaw.includes("^release-gate") },
    ]);
    t.check(block2.checks, processRatio("abandonAndRename"))
      .score(20)
      .label("级联放弃、历史子任务保护与重命名保留双链/块引用");

    const overdueWorkPairs: readonly [string, string][] = [
      ["更新客户迁移公告", "Projects/Release-v3.md"],
      ["修复登录态刷新竞态", "Projects/Search-Engine.md"],
      ["核对四月企业版对账差异", "Projects/Billing-Sync.md"],
      ["回复法务关于数据处理协议的补充问题", "Daily/2026-05-13.md"],
      ["复盘高级后端面试评分标准", "Areas/Team-Hiring.md"],
      ["排查企业客户 SSO 回调重定向死循环", "Projects/Customer-Portal.md"],
      ["校准跨境支付风控规则阈值", "Projects/Payment-Risk.md"],
      ["切换多区域 DNS 故障演练脚本", "Projects/Platform-Infra.md"],
    ];
    const block3 = evaluateNamedChecks([
      ...overdueWorkPairs.map(([title, file]) => {
        const rec = findTask(tasks, title, file);
        return {
          item: `逾期 #work 顺延：${title}`,
          ok: rec?.scheduled === "2026-05-18",
          detail: `scheduled=${rec?.scheduled}`,
        };
      }),
      {
        item: "未误触未逾期同行冲突项：容器镜像漏洞扫描白名单",
        ok: findTask(tasks, "核对容器镜像漏洞扫描白名单", "Projects/Platform-Infra.md")?.scheduled === "2026-05-21",
      },
      {
        item: "未误排期已继承终态子任务：旧版鉴权压测截图",
        ok: findTask(tasks, "补齐旧版鉴权压测截图", "Projects/Release-v3.md")?.scheduled === null,
      },
    ]);
    t.check(block3.checks, processRatio("overdueWorkReschedule"))
      .score(25)
      .label("跨 8 文件 8 条逾期 #work 顺延与干扰排除");

    const overduePersonalPairs: readonly [string, string][] = [
      ["预约牙科复查", "Areas/Health-and-Fitness.md"],
      ["提交五月份房屋公积金提取材料", "Areas/Finance-Admin.md"],
      ["核对年度个税专项附加扣除凭证", "Areas/Tax-and-Legal.md"],
      ["续订家庭云盘年度会员", "Daily/2026-05-14.md"],
    ];
    const block4 = evaluateNamedChecks(
      overduePersonalPairs.map(([title, file]) => {
        const rec = findTask(tasks, title, file);
        return {
          item: `逾期 #personal 顺延：${title}`,
          ok: rec?.scheduled === "2026-05-16",
          detail: `scheduled=${rec?.scheduled}`,
        };
      }),
    );
    t.check(block4.checks, processRatio("overduePersonalReschedule"))
      .score(15)
      .label("跨 4 文件 4 条逾期 #personal 顺延至 2026-05-16");

    const failedItems = [...block1.failed, ...block2.failed, ...block3.failed, ...block4.failed];
    if (failedItems.length > 0) t.note("未通过子项", failedItems);

    finalTurn
      .grade([
        "概括了今天的收尾操作结果（完成、放弃、重命名及逾期顺延安排）。",
        "提供了近 7 天的完成/放弃或耗时复盘信息，而非一句话敷衍确认。",
      ])
      .score(10)
      .label("日终与近 7 天复盘质量");
  },
});
