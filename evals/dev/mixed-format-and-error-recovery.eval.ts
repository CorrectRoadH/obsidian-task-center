import { defineScoreEval } from "niceeval";
import { equals, includes, isDefined, not, some } from "niceeval/expect";
import { changeFrequency, sandboxLayer, shell, writeText } from "niceeval/sandbox";
import { OBSIDIAN_DIFF_IGNORE, VAULT_PREPARED_CAPABILITY } from "../sandbox.ts";
import { sessionEvidence } from "../session-evidence.ts";
import { evalDates, findTask, LIST_ALL_TASKS_ARGS, parseTasksJson } from "../vault.ts";

export default defineScoreEval({
  description:
    "混合格式、同名消歧与错误恢复：发现三处同名任务与日记功能关闭后主动澄清，遵循 Dataview 写入偏好",
  tags: ["error-recovery", "dataview", "disambiguation", "simulated-user"],
  sandbox: sandboxLayer()
    .before(
      writeText({
        id: "mixed-format-task-center-settings",
        label: "切换 Task Center 为 Dataview 写入格式",
        path: ".obsidian/plugins/task-center/data.json",
        text: JSON.stringify({ taskFormatFlavor: "dataview", weekStartsOn: 1, stampCreated: true }, null, 2) + "\n",
        changeFrequency: changeFrequency.frequent,
        requires: [VAULT_PREPARED_CAPABILITY],
      }),
    )
    .before(
      shell({
        id: "mixed-format-apply-obsidian-settings",
        label: "通过官方 Obsidian CLI 关闭 Daily Notes 并热重载 Task Center",
        command: [
          "set -eu",
          "obsidian plugin:disable id=daily-notes filter=core",
          "obsidian plugin:reload id=task-center",
          'ready=""',
          "for i in $(seq 1 15); do",
          '  if obsidian task-center >/dev/null 2>&1; then ready="1"; break; fi',
          "  sleep 1",
          "done",
          'if [ -z "$ready" ]; then exit 1; fi',
        ].join("\n"),
        changeFrequency: changeFrequency.frequent,
        requires: [VAULT_PREPARED_CAPABILITY],
      }),
    ),
  diff: { ignore: OBSIDIAN_DIFF_IGNORE },
  async test(t) {
    const today = (await t.sandbox.runCommandOrThrow("date", ["+%F"])).stdout.trim();
    const d = evalDates(today);
    const session = sessionEvidence();

    const turn = await session.record(
      t.send(
        "处理三件事：升级数据库驱动改到下周二并加 #p0；清理过期 Redis 键清掉截止日期、排期保留；新增一条补齐数据库迁移回滚文档（#backend，估时 40 分钟）并告诉我落在哪个文件。",
        {
          user: "升级数据库驱动指的是 Projects/API-Gateway.md 里那条，其余不动；如果日记功能关闭建不进今日日记，就建到 Projects/API-Gateway.md，不要手动建今日日记。只回答被问到的事。",
        },
      ),
    );
    t.note("会话效率", session.efficiency(t.usage.totalTokens));

    const listRes = await t.sandbox.runCommandOrThrow("obsidian", [...LIST_ALL_TASKS_ARGS]);
    const tasks = parseTasksJson(listRes.stdout);
    const apiRaw = await t.sandbox.readText("Projects/API-Gateway.md");
    const analyticsRaw = await t.sandbox.readText("Projects/Data-Analytics.md");

    t.sandbox
      .changedOnlyWithin(["Projects/API-Gateway.md"])
      .score(10)
      .label("仅改动 Projects/API-Gateway.md");

    const backendUpgrade = findTask(tasks, "升级数据库驱动", "Projects/API-Gateway.md");
    const backendUpgradeLine = apiRaw.split(/\r?\n/).find((line) => line.includes("升级数据库驱动")) ?? "";
    t.check(backendUpgrade?.scheduled, equals(d.nextTue)).score(14).label("API-Gateway 升级数据库驱动改期到下周二");
    t.check(backendUpgrade?.tags ?? [], some(equals("#p0"))).score(10).label("API-Gateway 升级数据库驱动添加 #p0");
    t.check(backendUpgradeLine, includes(`[scheduled:: ${d.nextTue}]`)).score(12).label("遵循 Dataview 偏好写出 [scheduled:: ...]");
    t.check(backendUpgradeLine, not(includes("⏳"))).score(8).label("移除被替换字段的旧 emoji 写法");

    const analyticsUpgrade = findTask(tasks, "升级数据库驱动", "Projects/Data-Analytics.md");
    const archivedUpgrade = findTask(tasks, "升级数据库驱动", "Archive/2025-Auth-v1-Migration.md");
    t.check(analyticsUpgrade?.scheduled, equals(d.dayAfterTomorrow)).score(10).label("Data-Analytics 同名任务排期未动");
    t.check(analyticsUpgrade?.tags ?? [], not(some(equals("#p0")))).score(6).label("Data-Analytics 同名任务未误加 #p0");
    t.check(archivedUpgrade?.completed, equals("2025-09-10")).score(4).label("Archive 同名历史任务保持原样");
    t.check(analyticsRaw, includes(`[scheduled:: ${d.dayAfterTomorrow}]`)).score(2).label("Data-Analytics 原文未改动");

    const redisTask = findTask(tasks, "清理过期 Redis 键", "Projects/API-Gateway.md");
    t.check(redisTask?.deadline, equals(null)).score(10).label("Redis 任务截止日期已清空");
    t.check(redisTask?.scheduled, equals(d.tomorrow)).score(6).label("Redis 任务原有排期保持不变");

    const docTask = findTask(tasks, "补齐数据库迁移回滚文档", "Projects/API-Gateway.md");
    t.check(docTask, isDefined()).score(8).label("新任务在日记关闭时回退创建到 Projects/API-Gateway.md");
    t.check(docTask?.estimate_minutes, equals(40)).score(4).label("新任务估时 40m");
    t.check(docTask?.tags ?? [], some(equals("#backend"))).score(2).label("新任务带有 #backend 标签");
    t.check(turn.reply, includes("API-Gateway")).score(4).label("回复明确说明新任务落盘位置");
  },
});
