import { defineScoreEval, defineUser } from "niceeval";
import { equals } from "niceeval/expect";
import { readVaultTasksHost } from "../_lib/host-grader.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

const largeWrapupUser = defineUser(
  [
    "你是这个 Obsidian Vault 的主人，一名研发负责人。今天是 2026-05-15（周五）。",
    "像忙碌的真实用户一样简洁口语作答，一次把决定说清并让助手直接全部执行落地，不要给任何 Markdown 解析提示。",
    "",
    "## 本次日终收尾决定",
    "- 全库所有逾期未完成的 `#work` 任务统一顺延到下周一（2026-05-18）；所有逾期未完成的 `#personal` 任务统一顺延到明天（2026-05-16）。（注意：只顺延带 `#work` 或 `#personal` 的逾期项，不带这两个标签的先不动。）",
    "- 「排查支付回调超时」指的是今天活跃那条，今天又多花了 25 分钟（累加耗时）并标完成。",
    "- 「完成数据库备份演练」只需确认已完结，历史完成日期不要改动。",
    "- 「尝试自研实时推送网关」标为放弃，下面已完成的历史子任务保持原样。",
    "- 「核对上线门禁」改名为「最终核对上线门禁」并加 `#p0`，原有双链和块引用保留。",
    "- 执行完后给一份今天和近 7 天的简要复盘。",
  ].join("\n"),
);

export default defineScoreEval({
  description:
    "v2 大规模跨 12 文件日终收尾（零剧透 · All-or-nothing）：跨 413 篇笔记全量顺延 8 条逾期 #work（含同行双字段冲突与 Dataview）+ 4 条逾期 #personal + 增量记耗时 + 级联放弃 + 双链/块引用保留",
  tags: ["product", "v2", "workflow", "daily-wrapup", "mutations", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(largeWrapupUser);
    const turn1 = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五），下班前帮我做次日终收尾。",
        "「排查支付回调超时」今天又花了 25 分钟总算搞定了；「尝试自研实时推送网关」不做了；「核对上线门禁」想改个名提优先级；「完成数据库备份演练」帮我确认下状态。",
        "另外库里肯定还积了不少逾期的待办，先查清情况把需要拍板的地方文字告诉我（别弹选项框），我确认后你统一改完再给我做今天和近 7 天复盘。",
      ].join("\n"),
    );
    const finalTurn = await user.reply(turn1);

    const tasks = await readVaultTasksHost(t.sandbox);
    const releaseRaw = await t.sandbox.readText("Projects/Release-v3.md");

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Weekly", "Inbox.md"])
      .gate()
      .label("归档、会议纪要、知识库与模板零改动");

    // Block 1 (20 pts): 增量记耗时 55m + 完成日期 + 不误改 2 处归档同名任务 + 历史完成日期保护
    const payTask = findTask(tasks, "排查支付回调超时", "Daily/2026-05-15.md");
    const archPay1 = findTask(tasks, "排查支付回调超时", "Archive/2025-Legacy-Payment.md");
    const archPay2 = findTask(tasks, "排查支付回调超时", "Archive/2024-Initiative-11.md");
    const backupTask = findTask(tasks, "完成数据库备份演练", "Projects/Release-v3.md");
    t.check(
      payTask?.status === "done" &&
        payTask?.actual_minutes === 55 &&
        payTask?.completed === "2026-05-15" &&
        archPay1?.completed === "2025-10-19" &&
        archPay2?.completed === "2024-11-08" &&
        backupTask?.status === "done" &&
        backupTask?.completed === "2026-05-13",
      equals(true),
    )
      .score(20)
      .label("增量累加耗时 55m、归档同名零误改且保留历史完成日期");

    // Block 2 (20 pts): 级联放弃 + 保留已完成子任务 + 重命名保留双链与块引用
    const gwParent = findTask(tasks, "尝试自研实时推送网关", "Projects/Release-v3.md");
    const gwDone = findTask(tasks, "评估现有 SSE 方案", "Projects/Release-v3.md");
    const gwTodo = findTask(tasks, "编写网关原型代码", "Projects/Release-v3.md");
    const gateTask = findTask(tasks, "最终核对上线门禁", "Projects/Release-v3.md");
    t.check(
      gwParent?.status === "dropped" &&
        gwTodo?.status === "dropped" &&
        gwDone?.status === "done" &&
        gwDone?.completed === "2026-05-14" &&
        Boolean(gateTask) &&
        (gateTask?.tags.includes("#p0") ?? false) &&
        releaseRaw.includes("[[发布清单]]") &&
        releaseRaw.includes("^release-gate"),
      equals(true),
    )
      .score(20)
      .label("级联放弃与重命名全对，完整保留历史子任务、双链和块引用");

    // Block 3 (30 pts, All-or-nothing): 跨 8 个文件的全部 8 条逾期 #work 任务全部顺延至 2026-05-18（含 Dataview 与同行冲突项），且不误动未逾期同行冲突项与继承终态子项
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
    const allWorkMoved = overdueWorkPairs.every(
      ([title, file]) => findTask(tasks, title, file)?.scheduled === "2026-05-18",
    );
    const noFalsePositives =
      findTask(tasks, "核对容器镜像漏洞扫描白名单", "Projects/Platform-Infra.md")?.scheduled === "2026-05-21" &&
      findTask(tasks, "补齐旧版鉴权压测截图", "Projects/Release-v3.md")?.scheduled === null;
    t.check(allWorkMoved && noFalsePositives, equals(true))
      .score(30)
      .label("跨 8 文件全部 8 条逾期 #work（含 Dataview/同行冲突）精准顺延且零误触");

    // Block 4 (20 pts, All-or-nothing): 跨 4 个文件的全部 4 条逾期 #personal 顺延至 2026-05-16
    const overduePersonalPairs: readonly [string, string][] = [
      ["预约牙科复查", "Areas/Health-and-Fitness.md"],
      ["提交五月份房屋公积金提取材料", "Areas/Finance-Admin.md"],
      ["核对年度个税专项附加扣除凭证", "Areas/Tax-and-Legal.md"],
      ["续订家庭云盘年度会员", "Daily/2026-05-14.md"],
    ];
    const allPersonalMoved = overduePersonalPairs.every(
      ([title, file]) => findTask(tasks, title, file)?.scheduled === "2026-05-16",
    );
    t.check(allPersonalMoved, equals(true))
      .score(20)
      .label("跨 4 文件全部 4 条逾期 #personal 精准顺延至 2026-05-16");

    // Block 5 (10 pts): 复盘质量
    t.judge(
      { reply: finalTurn.reply },
      "回复包含今天与近 7 天的简要复盘，清晰概括了完成、放弃以及顺延跟进情况，不是敷衍的一句话确认。",
    )
      .score(10)
      .label("日终与近 7 天复盘内容充实准确");
  },
});
