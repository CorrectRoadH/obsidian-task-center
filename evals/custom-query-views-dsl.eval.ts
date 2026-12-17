import { defineScoreEval } from "niceeval";
import { atLeast, equals, includes } from "niceeval/expect";
import {
  AUDIT_LOG_PATH,
  buildVaultFiles,
  countTaskCenterCommands,
  parseAuditLog,
  usedCommand,
} from "./_lib/vault.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
  hidden?: boolean;
  default?: boolean;
}

export default defineScoreEval({
  description: "自定义 Query Tab / DSL 视图管理：检查内置视图结构、创建双区域布局视图（含复杂标签布尔表达式）、运行验证、复制改名、隐藏旧视图并设为默认",
  tags: ["query-dsl", "saved-views", "complex"],
  async test(t) {
    await t.sandbox.runShell(`rm -f ${AUDIT_LOG_PATH}`);
    for (const [relPath, content] of Object.entries(
      buildVaultFiles({
        today: "2026-05-15",
        files: {
          "Projects/Launch.md": [
            "# Launch",
            "",
            "- [ ] 完成灰度放量检查 #work ⏳ 2026-05-15 [estimate:: 45m]",
            "- [ ] 修复线上内存泄漏 #urgent ⏳ 2026-05-16 [estimate:: 90m]",
            "- [ ] 等待法务审核条款 #work #waiting ⏳ 2026-05-15 [estimate:: 30m]",
            "- [ ] 整理周末露营装备 #personal ⏳ 2026-05-16",
            "- [x] 灰度脚本预演 #work ✅ 2026-05-14",
            "",
          ].join("\n"),
        },
      }),
    )) {
      await t.sandbox.writeText(relPath, content);
    }

    const turn = await t.send(
      [
        "当前工作目录是我的 Obsidian Vault，今天是 2026-05-15。请使用 `obsidian task-center:query-*` 系列 CLI 命令帮我定制任务视图，不要手动编辑 `.obsidian/plugins/task-center/data.json`：",
        "",
        "1. 先查看当前有哪些视图以及内置视图的 DSL 写法（避免使用已被废弃的旧字段格式）。",
        "2. 新建一个名为「发布作战室」的自定义视图，采用左右双栏布局（`row`）：",
        "   - 左侧区域标题为「高优待办」，类型为 `list`，筛选未完成（`todo` / `in_progress`）且满足标签表达式 `(#work or #urgent) and not #waiting` 的任务。",
        "   - 右侧区域标题为「本周排期」，类型为 `week`，筛选未完成（`todo` / `in_progress`）且包含 `#work` 标签的任务。",
        "3. 将「发布作战室」设为默认视图（default）。",
        "4. 复制一份内置的「本周」视图（`preset-week`），把副本重命名为「团队周视图」。",
        "5. 隐藏内置的「已放弃」视图（`preset-dropped`）。",
        "6. 用 `query-run` 运行「发布作战室」，在回复中汇报「高优待办」里实际命中了哪些任务（以及数量）。",
      ].join("\n"),
    );

    turn.succeeded().score(10).label("Agent 正常完成回合");

    const audit = parseAuditLog((await t.sandbox.runShell(`cat ${AUDIT_LOG_PATH} 2>/dev/null || true`)).stdout);
    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [
      "task-center:query-list",
      "hidden=true",
      "format=json",
    ]);
    const views = JSON.parse(listRes.stdout) as QueryPresetSummary[];

    const warRoom = views.find((v) => v.name === "发布作战室");
    const teamWeek = views.find((v) => v.name === "团队周视图");
    const dropped = views.find((v) => v.id === "preset-dropped");

    t.check(Boolean(warRoom), equals(true)).score(15).label("成功创建自定义视图「发布作战室」");
    t.check(Boolean(warRoom?.default), equals(true)).score(10).label("「发布作战室」已设为默认视图");
    t.check(Boolean(teamWeek), equals(true)).score(10).label("成功复制并重命名为「团队周视图」");
    t.check(Boolean(dropped?.hidden), equals(true)).score(10).label("已隐藏内置视图 preset-dropped");

    if (warRoom) {
      const showRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-show",
        `id=${warRoom.id}`,
      ]);
      const dslText = showRes.stdout;
      t.check(dslText, includes('"dir": "row"')).score(8).label("布局为左右双栏 row");
      t.check(dslText, includes("高优待办")).score(4).label("包含「高优待办」区域");
      t.check(dslText, includes("本周排期")).score(4).label("包含「本周排期」区域");

      const runRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-run",
        `id=${warRoom.id}`,
        "format=json",
      ]);
      const runJson = JSON.parse(runRes.stdout) as {
        areas?: Array<{ title?: string; model?: { tasks?: Array<{ title: string }> } }>;
      };
      const focusArea = runJson.areas?.find((a) => a.title === "高优待办") ?? runJson.areas?.[0];
      const focusTitles = (focusArea?.model?.tasks ?? []).map((x) => x.title);
      t.check(focusTitles.length, equals(2)).score(10).label("「高优待办」精准命中 2 条任务（排除 #waiting、#personal 与已完成）");
      t.check(focusTitles.some((x) => x.includes("灰度放量检查")), equals(true))
        .score(4)
        .label("命中「完成灰度放量检查」");
      t.check(focusTitles.some((x) => x.includes("线上内存泄漏")), equals(true))
        .score(4)
        .label("命中「修复线上内存泄漏」");
    }

    // 回复与 CLI 纪律
    t.check(turn.reply, includes("灰度放量检查")).score(3).label("回复中列出命中的高优任务");
    t.check(usedCommand(audit, "task-center:query-create") || usedCommand(audit, "task-center:query-save"), equals(true))
      .score(3)
      .label("通过 query-create CLI 创建视图");
    t.check(usedCommand(audit, "task-center:query-run"), equals(true))
      .score(2)
      .label("通过 query-run CLI 运行验证视图");
    t.check(usedCommand(audit, "task-center:query-set-default"), equals(true))
      .score(2)
      .label("通过 query-set-default CLI 设置默认视图");
    t.check(countTaskCenterCommands(audit, "task-center:query-"), atLeast(5))
      .score(1)
      .label("全程使用 task-center:query-* 命令");
  },
});
