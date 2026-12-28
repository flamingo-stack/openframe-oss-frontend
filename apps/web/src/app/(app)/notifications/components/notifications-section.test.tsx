/**
 * The notifications list follows the app's one table flag: the grid table where it is on, card rows where it is off,
 * loading rows until it is answered (and no read of the list meanwhile). In the grid each of the two lists keeps the
 * viewer's column layout under its own key, the page stays the scroll area, and the two buttons are action columns.
 */

import type { Notification } from '@flamingo-stack/openframe-frontend-core';
import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '@/app/components/shared/live-table.fixtures';
import {
  answerTableFlag,
  gridHeaderColumns,
  gridRoot,
  gridSettingsGear,
  gridViewport,
  hasGridMarkup,
  stubLayoutApis,
} from '@/app/hooks/use-table-layout.fixtures';

interface SeenTable {
  layout?: string;
  maxHeight?: unknown;
  settings?: { storageKey?: string };
}

/** What the section handed its table, and whether the list was read (and what it answers: none refuses the read). */
const seen = vi.hoisted(() => ({ table: null as SeenTable | null, reads: 0, answer: null as unknown }));
/** The subscription's answer, the auto-refresh's gate: closed unless a test opens it. */
const subscription = vi.hoisted(() => ({ open: false }));

vi.mock('@/app/components/shared/live-table', async importOriginal => {
  const actual = await importOriginal<{ LiveTable: (props: SeenTable) => unknown }>();
  return {
    ...actual,
    LiveTable: (props: SeenTable) => {
      seen.table = props;
      return actual.LiveTable(props);
    },
  };
});

// The Relay tags need the Babel transform vitest does not run; a read of the list is counted, and refused unless a
// test hands it an answer.
vi.mock('react-relay', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  graphql: () => ({}),
  useLazyLoadQuery: () => {
    seen.reads += 1;
    if (seen.answer) return seen.answer;
    throw new Error('the list was read');
  },
}));
vi.mock('@/app/components/subscription-lock/subscription-guard', async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSubscriptionOpen: () => subscription.open,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: () => undefined, replace: () => undefined, back: () => undefined }),
  usePathname: () => '/notifications',
  useSearchParams: () => new URLSearchParams(),
}));

const tenant = vi.hoisted(() => ({ host: 'https://acme.openframe.ai' }));
vi.mock('@/lib/runtime-config', () => ({
  runtimeEnv: { tenantHostUrl: () => tenant.host, appMode: () => 'oss-tenant' },
}));
// RBAC (CU-17tkuw6b73x): everything is allowed unless a test denies its permission.
const denied = vi.hoisted(() => new Set<string>());
vi.mock('@/app/hooks/use-permission-gate', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).allowedBut(denied),
);
vi.mock('@/app/components/notifications/open-mingo-dialog', () => ({
  canOpenMingoDialogOverPage: () => false,
  openMingoDialog: vi.fn(),
}));

import { resolveNotificationAction } from '@/app/components/notifications/notification-navigation';
import { firstPagePager, firstPageVariables } from '@/app/hooks/cursor-pager.fixtures';
import type { NotificationRow } from './notifications-columns';
import { NotificationsSection } from './notifications-section';
import { SectionTableView } from './notifications-table-view';

const NOTIFICATION = {
  id: 'n-1',
  title: 'New release',
  createdAt: 0,
  read: false,
  category: 'GENERIC',
  type: 'Announcement',
  meta: { notificationType: 'ANNOUNCEMENT', link: 'https://acme.openframe.ai/devices' },
} as Notification;

const ROWS: NotificationRow[] = [
  {
    id: 'n-1',
    title: 'New release',
    description: 'Version 1.5.81 is out.',
    createdAt: 0,
    read: false,
    archived: false,
    notification: NOTIFICATION,
  },
];

const APPROVAL_ROW: NotificationRow = {
  id: 'n-2',
  title: 'Approval required',
  description: '',
  createdAt: 0,
  read: false,
  archived: false,
  notification: {
    id: 'n-2',
    title: 'Approval required',
    createdAt: 0,
    read: false,
    category: 'GENERIC',
    type: 'Approval',
    meta: {
      notificationType: 'MINGO_APPROVAL_REQUEST',
      approvalRequestId: 'req-1',
      toolCalls: [{ toolName: 'run_command', toolCallArguments: { command: 'whoami' } }],
    },
  },
};

const settle = async () => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
};

async function list(rowVariant: 'unread' | 'read' = 'unread') {
  const mounted = mount(<SectionTableView rows={ROWS} rowVariant={rowVariant} searchValue="" />);
  await settle();
  return mounted.container;
}

beforeEach(() => {
  stubLayoutApis();
  seen.table = null;
  seen.reads = 0;
  seen.answer = null;
  subscription.open = false;
});

afterEach(() => {
  unmountAll();
  denied.clear();
  answerTableFlag('loading');
  window.localStorage.clear();
});

describe('the notifications list', () => {
  const label = resolveNotificationAction(NOTIFICATION)?.label ?? '';

  it('flag off: card rows, the open button with its label', async () => {
    answerTableFlag('off');
    const container = await list();

    expect(label).not.toBe('');
    expect(container.textContent).toContain('New release');
    expect(container.textContent).toContain(label);
    expect(hasGridMarkup(container)).toBe(false);
    expect(seen.table?.layout).toBe('cards');
    expect(seen.table?.settings).toBeUndefined();
  });

  it('flag on: the grid table with a gear, the page as its scroll area, the buttons in action columns', async () => {
    answerTableFlag('on');
    const container = await list();

    expect(gridRoot(container)).not.toBeNull();
    expect(gridHeaderColumns(container)).toEqual(['notification', 'details']);
    expect(container.textContent).toContain('New release');
    expect(container.textContent).toContain('Version 1.5.81 is out.');
    expect(gridSettingsGear(container)).not.toBeNull();
    expect(gridViewport(container)).toBeNull();
    expect(seen.table?.maxHeight).toBeUndefined();
    // The count is drawn once, above the table: the grid header does not draw the card header's right slot.
    expect((container.textContent ?? '').match(/1 result/g)).toHaveLength(1);
    // The open action is a bare icon button: its label is its name, not text in the row.
    expect(container.textContent).not.toContain(label);
    expect(container.querySelector(`a[aria-label="${label}"]`)?.className).toContain('border-0');
    expect(container.querySelector('button[aria-label="Mark as done"]')?.className).toContain('border-0');
  });

  it('keeps the column layout of each list under its own key', async () => {
    answerTableFlag('on');
    await list('unread');
    expect(seen.table?.settings?.storageKey).toBe('notifications-unread');

    unmountAll();
    await list('read');
    expect(seen.table?.settings?.storageKey).toBe('notifications-read');
  });

  it('has no approval block under the row for a person without Mingo, who may not decide it', async () => {
    denied.add('MINGO_VIEW');
    answerTableFlag('on');
    const { container } = mount(<SectionTableView rows={[APPROVAL_ROW]} rowVariant="unread" searchValue="" />);
    await settle();
    expect(container.textContent).toContain('Approval required');
    expect(container.querySelector('[data-grid-sub-row]')).toBeNull();
    expect(
      [...container.querySelectorAll('button')].some(button => /approve|reject/i.test(button.textContent ?? '')),
    ).toBe(false);
  });

  it('hands the approval block to the grid’s sub-row, which keeps it as wide as the visible table', async () => {
    const approvals = <SectionTableView rows={[APPROVAL_ROW]} rowVariant="unread" searchValue="" />;
    answerTableFlag('on');
    const grid = mount(approvals);
    await settle();
    expect(gridRoot(grid.container)).not.toBeNull();
    // The table's own sub-row box (the lib's, from 0.0.911): no width of its own, sticky to the visible table.
    const subRow = grid.container.querySelector('[data-grid-sub-row]');
    expect(subRow).not.toBeNull();
    expect(subRow?.className).toContain('w-0');
    expect(subRow?.className).toContain('sticky');
    // The block is its direct content: the app adds no width wrapper of its own any more.
    expect(grid.container.querySelector('.w-0.min-w-full')).toBeNull();

    unmountAll();
    answerTableFlag('off');
    const cards = mount(approvals);
    await settle();
    expect(cards.container.querySelector('[data-grid-sub-row]')).toBeNull();
    expect(cards.container.querySelector('.w-0.min-w-full')).toBeNull();
    expect(cards.container.textContent).toContain('Approve');
  });

  it.each(['on', 'off'] as const)('flag %s: loading rows carry no approval block', async flag => {
    answerTableFlag(flag);
    const { container } = mount(
      <LoadingWhen loading>
        <SectionTableView rows={[]} rowVariant="unread" searchValue="" />
      </LoadingWhen>,
    );
    await settle();

    expect(seen.table).not.toBeNull();
    expect(container.querySelector('[data-grid-sub-row]')).toBeNull();
    expect(container.textContent).not.toMatch(/Approve|Reject/);
  });

  it('flag not answered: loading rows in the card layout, and the list is not read', async () => {
    answerTableFlag('loading');
    const mounted = mount(
      <NotificationsSection
        title="Notifications"
        list={{
          variables: { filter: { read: false }, search: null, ...firstPageVariables(50) },
          pager: firstPagePager(50),
          isPending: false,
          refetch: () => Promise.resolve(),
        }}
        searchValue=""
        onSearchChange={() => undefined}
        rowVariant="unread"
      />,
    );
    await settle();

    expect(seen.reads).toBe(0);
    expect(seen.table?.layout).toBe('cards');
    expect(hasGridMarkup(mounted.container)).toBe(false);
    expect(mounted.container.textContent).not.toContain('New release');
  });

  it('never re-reads the page on a timer: no auto-refresh picker here, the live bridge re-reads it', async () => {
    vi.useFakeTimers();
    try {
      // Every gate of the auto-refresh open: the subscription answered, the session healthy, the tab shown.
      subscription.open = true;
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      seen.answer = {
        notifications: {
          edges: [],
          filteredCount: 0,
          pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
        },
      };
      answerTableFlag('off');
      const refetch = vi.fn(() => Promise.resolve());
      mount(
        <NotificationsSection
          title="Notifications"
          list={{
            variables: { filter: { read: false }, search: null, ...firstPageVariables(50) },
            pager: firstPagePager(50),
            isPending: false,
            refetch,
          }}
          searchValue=""
          onSearchChange={() => undefined}
          rowVariant="unread"
        />,
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(90_000);
      });

      expect(seen.reads).toBeGreaterThan(0);
      expect(refetch).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
