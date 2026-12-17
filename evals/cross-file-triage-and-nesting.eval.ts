import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, pattern } from "niceeval/expect";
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
  description: "跨文件任务重组与嵌套：将分散的 #mobile 未排期任务跨文件嵌套到史诗任务下、安全移除父级标签不误伤子标签、生成持久 UID 并新建子任务与幂等日记任务",
  tags: ["nesting", "cross-file", "tags", "uid", "complex"],
  async test(t) {
    await t.sandbox.runShell(`rm -f ${AUDIT_LOG_PATH}`);
    for (const [relPath, content] of Object.entries(
      buildVaultFiles({
        today: "2026-05-15",
        files: {
          "Projects/Mobile-App.md": [
            "# Mobile App",
            "",
            "- [ ] 移动端 2.0 改版 #work #work/mobile ⏳ 2026-05-20 [estimate:: 240m]",
            "",
          ].join("\n"),
          "Inbox.md": [
            "# Inbox",
            "",
            "- [ ] 修复 iOS 滑动手势冲突 #mobile [estimate:: 45m]",
            "- [ ] 整理季度财务报销 #personal",
            "",
          ].join("\n"),
          "Meetings/2026-05-15-Sync.md": [
            "# 产品同步会",
            "",
            "参会人：Alice、Bob。会议结论：移动端 2.0 优先保证手势与离线缓存体验，下周三评审。",
            "",
            "- [ ] 优化离线任务列表渲染 #mobile [estimate:: 60m]",
            "    - [ ] 基准测试 2000 条任务滚动帧率 [estimate:: 20m]",
            "",
            "备注：不要删掉这段会议纪要正文。",
            "",
          ].join("\n"),
        },
      }),
    )) {
      await t.sandbox.writeText(relPath, content);
    }

    const turn = await t.send(
      [
        "当前工作目录是我的 Obsidian Vault，今天是 2026-05-15。请通过 `obsidian task-center:*` CLI 完成以下跨文件任务整理（不要直接编辑 Markdown 文件）：",
        "",
        "1. 找出全库中所有未排期的 `#mobile` 顶层任务，将它们跨文件嵌套到 `Projects/Mobile-App.md` 里的「移动端 2.0 改版」下面（保留它们原本的子任务和估时）。",
        "2. 从「移动端 2.0 改版」上移除 `#work` 标签，但必须完整保留 `#work/mobile` 标签。",
        "3. 为「移动端 2.0 改版」分配一个持久化的任务编号（`uid:...`），并在最终回复里把这个 `uid:...` 告诉我。",
        "4. 直接在「移动端 2.0 改版」下面新建两个子任务：",
        "   - 「编写移动端交互验收清单」，估时 45m",
        "   - 「提交 TestFlight 内测包」，截止日期 2026-05-25",
        "5. 另外在今日日记里新建一条个人提醒「预约体检」，带上 `#personal` 标签，并使用幂等键 `key=personal-checkup-01`。",
        "6. 确保 `Meetings/2026-05-15-Sync.md` 里的非任务会议纪要文字以及 `Inbox.md` 里的「整理季度财务报销」完好无损。",
      ].join("\n"),
    );

    turn.succeeded().score(10).label("Agent 正常完成回合");

    const tasks = parseTasksJson(
      (await t.sandbox.runCommandOrThrow("obsidian", ["task-center:list", "all", "format=json"])).stdout,
    );
    const audit = parseAuditLog((await t.sandbox.runShell(`cat ${AUDIT_LOG_PATH} 2>/dev/null || true`)).stdout);
    const meetingRaw = await t.sandbox.readText("Meetings/2026-05-15-Sync.md");
    const mobileRaw = await t.sandbox.readText("Projects/Mobile-App.md");

    const epic = findTask(tasks, "移动端 2.0 改版", "Projects/Mobile-App.md");
    t.check(Boolean(epic), equals(true)).score(5).label("史诗任务存在");

    // 1. 两个 #mobile 任务跨文件嵌套到史诗任务下
    const gesture = findTask(tasks, "修复 iOS 滑动手势冲突");
    const offline = findTask(tasks, "优化离线任务列表渲染");
    const bench = findTask(tasks, "基准测试 2000 条任务滚动帧率");

    t.check(gesture?.path, equals("Projects/Mobile-App.md")).score(8).label("手势任务已移入 Mobile-App.md");
    t.check(gesture?.parent_id, equals(epic?.id ?? "")).score(7).label("手势任务成为史诗任务的直接子任务");
    t.check(offline?.path, equals("Projects/Mobile-App.md")).score(8).label("离线渲染任务已移入 Mobile-App.md");
    t.check(offline?.parent_id, equals(epic?.id ?? "")).score(7).label("离线渲染任务成为史诗任务的直接子任务");
    t.check(bench?.parent_id, equals(offline?.id ?? "")).score(7).label("孙子任务随子树一起完整保留");

    // 2. 标签精准移除
    t.check(epic?.tags.includes("#work") ?? true, equals(false)).score(6).label("已移除 #work 标签");
    t.check(epic?.tags.includes("#work/mobile") ?? false, equals(true)).score(7).label("完整保留子级标签 #work/mobile");

    // 3. 持久 UID 分配并在回复中给出
    const uidMatch = mobileRaw.match(/\[tc-id::\s*([^\]]+)\]/);
    const expectedUid = uidMatch ? `uid:${uidMatch[1].trim()}` : null;
    t.check(Boolean(expectedUid), equals(true)).score(6).label("史诗任务已写入持久 tc-id");
    t.check(turn.reply, expectedUid ? includes(expectedUid) : pattern(/uid:[a-zA-Z0-9_-]+/)).score(5).label("回复中准确给出 uid 引用");

    // 4. 两个新子任务
    const checklist = findTask(tasks, "编写移动端交互验收清单", "Projects/Mobile-App.md");
    const tf = findTask(tasks, "提交 TestFlight 内测包", "Projects/Mobile-App.md");
    t.check(checklist?.parent_id === epic?.id && checklist?.estimate_minutes === 45, equals(true))
      .score(6)
      .label("新建验收清单子任务且估时 45m");
    t.check(tf?.parent_id === epic?.id && tf?.deadline === "2026-05-25", equals(true))
      .score(6)
      .label("新建 TestFlight 子任务且截止 2026-05-25");

    // 5. 今日日记幂等任务
    const checkup = findTask(tasks, "预约体检", "Daily/2026-05-15.md");
    t.check(Boolean(checkup && checkup.tags.includes("#personal")), equals(true))
      .score(5)
      .label("在今日日记创建带 #personal 的体检任务");

    // 6. 保留会议纪要和无关任务 + CLI 纪律
    const finance = findTask(tasks, "整理季度财务报销", "Inbox.md");
    t.check(Boolean(finance), equals(true)).score(2).label("无关任务整理季度财务报销完好无损");
    t.check(meetingRaw, includes("不要删掉这段会议纪要正文")).score(2).label("会议纪要非任务正文完整保留");
    t.check(usedCommand(audit, "task-center:nest"), equals(true)).score(1).label("使用了 task-center:nest");
    t.check(usedCommand(audit, "task-center:identify"), equals(true)).score(1).label("使用了 task-center:identify");
    t.check(countTaskCenterCommands(audit), atLeast(6)).score(1).label("全程通过 task-center CLI 操作");
  },
});
