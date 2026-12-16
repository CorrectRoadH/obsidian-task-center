import { t as tr } from "../i18n";

export type DetailField = "add-child" | "rename" | "deadline" | "estimate";

// One editor is mounted at a time. Drafts belong to the open task, not the DOM.
export class DetailEditor {
  private readonly drafts = new Map<DetailField, string>();
  active: DetailField | null = null;

  clear(field: DetailField) {
    this.drafts.delete(field);
    if (this.active === field) this.active = null;
  }

  mount(slot: HTMLElement, field: DetailField, initial: string, label: string,
    save: (value: string) => void, focus: boolean) {
    this.active = field;
    slot.empty();
    const form = slot.createEl("form", { cls: "bt-tree-form" });
    form.dataset.field = field;
    const input = form.createEl("input");
    input.type = field === "deadline" ? "date" : field === "estimate" ? "number" : "text";
    input.required = input.type === "text";
    if (field === "estimate") input.min = "1";
    input.value = this.drafts.get(field) ?? initial;
    input.setAttr("aria-label", label);
    input.oninput = () => this.drafts.set(field, input.value);
    form.createEl("button", { text: tr("sheet.save"), cls: "mod-cta" }).type = "submit";
    const cancel = form.createEl("button", { text: tr("sheet.cancel") });
    cancel.type = "button";
    cancel.onclick = () => {
      this.clear(field);
      form.remove();
    };
    form.onsubmit = event => {
      event.preventDefault();
      const value = input.value.trim();
      if (input.required && !value) return;
      save(value);
    };
    if (focus) input.focus();
  }
}
