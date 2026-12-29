/**
 * Arrival of a notification for a dialog on screen, through the real bridge, gate, session
 * activity and relay-runtime store. Being read on arrival is what keeps it out of the drawer
 * and off the phone: the mark-read reaches the outbox before its 7s grace ends. Staying unread
 * means a popup now and a push at the end of that grace.
 */

import { type Notification, useNotifications } from '@flamingo-stack/openframe-frontend-core';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type ReactRelay from 'react-relay';
import { RelayEnvironmentProvider } from 'react-relay';
import { commitLocalUpdate, type Environment } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { runtimeEnv } from '@/lib/runtime-config';

const h = vi.hoisted(() => ({
  mutations: [] as string[],
  mutationsFail: false,
  nats: null as null | ((payload: unknown) => void),
  refetchDrawer: vi.fn(),
  markRead: vi.fn(),
  push: vi.fn(),
  tenantHost: '',
}));

// `graphql` tags are compiled away by the relay babel transform, which vitest doesn't run.
// The tag keeps its text so a committed mutation can be told apart by name; react-relay is
// CJS, so its named exports sit under `default` too.
vi.mock('react-relay', async importOriginal => {
  const actual = await importOriginal<typeof ReactRelay & { default?: typeof ReactRelay }>();
  return {
    ...actual,
    ...actual.default,
    graphql: (text: TemplateStringsArray) => ({ text: text.join('') }),
    commitMutation: (_environment: unknown, config: { mutation: { text: string }; onError?: (e: Error) => void }) => {
      h.mutations.push(/mutation\s+(\w+)/.exec(config.mutation.text)?.[1] ?? '?');
      if (h.mutationsFail) config.onError?.(new Error('mutation failed'));
    },
  };
});
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: h.push, replace: vi.fn() }),
}));
vi.mock('@/lib/runtime-config', async importOriginal => {
  const actual = await importOriginal<{ runtimeEnv: typeof runtimeEnv }>();
  return { ...actual, runtimeEnv: { ...actual.runtimeEnv, tenantHostUrl: () => h.tenantHost } };
});
vi.mock('@flamingo-stack/openframe-frontend-core/nats', () => ({
  useNatsJsonSubscription: (_subject: string, callback: (payload: unknown) => void) => {
    h.nats = callback;
  },
  useOptionalNats: () => null,
}));
vi.mock('@/app/(auth)/auth/stores/auth-store', () => ({
  useAuthStore: (select: (state: unknown) => unknown) => select({ isAuthenticated: true, user: { id: 'u-1' } }),
}));
vi.mock('@/lib/app-mode', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  isSaasTenantMode: () => true,
}));
// `entity-view-auto-reader.test.tsx` runs the hydrator. What these tests pin is the store and the
// mutations, which is what the drawer and the popups render from.
vi.mock('@/app/components/shared/hydrator-boundary', () => ({ HydratorBoundary: () => null }));
vi.mock('@/graphql/notifications/notifications-drawer-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  refetchNotificationsDrawer: h.refetchDrawer,
}));
vi.mock('@/graphql/notifications/unread-counts-relay', () => ({ refreshUnreadCounts: vi.fn() }));
vi.mock('@/graphql/notifications/use-notification-mutations', () => ({
  useNotificationMutations: () => ({
    markRead: h.markRead,
    autoMarkRead: vi.fn(),
    markAllRead: vi.fn(),
    removeNotification: vi.fn(),
  }),
}));
// RBAC (CU-17tkuw6b73x): everything is allowed unless a test denies its permission.
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(denied),
);
vi.mock('./use-approve-request', () => ({ useApproveRequest: () => vi.fn() }));
vi.mock('./open-mingo-dialog', () => ({ canOpenMingoDialogOverPage: () => false, openMingoDialog: vi.fn() }));

import { createConnection, makeOfflineEnvironment, nodeIds } from '@/graphql/notifications/__tests__/store-fixtures';
import {
  type NotificationsPageSignal,
  subscribeNotificationsPage,
} from '@/graphql/notifications/live-connection-pairs';
import { isReadStatus, UNFILTERED_NOTIFICATION_PAIR } from '@/graphql/notifications/notifications-helpers';
import { refreshUnreadCounts } from '@/graphql/notifications/unread-counts-relay';
import { registerActiveDialogView } from '@/lib/active-dialog-views';
import { notificationGlobalId } from '@/lib/relay-id';
import { ATTENTION_IDLE_MS, PRESENCE_IDLE_MS } from '@/lib/session-activity';
import { NotificationsDataProvider } from './notifications-data-provider';

const T0 = Date.parse('2026-11-02T10:00:00Z');
const INSIDE_ATTENTION = ATTENTION_IDLE_MS - 5_000;
const PAST_ATTENTION = ATTENTION_IDLE_MS + 20_000;
const ON_SCREEN = 'on-screen';
const MARK_READ = 'markNotificationReadMutation';
const CANCEL_PUSH = 'cancelPendingPushMutation';
// `read`: the store holds it read. `pageTold`: what the `/notifications` page heard (a new unread row is `created`,
// shown on page 1 of its New tab; a row read on arrival is left to the READ event its mark-read publishes).
const READ_ON_ARRIVAL = { unread: false, read: true, markedRead: true, pageTold: [] };
const ALERT = { unread: true, read: false, markedRead: false, pageTold: ['created'] };

/** The drawer's unread list, the one connection left: the page reads one page per request. */
function makeEnvironment(): Environment {
  const environment = makeOfflineEnvironment();
  commitLocalUpdate(environment, store => {
    createConnection(store, UNFILTERED_NOTIFICATION_PAIR.unread);
  });
  return environment;
}

/** Whether the store holds the notification read (no list keeps read rows any more). */
function storeHoldsRead(environment: Environment, id: string): boolean {
  let status: unknown;
  commitLocalUpdate(environment, store => {
    status = store.get(id)?.getValue('status');
  });
  return isReadStatus(status);
}

describe('a notification for a dialog on screen', () => {
  const RAW_ID = 'n-1';
  const RELAY_ID = notificationGlobalId(RAW_ID);
  let root: Root;
  let container: HTMLElement;
  let environment: Environment;
  let unregister: () => void;
  let pageSignals: NotificationsPageSignal[];
  let unsubscribePage: () => void;

  const arrive = (type: string, idleMs: number, dialogId = ON_SCREEN) => {
    vi.setSystemTime(T0 + idleMs);
    return act(async () => {
      h.nats?.({ id: RAW_ID, type, severity: 'INFO', title: 'Arrived', attributes: { dialogId } });
    });
  };
  const outcome = () => ({
    unread: nodeIds(environment, UNFILTERED_NOTIFICATION_PAIR.unread).includes(RELAY_ID),
    read: storeHoldsRead(environment, RELAY_ID),
    markedRead: h.mutations.includes(MARK_READ),
    pageTold: pageSignals,
  });

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    h.mutations.length = 0;
    h.mutationsFail = false;
    h.refetchDrawer.mockClear();
    vi.mocked(refreshUnreadCounts).mockClear();
    environment = makeEnvironment();
    unregister = registerActiveDialogView(ON_SCREEN);
    pageSignals = [];
    unsubscribePage = subscribeNotificationsPage(signal => pageSignals.push(signal));
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root.render(
        <RelayEnvironmentProvider environment={environment}>
          <NotificationsDataProvider>{null}</NotificationsDataProvider>
        </RelayEnvironmentProvider>,
      );
    });
    // Session activity is one module-level clock; every test starts focused, with input at T0.
    act(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new KeyboardEvent('keydown'));
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    unregister();
    unsubscribePage();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe.each(['ADMIN_AI_MESSAGE', 'ADMIN_AI_TICKET_MESSAGE'])('a Mingo reply (%s)', type => {
    it('is read on arrival when the user sat watching it stream past the attention window', async () => {
      await arrive(type, PAST_ATTENTION);

      expect(outcome()).toEqual(READ_ON_ARRIVAL);
      expect(h.mutations).not.toContain(CANCEL_PUSH);
    });

    it('refreshes the counts but does not list the row again when its mark-read fails', async () => {
      h.mutationsFail = true;
      await arrive(type, PAST_ATTENTION);

      expect(outcome()).toEqual(READ_ON_ARRIVAL);
      expect(refreshUnreadCounts).toHaveBeenCalledOnce();
      expect(h.refetchDrawer).not.toHaveBeenCalled();
    });

    it('is still read on arrival just inside the presence window', async () => {
      await arrive(type, PRESENCE_IDLE_MS - 1_000);

      expect(outcome()).toEqual(READ_ON_ARRIVAL);
    });

    it('also cancels the push by itself inside the attention window', async () => {
      await arrive(type, INSIDE_ATTENTION);

      expect(outcome()).toEqual(READ_ON_ARRIVAL);
      expect(h.mutations).toContain(CANCEL_PUSH);
    });

    it('alerts once the user has been idle past the presence window', async () => {
      await arrive(type, PRESENCE_IDLE_MS + 1_000);

      expect(outcome()).toEqual(ALERT);
    });

    it('alerts in a blurred window, whatever the input clock says', async () => {
      act(() => {
        window.dispatchEvent(new Event('blur'));
      });
      await arrive(type, 1_000);

      expect(outcome()).toEqual(ALERT);
    });

    it('alerts when its dialog is not the one on screen', async () => {
      await arrive(type, PAST_ATTENTION, 'another-dialog');

      expect(outcome()).toEqual(ALERT);
    });
  });

  it('tells the page to read its page again on a read made elsewhere', async () => {
    await arrive('ADMIN_AI_MESSAGE', PRESENCE_IDLE_MS + 1_000);
    await act(async () => {
      h.nats?.({ eventType: 'READ', notificationIds: [RAW_ID] });
    });

    expect(outcome()).toEqual({ unread: false, read: true, markedRead: false, pageTold: ['created', 'changed'] });
  });

  describe.each(['MINGO_APPROVAL_REQUEST', 'CLIENT_AI_MESSAGE', 'CUSTOMER_MESSAGE_PUBLISHED'])('a %s', type => {
    it('is read on arrival inside the attention window', async () => {
      await arrive(type, INSIDE_ATTENTION);

      expect(outcome()).toEqual(READ_ON_ARRIVAL);
    });

    it('alerts past the attention window, because nobody asked for it and a miss costs more', async () => {
      await arrive(type, PAST_ATTENTION);

      expect(outcome()).toEqual(ALERT);
      expect(h.mutations).toEqual([]);
    });
  });
});

/**
 * The web app's own OS banner (desktop popups on, the tab hidden). An announcement that links
 * outside the app opens in a new tab on click and is read right there: no page in the app is
 * arrived at, so nothing else would read it.
 */
describe('an announcement banner clicked in a hidden tab', () => {
  const LINK = 'https://www.flamingo.run/releases/v1-5-81';
  const banners: { onclick: (() => void) | null }[] = [];
  let root: Root;
  let container: HTMLElement;

  const announce = (id: string, attributes: Record<string, string>) =>
    act(async () => {
      h.nats?.({ id, type: 'ANNOUNCEMENT', severity: 'INFO', title: 'New release', category: 'GENERIC', attributes });
    });

  beforeEach(async () => {
    banners.length = 0;
    h.markRead.mockClear();
    h.push.mockClear();
    localStorage.setItem('of.notifications:desktop', 'true');
    vi.stubGlobal(
      'Notification',
      class {
        static permission = 'granted';
        onclick: (() => void) | null = null;
        close = vi.fn();
        constructor() {
          banners.push(this);
        }
      },
    );
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    // The banner raises the tab first, which jsdom does not implement.
    vi.spyOn(window, 'focus').mockImplementation(() => {});
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root.render(
        <RelayEnvironmentProvider environment={makeEnvironment()}>
          <NotificationsDataProvider>{null}</NotificationsDataProvider>
        </RelayEnvironmentProvider>,
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
    h.tenantHost = '';
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens the link in a new tab and marks the notification read', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await announce('n-9', { link: LINK });

    expect(banners).toHaveLength(1);
    act(() => banners[0].onclick?.());

    expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener,noreferrer');
    expect(h.markRead).toHaveBeenCalledWith(notificationGlobalId('n-9'));
  });

  it('only raises the tab for an announcement without a link', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await announce('n-10', {});

    act(() => banners[0].onclick?.());

    expect(open).not.toHaveBeenCalled();
    expect(h.markRead).not.toHaveBeenCalled();
    expect(h.push).not.toHaveBeenCalled();
  });

  // Its page is not the announcement's entity, so arriving there reads nothing: the click does.
  it('navigates to a link on its own origin inside the app and marks it read', async () => {
    h.tenantHost = 'https://acme.openframe.ai';
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await announce('n-11', { link: 'https://acme.openframe.ai/devices?statuses=ONLINE' });

    act(() => banners[0].onclick?.());

    expect(h.push).toHaveBeenCalledWith('/devices?statuses=ONLINE');
    expect(h.markRead).toHaveBeenCalledWith(notificationGlobalId('n-11'));
    expect(open).not.toHaveBeenCalled();
  });
});

/** The bell's drawer and the popups draw every tile through the context's `renderTile`. */
describe('an approval request in the bell', () => {
  const REQUEST: Notification = {
    id: 'n-20',
    title: 'Approval required',
    createdAt: T0,
    read: false,
    category: 'GENERIC',
    type: 'Approval',
    meta: {
      notificationType: 'MINGO_APPROVAL_REQUEST',
      dialogId: 'd-1',
      approvalRequestId: 'req-1',
      toolCalls: [{ toolName: 'run_command', toolCallArguments: { command: 'whoami' } }],
    },
  };
  let root: Root;
  let container: HTMLElement;

  function Tile() {
    const { renderTile } = useNotifications();
    return renderTile?.(REQUEST, { onComplete: vi.fn(), onSettle: vi.fn() });
  }

  const draws = async () => {
    // The approval's commands fold by their measured height.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root.render(
        <RelayEnvironmentProvider environment={makeEnvironment()}>
          <NotificationsDataProvider>
            <Tile />
          </NotificationsDataProvider>
        </RelayEnvironmentProvider>,
      );
    });
    const labels = Array.from(container.querySelectorAll('button'), button => button.textContent?.trim());
    return {
      title: container.textContent?.includes('Approval required'),
      decides: labels.includes('Approve') && labels.includes('Reject'),
    };
  };

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    denied.clear();
    vi.unstubAllGlobals();
  });

  it('can be decided there by a person who has Mingo', async () => {
    expect(await draws()).toEqual({ title: true, decides: true });
  });

  it('is a plain tile for a person without Mingo', async () => {
    denied.add('MINGO_VIEW');
    expect(await draws()).toEqual({ title: true, decides: false });
  });
});
