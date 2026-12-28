/**
 * The profiles list (`client-identity`, Figma "IAM" 1.1–1.7, 2.1, 11.1, 11.4): its columns in the grid and in the card
 * rows, Move to Users in the menu of a Left out row only, and what it shows with no rows. The Status filter in the
 * table's header is the only way to the deprovisioned and the left out, so a list that has some keeps its table.
 */

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { unmountAll } from '@/app/components/shared/live-table.fixtures';
import { stubTableBrowserApis } from '@/app/components/shared/table-grid-flag.fixtures';
import {
  gridColumnLines,
  gridColumns,
  gridLineParts,
  handBuiltStacks,
  mountInScope,
  setTableGridFlag,
} from '@/app/components/shared/table-layout-scope.fixtures';

const { commit, denied } = vi.hoisted(() => ({
  commit: vi.fn(),
  /** The permissions the role lacks (RBAC): none unless a test takes one away. */
  denied: new Set<string>(),
}));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  usePermissionRequirement: (permission: string) => ({ met: !denied.has(permission), reason: `Needs ${permission}` }),
}));
vi.mock('react-relay', () => ({ graphql: () => ({}), useMutation: () => [commit, false] }));

import type { ProfileListRow } from './profile-list-cells';
import { ProfileListRows } from './profile-list-rows';
import type { ProfileListQuery } from './profiles-filter';
import type { UserFilterOptions } from './use-user-filters';

stubTableBrowserApis();

const OLIVIA: ProfileListRow = {
  id: 'p-1',
  href: '/users/details?id=p-1',
  name: 'Olivia Grant',
  email: 'olivia@acme.test',
  phone: '+1 555 0100',
  customers: [
    { name: 'Acme Corp', claim: null },
    { name: 'Globex', claim: null },
  ],
  status: { label: 'Active' },
  statusTooltip: null,
  devices: ['NW-LT-0455', 'NW-LT-0455', 'NW-WS-040'],
  licenses: ['Microsoft 365 E3'],
};
/** A contact: no directory, so nothing but a name. */
const SAM: ProfileListRow = {
  id: 'p-2',
  href: '/users/details?id=p-2',
  name: 'Sam Okafor',
  email: null,
  phone: null,
  customers: [],
  status: { label: 'Contact' },
  statusTooltip: null,
  devices: [],
  licenses: [],
};
const PRINTER: ProfileListRow = {
  ...SAM,
  id: 'left-out:acc-9',
  href: '/users/details?id=acc-9',
  name: 'Printer room',
  status: { label: 'Left out', variant: 'grey' },
  statusTooltip: 'In Microsoft 365: Active',
  leftOutReason: 'No licence',
  leftOutAccount: { id: 'acc-9', system: 'MICROSOFT_365' },
};
const SCANNER: ProfileListRow = {
  ...PRINTER,
  id: 'left-out:acc-10',
  href: '/users/details?id=acc-10',
  name: 'Scanner',
  leftOutAccount: { id: 'acc-10', system: 'MICROSOFT_365' },
};

const LEFT_OUT: ProfileListQuery = { list: 'leftOut', filter: {} };
const SUSPENDED = { list: 'profiles', filter: { statuses: ['SUSPENDED'] } } as ProfileListQuery;
const DEPROVISIONED = { list: 'profiles', filter: { deprovisioned: true } } as ProfileListQuery;

interface ListOptions {
  rows?: ProfileListRow[];
  query?: ProfileListQuery | null;
  search?: string;
  organizationId?: string;
  statuses?: UserFilterOptions['statuses'];
  isFirstPage?: boolean;
  filtersOpen?: boolean;
}

function mountList({
  rows = [],
  query = null,
  search = '',
  organizationId,
  statuses = [],
  isFirstPage = true,
  filtersOpen = false,
}: ListOptions) {
  return mountInScope(
    <ProfileListRows
      organizationId={organizationId}
      query={query}
      page={{ rows, totalCount: rows.length, filterOptions: { customers: [], statuses, licenses: [] }, pager: null }}
      isFirstPage={isFirstPage}
      debouncedSearch={search}
      selections={{ customer: [], status: [], license: [] }}
      onSelectionsChange={() => {}}
      isPending={false}
      filtersWindow={{ open: filtersOpen, onClose: () => {} }}
    />,
  ).container;
}

const table = (container: HTMLElement) => container.querySelector('[data-grid-root]');
const menus = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLButtonElement>('[data-no-row-click] button[aria-label="More actions"]'),
];
const openMenu = (trigger: HTMLButtonElement | undefined) =>
  act(async () => {
    trigger?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' }));
  });
/** A closed menu gives the focus back on a timer, and a menu opened before that loses it and closes. */
const settle = () => act(async () => void (await new Promise(resolve => setTimeout(resolve, 10))));
const menuItem = () => document.querySelector<HTMLElement>('[role="menuitem"]');
/** The row's own controls, by name, in the order they are drawn. */
const rowActions = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-no-row-click] button, button[aria-label^="Open "]')].map(button =>
    button.getAttribute('aria-label'),
  );

beforeEach(() => {
  denied.clear();
  commit.mockReset();
  setTableGridFlag('on');
});
afterEach(() => {
  unmountAll();
  window.localStorage.clear();
  setTableGridFlag('loading');
});

describe('the columns in the grid', () => {
  it('are one line each, the address in a column of its own', () => {
    const container = mountList({ rows: [OLIVIA, SAM] });
    expect(gridColumns(container)).toEqual(['user', 'email', 'phone', 'customer', 'status', 'devices', 'license']);
    expect(handBuiltStacks(container)).toEqual([]);
    expect(gridColumnLines(container, 'user').map(([, second]) => second)).toEqual([null, null]);
    expect(gridColumnLines(container, 'email')).toEqual([
      ['olivia@acme.test', null],
      ['—', null],
    ]);
    expect(gridColumnLines(container, 'phone').map(([first]) => first)).toEqual(['+1 555 0100', '—']);
    expect(gridColumnLines(container, 'customer').map(([first]) => first)).toEqual(['Acme Corp+1', '—']);
    expect(gridColumnLines(container, 'devices').map(([first]) => first)).toEqual(['NW-LT-0455+2', '—']);
  });

  it("have no Customer on a customer's Users tab", () => {
    const container = mountList({ rows: [OLIVIA], organizationId: 'org-1' });
    expect(gridColumns(container)).toEqual(['user', 'email', 'phone', 'status', 'devices', 'license']);
  });

  it("show a left-out account's reason beside its tag", () => {
    const container = mountList({ rows: [PRINTER], query: LEFT_OUT });
    expect(gridLineParts(container, 'status', 'tag')).toEqual(['Left out']);
    expect(gridLineParts(container, 'status', 'secondary')).toEqual(['No licence']);
  });

  it.each([
    ['profiles', null],
    ['left-out', LEFT_OUT],
  ])('go back to the design by Reset to default in the gear (1.8): %s', async (storageKey, query) => {
    const openGear = (list: HTMLElement) =>
      openMenu(list.querySelector<HTMLButtonElement>('button[aria-label="Table settings"]') ?? undefined);
    const reset = () => document.querySelector<HTMLElement>('[data-settings-reset]');

    const untouched = mountList({ rows: [PRINTER], query });
    const designed = gridColumns(untouched);
    await openGear(untouched);
    expect(reset()?.textContent).toBe('Reset to default');
    expect(reset()?.getAttribute('aria-disabled')).toBe('true');
    unmountAll();

    window.localStorage.setItem(
      `ods-data-table:${storageKey}`,
      JSON.stringify({ version: 1, order: [], hidden: ['phone'], sizing: {} }),
    );
    const changed = mountList({ rows: [PRINTER], query });
    expect(gridColumns(changed)).toEqual(designed.filter(column => column !== 'phone'));
    await openGear(changed);
    await act(async () => reset()?.click());
    expect(gridColumns(changed)).toEqual(designed);
  });
});

describe('the card rows', () => {
  beforeEach(() => setTableGridFlag('off'));

  it('put the address under the name, and keep the reason under the status', () => {
    const container = mountList({ rows: [PRINTER, { ...SCANNER, email: 'scan@acme.test' }], query: LEFT_OUT });
    expect(table(container)).toBeNull();
    expect(container.textContent).not.toContain('Email');
    expect(container.textContent).toContain('scan@acme.test');
    expect(container.textContent?.match(/No licence/g)).toHaveLength(2);
    expect(menus(container)).toHaveLength(2);
  });
});

describe('Move to Users', () => {
  it.each(['on', 'off'] as const)(
    'is in the menu of a Left out row, before its open button; a person has the button alone (grid %s)',
    grid => {
      setTableGridFlag(grid);
      const leftOut = mountList({ rows: [PRINTER], query: LEFT_OUT });
      expect(rowActions(leftOut)).toEqual(['More actions', 'Open Printer room in new tab']);

      const people = mountList({ rows: [OLIVIA], query: DEPROVISIONED });
      expect(rowActions(people)).toEqual(['Open Olivia Grant in new tab']);
    },
  );

  it("leaves the row's open button to the account's own page", () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const container = mountList({ rows: [PRINTER], query: LEFT_OUT });
    act(() => container.querySelector<HTMLButtonElement>('[aria-label="Open Printer room in new tab"]')?.click());
    expect(open).toHaveBeenCalledWith('/users/details?id=acc-9', '_blank', expect.anything());
    expect(commit).not.toHaveBeenCalled();
    open.mockRestore();
  });

  it("sends the row's account, and only that row waits for the answer", async () => {
    const container = mountList({ rows: [PRINTER, SCANNER], query: LEFT_OUT });
    await openMenu(menus(container)[0]);
    expect(menuItem()?.textContent).toBe('Move to Users');
    await act(async () => menuItem()?.click());
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit.mock.calls[0]?.[0].variables).toEqual({ input: { directoryAccountId: 'acc-9' } });

    await settle();
    await openMenu(menus(container)[0]);
    expect(menuItem()?.getAttribute('aria-disabled')).toBe('true');
    await act(async () => {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await settle();
    await openMenu(menus(container)[1]);
    expect(menuItem()?.textContent).toBe('Move to Users');
    expect(menuItem()?.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('is disabled with the reason when the role lacks Manage on Cloud tenants', async () => {
    denied.add('CLOUD_TENANTS_MANAGE');
    const container = mountList({ rows: [PRINTER], query: LEFT_OUT });
    await openMenu(menus(container)[0]);
    expect(menuItem()?.getAttribute('aria-disabled')).toBe('true');
    expect(menuItem()?.textContent).toContain('Needs CLOUD_TENANTS_MANAGE');
    await act(async () => menuItem()?.click());
    expect(commit).not.toHaveBeenCalled();
  });
});

describe('with no rows', () => {
  const HIDDEN: UserFilterOptions['statuses'] = [
    { id: 'DEPROVISIONED', value: 'DEPROVISIONED', label: 'Deprovisioned', count: 2 },
    { id: 'LEFT_OUT', value: 'LEFT_OUT', label: 'Left out', count: 0 },
  ];
  const NONE_HIDDEN = HIDDEN.map(option => ({ ...option, count: 0 }));

  it.each([undefined, 'org-1'])('says how users get here, in place of the table (customer: %s)', organizationId => {
    const container = mountList({ organizationId, statuses: NONE_HIDDEN });
    expect(table(container)).toBeNull();
    expect(container.textContent).toContain('No users yet');
    expect(container.textContent).toContain(
      'Users appear here after a Microsoft 365 or Google Workspace sync. You can also add a contact.',
    );
    expect(container.querySelector('button')).toBeNull();
  });

  it('names a search that found no one, in place of the table', () => {
    const container = mountList({ search: 'zed' });
    expect(table(container)).toBeNull();
    expect(container.textContent).toContain('No users match “zed”');
    expect(container.textContent).toContain('Search by name, email or phone number.');
  });

  it('keeps the table, whose Status filter is the way to them, while people are deprovisioned or left out', () => {
    const nobody = mountList({ statuses: HIDDEN });
    expect(table(nobody)).not.toBeNull();
    expect(nobody.textContent).toContain('No users yet');

    const missed = mountList({ statuses: HIDDEN, search: 'zed' });
    expect(table(missed)).not.toBeNull();
    expect(missed.textContent).toContain('No users match “zed”');
  });

  it('keeps the table under a filter, so it can be cleared', () => {
    const container = mountList({ query: SUSPENDED });
    expect(table(container)).not.toBeNull();
    expect(container.textContent).toContain('No users match the selected filters.');
  });

  it('keeps the table on a later page: its cursor is about to be dropped', () => {
    expect(table(mountList({ isFirstPage: false }))).not.toBeNull();
  });

  it("opens the phone's filter window over the empty state too", () => {
    mountList({ filtersOpen: true });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
