import { listOptions, outputFlags, shortcuts, validateOptions } from "./cli-options";
import type TaskCenterPlugin from "./main";
import { Plugin, CliData } from "obsidian";
import { QueryPreset } from "./types";
import {
  formatList,
  formatShow,
  formatStats,
  formatAgentBrief,
  formatReviewSummary,
  formatQueryRun,
  formatOkWrite,
  formatAdd,
  formatError,
} from "./cli";
import { TaskCenterApi, type QueryRunResult } from "./api";
import { todayISO } from "./dates";
import { parseDurationToMinutes } from "./parser";
import { resolveDateInput } from "./dates";
import { TaskWriterError } from "./writer";
import {
  createSavedViewId,
  deleteQueryPresetById,
  duplicateQueryPreset,
  normalizeQueryPreset,
  parseQueryDsl,
  renameQueryPresetById,
  setQueryPresetHiddenById,
  stringifyQueryPreset,
  upsertQueryPreset,
  visibleQueryPresets,
} from "./saved-views";

// CliData / CliFlags / CliHandler come from obsidian.d.ts (since API 1.12.2).
// CliData has an index signature of `string | 'true'` — boolean flags arrive
// as the literal string "true".
type CliArgs = CliData;
const shortcutsHelp = {
  today: "Pending tasks scheduled today",
  tomorrow: "Pending tasks scheduled tomorrow",
  week: "Pending tasks scheduled this week",
  overdue: "Pending tasks past their deadline",
  inbox: "Unscheduled pending tasks",
};

export class TaskCli {
  constructor(private readonly host: TaskCenterPlugin) {}

  // ---------- CLI registration ----------

  // US-201: register every Task Center verb to Obsidian's native CLI
  // (`registerCliHandler`, requires Obsidian 1.12.2+) — no shell wrapper,
  // no `eval` hacks, the CLI is the same surface Obsidian itself ships.
  // see USER_STORIES.md
  registerAllCliHandlers() {
    const register: Plugin["registerCliHandler"] = (command, description, flags, handler) =>
      this.host.registerCliHandler(command, description, flags, async (args) => {
        try {
          validateOptions(command, flags ?? {}, args);
          return await handler(args);
        }
        catch (error) {
          const e = error as { code?: string; hint?: string; message?: string };
          const aliases: Record<string, string> = { query_not_found: "not_found", invalid_nest: "invalid_arg", undo_diverged: "write_conflict" };
          const code = aliases[e.code ?? ""] ?? e.code ?? "invalid_arg";
          const known = ["not_found", "ambiguous_slug", "missing_arg", "invalid_arg", "invalid_date", "invalid_query", "daily_notes_missing", "daily_notes_folder_missing", "write_conflict", "nest_partial"];
          return formatError(known.includes(code) ? code : "invalid_arg", e.hint ?? e.message ?? String(error));
        }
      });
    register(
      "task-center",
      "Show Task Center CLI help",
      {},
      () => this.cliHelp(),
    );

    const filters = {
      scheduled: {
        value: "<when>",
        description:
          "today | tomorrow | yesterday | unscheduled | week | next-week | month | next-month | YYYY-MM-DD | FROM..TO",
      },
      done: { value: "<when>", description: "Completed tasks, optionally in this range" },
      overdue: { description: "Only todo tasks past their 📅" },
      "has-deadline": { description: "Only tasks with a deadline" },
      status: { value: "todo|done|dropped|in_progress", description: "Filter by status" },
      tag: {
        value: "<tag,tag>",
        description: "Tag filter (comma-separated; supports '#*象限')",
      },
      parent: { value: "<id>", description: "Children of parent id" },
      search: { value: "<text>", description: "Title substring match" },
      ...outputFlags,
    };
    register(
      "task-center:list",
      "First 20 pending by default. Use all for history. JSON preserves the full query.",
      {
        ...filters,
        today: { description: "Pending today" },
        tomorrow: { description: "Pending tomorrow" },
        week: { description: "Pending this week" },
        inbox: { description: "Unscheduled pending tasks" },
        all: { description: "Include historical statuses" },
      },
      (args) => this.cliList(args),
    );
    for (const mode of shortcuts) {
      register(`task-center:${mode}`, shortcutsHelp[mode], filters, (args) => {
        if (args[mode] !== undefined && args[mode] !== "true") throw new TaskWriterError("invalid_arg", mode);
        return this.cliList({ ...args, [mode]: "true" });
      });
    }
    register("task-center:next", "Next actions from brief (default 5)", outputFlags, async (args) => {
      const limit = args.limit === undefined ? 5 : positiveInteger(args.limit);
      const { nextActions } = await this.host.api.agentBrief({ limit });
      if (args.format === "json") return JSON.stringify(nextActions, null, 2);
      const rows = nextActions.map(t => `${t.id}  ${t.title}  ${t.reason}`);
      return args.format === "compact" ? rows.join("\n") : [`${rows.length} next actions`, ...rows].join("\n");
    });

    register(
      "task-center:show",
      "Show one task in full detail",
      {
        format: { value: "text|json", description: "Output format (default: text)" },
        ref: { value: "<path:line|hash>", description: "Task id", required: true },
      },
      (args) => this.cliShow(args),
    );

    register(
      "task-center:stats",
      "Estimate accuracy + tag distribution (rolling window)",
      {
        days: { value: "<n>", description: "Rolling window in days (default 7)" },
        group: { value: "<prefix>", description: "Aggregate tags by substring (e.g. 象限)" },
        from: { value: "<YYYY-MM-DD>", description: "Explicit period start" },
        to: { value: "<YYYY-MM-DD>", description: "Explicit period end" },
        format: { value: "text|json", description: "Output format (default: text)" },
      },
      (args) => this.cliStats(args),
    );

    register(
      "task-center:brief",
      "Agent brief: today status + executable next actions",
      {
        today: { value: "<YYYY-MM-DD>", description: "Override today's date" },
        limit: { value: "<n>", description: "Max tasks per section (default 5)" },
        format: { value: "text|json", description: "Output format (default: text)" },
      },
      (args) => this.cliBrief(args),
    );

    register(
      "task-center:review",
      "Review mode: today/week completion, abandonment, delay, estimate accuracy, grouping",
      {
        today: { value: "<YYYY-MM-DD>", description: "Override today's date" },
        days: { value: "<n>", description: "Rolling week window in days (default 7)" },
        limit: { value: "<n>", description: "Sample tasks per bucket (default 5)" },
        format: { value: "text|json", description: "Output format (default: text)" },
      },
      (args) => this.cliReview(args),
    );

    register(
      "task-center:schedule",
      "Set or clear ⏳ scheduled date on a task",
      {
        ref: { value: "<id>", description: "Task id", required: true },
        date: { value: "<YYYY-MM-DD|null>", description: "'null' clears the date" },
      },
      (args) => this.cliSchedule(args),
    );

    register(
      "task-center:deadline",
      "Set or clear 📅 deadline on a task",
      {
        ref: { value: "<id>", description: "Task id", required: true },
        date: { value: "<YYYY-MM-DD|null>", description: "'null' clears the date" },
      },
      (args) => this.cliDeadline(args),
    );

    register(
      "task-center:actual",
      "Set or add actual minutes ([actual:: Nm]) on a task",
      {
        ref: { value: "<id>", description: "Task id", required: true },
        minutes: { value: "<Nm|+Nm>", description: "30m, 1h, +15m (additive)" },
      },
      (args) => this.cliActual(args),
    );

    register(
      "task-center:estimate",
      "Set or clear [estimate:: Nm] on a task",
      {
        ref: { value: "<id>", description: "Task id", required: true },
        minutes: { value: "<Nm|null>", description: "'null' clears" },
      },
      (args) => this.cliEstimate(args),
    );

    register(
      "task-center:done",
      "Mark a task done (✅ today unless at= given)",
      {
        ref: { value: "<id>", description: "Task id", required: true },
        at: { value: "<YYYY-MM-DD>", description: "Override completion date" },
      },
      (args) => this.cliDone(args),
    );

    register(
      "task-center:undone",
      "Unmark a task (remove ✅ and reset checkbox)",
      {
        ref: { value: "<id>", description: "Task id", required: true },
      },
      (args) => this.cliUndone(args),
    );

    register(
      "task-center:abandon",
      "Mark a task abandoned ([-] + ❌ today; children cascade)",
      {
        ref: { value: "<id>", description: "Task id", required: true },
      },
      (args) => this.cliAbandon(args, "abandoned"),
    );

    // Deprecated alias kept for backward compatibility — `abandon` is the
    // preferred verb (matches README's `[-] ❌` = "Abandoned" terminology).
    register(
      "task-center:drop",
      "Alias for task-center:abandon (deprecated)",
      {
        ref: { value: "<id>", description: "Task id", required: true },
      },
      (args) => this.cliAbandon(args, "dropped"),
    );

    register(
      "task-center:add",
      "Create a new task line",
      {
        text: { value: "<text>", description: "Task title", required: true },
        to: { value: "<path>", description: "Target file (default: today's daily note)" },
        tag: { value: "<tag,tag>", description: "Comma-separated tags" },
        scheduled: { value: "<YYYY-MM-DD>", description: "⏳ scheduled date" },
        deadline: { value: "<YYYY-MM-DD>", description: "📅 deadline" },
        estimate: { value: "<Nm>", description: "[estimate:: Nm]" },
        parent: { value: "<id>", description: "Nest under this parent task" },
        "stamp-created": {
          value: "true|false",
          description: "Override the stampCreated setting for this one add",
        },
      },
      (args) => this.cliAdd(args),
    );

    register(
      "task-center:tag",
      "Add or remove a tag on a task",
      {
        ref: { value: "<id>", description: "Task id", required: true },
        tag: { value: "<tag>", description: "Tag (with or without leading #)" },
        remove: { description: "Remove instead of add" },
      },
      (args) => this.cliTag(args),
    );

    register(
      "task-center:nest",
      "Move a task (and its subtree) to become a subtask of another (works cross-file)",
      {
        ref: { value: "<id>", description: "Task to move", required: true },
        under: { value: "<id>", description: "New parent task id", required: true },
      },
      (args) => this.cliNest(args),
    );

    register(
      "task-center:rename",
      "Rename a task title (preserves all metadata)",
      {
        ref: { value: "<id>", description: "Task id", required: true },
        title: { value: "<text>", description: "New title text", required: true },
      },
      (args) => this.cliRename(args),
    );

    register(
      "task-center:query-list",
      "List saved query presets",
      {
        hidden: { description: "Include hidden presets" },
        format: { value: "text|json", description: "Output format (default: text)" },
      },
      (args) => this.cliQueryList(args),
    );

    register(
      "task-center:query-show",
      "Show one saved query preset as DSL",
      {
        id: { value: "<preset-id>", description: "Saved query preset id", required: true },
      },
      (args) => this.cliQueryShow(args),
    );

    register(
      "task-center:query-run",
      "Run a saved query preset and render its view",
      {
        id: { value: "<preset-id>", description: "Saved query preset id", required: true },
        view: { value: "list|week|month", description: "Temporary view override" },
        anchor: { value: "YYYY-MM-DD", description: "Date anchor for week/month projection" },
        format: { value: "text|json", description: "Output format (default: text)" },
      },
      (args) => this.cliQueryRun(args),
    );

    // VAL-CLI-006: query-create is an alias that reuses the same QueryPreset
    // create implementation as query-save (stable id, invalid_query rejection).
    register(
      "task-center:query-save",
      "Create a saved query preset from DSL JSON",
      {
        dsl: { value: "<json>", description: "Query preset DSL as JSON", required: true },
      },
      (args) => this.cliQuerySave(args),
    );

    register(
      "task-center:query-create",
      "Create a saved query preset from DSL JSON (alias for query-save)",
      {
        dsl: { value: "<json>", description: "Query preset DSL as JSON", required: true },
      },
      (args) => this.cliQuerySave(args),
    );

    register(
      "task-center:query-update",
      "Replace an existing saved query preset from DSL JSON",
      {
        id: { value: "<preset-id>", description: "Saved query preset id", required: true },
        dsl: { value: "<json>", description: "Query preset DSL as JSON", required: true },
      },
      (args) => this.cliQueryUpdate(args),
    );

    register(
      "task-center:query-rename",
      "Rename a saved query preset",
      {
        id: { value: "<preset-id>", description: "Saved query preset id", required: true },
        name: { value: "<name>", description: "New display name", required: true },
      },
      (args) => this.cliQueryRename(args),
    );

    register(
      "task-center:query-copy",
      "Duplicate a saved query preset",
      {
        id: { value: "<preset-id>", description: "Source preset id", required: true },
        name: { value: "<name>", description: "Optional copied preset name" },
      },
      (args) => this.cliQueryCopy(args),
    );

    register(
      "task-center:query-hide",
      "Hide or unhide a saved query preset",
      {
        id: { value: "<preset-id>", description: "Saved query preset id", required: true },
        hidden: { value: "true|false", description: "Whether the preset should be hidden", required: true },
      },
      (args) => this.cliQueryHide(args),
    );

    register(
      "task-center:query-delete",
      "Delete a saved query preset",
      {
        id: { value: "<preset-id>", description: "Saved query preset id", required: true },
      },
      (args) => this.cliQueryDelete(args),
    );

    register(
      "task-center:query-set-default",
      "Set or clear the default saved query preset",
      {
        id: { value: "<preset-id|null>", description: "Preset id or null to clear", required: true },
      },
      (args) => this.cliQuerySetDefault(args),
    );
  }

  // ---------- CLI verb implementations ----------
  //
  // Each handler converts native Obsidian CLI args → TaskCenterApi call →
  // returns human-readable text (greppable, first column always an id).

  private cliHelp(): string {
    return [
      "Task Center CLI",
      "",
      "Task verbs:",
      "  add creates a new task on each run; actual +/- applies the delta on each run. Check show/list before retrying.",
      "  list defaults to 20 pending tasks. Use list all for history. JSON keeps the full query.",
      ...shortcuts.map(mode => `  task-center:${mode} [list filters] — ${shortcutsHelp[mode]}`),
      "  task-center:next [limit=<positive integer>] [format=text|compact|json]",
      "  task-center:list [today|tomorrow|week|inbox|all|done] [scheduled=today|tomorrow|yesterday|unscheduled|week|next-week|month|next-month|YYYY-MM-DD|FROM..TO] [done=<date|range>] [overdue=true|false] [has-deadline=true|false] [parent=<task-id>] [search=<text>] [limit=<positive integer>] [status=todo|done|dropped|in_progress] [tag=#work] [format=text|compact|json]",
      "  task-center:show ref=<task-id> [format=json]",
      "  task-center:add text=<text> [to=<path>] [tag=#work,#home] [scheduled=YYYY-MM-DD] [deadline=YYYY-MM-DD] [estimate=30m] [parent=<task-id>] [stamp-created=true|false]",
      "  task-center:schedule ref=<task-id> date=<YYYY-MM-DD|null>",
      "  task-center:deadline ref=<task-id> date=<YYYY-MM-DD|null>",
      "  task-center:done ref=<task-id> [at=YYYY-MM-DD]",
      "  task-center:undone ref=<task-id>",
      "  task-center:abandon ref=<task-id>",
      "  task-center:drop ref=<task-id> (alias of abandon)",
      "  task-center:actual ref=<task-id> minutes=<30m|1h30m|+15m|-15m>",
      "  task-center:estimate ref=<task-id> minutes=<30m|null>",
      "  task-center:tag ref=<task-id> tag=<#tag> [remove=true|false]",
      "  task-center:nest ref=<task-id> under=<parent-task-id>",
      "  task-center:rename ref=<task-id> title=<new-title>",
      "  task-center:stats [from=<date>] [to=<date>] [days=7] [group=象限] [format=json]",
      "  task-center:brief [today=<date>] [limit=<positive integer>] [format=json]",
      "  task-center:review [today=<date>] [limit=<positive integer>] [days=7] [format=json]",
      "",
      "Query Tab verbs:",
      "  task-center:query-list [hidden=true] [format=json]",
      "  task-center:query-show id=<tab-id>",
      "  task-center:query-run id=<tab-id> [view=list|week|month] [anchor=YYYY-MM-DD] [format=json]",
      "  task-center:query-create dsl=<json>",
      "  task-center:query-save dsl=<json>",
      "  task-center:query-update id=<tab-id> dsl=<json>",
      "    Replaces the layout. Start with query-show and edit the full DSL.",
      "    Grid options: layout=regular|masonry, minColumnWidth (px), gap (px).",
      "    These affect the board only. query-run keeps the configured sort order.",
      "  task-center:query-rename id=<tab-id> name=<name>",
      "  task-center:query-copy id=<tab-id> [name=<name>]",
      "  task-center:query-hide id=<tab-id> hidden=true|false",
      "  task-center:query-delete id=<tab-id>",
      "  task-center:query-set-default id=<tab-id|null>",
      "",
      "Companion AI skill:",
      "  npx skills add CorrectRoadH/obsidian-task-center",
    ].join("\n");
  }

  // US-205: `list` defaults to human-readable text — `format=json` is opt-in,
  //          never the default. Same convention applies to `stats` below.
  // US-202: text rows always start with the stable id (`path:Lnnn`) at
  //          column 0 so `grep`, `awk`, `cut` work without parsing further.
  // US-212: `parent=<id>` filter surfaces the children of one parent
  //          (filterTasks branch in cli.ts handles the actual narrowing).
  // see USER_STORIES.md
  private async cliList(input: CliArgs): Promise<string> {
    const args = listOptions(input);
    const filters: Parameters<TaskCenterApi["list"]>[0] = {};
    if (args.scheduled) filters.scheduled = args.scheduled;
    if (args.done) filters.done = args.done;
    filters.overdue = booleanArg(args.overdue);
    filters.hasDeadline = booleanArg(args["has-deadline"]);
    if (args.status && !["todo", "done", "dropped", "in_progress"].includes(args.status)) throw new TaskWriterError("invalid_arg", "status=todo|done|dropped|in_progress");
    if (args.status) filters.status = args.status as "todo" | "done" | "dropped" | "in_progress";
    if (args.tag) filters.tag = splitList(args.tag);
    if (args.parent) filters.parent = args.parent;
    if (args.search) filters.search = args.search;
    const limit = args.limit === undefined ? undefined : positiveInteger(args.limit);
    const matches = await this.host.api.list(filters);
    const all = limit === undefined ? matches : matches.slice(0, limit);
    if (args.format === "compact") {
      return all.map(t => [t.id, t.status, t.title, t.estimate ? `${t.estimate}m` : "", ...t.tags].filter(Boolean).join("  ")).join("\n");
    }
    if (args.format === "json") {
      return JSON.stringify(
        all.map((t) => ({
          id: t.id,
          path: t.path,
          line: t.line + 1,
          status: t.status,
          title: t.title,
          tags: t.tags,
          scheduled: t.scheduled,
          deadline: t.deadline,
          created: t.created,
          completed: t.completed,
          cancelled: t.cancelled,
          estimate_minutes: t.estimate,
          actual_minutes: t.actual,
          parent_id: t.parentLine !== null ? `${t.path}:L${t.parentLine + 1}` : null,
          children_ids: t.childrenLines.map((l) => `${t.path}:L${l + 1}`),
          hash: t.hash,
        })),
        null,
        2,
      );
    }
    const desc = describeFilters(filters);
    const count = all.length < matches.length
      ? `showing ${all.length} of ${matches.length} tasks · use limit=${matches.length}`
      : `${all.length} ${all.length === 1 ? "task" : "tasks"}`;
    const header = `${count} · ${desc} · ${todayISO()}`;
    return formatList(all, header, { groupingTags: this.host.settings.groupingTags });
  }

  private async cliShow(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const task = await this.host.api.show(ref);
    if (args.format === "json") return JSON.stringify({
      ...task, line: task.line + 1, raw: task.rawLine, estimate_minutes: task.estimate, actual_minutes: task.actual,
      parent_id: task.parentLine === null ? null : `${task.path}:L${task.parentLine + 1}`,
      children_ids: task.childrenLines.map(line => `${task.path}:L${line + 1}`),
    }, null, 2);
    return formatShow(task, { groupingTags: this.host.settings.groupingTags });
  }

  // US-206: `stats days=N` returns the estimate-vs-actual ratio plus the
  //          top tag-minute contributors so an AI can give the user
  //          calibration feedback. `group=<prefix>` (e.g. `象限`) bucket-
  //          sums tags with that substring — Covey 4-quadrant rollup, and
  //          works for any user-defined group convention (US-108).
  // US-205: text format default; `format=json` is opt-in for downstream
  //          machine consumers.
  // see USER_STORIES.md
  private async cliStats(args: CliArgs): Promise<string> {
    const days = args.days !== undefined ? positiveInteger(args.days) : 7;
    const stats = await this.host.api.stats({
      days,
      group: args.group,
      from: args.from === undefined ? undefined : cliDate(args.from),
      to: args.to === undefined ? undefined : cliDate(args.to),
    });
    if (args.format === "json") return JSON.stringify(stats, null, 2);
    return formatStats(stats);
  }

  private async cliBrief(args: CliArgs): Promise<string> {
    const brief = await this.host.api.agentBrief({
      today: args.today === undefined ? undefined : cliDate(args.today),
      limit: args.limit !== undefined ? positiveInteger(args.limit) : undefined,
    });
    if (args.format === "json") return JSON.stringify(brief, null, 2);
    return formatAgentBrief(brief);
  }

  private async cliReview(args: CliArgs): Promise<string> {
    const review = await this.host.api.review({
      today: args.today === undefined ? undefined : cliDate(args.today),
      days: args.days !== undefined ? positiveInteger(args.days) : undefined,
      limit: args.limit !== undefined ? positiveInteger(args.limit) : undefined,
      groupingTags: this.host.settings.groupingTags,
    });
    if (args.format === "json") return JSON.stringify(review, null, 2);
    return formatReviewSummary(review);
  }

  private async cliSchedule(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const date = requireArg(args.date, "date");
    const clear = date === "null";
    const r = await this.host.api.schedule(ref, clear ? null : cliDate(date));
    const t = await this.host.api.show(ref);
    return formatOkWrite(t, null, null, r.before, r.after, r.unchanged, clear ? "schedule cleared" : `scheduled ${date}`);
  }

  private async cliDeadline(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const date = requireArg(args.date, "date");
    const clear = date === "null";
    const r = await this.host.api.deadline(ref, clear ? null : cliDate(date));
    const t = await this.host.api.show(ref);
    return formatOkWrite(t, null, null, r.before, r.after, r.unchanged, clear ? "deadline cleared" : `deadline ${date}`);
  }

  // US-209: incremental `actual minutes=+30m` — the leading `+` switches
  // to additive mode so the agent doesn't have to read the current value
  // before writing. Plain `minutes=Nm` still does a `set` overwrite.
  // see USER_STORIES.md
  private async cliActual(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const spec = requireArg(args.minutes, "minutes");
    const add = /^[+-]/.test(spec);
    const value = add ? spec.slice(1) : spec;
    const minutes = durationArg(value);
    if (minutes === null) throw new TaskWriterError("invalid_arg", `not a duration: ${spec}`);
    const r = await this.host.api.actual(ref, spec.startsWith("-") ? -minutes : minutes, add ? "add" : "set");
    const t = await this.host.api.show(ref);
    const action = `actual ${add ? (spec.startsWith("-") ? "-=" : "+=") : "="} ${minutes}m${add ? " (each run applies the delta)" : ""}`;
    return `${formatOkWrite(t, null, null, r.before, r.after, r.unchanged, action)}\n    ${action}`;
  }

  private async cliEstimate(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const spec = requireArg(args.minutes, "minutes");
    const clear = spec === "null" || spec === "--";
    const minutes = clear ? null : durationArg(spec);
    if (!clear && minutes === null) throw new TaskWriterError("invalid_arg", `not a duration: ${spec}`);
    const r = await this.host.api.estimate(ref, minutes);
    const t = await this.host.api.show(ref);
    return formatOkWrite(t, null, null, r.before, r.after, r.unchanged, clear ? "estimate cleared" : `estimate ${minutes}m`);
  }

  // US-203: write idempotency — running `done` on an already-done task
  // returns `ok ... unchanged (already done ✅ <date>)` instead of erroring.
  // The unchanged signal is computed in the writer and surfaced by
  // formatOkWrite below.
  // see USER_STORIES.md
  private async cliDone(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const at = args.at === undefined ? null : cliDate(args.at);
    const r = await this.host.api.done(ref, at);
    return r.results.map(row => formatOkWrite(null, row.path, row.line, row.before, row.after, row.unchanged, "done")).join("\n");
  }

  private async cliUndone(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const r = await this.host.api.undone(ref);
    const t = await this.host.api.show(ref);
    if (r.unchanged) return formatOkWrite(t, null, null, r.before, r.after, true, "already todo", "unchanged (already todo)");
    return formatOkWrite(t, null, null, r.before, r.after, false, "undone");
  }

  private async cliAbandon(args: CliArgs, label: "abandoned" | "dropped"): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const r = await this.host.api.drop(ref);
    return r.results.map(row => formatOkWrite(null, row.path, row.line, row.before, row.after, row.unchanged, label)).join("\n");
  }

  // US-213: `add stamp-created=true|false` lets the caller override the
  // global stampCreated setting for one write. Agents back-filling
  // historical tasks set it to `false` so the auto `➕ today` stamp
  // doesn't pollute the timeline with bulk-import "creation" dates.
  // see USER_STORIES.md
  private async cliAdd(args: CliArgs): Promise<string> {
    const text = requireArg(args.text, "text");
    const estimateSpec = args.estimate;
    const estimate = estimateSpec !== undefined ? durationArg(estimateSpec) : undefined;
    // `stampCreated` flag lets caller override the setting (default: true). Pass
    // `stamp-created=false` on the CLI to disable.
    const stampCreated =
      args["stamp-created"] !== undefined
        ? booleanArg(args["stamp-created"])
        : this.host.settings.stampCreated;
    const r = await this.host.api.add({
      text,
      to: args.to,
      tag: args.tag ? splitList(args.tag) : undefined,
      scheduled: args.scheduled === undefined ? undefined : cliDate(args.scheduled),
      deadline: args.deadline === undefined ? undefined : cliDate(args.deadline),
      estimate,
      parent: args.parent,
      stampCreated,
    });
    return formatAdd(r);
  }

  private async cliTag(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const tag = requireArg(args.tag, "tag");
    const remove = booleanArg(args.remove);
    const r = remove ? await this.host.api.tag(ref, tag, true) : await this.host.api.tag(ref, tag);
    const t = await this.host.api.show(ref);
    if (r.unchanged) return formatOkWrite(t, null, null, r.before, r.after, true, "no-op", "unchanged");
    return formatOkWrite(t, null, null, r.before, r.after, false, remove ? "tag removed" : "tag added");
  }

  // US-228: `nest ref=A under=B` — the CLI sibling of the GUI drag-card-
  // onto-card gesture. Works cross-file; cycles are rejected by
  // writer.nestUnder (US-126). On success returns the parent ref so
  // chained scripts can keep working with a stable id.
  // see USER_STORIES.md
  private async cliNest(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const under = requireArg(args.under, "under");
    const child = await this.host.api.show(ref);
    const r = await this.host.api.nest(ref, under);
    const insertion = r.undoOps.find(op => op.after.length > 0);
    const path = insertion?.path ?? child.path;
    const line = insertion?.line ?? child.line;
    if (r.unchanged) return formatOkWrite(null, path, line, r.before, r.after, true, "nested");
    return `ok  ${path}:L${line + 1}  nested\n` + r.undoOps.map(op =>
      formatOkWrite(null, op.path, op.line, op.before.join("\n"), op.after.join("\n"), false, "nested")
    ).join("\n");
  }

  // US-227: `rename ref=<id> title=<new title>` — rename a task's title
  // while preserving all metadata (tags, emoji dates, inline fields,
  // block anchors). Unchanged when title already matches.
  // see USER_STORIES.md
  private async cliRename(args: CliArgs): Promise<string> {
    const ref = requireArg(args.ref, "ref");
    const title = requireArg(args.title, "title");
    const t = await this.host.api.show(ref);
    const r = await this.host.api.rename(ref, title);
    // US-227: pass titleOverride so the output header reflects the new title
    // even when the cache is stale (metadataCache.changed fires asynchronously
    // after vault.process). Without this, the header shows the old title from
    // the pre-rename cache entry.
    return formatOkWrite(t, null, null, r.before, r.after, r.unchanged, "renamed", undefined, title);
  }

  private cliQueryList(args: CliArgs): string {
    const all = booleanArg(args.hidden) ? this.host.settings.queryPresets.map((view) => normalizeQueryPreset(view)) : visibleQueryPresets(this.host.settings.queryPresets);
    if (args.format === "json") {
      return JSON.stringify(
        all.map((view) => ({
          id: view.id,
          name: view.name,
          builtin: !!view.builtin,
          hidden: !!view.hidden,
          default: view.id === this.host.settings.defaultSavedViewId,
        })),
        null,
        2,
      );
    }
    if (all.length === 0) return "0 query presets";
    const lines = [`${all.length} query presets`];
    for (const view of all) {
      const flags = [
        view.builtin ? "builtin" : "custom",
        view.id === this.host.settings.defaultSavedViewId ? "default" : null,
        view.hidden ? "hidden" : "visible",
      ].filter(Boolean).join(" · ");
      lines.push(`${view.id}  ${view.name}${flags ? `  ${flags}` : ""}`);
    }
    return lines.join("\n");
  }

  private cliQueryShow(args: CliArgs): string {
    const view = this.requireQueryPreset(requireArg(args.id, "id"));
    return stringifyQueryPreset(view);
  }

  private async cliQueryRun(args: CliArgs): Promise<string> {
    const preset = this.requireQueryPreset(requireArg(args.id, "id"));
    const view = args.view ? parseQueryViewType(args.view) : undefined;
    const anchorISO = args.anchor === undefined ? todayISO() : cliDate(args.anchor);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(anchorISO)) {
      throw new TaskWriterError("invalid_date", `anchor requires YYYY-MM-DD: ${anchorISO}`);
    }
    const result = await this.host.api.runQueryPreset(preset, {
      weekStartsOn: this.host.settings.weekStartsOn ?? 1,
      anchorISO,
      view,
    });
    if (args.format === "json") return JSON.stringify(toQueryRunJson(result), null, 2);
    return formatQueryRun(result, { groupingTags: this.host.settings.groupingTags });
  }

  private async cliQuerySave(args: CliArgs): Promise<string> {
    const dsl = requireArg(args.dsl, "dsl");
    // VAL-CORE-005 / VAL-CORE-006 / VAL-CROSS-002: shared parse+validate
    // rejects legacy flat SavedTaskView DSL and invalid structures. Error is
    // surfaced as `invalid_query` so agents can match the stable code.
    let parsed: QueryPreset;
    try {
      parsed = parseQueryDsl(dsl);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new TaskWriterError("invalid_query", message);
    }
    const created = normalizeQueryPreset({
      ...parsed,
      id: createSavedViewId(),
      builtin: false,
      hidden: false,
    });
    this.host.settings.queryPresets = upsertQueryPreset(this.host.settings.queryPresets, created);
    await this.host.saveSettings();
    await this.host.refreshOpenViews();
    return `ok  ${created.id}  ${created.name}\n    saved query preset`;
  }

  private async cliQueryUpdate(args: CliArgs): Promise<string> {
    const id = requireArg(args.id, "id");
    const existing = this.requireQueryPreset(id);
    // VAL-CORE-005 / VAL-CORE-006 / VAL-CROSS-002: validate before any mutation.
    // Invalid DSL (including legacy flat shape) leaves the existing preset
    // completely unchanged — we throw before touching settings.
    const dsl = requireArg(args.dsl, "dsl");
    let parsed: QueryPreset;
    try {
      parsed = parseQueryDsl(dsl, existing);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new TaskWriterError("invalid_query", message);
    }
    const normalized = normalizeQueryPreset({
      ...parsed,
      id: existing.id,
      builtin: existing.builtin,
    });
    if (JSON.stringify(existing) === JSON.stringify(normalized)) return `ok  ${id}  unchanged`;
    this.host.settings.queryPresets = this.host.settings.queryPresets.map((view) => (view.id === id ? normalized : view));
    await this.host.saveSettings();
    await this.host.refreshOpenViews();
    return `ok  ${normalized.id}  ${normalized.name}\n    updated query preset`;
  }

  private async cliQueryRename(args: CliArgs): Promise<string> {
    const id = requireArg(args.id, "id");
    const existing = this.requireQueryPreset(id);
    const name = requireArg(args.name, "name").trim();
    if (existing.name === name) return `ok  ${id}  unchanged`;
    this.host.settings.queryPresets = renameQueryPresetById(this.host.settings.queryPresets, id, name);
    await this.host.saveSettings();
    await this.host.refreshOpenViews();
    const renamed = this.requireQueryPreset(id);
    return `ok  ${renamed.id}  ${renamed.name}\n    renamed query preset`;
  }

  private async cliQueryCopy(args: CliArgs): Promise<string> {
    const source = this.requireQueryPreset(requireArg(args.id, "id"));
    const copy = duplicateQueryPreset(
      this.host.settings.queryPresets,
      source.id,
      (args.name && args.name.trim()) || `${source.name} Copy`,
    );
    this.host.settings.queryPresets = upsertQueryPreset(this.host.settings.queryPresets, copy);
    await this.host.saveSettings();
    await this.host.refreshOpenViews();
    return `ok  ${copy.id}  ${copy.name}\n    copied query preset from ${source.id}`;
  }

  private async cliQueryHide(args: CliArgs): Promise<string> {
    const id = requireArg(args.id, "id");
    this.requireQueryPreset(id);
    const raw = requireArg(args.hidden, "hidden");
    if (raw !== "true" && raw !== "false") {
      throw new TaskWriterError("invalid_arg", "hidden is required (pass hidden=true|false)");
    }
    const hidden = raw === "true";
    if (Boolean(this.requireQueryPreset(id).hidden) === hidden && !(hidden && (this.host.settings.defaultSavedViewId === id || this.host.settings.lastSavedViewId === id))) return `ok  ${id}  unchanged`;
    this.host.settings.queryPresets = setQueryPresetHiddenById(this.host.settings.queryPresets, id, hidden);
    if (hidden && this.host.settings.defaultSavedViewId === id) {
      this.host.settings.defaultSavedViewId = null;
    }
    if (hidden && this.host.settings.lastSavedViewId === id) {
      this.host.settings.lastSavedViewId = null;
    }
    await this.host.saveSettings();
    await this.host.refreshOpenViews();
    const updated = this.requireQueryPreset(id);
    return `ok  ${updated.id}  ${updated.name}\n    ${hidden ? "hidden" : "visible"} query preset`;
  }

  private async cliQueryDelete(args: CliArgs): Promise<string> {
    const view = this.requireQueryPreset(requireArg(args.id, "id"));
    this.host.settings.queryPresets = deleteQueryPresetById(this.host.settings.queryPresets, view.id);
    // US-109l: deleting a builtin preset tombstones its id so it is not
    // re-seeded on the next load. "恢复预设 Tabs" / 行内「恢复预设」 clears it.
    if (view.builtin && !this.host.settings.deletedBuiltinIds.includes(view.id)) {
      this.host.settings.deletedBuiltinIds = [...this.host.settings.deletedBuiltinIds, view.id];
    }
    if (this.host.settings.defaultSavedViewId === view.id) this.host.settings.defaultSavedViewId = null;
    if (this.host.settings.lastSavedViewId === view.id) this.host.settings.lastSavedViewId = null;
    await this.host.saveSettings();
    await this.host.refreshOpenViews();
    return `ok  ${view.id}  ${view.name}\n    deleted query preset`;
  }

  private async cliQuerySetDefault(args: CliArgs): Promise<string> {
    const id = requireArg(args.id, "id");
    if (id === "null") {
      if (this.host.settings.defaultSavedViewId === null) return "ok  default-query-preset  unchanged";
      this.host.settings.defaultSavedViewId = null;
      await this.host.saveSettings();
      await this.host.refreshOpenViews();
      return "ok  default-query-preset\n    cleared";
    }
    const view = this.requireQueryPreset(id);
    if (view.hidden) {
      throw new TaskWriterError("invalid_query", `query preset is hidden: ${id}`);
    }
    if (this.host.settings.defaultSavedViewId === view.id) return `ok  ${id}  unchanged`;
    this.host.settings.defaultSavedViewId = view.id;
    await this.host.saveSettings();
    await this.host.refreshOpenViews();
    return `ok  ${view.id}  ${view.name}\n    set as default query preset`;
  }

  private requireQueryPreset(id: string): QueryPreset {
    const view = this.host.settings.queryPresets.find((item) => item.id === id);
    if (!view) throw new TaskWriterError("query_not_found", id);
    return normalizeQueryPreset(view);
  }
}

function requireArg(v: string | undefined, name: string): string {
  if (v === undefined || v.trim() === "") {
    throw new TaskWriterError("missing_arg", `${name} is required (pass ${name}=<value>)`);
  }
  return v;
}

function parseQueryViewType(raw: string): "list" | "week" | "month" {
  if (raw === "list" || raw === "week" || raw === "month") return raw;
  throw new TaskWriterError("invalid_query", `view must be list|week|month: ${raw}`);
}

function toQueryRunJson(result: QueryRunResult): unknown {
  return {
    preset: {
      id: result.preset.id,
      name: result.preset.name,
      builtin: result.preset.builtin,
      hidden: result.preset.hidden,
    },
    view: result.view,
    anchor: result.anchorISO,
    total: result.filteredTasks.length,
    model: mapViewModel(result.viewModel),
    areas: (result.areas ?? []).map(area => ({ title: area.title, total: area.filteredTasks.length, model: mapViewModel(area.viewModel) })),
  };
}

function mapViewModel(model: QueryRunResult["viewModel"]): unknown {
  if (model.type === "list") {
    return {
      type: "list",
      tasks: model.tasks.map(queryRunTaskJson),
    };
  }
  if (model.type === "week") {
    return {
      type: "week",
      days: model.days.map((day) => ({
        date: day.date,
        tasks: day.tasks.map(queryRunTaskJson),
      })),
    };
  }
  return {
    type: "month",
    cells: model.cells.map((cell) => ({
      date: cell.date,
      tasks: cell.tasks.map(queryRunTaskJson),
    })),
  };
}

function queryRunTaskJson(task: QueryRunResult["filteredTasks"][number]): unknown {
  return {
    id: task.id,
    path: task.path,
    line: task.line + 1,
    status: task.effectiveStatus,
    rawStatus: task.status,
    title: task.title,
    tags: task.tags,
    scheduled: task.effectiveScheduled,
    deadline: task.effectiveDeadline,
    created: task.effectiveCreated,
    completed: task.completed,
    cancelled: task.cancelled,
    estimate_minutes: task.estimate,
    actual_minutes: task.actual,
    parent_id: task.parentLine !== null ? `${task.path}:L${task.parentLine + 1}` : null,
    children_ids: task.childrenLines.map((line) => `${task.path}:L${line + 1}`),
  };
}

function splitList(s: string): string[] {
  return s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

function describeFilters(f: Parameters<TaskCenterApi["list"]>[0]): string {
  const parts: string[] = [];
  if (f.scheduled) parts.push(`scheduled ${f.scheduled}`);
  if (f.done) parts.push(`done ${f.done}`);
  if (f.overdue) parts.push("overdue");
  if (f.status) parts.push(`status ${f.status}`);
  if (f.tag) parts.push(`tag ${f.tag.join(",")}`);
  if (f.search) parts.push(`search "${f.search}"`);
  if (f.hasDeadline) parts.push("has-deadline");
  if (f.parent) parts.push(`parent ${f.parent}`);
  return parts.length > 0 ? parts.join(" · ") : "all";
}

function booleanArg(value: string | undefined): boolean {
  if (value === undefined || value === "false") return false;
  if (value === "true") return true;
  throw new TaskWriterError("invalid_arg", `expected true|false: ${value}`);
}
function positiveInteger(value: string): number {
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) throw new TaskWriterError("invalid_arg", `expected positive integer: ${value}`);
  return Number(value);
}
function cliDate(value: string): string {
  const date = resolveDateInput(value);
  if (!date) throw new TaskWriterError("invalid_date", value);
  return date;
}
function durationArg(value: string): number {
  value = value.trim().toLowerCase();
  if (/^0(?:m|h)?$/.test(value)) return 0;
  if (!/^(?:\d+(?:\.\d+)?h(?:\d+m)?|\d+(?:\.\d+)?m?|\d+h\d+m)$/.test(value.trim())) throw new TaskWriterError("invalid_arg", `invalid duration: ${value}`);
  const minutes = parseDurationToMinutes(value);
  if (minutes === null || !Number.isFinite(minutes) || !Number.isSafeInteger(minutes)) throw new TaskWriterError("invalid_arg", value);
  return minutes;
}
