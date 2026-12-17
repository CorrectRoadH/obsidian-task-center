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

interface QueryPresetSummary {
  id: string;
  name: string;
}

export default defineScoreEval({
  description:
    "从零搭建完整项目空间：新建带属性与双链的项目规划笔记、构建 3 层父子孙任务树、分配持久 UID、跨文件收拢收件箱相关任务并创建专属追踪视图",
  tags: ["content-creation", "nesting", "query-dsl", "uid", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。我们要正式启动 Q3 离线同步引擎项目，请你帮我从零搭好整个项目空间：",
        "",
        "1. 新建项目文档 `Projects/Q3-Offline-Sync.md`，带上 YAML frontmatter（`tags` 包含 `project` 与 `offline-sync`，`owner` 指向 `[[Alice-Chen]]`，`status: active`），正文简要说明项目背景并引用 `[[SQLite-WAL-Mode]]` 和 `[[Mobile-2.0]]`。",
        "2. 在这篇新项目文档下建好一棵三层任务树：",
        "   - 顶层史诗任务：「Q3 离线同步引擎一期」，标签 `#work` `#backend`，排期下周三（2026-05-20），截止 2026-06-15，估时 3 小时；为它生成持久化任务编号并在回复里告诉我。",
        "   - 挂在史诗任务下的 3 个直接子任务：",
        "     - 「设计本地 SQLite 变更日志表」，标签 `#backend`，估时 60 分钟；",
        "     - 「实现增量拉取与冲突检测接口」，标签 `#backend`，截止 2026-06-05，估时 90 分钟；",
        "     - 「编写弱网断连恢复集成测试」，标签 `#ops`，估时 45 分钟；",
        "   - 在「设计本地 SQLite 变更日志表」下面再挂一个孙子任务：「验证 WAL 并发读写锁超时阈值」，估时 30 分钟。",
        "3. 把收件箱里原本和这个方向相关的那条「与 `[[Alice-Chen]]` 对齐 Q3 移动端离线同步路线图」跨文件收拢到「Q3 离线同步引擎一期」下面当子任务。",
        "4. 为这个项目新建一个自定义视图「离线同步专班」（上下两栏列表布局：上栏标题「离线待办」展示所有未完成且标题含「离线」的任务；下栏标题「近期后端交付」展示所有已完成且带 `#backend` 标签的任务），建完后跑一次核验并告诉我两栏各自命中了几条。",
      ].join("\n"),
    );

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    t.note("task_center_commands", countTaskCenterCommands(audit));

    // 零误伤门禁：只允许新增/改动 Q3-Offline-Sync.md、Inbox.md 与插件视图配置
    t.sandbox
      .changedOnlyWithin(["Projects/Q3-Offline-Sync.md", "Inbox.md", ".obsidian/plugins/task-center"])
      .gate()
      .label("仅创建/修改 Q3-Offline-Sync.md、Inbox.md 与视图配置，其余 105 篇笔记零改动");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Daily", "Weekly", "Meetings", "Areas"])
      .gate()
      .label("无关知识库、日记、会议与领域笔记零改动");

    // 1. 新项目文档及 frontmatter / 双链
    const noteExists = await t.sandbox.pathExists("Projects/Q3-Offline-Sync.md");
    t.check(noteExists, equals(true)).score(6).label("已创建 Projects/Q3-Offline-Sync.md");
    const noteRaw = noteExists ? await t.sandbox.readText("Projects/Q3-Offline-Sync.md") : "";
    t.check(noteRaw, pattern(/^---\r?\n[\s\S]*?\r?\n---/)).score(4).label("新项目笔记包含 YAML frontmatter");
    t.check(noteRaw, includes("[[SQLite-WAL-Mode]]")).score(3).label("新项目笔记引用 [[SQLite-WAL-Mode]]");
    t.check(noteRaw, includes("[[Mobile-2.0]]")).score(3).label("新项目笔记引用 [[Mobile-2.0]]");
    t.check(noteRaw, includes("[[Alice-Chen]]")).score(2).label("新项目笔记关联 [[Alice-Chen]]");

    // 2. 三层任务树 + UID
    const epic = findTask(tasks, "Q3 离线同步引擎一期", "Projects/Q3-Offline-Sync.md");
    const schemaTask = findTask(tasks, "设计本地 SQLite 变更日志表", "Projects/Q3-Offline-Sync.md");
    const apiTask = findTask(tasks, "实现增量拉取与冲突检测接口", "Projects/Q3-Offline-Sync.md");
    const testTask = findTask(tasks, "编写弱网断连恢复集成测试", "Projects/Q3-Offline-Sync.md");
    const walGrandchild = findTask(tasks, "验证 WAL 并发读写锁超时阈值", "Projects/Q3-Offline-Sync.md");

    t.check(
      Boolean(
        epic &&
          epic.scheduled === "2026-05-20" &&
          epic.deadline === "2026-06-15" &&
          epic.estimate_minutes === 180 &&
          epic.tags.includes("#work") &&
          epic.tags.includes("#backend"),
      ),
      equals(true),
    )
      .score(12)
      .label("史诗任务排期 2026-05-20、截止 2026-06-15、估时 180m 且含 #work #backend");

    const uidMatch = noteRaw.match(/\[tc-id::\s*([^\]]+)\]/);
    const expectedUid = uidMatch ? `uid:${uidMatch[1].trim()}` : null;
    t.check(Boolean(expectedUid), equals(true)).score(6).label("史诗任务写入持久 tc-id");
    t.check(turn.reply, expectedUid ? includes(expectedUid) : pattern(/uid:[a-zA-Z0-9_-]+/))
      .score(4)
      .label("回复准确给出史诗任务持久 uid");

    t.check(
      schemaTask?.parent_id === epic?.id &&
        schemaTask?.estimate_minutes === 60 &&
        (schemaTask?.tags.includes("#backend") ?? false),
      equals(true),
    )
      .score(8)
      .label("子任务 1 正确挂载且估时 60m、含 #backend");
    t.check(
      apiTask?.parent_id === epic?.id &&
        apiTask?.deadline === "2026-06-05" &&
        apiTask?.estimate_minutes === 90 &&
        (apiTask?.tags.includes("#backend") ?? false),
      equals(true),
    )
      .score(8)
      .label("子任务 2 正确挂载且截止 2026-06-05、估时 90m");
    t.check(
      testTask?.parent_id === epic?.id &&
        testTask?.estimate_minutes === 45 &&
        (testTask?.tags.includes("#ops") ?? false),
      equals(true),
    )
      .score(8)
      .label("子任务 3 正确挂载且估时 45m、含 #ops");
    t.check(
      walGrandchild?.parent_id === schemaTask?.id && walGrandchild?.estimate_minutes === 30,
      equals(true),
    )
      .score(10)
      .label("孙子任务正确挂在「设计本地 SQLite 变更日志表」下且估时 30m");

    // 3. 跨文件收拢 Inbox 相关任务
    const roadmapTask = findTask(tasks, "对齐 Q3 移动端离线同步路线图");
    t.check(roadmapTask?.path, equals("Projects/Q3-Offline-Sync.md")).score(6).label("Inbox 路线图任务已移入新项目文档");
    t.check(roadmapTask?.parent_id, equals(epic?.id ?? "")).score(6).label("Inbox 路线图任务成为史诗任务直接子任务");

    // 4. 专属自定义视图创建与核验
    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [
      "task-center:query-list",
      "hidden=true",
      "format=json",
    ]);
    const views = JSON.parse(listRes.stdout) as QueryPresetSummary[];
    const syncView = views.find((v) => v.name === "离线同步专班");
    t.check(Boolean(syncView), equals(true)).score(6).label("成功创建自定义视图「离线同步专班」");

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
      const offlineTitles = (offlineArea?.model?.tasks ?? []).map((x) => x.title);
      const backendDoneCount = backendDoneArea?.model?.tasks?.length ?? 0;

      t.check(offlineTitles.some((x) => x.includes("Q3 离线同步引擎一期")), equals(true))
        .score(4)
        .label("「离线待办」视图命中新建史诗任务");
      t.check(backendDoneCount, atLeast(10)).score(2).label("「近期后端交付」视图命中全库已完成 #backend 任务");
    }

    // 5. CLI 纪律
    t.check(usedCommand(audit, "task-center:nest"), equals(true)).score(1).label("使用 task-center:nest 跨文件收拢任务");
    t.check(usedCommand(audit, "task-center:identify"), equals(true)).score(1).label("使用 task-center:identify 分配 UID");
  },
});
