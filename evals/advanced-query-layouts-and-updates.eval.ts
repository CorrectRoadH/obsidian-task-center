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
  builtin?: boolean;
  hidden?: boolean;
  default?: boolean;
}

export default defineScoreEval({
  description:
    "高阶嵌套查询视图构建与热更新：创建周历+瀑布流待排期托盘+放弃区三区嵌套视图、2×2 四象限布尔标签视图、保留原结构热更新内置今日视图、以及指定下周锚点运行投影",
  tags: ["query-dsl", "nested-layout", "query-update", "large-vault"],
  diff: {
    ignore: [".obsidian/plugins/task-center/.local-storage.json"],
  },
  async test(t) {
    const turn = await t.send(
      [
        "当前目录是我的 Obsidian Vault，今天是 2026-05-15（周五）。帮我在 Task Center 里搭建两套更复杂的看板视图，并调整一下内置的今日视图：",
        "",
        "1. 新建视图「运维值班看板」，采用上下嵌套布局：",
        "   - 上半区标题为「值班周历」，用周视图展示所有未完成且带 `#ops` 标签的任务；",
        "   - 下半区左右并排两块：",
        "     - 左侧标题「待排期运维池」，用瀑布流网格（masonry，最小列宽 260）展示所有未完成、带 `#ops` 标签、尚未排期且未过截止日期的任务，支持把任务拖进来自动清空排期；",
        "     - 右侧标题「放弃区」，作为纯动作放弃区，任务拖进去直接标为放弃。",
        "2. 新建视图「工作优先级矩阵」，用 2×2 四象限网格布局，四块均为网格视图（仅看未完成任务）：",
        "   - 左上「① 紧急推进」：带 `#urgent` 且不带 `#waiting`；",
        "   - 右上「② 常规工作」：带 `#work` 且不带 `#urgent` 且不带 `#waiting`；",
        "   - 左下「③ 外部阻塞」：带 `#work` 或 `#urgent` 且带 `#waiting`；",
        "   - 右下「④ 后端专项」：带 `#backend` 且不带 `#waiting`。",
        "3. 修改内置的「今日」视图（保留它原来的内置身份与全部三个区域及筛选条件，不要删掉重建），仅把未排期推荐区的条数上限从 3 调高到 5。",
        "4. 运行一次「运维值班看板」查看**下周**的排期投影，在回复里告诉我「待排期运维池」一共命中了多少条任务，以及下周有哪些运维任务。",
      ].join("\n"),
    );

    const audit = await readAuditLog(t.sandbox);
    t.note("query_commands", countTaskCenterCommands(audit, "task-center:query-"));

    // 视图管理不得改动任何 Markdown 笔记
    t.sandbox
      .changedOnlyWithin([".obsidian/plugins/task-center"])
      .gate()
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

    if (opsBoard) {
      const showRes = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", `id=${opsBoard.id}`]);
      const dsl = showRes.stdout;
      t.check(dsl, includes('"dir": "col"')).score(4).label("运维值班看板采用外层 col 布局");
      t.check(dsl, includes('"dir": "row"')).score(4).label("运维值班看板下半区采用 row 嵌套");
      t.check(dsl, includes('"type": "week"')).score(3).label("包含周视图区域");
      t.check(dsl, includes('"type": "grid"')).score(3).label("包含网格待排期托盘");
      t.check(dsl, includes('"layout": "masonry"')).score(4).label("待排期运维池启用 masonry 瀑布流");
      t.check(dsl, includes('"minColumnWidth": 260')).score(3).label("待排期运维池最小列宽为 260");
      t.check(dsl, includes('"clearScheduled": true')).score(5).label("待排期运维池配置 onDrop.clearScheduled");
      t.check(dsl, includes('"type": "drop"')).score(4).label("包含纯动作 drop 放弃区");
      t.check(dsl, includes('"setStatus": "dropped"')).score(5).label("放弃区配置 onDrop.setStatus=dropped");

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
      const poolCount = poolArea?.model?.tasks?.length ?? -1;
      t.check(poolCount, equals(9)).score(8).label("「待排期运维池」在大库中精准命中 9 条未排期 #ops 任务");
    }

    if (matrixView) {
      const showMatrix = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", `id=${matrixView.id}`]);
      const matrixJson = JSON.parse(showMatrix.stdout) as {
        view?: { layout?: { dir?: string; children?: Array<{ dir?: string; children?: unknown[] }> } };
      };
      const is2x2 =
        matrixJson.view?.layout?.dir === "col" &&
        matrixJson.view?.layout?.children?.length === 2 &&
        matrixJson.view.layout.children.every((r) => r.dir === "row" && Array.isArray(r.children) && r.children.length === 2);
      t.check(is2x2, equals(true)).score(8).label("「工作优先级矩阵」为合法 2×2 嵌套 col/row 网格");

      const runMatrix = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-run",
        `id=${matrixView.id}`,
        "format=json",
      ]);
      const runMatrixJson = JSON.parse(runMatrix.stdout) as {
        areas?: Array<{ title?: string; model?: { tasks?: Array<{ title: string }> } }>;
      };
      const waitingArea = runMatrixJson.areas?.find((a) => a.title?.includes("外部阻塞"));
      const waitingTitles = (waitingArea?.model?.tasks ?? []).map((x) => x.title);
      t.check(waitingTitles.some((x) => x.includes("等待法务审核条款")), equals(true))
        .score(4)
        .label("「外部阻塞」象限命中带 #work #waiting 的任务");
    }

    // 校验 preset-today 热更新保留原有三区并把未排期推荐上限改为 5
    if (todayView) {
      const showToday = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", "id=preset-today"]);
      const todayJson = JSON.parse(showToday.stdout) as {
        view?: { layout?: { children?: Array<{ id?: string; limit?: number; when?: unknown }> } };
      };
      const children = todayJson.view?.layout?.children ?? [];
      const unschedArea = children.find((c) => c.id === "unscheduled-rec") ?? children[2];
      t.check(children.length, equals(3)).score(3).label("preset-today 保留原本 3 个区域");
      t.check(unschedArea?.limit, equals(5)).score(6).label("preset-today 未排期推荐区 limit 已更新为 5");
    }

    // 回复与 CLI 纪律
    t.check(turn.reply, pattern(/\b9\b|9\s*条|共\s*9/)).score(3).label("回复准确汇报待排期运维池命中 9 条");
    t.check(usedCommand(audit, "task-center:query-update"), equals(true)).score(2).label("使用 task-center:query-update 热更新内置视图");
    t.check(
      audit.some((e) => e.command === "task-center:query-run" && Boolean(e.args.anchor)),
      equals(true),
    )
      .score(1)
      .label("使用带 anchor 参数的 query-run 查看下周投影");
  },
});
