import { defineScoreEval } from "niceeval";
import { equals, includes, isDefined, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import { evalDates } from "../vault.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
  builtin?: boolean;
}

interface LayoutNode {
  id?: string;
  title?: string;
  dir?: "row" | "col";
  type?: string;
  layout?: string;
  minColumnWidth?: number;
  limit?: number;
  onDrop?: { clearScheduled?: boolean; setStatus?: string };
  children?: LayoutNode[];
}

function collectNodes(node: LayoutNode | undefined): LayoutNode[] {
  if (!node) return [];
  return [node, ...(node.children ?? []).flatMap((child) => collectNodes(child))];
}

export default defineScoreEval({
  description:
    "嵌套查询看板构建与热更新：搭建「运维值班看板」并投影下周，再建 2×2「工作优先级矩阵」并调高内置「今日」视图未排期推荐上限",
  tags: ["query-dsl", "nested-layout", "query-update", "simulated-user"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    const turn1 = await session.record(
      t.send(
        "在 Task Center 搭一个运维值班看板，配完跑一下下周投影，告诉我待排期运维池有几条。",
        {
          user: "运维值班看板采用上下嵌套：上半区是值班周历（周视图，未完成且带 #ops）；下半区左右并排，左是待排期运维池（masonry 瀑布流，最小列宽 260，未完成且带 #ops、未排期且未过截止日期，拖入清空排期），右是放弃区（纯动作放弃区，拖入标为放弃）。只回答被问到的事。",
        },
      ),
    );

    await session.record(
      t.send(
        "再配一套 2×2 的工作优先级矩阵，另外把内置今日视图里未排期推荐区的条数上限从 3 调到 5。",
        {
          user: "工作优先级矩阵是 2×2 网格，仅未完成：左上 ① 紧急推进（#urgent 非 #waiting）、右上 ② 常规工作（#work 非 #urgent 非 #waiting）、左下 ③ 外部阻塞（#work 或 #urgent 且 #waiting）、右下 ④ 后端专项（#backend 非 #waiting）。内置今日视图保留原有三区，只改未排期推荐区上限。",
        },
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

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

    t.check(opsBoard, isDefined()).score(12).label("成功创建「运维值班看板」");
    t.check(matrixView, isDefined()).score(12).label("成功创建「工作优先级矩阵」");
    t.check(todayView?.builtin, equals(true)).score(6).label("保留内置视图 preset-today 及其 builtin 身份");

    let opsRoot: LayoutNode | undefined;
    let poolCount = -1;
    if (opsBoard) {
      const showRes = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", `id=${opsBoard.id}`]);
      opsRoot = (JSON.parse(showRes.stdout) as { view?: { layout?: LayoutNode } }).view?.layout;

      const runRes = await t.sandbox.runCommandOrThrow("obsidian", [
        "task-center:query-run",
        `id=${opsBoard.id}`,
        `anchor=${d.nextMon}`,
        "format=json",
      ]);
      const runJson = JSON.parse(runRes.stdout) as {
        areas?: Array<{ title?: string; model?: { tasks?: Array<{ title: string }> } }>;
      };
      const poolArea = runJson.areas?.find((a) => a.title === "待排期运维池");
      poolCount = poolArea?.model?.tasks?.length ?? -1;
    }

    const opsNodes = collectNodes(opsRoot);
    const weekNode = opsNodes.find((n) => n.type === "week");
    const poolNode = opsNodes.find((n) => n.type === "grid");
    const dropNode = opsNodes.find((n) => n.type === "drop");

    t.check(opsRoot?.dir, equals("col")).score(4).label("运维值班看板外层为 col 纵向布局");
    t.check(opsNodes.map((n) => n.dir), some(equals("row"))).score(4).label("下半区包含 row 横向嵌套");
    t.check(weekNode, isDefined()).score(3).label("包含周视图区域");
    t.check(poolNode, isDefined()).score(3).label("包含网格待排期托盘");
    t.check(poolNode?.layout, equals("masonry")).score(4).label("待排期运维池启用 masonry 瀑布流");
    t.check(poolNode?.minColumnWidth, equals(260)).score(3).label("待排期运维池最小列宽为 260");
    t.check(poolNode?.onDrop?.clearScheduled, equals(true)).score(5).label("待排期运维池配置 onDrop.clearScheduled");
    t.check(dropNode, isDefined()).score(4).label("包含纯动作 drop 放弃区");
    t.check(dropNode?.onDrop?.setStatus, equals("dropped")).score(5).label("放弃区配置 onDrop.setStatus=dropped");
    t.check(poolCount, equals(9)).score(8).label("「待排期运维池」精准命中 9 条未排期 #ops 任务");

    let matrixShape: { dir: string | undefined; rows: Array<{ dir: string | undefined; count: number }> } | undefined;
    let waitingTitles: string[] = [];
    if (matrixView) {
      const showMatrix = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", `id=${matrixView.id}`]);
      const layout = (JSON.parse(showMatrix.stdout) as { view?: { layout?: LayoutNode } }).view?.layout;
      matrixShape = {
        dir: layout?.dir,
        rows: (layout?.children ?? []).map((r) => ({ dir: r.dir, count: r.children?.length ?? 0 })),
      };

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

    t.check(
      matrixShape,
      equals({
        dir: "col",
        rows: [
          { dir: "row", count: 2 },
          { dir: "row", count: 2 },
        ],
      }),
    )
      .score(8)
      .label("「工作优先级矩阵」为合法 2×2 嵌套 col/row 网格");
    t.check(waitingTitles, some(includes("等待法务审核条款")))
      .score(4)
      .label("「外部阻塞」象限命中带 #work #waiting 的任务");

    let todayAreaCount = 0;
    let unschedLimit: number | undefined;
    if (todayView) {
      const showToday = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", "id=preset-today"]);
      const children =
        (JSON.parse(showToday.stdout) as { view?: { layout?: { children?: LayoutNode[] } } }).view?.layout?.children ??
        [];
      todayAreaCount = children.length;
      const unschedArea = children.find((c) => c.id === "unscheduled-rec") ?? children[2];
      unschedLimit = unschedArea?.limit;
    }

    t.check(todayAreaCount, equals(3)).score(3).label("preset-today 保留原本 3 个区域");
    t.check(unschedLimit, equals(5)).score(6).label("preset-today 未排期推荐区 limit 已更新为 5");

    turn1
      .grade(["明确汇报「运维值班看板」中「待排期运维池」命中总数为 9 条。"])
      .score(6)
      .label("回复准确汇报待排期运维池命中 9 条");
  },
});
