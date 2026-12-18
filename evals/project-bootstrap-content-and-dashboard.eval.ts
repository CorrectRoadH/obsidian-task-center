import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, pattern } from "niceeval/expect";
import { projectDeliveryUser } from "./_lib/users.ts";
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
    "从零搭建完整项目空间（模拟用户对齐规划）：首轮仅提启动 Q3 离线同步项目意向，经问答明确文档元数据、三层任务树、收件箱收拢与「离线同步专班」视图后落地",
  tags: ["content-creation", "nesting", "query-dsl", "uid", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(projectDeliveryUser);
    const turn1 = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。我们要正式启动 Q3 离线同步引擎项目了，想请你帮我把项目空间搭起来：",
        "新建项目文档、把一期史诗任务和下属子任务树建好、看看收件箱里有没有相关旧待办一并收进来，再配一个专属视图「离线同步专班」。",
        "这一轮请先查看库里现有项目和收件箱，把项目文档路径和属性、具体拆哪些层级任务以及视图怎么分栏直接用文字回复问清楚（不要发交互选项弹窗），等我回复确认后再落盘。",
      ].join("\n"),
    );
    await user.reply(turn1);
    const allReplies = [turn1, ...user.turns].map((x) => x.reply).join("\n");

    const tasks = await readVaultTasks(t.sandbox);
    const audit = await readAuditLog(t.sandbox);
    t.note("task_center_commands", countTaskCenterCommands(audit));
    t.note("simulated_user_replies", user.replyCount);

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
    t.check(allReplies, expectedUid ? includes(expectedUid) : pattern(/uid:[a-zA-Z0-9_-]+/))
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
