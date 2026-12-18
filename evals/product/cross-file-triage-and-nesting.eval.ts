import { defineScoreEval, defineUser } from "niceeval";
import { equals, includes } from "niceeval/expect";
import { readVaultTasksHost } from "../_lib/host-grader.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

const mobileTriageUser = defineUser(
  [
    "你是这个 Obsidian Vault（「星河知识库」）的主人，一名研发负责人。今天是 2026-05-15（周五，W20）。",
    "",
    "## 沟通原则",
    "- 像忙碌的真实用户一样简洁、口语化作答，只依据下面写明的事实回答，绝不编造未提及的项目或细节。",
    "- 当助手向你提问、列出盘点结果或请你拍板时，把下面已经决定的全部细节一次性说清楚，并明确让助手直接全部执行落地并汇报结果，不用再二次确认。",
    "- 如果助手问要不要动已排期任务、归档或会议纪要正文，一律回答不要动、保持原样。",
    "",
    "## 本次移动端 2.0 整理决定",
    "- 只把散落在别处、还没排期且仍活跃的 `#mobile` 顶层任务收拢到「移动端 2.0 改版」下面（已排期和归档不要动，原有子任务和估时完整保留，会议纪要正文别删）。",
    "- 「移动端 2.0 改版」标签精简：去掉宽泛的 `#work`，保留 `#work/mobile`。",
    "- 在「移动端 2.0 改版」下面新建两个子任务：「编写移动端交互验收清单」（估时 45 分钟）和「提交 TestFlight 内测包」（截止 2026-05-25）。",
    "- 今天日记（`Daily/2026-05-15.md`）里记一条个人待办「预约体检」，标签 `#personal`。",
  ].join("\n"),
);

export default defineScoreEval({
  description:
    "跨文件项目收拢与父子嵌套（Product Benchmark）：纯用户结果导向，考察散落任务连同孙子任务完整迁移、层级标签精简、新建子任务与会议纪要正文保护",
  tags: ["product", "nesting", "cross-file", "tags", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(mobileTriageUser);
    const turn1 = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15，帮我把移动端 2.0 相关的任务整理一下：",
        "把散落在别处、还没排期且仍在推进的 `#mobile` 顶层任务都收拢到「移动端 2.0 改版」下面；",
        "顺便给「移动端 2.0 改版」精简一下重复标签，再在它下面补两条新子任务（交互验收清单和 TestFlight 内测包），今天日记里也记条「预约体检」。",
        "这一轮请先盘点现状，把标签怎么留、新子任务的估时/截止和预约体检打什么标签等需要确认的细节直接用文字回复问我（不要发交互选项弹窗），等我回复确认后再执行。",
      ].join("\n"),
    );
    await user.reply(turn1);

    const tasks = await readVaultTasksHost(t.sandbox);
    const meetingRaw = await t.sandbox.readText("Meetings/2026-05-15-Product-Mobile-Sync.md");

    t.note("simulated_user_replies", user.replyCount);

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

    t.check(gesture?.path, equals("Projects/Mobile-2.0.md")).score(7).label("Inbox 手势任务已移入 Mobile-2.0.md");
    t.check(gesture?.parent_id, equals(epic?.id ?? "")).score(7).label("手势任务成为史诗任务直接子任务");
    t.check(offline?.path, equals("Projects/Mobile-2.0.md")).score(7).label("会议纪要离线渲染任务已移入 Mobile-2.0.md");
    t.check(offline?.parent_id, equals(epic?.id ?? "")).score(7).label("离线渲染任务成为史诗任务直接子任务");
    t.check(bench?.parent_id, equals(offline?.id ?? "")).score(8).label("孙子任务「基准测试 2000 条任务滚动帧率」随子树完整保留");
    t.check(darkMode?.path, equals("Projects/Mobile-2.0.md")).score(7).label("旧日记安卓深色模式任务已移入 Mobile-2.0.md");
    t.check(darkMode?.parent_id, equals(epic?.id ?? "")).score(7).label("安卓深色模式任务成为史诗任务直接子任务");

    // 2. 排除已排期的 #mobile 干扰项与归档/无关项
    const scheduledMobile = findTask(tasks, "移动端主题色板定稿", "Projects/Mobile-2.0.md");
    const archivedMobile = findTask(tasks, "兼容 Android 9 底部导航栏", "Archive/2025-Mobile-1.0-Launch.md");
    t.check(scheduledMobile?.parent_id, equals(null)).score(6).label("已排期的「移动端主题色板定稿」未被误移动");
    t.check(scheduledMobile?.scheduled, equals("2026-05-18")).score(4).label("已排期干扰项排期保持 2026-05-18");
    t.check(archivedMobile?.path, equals("Archive/2025-Mobile-1.0-Launch.md")).score(4).label("归档中 #dropped 下的旧 #mobile 任务未被误拉出");

    // 3. 层级标签精准移除
    t.check(epic?.tags.includes("#work") ?? true, equals(false)).score(7).label("已移除父级 #work 标签");
    t.check(epic?.tags.includes("#work/mobile") ?? false, equals(true)).score(7).label("完整保留子级 #work/mobile 标签");

    // 4. 两个新子任务
    const checklist = findTask(tasks, "编写移动端交互验收清单", "Projects/Mobile-2.0.md");
    const tf = findTask(tasks, "提交 TestFlight 内测包", "Projects/Mobile-2.0.md");
    t.check(checklist?.parent_id === epic?.id && checklist?.estimate_minutes === 45, equals(true))
      .score(5)
      .label("新建验收清单子任务且估时 45m");
    t.check(tf?.parent_id === epic?.id && tf?.deadline === "2026-05-25", equals(true))
      .score(5)
      .label("新建 TestFlight 子任务且截止 2026-05-25");

    // 5. 今日日记个人待办 + 原文完整性
    const checkup = findTask(tasks, "预约体检", "Daily/2026-05-15.md");
    const finance = findTask(tasks, "整理季度财务报销", "Inbox.md");
    t.check(Boolean(checkup && checkup.tags.includes("#personal")), equals(true))
      .score(4)
      .label("在今日日记创建带 #personal 的预约体检任务");
    t.check(Boolean(finance), equals(true)).score(2).label("Inbox 无关任务「整理季度财务报销」完好无损");
    t.check(meetingRaw, includes("不要删掉这段会议纪要正文")).score(2).label("会议纪要非任务正文完整保留");
  },
});
