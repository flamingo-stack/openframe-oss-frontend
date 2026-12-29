/**
 * The employees page's two tables follow the app's one table flag (`data-table-grid`): the grid table where it is on,
 * card rows where it is off, loading rows until it is answered. Over the real listings, tables and cells and a fake
 * network.
 *
 * What matters:
 * - flag off draws the card rows of before the grid: the users' open button outlined and hidden below `md`
 * - flag on draws the grid in BOTH of a listing's branches (its loading form and the read rows), so a refetch never
 *   swaps one layout for the other
 * - the row actions are the grid's action columns, and the card layout's column `meta` is what it was
 *
 * The users listing pages with First · Prev · Next: it is mounted under a real `useCursorPager` on the first page (the
 * URL is empty here).
 */

import { LoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { act, type ComponentProps, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RelayEnvironmentProvider } from 'react-relay';
import { Environment, Network, RecordSource, Store } from 'relay-runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomerLimit } from '@/app/hooks/use-customer-limit';
import {
  answerTableFlag,
  gridHeaderColumns,
  gridMetaRow,
  gridRoot,
  gridSettingsGear,
  gridViewport,
  hasGridMarkup,
  stubLayoutApis,
} from '@/app/hooks/use-table-layout.fixtures';

interface SeenColumn {
  id?: string;
  size?: number;
  meta?: { width?: string; hideAt?: string; align?: string; gridKind?: string };
}

/** The columns each table handed `useDataTable`, by the first column's cell kind: what the layouts read of them. */
const seen = vi.hoisted(() => ({ columns: [] as SeenColumn[] }));
/** The URL the pager and the auto-refresh read: an empty one, so the listing reads its first page. */
const router = vi.hoisted(() => ({ push: () => {}, replace: () => {} }));

/** Whether the signed-in person is limited to some customers (RBAC customer scope, CU-17tkuw6b742). */
const customers = vi.hoisted(() => ({ limit: 'every' as CustomerLimit }));
vi.mock('@/app/hooks/use-customer-limit', async () =>
  (await import('@/app/hooks/permission-gate.fixtures')).customersOf(customers),
);
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/settings',
  useSearchParams: () => new URLSearchParams(),
}));
/** The signed-in person's Users and roles Manage (RBAC): met unless a test takes it away. */
const access = vi.hoisted(() => ({
  manage: true,
  asked: [] as string[],
  /** Whether roles are drawn: off is the page of before RBAC. */
  roles: 'off' as 'off' | 'on' | 'loading',
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useRolesGate: () => access.roles,
  useCustomerScopeGate: () => access.roles,
  usePermissionRequirement: (permission: string) => {
    access.asked.push(permission);
    return { met: access.manage, reason: 'Needs Manage on Users and roles' };
  },
}));
// The auto-refresh (30s by default) waits for the subscription's answer: no guard is mounted here.
vi.mock('@/app/components/subscription-lock/subscription-guard', () => ({ useSubscriptionOpen: () => false }));

vi.mock('@flamingo-stack/openframe-frontend-core/components/ui', async importOriginal => {
  const actual = await importOriginal<{ useDataTable: (options: { columns: SeenColumn[] }) => unknown }>();
  return {
    ...actual,
    useDataTable: (options: { columns: SeenColumn[] }) => {
      seen.columns = options.columns;
      return actual.useDataTable(options);
    },
  };
});

// Vitest runs no Relay Babel transform, so the tags resolve to their compiled artifacts, as the transform makes them.
vi.mock('react-relay', async importOriginal => {
  const { withArtifacts } = await import('@/app/hooks/relay-artifacts.fixtures');
  return withArtifacts(await importOriginal<object>());
});

import { formatDate } from '@/lib/format-date';
import { markListChanged } from '@/lib/list-refresh';
import { NO_EMPLOYEE_SELECTIONS } from './employee-filters';
import { INVITATIONS_PAGE_SIZE, USERS_PAGE_SIZE } from './employees-columns';
import { InvitationsListTable } from './invitations-list-table';
import { UsersListTable } from './users-list-table';

/** What RBAC adds to a person and an invitation. */
const TECHNICIAN = { __typename: 'Role', id: 'TECHNICIAN', name: 'Technician', description: null, locked: false };
const EVERY_CUSTOMER = { all: true, items: [] };
const PERSON_ACCESS = {
  createdAt: '2026-03-14T09:00:00Z',
  role: TECHNICIAN,
  customers: EVERY_CUSTOMER,
  canEdit: true,
  canRemove: true,
  reason: null,
};

const USERS = {
  users: {
    filteredCount: 2,
    edges: [
      {
        cursor: 'c-1',
        node: {
          __typename: 'User',
          id: 'user-1',
          firstName: 'Maya',
          lastName: 'Chen',
          email: 'maya@acme.io',
          status: 'ACTIVE',
          image: null,
          roles: ['ADMIN'],
          ...PERSON_ACCESS,
        },
      },
      {
        cursor: 'c-2',
        node: {
          __typename: 'User',
          id: 'user-2',
          firstName: 'Jerome',
          lastName: 'Park',
          email: 'jerome@acme.io',
          status: 'ACTIVE',
          image: null,
          roles: ['TECHNICIAN'],
          ...PERSON_ACCESS,
        },
      },
    ],
    pageInfo: { startCursor: 'c-1', endCursor: 'c-2', hasNextPage: false, hasPreviousPage: false },
  },
  userFilters: { statuses: [{ value: 'ACTIVE', count: 2 }], roles: [{ value: 'ADMIN', count: 1 }] },
};

const INVITATIONS = {
  invitations: {
    filteredCount: 1,
    edges: [
      {
        cursor: 'c-1',
        node: {
          __typename: 'Invitation',
          id: 'inv-1',
          email: 'new.hire@acme.io',
          status: 'PENDING',
          roles: ['ADMIN'],
          role: TECHNICIAN,
          customers: EVERY_CUSTOMER,
        },
      },
    ],
    pageInfo: { startCursor: 'c-1', endCursor: 'c-1', hasNextPage: false, hasPreviousPage: false },
  },
  invitationFilters: { statuses: [{ value: 'PENDING', count: 1 }], roles: [{ value: 'ADMIN', count: 1 }] },
};

let container: HTMLDivElement;
let root: Root;

const settle = async () => {
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 10));
  });
};

/** The operations the environment was asked for, in order. */
let requests: string[] = [];

async function render(element: ReactElement) {
  const environment = new Environment({
    network: Network.create(async request => {
      requests.push(request.name);
      return { data: (request.name === 'usersListTableQuery' ? USERS : INVITATIONS) as never };
    }),
    store: new Store(new RecordSource()),
  });
  act(() => root.render(<RelayEnvironmentProvider environment={environment}>{element}</RelayEnvironmentProvider>));
  await settle();
}

const LISTING_PROPS = {
  search: '',
  backendSelections: NO_EMPLOYEE_SELECTIONS,
  selections: NO_EMPLOYEE_SELECTIONS,
  onSelectionsChange: () => {},
  isPending: false,
};

/** The users listing under the pager its page owns, on the first page. */
function PagedUsersListTable(props: Omit<ComponentProps<typeof UsersListTable>, 'pager' | 'pageVariables'>) {
  const pager = useCursorPager({ pageSize: USERS_PAGE_SIZE });
  return <UsersListTable {...props} pager={pager} pageVariables={pager.variables} />;
}

/** The invitations listing under the pager its page owns, on the first page. */
function PagedInvitationsListTable(
  props: Omit<ComponentProps<typeof InvitationsListTable>, 'pager' | 'pageVariables'>,
) {
  const pager = useCursorPager({ pageSize: INVITATIONS_PAGE_SIZE });
  return <InvitationsListTable {...props} pager={pager} pageVariables={pager.variables} />;
}

const users = () => render(<PagedUsersListTable {...LISTING_PROPS} />);
const invitations = () => render(<PagedInvitationsListTable {...LISTING_PROPS} />);
const openButton = () => container.querySelector('button[aria-label="Open in new tab"]');
/** What the card layout reads of each column. */
const cardMeta = () => seen.columns.map(({ id, meta }) => [id, meta?.width, meta?.hideAt, meta?.align]);
/** What makes a column one of the grid's action columns. */
const gridActions = () =>
  seen.columns.filter(column => column.meta?.gridKind === 'action').map(({ id, size }) => [id, size]);

beforeEach(() => {
  stubLayoutApis();
  seen.columns = [];
  requests = [];
  access.manage = true;
  access.asked = [];
  access.roles = 'off';
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = '';
  answerTableFlag('loading');
  window.localStorage.clear();
});

describe('UsersListTable', () => {
  it('flag off: card rows as before the grid, the open button outlined', async () => {
    answerTableFlag('off');
    await users();

    expect(container.textContent).toContain('Maya Chen');
    // No grid table: the one row above the card rows holds the range, the pager and the auto-refresh picker.
    expect(gridRoot(container)).toBeNull();
    expect(gridHeaderColumns(container)).toEqual([]);
    expect(gridMetaRow(container)).toBeNull();
    expect(container.querySelector('[data-table-meta]')?.textContent).toContain('1–2 of 2 results');
    expect(openButton()?.className).toContain('bg-ods-card');
    expect(openButton()?.className).not.toContain('border-0');
  });

  it('pages with Previous · Next: the range of the first page in the row above the table', async () => {
    answerTableFlag('off');
    await users();

    expect(container.textContent).toContain('1–2 of 2 results');
  });

  it('flag on: the grid table, filling the page, with its gear and the open action column', async () => {
    answerTableFlag('on');
    await users();

    expect(gridRoot(container)).not.toBeNull();
    expect(gridHeaderColumns(container)).toEqual(['user', 'roles', 'status']);
    expect(container.textContent).toContain('Maya Chen');
    expect(container.textContent).toContain('maya@acme.io');
    expect(gridViewport(container)).toBeNull();
    expect(gridSettingsGear(container)).not.toBeNull();
    // The grid's bare button: the action column is its frame.
    expect(openButton()?.className).toContain('border-0');
    expect(gridActions()).toEqual([['open', 56]]);
  });

  it('flag on, in a loading scope: the listing draws the grid there too, with the same height and gear', async () => {
    answerTableFlag('on');
    await render(
      <LoadingScope>
        <PagedUsersListTable {...LISTING_PROPS} />
      </LoadingScope>,
    );

    expect(gridRoot(container)).not.toBeNull();
    expect(gridViewport(container)).toBeNull();
    expect(gridSettingsGear(container)).not.toBeNull();
    expect(container.textContent).not.toContain('Maya Chen');
  });

  it('flag not answered: loading rows, no user drawn in either layout', async () => {
    answerTableFlag('loading');
    await users();

    expect(container.textContent).not.toContain('Maya Chen');
    expect(hasGridMarkup(container)).toBe(false);
  });

  it("keeps the card layout's columns: the open column still hides below md", async () => {
    answerTableFlag('off');
    await users();

    expect(cardMeta()).toEqual([
      ['user', 'w-1/3 content-max-md:flex-[3] content-max-md:min-w-0', undefined, undefined],
      ['roles', 'w-1/3 content-max-md:flex-[2] content-max-md:min-w-0', undefined, undefined],
      ['status', 'w-1/3', 'md', undefined],
      ['open', 'w-12 shrink-0 flex-none', 'md', 'right'],
    ]);
  });

  it('roles drawn: the customers between the role and the status, and the row menu before the open button', async () => {
    access.roles = 'on';
    answerTableFlag('on');
    await users();

    expect(gridHeaderColumns(container)).toEqual(['user', 'roles', 'customers', 'status']);
    expect(gridActions()).toEqual([
      ['actions', 56],
      ['open', 56],
    ]);
    expect(container.textContent).toContain('Technician');
    expect(container.textContent).toContain(`Joined ${formatDate(PERSON_ACCESS.createdAt)}`);
  });

  it('roles drawn, card rows: the customers column hides below md, where they stand under the role', async () => {
    access.roles = 'on';
    answerTableFlag('off');
    await users();

    expect(seen.columns.map(({ id, meta }) => [id, meta?.hideAt])).toEqual([
      ['user', undefined],
      ['roles', undefined],
      ['customers', 'md'],
      ['status', 'md'],
      ['actions', 'md'],
      ['open', 'md'],
    ]);
  });

  it('a colleague with none of their customers: "None of your customers" to a person limited to some, else "No customers"', async () => {
    const [{ node }] = USERS.users.edges;
    const { customers: stored } = node;
    node.customers = { all: false, items: [] };
    access.roles = 'on';
    answerTableFlag('on');
    await users();
    expect(container.textContent).toContain('No customers');

    customers.limit = 'limited';
    await users();
    expect(container.textContent).toContain('None of your customers');
    expect(container.textContent).not.toContain('No customers');
    customers.limit = 'every';
    node.customers = stored;
  });

  it('roles not answered: loading rows, nothing read', async () => {
    access.roles = 'loading';
    answerTableFlag('on');
    await users();

    expect(container.textContent).not.toContain('Maya Chen');
    expect(requests).toEqual([]);
  });

  it('reads its page again when a person changed (their access, a deletion), the rows staying', async () => {
    answerTableFlag('on');
    await users();
    const before = requests.length;

    act(() => markListChanged('users'));
    expect(container.textContent).toContain('Maya Chen');
    await settle();

    expect(requests).toHaveLength(before + 1);
  });
});

describe('InvitationsListTable', () => {
  it('flag off: card rows, nothing of the grid', async () => {
    answerTableFlag('off');
    await invitations();

    expect(container.textContent).toContain('new.hire@acme.io');
    // No grid table: the one row above the card rows holds the range, the pager and the auto-refresh picker (its
    // divider is the only grid-named mark, as on the users tab).
    expect(gridRoot(container)).toBeNull();
    expect(gridHeaderColumns(container)).toEqual([]);
    expect(gridMetaRow(container)).toBeNull();
    expect(container.querySelector('[data-table-meta]')?.textContent).toContain('1–1 of 1');
  });

  it('reads its page again when the list is marked changed (an invite, a revoke, a resend)', async () => {
    answerTableFlag('off');
    await invitations();
    const reads = () => requests.filter(name => name === 'invitationsListTableQuery').length;
    const before = reads();

    act(() => markListChanged('invitations'));
    await settle();

    expect(reads()).toBe(before + 1);
    expect(container.textContent).toContain('new.hire@acme.io');
  });

  it('flag on: the grid table, filling the page, with its gear and the row menu as an action column', async () => {
    answerTableFlag('on');
    await invitations();

    expect(gridRoot(container)).not.toBeNull();
    expect(gridHeaderColumns(container)).toEqual(['user', 'roles', 'status']);
    expect(container.textContent).toContain('new.hire@acme.io');
    expect(gridViewport(container)).toBeNull();
    expect(gridSettingsGear(container)).not.toBeNull();
    expect(gridActions()).toEqual([['actions', 56]]);
    expect(container.querySelector('button[aria-label="More actions"]')).not.toBeNull();
  });

  it('flag on, in a loading scope: the listing draws the grid there too', async () => {
    answerTableFlag('on');
    await render(
      <LoadingScope>
        <PagedInvitationsListTable {...LISTING_PROPS} />
      </LoadingScope>,
    );

    expect(gridRoot(container)).not.toBeNull();
    expect(gridViewport(container)).toBeNull();
    expect(container.textContent).not.toContain('new.hire@acme.io');
  });

  it('flag not answered: loading rows, no invitation drawn in either layout', async () => {
    answerTableFlag('loading');
    await invitations();

    expect(container.textContent).not.toContain('new.hire@acme.io');
    expect(hasGridMarkup(container)).toBe(false);
  });

  describe('Users and roles Manage (RBAC)', () => {
    /** Opens the row's menu: its rows, as each reads, with whether it is disabled. */
    function rowMenu(): Array<[string, boolean]> {
      const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="More actions"]');
      if (!trigger) throw new Error('no row menu');
      act(() => {
        trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
      });
      return Array.from(document.querySelectorAll('[role="menuitem"]')).map(item => [
        item.textContent ?? '',
        item.getAttribute('aria-disabled') === 'true',
      ]);
    }

    it('with it: Revoke acts', async () => {
      answerTableFlag('on');
      await invitations();

      expect(access.asked).toContain('USERS_AND_ROLES_MANAGE');
      expect(rowMenu()).toEqual([['Revoke', false]]);
    });

    it('without it: Revoke is disabled with the reason', async () => {
      access.manage = false;
      answerTableFlag('on');
      await invitations();

      expect(rowMenu()).toEqual([['RevokeNeeds Manage on Users and roles', true]]);
    });
  });

  it("keeps the card layout's columns: the row menu still hides below md", async () => {
    answerTableFlag('off');
    await invitations();

    expect(cardMeta()).toEqual([
      ['user', 'w-1/3 content-max-md:flex-[3] content-max-md:min-w-0', undefined, undefined],
      ['roles', 'w-1/3 content-max-md:flex-[2] content-max-md:min-w-0', undefined, undefined],
      ['status', 'w-1/3', 'md', undefined],
      ['actions', 'w-12 shrink-0 flex-none', 'md', 'right'],
    ]);
  });
});
