import { gridOptions } from "./masonry";
import { isQueryDate, isQueryTimeField } from "../query/schema";
import { setIcon } from "obsidian";
import { t as tr } from "../i18n";
import { areaHandler } from "../areas";
import { isStackNode, type LayoutNode, type DropEffect, type AreaConfig } from "../types";

type Label = Parameters<typeof tr>[0];

export function templates(): Array<[Label, LayoutNode]> {
  return [
    ["design.agenda", { type: "list", when: { status: ["todo"] }, orderBy: ["deadline_asc"] }],
    ["design.split", { dir: "row", children: [
      { type: "list", title: tr("toolbar.today"), when: { status: ["todo"], time: { scheduled: "today" } } },
      { type: "list", title: tr("design.tomorrow"), when: { status: ["todo"], time: { scheduled: "tomorrow" } } },
    ] }],
    ["design.plan", { dir: "col", children: [
      { type: "week", when: { status: ["todo"] } },
      { type: "grid", title: tr("design.unscheduled"), when: { status: ["todo"], time: { scheduled: "unscheduled" } }, onDrop: { clearScheduled: true } },
    ] }],
  ];
}

// @concord-code
// @concord-implements docs/feature/task-board/use-case/customize.md#layout
export function drawLayout(host: HTMLElement, layout: LayoutNode, titleFor: (area: AreaConfig) => string, edit?: (index: number) => void): void {
  host.empty();
  let index = 0;
  function draw(parent: HTMLElement, node: LayoutNode): void {
    if (isStackNode(node)) {
      const group = parent.createDiv({ cls: `tc-map-group tc-map-${node.dir}` });
      if (node.weight) group.style.flexGrow = String(node.weight);
      for (const child of node.children) draw(group, child);
      return;
    }
    const i = index++;
    const handler = areaHandler(node.type);
    const label = tr(handler.labelKey as Label);
    const cell = edit ? parent.createEl("button") : parent.createDiv();
    if (node.weight) cell.style.flexGrow = String(node.weight);
    cell.addClass("tc-map-cell");
    cell.dataset.previewArea = String(i);
    setIcon(cell.createSpan(), handler.icon);
    cell.createSpan({ text: titleFor(node) || label });
    if (node.title) cell.createEl("small", { text: label });
    if (edit) cell.addEventListener("click", () => edit(i));
  }
  draw(host, layout);
}

export function renderAppearanceFields(host: HTMLElement, area: AreaConfig, change: (next: AreaConfig) => void): void {
  const fields = host.createDiv({ cls: "tc-design-fields" });
  function field(key: Label) {
    const label = fields.createEl("label");
    label.createSpan({ text: tr(key) });
    return label;
  }
  function select(key: Label, value: string, options: [string, Label][], commit: (value: string) => void) {
    const el = field(key).createEl("select");
    el.dataset.designField = key;
    for (const [id, name] of options) el.createEl("option", { attr: { value: id }, text: tr(name) });
    if (!options.some(([id]) => value === id)) el.createEl("option", { attr: { value }, text: value });
    el.value = value;
    el.addEventListener("change", () => commit(el.value));
  }
  if (area.type === "list" || area.type === "grid") {
    if (area.type === "grid") {
      const options = gridOptions(area);
      select("design.gridLayout", options.layout, [["regular", "design.regular"], ["masonry", "design.masonry"]],
        value => change({ ...area, layout: value === "regular" ? "regular" : "masonry" }));
      for (const key of ["minColumnWidth", "gap"] as const) {
        const input = field(key === "gap" ? "design.gridGap" : "design.gridWidth").createEl("input", { type: "number" });
        input.dataset.designField = key;
        input.min = key === "gap" ? "0" : "1";
        input.placeholder = String(options[key]);
        input.value = area[key]?.toString() ?? "";
        input.addEventListener("change", () => {
          if (input.reportValidity() && (!input.value || Number.isSafeInteger(input.valueAsNumber))) {
            change({ ...area, [key]: input.value ? input.valueAsNumber : undefined });
          }
        });
      }
    }
    if (area.type === "list") {
      select("design.groupBy", area.groupBy ?? "", [
        ["", "design.ungrouped"], ["scheduledPeriod", "design.period"], ["completed", "savedViews.timeCompleted"], ["dropped", "savedViews.timeDropped"],
        ["scheduled", "savedViews.timeScheduled"], ["deadline", "savedViews.timeDeadline"], ["created", "savedViews.timeCreated"],
      ], value => change({ ...area, groupBy: value === "scheduledPeriod" || isQueryTimeField(value) ? value : undefined }));
      const hide = field("design.hideEmpty").createEl("input", { type: "checkbox" });
      hide.dataset.designField = "hideEmpty";
      hide.checked = !!area.hideEmpty;
      hide.addEventListener("change", () => change({ ...area, hideEmpty: hide.checked }));
    }
    select("design.sort", area.orderBy?.[0] ?? "", [
      ["", "design.default"], ["deadline_asc", "design.deadline"], ["scheduled_asc", "design.scheduled"],
      ["completed_desc", "design.newestDone"], ["created_desc", "design.created"], ["priority_desc", "design.priority"], ["title_asc", "design.title"],
    ], value => change({ ...area, orderBy: value ? [value, ...(area.orderBy ?? []).slice(1).filter(k => k !== value)] : [] }));
    const drop = area.onDrop;
    const token = drop?.clearScheduled ? "clear" : drop?.setStatus ?? drop?.setScheduled ?? "";
    const relative = ["today", "tomorrow", "next-week"];
    const dateField = field("design.date");
    const date = dateField.createEl("input", { type: "date" });
    const custom = !!drop?.setScheduled && !relative.includes(drop.setScheduled);
    date.value = custom ? token : "";
    dateField.hidden = !custom;
    select("design.drop", custom ? "date" : token, [
      ["", "design.none"], ["clear", "design.clear"], ["today", "toolbar.today"],
      ["tomorrow", "design.tomorrow"], ["next-week", "toolbar.nextWeek"], ["date", "design.date"],
      ["done", "design.done"], ["dropped", "design.abandon"],
    ], value => {
      if (value === "date") {
        dateField.hidden = false;
        date.focus();
        return;
      }
      const onDrop: DropEffect | undefined = value === "clear" ? { clearScheduled: true }
        : value === "done" || value === "dropped" ? { setStatus: value }
        : value ? { setScheduled: value } : undefined;
      change({ ...area, onDrop });
    });
    fields.appendChild(dateField);
    date.addEventListener("change", () => {
      if (isQueryDate(date.value) && date.reportValidity()) change({ ...area, onDrop: { setScheduled: date.value } });
    });
    const limit = field("design.limit").createEl("input", { type: "number" });
    limit.min = "1";
    limit.placeholder = tr("design.all");
    limit.value = area.limit?.toString() ?? "";
    limit.dataset.designField = "limit";
    limit.addEventListener("change", () => {
      if (!limit.reportValidity()) return;
      change({ ...area, limit: limit.value ? Number(limit.value) : undefined });
    });
    const empty = field("design.empty").createEl("input", { type: "text" });
    empty.value = area.emptyText ?? "";
    empty.addEventListener("change", () => change({ ...area, emptyText: empty.value.trim() }));
  } else if (area.type === "week" || area.type === "month") {
    select("design.firstDay", area.firstDayOfWeek ?? "", [
      ["", "design.default"], ["monday", "design.mon"], ["sunday", "design.sun"],
    ], value => change({ ...area, firstDayOfWeek: value === "sunday" || value === "monday" ? value : undefined }));
  }
}
