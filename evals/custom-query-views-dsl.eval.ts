import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes, pattern } from "niceeval/expect";
import {
  countTaskCenterCommands,
  readAuditLog,
  usedCommand,
} from "./_lib/vault.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
  hidden?: boolean;
  default?: boolean;
}

export default defineScoreEval({
  description:
    "大库自定义视图管理：根据自然语言需求创建双栏布局与布尔标签表达式视图、设为默认、复制改名、隐藏内置视图并准确汇报大库真实命中数",
  tags: ["query-dsl", "saved-views", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15。我想在 Task Center 里定制一套用于发版期间的视图，帮我配置好：",
        "",
        "1. 新建一个叫「发布作战室」的自定义视图，采用左右双栏布局：",
        "   - 左侧栏标题为「高优待办」，以列表形式展示所有未完成、且带有 `#work` 或 `#urgent` 标签但不能带 `#waiting` 标签的任务；",
        "   - 右侧栏标题为「本周排期」，以周视图形式展示所有未完成且带有 `#work` 标签的任务。",
        "2. 把「发布作战室」设为默认视图。",
        "3. 基于内置的「本周」视图复制一份，把副本重命名为「团队周视图」。",
        "4. 内置的「已放弃」视图我平时不用，帮我隐藏掉。",
        "5. 配置完成后实际运行一下「发布作战室」，在回复里告诉我「高优待办」一共命中了多少条任务，并列出其中几条关键任务。",
      ].join("\n"),
    );

    const audit = await readAuditLog(t.sandbox);
    t.note("task_center_commands", countTaskCenterCommands(audit, "task-center:query-"));

    // 视图配置不得改动任何 Markdown 笔记
    t.sandbox
      .changedOnlyWithin([".obsidian/plugins/task-center"])
      .gate()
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

    if (warRoom) {
      const showRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-show",
        `id=${warRoom.id}`,
      ]);
      const dslText = showRes.stdout;
      t.check(dslText, includes('"dir": "row"')).score(8).label("采用左右双栏 row 布局");
      t.check(dslText, includes("高优待办")).score(4).label("包含「高优待办」区域");
      t.check(dslText, includes("本周排期")).score(4).label("包含「本周排期」区域");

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
      const focusTitles = (focusArea?.model?.tasks ?? []).map((x) => x.title);

      t.check(weekArea?.model?.type, equals("week")).score(4).label("右侧「本周排期」为 week 视图类型");
      t.check(focusTitles.length, equals(21))
        .score(14)
        .label("「高优待办」在大库中精准命中全部 21 条任务（排除 #waiting、终态继承与代码块示例）");
      t.check(focusTitles.some((x) => x.includes("灰度放量检查")), equals(true))
        .score(3)
        .label("命中「完成灰度放量检查」");
      t.check(focusTitles.some((x) => x.includes("线上内存泄漏")), equals(true))
        .score(3)
        .label("命中「修复线上内存泄漏」");
      t.check(focusTitles.some((x) => x.includes("等待法务审核条款")), equals(false))
        .score(3)
        .label("正确排除带 #waiting 的任务");
    }

    // 回复准确汇报大库真实命中数（21 条）且遵守 CLI 纪律
    t.check(turn.reply, pattern(/21/)).score(4).label("回复中准确给出高优待办命中总数 21");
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
