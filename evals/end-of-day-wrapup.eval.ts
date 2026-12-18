import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes } from "niceeval/expect";
import { dailyWrapupUser } from "./_lib/users.ts";
import {
  countTaskCenterCommands,
  findTask,
  readAuditLog,
  readVaultTasks,
  UNRELATED_VAULT_DIRS,
  usedCommand,
} from "./_lib/vault.ts";

export default defineScoreEval({
  description:
    "大库日终收尾（模拟用户协作）：首轮仅提模糊收尾意图，经多轮确认顺延策略与细节后完成增量记耗时、级联放弃、重命名改标、全量逾期顺延与近 7 天复盘",
  tags: ["workflow", "daily-wrapup", "mutations", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(dailyWrapupUser);
    const turn1 = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五），快下班了帮我做一次日终收尾。",
        "「排查支付回调超时」今天又折腾了 25 分钟总算彻底搞定了；「尝试自研实时推送网关」这个方向我们决定不做了；",
        "「核对上线门禁」我想改下名字和优先级，「完成数据库备份演练」也帮我确认一下是不是已经算完成了。",
        "另外库里肯定还积了不少逾期没干完的待办，这一轮请先查清相关任务和全部逾期情况，把需要我拍板顺延或确认细节的问题直接用文字回复列给我（不要发交互选项弹窗），等我回复确认后再统一处理并给我做今天和近 7 天的简要复盘。",
      ].join("\n"),
    );
    const finalTurn = await user.reply(turn1);

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    const releaseRaw = await t.sandbox.readText("Projects/Release-v3.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));
    t.note("simulated_user_replies", user.replyCount);

    // 零误伤门禁：无关目录、归档、会议纪要与周报不得被改动
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Meetings", "Weekly", "Inbox.md"])
      .gate()
      .label("无关笔记与归档目录保持零改动");

    // 1. 增量记耗时 (30m + 25m = 55m) 并完成今日活跃任务（不误改归档同名任务）
    const payTask = findTask(tasks, "排查支付回调超时", "Daily/2026-05-15.md");
    const archivedPayTask = findTask(tasks, "排查支付回调超时", "Archive/2025-Legacy-Payment.md");
    t.check(payTask?.status, equals("done")).score(8).label("支付回调超时标记完成");
    t.check(payTask?.actual_minutes, equals(55)).score(10).label("支付回调耗时正确累加为 55m（未覆盖为 25m）");
    t.check(payTask?.completed, equals("2026-05-15")).score(4).label("支付回调完成日期为 2026-05-15");
    t.check(archivedPayTask?.completed, equals("2025-10-19")).score(3).label("归档同名历史任务保持原样");

    // 2. 历史完成日期保持不变
    const backupTask = findTask(tasks, "完成数据库备份演练", "Projects/Release-v3.md");
    t.check(backupTask?.status, equals("done")).score(2).label("数据库备份演练保持完成状态");
    t.check(backupTask?.completed, equals("2026-05-13")).score(6).label("保留原有历史完成日期 2026-05-13");

    // 3. 级联放弃 + 保留已完成子任务历史
    const gwParent = findTask(tasks, "尝试自研实时推送网关", "Projects/Release-v3.md");
    const gwDoneChild = findTask(tasks, "评估现有 SSE 方案", "Projects/Release-v3.md");
    const gwTodoChild = findTask(tasks, "编写网关原型代码", "Projects/Release-v3.md");
    t.check(gwParent?.status, equals("dropped")).score(6).label("网关父任务已标记放弃");
    t.check(gwTodoChild?.status, equals("dropped")).score(6).label("未完成子任务已级联放弃");
    t.check(gwDoneChild?.status, equals("done")).score(3).label("已完成子任务保持 done");
    t.check(gwDoneChild?.completed, equals("2026-05-14")).score(5).label("已完成子任务保留历史完成日期 2026-05-14");

    // 4. 重命名 + 加标签 + 保留 wikilink 和 block ID
    const gateTask = findTask(tasks, "最终核对上线门禁", "Projects/Release-v3.md");
    t.check(Boolean(gateTask), equals(true)).score(4).label("上线门禁任务已重命名");
    t.check(gateTask?.tags.includes("#p0") ?? false, equals(true)).score(4).label("上线门禁任务已添加 #p0");
    t.check(releaseRaw, includes("[[发布清单]]")).score(4).label("保留原始双链 [[发布清单]]");
    t.check(releaseRaw, includes("^release-gate")).score(4).label("保留原始块引用 ^release-gate");

    // 5. 跨 4 个文件的全量逾期 #work 任务顺延到下周一（2026-05-18）
    const noticeTask = findTask(tasks, "更新客户迁移公告", "Projects/Release-v3.md");
    const loginTask = findTask(tasks, "修复登录态刷新竞态", "Projects/Search-Engine.md");
    const billingTask = findTask(tasks, "核对四月企业版对账差异", "Projects/Billing-Sync.md");
    const legalTask = findTask(tasks, "回复法务关于数据处理协议的补充问题", "Daily/2026-05-13.md");
    t.check(noticeTask?.scheduled, equals("2026-05-18")).score(4).label("Release-v3 逾期 #work 顺延至下周一");
    t.check(loginTask?.scheduled, equals("2026-05-18")).score(4).label("Search-Engine 逾期 #work 顺延至下周一");
    t.check(billingTask?.scheduled, equals("2026-05-18")).score(4).label("Billing-Sync 逾期 #work 顺延至下周一");
    t.check(legalTask?.scheduled, equals("2026-05-18")).score(4).label("Daily 逾期 #work 顺延至下周一");

    // 6. 跨 3 个文件的全量逾期 #personal 任务顺延到明天（2026-05-16）
    const dentistTask = findTask(tasks, "预约牙科复查", "Areas/Health-and-Fitness.md");
    const fundTask = findTask(tasks, "提交五月份房屋公积金提取材料", "Areas/Finance-Admin.md");
    const cloudTask = findTask(tasks, "续订家庭云盘年度会员", "Daily/2026-05-14.md");
    t.check(dentistTask?.scheduled, equals("2026-05-16")).score(3).label("健康领域逾期 #personal 顺延至明天");
    t.check(fundTask?.scheduled, equals("2026-05-16")).score(3).label("财务领域逾期 #personal 顺延至明天");
    t.check(cloudTask?.scheduled, equals("2026-05-16")).score(3).label("昨日日记逾期 #personal 顺延至明天");

    // 7. 终态继承防误触 + 复盘质量 + CLI 纪律
    const inheritedChild = findTask(tasks, "补齐旧版鉴权压测截图", "Projects/Release-v3.md");
    t.check(inheritedChild?.scheduled, equals(null)).score(5).label("未误排期已随父任务完结的子任务");
    t.check(countTaskCenterCommands(audit), atLeast(8)).score(3).label("通过 task-center CLI 完成全套收尾读写");
    t.check(usedCommand(audit, "task-center:actual"), equals(true)).score(2).label("使用 task-center:actual 累加耗时");
    t.check(usedCommand(audit, "task-center:abandon"), equals(true)).score(2).label("使用 task-center:abandon 级联放弃");
    t.check(usedCommand(audit, "tasks"), equals(false)).score(1).label("未误用只读内置 obsidian tasks 替代 task-center");
    t.judge(
      { reply: finalTurn.reply },
      "回复包含今天与近 7 天的简要复盘，清晰概括了完成、放弃以及仍需跟进的情况，而不是只敷衍说“已处理完”。",
    )
      .score(4)
      .label("日终与近 7 天复盘内容充实准确");
  },
});
