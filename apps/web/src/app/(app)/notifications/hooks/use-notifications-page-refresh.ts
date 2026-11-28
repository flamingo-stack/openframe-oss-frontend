'use client';

import { useEffect, useRef } from 'react';
import { subscribeNotificationsPage } from '@/graphql/notifications/live-connection-pairs';

/** A burst of live events (archiving a ticket reads each of its notifications, one event each) is one refetch. */
export const LIVE_REFRESH_COALESCE_MS = 500;

interface PageRefresher {
  /** Re-read the page now (a row action the server has answered). */
  now: () => void;
  /** Re-read the page once the live events stop arriving for `LIVE_REFRESH_COALESCE_MS`. */
  soon: () => void;
  /** Drop a scheduled re-read (the page is leaving). */
  cancel: () => void;
}

/**
 * One request in flight at most: a re-read asked for while one is out runs once more when it answers, so the page
 * ends on the newest state without stacking requests. A failed re-read keeps the page as it is.
 */
function createPageRefresher(read: () => Promise<unknown>): PageRefresher {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let again = false;
  const run = () => {
    if (inFlight) {
      again = true;
      return;
    }
    inFlight = true;
    read()
      .catch(() => undefined)
      .finally(() => {
        inFlight = false;
        if (again) {
          again = false;
          run();
        }
      });
  };
  const clear = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  return {
    now: () => {
      clear();
      run();
    },
    soon: () => {
      clear();
      timer = setTimeout(() => {
        timer = undefined;
        run();
      }, LIVE_REFRESH_COALESCE_MS);
    },
    cancel: () => {
      clear();
      again = false;
    },
  };
}

interface UseNotificationsPageRefreshOptions {
  /** Re-read the page on screen (`useRefetchPage` with the page's variables). */
  refetch: () => Promise<unknown>;
  /** The page lists new notifications as they arrive: page 1 of the New tab. */
  showsArrivals: boolean;
}

/**
 * The `/notifications` page has no connection the live bridge could edit, so it re-reads the page on screen when the
 * bridge signals (`subscribeNotificationsPage`): a new notification only on page 1 of the New tab (any other page
 * keeps its rows; the unread counts move on their own), a read, archive or delete on any page. Live signals coalesce
 * over `LIVE_REFRESH_COALESCE_MS`.
 *
 * Returns the immediate re-read for the page's own row actions, called once the server has answered them. An action
 * that empties page 2+ leaves the pager's stale check to drop to page 1.
 */
export function useNotificationsPageRefresh({
  refetch,
  showsArrivals,
}: UseNotificationsPageRefreshOptions): () => void {
  // Latest-value refs, written after the commit: the refresher reads them in a timer or a network callback.
  const refetchRef = useRef(refetch);
  const showsArrivalsRef = useRef(showsArrivals);
  useEffect(() => {
    refetchRef.current = refetch;
    showsArrivalsRef.current = showsArrivals;
  });

  // One refresher per mount, made in the effect (it reads the refs only from its timer and its network callback).
  const refresherRef = useRef<PageRefresher | null>(null);
  useEffect(() => {
    const refresher = createPageRefresher(() => refetchRef.current());
    refresherRef.current = refresher;
    const unsubscribe = subscribeNotificationsPage(signal => {
      if (signal === 'created' && !showsArrivalsRef.current) return;
      refresher.soon();
    });
    return () => {
      unsubscribe();
      refresher.cancel();
      refresherRef.current = null;
    };
  }, []);

  return () => refresherRef.current?.now();
}
