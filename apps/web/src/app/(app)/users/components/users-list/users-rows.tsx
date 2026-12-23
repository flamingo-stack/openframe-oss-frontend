'use client';

import { UsersIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type AutoRefreshControlProps,
  Button,
  FilterModal,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect, useMemo } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { EmptyState, NO_ITEMS, oneLineEmptyState } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import type { PagedListPosition } from '@/app/hooks/use-paged-table';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { multiColumnFilter } from '../../../software/components/shared/column-filters';
import { ADD_CONTACT_TITLE } from './add-contact-form';
import { useMarkAccountAsPerson } from './use-mark-account-as-person';
import type { UserFilterOptions } from './use-user-filters';
import type { UserRow } from './user-row-cells';
import { USERS_PAGE_SIZE } from './users-columns';
import type { UserSelections } from './users-filter';
import { buildColumns, filterGroups, type LeftOutAction } from './users-table-columns';

/** What the Users view hands a users table, whichever list it reads (Tenant Management's or the profiles list). */
export interface UsersTableFrameProps {
  /** The customer whose users these are (its Users tab); absent on the global Users page. */
  organizationId?: string;
  /** Deferred — the URL's search (never the box's: the write that carries a new search drops the cursor). */
  debouncedSearch: string;
  /** Live funnel selection — what the headers draw as ticked, so a tick lands instantly. */
  selections: UserSelections;
  onSelectionsChange: (next: UserSelections) => void;
  /** A refetch is in flight and the rows on screen are the previous result. */
  isPending: boolean;
  /** No user at all (not a search or funnel miss) — the view drops its toolbar. */
  onEmptyChange: (isEmpty: boolean) => void;
  stickyHeaderOffset: string;
  /** The phone's filter window: whether it is open (its button sits in the view's toolbar), and how it closes. */
  filtersWindow: { open: boolean; onClose: () => void };
  /** The list's position in the URL, under the view's prefix (`users` in a customer's tab, none on `/users`). */
  position: PagedListPosition;
  /** Opens Add Contact (the profiles list): the empty state's button. */
  onAddContact?: () => void;
}

/** Which list the rows are of: the columns and saved layout they draw, and whether the funnels narrow it. */
export interface UsersRowsList {
  organizationId: string | undefined;
  /** The profiles list (`client-identity`): the Phone column and its own saved layout. */
  profiles: boolean;
  /** A funnel narrows the list (its filter is sent): a miss keeps the table instead of the page's empty state. */
  filtered: boolean;
  /** The profiles list's Left out accounts: This is a person on each row, and a saved layout of their own. */
  leftOut?: boolean;
}

/** One page as its reader read it. */
export interface UsersRowsPage {
  rows: readonly UserRow[];
  /** The server's total for the search and the funnels, not the rows on the page. */
  totalCount: number;
  filterOptions: UserFilterOptions;
  /** The First · Prev · Next pager (`usePagedTable`); `null` while the page is read. */
  pager: CursorPagerFooterProps | null;
  /** The auto-refresh picker above the table (`usePagedTable`). */
  refresh?: AutoRefreshControlProps;
}

export interface UsersRowsProps extends Omit<UsersTableFrameProps, 'organizationId' | 'position'> {
  list: UsersRowsList;
  page: UsersRowsPage;
}

const UNREAD_FILTER_OPTIONS: UserFilterOptions = { customers: [], statuses: [], licenses: [] };

/** The page a loading scope draws: placeholder rows, no funnel options, and the pager waiting. */
export function unreadPage(controls: Pick<UsersRowsPage, 'pager' | 'refresh'>): UsersRowsPage {
  return { rows: NO_ITEMS, totalCount: 0, filterOptions: UNREAD_FILTER_OPTIONS, ...controls };
}

const getRowId = (row: UserRow) => row.id;
const EMPTY_STATE_BUTTON_WIDTH = 'w-full content-md:w-auto';
const rowHref = (row: UserRow) => row.href ?? null;

/**
 * The viewer's saved column layout, one per column set: the global list and a customer's tab draw different columns,
 * and the profiles list adds Phone to each.
 */
function settingsKey(customerScoped: boolean, profiles: boolean, leftOut: boolean): string {
  if (profiles && leftOut) return customerScoped ? 'customer-left-out' : 'left-out';
  if (profiles) return customerScoped ? 'customer-profiles' : 'profiles';
  return customerScoped ? 'customer-users' : 'directory-users';
}

/** The table itself, from the rows it is handed: no query, so it also draws in a loading scope. */
export function UsersRows({
  list: { organizationId, profiles, filtered, leftOut = false },
  page: { rows, totalCount, filterOptions, pager, refresh },
  debouncedSearch,
  selections,
  onSelectionsChange,
  isPending,
  onEmptyChange,
  stickyHeaderOffset,
  filtersWindow,
  onAddContact,
}: UsersRowsProps) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid(settingsKey(!!organizationId, profiles, leftOut));
  const { markAsPerson, markingIds } = useMarkAccountAsPerson();
  // Add Contact and This is a person write a person, a Cloud tenants record (RBAC): drawn disabled without its Manage.
  const manage = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const leftOutAction: LeftOutAction | null = leftOut
    ? {
        markingIds,
        requires: manage,
        onMark: row => {
          if (row.directoryAccountId) {
            markAsPerson({ directoryAccountId: row.directoryAccountId, name: row.name ?? row.email ?? 'The account' });
          }
        },
      }
    : null;
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(selections, onSelectionsChange);
  const placeholderRows = useMemo(() => (loading ? loadingPlaceholderRows<UserRow>(USERS_PAGE_SIZE) : null), [loading]);

  const table = useDataTable<UserRow>({
    data: placeholderRows ?? (rows as UserRow[]),
    columns: buildColumns(filterOptions, !!organizationId, profiles, leftOutAction),
    getRowId,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  // A search or a funnel that finds nothing keeps the table; no user at all gets the page's empty state. An empty LATER
  // page (a cursor about to be dropped) keeps the table and its pager.
  const isFirstPage = pager?.isFirstPage ?? true;
  const showEmptyState = !loading && !debouncedSearch && !filtered && !isPending && isFirstPage && rows.length === 0;

  useEffect(() => {
    onEmptyChange(showEmptyState);
  }, [showEmptyState, onEmptyChange]);

  if (showEmptyState) {
    return (
      <EmptyState
        icon={<UsersIcon />}
        title="No users yet"
        description={
          organizationId
            ? // Figma 733:98943's empty frame.
              'This customer’s users will appear here.'
            : 'Users of your connected Microsoft 365 and Google Workspace tenants will be listed here.'
        }
        button={
          onAddContact && (
            // The empty state's own footer button (`NoData`), drawn here to carry the reason; full width on a phone.
            <RequirementTooltip requires={manage} className={EMPTY_STATE_BUTTON_WIDTH}>
              <Button
                variant="outline"
                className={EMPTY_STATE_BUTTON_WIDTH}
                disabled={isUnmet(manage)}
                onClick={onAddContact}
              >
                {ADD_CONTACT_TITLE}
              </Button>
            </RequirementTooltip>
          )
        }
      />
    );
  }

  return (
    <>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={USERS_PAGE_SIZE}
        loadingCells={loading}
        stickyHeaderOffset={stickyHeaderOffset}
        itemName="result"
        totalCount={totalCount}
        isPending={isPending}
        emptyState={oneLineEmptyState(
          debouncedSearch
            ? `No users found matching "${debouncedSearch}". Try adjusting your search.`
            : 'No users match the selected filters. Try adjusting your filters.',
        )}
        rowHref={rowHref}
        pager={pager}
        refresh={refresh}
      />
      <FilterModal
        isOpen={filtersWindow.open}
        onClose={filtersWindow.onClose}
        filterGroups={filterGroups(filterOptions, !!organizationId)}
        currentFilters={{ ...selections }}
        onFilterChange={filters =>
          onSelectionsChange({
            customer: filters.customer ?? [],
            status: filters.status ?? [],
            license: filters.license ?? [],
          })
        }
      />
    </>
  );
}
