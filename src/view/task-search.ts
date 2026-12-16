import type { ParsedTask } from "../types";
import { titleText } from "./task-title";
import { t as tr } from "../i18n";

export function matchTasks(tasks: ParsedTask[], query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  const matches: ParsedTask[] = [];
  if (!terms[0]) return matches;
  for (const task of tasks) {
    if (!task.title) continue;
    const haystack = [task.title, task.path, ...task.tags].join(" ").toLowerCase();
    if (terms.every(term => haystack.includes(term))) matches.push(task);
    if (matches.length === 5) break;
  }
  return matches;
}

export function attachTaskSearch(input: HTMLInputElement, host: HTMLElement, load: () => Promise<ParsedTask[]>,
  select: (task: ParsedTask) => void) {
  const results = host.createDiv({ cls: "tc-task-matches" });
  input.placeholder = tr("flow.search");
  let generation = 0;
  const clear = () => { generation++; results.empty(); };
  const refresh = async () => {
    clear();
    const request = generation;
    const query = input.value.trim();
    if (!query) return;
    const tasks = await load();
    if (request !== generation || !input.isConnected || input.value.trim() !== query) return;
    for (const task of matchTasks(tasks, query)) {
      const row = results.createEl("button", { type: "button" });
      row.createSpan({ text: titleText(task.title) });
      row.createEl("small", { text: task.path });
      // Keep the input focused until click. Some hosts blur it on mousedown
      // without focusing the button, which otherwise removes the result.
      row.onmousedown = event => event.preventDefault();
      row.onclick = () => { clear(); select(task); };
    }
  };
  const request = () => { void refresh().catch(() => { /* Creation remains available while indexing. */ }); };
  input.addEventListener("input", e => { if (!(e as InputEvent).isComposing) request(); });
  input.addEventListener("compositionend", request);
  input.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "ArrowDown" && results.firstElementChild) {
      e.preventDefault();
      results.querySelector("button")?.focus();
    }
    if (e.key === "Escape" || e.key === "Enter") clear();
  });
  results.onkeydown = e => {
    const row = e.target as HTMLElement;
    if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      const next = e.key === "ArrowUp" ? row.previousElementSibling : e.key === "ArrowDown" ? row.nextElementSibling : null;
      ((next as HTMLElement | null) ?? input).focus();
      if (e.key === "Escape") clear();
    }
  };
  host.addEventListener("focusout", e => { if (!host.contains(e.relatedTarget as Node | null)) clear(); });
}
