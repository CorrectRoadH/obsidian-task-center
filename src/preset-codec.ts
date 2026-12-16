import type {
  AreaBase,
  AreaConfig,
  DropEffect,
  GridAreaConfig,
  LayoutNode,
  ListAreaConfig,
  QueryPreset,
  QueryPresetFilters,
  QueryPresetValidationError,
  QueryPresetValidationResult,
  QueryPresetViewConfig,
  QueryTray,
  QueryViewType,
  QueryStatus,
  QueryTimeFilters,
  StackConfig,
} from "./types";
import { t as tr } from "./i18n";
import { BUILTIN_VIEW_DATA } from "./builtin-views/index";
// US-109z2 / REFACTOR.md D5: status schema lives in the query layer so the pure
// query pipeline (filter / projection) never imports up into saved-views.
// Re-exported here for the view layer's existing import sites.
import {
  isQueryTimeField,
  QUERY_TIME_FIELDS,
  validateAreaWhen,
  validateAreaDrop,
  normalizeQueryStatus,
  resolveTagFilter,
  tagsToExpr,
} from "./query/schema";
export { normalizeQueryStatus, resolveTagFilter, tagsToExpr };
export const BUILTIN_QUERY_TABS = ["today", "week", "month", "todo", "unscheduled", "completed", "dropped"] as const;
export type BuiltinQueryTab = typeof BUILTIN_QUERY_TABS[number];

export const BUILTIN_SAVED_VIEW_IDS: Record<BuiltinQueryTab, string> = {
  today: "preset-today",
  week: "preset-week",
  month: "preset-month",
  todo: "preset-todo",
  unscheduled: "preset-unscheduled",
  completed: "preset-completed",
  dropped: "preset-dropped",
};

export const DEFAULT_BUILTIN_LABELS: Record<BuiltinQueryTab, string> = {
  today: "Today",
  week: "Week",
  month: "Month",
  todo: "TODO",
  unscheduled: "Unscheduled",
  completed: "Completed",
  dropped: "Dropped",
};

export interface SavedViewFilters {
  search: string;
  tag: string;
  time: QueryTimeFilters;
  status: QueryStatus;
  view?: QueryPresetViewConfig;
}

export interface AppliedSavedViewFilters extends SavedViewFilters {
  savedViewId: string | null;
}

export function builtinSavedViewId(tab: BuiltinQueryTab): string {
  return BUILTIN_SAVED_VIEW_IDS[tab];
}

export function builtinSavedViewIdForLegacyTab(tab: string | null | undefined): string | null {
  if (!tab || !(tab in BUILTIN_SAVED_VIEW_IDS)) return null;
  return BUILTIN_SAVED_VIEW_IDS[tab as BuiltinQueryTab];
}

export function isBuiltinSavedViewId(id: string): boolean {
  return Object.values(BUILTIN_SAVED_VIEW_IDS).includes(id);
}

export function builtinSavedViewKind(id: string): BuiltinQueryTab | null {
  return BUILTIN_QUERY_TABS.find((tab) => BUILTIN_SAVED_VIEW_IDS[tab] === id) ?? null;
}

export function createSavedViewId(): string {
  return defaultSavedViewId();
}

function normalizeQueryViewType(type: string | null | undefined): QueryViewType {
  return type === "week" || type === "month" ? type : "list";
}

function normalizeTimeFilters(time: unknown): QueryTimeFilters {
  const raw = isRecord(time) ? time : {};
  const out: QueryTimeFilters = {};
  for (const key of QUERY_TIME_FIELDS) {
    const value = raw[key];
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (trimmed) out[key] = trimmed;
  }
  return out;
}


export function defaultSavedViewId(): string {
  return `sv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function seededBuiltinQueryPreset(tab: BuiltinQueryTab, name: string): QueryPreset {
  const data = BUILTIN_VIEW_DATA[tab] ?? BUILTIN_VIEW_DATA.unscheduled;
  // JSON imports infer wide literal types; normalizeQueryPreset validates the
  // shape at runtime, so cast through unknown.
  return normalizeQueryPreset({ ...data, name } as unknown as QueryPreset);
}

function parseDslRoot(text: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(tr("dsl.json", { detail }));
  }
  if (!isRecord(parsed)) {
    throw new Error(tr("dsl.object", { path: "DSL" }));
  }
  return parsed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function stringOrFallback(value: unknown, fallback: string): string {
  return typeof value === "string" ? value.trim() : fallback;
}

function booleanOrFallback(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

// ── QueryPreset DSL — canonical model (VAL-CORE-005, VAL-CORE-006, VAL-CROSS-002) ──

/**
 * Normalize a QueryPreset: ensure required fields, trim strings,
 * normalize status/tags/time, coerce view type.
 */
export function normalizeQueryPreset(raw: QueryPreset): QueryPreset {
  const view = normalizeQueryPresetView(raw.view);
  return {
    id: (typeof raw.id === "string" ? raw.id.trim() : "") || defaultSavedViewId(),
    name: (typeof raw.name === "string" ? raw.name.trim() : "") || "Query",
    builtin: !!raw.builtin,
    hidden: !!raw.hidden,
    view,
  };
}

function normalizeQueryPresetFilters(raw: unknown): QueryPresetFilters {
  const filters = isRecord(raw) ? raw : {};
  const search = typeof filters.search === "string" ? filters.search.trim() : "";
  // US-109d4: tags 统一迁移成单一 { expr } 形态——任何旧形态（裸数组 / 逗号串 /
  // 三态 { values, mode, exclude }）在归一化时一次性转成等价表达式字符串，求值层
  // 也兼容旧输入。这是旧 data.json 的迁移点：加载即升级，落库即 canonical。
  const tagExpr = tagsToExpr(filters.tags).trim();
  const status = normalizeQueryStatus(filters.status);
  const time = normalizeTimeFilters(filters.time);
  const out: QueryPresetFilters = {};
  if (search) out.search = search;
  if (tagExpr) out.tags = { expr: tagExpr };
  out.status = status;
  if (Object.keys(time).length > 0) out.time = time;
  return out;
}

function queryFiltersHaveActiveConditions(filters: QueryPresetFilters): boolean {
  return !!(
    filters.search
    // US-109d4: tag 活跃 = 迁移后的表达式非空（裸数组 / 三态 / { expr } 都覆盖）。
    || tagsToExpr(filters.tags).trim()
    || (filters.status !== undefined && filters.status !== "all")
    || (filters.time && Object.keys(filters.time).length > 0)
  );
}

function mergeQueryFilters(base: QueryPresetFilters, local: QueryPresetFilters | undefined): QueryPresetFilters {
  const normalizedBase = normalizeQueryPresetFilters(base);
  const normalizedLocal = normalizeQueryPresetFilters(local);
  if (!queryFiltersHaveActiveConditions(normalizedBase)) return normalizedLocal;
  if (!queryFiltersHaveActiveConditions(normalizedLocal)) return normalizedBase;

  const out: QueryPresetFilters = { ...normalizedLocal };
  if (normalizedBase.search && !normalizedLocal.search) out.search = normalizedBase.search;

  // US-109d4: 合并 base + local 的标签过滤——各自转表达式，用 AND 连接（都非空时
  // 各加括号保优先级），收敛进同一个 { expr }。
  const baseExpr = tagsToExpr(normalizedBase.tags).trim();
  const localExpr = tagsToExpr(normalizedLocal.tags).trim();
  if (baseExpr && localExpr) {
    out.tags = { expr: `(${baseExpr}) and (${localExpr})` };
  } else if (baseExpr || localExpr) {
    out.tags = { expr: baseExpr || localExpr };
  }

  if (normalizedBase.status !== "all" && normalizedLocal.status === "all") {
    out.status = normalizedBase.status;
  }
  if (normalizedBase.time || normalizedLocal.time) {
    out.time = { ...(normalizedBase.time ?? {}), ...(normalizedLocal.time ?? {}) };
  }
  return normalizeQueryPresetFilters(out);
}

function applyBaseFiltersToLayout(layout: LayoutNode, filters: QueryPresetFilters): LayoutNode {
  if (!queryFiltersHaveActiveConditions(filters)) return layout;
  if (isStackLayout(layout)) {  // fix-forward：本地类型守卫（原提交误用了未导入的 isStackNode）
    const out: StackConfig = {
      ...layout,
      children: layout.children.map((child) => applyBaseFiltersToLayout(child, filters)),
    };
    return out;
  }
  switch (layout.type) {
    case "list":
    case "grid":
    case "week":
    case "month":
      return { ...layout, when: mergeQueryFilters(filters, layout.when) };
    case "drop":
    case "unknown":
      return layout;
  }
}

// View 现在是一棵 area 布局树。normalize 同时接受新形状（{layout}）和
// 旧形状（{type, preset, sections, tray, matrix, orderBy}），旧形状一次性
// 迁移成 { layout }。preset 字段被丢弃。
function normalizeQueryPresetView(raw: unknown): QueryPresetViewConfig {
  const cfg = isRecord(raw) ? raw : {};
  if ("layout" in cfg) {
    return { layout: normalizeLayoutNode(cfg.layout) };
  }
  return { layout: migrateLegacyViewToLayout(cfg) };
}

function normalizeLayoutNode(raw: unknown): LayoutNode {
  if (isRecord(raw) && typeof raw.dir === "string" && Array.isArray(raw.children)) {
    const dir = raw.dir === "row" ? "row" : "col";
    const children = raw.children
      .map((c) => normalizeLayoutNode(c))
      .filter((c): c is LayoutNode => c !== null);
    const out: StackConfig = { dir, children: children.length > 0 ? children : [{ type: "list" }] };
    const weight = typeof raw.weight === "number" && raw.weight > 0 ? raw.weight : undefined;
    if (weight !== undefined) out.weight = weight;
    return out;
  }
  return normalizeArea(raw);
}

function normalizeDropEffect(raw: unknown): DropEffect | undefined {
  if (!isRecord(raw)) return undefined;
  const out: DropEffect = {};
  if (raw.setStatus === "dropped" || raw.setStatus === "done") out.setStatus = raw.setStatus;
  if (typeof raw.setScheduled === "string" && raw.setScheduled.trim()) out.setScheduled = raw.setScheduled.trim();
  if (raw.clearScheduled === true) out.clearScheduled = true;
  return Object.keys(out).length > 0 ? out : undefined;
}

function normalizeArea(raw: unknown): AreaConfig {
  const cfg = isRecord(raw) ? raw : {};
  const type = typeof cfg.type === "string" ? cfg.type : "list";
  const id = typeof cfg.id === "string" && cfg.id.trim() ? cfg.id.trim() : undefined;
  const title = typeof cfg.title === "string" && cfg.title.trim() ? cfg.title.trim() : undefined;
  const weight = typeof cfg.weight === "number" && cfg.weight > 0 ? cfg.weight : undefined;
  const onDrop = normalizeDropEffect(cfg.onDrop);
  const base: AreaBase = {};
  if (id) base.id = id;
  if (title) base.title = title;
  if (weight !== undefined) base.weight = weight;
  if (onDrop) base.onDrop = onDrop;

  const orderBy = Array.isArray(cfg.orderBy)
    ? cfg.orderBy.map((v) => (typeof v === "string" ? v.trim() : "")).filter(Boolean)
    : undefined;

  // US-109z2: date areas carry their own `when` too (no tab-level filter).
  const dateWhen = isRecord(cfg.when) ? normalizeQueryPresetFilters(cfg.when) : undefined;
  switch (type) {
    case "week":
      return {
        ...base,
        type: "week",
        ...(dateWhen && Object.keys(dateWhen).length > 0 ? { when: dateWhen } : {}),
        ...(cfg.firstDayOfWeek === "monday" || cfg.firstDayOfWeek === "sunday" ? { firstDayOfWeek: cfg.firstDayOfWeek } : {}),
      };
    case "month":
      return {
        ...base,
        type: "month",
        ...(dateWhen && Object.keys(dateWhen).length > 0 ? { when: dateWhen } : {}),
        ...(cfg.firstDayOfWeek === "monday" || cfg.firstDayOfWeek === "sunday" ? { firstDayOfWeek: cfg.firstDayOfWeek } : {}),
      };
    case "drop":
      return { ...base, type: "drop", onDrop: onDrop ?? { setStatus: "dropped" } };
    case "grid":
    case "list": {
      const when = isRecord(cfg.when) ? normalizeQueryPresetFilters(cfg.when) : undefined;
      const limit = typeof cfg.limit === "number" && cfg.limit > 0 ? cfg.limit : undefined;
      const emptyText = typeof cfg.emptyText === "string" && cfg.emptyText.trim() ? cfg.emptyText.trim() : undefined;
      const out: ListAreaConfig | GridAreaConfig = { ...base, type: type === "grid" ? "grid" : "list" };
      if (when && Object.keys(when).length > 0) out.when = when;
      if (out.type === "list") {
        if (cfg.groupBy === "scheduledPeriod" || isQueryTimeField(cfg.groupBy)) out.groupBy = cfg.groupBy;
        if (typeof cfg.hideEmpty === "boolean") out.hideEmpty = cfg.hideEmpty;
      }
      if (orderBy && orderBy.length > 0) out.orderBy = orderBy;
      if (limit !== undefined) out.limit = limit;
      if (out.type === "grid") {
        if (cfg.layout === "regular" || cfg.layout === "masonry") out.layout = cfg.layout;
        if (validPixels(cfg.minColumnWidth, 1)) out.minColumnWidth = cfg.minColumnWidth;
        if (validPixels(cfg.gap, 0)) out.gap = cfg.gap;
      }
      if (emptyText) out.emptyText = emptyText;
      return out;
    }
    default:
      // 不认识的 area.type（含已删除的 matrix）→ unknown area，保留原始 JSON
      // 供视图层渲染「未知类型 + JSON」，而不是静默退化成 list。
      return { ...base, type: "unknown", rawType: type, raw };
  }
}

// 旧形状 {type, preset, sections, tray, matrix, orderBy} → 布局树。
function migrateLegacyViewToLayout(cfg: Record<string, unknown>): LayoutNode {
  const type = normalizeQueryViewType(typeof cfg.type === "string" ? cfg.type : undefined);
  const orderBy = Array.isArray(cfg.orderBy)
    ? cfg.orderBy.map((v) => (typeof v === "string" ? v.trim() : "")).filter(Boolean)
    : undefined;
  const tray = isRecord(cfg.tray) ? normalizeQueryTray(cfg.tray) : undefined;

  let base: AreaConfig;
  if (type === "week") base = { type: "week" };
  else if (type === "month") base = { type: "month" };
  else {
    // Legacy `sections` are intentionally dropped: list no longer groups
    // internally. Legacy builtin layouts are seeded once by
    // migrateLegacyQueryPreset; modern saved layouts remain user-owned.
    const list: ListAreaConfig = { type: "list" };
    if (orderBy && orderBy.length > 0) list.orderBy = orderBy;
    base = list;
  }

  if (tray) {
    const trayArea: ListAreaConfig = {
      type: "list",
      id: "unscheduled-tray",
      title: tray.title,
      when: tray.filters,
      onDrop: { clearScheduled: true },
    };
    if (tray.orderBy && tray.orderBy.length > 0) trayArea.orderBy = tray.orderBy;
    return { dir: "col", children: [base, trayArea] };
  }
  return base;
}

function normalizeQueryTray(raw: unknown): QueryTray | undefined {
  const cfg = isRecord(raw) ? raw : {};
  const enabled = typeof cfg.enabled === "boolean" ? cfg.enabled : false;
  if (!enabled) return undefined;
  const title = typeof cfg.title === "string" ? cfg.title.trim() : "Tray";
  const filters: QueryPresetFilters = isRecord(cfg.filters) ? normalizeQueryPresetFilters(cfg.filters) : {};
  const orderBy: string[] | undefined = Array.isArray(cfg.orderBy)
    ? cfg.orderBy.map((v) => (typeof v === "string" ? v.trim() : "")).filter(Boolean)
    : undefined;
  const out: QueryTray = { enabled, title, filters };
  if (orderBy && orderBy.length > 0) out.orderBy = orderBy;
  return out;
}

// ── 布局树校验与遍历 ──
// 新提交 DSL 仅支持 list / grid / week / month / drop；已存未知类型由归一化兜底。

function validationIssue(errors: QueryPresetValidationError[], path: string, rule: string, code = "invalid_field", position?: number): void {
  errors.push({ section: "view", code, message: tr(`dsl.${rule}` as Parameters<typeof tr>[0], { path, n: position ?? 1 }) });
}

function validPixels(value: unknown, min: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min;
}

function validateLayoutNode(raw: unknown, errors: QueryPresetValidationError[], path: string): void {
  if (!isRecord(raw)) {
    validationIssue(errors, path, "object", "invalid_layout");
    return;
  }
  if (raw.weight !== undefined && (typeof raw.weight !== "number" || !Number.isFinite(raw.weight) || raw.weight <= 0)) {
    validationIssue(errors, `${path}.weight`, "positive");
  }
  if ("dir" in raw || "children" in raw) {
    if (raw.dir !== "row" && raw.dir !== "col") validationIssue(errors, `${path}.dir`, "direction", "invalid_stack_dir");
    if (!Array.isArray(raw.children) || raw.children.length === 0) validationIssue(errors, `${path}.children`, "children", "invalid_stack_children");
    else raw.children.forEach((c, i) => validateLayoutNode(c, errors, `${path}.children[${i}]`));
    return;
  }
  const type = raw.type === undefined ? "list" : raw.type;
  if (typeof type !== "string") {
    validationIssue(errors, `${path}.type`, "string", "invalid_area_type");
    return;
  }
  // US-103c: submission is strict; stored unknown nodes still use normalizeArea.
  if (!["list", "grid", "week", "month", "drop"].includes(type)) {
    validationIssue(errors, `${path}.type`, "areaType", "unknown_area_type");
    return;
  }
  const fields = ["type", "id", "title", "weight", "when", "onDrop", "firstDayOfWeek", "density", "emptyText", "limit", "orderBy"];
  if (type === "list") {
    fields.push("groupBy", "hideEmpty");
    if (raw.hideEmpty !== undefined && typeof raw.hideEmpty !== "boolean") validationIssue(errors, path + ".hideEmpty", "hideEmpty");
    if (raw.groupBy !== undefined && raw.groupBy !== "scheduledPeriod" && !isQueryTimeField(raw.groupBy)) validationIssue(errors, path + ".groupBy", "groupBy");
  }
  if (type === "grid") {
    fields.push("layout", "gap", "minColumnWidth");
    if (raw.layout !== undefined && raw.layout !== "regular" && raw.layout !== "masonry") validationIssue(errors, path + ".layout", "gridLayout");
    if (raw.minColumnWidth !== undefined && !validPixels(raw.minColumnWidth, 1)) validationIssue(errors, path + ".minColumnWidth", "gridWidth");
    if (raw.gap !== undefined && !validPixels(raw.gap, 0)) validationIssue(errors, path + ".gap", "gridGap");
  }
  for (const key of Object.keys(raw)) {
    if (!fields.includes(key)) validationIssue(errors, `${path}.${key}`, "unsupported");
  }
  for (const key of ["id", "title", "emptyText"]) {
    if (raw[key] !== undefined && typeof raw[key] !== "string") validationIssue(errors, `${path}.${key}`, "string");
  }
  if (raw.when !== undefined) {
    if (type === "drop") validationIssue(errors, `${path}.when`, "unsupported");
    else for (const issue of validateAreaWhen(raw.when)) {
      validationIssue(errors, `${path}.when${issue.field ? `.${issue.field}` : ""}`, issue.rule, `invalid_${issue.field.split(".")[0] || "when"}`, issue.position);
    }
  }
  if (type === "drop" && raw.onDrop === undefined) validationIssue(errors, `${path}.onDrop`, "abandonOnly", "drop_requires_on_drop");
  else if (raw.onDrop !== undefined) for (const issue of validateAreaDrop(type, raw.onDrop)) {
    validationIssue(errors, `${path}.${issue.field}`, issue.rule, "invalid_on_drop");
  }
  if (raw.firstDayOfWeek !== undefined && (!["week", "month"].includes(type) || (raw.firstDayOfWeek !== "monday" && raw.firstDayOfWeek !== "sunday"))) {
    validationIssue(errors, `${path}.firstDayOfWeek`, "weekStart");
  }
  if (raw.density !== undefined) validationIssue(errors, `${path}.density`, "unsupported");
  if (raw.emptyText !== undefined && type !== "list" && type !== "grid") validationIssue(errors, `${path}.emptyText`, "unsupported");
  if (raw.limit !== undefined && (typeof raw.limit !== "number" || !Number.isInteger(raw.limit) || raw.limit <= 0)) validationIssue(errors, `${path}.limit`, "positive");
  if (raw.orderBy !== undefined) {
    const orderTokens = ["deadline_asc", "deadline_desc", "scheduled_asc", "scheduled_desc", "created_desc", "completed_desc", "deadline_risk", "priority_desc", "title_asc", "title_desc"];
    if (!Array.isArray(raw.orderBy) || !raw.orderBy.every(v => typeof v === "string" && orderTokens.includes(v))) validationIssue(errors, `${path}.orderBy`, "sort");
  }
  for (const key of ["limit", "orderBy"]) {
    if (raw[key] !== undefined && type !== "list" && type !== "grid") validationIssue(errors, `${path}.${key}`, "unsupported");
  }
}

/** 深度优先收集布局树里所有 area 叶子（顺序 = 渲染顺序）。 */
export function collectAreas(layout: LayoutNode): AreaConfig[] {
  if (isStackLayout(layout)) {
    return layout.children.flatMap((c) => collectAreas(c));
  }
  return [layout];
}

function isStackLayout(node: LayoutNode): node is StackConfig {
  return (node as StackConfig).dir !== undefined && Array.isArray((node as StackConfig).children);
}

/** 布局里第一个匹配类型的 area，找不到返回 null。 */
export function findAreaByType<T extends AreaConfig["type"]>(
  layout: LayoutNode,
  type: T,
): Extract<AreaConfig, { type: T }> | null {
  for (const area of collectAreas(layout)) {
    if (area.type === type) return area as Extract<AreaConfig, { type: T }>;
  }
  return null;
}

/**
 * Validate a QueryPreset and return section-specific errors.
 * VAL-CORE-006: Errors point to `filters` or `view`.
 */
export function validateQueryPreset(raw: unknown): QueryPresetValidationResult {
  const errors: QueryPresetValidationError[] = [];

  if (!isRecord(raw)) {
    errors.push({ section: "filters", code: "not_object", message: tr("dsl.object", { path: "QueryPreset" }) });
    return { valid: false, errors };
  }

  // Name
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  if (!name) {
    errors.push({ section: "filters", code: "missing_name", message: tr("dsl.name") });
  }

  if (isLegacyQueryDslInput(raw)) {
    errors.push({ section: "view", code: "legacy_query", message: tr("dsl.legacy") });
  }
  const view = raw.view;
  if (view !== undefined && !isRecord(view)) validationIssue(errors, "view", "object", "invalid_view");
  else if (isRecord(view) && "layout" in view) validateLayoutNode(view.layout, errors, "view.layout");

  return { valid: errors.length === 0, errors };
}

/**
 * Detect whether an object is a legacy SavedTaskView (flat shape with top-level
 * `search` / `tag` / `time` / `status` rather than nested `filters`).
 * VAL-CORE-005 / VAL-CROSS-002: these are rejected during settings load.
 */
export function isLegacySavedTaskView(obj: unknown): boolean {
  if (!isRecord(obj)) return false;
  // A QueryPreset has `filters` as a nested object. Legacy SavedTaskView
  // has flat `search` / `tag` / `time` / `status` at top level.
  if (isRecord(obj.filters)) return false; // has nested filters → QueryPreset
  const hasFlatLegacyField =
    "search" in obj
    || "tag" in obj
    || "time" in obj
    || "status" in obj;
  // It might also have `id` and `name` (both models share these).
  return hasFlatLegacyField;
}

/**
 * US-414: detect whether a stored view object is in ANY legacy shape that
 * needs migrating to the current model. Two cases:
 *   1. legacy flat SavedTaskView (top-level search/tag/time/status), and
 *   2. an otherwise-modern QueryPreset (nested `filters`) whose `view` still
 *      uses the OLD DSL — `{type, preset, sections, tray, matrix}` instead of
 *      the current `{ layout }` tree.
 * Used to gate the full-view upgrade screen (US-415). The data transform is
 * idempotent: re-running detection on a normalized preset returns false.
 */
export function isLegacyQueryPresetShape(obj: unknown): boolean {
  if (!isRecord(obj)) return false;
  if (isLegacySavedTaskView(obj)) return true;
  // 只有「带实际条件」的 tab 级 filters 才需要迁移（下推进各 area 的 when）。
  // 空 filters（{} / {status:"all"}）不算 legacy，避免对新结构数据误弹迁移闸门。
  if (isRecord(obj.filters) && queryFiltersHaveActiveConditions(normalizeQueryPresetFilters(obj.filters))) return true;
  const view = obj.view;
  if (isRecord(view) && !("layout" in view)) {
    // Old view DSL hallmark keys. An empty `{}` view is not flagged — it
    // normalizes to a default layout without being "legacy".
    return (
      "type" in view
      || "preset" in view
      || "sections" in view
      || "tray" in view
      || "matrix" in view
    );
  }
  return false;
}

function isLegacyQueryDslInput(obj: unknown): boolean {
  if (!isRecord(obj)) return false;
  if (isLegacySavedTaskView(obj)) return true;
  if ("filters" in obj || "summary" in obj) return true;
  const view = obj.view;
  if (isRecord(view)) {
    return (
      "type" in view
      || "preset" in view
      || "sections" in view
      || "tray" in view
      || "matrix" in view
    );
  }
  return false;
}

/**
 * US-414: migrate a legacy SavedTaskView (flat `search`/`tag`/`time`/`status`
 * + legacy `view: {type, preset, sections, tray, matrix}`) into a normalized
 * QueryPreset. Pure function — never throws on bad fields; everything degrades
 * to defaults via `normalizeQueryPreset`. Legacy tab-level filters are pushed
 * down into each task-rendering area's `when`; the legacy `view` shape is
 * handed to `normalizeQueryPresetView`, whose `migrateLegacyViewToLayout`
 * already turns `{type, preset, sections, tray, matrix}` into a `layout` tree.
 */
export function migrateLegacySavedTaskView(raw: unknown): QueryPreset {
  return migrateLegacyQueryPreset(raw);
}

export function migrateLegacyQueryPreset(raw: unknown): QueryPreset {
  const obj = isRecord(raw) ? raw : {};
  const filters: Record<string, unknown> = {};
  if (isRecord(obj.filters)) {
    Object.assign(filters, obj.filters);
  } else {
    if (typeof obj.search === "string") filters.search = obj.search;
    // Legacy `tag` is a comma-separated string; normalizeDslTags accepts it.
    if (typeof obj.tag === "string" || Array.isArray(obj.tag)) filters.tags = obj.tag;
    if ("status" in obj) filters.status = obj.status;
    if (isRecord(obj.time)) filters.time = obj.time;
  }
  const baseFilters = normalizeQueryPresetFilters(filters);
  const builtinKind = typeof obj.id === "string" ? builtinSavedViewKind(obj.id) : null;
  const legacyBuiltinView = builtinKind && !(isRecord(obj.view) && "layout" in obj.view)
    ? seededBuiltinQueryPreset(builtinKind, DEFAULT_BUILTIN_LABELS[builtinKind]).view
    : null;
  const normalized = normalizeQueryPreset({
    id: typeof obj.id === "string" ? obj.id : defaultSavedViewId(),
    name: typeof obj.name === "string" ? obj.name : "",
    builtin: !!obj.builtin,
    hidden: !!obj.hidden,
    // Old `view` is the legacy {type, preset, sections, tray, matrix} shape;
    // normalizeQueryPresetView migrates it to a layout tree.
    view: legacyBuiltinView ?? (isRecord(obj.view) ? obj.view : {}),
  } as unknown as QueryPreset);
  return normalizeQueryPreset({
    ...normalized,
    view: { layout: applyBaseFiltersToLayout(normalized.view.layout, baseFilters) },
  });
}

/**
 * Serialize a QueryPreset to JSON DSL string.
 */
export function stringifyQueryPreset(preset: QueryPreset): string {
  return JSON.stringify(normalizeQueryPreset(preset), null, 2);
}

/**
 * Parse a JSON DSL string into a normalized QueryPreset.
 */
export function parseQueryDsl(
  text: string,
  existing: Partial<Pick<QueryPreset, "id" | "name" | "builtin" | "hidden">> = {},
): QueryPreset {
  return parseQueryObject(parseDslRoot(text), existing);
}

function parseQueryObject(raw: Record<string, unknown>, existing: Partial<QueryPreset>, requireLayout = false): QueryPreset {
  const base = "query" in raw && isRecord(raw.query) ? raw.query : raw;

  // US-217a: CLI / GUI DSL input must not accept pre-1.0 DSL emitted by old
  // agent skills. Stored data.json still migrates elsewhere; direct input is
  // rejected so old `filters` / `summary` / `view.type` fields are not silently
  // dropped into an accidental full-vault query.
  if (isLegacyQueryDslInput(base)) {
    throw new Error(tr("dsl.legacy"));
  }

  if (requireLayout && (!isRecord(base.view) || !isRecord(base.view.layout))) {
    throw new Error(tr("dsl.object", { path: "view.layout" }));
  }
  const name = stringOrFallback(base.name, existing.name ?? "");
  if (!name.trim()) {
    throw new Error(tr("dsl.name"));
  }

  // VAL-CORE-006: validate raw input BEFORE normalization so invalid
  // values (e.g. unknown view type, bad tags, bad summary) are caught
  // rather than silently coerced to defaults.
  const validation = validateQueryPreset({ ...base, name });
  if (!validation.valid) {
    const details = validation.errors
      .map((e) => `[${e.section}] ${e.code}: ${e.message}`)
      .join("；");
    throw new Error(tr("dsl.validation", { details }));
  }

  return normalizeQueryPreset({
    id: stringOrFallback(base.id, existing.id ?? defaultSavedViewId()),
    name,
    builtin: booleanOrFallback(base.builtin, existing.builtin ?? false),
    hidden: booleanOrFallback(base.hidden, existing.hidden ?? false),
    view: isRecord(base.view) ? base.view : { layout: { type: "list" } },
  } as unknown as QueryPreset);
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/customize.md#dsl
export function parseLayoutDraft(text: string, active: QueryPreset): QueryPreset {
  const { view } = parseQueryObject(parseDslRoot(text), active, true);
  return normalizeQueryPreset({ ...active, view });
}

/**
 * Builtin QueryPreset factory — produces the 7 default presets
 * matching VAL-GUI-003: 今日, 本周, 本月, TODO, 未排期, 已完成, 已放弃.
 */
