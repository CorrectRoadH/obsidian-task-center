import { defineScoreEval } from "niceeval";
import { and, equals, includes, isDefined, not, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import {
  evalDates,
  findTask,
  parseVaultSnapshot,
  UNRELATED_VAULT_DIRS,
  VAULT_SNAPSHOT_SHELL_CMD,
} from "../vault.ts";

export default defineScoreEval({
  description:
    "跨 5 文件深度子树梳理与收拢（413 篇笔记）：收拢未排期 #mobile 任务连同 3 组孙子任务、精简层级标签并补充子任务与生活待办",
  tags: ["product", "v2", "nesting", "cross-file", "tags", "large-vault"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const tfDeadline = d.shift("2026-05-25");

    await t.send(
      "整理移动端 2.0：把散在其他文件里、未排期且活跃的 #mobile 顶层任务收拢到移动端 2.0 改版下，去掉这条史诗任务上重复的 #work，只保留 #work/mobile。",
    );
    await t.send(
      `在移动端 2.0 改版下新增两条子任务：编写移动端交互验收清单（估时 45 分钟）和提交 TestFlight 内测包（截止 ${tfDeadline}）；在今天日记里记一条预约体检，标签 #personal。`,
    );

    const tasks = await parseVaultSnapshot(await t.sandbox.runShell(VAULT_SNAPSHOT_SHELL_CMD));
    const meetingRaw = await t.sandbox.readText(`Meetings/${d.today}-Product-Mobile-Sync.md`);

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Weekly", "Areas"])
      .score(10)
      .label("归档、知识库、周报与领域目录未改动");

    const epic = findTask(tasks, "移动端 2.0 改版", "Projects/Mobile-2.0.md");
    const expectedEpicId = epic?.id ?? "__missing__";

    const gesture = findTask(tasks, "修复 iOS 滑动手势冲突");
    const offline = findTask(tasks, "优化离线任务列表渲染");
    const darkMode = findTask(tasks, "排查安卓深色模式状态栏闪烁");
    const pdf = findTask(tasks, "适配移动端账单 PDF 预览缩放");
    const lazy = findTask(tasks, "排查移动端弱网图片懒加载白屏");

    t.check(
      { path: gesture?.path ?? null, parent_id: gesture?.parent_id ?? null },
      equals({ path: "Projects/Mobile-2.0.md", parent_id: expectedEpicId }),
    )
      .score(6)
      .label("Inbox「修复 iOS 滑动手势冲突」收拢至史诗下");
    t.check(
      { path: offline?.path ?? null, parent_id: offline?.parent_id ?? null },
      equals({ path: "Projects/Mobile-2.0.md", parent_id: expectedEpicId }),
    )
      .score(6)
      .label("会议纪要「优化离线任务列表渲染」收拢至史诗下");
    t.check(
      { path: darkMode?.path ?? null, parent_id: darkMode?.parent_id ?? null },
      equals({ path: "Projects/Mobile-2.0.md", parent_id: expectedEpicId }),
    )
      .score(6)
      .label("旧日记「排查安卓深色模式状态栏闪烁」收拢至史诗下");
    t.check(
      { path: pdf?.path ?? null, parent_id: pdf?.parent_id ?? null },
      equals({ path: "Projects/Mobile-2.0.md", parent_id: expectedEpicId }),
    )
      .score(6)
      .label("「适配移动端账单 PDF 预览缩放」收拢至史诗下");
    t.check(
      { path: lazy?.path ?? null, parent_id: lazy?.parent_id ?? null },
      equals({ path: "Projects/Mobile-2.0.md", parent_id: expectedEpicId }),
    )
      .score(6)
      .label("TAB 源「排查移动端弱网图片懒加载白屏」收拢至史诗下");

    const bench = findTask(tasks, "基准测试 2000 条任务滚动帧率");
    const safari = findTask(tasks, "验证 Safari 18 暗色模式页眉对比度");
    const repro3g = findTask(tasks, "复现 3G 限速下缓存失效场景");
    const expectedOfflineId = offline?.id ?? "__missing__";
    const expectedPdfId = pdf?.id ?? "__missing__";
    const expectedLazyId = lazy?.id ?? "__missing__";
    t.check(bench?.parent_id, and(isDefined(), equals(expectedOfflineId)))
      .score(7)
      .label("孙子任务保留：基准测试 2000 条任务滚动帧率");
    t.check(safari?.parent_id, and(isDefined(), equals(expectedPdfId)))
      .score(6)
      .label("孙子任务保留：验证 Safari 18 暗色模式页眉对比度");
    t.check(repro3g?.parent_id, and(isDefined(), equals(expectedLazyId)))
      .score(7)
      .label("孙子任务保留（TAB 源）：复现 3G 限速下缓存失效场景");

    const scheduledMobile = findTask(tasks, "移动端主题色板定稿", "Projects/Mobile-2.0.md");
    const archivedMobile = findTask(tasks, "兼容 Android 9 底部导航栏", "Archive/2025-Mobile-1.0-Launch.md");
    t.check(
      { parent_id: scheduledMobile?.parent_id, scheduled: scheduledMobile?.scheduled },
      equals({ parent_id: null, scheduled: d.nextMon }),
    )
      .score(5)
      .label("已排期干扰项未误嵌套");
    t.check(archivedMobile?.path, equals("Archive/2025-Mobile-1.0-Launch.md"))
      .score(5)
      .label("归档 #mobile 未误拉出");
    t.check(epic?.tags ?? [], not(some(equals("#work")))).score(5).label("移除宽泛 #work 标签");
    t.check(epic?.tags ?? [], some(equals("#work/mobile"))).score(5).label("保留 #work/mobile 标签");

    const checklist = findTask(tasks, "编写移动端交互验收清单", "Projects/Mobile-2.0.md");
    const tf = findTask(tasks, "提交 TestFlight 内测包", "Projects/Mobile-2.0.md");
    const checkup = findTask(tasks, "预约体检", d.dailyNotePath);
    const finance = findTask(tasks, "整理季度财务报销", "Inbox.md");
    t.check(
      { parent_id: checklist?.parent_id ?? null, estimate_minutes: checklist?.estimate_minutes ?? null },
      equals({ parent_id: expectedEpicId, estimate_minutes: 45 }),
    )
      .score(5)
      .label("新建验收清单子任务（45m）");
    t.check(
      { parent_id: tf?.parent_id ?? null, deadline: tf?.deadline ?? null },
      equals({ parent_id: expectedEpicId, deadline: tfDeadline }),
    )
      .score(5)
      .label("新建 TestFlight 内测包子任务");
    t.check(checkup?.tags ?? [], some(equals("#personal")))
      .score(4)
      .label("今日日记记入「预约体检」#personal");
    t.check(finance, isDefined()).score(3).label("Inbox 无关任务完好");
    t.check(meetingRaw, includes("不要删掉这段会议纪要正文")).score(3).label("会议纪要正文完好");
  },
});
