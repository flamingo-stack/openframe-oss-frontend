import type { MouseEvent } from 'react';

interface HistoryEntryLike {
  url: string | null;
}

/** A URL's path without its trailing slash (the static export serves `/devices/`, the routes say `/devices`). */
const pathOf = (url: URL) => url.pathname.replace(/\/+$/, '') || '/';

/** The page an entry shows: its path and its `id`, as `useSafeBack` compares them (other params are its own state). */
function pageOf(url: URL): string {
  return `${pathOf(url)}?${url.searchParams.get('id') ?? ''}`;
}

function parse(url: string | null, base: string): URL | null {
  if (!url) return null;
  try {
    return new URL(url, base);
  } catch {
    return null;
  }
}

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
  const here = parse(entries[currentIndex]?.url ?? null, base);
  const crumb = parse(href, base);
  if (!here || !crumb) return null;
  for (let index = currentIndex - 1; index >= 0; index--) {
    const entry = parse(entries[index]?.url ?? null, base);
    // An entry the API cannot read (another origin): nothing to compare.
    if (!entry || entry.origin !== crumb.origin) return null;
    if (pageOf(entry) === pageOf(here)) continue;
    return shows(entry, crumb) ? currentIndex - index : null;
  }
  return null;
}

/** The Navigation API's entries (Chrome, Edge, Safari 16.4+), read defensively as `use-safe-back.ts` does. */
function historyEntries(): { entries: HistoryEntryLike[]; index: number } | null {
  if (typeof window === 'undefined') return null;
  const navigation = (
    window as unknown as {
      navigation?: { currentEntry?: { index: number } | null; entries?: () => HistoryEntryLike[] };
    }
  ).navigation;
  const current = navigation?.currentEntry;
  if (!current || typeof navigation.entries !== 'function') return null;
  return { entries: navigation.entries(), index: current.index };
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
