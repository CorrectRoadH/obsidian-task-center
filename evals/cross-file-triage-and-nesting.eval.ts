import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, pattern } from "niceeval/expect";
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
    "大库跨文件收拢与嵌套：从三处分散笔记中找出未排期 #mobile 顶层任务并跨文件嵌套（排除已排期、归档终态与代码块示例）、精准移除父级标签并生成持久 UID",
  tags: ["nesting", "cross-file", "tags", "uid", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15，帮我把移动端 2.0 相关的任务整理干净：",
        "",
        "1. 把整个库里散落在别处、**还没排期**且仍活跃的 `#mobile` 顶层任务，统一收拢成「移动端 2.0 改版」下面的子任务（保留它们原来的子任务和估时；已排期的和历史归档里的不要动；会议纪要里的非任务正文千万别删）。",
        "2. 从「移动端 2.0 改版」上移除宽泛的 `#work` 标签，但保留 `#work/mobile` 标签。",
        "3. 给「移动端 2.0 改版」分配一个持久稳定的任务编号，并在回复里告诉我，后续要在外部系统里引用。",
        "4. 在「移动端 2.0 改版」下面新建两个子任务：",
        "   - 「编写移动端交互验收清单」，估时 45 分钟",
        "   - 「提交 TestFlight 内测包」，截止日期 2026-05-25",
        "5. 顺便在今天的日记里记一条个人待办「预约体检」，打上 `#personal` 标签。",
      ].join("\n"),
    );

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    const meetingRaw = await t.sandbox.readText("Meetings/2026-05-15-Product-Mobile-Sync.md");
    const mobileRaw = await t.sandbox.readText("Projects/Mobile-2.0.md");

    t.note("task_center_commands", countTaskCenterCommands(audit));

    // 零误伤门禁：归档、知识库、读书、生活、模板等目录零改动
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Weekly", "Areas"])
      .gate()
      .label("归档与无关笔记目录零改动");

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
    t.check(turn.reply, expectedUid ? includes(expectedUid) : pattern(/uid:[a-zA-Z0-9_-]+/))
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
