import type { MouseEvent } from 'react';
import { entryUrl, type HistoryEntryLike, historyEntries, hrefOf, pageOf, pathOf } from '@/lib/history-entries';
import { routes } from '@/lib/routes';

/** Opens a page as a new history entry (`router.push`). */
export type PushHref = (href: string) => void;

/**
 * The pages that connect to the device as they open. A crumb there goes back in history instead of adding an entry:
 * the browser's Back would otherwise open the page again and start a new session.
 */
const SESSION_PATHS: ReadonlySet<string> = new Set(
  [routes.devices.remoteShell(''), routes.devices.remoteDesktop(''), routes.devices.fileManager('')].map(
    href => href.split('?')[0],
  ),
);

/** The entry shows the crumb's page: the same path, and every param of the crumb's link the same (filters may differ). */
function shows(entry: URL, crumb: URL): boolean {
  if (pathOf(entry) !== pathOf(crumb)) return false;
  for (const [key, value] of crumb.searchParams) {
    if (entry.searchParams.get(key) !== value) return false;
  }
  return true;
}

/**
 * How many history entries back the crumb's page is, when this page was opened over it (CU-17tkuw6dnq7): the nearest
 * entry showing another page, the entries this page added for itself (a paged table's pages) skipped. A crumb click
 * adds an entry (`crumbClick`), so the page behind can be one this page led to (customer, device, customer again):
 * the walk then goes on from this page's earlier visit. `null` when no visit was opened over the crumb's page (the
 * user came from elsewhere: a ticket, a notification), or when there is nothing behind; the crumb then opens its link.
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
  // Whether the entry after this one shows this page, so this one is what that visit was opened over.
  let openedHere = true;
  for (let index = currentIndex - 1; index >= 0; index--) {
    const entry = entryUrl(entries[index]?.url, base);
    // An entry the API cannot read (another origin): nothing to compare.
    if (!entry || entry.origin !== crumb.origin) return null;
    const isHere = pageOf(entry) === pageOf(here);
    if (!isHere && openedHere && shows(entry, crumb)) return currentIndex - index;
    openedHere = isHere;
  }
  return null;
}

/**
 * A header crumb's plain click (the lib hands over only those: a modifier click opens a new tab). `onLeave` runs
 * first (what the page's own Back did on the way out, a remote session to end). Then, when this page was opened over
 * the crumb's page, the click opens that entry's URL, so its filters, search and paging come back with it; otherwise
 * the link opens the crumb's page. Either way it is a new entry, so the browser's Back returns to the page left
 * (CU-17tkuw6gtya); only a page that connects as it opens (`SESSION_PATHS`) is left by going back in history.
 */
export function crumbClick(href: string, push: PushHref, onLeave?: () => void) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    onLeave?.();
    const history = historyEntries();
    const base = window.location.href;
    const steps = history ? stepsBackToCrumb(href, history.entries, history.index, base) : null;
    if (!history || steps === null) return;
    const target = entryUrl(history.entries[history.index - steps]?.url, base);
    if (!target) return;
    event.preventDefault();
    const here = entryUrl(history.entries[history.index]?.url, base);
    if (here && SESSION_PATHS.has(pathOf(here))) window.history.go(-steps);
    else push(hrefOf(target));
  };
}
