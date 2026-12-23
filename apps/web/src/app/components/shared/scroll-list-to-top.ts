/**
 * Returns a list to its first row, after its sort or its filters change.
 *
 * A table is as tall as its rows, so its scroll area is the nearest scrolling ancestor of the table's body: the page's
 * `<main>`, or the panel the list is drawn in. Card rows scroll with the page.
 *
 * `list`: an element around the table (the page's content column).
 */
export function scrollListToTop(list: Element | null): void {
  const body = list?.querySelector('[data-grid-body]');
  const area = (body && nearestScrollArea(body)) ?? document.querySelector('main');
  area?.scrollTo({ top: 0, behavior: 'instant' });
}

/** The closest ancestor that scrolls vertically and has something to scroll. */
function nearestScrollArea(element: Element): HTMLElement | null {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const { overflowY } = getComputedStyle(parent);
    if ((overflowY === 'auto' || overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) return parent;
  }
  return null;
}
