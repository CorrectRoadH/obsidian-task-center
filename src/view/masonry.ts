import type { GridAreaConfig } from "../types";

export function gridOptions(area: GridAreaConfig) {
  const layout = area.layout ?? (area.id === "unscheduled-tray" ? "masonry" : "regular");
  return { layout, minColumnWidth: area.minColumnWidth ?? 240, gap: area.gap ?? (layout === "masonry" ? 8 : 6) };
}

export function configureGrid(wrap: HTMLElement, area: GridAreaConfig) {
  const { layout, minColumnWidth, gap } = gridOptions(area);
  wrap.dataset.gridLayout = layout;
  wrap.dataset.minColumnWidth = String(minColumnWidth);
  wrap.style.gap = gap + "px";
  wrap.style.gridTemplateColumns = `repeat(auto-fill, minmax(min(100%, ${minColumnWidth}px), 1fr))`;
}

// Each column leaves room for the disclosure, checkbox and nested titles.
const outlineGap = 16;
export function outlineColumns(width: number) {
  return Math.max(1, Math.min(3, Math.floor((width + outlineGap) / (390 + outlineGap))));
}

type Point = { x: number; y: number };

// @concord-code
// @concord-implements docs/feature/task-board/use-case/customize.md#masonry
export class Masonry {
  private observer?: ResizeObserver;
  private positions = new Map<string, Map<string, Point>>();
  private grids: HTMLElement[] = [];

  disconnect() {
    this.observer?.disconnect();
    this.grids = [];
  }

  attach(root: HTMLElement, viewId: string) {
    this.grids = Array.from(root.querySelectorAll<HTMLElement>('[data-grid-layout="masonry"]'));
    const previous = this.positions;
    this.positions = new Map();
    if (!this.grids.length) return;
    this.observer ??= new ResizeObserver(() => this.refresh());
    for (const grid of this.grids) {
      const key = JSON.stringify([viewId, grid.closest<HTMLElement>(".bt-area")?.dataset.layoutIndex, grid.dataset.outlineGroup]);
      grid.dataset.gridKey = key;
      const old = previous.get(key);
      if (old) this.positions.set(key, old);
      this.observer.observe(grid);
      for (const card of Array.from(grid.children)) this.observer.observe(card);
    }
    this.refresh();
  }

  refresh() {
    for (const grid of this.grids) {
      if (!grid.isConnected || grid.closest(".dragging-active")) continue;
      // clientWidth rounds fractional panes up and can add a half-pixel scrollbar.
      const width = grid.getBoundingClientRect().width;
      if (!width) continue;
      const cards = Array.from(grid.children) as HTMLElement[];
      const outline = grid.dataset.outlineGroup !== undefined;
      const gap = outline ? outlineGap : parseFloat(grid.style.gap);
      const columns = outline ? outlineColumns(width) : Math.max(1, Math.floor((width + gap) / (Number(grid.dataset.minColumnWidth) + gap)));
      const rowGap = outline ? (columns === 1 ? 0 : 8) : gap;
      const size = (width - (columns - 1) * gap) / columns;
      const key = grid.dataset.gridKey!;
      const old = this.positions.get(key);
      const next = new Map<string, Point>();
      const heights = Array<number>(Math.min(columns, cards.length)).fill(0);
      grid.addClass("tc-packed");
      grid.style.setProperty("--tc-card-width", size + "px");
      // Measure once at the final width, then batch all position writes.
      const measured = cards.map(card => Math.ceil(card.getBoundingClientRect().height));
      const motion = old && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      cards.forEach((card, i) => {
        const col = heights.indexOf(Math.min(...heights));
        const x = col * (size + gap), y = heights[col];
        heights[col] += measured[i] + rowGap;
        const id = card.dataset.taskId ?? "context:" + card.dataset.contextId;
        next.set(id, { x, y });
        card.style.left = x + "px";
        card.style.top = y + "px";
        const from = old?.get(id);
        if (motion && from && (from.x !== x || from.y !== y)) {
          card.animate([{ translate: `${from.x - x}px ${from.y - y}px` }, { translate: "0 0" }], { duration: 160, easing: "ease-out" });
        }
      });
      grid.style.height = Math.max(0, Math.max(...heights) - rowGap) + "px";
      this.positions.set(key, next);
    }
  }
}
