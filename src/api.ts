import {
  ListFilters,
  StatsOpts,
  AgentBriefOpts,
  ReviewOpts,
  AgentBriefResult,
  ReviewResult,
  filterTasks,
  StatsResult,
  computeStats,
  buildAgentBrief,
  buildReviewSummary,
} from "./query/reports";
import { App } from "obsidian";
import {
  ParsedTask,
  isStackNode,
  type LayoutNode,
  type QueryPreset,
  type QueryPresetViewConfig,
  type QueryViewType,
  type TaskFormatFlavor,
} from "./types";
import {
  setScheduled,
  setDeadline,
  setActual,
  setEstimate,
  writeTerminalTasks,
  markUndone,
  addTask,
  pinTask,
  editTags,
  type TagChanges,
  addToActual,
  renameTask,
  nestUnder,
  promoteTask,
  TaskWriterError,
} from "./writer";
import { parseTaskFromLine, shortHash } from "./parser";
import { stableRef, revision, serializedCreate } from "./task-identity";
import { TaskCache } from "./cache";
import { todayISO, isValidISO } from "./dates";
import { collectDescendants, deriveEffectiveTasks, type EffectiveTask } from "./task-tree";
import { collectAreas, normalizeQueryPreset } from "./saved-views";
import { applyQueryFilters } from "./query/filter";
import { projectArea, type ViewModel } from "./query/projection";
import { areaWeekStartsOn } from "./areas";
export * from "./query/reports";

// REMINDER: this module must NOT scan vault files directly. All parse work
// goes through `TaskCache`. Write verbs resolve refs via `cache.resolveRef`,
// which is single-file for `path:Lnnn`.
// (ARCHITECTURE.md §3.3 / §5.1, #2 large-vault regression)

/** Per-line result returned by {@link TaskCenterApi.drop} for cascade undo. */
export interface DropResult {
  path: string;
  line: number;
  before: string;
  after: string;
  unchanged: boolean;
}

export interface QueryRunOpts {
  weekStartsOn: 0 | 1;
  anchorISO?: string;
  view?: QueryViewType;
}

export interface QueryRunResult {
  preset: QueryPreset;
  view: QueryPresetViewConfig;
  anchorISO: string;
  filteredTasks: EffectiveTask[];
  viewModel: ViewModel;
  areas: Array<{ title: string; filteredTasks: EffectiveTask[]; viewModel: ViewModel }>;
}

export class TaskCenterApi {
  private readonly issuedHashes = new Map<string, string>();
  /** US-203/208: refs whose task moved to another file, by its hash there. */
  private readonly movedRefs = new Map<string, string>();
  constructor(
    private readonly app: App,
    private readonly cache: TaskCache,
    private readonly getWriteSettings: () => {
      taskFormatFlavor?: TaskFormatFlavor;
      scheduledWriteFormat?: TaskFormatFlavor;
      weekStartsOn?: 0 | 1;
    } = () => ({}),
  ) {}

  /** US-128/208: isolate current board identities from long-lived CLI refs. */
  forSnapshot(tasks: ParsedTask[]): TaskCenterApi {
    const api = new TaskCenterApi(this.app, this.cache, this.getWriteSettings);
    api.issueRefs(tasks);
    return api;
  }

  private issueRefs<T extends ParsedTask>(tasks: T[]): T[] {
    for (const task of tasks) {
      this.issuedHashes.set(task.id, task.hash);
      this.movedRefs.delete(task.id);
    }
    return tasks;
  }

  private async resolveRef(id: string): Promise<ParsedTask | null> {
    const movedHash = this.movedRefs.get(id);
    // Undoing the move removes the new copy, so the ref means its old line again.
    const moved = movedHash ? await this.cache.resolveRef(movedHash) : null;
    return moved ?? this.cache.resolveRef(id, this.issuedHashes);
  }

  /**
   * Whole-vault snapshot. Used by `list` / `stats` / formatters that need the
   * full set; cache primes once per session and subsequent calls are O(1).
   * Write verbs MUST NOT call this — they go through `cache.resolveRef`.
   */
  async allTasks(): Promise<ParsedTask[]> {
    return await this.cache.ensureAll();
  }

  async list(filters: ListFilters): Promise<EffectiveTask[]> {
    const all = await this.cache.ensureAll();
    if (filters.parent) {
      const parent = await this.show(filters.parent);
      const ids = new Set(collectDescendants(parent, all.filter(t => t.path === parent.path)).map(t => t.id));
      const selected = filterTasks(all, { ...filters, parent: undefined, limit: undefined }, this.getWriteSettings().weekStartsOn).filter(t => ids.has(t.id));
      return this.issueRefs(filters.limit ? selected.slice(0, filters.limit) : selected);
    }
    return this.issueRefs(filterTasks(all, filters, this.getWriteSettings().weekStartsOn));
  }

  async show(id: string): Promise<ParsedTask> {
    const task = await this.resolveRef(id);
    if (!task) throw new TaskWriterError("not_found", `no task matches ${id}`);
    return task;
  }

  async showEffective(id: string) {
    const task = await this.show(id);
    const file = await this.cache.ensureFile(task.path);
    const detail = file && deriveEffectiveTasks(file.tasks).find(t => t.id === task.id && t.hash === task.hash);
    if (!detail) throw new TaskWriterError("not_found", `no task matches ${id}`);
    return { ...task, effectiveStatus: detail.effectiveStatus };
  }

  async identify(id: string) {
    const task = await this.show(id);
    const existing = stableRef(task);
    if (existing) {
      await this.show(existing);
      return { ref: existing, before: task.rawLine, after: task.rawLine, unchanged: true };
    }
    const key = crypto.randomUUID();
    const result = await pinTask(this.app, task, key);
    await this.cache.invalidateFile(task.path);
    return { ref: "uid:" + key, ...result };
  }

  async stats(opts: StatsOpts = {}): Promise<StatsResult> {
    const all = await this.cache.ensureAll();
    const effective = deriveEffectiveTasks(all);
    return computeStats(effective, opts);
  }

  async agentBrief(opts: AgentBriefOpts = {}): Promise<AgentBriefResult> {
    const all = await this.cache.ensureAll();
    return buildAgentBrief(all, opts);
  }

  async review(opts: ReviewOpts = {}): Promise<ReviewResult> {
    const all = await this.cache.ensureAll();
    return buildReviewSummary(all, opts);
  }

  async runQueryPreset(preset: QueryPreset, opts: QueryRunOpts): Promise<QueryRunResult> {
    const normalized = normalizeQueryPreset(preset);
    const effective = deriveEffectiveTasks(await this.cache.ensureAll());
    const anchorISO = opts.anchorISO ?? todayISO();
    const view = opts.view ? { ...normalized.view, layout: overrideLayout(normalized.view.layout, opts.view) } : normalized.view;
    const areas = collectAreas(view.layout).filter(area => area.type !== "drop").map(area => {
      const when = "when" in area ? area.when : undefined;
      const weekStartsOn = area.type === "week" || area.type === "month" ? areaWeekStartsOn(area, opts.weekStartsOn) : opts.weekStartsOn;
      return {
        title: area.title ?? area.id ?? area.type,
        filteredTasks: when ? applyQueryFilters(effective, when, weekStartsOn, anchorISO) : effective,
        viewModel: projectArea(area, effective, weekStartsOn, anchorISO),
      };
    });
    return {
      preset: normalized, view, anchorISO, areas,
      filteredTasks: [...new Map(areas.flatMap(area => area.filteredTasks).map(task => [task.id, task])).values()],
      viewModel: areas[0]?.viewModel ?? { type: "list", tasks: [], total: 0 },
    };
  }

  async schedule(id: string, date: string | null) {
    if (date !== null && !isValidISO(date)) {
      throw new TaskWriterError("invalid_date", `not ISO YYYY-MM-DD: ${date}`);
    }
    const task = await this.resolveRef(id);
    if (!task) throw new TaskWriterError("not_found", id);
    return await setScheduled(this.app, task, date, this.taskFormatFlavor());
  }

  async deadline(id: string, date: string | null) {
    if (date !== null && !isValidISO(date)) {
      throw new TaskWriterError("invalid_date", `not ISO YYYY-MM-DD: ${date}`);
    }
    const task = await this.resolveRef(id);
    if (!task) throw new TaskWriterError("not_found", id);
    return await setDeadline(this.app, task, date, this.taskFormatFlavor());
  }

  async actual(id: string, minutes: number, mode: "set" | "add" = "set", expected?: string) {
    const task = await this.resolveRef(id);
    if (!task) throw new TaskWriterError("not_found", id);
    if (expected !== undefined && revision(task) !== expected) throw new TaskWriterError("write_conflict", task.id);
    return mode === "add"
      ? await addToActual(this.app, task, minutes, expected !== undefined)
      : await setActual(this.app, task, minutes);
  }

  async estimate(id: string, minutes: number | null) {
    const task = await this.resolveRef(id);
    if (!task) throw new TaskWriterError("not_found", id);
    return await setEstimate(this.app, task, minutes);
  }

  async done(id: string, at: string | null = null, cascade = true) {
    if (at && !isValidISO(at)) {
      throw new TaskWriterError("invalid_date", `--at requires YYYY-MM-DD: ${at}`);
    }
    return await this.terminal(id, "done", at, cascade);
  }

  private async terminal(id: string, status: "done" | "dropped", at: string | null, cascade: boolean) {
    const task = await this.show(id);
    const fileTasks = this.cache.get(task.path)?.tasks ?? [task];
    const descendants = cascade
      ? collectDescendants(task, fileTasks).filter(t => t.status === "todo" || t.status === "in_progress")
      : [];
    const results: DropResult[] = await writeTerminalTasks(this.app, task, descendants, status, at, this.taskFormatFlavor());
    const { before, after, unchanged } = results[results.length - 1];
    return { before, after, unchanged, results };
  }

  async undone(id: string) {
    const task = await this.resolveRef(id);
    if (!task) throw new TaskWriterError("not_found", id);
    return await markUndone(this.app, task);
  }

  async drop(id: string, cascade = true) {
    return await this.terminal(id, "dropped", null, cascade);
  }

  async add(opts: {
    key?: string;
    text: string;
    to?: string;
    tag?: string[];
    scheduled?: string;
    deadline?: string;
    estimate?: number;
    parent?: string;
    stampCreated?: boolean;
  }) {
    if (opts.key === undefined) return await this.createTask(opts);
    const key = opts.key;
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(key) || [opts.text, ...opts.tag ?? []].some(value => /[\r\n]|\[\s*tc-(id|request)\s*::/i.test(value))) {
      throw new TaskWriterError("invalid_arg", "invalid request key or reserved field");
    }
    return serializedCreate(this.cache, async () => {
      const signature = shortHash(JSON.stringify([opts.text, opts.to, opts.parent, opts.tag, opts.scheduled, opts.deadline, opts.estimate, opts.stampCreated]));
      const uid = "req-" + key;
      const existing = await this.resolveRef("uid:" + uid);
      if (existing) {
        if (existing.inlineFields["tc-request"]?.[0] !== signature) throw new TaskWriterError("write_conflict", key);
        return { path: existing.path, line: existing.line, created: existing.rawLine, reused: true };
      }
      return this.createTask(opts, { key: uid, signature });
    });
  }

  private async createTask(opts: Parameters<TaskCenterApi["add"]>[0], request?: { key: string; signature: string }) {
    let parent: ParsedTask | null = null;
    if (opts.parent) {
      parent = await this.resolveRef(opts.parent);
      if (!parent) throw new TaskWriterError("not_found", `parent: ${opts.parent}`);
    }
    const result = await addTask(this.app, {
      request,
      text: opts.text,
      targetPath: opts.to,
      tags: opts.tag,
      scheduled: opts.scheduled ?? null,
      taskFormat: this.taskFormatFlavor(),
      deadline: opts.deadline ?? null,
      estimate: opts.estimate ?? null,
      parent,
      stampCreated: opts.stampCreated,
    });
    if (request) await this.cache.invalidateFile(result.path);
    return { ...result, reused: false };
  }

  async rename(id: string, newTitle: string) {
    const task = await this.resolveRef(id);
    if (!task) throw new TaskWriterError("not_found", id);
    const result = await renameTask(this.app, task, newTitle);
    this.cache.recordRename(task, result.after, this.issuedHashes);
    return result;
  }

  async tag(id: string, tag: string, remove = false) {
    return await this.editTags(id, remove ? { add: [], remove: [tag] } : { add: [tag], remove: [] });
  }

  async editTags(id: string, edit: TagChanges) {
    return editTags(this.app, await this.show(id), edit);
  }

  async promote(id: string, parentId: string) {
    const child = await this.show(id);
    const parent = await this.show(parentId);
    return promoteTask(this.app, child, parent);
  }

  async nest(childId: string, parentId: string) {
    const child = await this.resolveRef(childId);
    if (!child) throw new TaskWriterError("not_found", `child: ${childId}`);
    const parent = await this.resolveRef(parentId);
    if (!parent) throw new TaskWriterError("not_found", `parent: ${parentId}`);
    const result = await nestUnder(this.app, child, parent);
    const inserted = result.crossFile ? result.undoOps.find(op => op.path === parent.path) : undefined;
    if (inserted) {
      // A retry with the old ref must find the moved subtree, not report not_found.
      await Promise.all([child.path, parent.path].map(path => this.cache.invalidateFile(path)));
      result.before.split("\n").forEach((line, i) => {
        const moved = parseTaskFromLine(inserted.path, inserted.line + i, inserted.after[i] ?? "", null, 0);
        if (moved && parseTaskFromLine(child.path, child.line + i, line, null, 0)) {
          this.movedRefs.set(`${child.path}:L${child.line + i + 1}`, moved.hash);
        }
      });
    }
    return result;
  }

  private taskFormatFlavor(): TaskFormatFlavor {
    const settings = this.getWriteSettings();
    const flavor = settings.taskFormatFlavor ?? settings.scheduledWriteFormat;
    return flavor === "dataview" ? "dataview" : "tasks";
  }
}



function overrideLayout(node: LayoutNode, type: QueryViewType): LayoutNode {
  if (isStackNode(node)) return { ...node, children: node.children.map(child => overrideLayout(child, type)) };
  if (node.type === "drop" || node.type === "unknown") return node;
  return { ...node, type };
}
