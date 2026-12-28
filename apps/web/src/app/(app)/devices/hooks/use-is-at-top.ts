'use client';

import { useEffect, useState } from 'react';

/**
 * Where the strip pinned over a table ends, in viewport px: the column header drawn right above the sentinel, or the
 * table frame's pinned toolbar where no header is drawn (a cards table below `content-md`); the scroll area's top
 * without either.
 */
function pinnedStripBottom(sentinel: HTMLElement): number {
  let bottom = Number.NEGATIVE_INFINITY;
  const header = sentinel.previousElementSibling;
  if (header) {
    const rect = header.getBoundingClientRect();
    if (rect.height > 0) bottom = rect.bottom;
  }
  const toolbar = sentinel.closest('[data-table-frame]')?.querySelector('[data-table-frame-toolbar]');
  if (toolbar) {
    const rect = toolbar.getBoundingClientRect();
    if (rect.height > 0) bottom = Math.max(bottom, rect.bottom);
  }
  if (bottom !== Number.NEGATIVE_INFINITY) return bottom;
  return sentinel.closest('main')?.getBoundingClientRect().top ?? 0;
}

/** A pixel of slack: a sentinel flush under the strip reads as at the top whatever the rounding. */
const SLACK_PX = 1;

/**
 * Whether a list is scrolled to its top: its sentinel, placed in the table right under the column header (just above
 * the first row), has not gone under the strip pinned above the rows. Measured, not observed: an
 * `IntersectionObserver` measures against the scroll area's edge, and cannot tell that the first row has slid under a
 * sticky toolbar and header INSIDE the area, whose height changes as the toolbar wraps and with the page's own pinned
 * chrome. Re-measured on any scroll (captured: a scroll does not bubble, and the list may scroll in `<main>`, a
 * table's own viewport or the document), window resize and resize of the table's frame (the chat column beside the page
 * narrows it and wraps the toolbar with no window resize), at most once a frame. A callback ref, so a re-rendered node
 * is re-measured.
 */
export function useIsAtTop<T extends HTMLElement>(): { ref: (node: T | null) => void; atTop: boolean } {
  const [node, setNode] = useState<T | null>(null);
  const [atTop, setAtTop] = useState(true);

  useEffect(() => {
    if (!node) return undefined;
    let frame = 0;
    const measure = () => {
      frame = 0;
      setAtTop(node.getBoundingClientRect().top >= pinnedStripBottom(node) - SLACK_PX);
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    document.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    const area = node.closest('[data-table-frame]') ?? node.closest('main');
    const resizeObserver = new ResizeObserver(schedule);
    if (area) resizeObserver.observe(area);
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      document.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [node]);

  return { ref: setNode, atTop };
}
