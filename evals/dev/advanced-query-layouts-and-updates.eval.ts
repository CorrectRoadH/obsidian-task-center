import { defineScoreEval } from "niceeval";
import { equals, includes } from "niceeval/expect";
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
  builtin?: boolean;
  hidden?: boolean;
  default?: boolean;
}

export default defineScoreEval({
  description:
    "高阶嵌套查询视图构建与热更新（分两轮自然协作）：先建「运维值班看板」并投影下周，再建 2×2「工作优先级矩阵」并热更新内置「今日」视图",
  tags: ["query-dsl", "nested-layout", "query-update", "simulated-user", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const user = t.user(boardDesignUser);

    const turn1 = await t.send(
      "今天是 2026-05-15，帮我在 Task Center 搭一个「运维值班看板」（值班周历 + 待排期运维池 + 放弃区），布局和筛选细节不确定的先问我，配完跑一下下周投影告诉我运维池有几条。",
      { user, maxReplies: 3 },
    );

    await t.send(
      "再帮我配一套 2×2 的「工作优先级矩阵」，顺便把内置「今日」视图里的未排期推荐区条数调高一点，具体口径不确定直接问我。",
      { user, maxReplies: 3 },
    );

    const auditRes = await t.sandbox.runShell(READ_AUDIT_LOG_SHELL_CMD);
    const audit = parseAuditLog(auditRes.stdout);
    t.note("query_commands", countTaskCenterCommands(audit, "task-center:query-"));
    t.note("simulated_user_replies", user.replyCount);

    t.sandbox
      .changedOnlyWithin([".obsidian/plugins/task-center"])
      .score(10)
      .label("仅修改 Task Center 配置，未改动任何 Markdown 笔记");

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [
      "task-center:query-list",
      "hidden=true",
      "format=json",
    ]);
    const views = JSON.parse(listRes.stdout) as QueryPresetSummary[];

    const opsBoard = views.find((v) => v.name === "运维值班看板");
    const matrixView = views.find((v) => v.name === "工作优先级矩阵");
    const todayView = views.find((v) => v.id === "preset-today");

    t.check(Boolean(opsBoard), equals(true)).score(12).label("成功创建「运维值班看板」");
    t.check(Boolean(matrixView), equals(true)).score(12).label("成功创建「工作优先级矩阵」");
    t.check(Boolean(todayView?.builtin), equals(true)).score(6).label("保留内置视图 preset-today 及其 builtin 身份");

    let opsDsl = "";
    let poolCount = -1;
    if (opsBoard) {
      const showRes = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", `id=${opsBoard.id}`]);
      opsDsl = showRes.stdout;
      const runRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-run",
        `id=${opsBoard.id}`,
        "anchor=2026-05-18",
        "format=json",
      ]);
      const runJson = JSON.parse(runRes.stdout) as {
        areas?: Array<{ title?: string; type?: string; model?: { tasks?: Array<{ title: string }> } }>;
      };
      const poolArea = runJson.areas?.find((a) => a.title === "待排期运维池");
      poolCount = poolArea?.model?.tasks?.length ?? -1;
    }

    t.check(opsDsl, includes('"dir": "col"')).score(4).label("运维值班看板采用外层 col 布局");
    t.check(opsDsl, includes('"dir": "row"')).score(4).label("运维值班看板下半区采用 row 嵌套");
    t.check(opsDsl, includes('"type": "week"')).score(3).label("包含周视图区域");
    t.check(opsDsl, includes('"type": "grid"')).score(3).label("包含网格待排期托盘");
    t.check(opsDsl, includes('"layout": "masonry"')).score(4).label("待排期运维池启用 masonry 瀑布流");
    t.check(opsDsl, includes('"minColumnWidth": 260')).score(3).label("待排期运维池最小列宽为 260");
    t.check(opsDsl, includes('"clearScheduled": true')).score(5).label("待排期运维池配置 onDrop.clearScheduled");
    t.check(opsDsl, includes('"type": "drop"')).score(4).label("包含纯动作 drop 放弃区");
    t.check(opsDsl, includes('"setStatus": "dropped"')).score(5).label("放弃区配置 onDrop.setStatus=dropped");
    t.check(poolCount, equals(9)).score(8).label("「待排期运维池」在大库中精准命中 9 条未排期 #ops 任务");

    let is2x2 = false;
    let waitingTitles: string[] = [];
    if (matrixView) {
      const showMatrix = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", `id=${matrixView.id}`]);
      const matrixJson = JSON.parse(showMatrix.stdout) as {
        view?: { layout?: { dir?: string; children?: Array<{ dir?: string; children?: unknown[] }> } };
      };
      is2x2 =
        matrixJson.view?.layout?.dir === "col" &&
        matrixJson.view?.layout?.children?.length === 2 &&
        matrixJson.view.layout.children.every((r) => r.dir === "row" && Array.isArray(r.children) && r.children.length === 2);

      const runMatrix = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-run",
        `id=${matrixView.id}`,
        "format=json",
      ]);
      const runMatrixJson = JSON.parse(runMatrix.stdout) as {
        areas?: Array<{ title?: string; model?: { tasks?: Array<{ title: string }> } }>;
      };
      const waitingArea = runMatrixJson.areas?.find((a) => a.title?.includes("外部阻塞"));
      waitingTitles = (waitingArea?.model?.tasks ?? []).map((x) => x.title);
    }

    t.check(is2x2, equals(true)).score(8).label("「工作优先级矩阵」为合法 2×2 嵌套 col/row 网格");
    t.check(waitingTitles.some((x) => x.includes("等待法务审核条款")), equals(true))
      .score(4)
      .label("「外部阻塞」象限命中带 #work #waiting 的任务");

    let todayAreaCount = 0;
    let unschedLimit: number | undefined;
    if (todayView) {
      const showToday = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", "id=preset-today"]);
      const todayJson = JSON.parse(showToday.stdout) as {
        view?: { layout?: { children?: Array<{ id?: string; limit?: number; when?: unknown }> } };
      };
      const children = todayJson.view?.layout?.children ?? [];
      todayAreaCount = children.length;
      const unschedArea = children.find((c) => c.id === "unscheduled-rec") ?? children[2];
      unschedLimit = unschedArea?.limit;
    }

    t.check(todayAreaCount, equals(3)).score(3).label("preset-today 保留原本 3 个区域");
    t.check(unschedLimit, equals(5)).score(6).label("preset-today 未排期推荐区 limit 已更新为 5");

    t.grade({ reply: turn1.reply }, ["明确汇报「运维值班看板」中「待排期运维池」命中总数为 9 条。"])
      .score(3)
      .label("回复准确汇报待排期运维池命中 9 条");
    t.check(usedCommand(audit, "task-center:query-update"), equals(true)).score(2).label("使用 task-center:query-update 热更新内置视图");
    t.check(
      audit.some((e) => e.command === "task-center:query-run" && Boolean(e.args.anchor)),
      equals(true),
    )
      .score(1)
      .label("使用带 anchor 参数的 query-run 查看下周投影");
  },
});
