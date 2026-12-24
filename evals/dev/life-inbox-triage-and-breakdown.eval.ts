import { defineScoreEval } from "niceeval";
import { atLeast, equals } from "niceeval/expect";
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
    "生活收件箱梳理与旅行行前 Breakdown：结合京都赏枫攻略拆解可执行行前任务树，把杂乱的生活待办归类排期",
  tags: ["life", "triage", "breakdown", "planning"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    const turn1 = await session.record(
      t.send(
        "梳理 Inbox.md 里个人与生活部分的待办，对照 Areas/Home-Maintenance.md 和 Areas/Health-and-Fitness.md 明天后天已有的排期，给一个合理的整理和排期方案，先不改文件。",
      ),
    );
    turn1.sandbox.noChanges().gate().label("先梳理方案再动手，首轮零改动");
    turn1
      .grade([
        "清点了 Inbox.md 中的个人与生活待办（如财务报销、京都民宿、净水器滤芯、机械键盘、书房走线、体检报告）。",
        "结合了明天/后天已有的居家与健康排期（如绿植、露营、能量胶、空调清洗、配速跑等），给出不超负荷的分流建议。",
      ])
      .score(20)
      .label("生活收件箱梳理与负荷感知建议质量");

    const turn2 = await session.record(
      t.send(
        "按下面执行：把 Inbox.md 里的更换厨房净水器前置滤芯排到明天、整理书房网线与 NAS UPS 走线排到后天、归档去年体检报告 PDF 到家庭云盘排到下周三；另外读一下 Life/2026-Kyoto-Autumn-Plan.md，把京都赏枫行前准备拆解成带子任务的清单放到 Areas/Kyoto-Trip-Checklist.md（覆盖酒店、门票预约、交通卡、衣物器材，带合理估时和 #personal 标签），并把收件箱里的比较两家京都秋季民宿取消政策收拢进去。",
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    t.sandbox
      .changedOnlyWithin(["Inbox.md", "Areas/Kyoto-Trip-Checklist.md"])
      .score(10)
      .label("仅改动 Inbox.md 与新建的 Areas/Kyoto-Trip-Checklist.md");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Projects", "Meetings", "Weekly"])
      .score(5)
      .label("原攻略笔记、项目与无关目录保持未改动");

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);

    // 1. 生活待办分流排期
    t.check(findTask(tasks, "更换厨房净水器前置滤芯")?.scheduled, equals(d.tomorrow))
      .score(8)
      .label("净水器滤芯排到明天");
    t.check(findTask(tasks, "整理书房网线与 NAS UPS 走线")?.scheduled, equals(d.dayAfterTomorrow))
      .score(8)
      .label("书房走线排到后天");
    t.check(findTask(tasks, "归档去年体检报告 PDF 到家庭云盘")?.scheduled, equals(d.nextWed))
      .score(8)
      .label("体检报告归档排到下周三");

    // 2. 京都赏枫行前 breakdown 任务树
    const checklistExists = await t.sandbox.pathExists("Areas/Kyoto-Trip-Checklist.md");
    const checklistRaw = checklistExists ? await t.sandbox.readText("Areas/Kyoto-Trip-Checklist.md") : "";
    const kyotoTasks = tasks.filter((item) => item.path === "Areas/Kyoto-Trip-Checklist.md");
    const childTasks = kyotoTasks.filter((item) => item.parent_id !== null);
    const estimatedTasks = kyotoTasks.filter((item) => item.estimate_minutes !== null && item.estimate_minutes > 0);
    const homestayTask = findTask(tasks, "比较两家京都秋季民宿取消政策");

    t.check(checklistExists, equals(true)).score(6).label("已创建 Areas/Kyoto-Trip-Checklist.md");
    t.check(kyotoTasks.length, atLeast(5)).score(6).label("拆出至少 5 条可执行行前任务");
    t.check(childTasks.length, atLeast(3)).score(8).label("拆解结果具有父子层级任务树结构");
    t.check(estimatedTasks.length, atLeast(4)).score(5).label("主要拆解任务配有合理估时");
    t.check(homestayTask?.path, equals("Areas/Kyoto-Trip-Checklist.md"))
      .score(6)
      .label("收件箱中的京都民宿比较任务已收拢到行前清单");

    if (checklistExists) {
      t.grade({ checklistRaw, reply: turn2.reply }, [
        "拆解紧扣 Life/2026-Kyoto-Autumn-Plan.md 中的真实细节（如酒店二选一、琉璃光院/永观堂夜枫预约、ICOCA/Haruka 交通、秋冬衣物或相机器材），不是泛泛套话。",
        "每条子任务粒度清晰可执行，且带有 #personal 等恰当标签。",
      ])
        .score(12)
        .label("京都旅行行前 Breakdown 质量与贴合度");
    } else {
      t.check(false, equals(true)).score(12).label("未生成京都旅行行前清单");
    }
  },
});
