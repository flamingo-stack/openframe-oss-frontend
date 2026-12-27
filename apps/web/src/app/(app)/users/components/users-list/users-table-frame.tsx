'use client';

import {
  type AutoRefreshControlProps,
  type ColumnDef,
  FilterModal,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { type EmptyStateProps, NO_ITEMS } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import type { TableGridProps } from '@/app/components/shared/table-layout-scope';
import type { PagedListPosition } from '@/app/hooks/use-paged-table';
import { multiColumnFilter } from '../../../software/components/shared/column-filters';
import type { UserFilterOptions } from './use-user-filters';
import { USERS_PAGE_SIZE } from './users-columns';
import type { UserSelections } from './users-filter';
import { filterGroups } from './users-table-columns';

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
  /** The phone's filter window: whether it is open (its button sits in the view's toolbar), and how it closes. */
  filtersWindow: { open: boolean; onClose: () => void };
  /** The list's position in the URL, under the view's prefix (`users` in a customer's tab, none on `/users`). */
  position: PagedListPosition;
}

/** One page as its reader read it. */
export interface UsersRowsPage<Row> {
  rows: readonly Row[];
  /** The server's total for the search and the funnels, not the rows on the page. */
  totalCount: number;
  filterOptions: UserFilterOptions;
  /** The First · Prev · Next pager (`usePagedTable`); `null` while the page is read. */
  pager: CursorPagerFooterProps | null;
  /** The auto-refresh picker above the table (`usePagedTable`). */
  refresh?: AutoRefreshControlProps;
}

const UNREAD_FILTER_OPTIONS: UserFilterOptions = { customers: [], statuses: [], licenses: [] };

/** The page a loading scope draws: placeholder rows, no funnel options, and the pager waiting. */
export function unreadPage(controls: Pick<UsersRowsPage<never>, 'pager' | 'refresh'>): UsersRowsPage<never> {
  return { rows: NO_ITEMS, totalCount: 0, filterOptions: UNREAD_FILTER_OPTIONS, ...controls };
}

interface UsersTableRow {
  id: string;
  href?: string | null;
}

const getRowId = (row: UsersTableRow) => row.id;
const rowHref = (row: UsersTableRow) => row.href ?? null;

interface UsersTableProps<Row extends UsersTableRow> extends Pick<
  UsersTableFrameProps,
  'selections' | 'onSelectionsChange' | 'isPending'
> {
  /** The layout the page asked for, with the viewer's saved columns: one key per column set (`useTableGrid`). */
  tableGrid: TableGridProps;
  columns: ColumnDef<Row>[];
  page: UsersRowsPage<Row>;
  /** What the body says when the page has no rows. */
  emptyState: EmptyStateProps;
}

/** The table itself, from the page it is handed: no query, so it also draws in a loading scope. */
export function UsersTable<Row extends UsersTableRow>({
  tableGrid,
  columns,
  page: { rows, totalCount, pager, refresh },
  selections,
  onSelectionsChange,
  isPending,
  emptyState,
}: UsersTableProps<Row>) {
  const loading = useLoadingScope();
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(selections, onSelectionsChange);
  const placeholderRows = useMemo(() => (loading ? loadingPlaceholderRows<Row>(USERS_PAGE_SIZE) : null), [loading]);

  const table = useDataTable<Row>({
    data: placeholderRows ?? (rows as Row[]),
    columns,
    getRowId,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={USERS_PAGE_SIZE}
      loadingCells={loading}
      itemName="result"
      totalCount={totalCount}
      isPending={isPending}
      emptyState={emptyState}
      rowHref={rowHref}
      pager={pager}
      refresh={refresh}
    />
  );
}

interface UsersFilterModalProps extends Pick<
  UsersTableFrameProps,
  'organizationId' | 'selections' | 'onSelectionsChange' | 'filtersWindow'
> {
  filterOptions: UserFilterOptions;
}

/** The phone's filter window, over the table or over what stands in its place. */
export function UsersFilterModal({
  organizationId,
  filterOptions,
  selections,
  onSelectionsChange,
  filtersWindow,
}: UsersFilterModalProps) {
  return (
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
  );
}
