import { ParsedTask, TaskStatus } from "../types";
import { todayISO, resolveWhen, addDays } from "../dates";
import { normalizeGroupingTags } from "../grouping";
import { deriveEffectiveTasks, type EffectiveTask } from "../task-tree";
import { formatMinutes } from "../parser";

export interface ListFilters {
  openOnly?: boolean;
  scope?: "all" | "open" | TaskStatus;
  bucket?: "today" | "overdue" | "inbox";
  scheduled?: string;
  done?: string;
  overdue?: boolean;
  hasDeadline?: boolean;
  status?: "todo" | "done" | "dropped" | "in_progress";
  tag?: string[];
  parent?: string;
  search?: string;
  limit?: number;
}

export interface StatsOpts {
  days?: number;
  group?: string;
  from?: string;
  to?: string;
}

export interface AgentBriefOpts {
  today?: string;
  limit?: number;
}

export interface ReviewOpts {
  today?: string;
  days?: number;
  limit?: number;
  groupingTags?: string[];
}

export interface AgentBriefAction {
  label: string;
  command: string;
}

export interface AgentBriefTask {
  id: string;
  title: string;
  reason: string;
  scheduled: string | null;
  deadline: string | null;
  estimate: number | null;
  tags: string[];
  actions: AgentBriefAction[];
}

export interface AgentBriefResult {
  today: string;
  counts: {
    overdue: number;
    today: number;
    unscheduled: number;
  };
  sections: {
    overdue: AgentBriefTask[];
    today: AgentBriefTask[];
    unscheduled: AgentBriefTask[];
  };
  nextActions: AgentBriefTask[];
}

export interface ReviewTask {
  id: string;
  title: string;
  group: string;
  status: TaskStatus;
  completed: string | null;
  cancelled: string | null;
  scheduled: string | null;
  deadline: string | null;
  estimate: number | null;
  actual: number | null;
}

export interface ReviewGroupSummary {
  group: string;
  done: number;
  dropped: number;
  delayedOpen: number;
  estimate: number;
  actual: number;
  delta: number;
}

export interface ReviewRangeSummary {
  from: string;
  to: string;
  done: number;
  dropped: number;
  delayedOpen: number;
  estimate: {
    actual: number;
    estimate: number;
    delta: number;
    ratio: number | null;
    withBoth: number;
    withinBand: { count: number; total: number; pct: number };
  };
  byGroup: ReviewGroupSummary[];
  samples: {
    done: ReviewTask[];
    dropped: ReviewTask[];
    delayedOpen: ReviewTask[];
  };
}

export interface ReviewResult {
  asOf: string;
  days: number;
  today: ReviewRangeSummary;
  week: ReviewRangeSummary;
}

function isOpen(task: EffectiveTask) {
  return !task.inheritsTerminal && task.terminalInheritedFrom === null && (task.status === "todo" || task.status === "in_progress");
}

function dailyBucket(task: EffectiveTask, today: string): ListFilters["bucket"] {
  if (!isOpen(task)) return undefined;
  if ((task.deadline && task.deadline < today) || (task.scheduled && task.scheduled < today)) return "overdue";
  if (task.scheduled === today || task.deadline === today) return "today";
  return task.scheduled ? undefined : "inbox";
}

export function filterTasks(all: ParsedTask[], filters: ListFilters, weekStart: 0 | 1 = 1): EffectiveTask[] {
  let filtered = effectiveDates(all);
  const today = todayISO();
  // CLI scopes are explicit. API callers without a scope retain their original status semantics.
  if (filters.scope === "open") filtered = filtered.filter(isOpen);
  else if (filters.scope && filters.scope !== "all") filtered = filtered.filter(t => t.status === filters.scope);
  else if (!filters.scope && (!filters.status || filters.status === "todo")) {
    filtered = filtered.filter(t => !t.inheritsTerminal);
  }
  if (filters.openOnly && filters.scope !== "open") filtered = filtered.filter(isOpen);
  if (filters.bucket) filtered = filtered.filter(t => dailyBucket(t, today) === filters.bucket);
  if (filters.scheduled) {
    const r = resolveWhen(filters.scheduled, today, weekStart);
    if (r.unscheduled) {
      filtered = filtered.filter((t) => !t.scheduled && (filters.scope !== undefined || t.status === "todo" || t.status === "in_progress"));
    } else if (r.exact) {
      filtered = filtered.filter((t) => t.scheduled === r.exact);
    } else if (r.from && r.to) {
      filtered = filtered.filter(
        (t) => t.scheduled && t.scheduled >= r.from! && t.scheduled <= r.to!,
      );
    }
  }
  if (filters.done) {
    const r = resolveWhen(filters.done, today, weekStart);
    if (r.exact) filtered = filtered.filter((t) => t.completed === r.exact);
    else if (r.from && r.to) {
      filtered = filtered.filter(
        (t) => t.completed && t.completed >= r.from! && t.completed <= r.to!,
      );
    }
  }
  if (filters.overdue) {
    filtered = filtered.filter(
      (t) => (t.status === "todo" || t.status === "in_progress") && t.deadline && t.deadline < today,
    );
  }
  if (filters.hasDeadline) filtered = filtered.filter((t) => !!t.deadline);
  if (filters.status) filtered = filtered.filter((t) => t.status === filters.status || (filters.status === "todo" && t.status === "in_progress"));
  if (filters.tag && filters.tag.length > 0) {
    filtered = filtered.filter((t) => {
      return filters.tag!.every((needle) => {
        const n = needle.startsWith("#") ? needle : "#" + needle;
        if (n.includes("*")) {
          const re = new RegExp(
            "^" + n.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$",
          );
          return t.tags.some((tag) => re.test(tag));
        }
        return t.tags.includes(n);
      });
    });
  }
  // US-212: `list parent=<id>` — children of one parent task. Compared
  // against the canonical `path:Lnnn` id so agents can pipe `list ...`
  // output's first column straight back into a follow-up `list`. Hash-
  // form parent refs are intentionally NOT supported here (the parent's
  // id changes as line numbers shift; pass the resolved path:line).
  // see USER_STORIES.md
  if (filters.parent) {
    const parentRef = filters.parent;
    filtered = filtered.filter((t) => {
      if (t.parentLine === null) return false;
      const parentId = `${t.path}:L${t.parentLine + 1}`;
      return parentId === parentRef;
    });
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    filtered = filtered.filter((t) => t.title.toLowerCase().includes(q));
  }
  if (filters.limit && filters.limit > 0) {
    filtered = filtered.slice(0, filters.limit);
  }
  return filtered;
}

export interface StatsResult {
  periodFrom: string;
  periodTo: string;
  days: number;
  doneCount: number;
  sumActual: number;
  sumEstimate: number;
  ratio: number | null;
  perTaskMean: number | null;
  perTaskStd: number | null;
  withinBand: { count: number; total: number; pct: number };
  byTag: Array<{ tag: string; minutes: number; pct: number }>;
  byGroup?: { prefix: string; entries: Array<{ tag: string; minutes: number; pct: number }> };
}

// US-206 + US-303: estimate-vs-actual stats over a rolling window. The
// `ratio = sum(actual) / sum(estimate)` is the AI / human calibration
// signal — paired with within-band hit rate (±25% target) and per-tag
// minute totals (top contributors). `byGroup` (US-301) lets callers
// roll the per-tag table up by a substring like `象限`.
// see USER_STORIES.md
export function computeStats(all: EffectiveTask[], opts: StatsOpts): StatsResult {
  const today = todayISO();
  let from = opts.from ?? "";
  const to = opts.to ?? today;
  const days = opts.days ?? 7;
  if (!from) {
    from = addDays(to, -(days - 1));
  }

  const done = all.filter(
    (t) => t.effectiveStatus === "done" && t.completed && t.completed >= from && t.completed <= to,
  );

  const withEst = done.filter((t) => t.estimate && t.estimate > 0 && t.actual && t.actual > 0);
  const sumActual = done.reduce((s, t) => s + (t.actual ?? 0), 0);
  const sumEst = done.reduce((s, t) => s + (t.estimate ?? 0), 0);
  const ratio = sumEst > 0 ? sumActual / sumEst : null;
  const ratios = withEst.map((t) => (t.actual ?? 0) / (t.estimate ?? 1));
  const mean = ratios.length > 0 ? ratios.reduce((a, b) => a + b, 0) / ratios.length : null;
  const std =
    mean !== null && ratios.length > 1
      ? Math.sqrt(ratios.reduce((s, r) => s + (r - mean) ** 2, 0) / ratios.length)
      : null;
  const band = ratios.filter((r) => r >= 0.8 && r <= 1.25);

  const tagMinutes = new Map<string, number>();
  for (const t of done) {
    const time = t.actual ?? t.estimate ?? 0;
    if (time <= 0) continue;
    for (const tag of t.tags) {
      tagMinutes.set(tag, (tagMinutes.get(tag) ?? 0) + time);
    }
  }
  const totalTimeForPct = Array.from(tagMinutes.values()).reduce((s, v) => s + v, 0) || 1;
  const byTag = Array.from(tagMinutes.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([tag, minutes]) => ({
      tag,
      minutes,
      pct: Math.round((minutes / totalTimeForPct) * 100),
    }));

  let byGroup: StatsResult["byGroup"];
  if (opts.group) {
    const prefix = opts.group;
    const entries = byTag.filter((e) => e.tag.includes(prefix));
    byGroup = { prefix, entries };
  }

  return {
    periodFrom: from,
    periodTo: to,
    days,
    doneCount: done.length,
    sumActual,
    sumEstimate: sumEst,
    ratio,
    perTaskMean: mean,
    perTaskStd: std,
    withinBand: {
      count: band.length,
      total: ratios.length,
      pct: ratios.length > 0 ? Math.round((band.length / ratios.length) * 100) : 0,
    },
    byTag,
    byGroup,
  };
}

// US-723: agent brief. This is the compact machine-readable-enough summary
// an AI needs before proposing action: what is overdue, what is scheduled
// today, what is available to pull in, and which stable CLI write commands
// can execute the next step without screen scraping.
// see USER_STORIES.md
export function buildAgentBrief(all: ParsedTask[], opts: AgentBriefOpts = {}): AgentBriefResult {
  const today = opts.today ?? todayISO();
  const limit = opts.limit && opts.limit > 0 ? opts.limit : 5;
  const tomorrow = addDaysISO(today, 1);
  const groups: Record<NonNullable<ListFilters["bucket"]>, ParsedTask[]> = { overdue: [], today: [], inbox: [] };
  for (const task of effectiveDates(all)) {
    const bucket = dailyBucket(task, today);
    if (bucket) groups[bucket].push(task);
  }
  const { overdue: overdueRaw, today: todayRaw, inbox: unscheduledRaw } = groups;

  const overdue = overdueRaw.slice(0, limit).map((t) => briefTask(t, `overdue ${t.deadline && t.deadline < today ? `deadline ${t.deadline}` : `scheduled ${t.scheduled}`}`, today, tomorrow));
  const todayTasks = todayRaw.slice(0, limit).map((t) => {
    const reason =
      t.scheduled === today && t.deadline === today
        ? "scheduled and due today"
        : t.scheduled === today
          ? "scheduled today"
          : "deadline today";
    return briefTask(t, reason, today, tomorrow);
  });
  const unscheduled = unscheduledRaw.slice(0, limit).map((t) => briefTask(t, "unscheduled candidate", today, tomorrow));
  const nextActions = [...overdue, ...todayTasks, ...unscheduled].slice(0, limit);

  return {
    today,
    counts: {
      overdue: overdueRaw.length,
      today: todayRaw.length,
      unscheduled: unscheduledRaw.length,
    },
    sections: { overdue, today: todayTasks, unscheduled },
    nextActions,
  };
}

// US-722: review mode. This is the evening / weekly retrospective slice:
// users and agents can ask "what actually happened?" without scraping the
// visual board. It deliberately reports both a same-day view and a rolling
// week window so the output is useful at shutdown and during weekly retro.
// see USER_STORIES.md
export function buildReviewSummary(all: ParsedTask[], opts: ReviewOpts = {}): ReviewResult {
  all = effectiveDates(all);
  const today = opts.today ?? todayISO();
  const days = opts.days && opts.days > 0 ? opts.days : 7;
  const limit = opts.limit && opts.limit > 0 ? opts.limit : 5;
  const groupingTags = normalizeGroupingTags(opts.groupingTags);
  return {
    asOf: today,
    days,
    today: summarizeReviewRange(all, today, today, groupingTags, limit),
    week: summarizeReviewRange(all, addDaysISO(today, -(days - 1)), today, groupingTags, limit),
  };
}

function summarizeReviewRange(
  all: ParsedTask[],
  from: string,
  to: string,
  groupingTags: string[],
  limit: number,
): ReviewRangeSummary {
  const visible = all.filter((t) => !t.inheritsTerminal);
  const done = visible.filter(
    (t) => t.status === "done" && !!t.completed && t.completed >= from && t.completed <= to,
  );
  const dropped = visible.filter(
    (t) =>
      t.status === "dropped" &&
      !!terminalDate(t) &&
      terminalDate(t)! >= from &&
      terminalDate(t)! <= to,
  );
  const delayedOpen = visible.filter(
    (t) => (t.status === "todo" || t.status === "in_progress") && ((!!t.deadline && t.deadline < to) || (!!t.scheduled && t.scheduled < to)),
  );

  const estimate = estimateReview(done);
  const groupMap = new Map<string, ReviewGroupSummary>();
  const ensureGroup = (group: string): ReviewGroupSummary => {
    let row = groupMap.get(group);
    if (!row) {
      row = { group, done: 0, dropped: 0, delayedOpen: 0, estimate: 0, actual: 0, delta: 0 };
      groupMap.set(group, row);
    }
    return row;
  };

  for (const task of done) {
    const row = ensureGroup(reviewGroup(task, groupingTags));
    row.done += 1;
    row.estimate += task.estimate ?? 0;
    row.actual += task.actual ?? 0;
    row.delta = row.actual - row.estimate;
  }
  for (const task of dropped) {
    ensureGroup(reviewGroup(task, groupingTags)).dropped += 1;
  }
  for (const task of delayedOpen) {
    ensureGroup(reviewGroup(task, groupingTags)).delayedOpen += 1;
  }

  return {
    from,
    to,
    done: done.length,
    dropped: dropped.length,
    delayedOpen: delayedOpen.length,
    estimate,
    byGroup: Array.from(groupMap.values()).sort(reviewGroupSort),
    samples: {
      done: done.slice(0, limit).map((t) => reviewTask(t, groupingTags)),
      dropped: dropped.slice(0, limit).map((t) => reviewTask(t, groupingTags)),
      delayedOpen: delayedOpen.slice(0, limit).map((t) => reviewTask(t, groupingTags)),
    },
  };
}

function terminalDate(t: ParsedTask): string | null {
  return t.completed ?? t.cancelled ?? extractEmojiDate(t.rawLine, "❌");
}

function extractEmojiDate(raw: string, emoji: string): string | null {
  const escaped = emoji.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return raw.match(new RegExp(`${escaped}\\s*(\\d{4}-\\d{2}-\\d{2})`))?.[1] ?? null;
}

function estimateReview(done: ParsedTask[]): ReviewRangeSummary["estimate"] {
  const actual = done.reduce((sum, task) => sum + (task.actual ?? 0), 0);
  const estimate = done.reduce((sum, task) => sum + (task.estimate ?? 0), 0);
  const withBoth = done.filter((task) => (task.estimate ?? 0) > 0 && (task.actual ?? 0) > 0);
  const ratios = withBoth.map((task) => (task.actual ?? 0) / (task.estimate ?? 1));
  const within = ratios.filter((ratio) => ratio >= 0.8 && ratio <= 1.25);
  return {
    actual,
    estimate,
    delta: actual - estimate,
    ratio: estimate > 0 ? actual / estimate : null,
    withBoth: withBoth.length,
    withinBand: {
      count: within.length,
      total: ratios.length,
      pct: ratios.length > 0 ? Math.round((within.length / ratios.length) * 100) : 0,
    },
  };
}

function reviewGroup(task: ParsedTask, groupingTags: string[]): string {
  for (const tag of groupingTags) {
    if (task.tags.includes(tag)) return tag;
  }
  return "unclassified";
}

function reviewGroupSort(a: ReviewGroupSummary, b: ReviewGroupSummary): number {
  const scoreA = a.done + a.dropped + a.delayedOpen;
  const scoreB = b.done + b.dropped + b.delayedOpen;
  if (scoreA !== scoreB) return scoreB - scoreA;
  return a.group.localeCompare(b.group);
}

function reviewTask(t: ParsedTask, groupingTags: string[]): ReviewTask {
  return {
    id: t.id,
    title: t.title,
    group: reviewGroup(t, groupingTags),
    status: t.status,
    completed: t.completed,
    cancelled: t.cancelled,
    scheduled: t.scheduled,
    deadline: t.deadline,
    estimate: t.estimate,
    actual: t.actual,
  };
}

function briefTask(t: ParsedTask, reason: string, today: string, tomorrow: string): AgentBriefTask {
  return {
    id: t.id,
    title: t.title,
    reason,
    scheduled: t.scheduled,
    deadline: t.deadline,
    estimate: t.estimate,
    tags: t.tags,
    actions: briefActions(t, today, tomorrow),
  };
}

function briefActions(t: ParsedTask, today: string, tomorrow: string): AgentBriefAction[] {
  const ref = quoteCli(t.id);
  const actions: AgentBriefAction[] = [
    { label: "done", command: `obsidian task-center:done ref=${ref}` },
    { label: "abandon", command: `obsidian task-center:abandon ref=${ref}` },
  ];
  if (t.scheduled !== today) {
    actions.push({ label: "schedule_today", command: `obsidian task-center:schedule ref=${ref} date=${today}` });
  }
  actions.push({ label: "schedule_tomorrow", command: `obsidian task-center:schedule ref=${ref} date=${tomorrow}` });
  actions.push({ label: "add_actual_15m", command: `obsidian task-center:actual ref=${ref} minutes=+15m` });
  return actions;
}

function quoteCli(v: string): string {
  return `'${v.replace(/'/g, "'\\''")}'`;
}

function addDaysISO(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map((part) => parseInt(part, 10));
  const d = new Date(year, month - 1, day);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, "0")}-${d.getDate().toString().padStart(2, "0")}`;
}

export function shortEst(mins: number | null): string {
  return mins ? formatMinutes(mins) : "—";
}

function effectiveDates(all: ParsedTask[]): EffectiveTask[] {
  return deriveEffectiveTasks(all).map(task => ({ ...task, scheduled: task.effectiveScheduled, deadline: task.effectiveDeadline }));
}
