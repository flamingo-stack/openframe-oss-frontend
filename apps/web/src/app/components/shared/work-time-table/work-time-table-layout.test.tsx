/**
 * The work time table in its two layouts, in each of its three hosts' column sets: the Worktime page (employee and
 * customer), a customer's Worktime tab (employee) and an employee's page (customer).
 *
 * Card rows (the app's table flag off) are locked as markup: those snapshots were recorded BEFORE the table learned
 * the grid layout, and that change left them untouched. Update one only for a change that means to alter the card
 * rows. The pager did: it sits in the row above the table, the page's range on its left (in place of the count) and
 * the auto-refresh picker after it; no footer under the rows.
 *
 * The grid (the flag on): the lib's grid table at its natural height (the stat cards and the filters sit above it),
 * with the gear of its saved column settings, delete and edit as two action columns, and in every cell its text, with
 * the cell's detail (an email, the day, the notes) on a second line under it when it has one.
 *
 * The table is mounted through its own reader: the query answers from `ANSWER` below, as the first page of the
 * pager in the row above the table (the URL is empty here).
 */

import { LoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { act } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mount, unmountAll } from '../live-table.fixtures';
import {
  fixedViewport,
  gridBodyText,
  gridColumnLines,
  gridColumns,
  gridRoot,
  handBuiltStacks,
  loadingHeaderCells,
  metaRow,
  saveHiddenColumn,
  settingsGear,
  setTableGridFlag,
  stubTableBrowserApis,
} from '../table-grid-flag.fixtures';
import { WorkTimeTable } from './work-time-table';

// A day is printed in the viewer's zone: the snapshots are the same on every machine.
vi.hoisted(() => {
  process.env.TZ = 'UTC';
});

/**
 * What the table's query answers: one stable record (the reader keeps its identity). The first entry is full; the
 * second has no ticket, notes, customer or email, and its employee was deleted.
 */
const ANSWER = {
  employeeTimeStats: {
    todayTotalSeconds: 5400,
    todayEntryCount: 2,
    periodTotalSeconds: 86400,
    periodEntryCount: 14,
    averagePerDaySeconds: 12342,
  },
  employeeTimeEntries: {
    filteredCount: 2,
    pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null },
    edges: [
      {
        node: {
          id: 'te-1',
          durationSeconds: 5400,
          startedAt: '2026-01-15T12:00:00Z',
          ticketId: 't-1',
          ticketNumber: 3891,
          ticketTitle: 'Printer on the second floor prints blank pages',
          notes: 'Replaced the toner and ran the cleaning cycle twice',
          user: {
            id: 'VXNlcjp1c2VyLTE=',
            firstName: 'Maya',
            lastName: 'Chen',
            email: 'maya@msp.test',
            status: 'ACTIVE',
            image: null,
          },
          organization: {
            organizationId: 'org-1',
            name: 'Acme Corp',
            contactInformation: { contacts: [{ email: 'it@acme.test' }] },
            image: null,
          },
        },
      },
      {
        node: {
          id: 'te-2',
          durationSeconds: 900,
          startedAt: '2026-01-14T12:00:00Z',
          ticketId: null,
          ticketNumber: null,
          ticketTitle: null,
          notes: null,
          user: {
            id: 'VXNlcjp1c2VyLTI=',
            firstName: 'Sam',
            lastName: 'Reed',
            email: 'sam@msp.test',
            status: 'DELETED',
            image: null,
          },
          organization: null,
        },
      },
    ],
  },
};

// The query answers `ANSWER`; nothing refetches here (no subscription guard is mounted, so the auto-refresh waits).
vi.mock('react-relay', () => ({
  graphql: () => ({}),
  useLazyLoadQuery: () => ANSWER,
  useRelayEnvironment: () => ({}),
  useMutation: () => [() => {}, false],
  fetchQuery: () => ({ subscribe: () => {} }),
  commitMutation: () => {},
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/worktime',
  useSearchParams: () => new URLSearchParams(),
}));
// The header filters' option lists and the entry modal read their own data.
vi.mock('@/app/(app)/tickets/hooks/use-assignee-options', () => ({
  ASSIGNEE_FILTER_PAGE_SIZE: 100,
  useAssigneeOptions: () => ({ options: [{ value: 'user-1', label: 'Maya Chen' }] }),
}));
vi.mock('@/app/(app)/tickets/hooks/use-ticket-options', () => ({
  useOrganizationOptions: () => ({ options: [{ value: 'org-1', label: 'Acme Corp' }] }),
}));
vi.mock('@/app/components/manual-entry-modal', () => ({ ManualEntryModal: () => null }));
// Who may change which entry (RBAC, CU-17tkuw6b73x): everyone's, as for the Owner, unless a test narrows it; the rule
// itself is tested with the hook.
const entryAccess = vi.hoisted(() => ({ ownerOnly: null as string | null }));
vi.mock('@/app/hooks/use-permission-gate', () => ({
  useTimeEntryAccess: () => ({ forEveryone: entryAccess.ownerOnly == null }),
}));
vi.mock('./use-time-entry-requirements', () => ({
  useTimeEntryRequirements: () => ({
    own: undefined,
    entryOf: (userId: string | null | undefined) =>
      entryAccess.ownerOnly == null || userId === entryAccess.ownerOnly
        ? undefined
        : { met: false, reason: 'Only the Owner and Admins can use this' },
  }),
}));

const worktimePage = () => <WorkTimeTable showEmployee showCustomer />;
const customerTab = () => <WorkTimeTable showEmployee organizationGlobalId="T3JnYW5pemF0aW9uOm9yZy0x" />;
const employeePage = () => <WorkTimeTable showCustomer employeeId="user-1" />;

beforeAll(stubTableBrowserApis);
afterEach(() => {
  unmountAll();
  window.localStorage.clear();
  setTableGridFlag('loading');
  entryAccess.ownerOnly = null;
});

describe('work time table, card rows (the flag off)', () => {
  it('the Worktime page: employee and customer', () => {
    setTableGridFlag('off');
    const { container } = mount(worktimePage());
    // No grid table: the one row above the card rows is the auto-refresh picker's, with the count beside it.
    expect(gridRoot(container)).toBeNull();
    expect(gridColumns(container)).toEqual([]);
    expect(container).toMatchSnapshot();
  });

  it('a customer’s tab: no customer column', () => {
    setTableGridFlag('off');
    const { container } = mount(customerTab());
    expect(container).toMatchSnapshot();
  });

  it('an employee’s page: no employee column', () => {
    setTableGridFlag('off');
    const { container } = mount(employeePage());
    expect(container).toMatchSnapshot();
  });

  it('loading', () => {
    setTableGridFlag('off');
    const { container } = mount(<LoadingScope>{worktimePage()}</LoadingScope>);
    expect(container).toMatchSnapshot();
  });
});

/** The buttons of one entry action in a grid table's rows. */
const actionButtons = (scope: ParentNode, label: string) =>
  scope.querySelectorAll(`[data-grid-body] button[aria-label="${label}"]`);

describe('work time table, the grid (the flag on)', () => {
  it('the Worktime page: each detail on a second line under its text, delete and edit in every row, the page scrolls', () => {
    setTableGridFlag('on');
    const { container } = mount(worktimePage());

    expect(gridRoot(container)).not.toBeNull();
    expect(gridColumns(container)).toEqual(['employee', 'time', 'customer', 'ticketNotes']);
    expect(settingsGear(container)).not.toBeNull();
    // The stat cards and the filters sit above the table: it keeps its natural height.
    expect(fixedViewport(container)).toBeNull();
    // A cell with a detail draws it under its text; a cell without one keeps one line.
    expect(gridColumnLines(container, 'employee')).toEqual([
      ['Maya Chen', 'maya@msp.test'],
      ['Sam Reed', 'sam@msp.test'],
    ]);
    expect(gridColumnLines(container, 'time')).toEqual([
      ['01:30:00', '1/15/26'],
      ['00:15:00', '1/14/26'],
    ]);
    expect(gridColumnLines(container, 'customer')).toEqual([
      ['Acme Corp', 'it@acme.test'],
      ['–', null],
    ]);
    expect(gridColumnLines(container, 'ticketNotes')).toEqual([
      ['3891 – Printer on the second floor prints blank pages', 'Replaced the toner and ran the cleaning cycle twice'],
      ['–', null],
    ]);
    expect(handBuiltStacks(container)).toEqual([]);
    expect(metaRow(container)?.textContent).toContain('2');

    const body = gridBodyText(container);
    expect(body).toContain('Maya Chen');
    expect(body).toContain('maya@msp.test');
    expect(body).toContain('01:30:00');
    expect(body).toContain('Acme Corp');
    expect(body).toContain('it@acme.test');
    expect(body).toContain('3891 – Printer on the second floor prints blank pages');
    expect(body).toContain('Replaced the toner and ran the cleaning cycle twice');
    // Each action is a column of its own.
    expect(actionButtons(container, 'Delete Entry')).toHaveLength(2);
    expect(actionButtons(container, 'Edit Entry')).toHaveLength(2);
    // The stat cards stay above the table.
    expect(container.textContent).toContain('TODAY TOTAL');
  });

  it('draws the actions of a row the person may not change disabled, with the reason: another employee’s, for a role outside the Owner and Admins', () => {
    setTableGridFlag('on');
    entryAccess.ownerOnly = 'user-1';
    const { container } = mount(worktimePage());

    expect(gridColumnLines(container, 'employee')).toEqual([
      ['Maya Chen', 'maya@msp.test'],
      ['Sam Reed', 'sam@msp.test'],
    ]);
    // Maya's entry (user-1) keeps both for real; Sam's draws both, disabled, each in the box that carries the reason.
    const disabled = (label: string) =>
      Array.from(actionButtons(container, label), button => (button as HTMLButtonElement).disabled);
    expect(disabled('Delete Entry')).toEqual([false, true]);
    expect(disabled('Edit Entry')).toEqual([false, true]);
    expect(container.querySelectorAll('[data-grid-body] span[tabindex="0"] > button')).toHaveLength(2);
  });

  it('draws the actions of a card row the person may not change disabled, not left out', () => {
    setTableGridFlag('off');
    entryAccess.ownerOnly = 'user-1';
    const { container } = mount(worktimePage());

    const disabled = (label: string) =>
      Array.from(container.querySelectorAll<HTMLButtonElement>(`button[aria-label="${label}"]`), b => b.disabled);
    expect(disabled('Delete Entry')).toEqual([false, true]);
    expect(disabled('Edit Entry')).toEqual([false, true]);
  });

  it('draws only the host’s columns: a customer’s tab, an employee’s page', () => {
    setTableGridFlag('on');
    expect(gridColumns(mount(customerTab()).container)).toEqual(['employee', 'time', 'ticketNotes']);
    expect(gridColumns(mount(employeePage()).container)).toEqual(['time', 'customer', 'ticketNotes']);
  });

  it('keeps a column layout per host: each draws another column set', () => {
    setTableGridFlag('on');
    saveHiddenColumn('work-time', 'ticketNotes');
    expect(gridColumns(mount(worktimePage()).container)).toEqual(['employee', 'time', 'customer']);
    expect(gridColumns(mount(customerTab()).container)).toEqual(['employee', 'time', 'ticketNotes']);
    expect(gridColumns(mount(employeePage()).container)).toEqual(['time', 'customer', 'ticketNotes']);

    unmountAll();
    window.localStorage.clear();
    saveHiddenColumn('work-time-customer', 'time');
    saveHiddenColumn('work-time-employee', 'customer');
    expect(gridColumns(mount(customerTab()).container)).toEqual(['employee', 'ticketNotes']);
    expect(gridColumns(mount(employeePage()).container)).toEqual(['time', 'ticketNotes']);
    expect(gridColumns(mount(worktimePage()).container)).toEqual(['employee', 'time', 'customer', 'ticketNotes']);
  });

  it('names no column while the entries are read', () => {
    setTableGridFlag('on');
    const { container } = mount(<LoadingScope>{worktimePage()}</LoadingScope>);
    expect(gridRoot(container)).not.toBeNull();
    expect(gridColumns(container)).toEqual([]);
    expect(loadingHeaderCells(container).length).toBeGreaterThan(0);
  });

  it('draws its loading state while the flag is read, then the grid: never card rows first', () => {
    setTableGridFlag('loading');
    const { container } = mount(worktimePage());
    expect(gridRoot(container)).toBeNull();
    expect(container.textContent).not.toContain('Maya Chen');

    act(() => setTableGridFlag('on'));
    expect(gridRoot(container)).not.toBeNull();
    expect(gridBodyText(container)).toContain('Maya Chen');
  });
});
