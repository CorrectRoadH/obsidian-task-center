// 父任务选择器（BottomSheet）：从 TaskCenterView god class 抽出
// （ARCHITECTURE §7.10 TaskActionsPort / §7.14 step7）。收 v: TaskCenterView——
// 读 task index / 有效任务 / 已渲染可见集，弹出 sheet 让用户挑一个合法父任务，
// resolve 选中 id 或 null（取消）。纯交互、无持久化；后续可收窄为 TaskActionsPort。

import type { TaskCenterView } from "../view";
import type { EffectiveTask } from "../task-tree";
import { t as tr } from "../i18n";
import { taskDisplayTags } from "../tags";
import { BottomSheet } from "./bottom-sheet";
import { titleText } from "./task-title";
import { compactPath } from "./paths";

// @concord-code
// @concord-implements docs/feature/task-board/use-case/mobile-plan.md#detail
export function openParentPickerForTask(v: TaskCenterView, t: EffectiveTask): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    let selectedId: string | null = null;
    let sheetBody: HTMLElement;
    let candidateList: HTMLElement;
    let effect: HTMLElement;
    let confirmButton: HTMLButtonElement;
    let sheet: BottomSheet | null = null;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
      sheet?.close();
    };

    const descendantIds = new Set<string>([t.id]);
    const queue = [t];
    for (const task of queue) {
      for (const child of v.tree.direct(task.id)) {
        if (descendantIds.has(child.id)) continue;
        descendantIds.add(child.id);
        queue.push(child);
      }
    }
    const effectiveById = v.tree.byId;
    const visibleIds = new Set(
      Array.from(v.contentEl.querySelectorAll<HTMLElement>("[data-task-id]"))
        .map((el) => el.dataset.taskId)
        .filter((id): id is string => !!id),
    );
    const eligibleTasks = v.getEffectiveTasks()
      .filter((candidate) => {
        if (candidate.effectiveStatus === "done") return false;
        if (candidate.effectiveStatus === "dropped" || candidate.effectiveStatus === "cancelled") return false;
        return true;
      })
      .sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
    const eligibleIds = new Set(eligibleTasks.map((candidate) => candidate.id));

    const matchesSearch = (candidate: EffectiveTask, q: string) => {
      if (!q) return true;
      const needle = q.toLowerCase();
      if (candidate.title.toLowerCase().includes(needle)) return true;
      if (candidate.path.toLowerCase().includes(needle)) return true;
      return candidate.tags.some((tag) => tag.toLowerCase().includes(needle));
    };

    const taskMetaParts = (candidate: EffectiveTask) => {
      const chips: string[] = [];
      if (candidate.effectiveScheduled) chips.push(`⏳ ${candidate.effectiveScheduled}`);
      const tags = taskDisplayTags(candidate.tags).slice(0, 2);
      chips.push(...tags);
      if (candidate.childrenLines.length > 0) {
        chips.push(tr("sheet.parentPickerChildren", { n: String(candidate.childrenLines.length) }));
      }
      return {
        source: `${compactPath(candidate.path)}:L${candidate.line + 1}`,
        chips,
      };
    };

    const renderCandidate = (parent: HTMLElement, candidate: EffectiveTask) => {
      const invalid = descendantIds.has(candidate.id);
      const row = parent.createEl("button", {
        cls: "bt-parent-candidate" + (invalid ? " is-disabled" : "") + (selectedId === candidate.id ? " is-selected" : ""),
      });
      row.dataset.parentCandidateId = candidate.id;
      row.type = "button";
      row.disabled = invalid;
      row.setAttr("aria-pressed", selectedId === candidate.id ? "true" : "false");
      row.createDiv({ cls: "bt-parent-candidate-title", text: titleText(candidate.title) });
      const meta = row.createDiv({ cls: "bt-parent-candidate-meta" });
      if (invalid) {
        meta.createSpan({ cls: "bt-parent-candidate-invalid", text: tr("sheet.parentPickerInvalid") });
      } else {
        const parts = taskMetaParts(candidate);
        meta.createSpan({ cls: "bt-parent-candidate-source", text: parts.source });
        if (parts.chips.length > 0) {
          const chips = meta.createSpan({ cls: "bt-parent-candidate-chips" });
          for (const chipText of parts.chips) {
            chips.createSpan({ cls: "bt-parent-candidate-chip", text: chipText });
          }
        }
      }
      if (!invalid) {
        row.addEventListener("click", () => {
          selectedId = candidate.id;
          candidateList.querySelectorAll<HTMLButtonElement>("[data-parent-candidate-id]").forEach(button => {
            button.toggleClass("is-selected", button === row);
            button.setAttr("aria-pressed", String(button === row));
          });
          updateSelection();
        });
      }
    };

    const renderGroup = (title: string, candidates: EffectiveTask[]) => {
      if (candidates.length === 0) return;
      const group = candidateList.createDiv({ cls: "bt-parent-picker-group" });
      group.createDiv({ cls: "bt-parent-picker-group-title", text: title });
      for (const candidate of candidates) renderCandidate(group, candidate);
    };

    const unique = (items: EffectiveTask[]) => {
      const seen = new Set<string>();
      const out: EffectiveTask[] = [];
      for (const item of items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(item);
      }
      return out;
    };

    const render = () => {
      const input = sheetBody.querySelector<HTMLInputElement>(".bt-parent-picker-search");
      const q = input?.value.trim() ?? "";
      candidateList.empty();
      if (q) {
        renderGroup(
          tr("sheet.parentPickerSearchResults"),
          eligibleTasks.filter((candidate) => matchesSearch(candidate, q)).slice(0, 50),
        );
      } else {
        const renderedIds = new Set<string>();
        const nextGroup = (candidates: EffectiveTask[]) => {
          const out = unique(candidates.filter((candidate) => eligibleIds.has(candidate.id) && !descendantIds.has(candidate.id)))
            .filter((candidate) => !renderedIds.has(candidate.id)).slice(0, 12);
          for (const candidate of out) renderedIds.add(candidate.id);
          return out;
        };
        renderGroup(
          tr("sheet.parentPickerCurrentView"),
          nextGroup(Array.from(visibleIds).map((id) => effectiveById.get(id)).filter((candidate): candidate is EffectiveTask => !!candidate)),
        );
        renderGroup(
          tr("sheet.parentPickerSameFile"),
          nextGroup(eligibleTasks.filter((candidate) => candidate.path === t.path)),
        );
      }

      if (candidateList.childElementCount === 0) {
        candidateList.createDiv({ cls: "bt-sheet-empty", text: tr("sheet.parentPickerEmpty") });
      }
      updateSelection();
    };

    const updateSelection = () => {
      const selected = selectedId ? effectiveById.get(selectedId) : null;
      effect.hidden = !selected;
      effect.setText(selected
        ? tr("sheet.parentPickerEffect") + " " + (t.effectiveScheduled ?? tr("sheet.unscheduled"))
          + " → " + (selected.effectiveScheduled ?? tr("sheet.unscheduled"))
        : "");
      confirmButton.disabled = !selected;
      confirmButton.setText(
        selected
          ? tr("sheet.parentPickerConfirm", { title: titleText(selected.title) })
          : tr("sheet.parentPickerNeedsSelection"),
      );
    };

    const pickerSheet = new BottomSheet(v.app, {
      title: tr("sheet.parentPickerTitle"),
      sheetClass: "task-center-parent-picker-sheet",
      onClose: () => finish(null),
      populate: (el) => {
        sheetBody = el.createDiv({ cls: "bt-parent-picker" });
        sheetBody.dataset.parentPicker = "true";
        sheetBody.createDiv({
          cls: "bt-parent-picker-subtitle",
          text: tr("sheet.parentPickerSubtitle", { title: titleText(t.title) }),
        });

        const search = sheetBody.createEl("input", {
          type: "text",
          placeholder: tr("sheet.parentPickerSearch"),
          cls: "bt-tag-search bt-parent-picker-search",
        });

        candidateList = sheetBody.createDiv({ cls: "bt-parent-picker-list" });
        const footer = sheetBody.createDiv({ cls: "bt-parent-picker-footer" });
        effect = footer.createDiv({ cls: "bt-parent-picker-effect" });
        confirmButton = footer.createEl("button", {
          cls: "bt-sheet-action bt-parent-picker-confirm",
          text: tr("sheet.parentPickerNeedsSelection"),
        });
        confirmButton.type = "button";
        confirmButton.dataset.parentConfirm = "true";
        confirmButton.disabled = true;
        confirmButton.addEventListener("click", () => finish(selectedId));

        search.addEventListener("input", () => {
          selectedId = null;
          candidateList.scrollTop = 0;
          render();
        });
        render();
      },
    });
    sheet = pickerSheet;
    pickerSheet.open();
    // US-507b: the mobile parent picker must NOT auto-focus its search input.
    // Obsidian's Modal focuses the first field on open, which pops the on-screen
    // keyboard before the user has chosen anything — but selection is the
    // primary path (tap a candidate); search is opt-in. Blur it back out, and
    // defer once more to also undo focus Obsidian may apply after this tick.
    const unfocusSearch = () => {
      const search = sheetBody?.querySelector<HTMLInputElement>(".bt-parent-picker-search");
      if (search && sheetBody.ownerDocument.activeElement === search) search.blur();
    };
    unfocusSearch();
    window.setTimeout(unfocusSearch, 0);
  });
}
