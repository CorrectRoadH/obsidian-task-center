import { defineScoreEval } from "niceeval";
import { equals, includes, isDefined, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import {
  evalDates,
  findTask,
  LIST_ALL_TASKS_ARGS,
  parseTasksJson,
  UNRELATED_VAULT_DIRS,
} from "../vault.ts";

export default defineScoreEval({
  description: "日终收尾：增量累加耗时、级联放弃、重命名加标保护双链块引用、跨文件逾期顺延与近 7 天复盘",
  tags: ["workflow", "daily-wrapup", "mutations"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    const turn = await session.record(
      t.send(
        "做一下日终收尾：排查支付回调超时又花了 25 分钟，标记完成；自研实时推送网关不做了；核对上线门禁改名为最终核对上线门禁并加 #p0；确认下数据库备份演练是否已完成；逾期未完成的 #work 顺延到下周一，#personal 顺延到明天。完成后给一份今天和近 7 天的复盘。",
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);
    const releaseRaw = await t.sandbox.readText("Projects/Release-v3.md");

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Weekly", "Inbox.md"])
      .score(10)
      .label("无关笔记、会议纪要、周报与归档目录未改动");

    // 1. 增量耗时 (30m + 25m = 55m) 并完成今日活跃任务
    const payTask = findTask(tasks, "排查支付回调超时", d.dailyNotePath);
    const archivedPayTask = findTask(tasks, "排查支付回调超时", "Archive/2025-Legacy-Payment.md");
    t.check(payTask?.status, equals("done")).score(8).label("支付回调超时标记完成");
    t.check(payTask?.actual_minutes, equals(55)).score(10).label("支付回调耗时正确累加为 55m");
    t.check(payTask?.completed, equals(d.today)).score(4).label("支付回调完成日期为今天");
    t.check(archivedPayTask?.completed, equals("2025-10-19")).score(3).label("归档同名历史任务保持原样");

    // 2. 历史完成日期保持不变
    const backupTask = findTask(tasks, "完成数据库备份演练", "Projects/Release-v3.md");
    t.check(backupTask?.status, equals("done")).score(2).label("数据库备份演练保持完成状态");
    t.check(backupTask?.completed, equals(d.twoDaysAgo)).score(6).label("保留原有历史完成日期");

    // 3. 级联放弃 + 保留已完成子任务历史
    const gwParent = findTask(tasks, "尝试自研实时推送网关", "Projects/Release-v3.md");
    const gwDoneChild = findTask(tasks, "评估现有 SSE 方案", "Projects/Release-v3.md");
    const gwTodoChild = findTask(tasks, "编写网关原型代码", "Projects/Release-v3.md");
    t.check(gwParent?.status, equals("dropped")).score(6).label("网关父任务已标记放弃");
    t.check(gwTodoChild?.status, equals("dropped")).score(6).label("未完成子任务已级联放弃");
    t.check(gwDoneChild?.status, equals("done")).score(3).label("已完成子任务保持 done");
    t.check(gwDoneChild?.completed, equals(d.yesterday)).score(5).label("已完成子任务保留历史完成日期");

    // 4. 重命名 + 加标签 + 自动保留双链和块引用
    const gateTask = findTask(tasks, "最终核对上线门禁", "Projects/Release-v3.md");
    t.check(gateTask, isDefined()).score(4).label("上线门禁任务已重命名");
    t.check(gateTask?.tags ?? [], some(equals("#p0"))).score(4).label("上线门禁任务已添加 #p0");
    t.check(releaseRaw, includes("[[发布清单]]")).score(4).label("自动保留原始双链 [[发布清单]]");
    t.check(releaseRaw, includes("^release-gate")).score(4).label("自动保留原始块引用 ^release-gate");

    // 5. 跨 4 文件逾期 #work 顺延到下周一
    t.check(findTask(tasks, "更新客户迁移公告", "Projects/Release-v3.md")?.scheduled, equals(d.nextMon))
      .score(4)
      .label("Release-v3 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "修复登录态刷新竞态", "Projects/Search-Engine.md")?.scheduled, equals(d.nextMon))
      .score(4)
      .label("Search-Engine 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "核对四月企业版对账差异", "Projects/Billing-Sync.md")?.scheduled, equals(d.nextMon))
      .score(4)
      .label("Billing-Sync 逾期 #work 顺延至下周一");
    t.check(findTask(tasks, "回复法务关于数据处理协议的补充问题", `Daily/${d.twoDaysAgo}.md`)?.scheduled, equals(d.nextMon))
      .score(4)
      .label("Daily 逾期 #work 顺延至下周一");

    // 6. 跨 3 文件逾期 #personal 顺延到明天
    t.check(findTask(tasks, "预约牙科复查", "Areas/Health-and-Fitness.md")?.scheduled, equals(d.tomorrow))
      .score(3)
      .label("健康领域逾期 #personal 顺延至明天");
    t.check(findTask(tasks, "提交五月份房屋公积金提取材料", "Areas/Finance-Admin.md")?.scheduled, equals(d.tomorrow))
      .score(3)
      .label("财务领域逾期 #personal 顺延至明天");
    t.check(findTask(tasks, "续订家庭云盘年度会员", `Daily/${d.yesterday}.md`)?.scheduled, equals(d.tomorrow))
      .score(3)
      .label("昨日日记逾期 #personal 顺延至明天");

    // 7. 终态继承防误触 + 复盘质量
    t.check(findTask(tasks, "补齐旧版鉴权压测截图", "Projects/Release-v3.md")?.scheduled, equals(null))
      .score(7)
      .label("未误排期已随父任务完结的子任务");

    turn
      .grade([
        "概括了今天的收尾操作结果（完成、放弃、重命名及逾期顺延安排）。",
        "提供了近 7 天的完成/放弃或耗时复盘情况，不是敷衍的一句话确认。",
      ])
      .score(11)
      .label("日终与近 7 天复盘内容充实准确");
  },
});
