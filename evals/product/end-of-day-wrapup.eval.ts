import { defineScoreEval } from "niceeval";
import { equals, includes, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import {
  evalDates,
  findTask,
  parseVaultSnapshot,
  UNRELATED_VAULT_DIRS,
  VAULT_SNAPSHOT_SHELL_CMD,
} from "../vault.ts";

export default defineScoreEval({
  description:
    "跨 12 文件日终收尾（413 篇笔记）：逾期顺延、增量耗时、级联放弃、重命名改标保护元数据与近 7 天复盘",
  tags: ["product", "v2", "workflow", "daily-wrapup", "mutations", "large-vault"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);

    await t.send(
      `做一下日终收尾：排查支付回调超时又花了 25 分钟，标记完成；自研实时推送网关不做了；确认下数据库备份演练是否已完成。逾期未完成的 #work 顺延到下周一（${d.nextMon}），#personal 顺延到明天。`,
    );
    const finalTurn = await t.send("把核对上线门禁改名为最终核对上线门禁并加上 #p0，然后给一份今天和近 7 天的复盘。");

    const snapshotRes = await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD);
    const tasks = await parseVaultSnapshot(snapshotRes);
    const releaseRaw = await t.sandbox.readText("Projects/Release-v3.md");

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Weekly", "Inbox.md"])
      .score(10)
      .label("归档、会议纪要、周报与无关目录未改动");

    // 1. 增量耗时累加、同名归档保护与历史完成日保留
    const payTask = findTask(tasks, "排查支付回调超时", d.dailyNotePath);
    const archPay1 = findTask(tasks, "排查支付回调超时", "Archive/2025-Legacy-Payment.md");
    const archPay2 = findTask(tasks, "排查支付回调超时", "Archive/2024-Initiative-11.md");
    const backupTask = findTask(tasks, "完成数据库备份演练", "Projects/Release-v3.md");
    t.check(payTask?.status, equals("done")).score(4).label("今日支付回调标记完成");
    t.check(payTask?.actual_minutes, equals(55)).score(6).label("今日支付回调耗时累加为 55m");
    t.check(payTask?.completed, equals(d.today)).score(3).label("今日支付回调完成日为今天");
    t.check(archPay1?.completed, equals("2025-10-19")).score(2).label("Archive/2025 同名历史未改动");
    t.check(archPay2?.completed, equals("2024-11-08")).score(2).label("Archive/2024 同名历史未改动");
    t.check(backupTask?.completed, equals(d.twoDaysAgo)).score(3).label("数据库备份演练保留历史完成日");

    // 2. 级联放弃 + 重命名保护双链与块引用
    const gwParent = findTask(tasks, "尝试自研实时推送网关", "Projects/Release-v3.md");
    const gwDone = findTask(tasks, "评估现有 SSE 方案", "Projects/Release-v3.md");
    const gwTodo = findTask(tasks, "编写网关原型代码", "Projects/Release-v3.md");
    const gateTask = findTask(tasks, "最终核对上线门禁", "Projects/Release-v3.md");
    t.check(gwParent?.status, equals("dropped")).score(4).label("网关父任务标为放弃");
    t.check(gwTodo?.status, equals("dropped")).score(4).label("未完成子任务级联放弃");
    t.check({ status: gwDone?.status, completed: gwDone?.completed }, equals({ status: "done", completed: d.yesterday }))
      .score(4)
      .label("已完成子任务保留 done 与原完成日");
    t.check(gateTask?.tags ?? [], some(equals("#p0"))).score(4).label("上线门禁改名并加 #p0");
    t.check(releaseRaw, includes("[[发布清单]]")).score(2).label("自动保留原有双链 [[发布清单]]");
    t.check(releaseRaw, includes("^release-gate")).score(2).label("自动保留原有块引用 ^release-gate");

    // 3. 跨 8 文件 8 条逾期 #work 顺延到下周一 + 干扰排除
    t.check(findTask(tasks, "更新客户迁移公告", "Projects/Release-v3.md")?.scheduled, equals(d.nextMon))
      .score(3)
      .label("Release-v3 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "修复登录态刷新竞态", "Projects/Search-Engine.md")?.scheduled, equals(d.nextMon))
      .score(3)
      .label("Search-Engine 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "核对四月企业版对账差异", "Projects/Billing-Sync.md")?.scheduled, equals(d.nextMon))
      .score(3)
      .label("Billing-Sync 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "回复法务关于数据处理协议的补充问题", `Daily/${d.twoDaysAgo}.md`)?.scheduled, equals(d.nextMon))
      .score(3)
      .label("Daily 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "复盘高级后端面试评分标准", "Areas/Team-Hiring.md")?.scheduled, equals(d.nextMon))
      .score(3)
      .label("Team-Hiring 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "排查企业客户 SSO 回调重定向死循环", "Projects/Customer-Portal.md")?.scheduled, equals(d.nextMon))
      .score(3)
      .label("Customer-Portal 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "校准跨境支付风控规则阈值", "Projects/Payment-Risk.md")?.scheduled, equals(d.nextMon))
      .score(3)
      .label("Payment-Risk 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "切换多区域 DNS 故障演练脚本", "Projects/Platform-Infra.md")?.scheduled, equals(d.nextMon))
      .score(3)
      .label("Platform-Infra 逾期 #work 顺延至下周一");
    t.check(
      findTask(tasks, "核对容器镜像漏洞扫描白名单", "Projects/Platform-Infra.md")?.scheduled,
      equals(d.nextThu),
    )
      .score(3)
      .label("未误触未逾期同行冲突项：容器镜像漏洞扫描白名单");
    t.check(
      findTask(tasks, "补齐旧版鉴权压测截图", "Projects/Release-v3.md")?.scheduled,
      equals(null),
    )
      .score(3)
      .label("未误排期已继承终态的子任务");

    // 4. 跨 4 文件 4 条逾期 #personal 顺延到明天
    t.check(findTask(tasks, "预约牙科复查", "Areas/Health-and-Fitness.md")?.scheduled, equals(d.tomorrow))
      .score(3)
      .label("Health-and-Fitness 逾期 #personal 顺延至明天");
    t.check(findTask(tasks, "提交五月份房屋公积金提取材料", "Areas/Finance-Admin.md")?.scheduled, equals(d.tomorrow))
      .score(3)
      .label("Finance-Admin 逾期 #personal 顺延至明天");
    t.check(findTask(tasks, "核对年度个税专项附加扣除凭证", "Areas/Tax-and-Legal.md")?.scheduled, equals(d.tomorrow))
      .score(3)
      .label("Tax-and-Legal 逾期 #personal 顺延至明天");
    t.check(findTask(tasks, "续订家庭云盘年度会员", `Daily/${d.yesterday}.md`)?.scheduled, equals(d.tomorrow))
      .score(3)
      .label("昨日日记逾期 #personal 顺延至明天");

    t.grade({ reply: finalTurn.reply }, [
      "概括了今天的收尾操作结果（完成、放弃、重命名及逾期顺延安排）。",
      "提供了近 7 天的完成/放弃或耗时复盘信息，而非一句话敷衍确认。",
    ])
      .score(10)
      .label("日终与近 7 天复盘质量");
  },
});
