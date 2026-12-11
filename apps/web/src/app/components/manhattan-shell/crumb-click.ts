import type { MouseEvent } from 'react';
import { entryUrl, type HistoryEntryLike, historyEntries, pageOf, pathOf } from '@/lib/history-entries';

/** The entry shows the crumb's page: the same path, and every param of the crumb's link the same (filters may differ). */
function shows(entry: URL, crumb: URL): boolean {
  if (pathOf(entry) !== pathOf(crumb)) return false;
  for (const [key, value] of crumb.searchParams) {
    if (entry.searchParams.get(key) !== value) return false;
  }
  return true;
}

/**
 * How many history entries back the crumb's page is, when it is the page right behind this one (CU-17tkuw6dnq7, the
 * page's Back as it was): the nearest entry showing another page, the entries this page added for itself (a paged
 * table's pages) skipped. `null` when that page is not the crumb's (the user came from elsewhere: a ticket, a
 * notification), or when there is nothing behind; the crumb then opens its link.
 */
export function stepsBackToCrumb(
  href: string,
  entries: readonly HistoryEntryLike[],
  currentIndex: number,
  base: string,
): number | null {
  const here = entryUrl(entries[currentIndex]?.url, base);
  const crumb = entryUrl(href, base);
  if (!here || !crumb) return null;
  for (let index = currentIndex - 1; index >= 0; index--) {
    const entry = entryUrl(entries[index]?.url, base);
    // An entry the API cannot read (another origin): nothing to compare.
    if (!entry || entry.origin !== crumb.origin) return null;
    if (pageOf(entry) === pageOf(here)) continue;
    return shows(entry, crumb) ? currentIndex - index : null;
  }
  return null;
}

/**
 * A header crumb's plain click (the lib hands over only those: a modifier click opens a new tab). `onLeave` runs
 * first (what the page's own Back did on the way out, a remote session to end). Then the click goes back in history
 * when the crumb's page is the one right behind, so its filters, search and paging come back with it; otherwise the
 * link opens the crumb's page.
 */
export function crumbClick(href: string, onLeave?: () => void) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    onLeave?.();
    const history = historyEntries();
    const steps = history ? stepsBackToCrumb(href, history.entries, history.index, window.location.href) : null;
    if (steps === null) return;
    event.preventDefault();
    window.history.go(-steps);
  };
}
