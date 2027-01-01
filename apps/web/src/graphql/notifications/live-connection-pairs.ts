/* oxlint-disable openframe/no-graphql-folder -- Older than the rule. The folder is frozen: this module leaves it when
 * its operations move to the files that read them. */
import { type NotificationConnectionPair, UNFILTERED_NOTIFICATION_PAIR } from './notifications-helpers';

/**
 * The connection pairs a live read-state event has to reach: the drawer's unfiltered pair, the only list that keeps a
 * `@connection`. The `/notifications` page reads one page per request and re-reads it instead (see
 * `signalNotificationsPage`). A fresh array each call: callers may append to it.
 */
export function getLiveConnectionPairs(): NotificationConnectionPair[] {
  return [UNFILTERED_NOTIFICATION_PAIR];
}

/**
 * What the live bridge tells the `/notifications` page, which holds no connection to edit:
 * - `created`: a new unread notification arrived. Only page 1 of the New tab shows it; any other page keeps its rows.
 * - `changed`: a read, archive or delete landed (here, in another tab, or by archiving a ticket), or the live
 *   connection came back after a gap. The page on screen is read again.
 */
export type NotificationsPageSignal = 'created' | 'changed';

const pageListeners = new Set<(signal: NotificationsPageSignal) => void>();

export function subscribeNotificationsPage(listener: (signal: NotificationsPageSignal) => void): () => void {
  pageListeners.add(listener);
  return () => {
    pageListeners.delete(listener);
  };
}

export function signalNotificationsPage(signal: NotificationsPageSignal): void {
  for (const listener of pageListeners) listener(signal);
}
