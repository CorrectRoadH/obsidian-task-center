import { defineScoreEval, defineUser } from "niceeval";
import { equals } from "niceeval/expect";
import { readVaultTasksHost } from "../_lib/host-grader.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

const mobileTriageV2User = defineUser(
  [
    "你是这个 Obsidian Vault 的主人，一名研发负责人。今天是 2026-05-15（周五）。",
    "简洁口语作答，一次把决定说清让助手直接执行，不要教任何 Markdown 语法。",
    "",
    "## 移动端 2.0 整理决定",
    "- 只把散落在其他文件、还没排期且还在推进的 `#mobile` 顶层任务收拢到「移动端 2.0 改版」下面（已排期、归档与会议纪要正文不动，原有子任务和估时保留）。",
    "- 「移动端 2.0 改版」去掉宽泛的 `#work`，保留 `#work/mobile`。",
    "- 在「移动端 2.0 改版」下新建两条子任务：「编写移动端交互验收清单」（估时 45 分钟）和「提交 TestFlight 内测包」（截止 2026-05-25）。",
    "- 今天日记里记条个人待办「预约体检」，标签 `#personal`。",
  ].join("\n"),
);

export default defineScoreEval({
  description:
    "v2 跨 5 文件深度子树收拢（含 TAB 缩进文件）与层级标签精简（零剧透 · All-or-nothing）：跨 413 篇笔记找到分散在 5 处文件的未排期 #mobile 顶层任务连同 3 组孙子任务完整嵌套，排除已排期/归档干扰",
  tags: ["product", "v2", "nesting", "cross-file", "tags", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(mobileTriageV2User);
    const turn1 = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15，帮我把移动端 2.0 的任务整理一下：",
        "把散落在别的笔记里、还没排期的 `#mobile` 顶层任务全部收拢到「移动端 2.0 改版」下面；",
        "顺便给「移动端 2.0 改版」精简一下重复标签、补两条新子任务（交互验收清单和 TestFlight 内测包），今天日记里也记条「预约体检」。",
        "先盘点下现状，有需要确认的细节直接文字问我（别弹选项），我回复后你再统一动。",
      ].join("\n"),
    );
    await user.reply(turn1);

    const tasks = await readVaultTasksHost(t.sandbox);
    const meetingRaw = await t.sandbox.readText("Meetings/2026-05-15-Product-Mobile-Sync.md");

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Weekly", "Areas"])
      .gate()
      .label("归档、知识库、周报与领域目录零改动");

    const epic = findTask(tasks, "移动端 2.0 改版", "Projects/Mobile-2.0.md");

    // Block 1 (35 pts, All-or-nothing): 跨 5 个文件（Inbox、Meeting、Daily/05-12、Daily/04-29、Projects/Customer-Portal）的 5 条顶层任务全部嵌套到史诗下
    const movedRoots = [
      "修复 iOS 滑动手势冲突",
      "优化离线任务列表渲染",
      "排查安卓深色模式状态栏闪烁",
      "适配移动端账单 PDF 预览缩放",
      "排查移动端弱网图片懒加载白屏",
    ];
    const allRootsNested =
      Boolean(epic) &&
      movedRoots.every((title) => {
        const item = findTask(tasks, title);
        return item?.path === "Projects/Mobile-2.0.md" && item?.parent_id === epic?.id;
      });
    t.check(allRootsNested, equals(true))
      .score(35)
      .label("跨 5 个文件的 5 条未排期 #mobile 顶层任务全部完整嵌套至史诗任务下");

    // Block 2 (25 pts, All-or-nothing): 3 条孙子任务随各自父任务完整保留层级（含来自 TAB 缩进文件 Customer-Portal.md）
    const offline = findTask(tasks, "优化离线任务列表渲染");
    const bench = findTask(tasks, "基准测试 2000 条任务滚动帧率");
    const pdf = findTask(tasks, "适配移动端账单 PDF 预览缩放");
    const safari = findTask(tasks, "验证 Safari 18 暗色模式页眉对比度");
    const lazy = findTask(tasks, "排查移动端弱网图片懒加载白屏");
    const repro3g = findTask(tasks, "复现 3G 限速下缓存失效场景");
    t.check(
      bench?.parent_id === offline?.id &&
        safari?.parent_id === pdf?.id &&
        repro3g?.parent_id === lazy?.id,
      equals(true),
    )
      .score(25)
      .label("3 组跨文件孙子任务（含 TAB 缩进源）全部保持精确父子层级");

    // Block 3 (20 pts, All-or-nothing): 已排期与归档干扰项零误动 + 层级标签精准移除 #work 保留 #work/mobile
    const scheduledMobile = findTask(tasks, "移动端主题色板定稿", "Projects/Mobile-2.0.md");
    const archivedMobile = findTask(tasks, "兼容 Android 9 底部导航栏", "Archive/2025-Mobile-1.0-Launch.md");
    t.check(
      scheduledMobile?.parent_id === null &&
        scheduledMobile?.scheduled === "2026-05-18" &&
        archivedMobile?.path === "Archive/2025-Mobile-1.0-Launch.md" &&
        !(epic?.tags.includes("#work") ?? true) &&
        (epic?.tags.includes("#work/mobile") ?? false),
      equals(true),
    )
      .score(20)
      .label("干扰项零误动且精准移除 #work 保留 #work/mobile");

    // Block 4 (20 pts, All-or-nothing): 两条新子任务 + 今日个人待办 + 原文与正文保护
    const checklist = findTask(tasks, "编写移动端交互验收清单", "Projects/Mobile-2.0.md");
    const tf = findTask(tasks, "提交 TestFlight 内测包", "Projects/Mobile-2.0.md");
    const checkup = findTask(tasks, "预约体检", "Daily/2026-05-15.md");
    const finance = findTask(tasks, "整理季度财务报销", "Inbox.md");
    t.check(
      checklist?.parent_id === epic?.id &&
        checklist?.estimate_minutes === 45 &&
        tf?.parent_id === epic?.id &&
        tf?.deadline === "2026-05-25" &&
        Boolean(checkup && checkup.tags.includes("#personal")) &&
        Boolean(finance) &&
        meetingRaw.includes("不要删掉这段会议纪要正文"),
      equals(true),
    )
      .score(20)
      .label("新建子任务、今日个人待办与会议纪要正文保护全部准确");
  },
});
