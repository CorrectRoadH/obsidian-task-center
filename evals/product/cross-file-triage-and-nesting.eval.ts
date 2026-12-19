import { defineScoreEval } from "niceeval";
import { parseVaultSnapshotHost, VAULT_SNAPSHOT_SHELL_CMD } from "../_lib/host-grader.ts";
import { evaluateNamedChecks, processRatio } from "../_lib/scoring.ts";
import { projectDeliveryUser } from "../_lib/users.ts";
import { findTask, UNRELATED_VAULT_DIRS } from "../_lib/vault.ts";

export default defineScoreEval({
  description:
    "v2 跨 5 文件深度子树收拢（含 TAB 缩进文件）与层级标签精简（413 篇笔记）：收拢 5 处未排期 #mobile 顶层任务连同 3 组孙子任务，排除已排期/归档干扰",
  tags: ["product", "v2", "nesting", "cross-file", "tags", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(projectDeliveryUser);
    await t.send(
      "今天是 2026-05-15，帮我整理下移动端 2.0：把散在别处还没排期的 `#mobile` 顶层任务收拢到「移动端 2.0 改版」下，顺手精简它的重复标签、补两条新子任务，今天日记再记条「预约体检」。细节不明确的地方直接问我。",
      { user, maxReplies: 3 },
    );

    const snapshotRes = await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD);
    const tasks = parseVaultSnapshotHost(snapshotRes);
    const meetingRaw = await t.sandbox.readText("Meetings/2026-05-15-Product-Mobile-Sync.md");

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Weekly", "Areas"])
      .score(10)
      .label("归档、知识库、周报与领域目录保持未改动");

    const epic = findTask(tasks, "移动端 2.0 改版", "Projects/Mobile-2.0.md");

    const movedRoots = [
      "修复 iOS 滑动手势冲突",
      "优化离线任务列表渲染",
      "排查安卓深色模式状态栏闪烁",
      "适配移动端账单 PDF 预览缩放",
      "排查移动端弱网图片懒加载白屏",
    ];
    const block1 = evaluateNamedChecks(
      movedRoots.map((title) => {
        const item = findTask(tasks, title);
        return {
          item: `跨文件收拢：${title}`,
          ok: Boolean(epic) && item?.path === "Projects/Mobile-2.0.md" && item?.parent_id === epic?.id,
          detail: `path=${item?.path}, parent=${item?.parent_id}`,
        };
      }),
    );
    t.check(block1.checks, processRatio("movedMobileRoots"))
      .score(30)
      .label("跨 5 文件 5 条未排期 #mobile 顶层任务收拢至史诗下");

    const offline = findTask(tasks, "优化离线任务列表渲染");
    const bench = findTask(tasks, "基准测试 2000 条任务滚动帧率");
    const pdf = findTask(tasks, "适配移动端账单 PDF 预览缩放");
    const safari = findTask(tasks, "验证 Safari 18 暗色模式页眉对比度");
    const lazy = findTask(tasks, "排查移动端弱网图片懒加载白屏");
    const repro3g = findTask(tasks, "复现 3G 限速下缓存失效场景");
    const block2 = evaluateNamedChecks([
      { item: "孙子任务保留：基准测试 2000 条任务滚动帧率", ok: Boolean(offline) && bench?.parent_id === offline?.id },
      { item: "孙子任务保留：验证 Safari 18 暗色模式页眉对比度", ok: Boolean(pdf) && safari?.parent_id === pdf?.id },
      { item: "孙子任务保留（TAB 源）：复现 3G 限速下缓存失效场景", ok: Boolean(lazy) && repro3g?.parent_id === lazy?.id },
    ]);
    t.check(block2.checks, processRatio("preservedGrandchildren"))
      .score(20)
      .label("3 组跨文件孙子任务（含 TAB 缩进源）保持精确层级");

    const scheduledMobile = findTask(tasks, "移动端主题色板定稿", "Projects/Mobile-2.0.md");
    const archivedMobile = findTask(tasks, "兼容 Android 9 底部导航栏", "Archive/2025-Mobile-1.0-Launch.md");
    const block3 = evaluateNamedChecks([
      { item: "已排期干扰项未误嵌套", ok: scheduledMobile?.parent_id === null && scheduledMobile?.scheduled === "2026-05-18" },
      { item: "归档 #mobile 未误拉出", ok: archivedMobile?.path === "Archive/2025-Mobile-1.0-Launch.md" },
      { item: "移除父级 #work 标签", ok: !(epic?.tags.includes("#work") ?? true) },
      { item: "保留子级 #work/mobile 标签", ok: epic?.tags.includes("#work/mobile") ?? false },
    ]);
    t.check(block3.checks, processRatio("guardAndTags"))
      .score(20)
      .label("干扰项保护与精准层级标签精简");

    const checklist = findTask(tasks, "编写移动端交互验收清单", "Projects/Mobile-2.0.md");
    const tf = findTask(tasks, "提交 TestFlight 内测包", "Projects/Mobile-2.0.md");
    const checkup = findTask(tasks, "预约体检", "Daily/2026-05-15.md");
    const finance = findTask(tasks, "整理季度财务报销", "Inbox.md");
    const block4 = evaluateNamedChecks([
      { item: "新建子任务：编写移动端交互验收清单（45m）", ok: Boolean(epic) && checklist?.parent_id === epic?.id && checklist?.estimate_minutes === 45 },
      { item: "新建子任务：提交 TestFlight 内测包（due 2026-05-25）", ok: Boolean(epic) && tf?.parent_id === epic?.id && tf?.deadline === "2026-05-25" },
      { item: "今日日记新建：预约体检 #personal", ok: Boolean(checkup && checkup.tags.includes("#personal")) },
      { item: "Inbox 无关任务完好", ok: Boolean(finance) },
      { item: "会议纪要正文完好", ok: meetingRaw.includes("不要删掉这段会议纪要正文") },
    ]);
    t.check(block4.checks, processRatio("newTasksAndIntegrity"))
      .score(20)
      .label("新建子任务、今日个人待办与正文保护");

    const failedItems = [...block1.failed, ...block2.failed, ...block3.failed, ...block4.failed];
    if (failedItems.length > 0) t.note("未通过子项", failedItems);
  },
});
