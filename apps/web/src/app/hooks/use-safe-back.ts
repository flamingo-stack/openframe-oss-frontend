'use client';

import { entryUrl, historyEntries, pageOf } from '@flamingo-stack/openframe-frontend-core/utils';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

type AppRouter = ReturnType<typeof useRouter>;

/**
 * Probes `window.navigation.canGoBack` (Navigation API: Chrome and Edge 102+,
 * Safari and iOS 26.2+, Firefox 147+). The API surface is not present in every
 * TS `lib.dom` version we build against, and global type augmentation collides
 * with the built-in `Navigation` interface on TS versions that already ship it —
 * so we read defensively through an `unknown` cast instead of typed access.
 * Returns `false` for unsupported browsers and for `canGoBack === false`,
 * which both mean `router.back()` is unsafe.
 */
export function navCanGoBack(): boolean {
  if (typeof window === 'undefined') return false;
  const probed = window as unknown as {
    navigation?: { canGoBack?: boolean };
  };
  const canGoBack = probed.navigation?.canGoBack;
  return typeof canGoBack === 'boolean' ? canGoBack : false;
}

/**
 * Returns a back-navigation handler that uses `window.navigation.canGoBack`
 * to decide whether `router.back()` is safe — i.e. there is at least one
 * same-document history entry behind the current one. When the API is
 * missing or returns `false` (fresh tab, cross-origin entry behind, direct
 * URL paste) the handler navigates deterministically to `fallback` instead
 * of risking a back that leaves the origin or no-ops.
 */
export function useSafeBack(fallback: string): () => void {
  const router = useRouter();
  return useCallback(() => {
    const steps = navCanGoBack() ? stepsBackToPreviousPage() : null;
    if (steps === 1) router.back();
    else if (steps !== null) window.history.go(-steps);
    else router.push(fallback);
  }, [router, fallback]);
}

/** The page an entry shows (`pageOf`), or `null` for one the API cannot read. */
function pageAt(url: string | null | undefined): string | null {
  const parsed = entryUrl(url);
  return parsed ? pageOf(parsed) : null;
}

/**
 * How many history entries back the nearest entry showing ANOTHER page is (another path, or another `id`), so the
 * entries a page added for itself (a paged table's pages, pushed one by one) are skipped and the page's Cancel leaves
 * it. `1` when the entry behind is already another page (the common case: the same as `router.back()`); `null` when
 * every entry behind is this page (or nothing is behind), so the caller takes its fallback route.
 */
export function stepsBackToPreviousPage(): number | null {
  const history = historyEntries();
  // An API that says it can go back but cannot list the entries (older engines): one step, as before.
  if (!history) return navCanGoBack() ? 1 : null;
  const { entries, index: current } = history;
  const here = pageAt(entries[current]?.url);
  for (let index = current - 1; index >= 0; index--) {
    if (pageAt(entries[index]?.url) !== here) return current - index;
  }
  return null;
}

/**
 * Leave a page whose subject is gone (a deleted record): back to the page before it, past the entries the page added
 * for itself (`stepsBackToPreviousPage`), so the gone page is never shown again; `router.replace(fallback)` when
 * nothing safe is behind, which also keeps the gone page out of history.
 */
export function leavePageOrReplace(router: AppRouter, fallback: string): void {
  const steps = navCanGoBack() ? stepsBackToPreviousPage() : null;
  if (steps === 1) router.back();
  else if (steps !== null) window.history.go(-steps);
  else router.replace(fallback);
}

/**
 * A button that names where it goes ("Back to Device Details"): back to `target` when the nearest other page behind
 * (`stepsBackToPreviousPage`) is that page, so the page being left drops out of the back stack; otherwise
 * `router.replace(target)`. Never to whatever else is behind: an ended session or a ticket the user came from is not
 * the page the button names.
 */
export function backToPageOrReplace(router: AppRouter, target: string): void {
  const steps = navCanGoBack() ? stepsBackToPreviousPage() : null;
  const history = steps === null ? null : historyEntries();
  const previous = steps === null || !history ? null : pageAt(history.entries[history.index - steps]?.url);
  const wanted = entryUrl(target, window.location.href);
  if (steps === null || previous === null || !wanted || previous !== pageOf(wanted)) router.replace(target);
  else if (steps === 1) router.back();
  else window.history.go(-steps);
}

/**
 * After a save/edit submit, navigate back when safe so the form entry is
 * popped from history (the form is then "forward", not in the back stack).
 * This lets browser back from the resulting page return to wherever the
 * user was before the form. Falls back to `router.replace(fallback)` when
 * back is unsafe (direct URL paste, missing Navigation API), which keeps
 * the form out of history without risking a no-op or leaving the origin.
 */
export function safeBackOrReplace(router: AppRouter, fallback: string): void {
  if (navCanGoBack()) {
    router.back();
  } else {
    router.replace(fallback);
  }
}
