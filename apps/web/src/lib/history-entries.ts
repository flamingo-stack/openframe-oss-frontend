/** A history entry as the Navigation API lists it. */
export interface HistoryEntryLike {
  url: string | null;
}

/** An entry's URL, resolved against `base` when it is relative; `null` where there is none or it does not parse. */
export function entryUrl(url: string | null | undefined, base?: string): URL | null {
  if (!url) return null;
  try {
    return new URL(url, base);
  } catch {
    return null;
  }
}

/** A URL's path without its trailing slash (the static export serves `/devices/`, the routes say `/devices`). */
export const pathOf = (url: URL): string => url.pathname.replace(/\/+$/, '') || '/';

/** A URL as an in-app link: its path, params and hash, without the origin. */
export const hrefOf = (url: URL): string => `${url.pathname}${url.search}${url.hash}`;

/**
 * The page an entry shows: its path and its `id` (a detail page's entity). Its other params are the page's own state
 * (filters, search, paging), so two entries that differ only there show the same page. The one rule for the page's
 * Back (`useSafeBack`) and the header's crumbs (`crumbClick`).
 */
export const pageOf = (url: URL): string => `${pathOf(url)}?${url.searchParams.get('id') ?? ''}`;

/**
 * The Navigation API's entries and the current one's index (Chrome and Edge 102+, Safari and iOS 26.2+, Firefox 147+).
 * The API is not in every TS `lib.dom` we build against, and augmenting the global collides with the built-in
 * `Navigation` interface where it ships, so it is read through an `unknown` cast. `null` on the server and where the
 * API is missing.
 */
export function historyEntries(): { entries: HistoryEntryLike[]; index: number } | null {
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
