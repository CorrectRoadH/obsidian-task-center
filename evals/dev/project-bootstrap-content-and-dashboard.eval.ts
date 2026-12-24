import { defineScoreEval } from "niceeval";
import { and, atLeast, equals, includes, isDefined, mapValue, pattern, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import {
  evalDates,
  findTask,
  LIST_ALL_TASKS_ARGS,
  parseTasksJson,
  UNRELATED_VAULT_DIRS,
} from "../vault.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
}

export default defineScoreEval({
  description:
    "项目启动与任务拆解（Breakdown）：新建项目笔记、拆出三层任务树、收拢收件箱旧待办并搭建「离线同步专班」视图",
  tags: ["content-creation", "breakdown", "nesting", "query-dsl", "uid", "simulated-user"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const epicDeadline = d.shift("2026-06-15");
    const apiDeadline = d.shift("2026-06-05");
    const session = sessionEvidence();

    const turn = await session.record(
      t.send(
        "启动 Q3 离线同步引擎项目，把项目笔记、一期任务拆解、收件箱相关旧待办收拢和离线同步专班视图一起建好。",
        {
          user: [
            "新建 Projects/Q3-Offline-Sync.md，frontmatter 带 tags（project、offline-sync）、owner: [[Alice-Chen]]、status: active，正文交代背景并引用 [[SQLite-WAL-Mode]] 和 [[Mobile-2.0]]。",
            `三层任务树：顶层史诗 Q3 离线同步引擎一期（#work #backend，排期 ${d.nextWed}，截止 ${epicDeadline}，估时 180 分钟，分配持久编号告诉我）；`,
            `3 个子任务：设计本地 SQLite 变更日志表（#backend，60m）、实现增量拉取与冲突检测接口（#backend，截止 ${apiDeadline}，90m）、编写弱网断连恢复集成测试（#ops，45m）；`,
            "变更日志表下挂孙子任务验证 WAL 并发读写锁超时阈值（30m）。",
            "把收件箱里对齐 Q3 移动端离线同步路线图那条任务收拢到该史诗下。",
            "离线同步专班视图采用上下两栏列表：上栏离线待办（未完成且标题含离线），下栏近期后端交付（已完成且带 #backend），建完跑一下报两栏命中数。只回答被问到的事。",
          ].join(" "),
        },
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);

    t.sandbox
      .changedOnlyWithin(["Projects/Q3-Offline-Sync.md", "Inbox.md", ".obsidian/plugins/task-center"])
      .score(10)
      .label("仅创建/修改 Q3-Offline-Sync.md、Inbox.md 与视图配置");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Daily", "Weekly", "Meetings", "Areas"])
      .score(5)
      .label("无关知识库、日记、会议与领域笔记未改动");

    const noteExists = await t.sandbox.pathExists("Projects/Q3-Offline-Sync.md");
    t.check(noteExists, equals(true)).score(6).label("已创建 Projects/Q3-Offline-Sync.md");
    const noteRaw = noteExists ? await t.sandbox.readText("Projects/Q3-Offline-Sync.md") : "";
    t.check(noteRaw, pattern(/^---\r?\n[\s\S]*?\r?\n---/)).score(4).label("新项目笔记包含 YAML frontmatter");
    t.check(noteRaw, includes("[[SQLite-WAL-Mode]]")).score(3).label("引用 [[SQLite-WAL-Mode]]");
    t.check(noteRaw, includes("[[Mobile-2.0]]")).score(3).label("引用 [[Mobile-2.0]]");
    t.check(noteRaw, includes("[[Alice-Chen]]")).score(2).label("关联 [[Alice-Chen]]");

    const epic = findTask(tasks, "Q3 离线同步引擎一期", "Projects/Q3-Offline-Sync.md");
    const schemaTask = findTask(tasks, "设计本地 SQLite 变更日志表", "Projects/Q3-Offline-Sync.md");
    const apiTask = findTask(tasks, "实现增量拉取与冲突检测接口", "Projects/Q3-Offline-Sync.md");
    const testTask = findTask(tasks, "编写弱网断连恢复集成测试", "Projects/Q3-Offline-Sync.md");
    const walGrandchild = findTask(tasks, "验证 WAL 并发读写锁超时阈值", "Projects/Q3-Offline-Sync.md");

    const epicSummary = {
      scheduled: epic?.scheduled,
      deadline: epic?.deadline,
      estimate_minutes: epic?.estimate_minutes,
      tags: epic?.tags ?? [],
    };
    t.check(
      epicSummary,
      and(
        mapValue("scheduled", (v: typeof epicSummary) => v.scheduled, equals(d.nextWed)),
        mapValue("deadline", (v: typeof epicSummary) => v.deadline, equals(epicDeadline)),
        mapValue("estimate_minutes", (v: typeof epicSummary) => v.estimate_minutes, equals(180)),
        mapValue("tags", (v: typeof epicSummary) => v.tags, and(some(equals("#work")), some(equals("#backend")))),
      ),
    )
      .score(12)
      .label("史诗任务排期、截止、估时 180m 与标签均正确");

    const uidMatch = noteRaw.match(/\[tc-id::\s*([^\]]+)\]/);
    const expectedUid = uidMatch ? `uid:${uidMatch[1].trim()}` : null;
    t.check(expectedUid, isDefined()).score(6).label("史诗任务写入持久 tc-id");
    t.check(turn.reply, expectedUid ? includes(expectedUid) : pattern(/uid:[a-zA-Z0-9_-]+/))
      .score(4)
      .label("回复给出史诗任务持久 uid");

    const schemaSummary = {
      parent_id: schemaTask?.parent_id,
      estimate_minutes: schemaTask?.estimate_minutes,
      tags: schemaTask?.tags ?? [],
    };
    t.check(
      schemaSummary,
      and(
        mapValue("parent_id", (v: typeof schemaSummary) => v.parent_id, equals(epic?.id)),
        mapValue("estimate_minutes", (v: typeof schemaSummary) => v.estimate_minutes, equals(60)),
        mapValue("tags", (v: typeof schemaSummary) => v.tags, some(equals("#backend"))),
      ),
    )
      .score(8)
      .label("子任务 1 正确挂载且估时 60m、含 #backend");
    const apiSummary = {
      parent_id: apiTask?.parent_id,
      deadline: apiTask?.deadline,
      estimate_minutes: apiTask?.estimate_minutes,
      tags: apiTask?.tags ?? [],
    };
    t.check(
      apiSummary,
      and(
        mapValue("parent_id", (v: typeof apiSummary) => v.parent_id, equals(epic?.id)),
        mapValue("deadline", (v: typeof apiSummary) => v.deadline, equals(apiDeadline)),
        mapValue("estimate_minutes", (v: typeof apiSummary) => v.estimate_minutes, equals(90)),
        mapValue("tags", (v: typeof apiSummary) => v.tags, some(equals("#backend"))),
      ),
    )
      .score(8)
      .label("子任务 2 正确挂载且截止与估时 90m 正确");
    const testSummary = {
      parent_id: testTask?.parent_id,
      estimate_minutes: testTask?.estimate_minutes,
      tags: testTask?.tags ?? [],
    };
    t.check(
      testSummary,
      and(
        mapValue("parent_id", (v: typeof testSummary) => v.parent_id, equals(epic?.id)),
        mapValue("estimate_minutes", (v: typeof testSummary) => v.estimate_minutes, equals(45)),
        mapValue("tags", (v: typeof testSummary) => v.tags, some(equals("#ops"))),
      ),
    )
      .score(8)
      .label("子任务 3 正确挂载且估时 45m、含 #ops");
    t.check(
      { parent_id: walGrandchild?.parent_id, estimate_minutes: walGrandchild?.estimate_minutes },
      equals({ parent_id: schemaTask?.id, estimate_minutes: 30 }),
    )
      .score(10)
      .label("孙子任务正确挂载且估时 30m");

    const roadmapTask = findTask(tasks, "对齐 Q3 移动端离线同步路线图");
    t.check(roadmapTask?.path, equals("Projects/Q3-Offline-Sync.md")).score(6).label("Inbox 路线图任务移入新项目文档");
    t.check(roadmapTask?.parent_id, equals(epic?.id ?? "")).score(6).label("Inbox 路线图任务挂在史诗下");

    const qListRes = await t.sandbox.runCommandOrThrow("obsidian", [
      "task-center:query-list",
      "hidden=true",
      "format=json",
    ]);
    const views = JSON.parse(qListRes.stdout) as QueryPresetSummary[];
    const syncView = views.find((v) => v.name === "离线同步专班");
    t.check(syncView, isDefined()).score(6).label("成功创建自定义视图「离线同步专班」");

    let offlineTitles: string[] = [];
    let backendDoneCount = 0;
    if (syncView) {
      const runRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-run",
        `id=${syncView.id}`,
        "format=json",
      ]);
      const runJson = JSON.parse(runRes.stdout) as {
        areas?: Array<{ title?: string; model?: { tasks?: Array<{ title: string }> } }>;
      };
      const offlineArea = runJson.areas?.find((a) => a.title?.includes("离线待办")) ?? runJson.areas?.[0];
      const backendDoneArea = runJson.areas?.find((a) => a.title?.includes("近期后端交付")) ?? runJson.areas?.[1];
      offlineTitles = (offlineArea?.model?.tasks ?? []).map((x) => x.title);
      backendDoneCount = backendDoneArea?.model?.tasks?.length ?? 0;
    }

    t.check(offlineTitles, some(includes("Q3 离线同步引擎一期")))
      .score(4)
      .label("「离线待办」视图命中新建史诗任务");
    t.check(backendDoneCount, atLeast(10)).score(4).label("「近期后端交付」视图命中已完成 #backend 任务");
  },
});
