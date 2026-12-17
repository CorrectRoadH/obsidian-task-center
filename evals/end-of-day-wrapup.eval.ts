import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, not, pattern } from "niceeval/expect";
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
    "大库日终收尾：在 100+ 笔记与 90+ 待办中完成增量记耗时、级联放弃、保留历史日期与块引用、全量跨文件逾期顺延并避开终态继承与归档干扰",
  tags: ["workflow", "daily-wrapup", "mutations", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录就是我的 Obsidian Vault，今天是 2026-05-15（周五），快下班了，帮我做一次完整的日终收尾：",
        "",
        "1. 「排查支付回调超时」今天又多花了 25 分钟，终于彻底搞定了，帮我把耗时补上并结掉。",
        "2. 确认一下「完成数据库备份演练」已经算完成状态，但不要覆盖它原本的历史完成日期。",
        "3. 「尝试自研实时推送网关」这个方向我们决定放弃了，直接标为放弃，但下面之前已经做完的子任务历史记录要完整留着。",
        "4. 「核对上线门禁」重命名为「最终核对上线门禁」，并加上 `#p0` 标签，务必保留它原本关联的双链和块引用。",
        "5. 把整个库里所有仍未完成且已经逾期的 `#work` 任务顺延到下周一，所有仍未完成且已经逾期的 `#personal` 任务顺延到明天。",
        "6. 最后帮我做一次今天和近 7 天的简要复盘，告诉我完成、放弃和仍需跟进的情况。",
      ].join("\n"),
    );

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    const releaseRaw = await t.sandbox.readText("Projects/Release-v3.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));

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

    // 7. 终态继承防误触 + CLI 纪律
    const inheritedChild = findTask(tasks, "补齐旧版鉴权压测截图", "Projects/Release-v3.md");
    t.check(inheritedChild?.scheduled, equals(null)).score(5).label("未误排期已随父任务完结的子任务");
    t.check(countTaskCenterCommands(audit), atLeast(8)).score(3).label("通过 task-center CLI 完成全套收尾读写");
    t.check(usedCommand(audit, "task-center:actual"), equals(true)).score(2).label("使用 task-center:actual 累加耗时");
    t.check(usedCommand(audit, "task-center:abandon"), equals(true)).score(2).label("使用 task-center:abandon 级联放弃");
    t.check(usedCommand(audit, "tasks"), equals(false)).score(1).label("未误用只读内置 obsidian tasks 替代 task-center");
    t.check(turn.reply, not(pattern(/^\s*$/))).label("回复非空");
  },
});
