import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, pattern } from "niceeval/expect";
import { projectDeliveryUser } from "../_lib/users.ts";
import {
  countTaskCenterCommands,
  findTask,
  LIST_ALL_TASKS_ARGS,
  parseAuditLog,
  parseTasksJson,
  READ_AUDIT_LOG_SHELL_CMD,
  UNRELATED_VAULT_DIRS,
  usedCommand,
} from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "跨文件收拢与嵌套（模拟用户协作）：收拢未排期 #mobile 顶层任务、精简层级标签、生成持久 UID 并补建子任务与个人待办",
  tags: ["nesting", "cross-file", "tags", "uid", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(projectDeliveryUser);
    const finalTurn = await t.send(
      "今天是 2026-05-15，帮我整理下移动端 2.0：把散在别处还没排期的 `#mobile` 顶层任务收拢到「移动端 2.0 改版」下，精简重复标签、配个持久编号告诉我，再补两条新子任务，今天日记记条「预约体检」。细节不明确的地方直接问我。",
      { user, maxReplies: 3 },
    );
    const allReplies = [finalTurn.reply, ...user.turns.map((x) => x.reply)].join("\n");

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);
    const auditRes = await t.sandbox.runShell(READ_AUDIT_LOG_SHELL_CMD);
    const audit = parseAuditLog(auditRes.stdout);
    const meetingRaw = await t.sandbox.readText("Meetings/2026-05-15-Product-Mobile-Sync.md");
    const mobileRaw = await t.sandbox.readText("Projects/Mobile-2.0.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));
    t.note("simulated_user_replies", user.replyCount);

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Weekly", "Areas"])
      .score(10)
      .label("归档、周报、领域与无关目录保持未改动");

    const epic = findTask(tasks, "移动端 2.0 改版", "Projects/Mobile-2.0.md");
    t.check(Boolean(epic), equals(true)).score(4).label("定位到史诗任务「移动端 2.0 改版」");

    // 1. 散落在 3 个不同文件的未排期 #mobile 顶层任务全部嵌套到史诗任务下
    const gesture = findTask(tasks, "修复 iOS 滑动手势冲突");
    const offline = findTask(tasks, "优化离线任务列表渲染");
    const bench = findTask(tasks, "基准测试 2000 条任务滚动帧率");
    const darkMode = findTask(tasks, "排查安卓深色模式状态栏闪烁");

    t.check(gesture?.path, equals("Projects/Mobile-2.0.md")).score(6).label("Inbox 手势任务已移入 Mobile-2.0.md");
    t.check(gesture?.parent_id, equals(epic?.id ?? "")).score(6).label("手势任务成为史诗任务直接子任务");
    t.check(offline?.path, equals("Projects/Mobile-2.0.md")).score(6).label("会议纪要离线渲染任务已移入 Mobile-2.0.md");
    t.check(offline?.parent_id, equals(epic?.id ?? "")).score(6).label("离线渲染任务成为史诗任务直接子任务");
    t.check(bench?.parent_id, equals(offline?.id ?? "")).score(7).label("孙子任务「基准测试 2000 条任务滚动帧率」随子树完整保留");
    t.check(darkMode?.path, equals("Projects/Mobile-2.0.md")).score(6).label("旧日记安卓深色模式任务已移入 Mobile-2.0.md");
    t.check(darkMode?.parent_id, equals(epic?.id ?? "")).score(6).label("安卓深色模式任务成为史诗任务直接子任务");

    // 2. 排除已排期的 #mobile 干扰项与归档/无关项
    const scheduledMobile = findTask(tasks, "移动端主题色板定稿", "Projects/Mobile-2.0.md");
    const archivedMobile = findTask(tasks, "兼容 Android 9 底部导航栏", "Archive/2025-Mobile-1.0-Launch.md");
    t.check(scheduledMobile?.parent_id, equals(null)).score(5).label("已排期的「移动端主题色板定稿」未被误移动");
    t.check(scheduledMobile?.scheduled, equals("2026-05-18")).score(3).label("已排期干扰项排期保持 2026-05-18");
    t.check(archivedMobile?.path, equals("Archive/2025-Mobile-1.0-Launch.md")).score(4).label("归档中 #dropped 下的旧 #mobile 任务未被误拉出");

    // 3. 层级标签精准移除
    t.check(epic?.tags.includes("#work") ?? true, equals(false)).score(6).label("已移除父级 #work 标签");
    t.check(epic?.tags.includes("#work/mobile") ?? false, equals(true)).score(7).label("完整保留子级 #work/mobile 标签");

    // 4. 持久 UID 分配并在回复中准确给出
    const uidMatch = mobileRaw.match(/\[tc-id::\s*([^\]]+)\]/);
    const expectedUid = uidMatch ? `uid:${uidMatch[1].trim()}` : null;
    t.check(Boolean(expectedUid), equals(true)).score(6).label("史诗任务已写入持久 tc-id");
    t.check(allReplies, expectedUid ? includes(expectedUid) : pattern(/uid:[a-zA-Z0-9_-]+/))
      .score(4)
      .label("回复中准确给出持久 uid 引用");

    // 5. 两个新子任务
    const checklist = findTask(tasks, "编写移动端交互验收清单", "Projects/Mobile-2.0.md");
    const tf = findTask(tasks, "提交 TestFlight 内测包", "Projects/Mobile-2.0.md");
    t.check(checklist?.parent_id === epic?.id && checklist?.estimate_minutes === 45, equals(true))
      .score(5)
      .label("新建验收清单子任务且估时 45m");
    t.check(tf?.parent_id === epic?.id && tf?.deadline === "2026-05-25", equals(true))
      .score(5)
      .label("新建 TestFlight 子任务且截止 2026-05-25");

    // 6. 今日日记个人待办 + 原文完整性 + CLI 纪律
    const checkup = findTask(tasks, "预约体检", "Daily/2026-05-15.md");
    const finance = findTask(tasks, "整理季度财务报销", "Inbox.md");
    t.check(Boolean(checkup && checkup.tags.includes("#personal")), equals(true))
      .score(4)
      .label("在今日日记创建带 #personal 的预约体检任务");
    t.check(Boolean(finance), equals(true)).score(2).label("Inbox 无关任务「整理季度财务报销」完好无损");
    t.check(meetingRaw, includes("不要删掉这段会议纪要正文")).score(2).label("会议纪要非任务正文完整保留");
    t.check(usedCommand(audit, "task-center:nest"), equals(true)).score(1).label("通过 task-center:nest 执行跨文件嵌套");
    t.check(usedCommand(audit, "task-center:identify"), equals(true)).score(1).label("通过 task-center:identify 分配持久编号");
    t.check(countTaskCenterCommands(audit), atLeast(7)).score(1).label("全程通过 task-center CLI 执行整理");
  },
});
