import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type ReactRelay from 'react-relay';
import { RelayEnvironmentProvider } from 'react-relay';
import {
  commitLocalUpdate,
  ConnectionHandler,
  Environment,
  Network,
  RecordSource,
  type RecordSourceSelectorProxy,
  Store,
} from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  sent: [] as { name: string; variables: Record<string, unknown> }[],
  answer: null as ((ok: boolean) => void) | null,
  refetchDrawer: vi.fn(),
  refreshCounts: vi.fn(),
}));

// `graphql` tags are compiled away by the relay babel transform, which vitest doesn't run, so each tag resolves to the
// artifact relay-compiler generated for it. react-relay is CJS, so its named exports sit under `default` too.
vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<typeof ReactRelay & { default?: typeof ReactRelay }>();
  const artifacts = import.meta.glob<{ default: unknown }>('/src/__generated__/*Mutation.graphql.ts');
  const loaded = new Map(
    await Promise.all(Object.entries(artifacts).map(async ([path, load]) => [path, (await load()).default] as const)),
  );
  return {
    ...actual,
    ...actual.default,
    graphql: (text: TemplateStringsArray) => {
      const name = /(?:query|mutation|fragment)\s+(\w+)/.exec(text.join(''))?.[1];
      return loaded.get(`/src/__generated__/${name}.graphql.ts`) ?? {};
    },
  };
});
vi.mock('./notifications-drawer-relay', () => ({ refetchNotificationsDrawer: h.refetchDrawer }));
vi.mock('./unread-counts-relay', () => ({ refreshUnreadCounts: h.refreshCounts }));

import { entityScopeLabel } from '@/app/(app)/notifications/components/entity-scope-label';
import { NotificationEntityType, NotificationReadStatus } from '@/generated/schema-enums';
import { routes } from '@/lib/routes';
import { createConnection, nodeIds } from './__tests__/store-fixtures';
import {
  type NotificationConnectionPair,
  NOTIFICATIONS_CONNECTION_KEY,
  notificationsConnectionFilters,
  type NotificationsConnectionFilters,
  parseNotificationEntityScope,
  setReadStatus,
  UNFILTERED_NOTIFICATION_PAIR,
} from './notifications-helpers';
import { useNotificationMutations } from './use-notification-mutations';

const DEVICE = { type: NotificationEntityType.DEVICE, id: 'm-1' };

describe('a scope in the connection filters', () => {
  it('leaves the unscoped filter exactly as the drawer has always keyed it', () => {
    expect(notificationsConnectionFilters(false, '')).toEqual({ filter: { read: false }, search: null });
    expect('entity' in notificationsConnectionFilters(false, '', null).filter).toBe(false);
  });

  it('carries the entity as the backend filter takes it', () => {
    expect(notificationsConnectionFilters(true, ' dns ', DEVICE)).toEqual({
      filter: { read: true, entity: { type: 'DEVICE', id: 'm-1' } },
      search: 'dns',
    });
  });
});

describe('the scope a URL asks for', () => {
  it('is a known entity type with an id', () => {
    expect(parseNotificationEntityScope('DEVICE', 'm-1')).toEqual(DEVICE);
    expect(parseNotificationEntityScope('INSIGHT', 'i-1')).toEqual({ type: 'INSIGHT', id: 'i-1' });
  });

  it('is nothing for an unknown type or a missing id', () => {
    expect(parseNotificationEntityScope('PRINTER', 'm-1')).toBeNull();
    expect(parseNotificationEntityScope('DEVICE', '')).toBeNull();
    expect(parseNotificationEntityScope('', '')).toBeNull();
  });

  it('round-trips through the route a row links to', () => {
    const href = routes.notifications({
      entity: { type: NotificationEntityType.DEVICE, id: 'm-1', name: 'RECEPTION' },
    });
    expect(href).toBe('/notifications?entityType=DEVICE&entityId=m-1&entityName=RECEPTION');
    const params = new URLSearchParams(href.split('?')[1]);
    expect(parseNotificationEntityScope(params.get('entityType') ?? '', params.get('entityId') ?? '')).toEqual(DEVICE);
  });

  it('is labelled by kind, and by name when the link carried one', () => {
    expect(entityScopeLabel(NotificationEntityType.DEVICE, 'RECEPTION')).toBe('Device: RECEPTION');
    expect(entityScopeLabel(NotificationEntityType.INSIGHT, '')).toBe('Incident');
  });
});

const CATEGORY = 'DEVICES';
const SCOPED_PAIR: NotificationConnectionPair = {
  unread: notificationsConnectionFilters(false, '', DEVICE),
  read: notificationsConnectionFilters(true, '', DEVICE),
};

function update(environment: Environment, updater: (store: RecordSourceSelectorProxy) => void): void {
  commitLocalUpdate(environment, updater);
}

function seedUnread(store: RecordSourceSelectorProxy, id: string, lists: NotificationsConnectionFilters[]): void {
  const node = store.get(id) ?? store.create(id, 'Notification');
  node.setValue(id, 'id');
  node.setValue(CATEGORY, 'category');
  node.setValue('2026-11-03T00:00:00Z', 'createdAt');
  setReadStatus(node, NotificationReadStatus.UNREAD);
  for (const filters of lists) {
    const conn = ConnectionHandler.getConnection(store.getRoot(), NOTIFICATIONS_CONNECTION_KEY, filters);
    if (!conn) throw new Error('connection not seeded');
    ConnectionHandler.insertEdgeBefore(conn, ConnectionHandler.createEdge(store, conn, node, 'NotificationEdge'));
  }
}

function unreadBucket(environment: Environment): number {
  let count = -1;
  update(environment, store => {
    const bucket = (store.getRoot().getLinkedRecords('unreadCountsByCategory') ?? [])[0];
    count = Number(bucket?.getValue('count'));
  });
  return count;
}

/** The server's answer to a mutation waits for the test, so what happens before it can be seen. */
function makeEnvironment(): Environment {
  return new Environment({
    network: Network.create((params, variables) => {
      h.sent.push({ name: params.name, variables });
      return new Promise((resolve, reject) => {
        h.answer = ok =>
          ok ? resolve({ data: { markNotificationsReadForEntity: true } }) : reject(new Error('refused'));
      });
    }),
    store: new Store(new RecordSource()),
  });
}

/** Lets the network's promise settle and Relay publish what follows from it. */
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * Mark All Complete on a page scoped to one entity. The page holds no connection (it reads one page per request), so
 * the read edits no list in place: the drawer and the counts are read again once the server has it, and the page is
 * told (`onMarkEntityReadCompleted`) so it reads its page again.
 */
describe('Mark All Complete on one entity', () => {
  let environment: Environment;
  let root: Root;
  let container: HTMLDivElement;
  let markEntityRead: (entity: typeof DEVICE) => void = () => {};
  const completed = vi.fn();

  function Harness() {
    ({ markEntityRead } = useNotificationMutations({
      filterPairs: [UNFILTERED_NOTIFICATION_PAIR],
      onMarkEntityReadCompleted: completed,
    }));
    return null;
  }

  beforeEach(() => {
    h.sent = [];
    h.answer = null;
    h.refetchDrawer.mockReset();
    h.refreshCounts.mockReset();
    completed.mockReset();
    environment = makeEnvironment();
    update(environment, store => {
      createConnection(store, UNFILTERED_NOTIFICATION_PAIR.unread);
      // A scoped list as the page once kept one: no list creates it now.
      createConnection(store, SCOPED_PAIR.unread);
      const bucket = store.create(`client:UnreadCategoryCount:${CATEGORY}`, 'UnreadCategoryCount');
      bucket.setValue(CATEGORY, 'category');
      bucket.setValue(3, 'count');
      store.getRoot().setLinkedRecords([bucket], 'unreadCountsByCategory');
      // n-1 and n-2 are about the device, n-3 about another one.
      seedUnread(store, 'n-1', [SCOPED_PAIR.unread, UNFILTERED_NOTIFICATION_PAIR.unread]);
      seedUnread(store, 'n-2', [SCOPED_PAIR.unread, UNFILTERED_NOTIFICATION_PAIR.unread]);
      seedUnread(store, 'n-3', [UNFILTERED_NOTIFICATION_PAIR.unread]);
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <RelayEnvironmentProvider environment={environment}>
          <Harness />
        </RelayEnvironmentProvider>,
      ),
    );
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('asks the server for the entity the scope names', () => {
    act(() => markEntityRead(DEVICE));

    expect(h.sent).toEqual([
      { name: 'markNotificationsReadForEntityMutation', variables: { entityType: 'DEVICE', entityId: 'm-1' } },
    ]);
  });

  it('edits no list in place while the server answers: neither the drawer nor a scoped list', () => {
    act(() => markEntityRead(DEVICE));

    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread).sort()).toEqual(['n-1', 'n-2', 'n-3']);
    expect(nodeIds(environment, SCOPED_PAIR.unread).sort()).toEqual(['n-1', 'n-2']);
    expect(unreadBucket(environment)).toBe(3);
  });

  it('then reads the drawer and the counts again, and tells the page', async () => {
    act(() => markEntityRead(DEVICE));
    await act(async () => {
      h.answer?.(true);
      await flush();
    });

    expect(h.refetchDrawer).toHaveBeenCalledWith(environment);
    expect(h.refreshCounts).toHaveBeenCalledWith(environment);
    expect(completed).toHaveBeenCalledOnce();
  });

  it('tells the page nothing, and reads nothing again, when the server refuses it', async () => {
    act(() => markEntityRead({ type: NotificationEntityType.DEVICE, id: 'm-2' }));
    await act(async () => {
      h.answer?.(false);
      await flush();
    });

    expect(completed).not.toHaveBeenCalled();
    expect(h.refetchDrawer).not.toHaveBeenCalled();
    expect(nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread).sort()).toEqual(['n-1', 'n-2', 'n-3']);
  });
});
