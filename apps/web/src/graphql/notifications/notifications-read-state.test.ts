import type ReactRelay from 'react-relay';
import { commitLocalUpdate, ConnectionHandler, type Environment, type RecordSourceSelectorProxy } from 'relay-runtime';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// `graphql` tags are compiled away by the relay babel transform, which vitest doesn't run;
// the tag would throw at module scope on import. Nothing here reads a fragment.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<typeof ReactRelay>()),
  graphql: () => ({}),
}));

import { NotificationReadStatus } from '@/generated/schema-enums';
import { createConnection, makeOfflineEnvironment, nodeIds } from './__tests__/store-fixtures';
import { getLiveConnectionPairs, signalNotificationsPage, subscribeNotificationsPage } from './live-connection-pairs';
import {
  isReadStatus,
  makeDeleteNotificationUpdater,
  makeMarkAllReadUpdater,
  makeMarkReadUpdater,
  makeReadStateUpdater,
  type NotificationConnectionPair,
  NOTIFICATIONS_CONNECTION_KEY,
  notificationsConnectionFilters,
  type NotificationsConnectionFilters,
  setReadStatus,
  UNFILTERED_NOTIFICATION_PAIR,
} from './notifications-helpers';

/**
 * A live read-state event runs the same store updaters as the user's own mutation, and
 * the backend publishes the event to the tab that fired the mutation too. So every updater
 * has to survive a second pass over the same notification — around Relay's optimistic
 * revert, in either order — without a double-decremented badge.
 * Pinned against a real relay-runtime store, not a mock of it.
 *
 * The updaters edit the drawer's unread list and the buckets only. No list keeps a read
 * connection any more: the `/notifications` page reads one page per request and re-reads it
 * when the live bridge signals (`signalNotificationsPage`).
 */

const CATEGORY = 'TICKETS';
const SEARCH_PAIR: NotificationConnectionPair = {
  unread: notificationsConnectionFilters(false, 'dns'),
  read: notificationsConnectionFilters(true, 'dns'),
};

function update(environment: Environment, updater: (store: RecordSourceSelectorProxy) => void): void {
  commitLocalUpdate(environment, updater);
}

function seedBuckets(store: RecordSourceSelectorProxy, count: number): void {
  const bucket = store.create(`client:UnreadCategoryCount:${CATEGORY}`, 'UnreadCategoryCount');
  bucket.setValue(CATEGORY, 'category');
  bucket.setValue(count, 'count');
  store.getRoot().setLinkedRecords([bucket], 'unreadCountsByCategory');
}

function seedNode(
  store: RecordSourceSelectorProxy,
  id: string,
  filters: NotificationsConnectionFilters,
  status: NotificationReadStatus,
  createdAt?: string,
): void {
  const node = store.get(id) ?? store.create(id, 'Notification');
  node.setValue(id, 'id');
  if (createdAt) node.setValue(createdAt, 'createdAt');
  setReadStatus(node, status);
  node.setValue(CATEGORY, 'category');
  const conn = ConnectionHandler.getConnection(store.getRoot(), NOTIFICATIONS_CONNECTION_KEY, filters);
  if (!conn) throw new Error('connection not seeded');
  const edge = ConnectionHandler.createEdge(store, conn, node, 'NotificationEdge');
  ConnectionHandler.insertEdgeBefore(conn, edge);
}

function seedUnread(
  store: RecordSourceSelectorProxy,
  id: string,
  filters: NotificationsConnectionFilters,
  createdAt?: string,
): void {
  seedNode(store, id, filters, NotificationReadStatus.UNREAD, createdAt);
}

/** An archived card as the page's history read leaves it: a record in the store, in no connection. */
function seedArchived(store: RecordSourceSelectorProxy, id: string, createdAt: string): void {
  const node = store.get(id) ?? store.create(id, 'Notification');
  node.setValue(id, 'id');
  node.setValue(createdAt, 'createdAt');
  setReadStatus(node, NotificationReadStatus.ARCHIVED);
  node.setValue(CATEGORY, 'category');
}

function unreadCount(environment: Environment): number {
  let count = -1;
  update(environment, store => {
    const buckets = store.getRoot().getLinkedRecords('unreadCountsByCategory') ?? [];
    const bucket = buckets.find(b => b?.getValue('category') === CATEGORY);
    count = Number(bucket?.getValue('count'));
  });
  return count;
}

function statusOf(environment: Environment, id: string): NotificationReadStatus | undefined {
  let status: NotificationReadStatus | undefined;
  update(environment, store => {
    status = store.get(id)?.getValue('status') as NotificationReadStatus | undefined;
  });
  return status;
}

function isRead(environment: Environment, id: string): boolean {
  return isReadStatus(statusOf(environment, id));
}

describe('a READ event', () => {
  let environment: Environment;

  beforeEach(() => {
    environment = makeOfflineEnvironment();
    update(environment, store => {
      createConnection(store, UNFILTERED_NOTIFICATION_PAIR.unread);
      seedBuckets(store, 3);
      seedUnread(store, 'n-1', UNFILTERED_NOTIFICATION_PAIR.unread, '2026-09-01T00:00:00Z');
      seedUnread(store, 'n-2', UNFILTERED_NOTIFICATION_PAIR.unread, '2026-09-02T00:00:00Z');
    });
  });

  it('takes the card out of the drawer, reads it and frees its bucket', () => {
    update(environment, makeReadStateUpdater('READ', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(isRead(environment, 'n-1')).toBe(true);
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual(['n-2']);
    expect(unreadCount(environment)).toBe(2);
  });

  it('is a no-op the second time — the echo of this tab’s own mark-read', () => {
    update(environment, makeMarkReadUpdater('n-1', [UNFILTERED_NOTIFICATION_PAIR]));
    update(environment, makeReadStateUpdater('READ', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(isRead(environment, 'n-1')).toBe(true);
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual(['n-2']);
    expect(unreadCount(environment)).toBe(2);
  });

  it('handles a bulk mark-all as one event carrying every id', () => {
    update(environment, makeReadStateUpdater('READ', ['n-1', 'n-2'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual([]);
    expect(isRead(environment, 'n-1') && isRead(environment, 'n-2')).toBe(true);
    expect(unreadCount(environment)).toBe(1);
  });

  it('skips an id the store never loaded and leaves the bucket to the refetch', () => {
    update(environment, makeReadStateUpdater('READ', ['n-outside-window'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual(['n-2', 'n-1']);
    expect(unreadCount(environment)).toBe(3);
  });

  it('reaches every unread list it is handed, with one decrement', () => {
    update(environment, store => {
      createConnection(store, SEARCH_PAIR.unread);
      seedUnread(store, 'n-1', SEARCH_PAIR.unread);
    });

    update(environment, makeReadStateUpdater('READ', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR, SEARCH_PAIR]));

    expect(nodeIds(environment, SEARCH_PAIR.unread)).toEqual([]);
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual(['n-2']);
    // One card, one decrement — however many connections listed it.
    expect(unreadCount(environment)).toBe(2);
  });
});

describe('an ARCHIVED event', () => {
  let environment: Environment;

  beforeEach(() => {
    environment = makeOfflineEnvironment();
    update(environment, store => {
      createConnection(store, UNFILTERED_NOTIFICATION_PAIR.unread);
      seedBuckets(store, 2);
      seedUnread(store, 'n-1', UNFILTERED_NOTIFICATION_PAIR.unread);
    });
  });

  it('takes the card out of the drawer flagged ARCHIVED and frees its bucket', () => {
    update(environment, makeReadStateUpdater('ARCHIVED', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(statusOf(environment, 'n-1')).toBe(NotificationReadStatus.ARCHIVED);
    expect(isRead(environment, 'n-1')).toBe(true);
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual([]);
    expect(unreadCount(environment)).toBe(1);
  });

  it('is a no-op the second time', () => {
    update(environment, makeReadStateUpdater('ARCHIVED', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));
    update(environment, makeReadStateUpdater('ARCHIVED', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(statusOf(environment, 'n-1')).toBe(NotificationReadStatus.ARCHIVED);
    expect(unreadCount(environment)).toBe(1);
  });

  it('still moves a card a refetch already flagged, without counting it twice', () => {
    update(environment, store =>
      seedNode(store, 'n-2', UNFILTERED_NOTIFICATION_PAIR.unread, NotificationReadStatus.ARCHIVED),
    );
    update(environment, makeReadStateUpdater('ARCHIVED', ['n-2'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(statusOf(environment, 'n-2')).toBe(NotificationReadStatus.ARCHIVED);
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual(['n-1']);
    expect(unreadCount(environment)).toBe(2);
  });

  it('does not flag a row a later mark-read already reached', () => {
    update(environment, makeReadStateUpdater('READ', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));
    update(environment, makeReadStateUpdater('ARCHIVED', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(statusOf(environment, 'n-1')).toBe(NotificationReadStatus.READ);
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual([]);
    expect(unreadCount(environment)).toBe(1);
  });
});

describe('a DELETED event', () => {
  let environment: Environment;

  beforeEach(() => {
    environment = makeOfflineEnvironment();
    update(environment, store => {
      createConnection(store, UNFILTERED_NOTIFICATION_PAIR.unread);
      seedBuckets(store, 2);
      seedUnread(store, 'n-1', UNFILTERED_NOTIFICATION_PAIR.unread);
    });
  });

  it('drops an unread card and frees its bucket', () => {
    update(environment, makeReadStateUpdater('DELETED', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual([]);
    expect(unreadCount(environment)).toBe(1);
  });

  it('does not decrement again on the echo of this tab’s own delete', () => {
    update(environment, makeDeleteNotificationUpdater('n-1', [UNFILTERED_NOTIFICATION_PAIR]));
    update(environment, makeReadStateUpdater('DELETED', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(unreadCount(environment)).toBe(1);
  });

  it('leaves the bucket alone for a card already read', () => {
    update(environment, makeMarkReadUpdater('n-1', [UNFILTERED_NOTIFICATION_PAIR]));
    expect(unreadCount(environment)).toBe(1);

    update(environment, makeReadStateUpdater('DELETED', ['n-1'], [UNFILTERED_NOTIFICATION_PAIR]));

    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual([]);
    expect(unreadCount(environment)).toBe(1);
  });
});

describe('the live connection pairs', () => {
  it('are the drawer’s alone, a fresh list each time: the page holds no connection', () => {
    const pairs = getLiveConnectionPairs();
    expect(pairs).toEqual([UNFILTERED_NOTIFICATION_PAIR]);

    pairs.push(SEARCH_PAIR);
    expect(getLiveConnectionPairs()).toEqual([UNFILTERED_NOTIFICATION_PAIR]);
  });

  it('leave the page a signal instead, heard while it is subscribed', () => {
    const heard: string[] = [];
    const unsubscribe = subscribeNotificationsPage(signal => heard.push(signal));

    signalNotificationsPage('created');
    signalNotificationsPage('changed');
    unsubscribe();
    signalNotificationsPage('changed');

    expect(heard).toEqual(['created', 'changed']);
  });
});

describe('an ARCHIVED notification in history', () => {
  let environment: Environment;

  beforeEach(() => {
    environment = makeOfflineEnvironment();
    update(environment, store => {
      createConnection(store, UNFILTERED_NOTIFICATION_PAIR.unread);
      seedBuckets(store, 1);
      seedUnread(store, 'n-1', UNFILTERED_NOTIFICATION_PAIR.unread, '2026-09-02T00:00:00Z');
      seedArchived(store, 'a-1', '2026-09-01T00:00:00Z');
    });
  });

  it('turns READ on mark-read, and leaves the bucket alone', () => {
    update(environment, makeMarkReadUpdater('a-1', [UNFILTERED_NOTIFICATION_PAIR]));

    expect(statusOf(environment, 'a-1')).toBe(NotificationReadStatus.READ);
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual(['n-1']);
    expect(unreadCount(environment)).toBe(1);
  });

  it('is left to the page’s re-read on mark-all, which reads the drawer’s cards and clears the buckets', () => {
    update(environment, makeMarkAllReadUpdater([UNFILTERED_NOTIFICATION_PAIR]));

    expect(statusOf(environment, 'n-1')).toBe(NotificationReadStatus.READ);
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual([]);
    expect(unreadCount(environment)).toBe(0);
    // The backend turns it READ too; the history page shows that once it reads its page again.
    expect(statusOf(environment, 'a-1')).toBe(NotificationReadStatus.ARCHIVED);
  });
});

describe('a card read while a read list exists', () => {
  let environment: Environment;

  beforeEach(() => {
    environment = makeOfflineEnvironment();
    update(environment, store => {
      createConnection(store, UNFILTERED_NOTIFICATION_PAIR.unread);
      // A read connection as the page's history once kept: no list creates one now.
      createConnection(store, UNFILTERED_NOTIFICATION_PAIR.read);
      seedBuckets(store, 1);
      seedNode(
        store,
        'h-old',
        UNFILTERED_NOTIFICATION_PAIR.read,
        NotificationReadStatus.ARCHIVED,
        '2026-09-10T00:00:00Z',
      );
      seedNode(
        store,
        'h-new',
        UNFILTERED_NOTIFICATION_PAIR.read,
        NotificationReadStatus.ARCHIVED,
        '2026-09-20T00:00:00Z',
      );
    });
  });

  it('lands in no read list: the history page reads its page again instead', () => {
    update(environment, store => seedUnread(store, 'n-1', UNFILTERED_NOTIFICATION_PAIR.unread, '2026-09-15T00:00:00Z'));
    update(environment, makeMarkReadUpdater('n-1', [UNFILTERED_NOTIFICATION_PAIR]));

    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.read)).toEqual(['h-new', 'h-old']);
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread)).toEqual([]);
    expect(unreadCount(environment)).toBe(0);
  });

  it('leaves a read list alone on mark-all, and on a delete of one of its cards', () => {
    update(environment, store => seedUnread(store, 'n-1', UNFILTERED_NOTIFICATION_PAIR.unread, '2026-09-01T00:00:00Z'));
    update(environment, makeMarkAllReadUpdater([UNFILTERED_NOTIFICATION_PAIR]));
    update(environment, makeDeleteNotificationUpdater('h-old', [UNFILTERED_NOTIFICATION_PAIR]));

    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.read)).toEqual(['h-new', 'h-old']);
    expect(statusOf(environment, 'n-1')).toBe(NotificationReadStatus.READ);
    expect(unreadCount(environment)).toBe(0);
  });
});
