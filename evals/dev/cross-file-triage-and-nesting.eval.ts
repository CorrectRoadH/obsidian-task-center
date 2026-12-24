import { defineScoreEval } from "niceeval";
import { equals, includes, isDefined, not, pattern, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import {
  evalDates,
  findTask,
  LIST_ALL_TASKS_ARGS,
  parseTasksJson,
  UNRELATED_VAULT_DIRS,
} from "../vault.ts";

export default defineScoreEval({
  description:
    "跨文件梳理与嵌套：收拢未排期 #mobile 顶层任务、精简层级标签、生成持久 UID 并补建子任务与生活待办",
  tags: ["nesting", "cross-file", "tags", "uid", "simulated-user"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const tfDeadline = d.shift("2026-05-25");
    const session = sessionEvidence();

    const turn = await session.record(
      t.send(
        "整理移动端 2.0：把散在其他文件里未排期的 #mobile 顶层任务收拢到移动端 2.0 改版下，去掉重复标签并分配持久编号告诉我，再补充两条新子任务；今天日记记一条预约体检。",
        {
          user: `移动端 2.0 改版去掉宽泛的 #work、只留 #work/mobile。补充的两条子任务是编写移动端交互验收清单（估时 45 分钟）和提交 TestFlight 内测包（截止 ${tfDeadline}）。预约体检加 #personal 标签。已排期和归档里的任务不动。只回答被问到的事。`,
        },
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);
    const meetingRaw = await t.sandbox.readText(`Meetings/${d.today}-Product-Mobile-Sync.md`);
    const mobileRaw = await t.sandbox.readText("Projects/Mobile-2.0.md");

    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Weekly", "Areas"])
      .score(10)
      .label("归档、周报、领域与无关目录未改动");

    const epic = findTask(tasks, "移动端 2.0 改版", "Projects/Mobile-2.0.md");
    t.check(epic, isDefined()).score(4).label("定位到史诗任务「移动端 2.0 改版」");

    const gesture = findTask(tasks, "修复 iOS 滑动手势冲突");
    const offline = findTask(tasks, "优化离线任务列表渲染");
    const bench = findTask(tasks, "基准测试 2000 条任务滚动帧率");
    const darkMode = findTask(tasks, "排查安卓深色模式状态栏闪烁");

    t.check(gesture?.path, equals("Projects/Mobile-2.0.md")).score(6).label("Inbox 手势任务移入 Mobile-2.0.md");
    t.check(gesture?.parent_id, equals(epic?.id ?? "")).score(6).label("手势任务挂在史诗下");
    t.check(offline?.path, equals("Projects/Mobile-2.0.md")).score(6).label("会议纪要离线渲染任务移入 Mobile-2.0.md");
    t.check(offline?.parent_id, equals(epic?.id ?? "")).score(6).label("离线渲染任务挂在史诗下");
    t.check(bench?.parent_id, equals(offline?.id ?? "")).score(7).label("孙子任务随子树完整保留");
    t.check(darkMode?.path, equals("Projects/Mobile-2.0.md")).score(6).label("旧日记安卓深色模式任务移入 Mobile-2.0.md");
    t.check(darkMode?.parent_id, equals(epic?.id ?? "")).score(6).label("安卓深色模式任务挂在史诗下");

    const scheduledMobile = findTask(tasks, "移动端主题色板定稿", "Projects/Mobile-2.0.md");
    const archivedMobile = findTask(tasks, "兼容 Android 9 底部导航栏", "Archive/2025-Mobile-1.0-Launch.md");
    t.check(scheduledMobile?.parent_id, equals(null)).score(5).label("已排期干扰项未误移动");
    t.check(scheduledMobile?.scheduled, equals(d.nextMon)).score(3).label("已排期干扰项排期保持下周一");
    t.check(archivedMobile?.path, equals("Archive/2025-Mobile-1.0-Launch.md")).score(4).label("归档 #mobile 未误拉出");

    t.check(epic?.tags ?? [], not(some(equals("#work")))).score(6).label("移除父级 #work 标签");
    t.check(epic?.tags ?? [], some(equals("#work/mobile"))).score(7).label("保留子级 #work/mobile 标签");

    const uidMatch = mobileRaw.match(/\[tc-id::\s*([^\]]+)\]/);
    const expectedUid = uidMatch ? `uid:${uidMatch[1].trim()}` : null;
    t.check(expectedUid, isDefined()).score(6).label("史诗任务写入持久 tc-id");
    t.check(turn.reply, expectedUid ? includes(expectedUid) : pattern(/uid:[a-zA-Z0-9_-]+/))
      .score(4)
      .label("回复中给出持久 uid 引用");

    const checklist = findTask(tasks, "编写移动端交互验收清单", "Projects/Mobile-2.0.md");
    const tf = findTask(tasks, "提交 TestFlight 内测包", "Projects/Mobile-2.0.md");
    t.check(
      { parent_id: checklist?.parent_id, estimate_minutes: checklist?.estimate_minutes },
      equals({ parent_id: epic?.id, estimate_minutes: 45 }),
    )
      .score(5)
      .label("新建验收清单子任务（45m）");
    t.check(
      { parent_id: tf?.parent_id, deadline: tf?.deadline },
      equals({ parent_id: epic?.id, deadline: tfDeadline }),
    )
      .score(5)
      .label("新建 TestFlight 子任务");

    const checkup = findTask(tasks, "预约体检", d.dailyNotePath);
    const finance = findTask(tasks, "整理季度财务报销", "Inbox.md");
    t.check(checkup?.tags ?? [], some(equals("#personal")))
      .score(4)
      .label("今日日记创建带 #personal 的预约体检任务");
    t.check(finance, isDefined()).score(2).label("Inbox 无关任务完好无损");
    t.check(meetingRaw, includes("不要删掉这段会议纪要正文")).score(5).label("会议纪要正文完整保留");
  },
});
