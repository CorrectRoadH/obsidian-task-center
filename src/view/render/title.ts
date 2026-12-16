import type { App } from "obsidian";
import { t as tr } from "../../i18n";
import { titleParts, type TitlePart } from "../task-title";

// @concord-code
// @concord-implements docs/feature/task-board/use-case/read-title.md#open
export function renderTitle(el: HTMLElement, task: { title: string; path: string }, app: App) {
  function append(parent: HTMLElement, part: TitlePart) {
    if (typeof part === "string") {
      parent.append(part);
      return;
    }
    const child = parent.createEl(part.tag);
    if (part.tag === "a") {
      const link = child as HTMLAnchorElement;
      link.draggable = false;
      link.title = part.target;
      if (part.external) {
        link.href = part.target;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      } else {
        link.tabIndex = 0;
        link.setAttr("role", "link");
      }
      link.onkeydown = event => {
        event.stopPropagation();
        if (!part.external && event.key === "Enter") link.click();
      };
      link.onclick = event => {
        event.stopPropagation();
        if (!part.external) void app.workspace.openLinkText(part.target, task.path, true);
      };
    }
    for (const item of part.children) append(child, item);
  }
  for (const part of titleParts(task.title)) append(el, part);
  el.addClass("bt-rich-title");
  el.tabIndex = 0;
  el.setAttr("role", el.querySelector("a") ? "group" : "button");
  el.onkeydown = event => {
    if (event.target !== el || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    event.stopPropagation();
    el.click();
  };
}

export function cardTitle(row: HTMLElement, cls: string) {
  const wrap = row.createDiv({ cls: "bt-title-wrap" });
  const title = wrap.createDiv({ cls });
  const toggle = wrap.createEl("button", { cls: "bt-title-toggle", text: tr("title.expand") });
  toggle.type = "button";
  toggle.hidden = true;
  toggle.setAttr("aria-expanded", "false");
  toggle.onclick = event => {
    event.stopPropagation();
    const expanded = title.classList.toggle("bt-expanded");
    toggle.setAttr("aria-expanded", String(expanded));
    toggle.setText(tr(expanded ? "title.collapse" : "title.expand"));
  };
  title.addEventListener("focusin", event => {
    if (event.target instanceof Element && event.target.matches("a:focus-visible") &&
      !toggle.hidden && !title.classList.contains("bt-expanded")) toggle.click();
  });
  return title;
}

export class TitleOverflow {
  private observer?: ResizeObserver;
  disconnect() { this.observer?.disconnect(); }
  attach(root: HTMLElement) {
    this.observer ??= new ResizeObserver(entries => {
      for (const { target } of entries) {
        const toggle = target.nextElementSibling as HTMLButtonElement;
        if (!target.classList.contains("bt-expanded")) {
          toggle.hidden = target.scrollHeight <= target.clientHeight + 1;
        }
      }
    });
    root.querySelectorAll(".bt-title-wrap > .bt-rich-title").forEach(el => this.observer?.observe(el));
  }
}
