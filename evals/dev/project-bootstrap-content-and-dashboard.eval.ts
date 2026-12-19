import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, pattern } from "niceeval/expect";
import { projectDeliveryUser } from "../_lib/users.ts";
import {
  countTaskCenterCommands,
  findTask,
  LIST_ALL_TASKS_ARGS,
  parseAuditLog,
  parseTasksJson,
  READ_AUDIT_LOG_SHELL_CMD,
  UNRELATED_VAULT_DIRS,
  usedCommand,
} from "../_lib/vault.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
}

export default defineScoreEval({
  description:
    "从零搭建项目空间（模拟用户对齐规划）：新建项目文档、三层任务树、收件箱跨文件收拢与「离线同步专班」自定义视图",
  tags: ["content-creation", "nesting", "query-dsl", "uid", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(projectDeliveryUser);
    const finalTurn = await t.send(
      "今天是 2026-05-15，我们要启动 Q3 离线同步引擎项目了。帮我把项目文档、一期任务树、收件箱相关旧待办收拢和「离线同步专班」视图都搭起来，具体细节先跟我对齐再落盘。",
      { user, maxReplies: 3 },
    );
    const allReplies = [finalTurn.reply, ...user.turns.map((x) => x.reply)].join("\n");

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);
    const auditRes = await t.sandbox.runShell(READ_AUDIT_LOG_SHELL_CMD);
    const audit = parseAuditLog(auditRes.stdout);
    t.note("task_center_commands", countTaskCenterCommands(audit));
    t.note("simulated_user_replies", user.replyCount);

    t.sandbox
      .changedOnlyWithin(["Projects/Q3-Offline-Sync.md", "Inbox.md", ".obsidian/plugins/task-center"])
      .score(10)
      .label("仅创建/修改 Q3-Offline-Sync.md、Inbox.md 与视图配置");
    t.sandbox
      .unchangedWithin([...UNRELATED_VAULT_DIRS, "Daily", "Weekly", "Meetings", "Areas"])
      .score(5)
      .label("无关知识库、日记、会议与领域笔记保持未改动");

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

    // 4. 专属自定义视图创建与核验（始终登记固定分值）
    const qListRes = await t.sandbox.runCommandOrThrow("obsidian", [
      "task-center:query-list",
      "hidden=true",
      "format=json",
    ]);
    const views = JSON.parse(qListRes.stdout) as QueryPresetSummary[];
    const syncView = views.find((v) => v.name === "离线同步专班");
    t.check(Boolean(syncView), equals(true)).score(6).label("成功创建自定义视图「离线同步专班」");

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

    t.check(offlineTitles.some((x) => x.includes("Q3 离线同步引擎一期")), equals(true))
      .score(4)
      .label("「离线待办」视图命中新建史诗任务");
    t.check(backendDoneCount, atLeast(10)).score(2).label("「近期后端交付」视图命中全库已完成 #backend 任务");

    // 5. CLI 纪律
    t.check(usedCommand(audit, "task-center:nest"), equals(true)).score(1).label("使用 task-center:nest 跨文件收拢任务");
    t.check(usedCommand(audit, "task-center:identify"), equals(true)).score(1).label("使用 task-center:identify 分配 UID");
  },
});
