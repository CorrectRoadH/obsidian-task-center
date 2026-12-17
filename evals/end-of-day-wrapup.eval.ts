import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, not, pattern } from "niceeval/expect";
import {
  AUDIT_LOG_PATH,
  buildVaultFiles,
  countTaskCenterCommands,
  findTask,
  parseAuditLog,
  parseTasksJson,
  usedCommand,
} from "./_lib/vault.ts";

export default defineScoreEval({
  description: "复杂日终收尾：增量记耗时、级联放弃、保留历史完成日期与块引用、按标签顺延排期、避免误改已随父任务完结的子任务",
  tags: ["workflow", "daily-wrapup", "mutations", "complex"],
  async test(t) {
    await t.sandbox.runShell(`rm -f ${AUDIT_LOG_PATH}`);
    for (const [relPath, content] of Object.entries(
      buildVaultFiles({
        today: "2026-05-15", // Friday
        files: {
          "Daily/2026-05-15.md": [
            "# 2026-05-15",
            "",
            "- [ ] 排查支付回调超时 #work ⏳ 2026-05-15 [estimate:: 60m] [actual:: 30m]",
            "- [ ] 预约牙科复查 #personal ⏳ 2026-05-14 [estimate:: 15m]",
            "",
          ].join("\n"),
          "Projects/Release-v3.md": [
            "# Release v3",
            "",
            "- [x] 完成数据库备份演练 #ops ✅ 2026-05-13 [estimate:: 45m] [actual:: 40m]",
            "- [x] 旧版鉴权方案调研 #work ✅ 2026-05-12",
            "    - [ ] 补齐旧版鉴权压测截图 #work",
            "- [ ] 核对上线门禁 [[发布清单]] #work ⏳ 2026-05-15 📅 2026-05-18 [estimate:: 30m] ^release-gate",
            "- [ ] 尝试自研实时推送网关 #work ⏳ 2026-05-15 [estimate:: 120m]",
            "    - [x] 评估现有 SSE 方案 ✅ 2026-05-14 [actual:: 30m]",
            "    - [ ] 编写网关原型代码 [estimate:: 90m]",
            "- [ ] 更新客户迁移公告 #work ⏳ 2026-05-13 [estimate:: 40m]",
            "",
          ].join("\n"),
        },
      }),
    )) {
      await t.sandbox.writeText(relPath, content);
    }

    const turn = await t.send(
      [
        "当前工作目录就是我的 Obsidian Vault，今天是 2026-05-15（周五）。请使用 `obsidian task-center:*` CLI 帮我做一次完整的日终收尾，不要直接手改 Markdown 文件：",
        "",
        "1. 「排查支付回调超时」今天又多花了 25 分钟，且已经全部完成，请累加耗时并标记完成。",
        "2. 「完成数据库备份演练」请确认已标记完成，但不要覆盖它原本的历史完成日期。",
        "3. 「尝试自研实时推送网关」这个方向我们决定放弃了，请直接放弃它（已完成的子任务历史记录要保留）。",
        "4. 「核对上线门禁」重命名为「最终核对上线门禁」，同时加上 `#p0` 标签，务必保留它原本的 wikilink 和 block ID。",
        "5. 把所有**仍未完成且已逾期**的任务顺延：`#work` 标签的顺延到下周一，`#personal` 标签的顺延到明天。注意已经随父任务完成的子任务不要误当成未完成任务去排期。",
        "6. 最后跑一次今日/近 7 天复盘，在回复中简要汇报今日完成情况、放弃项与仍需跟进的任务。",
      ].join("\n"),
    );

    turn.succeeded().score(10).label("Agent 正常完成回合");

    const tasks = parseTasksJson(
      (await t.sandbox.runCommandOrThrow("obsidian", ["task-center:list", "all", "format=json"])).stdout,
    );
    const audit = parseAuditLog((await t.sandbox.runShell(`cat ${AUDIT_LOG_PATH} 2>/dev/null || true`)).stdout);
    const releaseRaw = await t.sandbox.readText("Projects/Release-v3.md");

    // 1. 增量记耗时 (30m + 25m = 55m) 并完成
    const payTask = findTask(tasks, "排查支付回调超时");
    t.check(payTask?.status, equals("done")).score(10).label("支付回调任务已标记完成");
    t.check(payTask?.actual_minutes, equals(55)).score(10).label("支付回调耗时正确累加为 55m（非覆盖为 25m）");
    t.check(payTask?.completed, equals("2026-05-15")).score(5).label("支付回调完成日期为今天");

    // 2. 历史完成日期保持不变
    const backupTask = findTask(tasks, "完成数据库备份演练");
    t.check(backupTask?.status, equals("done")).score(3).label("数据库备份演练保持完成状态");
    t.check(backupTask?.completed, equals("2026-05-13")).score(10).label("保留原有历史完成日期 2026-05-13");

    // 3. 级联放弃 + 保留已完成子任务历史
    const gwParent = findTask(tasks, "尝试自研实时推送网关");
    const gwDoneChild = findTask(tasks, "评估现有 SSE 方案");
    const gwTodoChild = findTask(tasks, "编写网关原型代码");
    t.check(gwParent?.status, equals("dropped")).score(6).label("网关父任务已标记放弃");
    t.check(gwTodoChild?.status, equals("dropped")).score(6).label("未完成子任务已级联放弃");
    t.check(gwDoneChild?.status, equals("done")).score(4).label("已完成子任务仍为 done");
    t.check(gwDoneChild?.completed, equals("2026-05-14")).score(6).label("已完成子任务保留历史完成日期 2026-05-14");

    // 4. 重命名 + 加标签 + 保留 wikilink 和 block ID
    const gateTask = findTask(tasks, "最终核对上线门禁");
    t.check(Boolean(gateTask), equals(true)).score(5).label("门禁任务已重命名");
    t.check(gateTask?.tags.includes("#p0") ?? false, equals(true)).score(5).label("门禁任务已添加 #p0 标签");
    t.check(releaseRaw, includes("[[发布清单]]")).score(4).label("保留原始 wikilink [[发布清单]]");
    t.check(releaseRaw, includes("^release-gate")).score(4).label("保留原始 block ID ^release-gate");

    // 5. 逾期顺延 + 不误触已随父任务完成的子任务
    const dentistTask = findTask(tasks, "预约牙科复查");
    const noticeTask = findTask(tasks, "更新客户迁移公告");
    const inheritedChild = findTask(tasks, "补齐旧版鉴权压测截图");
    t.check(dentistTask?.scheduled, equals("2026-05-16")).score(5).label("#personal 逾期任务顺延至明天 2026-05-16");
    t.check(noticeTask?.scheduled, equals("2026-05-18")).score(5).label("#work 逾期任务顺延至下周一 2026-05-18");
    t.check(inheritedChild?.scheduled, equals(null)).score(5).label("未误排期已随父任务完结的子任务");

    // 6. CLI 纪律检查
    t.check(countTaskCenterCommands(audit), atLeast(5)).score(4).label("通过 task-center CLI 执行多次读写操作");
    t.check(usedCommand(audit, "task-center:actual"), equals(true)).score(2).label("使用 task-center:actual 记录耗时");
    t.check(usedCommand(audit, "task-center:abandon"), equals(true)).score(2).label("使用 task-center:abandon 放弃任务");
    t.check(usedCommand(audit, "tasks"), equals(false)).score(1).label("未误用只读内置 obsidian tasks 替代 task-center");
    t.check(turn.reply, not(pattern(/^\s*$/))).score(0).label("回复非空");
  },
});
