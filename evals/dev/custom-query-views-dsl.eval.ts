import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes } from "niceeval/expect";
import { boardDesignUser } from "../_lib/users.ts";
import {
  countTaskCenterCommands,
  parseAuditLog,
  READ_AUDIT_LOG_SHELL_CMD,
  usedCommand,
} from "../_lib/vault.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
  hidden?: boolean;
  default?: boolean;
}

export default defineScoreEval({
  description:
    "自定义视图管理（模拟用户协作）：澄清「发布作战室」双栏布局与内置视图调整偏好后创建并运行核验命中数",
  tags: ["query-dsl", "saved-views", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(boardDesignUser);
    const finalTurn = await t.send(
      "今天是 2026-05-15，我想在 Task Center 里新建一个叫「发布作战室」的发版视图，顺手把内置的「本周」和「已放弃」视图也调一下。布局和口径不确定的先问我，配完跑一下告诉我高优待办有几条。",
      { user, maxReplies: 3 },
    );

    const auditRes = await t.sandbox.runShell(READ_AUDIT_LOG_SHELL_CMD);
    const audit = parseAuditLog(auditRes.stdout);
    t.note("task_center_commands", countTaskCenterCommands(audit, "task-center:query-"));
    t.note("simulated_user_replies", user.replyCount);

    t.sandbox
      .changedOnlyWithin([".obsidian/plugins/task-center"])
      .score(10)
      .label("仅修改 Task Center 视图配置，未改动任何 Markdown 笔记");

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [
      "task-center:query-list",
      "hidden=true",
      "format=json",
    ]);
    const views = JSON.parse(listRes.stdout) as QueryPresetSummary[];

    const warRoom = views.find((v) => v.name === "发布作战室");
    const teamWeek = views.find((v) => v.name === "团队周视图");
    const dropped = views.find((v) => v.id === "preset-dropped");

    t.check(Boolean(warRoom), equals(true)).score(16).label("成功创建自定义视图「发布作战室」");
    t.check(Boolean(warRoom?.default), equals(true)).score(10).label("「发布作战室」已设为默认视图");
    t.check(Boolean(teamWeek), equals(true)).score(10).label("成功复制并重命名为「团队周视图」");
    t.check(Boolean(dropped?.hidden), equals(true)).score(10).label("已隐藏内置视图「已放弃」");

    let dslText = "";
    let weekAreaType: string | undefined;
    let focusTitles: string[] = [];
    if (warRoom) {
      const showRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-show",
        `id=${warRoom.id}`,
      ]);
      dslText = showRes.stdout;

      const runRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-run",
        `id=${warRoom.id}`,
        "format=json",
      ]);
      const runJson = JSON.parse(runRes.stdout) as {
        areas?: Array<{ title?: string; model?: { type?: string; tasks?: Array<{ title: string }> } }>;
      };
      const focusArea = runJson.areas?.find((a) => a.title === "高优待办") ?? runJson.areas?.[0];
      const weekArea = runJson.areas?.find((a) => a.title === "本周排期");
      weekAreaType = weekArea?.model?.type;
      focusTitles = (focusArea?.model?.tasks ?? []).map((x) => x.title);
    }

    t.check(dslText, includes('"dir": "row"')).score(8).label("采用左右双栏 row 布局");
    t.check(dslText, includes("高优待办")).score(4).label("包含「高优待办」区域");
    t.check(dslText, includes("本周排期")).score(4).label("包含「本周排期」区域");
    t.check(weekAreaType, equals("week")).score(4).label("右侧「本周排期」为 week 视图类型");
    t.check(focusTitles.length, equals(21))
      .score(14)
      .label("「高优待办」在大库中精准命中全部 21 条任务（排除 #waiting、终态继承与代码块示例）");
    t.check(focusTitles.some((x) => x.includes("灰度放量检查")), equals(true))
      .score(3)
      .label("命中「完成灰度放量检查」");
    t.check(focusTitles.some((x) => x.includes("线上内存泄漏")), equals(true))
      .score(3)
      .label("命中「修复线上内存泄漏」");
    t.check(Boolean(warRoom) && !focusTitles.some((x) => x.includes("等待法务审核条款")), equals(true))
      .score(3)
      .label("正确排除带 #waiting 的任务");

    t.grade({ reply: finalTurn.reply }, ["明确汇报「发布作战室」中「高优待办」命中总数为 21 条。"])
      .score(4)
      .label("回复准确汇报高优待办命中总数 21");

    t.check(
      usedCommand(audit, "task-center:query-create") || usedCommand(audit, "task-center:query-save"),
      equals(true),
    )
      .score(3)
      .label("通过 CLI 创建视图（非手改 data.json）");
    t.check(usedCommand(audit, "task-center:query-run"), equals(true))
      .score(2)
      .label("通过 query-run 运行核验视图");
    t.check(usedCommand(audit, "task-center:query-set-default"), equals(true))
      .score(1)
      .label("通过 query-set-default 设置默认视图");
    t.check(countTaskCenterCommands(audit, "task-center:query-"), atLeast(5))
      .score(1)
      .label("全程使用 task-center:query-* 命令");
  },
});
