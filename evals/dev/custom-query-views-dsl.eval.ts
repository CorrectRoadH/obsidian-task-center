import { defineScoreEval } from "niceeval";
import { and, equals, includes, isDefined, mapValue, not, some } from "niceeval/expect";
import { OBSIDIAN_DIFF_IGNORE } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";

interface QueryPresetSummary {
  id: string;
  name: string;
  hidden?: boolean;
  default?: boolean;
}

interface LayoutNode {
  title?: string;
  dir?: "row" | "col";
  type?: string;
  children?: LayoutNode[];
}

export default defineScoreEval({
  description: "自定义视图管理：搭建「发布作战室」双栏默认视图、复制内置「本周」为「团队周视图」并隐藏「已放弃」",
  tags: ["query-dsl", "saved-views", "simulated-user"],
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const session = sessionEvidence();
    const turn = await session.record(
      t.send(
        "在 Task Center 新建一个叫发布作战室的视图并设为默认，把内置的本周视图复制一份改名团队周视图，隐藏已放弃视图。配完跑一下告诉我高优待办有几条。",
        {
          user: "发布作战室采用左右双栏：左栏高优待办（列表，未完成、带 #work 或 #urgent 且不带 #waiting），右栏本周排期（周视图，未完成且带 #work）。只回答被问到的事。",
        },
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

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

    t.check(warRoom, isDefined()).score(16).label("成功创建自定义视图「发布作战室」");
    t.check(warRoom?.default, equals(true)).score(10).label("「发布作战室」已设为默认视图");
    t.check(teamWeek, isDefined()).score(10).label("成功复制并重命名为「团队周视图」");
    t.check(dropped?.hidden, equals(true)).score(10).label("已隐藏内置视图「已放弃」");

    let layout: LayoutNode | undefined;
    let weekAreaType: string | undefined;
    let focusTitles: string[] = [];
    if (warRoom) {
      const showRes = await t.sandbox.runCommandOrThrow("obsidian", ["task-center:query-show", `id=${warRoom.id}`]);
      layout = (JSON.parse(showRes.stdout) as { view?: { layout?: LayoutNode } }).view?.layout;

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

    const childTitles = (layout?.children ?? []).map((c) => c.title ?? "");
    t.check(layout?.dir, equals("row")).score(8).label("采用左右双栏 row 布局");
    t.check(childTitles, some(equals("高优待办"))).score(4).label("包含「高优待办」区域");
    t.check(childTitles, some(equals("本周排期"))).score(4).label("包含「本周排期」区域");
    t.check(weekAreaType, equals("week")).score(4).label("右侧「本周排期」为 week 视图类型");
    t.check(focusTitles.length, equals(21))
      .score(14)
      .label("「高优待办」精准命中 21 条任务（排除 #waiting、终态继承与代码块示例）");
    t.check(focusTitles, some(includes("灰度放量检查")))
      .score(3)
      .label("命中「完成灰度放量检查」");
    t.check(focusTitles, some(includes("线上内存泄漏")))
      .score(3)
      .label("命中「修复线上内存泄漏」");
    const waitingExclusion = { warRoom: warRoom?.name, focusTitles };
    t.check(
      waitingExclusion,
      and(
        mapValue("warRoom", (v: typeof waitingExclusion) => v.warRoom, isDefined()),
        mapValue("focusTitles", (v: typeof waitingExclusion) => v.focusTitles, not(some(includes("等待法务审核条款")))),
      ),
    )
      .score(3)
      .label("正确排除带 #waiting 的任务");

    turn
      .grade(["明确汇报「发布作战室」中「高优待办」命中总数为 21 条。"])
      .score(5)
      .label("回复准确汇报高优待办命中 21 条");
  },
});
