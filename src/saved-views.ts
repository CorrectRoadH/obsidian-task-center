import type { QueryPreset, QueryPresetViewConfig, QueryStatus, QueryTimeFilters } from "./types";
import {
  isLegacyQueryPresetShape,
  migrateLegacyQueryPreset,
  defaultSavedViewId,
  BUILTIN_QUERY_TABS,
  DEFAULT_BUILTIN_LABELS,
  builtinSavedViewKind,
  normalizeQueryPreset,
  normalizeQueryStatus,
  seededBuiltinQueryPreset,
  isBuiltinSavedViewId,
  type BuiltinQueryTab,
  type AppliedSavedViewFilters,
} from "./preset-codec";
export * from "./preset-codec";

export function createBuiltinQueryPresets(
  labels: Partial<Record<BuiltinQueryTab, string>> = {},
): QueryPreset[] {
  return BUILTIN_QUERY_TABS.map((tab) =>
    seededBuiltinQueryPreset(tab, labels[tab] ?? DEFAULT_BUILTIN_LABELS[tab])
  );
}

// ── QueryPreset-native runtime helpers (VAL-CORE-005: no fromQueryPreset bridge) ──

/**
 * Ensure the 7 builtin QueryPreset tabs are present, preserving user
 * modifications and saved order. Only missing defaults are appended.
 * This is the QueryPreset-native replacement for `ensureBuiltinSavedViews`
 * — it does NOT call `fromQueryPreset`.
 */
export function ensureBuiltinQueryPresets(
  presets: readonly QueryPreset[],
  labels: Partial<Record<BuiltinQueryTab, string>> = {},
  deletedBuiltinIds: readonly string[] = [],
): QueryPreset[] {
  const tombstoned = new Set(deletedBuiltinIds);
  const existingIds = new Set(presets.map((p) => p.id));
  const out = presets.map((preset) => {
    const current = isLegacyQueryPresetShape(preset) ? migrateLegacyQueryPreset(preset) : preset;
    return normalizeQueryPreset({
      ...current,
      builtin: isBuiltinSavedViewId(current.id) || current.builtin,
    });
  });
  for (const tab of BUILTIN_QUERY_TABS) {
    const seeded = seededBuiltinQueryPreset(tab, labels[tab] ?? DEFAULT_BUILTIN_LABELS[tab]);
    if (!existingIds.has(seeded.id) && !tombstoned.has(seeded.id)) {
      out.push(seeded);
    }
  }
  return out;
}

export function restoreBuiltinQueryPresetById(
  presets: readonly QueryPreset[],
  id: string,
  labels: Partial<Record<BuiltinQueryTab, string>> = {},
  deletedBuiltinIds: readonly string[] = [],
): QueryPreset[] {
  const kind = builtinSavedViewKind(id);
  if (!kind) return [...presets];
  const seeded = seededBuiltinQueryPreset(kind, labels[kind] ?? DEFAULT_BUILTIN_LABELS[kind]);
  const index = presets.findIndex((p) => p.id === id);
  if (index === -1) {
    // US-109l: re-seed only this preset — keep any OTHER deleted presets gone by
    // passing the tombstone minus the id being restored.
    const remaining = deletedBuiltinIds.filter((x) => x !== id);
    return ensureBuiltinQueryPresets([...presets, seeded], labels, remaining);
  }
  return presets.map((p, i) => (i === index ? seeded : normalizeQueryPreset(p)));
}

export function restoreBuiltinQueryPresets(
  presets: readonly QueryPreset[],
  labels: Partial<Record<BuiltinQueryTab, string>> = {},
): QueryPreset[] {
  const customPresets = presets.filter((p) => !isBuiltinSavedViewId(p.id));
  return [...createBuiltinQueryPresets(labels), ...customPresets.map(normalizeQueryPreset)];
}

// US-109z2: a preset is identity + view only (no tab-level filters). Filter
// fields in `opts` are accepted for back-compat but ignored — filtering lives on
// each area's `when`.
export function createQueryPreset(
  name: string,
  opts: {
    search?: string;
    tags?: string[];
    time?: QueryTimeFilters;
    status?: QueryStatus;
    view?: QueryPresetViewConfig;
  },
  makeId: () => string = defaultSavedViewId,
): QueryPreset {
  return normalizeQueryPreset({
    id: makeId(),
    name: name.trim(),
    builtin: false,
    hidden: false,
    view: opts.view ?? { layout: { type: "list" } },
  });
}

export function upsertQueryPreset(presets: readonly QueryPreset[], preset: QueryPreset): QueryPreset[] {
  const normalized = normalizeQueryPreset(preset);
  const existingIndex = presets.findIndex((p) => p.id === normalized.id);
  if (existingIndex === -1) return [...presets, normalized];
  return presets.map((p) => (p.id === normalized.id ? normalized : p));
}

export function updateQueryPresetById(presets: readonly QueryPreset[], preset: QueryPreset): QueryPreset[] {
  const normalized = normalizeQueryPreset(preset);
  return presets.map((p) => (p.id === normalized.id ? normalized : p));
}

// US-109z2: presets have no tab-level filter, so the global filter state is
// always empty. This returns just the preset identity + view; the global filter
// fields stay empty (filtering is per-area `when`).
export function applyQueryPresetFilters(preset: QueryPreset): AppliedSavedViewFilters {
  const normalized = normalizeQueryPreset(preset);
  return {
    savedViewId: normalized.id,
    search: "",
    tag: "",
    time: {},
    status: "all",
    view: normalized.view,
  };
}

export function clearQueryPresetFilters(): AppliedSavedViewFilters {
  return {
    savedViewId: null,
    search: "",
    tag: "",
    time: {},
    status: "all",
    view: { layout: { type: "list" } },
  };
}

// US-109z2: presets never carry a tab-level filter anymore.
export function hasQueryPresetFilters(_preset: QueryPreset): boolean {
  return false;
}

export function suggestQueryPresetName(
  filters: { tags?: string[] | string; status?: QueryStatus },
  fallback: string,
): string {
  if (Array.isArray(filters.tags) && filters.tags.length > 0) {
    return filters.tags[0].replace(/^#/, "");
  }
  if (typeof filters.tags === "string" && filters.tags.trim()) {
    return filters.tags.trim().replace(/^#/, "");
  }
  const status = normalizeQueryStatus(filters.status);
  if (status !== "all") return status.join(",");
  return fallback;
}

export function visibleQueryPresets(presets: readonly QueryPreset[]): QueryPreset[] {
  return presets.map((p) => normalizeQueryPreset(p)).filter((p) => !p.hidden);
}

export function renameQueryPresetById(
  presets: readonly QueryPreset[],
  id: string,
  name: string,
): QueryPreset[] {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Query Tab 名称不能为空。");
  return presets.map((p) => (p.id === id ? normalizeQueryPreset({ ...p, name: trimmed }) : p));
}

export function deleteQueryPresetById(presets: readonly QueryPreset[], id: string): QueryPreset[] {
  return presets.filter((p) => p.id !== id);
}

export function setQueryPresetHiddenById(
  presets: readonly QueryPreset[],
  id: string,
  hidden: boolean,
): QueryPreset[] {
  return presets.map((p) => (p.id === id ? normalizeQueryPreset({ ...p, hidden }) : p));
}

export function duplicateQueryPreset(
  presets: readonly QueryPreset[],
  sourceId: string,
  name: string,
  makeId: () => string = defaultSavedViewId,
): QueryPreset {
  const source = presets.find((p) => p.id === sourceId);
  if (!source) throw new Error(`Query Tab 不存在：${sourceId}`);
  const normalized = normalizeQueryPreset(source);
  return normalizeQueryPreset({
    ...normalized,
    id: makeId(),
    name: name.trim(),
    builtin: false,
    hidden: false,
  });
}

export function moveQueryPresetById(
  presets: readonly QueryPreset[],
  id: string,
  direction: -1 | 1,
): QueryPreset[] {
  const index = presets.findIndex((p) => p.id === id);
  if (index === -1) return [...presets];
  const target = index + direction;
  if (target < 0 || target >= presets.length) return [...presets];
  const out = [...presets];
  const [item] = out.splice(index, 1);
  out.splice(target, 0, item);
  return out;
}

/**
 * 将指定 id 的 QueryPreset 移动到目标索引位置。
 * 拖动排序时需要将 tab 移到任意目标位置，而非仅 ±1 步。
 */
export function reorderQueryPresetById(
  presets: readonly QueryPreset[],
  id: string,
  targetIndex: number,
): QueryPreset[] {
  const index = presets.findIndex((p) => p.id === id);
  if (index === -1) return [...presets];
  if (index === targetIndex) return [...presets];
  const out = [...presets];
  const [item] = out.splice(index, 1);
  // targetIndex is the desired position in the original array;
  // after splice, indices shift so we clamp to valid range.
  const insertAt = Math.max(0, Math.min(targetIndex, out.length));
  out.splice(insertAt, 0, item);
  return out;
}

export function sameQueryPresetContent(a: QueryPreset, b: QueryPreset): boolean {
  const left = normalizeQueryPreset(a);
  const right = normalizeQueryPreset(b);
  return JSON.stringify({
    builtin: left.builtin,
    hidden: left.hidden,
    view: left.view,
  }) === JSON.stringify({
    builtin: right.builtin,
    hidden: right.hidden,
    view: right.view,
  });
}

// US-109z2: presets carry no tab-level tags anymore (filtering is per-area
// `when`). Kept as no-op stubs so call sites that seeded tag suggestions from
// the tab don't break; per-area tag candidates come from the visible tasks.
export function queryPresetTagString(_preset: QueryPreset): string {
  return "";
}

export function queryPresetTagsArray(_preset: QueryPreset): string[] {
  return [];
}

// ── VAL-GUI-004: delete undo plan / execute ──

/**
 * Snapshot-and-index plan used by deleteSavedViewWithConfirm (GUI) and
 * unit-testable without DOM.  `view` is normally a normalized copy from
 * visibleQueryTabs().
 */
export interface QueryPresetDeleteUndoPlan {
  snapshot: QueryPreset;
  originalIndex: number;
}

export function computeQueryPresetDeleteUndoPlan(
  presets: readonly QueryPreset[],
  view: QueryPreset,
): QueryPresetDeleteUndoPlan {
  return {
    snapshot: normalizeQueryPreset(view),
    originalIndex: presets.findIndex((p) => p.id === view.id),
  };
}

/**
 * Re-inserts the snapshot at `plan.originalIndex` (clamped to the current
 * array length) so undo restores the tab to its original position even when
 * other tabs were added/removed between delete and undo.
 */
export function executeQueryPresetDeleteUndo(
  presets: readonly QueryPreset[],
  plan: QueryPresetDeleteUndoPlan,
): QueryPreset[] {
  const result = [...presets];
  const insertIdx = Math.min(plan.originalIndex, result.length);
  result.splice(insertIdx, 0, plan.snapshot);
  return result;
}

// ── VAL-GUI-004: production-path delete-with-confirm-and-undo ──

/**
 * Injected callbacks for the delete-confirm-undo flow.
 *
 * Production (view.ts): `confirm` opens a Modal; `createUndoNotice` creates
 * a clickable Notice whose undo handler the caller wires to restore state.
 * Tests: inject stub spies to verify confirmation, deletion, and undo
 * without DOM dependencies.
 */
export interface QueryPresetDeleteFlowCallbacks {
  /** Show confirmation prompt. Return `true` to proceed with deletion. */
  confirm: (viewName: string) => Promise<boolean>;
  /**
   * Show undo toast with clickable undo action.
   * Returns a controller so the caller can wire state restoration.
   */
  createUndoNotice: (viewName: string, undoLabel: string) => QueryPresetDeleteUndoNotice;
  /** Show a success notice after undo completes. */
  showRestoredNotice: (viewName: string) => void;
}

/** Controller returned by `createUndoNotice` — caller wires the handler. */
export interface QueryPresetDeleteUndoNotice {
  /** Register the undo handler (called when user clicks undo). */
  onUndoClick: (handler: () => Promise<void>) => void;
  /** Hide the notice (e.g. after undo executes). */
  close: () => void;
}

export interface QueryPresetDeleteFlowResult {
  /** Whether the user confirmed the deletion */
  confirmed: boolean;
  /** The undo plan, or null if not confirmed */
  undoPlan: QueryPresetDeleteUndoPlan | null;
  /** Whether the deleted tab was the default */
  wasDefault: boolean;
  /** Whether the deleted tab was the active tab */
  wasActive: boolean;
  /** The presets array after deletion (same as before if cancelled) */
  presetsAfter: QueryPreset[];
  /** The undo notice controller, or null if not confirmed.
   *  Caller MUST wire `onUndoClick` to restore state. */
  undoNotice: QueryPresetDeleteUndoNotice | null;
}

/**
 * Execute the confirm-delete-notice production flow for a QueryPreset.
 *
 * This is the testable pure-logic counterpart of
 * `TaskCenterView.deleteSavedViewWithConfirm`.  The production view method
 * delegates here and wires the injected callbacks to Modal / Notice.
 *
 * The returned `undoNotice` controller MUST be wired by the caller:
 *
 * ```ts
 * result.undoNotice?.onUndoClick(async () => {
 *   // restore presets, default, active state
 *   result.undoNotice.close();
 * });
 * ```
 *
 * Tests can exercise the exact same confirm / delete / undo–restore logic
 * by passing stub callbacks.
 *
 * @param presets    Current QueryPreset array (settings.queryPresets).
 * @param view       The view to delete (normally a normalized copy from
 *                   visibleQueryTabs()).
 * @param defaultId  Current `defaultSavedViewId` setting.
 * @param activeId   Current active tab id (`state.savedViewId`).
 * @param callbacks  Injected Modal / Notice factories.
 */
export async function executeDeleteQueryPresetFlow(
  presets: QueryPreset[],
  view: QueryPreset,
  defaultId: string | null,
  activeId: string | null,
  callbacks: QueryPresetDeleteFlowCallbacks,
): Promise<QueryPresetDeleteFlowResult> {
  // Step 1 — confirmation (Modal in production)
  const confirmed = await callbacks.confirm(view.name);
  if (!confirmed) {
    return {
      confirmed: false,
      undoPlan: null,
      wasDefault: false,
      wasActive: false,
      presetsAfter: presets,
      undoNotice: null,
    };
  }

  // Step 2 — snapshot state before deletion
  const wasDefault = defaultId === view.id;
  const wasActive = activeId === view.id;
  const undoPlan = computeQueryPresetDeleteUndoPlan(presets, view);

  // Step 3 — delete (pure, no DOM)
  const presetsAfter = deleteQueryPresetById(presets, view.id);

  // Step 4 — show clickable undo notice (Notice in production)
  // The caller MUST wire `undoNotice.onUndoClick` to restore state.
  const undoNotice = callbacks.createUndoNotice(undoPlan.snapshot.name, "撤销");

  return {
    confirmed: true,
    undoPlan,
    wasDefault,
    wasActive,
    presetsAfter,
    undoNotice,
  };
}

// ── Production-path: delete + undo view state computation ──

/**
 * Post-delete state computed from a confirmed deletion flow result.
 * Pure — no DOM, no settings mutation.  The caller (view.ts) applies
 * these values to plugin settings and triggers save/render.
 */
export interface DeleteQueryPresetViewState {
  /** Presets array after deletion (same as result.presetsAfter). */
  presetsAfter: QueryPreset[];
  /** New defaultSavedViewId when the deleted tab was the default. */
  newDefaultId: string | null;
  /** Whether active tab should be switched. */
  shouldSwitchActive: boolean;
  /** The next visible tab to activate, or null. */
  nextActiveView: QueryPreset | null;
}

/**
 * Compute the state that should be applied to plugin settings immediately
 * after a confirmed deletion.  Pure — callers wire side effects.
 *
 * Used by `TaskCenterView.deleteSavedViewWithConfirm` to derive the
 * settings mutation from the flow result + visible tabs.
 */
export function computeDeleteQueryPresetState(params: {
  result: QueryPresetDeleteFlowResult;
  /** Visible (non-hidden) tabs BEFORE deletion. */
  visibleTabs: QueryPreset[];
  /** The view being deleted. */
  view: QueryPreset;
}): DeleteQueryPresetViewState {
  const presetsAfter = params.result.presetsAfter;
  let newDefaultId: string | null = null;
  let shouldSwitchActive = false;
  let nextActiveView: QueryPreset | null = null;

  if (params.result.wasDefault) {
    newDefaultId = params.visibleTabs.find((t) => t.id !== params.view.id)?.id ?? null;
  }
  if (params.result.wasActive) {
    shouldSwitchActive = true;
    nextActiveView = params.visibleTabs.find((t) => t.id !== params.view.id) ?? null;
  }

  return { presetsAfter, newDefaultId, shouldSwitchActive, nextActiveView };
}

/**
 * Post-undo state computed from the undo plan and current presets.
 * Pure — no DOM, no settings mutation.
 */
export interface UndoQueryPresetViewState {
  /** Presets array after re-inserting the snapshot. */
  presetsRestored: QueryPreset[];
  /** Restored defaultSavedViewId, or null. */
  restoredDefaultId: string | null;
  /** Whether the active tab should be restored. */
  shouldRestoreActive: boolean;
  /** The restored QueryPreset to activate, or null. */
  restoredView: QueryPreset | null;
}

/**
 * Compute the state that should be applied to plugin settings when the
 * user clicks the undo button.  Pure — callers wire side effects.
 *
 * Used by the undo handler inside `TaskCenterView.deleteSavedViewWithConfirm`.
 */
export function computeUndoQueryPresetState(params: {
  presets: readonly QueryPreset[];
  undoPlan: QueryPresetDeleteUndoPlan;
  wasDefault: boolean;
  wasActive: boolean;
}): UndoQueryPresetViewState {
  const presetsRestored = executeQueryPresetDeleteUndo(params.presets, params.undoPlan);

  let restoredDefaultId: string | null = null;
  let shouldRestoreActive = false;
  let restoredView: QueryPreset | null = null;

  if (params.wasDefault) {
    restoredDefaultId = params.undoPlan.snapshot.id;
  }
  if (params.wasActive) {
    restoredView = presetsRestored.find((p) => p.id === params.undoPlan.snapshot.id) ?? null;
    shouldRestoreActive = restoredView !== null;
  }

  return { presetsRestored, restoredDefaultId, shouldRestoreActive, restoredView };
}

// ── Query Editor production-path helpers ──

/**
 * Parameters for computing a QueryPreset snapshot that merges tabDrafts
 * into the saved preset identity.
 */
export interface ComputeQueryPresetSnapshotParams {
  /** The saved/existing preset (may be null for new drafts). */
  existing?: QueryPreset | null;
  /** The tabDrafts map (real Map<string, QueryPreset>). */
  tabDrafts: ReadonlyMap<string, QueryPreset>;
  /** Current search filter text. */
  filterSearch: string;
  /** Current tag filter string (comma-separated). */
  filterTags: string;
  /** Current time filters. */
  filterTime: QueryTimeFilters;
  /** Current status filter. */
  filterStatus: QueryStatus;
  /** Fallback view config when neither draft nor saved provides one. */
  fallbackView: () => QueryPresetViewConfig;
  /** Optional override for the snapshot name. */
  name?: string;
}

/**
 * Pure computation of a QueryPreset snapshot that merges tabDrafts
 * view into the saved preset identity.  This is the testable
 * counterpart of `TaskCenterView.currentQuerySnapshot`.
 *
 * Draft view wins over saved view.  All other fields come from the
 * explicit state parameters plus the saved preset identity
 * (id, name, builtin, hidden).
 */
export function computeQueryPresetSnapshot(params: ComputeQueryPresetSnapshotParams): QueryPreset {
  const { existing, tabDrafts, fallbackView, name } = params;
  // US-109z2: a preset is identity + view only; the filter* params are accepted
  // for back-compat but no longer contribute (filtering is per-area `when`).
  const tabDraft = existing ? tabDrafts.get(existing.id) : undefined;

  return normalizeQueryPreset({
    id: existing?.id ?? `draft-list`,
    name: (name ?? existing?.name ?? "").trim(),
    builtin: existing?.builtin ?? false,
    hidden: existing?.hidden ?? false,
    view: tabDraft?.view ?? existing?.view ?? fallbackView(),
  });
}

/**
 * Production-path helper: computes a save-as result from a snapshot +
 * draft state.  This is the testable counterpart of TaskCenterView's
 * `saveCurrentView` method.
 *
 * Returns the snapshot (what currentQuerySnapshot produced) and the
 * normalized preset that would be saved via upsertQueryPreset.
 */
export function computeSaveAsFromSnapshot(params: {
  getSnapshot: (existing: QueryPreset | null) => QueryPreset;
  savedPreset: QueryPreset | null;
  newId: string;
  name: string;
}): { snapshot: QueryPreset; saved: QueryPreset } {
  const { getSnapshot, savedPreset, newId, name } = params;
  const snapshot = getSnapshot(savedPreset);
  const saved = normalizeQueryPreset({
    ...snapshot,
    id: newId,
    name,
    builtin: false,
    hidden: false,
  });
  return { snapshot, saved };
}

/**
 * Production-path helper: computes an update result from a snapshot +
 * draft state.  This is the testable counterpart of TaskCenterView's
 * `updateCurrentSavedView` method.
 *
 * Reads view from the draft (via currentQueryPresetViewConfig equivalent)
 * and returns the normalized preset that would be saved via
 * updateQueryPresetById.
 */
export function computeUpdateFromDraftComponents(params: {
  /** The saved preset being updated in-place. */
  existing: QueryPreset;
  /** Draft view config (from currentQueryPresetViewConfig). */
  draftView: QueryPresetViewConfig;
}): QueryPreset {
  const { existing, draftView } = params;
  return normalizeQueryPreset({
    ...existing,
    view: draftView,
  });
}
