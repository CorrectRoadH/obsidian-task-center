/**
 * Fade + scale + collapse-height animation for removing a card from the view.
 * Uses the Web Animations API — no library, no runtime deps.
 *
 * Collapsing the whole box (height, padding, border, margin and the list gap)
 * in parallel with the fade is what lets neighbouring cards slide up smoothly
 * instead of snapping after a re-render.
 * Resolves when the animation finishes (or immediately if the element is
 * already detached / interrupted mid-flight).
 *
 * US-127: every card removal flows through this helper so the eye sees
 * a fade + neighbours sliding up rather than a snap-disappearance. In-
 * place mutations don't animate (no element to remove).
 * see USER_STORIES.md
 */
export async function animateOut(el: HTMLElement, durationMs = 180): Promise<void> {
  if (!el.isConnected) return;
  // UX-mobile §13: reduced motion caps animations at ≤50ms (state change kept).
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    durationMs = Math.min(durationMs, 50);
  }
  const cs = getComputedStyle(el);
  const h = el.getBoundingClientRect().height;
  const mt = cs.marginTop;
  const mb = cs.marginBottom;
  // A column keeps its gap around a zero-height item; a negative margin closes it.
  const parent = el.parentElement;
  const column = parent && parent.childElementCount > 1 ? getComputedStyle(parent) : null;
  const gap = column?.display === "flex" && column.flexDirection === "column" ? parseFloat(column.rowGap) || 0 : 0;
  el.addClass("tc-animating");
  try {
    const anim = el.animate(
      [
        {
          opacity: 1,
          transform: "scale(1)",
          minHeight: "0px",
          maxHeight: `${h}px`,
          paddingTop: cs.paddingTop,
          paddingBottom: cs.paddingBottom,
          borderTopWidth: cs.borderTopWidth,
          borderBottomWidth: cs.borderBottomWidth,
          marginTop: mt,
          marginBottom: mb,
        },
        {
          opacity: 0,
          transform: "scale(0.94)",
          minHeight: "0px",
          maxHeight: "0px",
          paddingTop: "0px",
          paddingBottom: "0px",
          borderTopWidth: "0px",
          borderBottomWidth: "0px",
          marginTop: "0px",
          marginBottom: gap ? `-${gap}px` : "0px",
        },
      ],
      {
        duration: durationMs,
        easing: "cubic-bezier(0.4, 0, 0.2, 1)",
        fill: "forwards",
      },
    );
    await anim.finished;
  } catch {
    // Animation cancelled (DOM removed mid-flight, view re-rendered, etc.) — non-fatal
  }
}

/** Fade `card` out while `action` runs. A failed action puts the card back. */
export async function removeWhile<T>(card: HTMLElement | null, action: () => Promise<T>): Promise<T> {
  try {
    const [result] = await Promise.all([action(), card ? animateOut(card) : undefined]);
    return result;
  } catch (error) {
    if (card) {
      for (const animation of card.getAnimations()) animation.cancel();
      card.removeClass("tc-animating");
    }
    throw error;
  }
}
