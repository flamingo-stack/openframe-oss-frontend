import { ArrowRightUpIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type AutoRefreshControlProps,
  Button,
  type ColumnDef,
  type ColumnFiltersState,
  DataTable,
  type DataTableSettings,
  type DataTableSortState,
  GRID_ACTION_COLUMN_SIZE,
  GRID_MIN_WIDTH,
  LoadingWhen,
  type NoDataProps,
  type OnChangeFn,
  type Row,
  resolveStatusTagProps,
  TicketStatusTag,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useMemo } from 'react';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable, type LiveTableRows, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { OpenRowButton } from '@/app/components/shared/open-row-button';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import type { TableLayout } from '@/app/hooks/use-table-layout';
import { useUserStatusMap } from '@/app/hooks/use-user-status-map';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { routes } from '@/lib/routes';
import { multiSelectFilterFn } from '@/lib/table-filters';
import { useRequesterColumn, withRequesterColumn } from '../requester/use-requester-column';
import type { Dialog } from '../types/dialog.types';
import {
  TicketAssigneeCell,
  TicketAssigneeGridCell,
  TicketSourceCell,
  TicketSourceGridCell,
  TicketTitleCell,
  TicketTitleGridCell,
  unreadLabel,
  unreadText,
} from './ticket-table-cells';
import { TICKET_COLUMNS } from './ticket-table-layout';

export interface StatusFilterOption {
  id: string;
  value: string;
  label: string;
}

// Legacy status filter options (ticket-statuses feature flag OFF).
const LEGACY_STATUS_FILTER_OPTIONS: StatusFilterOption[] = [
  { id: 'ACTIVE', value: 'ACTIVE', label: 'Active' },
  { id: 'TECH_REQUIRED', value: 'TECH_REQUIRED', label: 'Tech Required' },
  { id: 'ON_HOLD', value: 'ON_HOLD', label: 'On Hold' },
  { id: 'RESOLVED', value: 'RESOLVED', label: 'Resolved' },
];

interface TicketTableColumnsOptions {
  isArchived?: boolean;
  // Lifecycle status options (value = status id). Falls back to the legacy enum options when omitted.
  statusOptions?: StatusFilterOption[];
  /**
   * Assignee filter options (value = user id). When present (and not archived)
   * the ASSIGNEE column gets a header filter like STATUS — which also keeps its
   * header reachable on tablet, where the column body itself is `hideAt: 'lg'`.
   */
  assigneeOptions?: StatusFilterOption[];
  /**
   * Deleted-user probe from `useUserStatusMap` — the ticket payload only
   * carries a denormalized assignee snapshot (id + name), no status. When it
   * answers true for `assignedTo`, the assignee cell renders the deleted
   * treatment (red user-x avatar + red name).
   */
  isUserDeleted?: (id?: string | null) => boolean;
  /**
   * Renders the sort arrow on the TICKET header. Only a consumer that also
   * hands `DataTable.Header` an `onSortChange` (the /tickets list) sets it;
   * the device and customer tabs render these columns without one.
   */
  sortable?: boolean;
  /**
   * The ticket's unread client-chat messages, for the grid layout: there the count is the title cell's trailing mark
   * (in card rows it takes the open button's place, `getTicketOpenColumn`). Only the /tickets list passes it.
   */
  getUnreadCount?: (ticket: Dialog) => number | undefined;
}

/**
 * The ticket tables' data columns, shared by the /tickets list, the device and customer Tickets tabs and the
 * assignments panel. Each states what the grid layout reads beside the card layout's `meta.width`: a `size` (a
 * proposed width, to be confirmed by design), a `minSize` where the cell holds more than text, a one-line `gridCell`
 * and a `label` for the settings menu. The columns keep their `accessorKey`: the tabs pick and size them by it.
 */
export function getTicketTableColumns(options: TicketTableColumnsOptions = {}): ColumnDef<Dialog>[] {
  const {
    isArchived = false,
    statusOptions,
    assigneeOptions,
    isUserDeleted,
    sortable = false,
    getUnreadCount,
  } = options;

  const titleGrid = {
    label: 'Ticket',
    gridCell: ({ row }: { row: Row<Dialog> }) => (
      <TicketTitleGridCell ticket={row.original} getUnreadCount={getUnreadCount} />
    ),
  };
  const titleColumn: ColumnDef<Dialog> = {
    accessorKey: 'title',
    header: TICKET_COLUMNS.title.header,
    cell: ({ row }: { row: Row<Dialog> }) => <TicketTitleCell ticket={row.original} />,
    size: 420,
    // The flag is spliced into the layout entry rather than passed as `extra`:
    // `liveColumnMeta` lets the layout win on the shared fields, so an `extra`
    // `sortable` would be overwritten by the layout's (absent) one.
    meta: liveColumnMeta(sortable ? { ...TICKET_COLUMNS.title, sortable: true } : TICKET_COLUMNS.title, titleGrid),
  };

  const sourceColumn: ColumnDef<Dialog> = {
    accessorKey: 'source',
    header: TICKET_COLUMNS.source.header,
    cell: ({ row }: { row: Row<Dialog> }) => <TicketSourceCell ticket={row.original} />,
    enableSorting: false,
    size: 280,
    meta: liveColumnMeta(TICKET_COLUMNS.source, {
      label: 'Source',
      gridCell: ({ row }: { row: Row<Dialog> }) => <TicketSourceGridCell ticket={row.original} />,
    }),
  };

  const assigneeGrid = {
    label: 'Assignee',
    gridCell: ({ row }: { row: Row<Dialog> }) => (
      <TicketAssigneeGridCell ticket={row.original} isArchived={isArchived} isUserDeleted={isUserDeleted} />
    ),
  };
  const middleColumn: ColumnDef<Dialog> = {
    accessorKey: 'assignee',
    header: TICKET_COLUMNS.assignee.header,
    cell: ({ row }: { row: Row<Dialog> }) => (
      <TicketAssigneeCell ticket={row.original} isArchived={isArchived} isUserDeleted={isUserDeleted} />
    ),
    enableSorting: false,
    size: 280,
    minSize: GRID_MIN_WIDTH.media,
    meta: liveColumnMeta(TICKET_COLUMNS.assignee, assigneeGrid),
    // Filtering itself is server-side (`clientSideFiltering` is off — TanStack
    // only stores the state); the filterFn mirrors the STATUS column for shape.
    ...(!isArchived &&
      assigneeOptions && {
        filterFn: multiSelectFilterFn,
        meta: liveColumnMeta(TICKET_COLUMNS.assignee, {
          ...assigneeGrid,
          filter: { options: assigneeOptions },
        }),
      }),
  };

  const statusGrid = {
    label: 'Status',
    // The tag is one line already: the grid cell is the tag.
    gridCell: ({ row }: { row: Row<Dialog> }) => (
      <DataTable.Cell tag={<TicketStatusTag {...resolveStatusTagProps(row.original)} />} />
    ),
  };
  const statusColumn: ColumnDef<Dialog> = {
    accessorKey: 'status',
    header: TICKET_COLUMNS.status.header,
    cell: ({ row }: { row: Row<Dialog> }) => <TicketStatusTag {...resolveStatusTagProps(row.original)} />,
    size: 180,
    meta: liveColumnMeta(TICKET_COLUMNS.status, statusGrid),
    ...(!isArchived && {
      filterFn: multiSelectFilterFn,
      meta: liveColumnMeta(TICKET_COLUMNS.status, {
        ...statusGrid,
        filter: { options: statusOptions ?? LEGACY_STATUS_FILTER_OPTIONS },
      }),
    }),
  };

  return [titleColumn, sourceColumn, middleColumn, statusColumn];
}

export const ticketRowHref = (ticket: Dialog): string => routes.tickets.dialog(ticket.id);

/**
 * The trailing open-in-new-tab column. In card rows it is the outlined button (or the unread count in its place),
 * hidden below `md`. In the grid it is an action column: 56px, pinned right, never hidden and not in the settings
 * menu, holding the button alone (the count is the title cell's mark). Kept by hand rather than built with the lib's
 * `actionColumn()`, which sets no `hideAt` and would show the button in card rows that hide it.
 */
export function getTicketOpenColumn(getUnreadCount?: (ticket: Dialog) => number | undefined): ColumnDef<Dialog> {
  return {
    id: TICKET_COLUMNS.open.id,
    cell: ({ row }: { row: Row<Dialog> }) => <TicketOpenCell ticket={row.original} getUnreadCount={getUnreadCount} />,
    enableSorting: false,
    enableHiding: false,
    size: GRID_ACTION_COLUMN_SIZE,
    meta: liveColumnMeta(TICKET_COLUMNS.open, {
      gridKind: 'action',
      gridCell: ({ row }: { row: Row<Dialog> }) => (
        <OpenRowButton grid label="Open in new tab" onClick={openInNewTab(ticketRowHref(row.original))} />
      ),
    }),
  };
}

/**
 * The trailing slot: the unread-message count when there is one, otherwise the open action. While the row is read the
 * open button is static chrome: drawn real, and inert.
 */
function TicketOpenCell({
  ticket,
  getUnreadCount,
}: {
  ticket: Dialog;
  getUnreadCount?: (ticket: Dialog) => number | undefined;
}) {
  const loading = useLoadingScope();
  const unread = loading ? undefined : getUnreadCount?.(ticket);
  if (unread) {
    return (
      <span
        className="inline-flex h-12 min-w-12 items-center justify-center rounded-md bg-ods-accent px-[var(--spacing-system-xsf)] font-bold text-ods-text-on-accent text-h3"
        aria-label={unreadLabel(unread)}
      >
        {unreadText(unread)}
      </span>
    );
  }
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <Button
        onClick={loading ? undefined : openInNewTab(ticketRowHref(ticket))}
        variant="outline"
        size="icon"
        leftIcon={<ArrowRightUpIcon className="h-5 w-5" />}
        aria-label="Open in new tab"
        className="bg-ods-card"
        disabled={loading}
      />
    </div>
  );
}

const DEFAULT_EMPTY_STATE = oneLineEmptyState('No tickets found.');

type TicketTableBodyProps = TicketTableBodyOptions & LiveTableRows;

interface TicketTableBodyOptions {
  tickets: Dialog[];
  /** The first page is a client read that has not answered: the table draws its own loading state. */
  isLoading?: boolean;
  /** A new key is being read and the rows on screen are the previous key's: the table dims them. */
  isPending?: boolean;
  /** The empty state's copy (`NoData`): a title, and a description when the table has one. */
  emptyState?: NoDataProps;
  /** Pins the column header below the page's sticky toolbar; without it the header scrolls with the rows. */
  stickyHeaderOffset?: string;
  /**
   * A paged list's pager (`useTicketsQuery`'s `pager`): First · Previous · Next above the table, with the page's range
   * over `totalCount`. `null` while the first page is read. Omitted: a list read whole (no footer).
   */
  pager?: CursorPagerFooterProps | null;
  /** The auto-refresh picker in the row above the table (`useTicketsQuery`'s `refresh`). */
  refresh?: AutoRefreshControlProps | null;
  /** The server's count of every ticket the list's filter and search match (the range's "of N"). */
  totalCount?: number;
  /** What the range counts ("21–40 of 340 tickets"). */
  itemName?: string;
  isArchived?: boolean;
  actionsColumn?: ColumnDef<Dialog>;
  columnFilters?: ColumnFiltersState;
  onColumnFiltersChange?: OnChangeFn<ColumnFiltersState>;
  statusOptions?: StatusFilterOption[];
  assigneeOptions?: StatusFilterOption[];
  getUnreadCount?: (ticket: Dialog) => number | undefined;
  /**
   * Server-side sort indicator for the TICKET header. The header only renders
   * the direction; the consumer owns the click cycle and the query. Passing
   * `onSortChange` is what makes the header sortable at all.
   */
  sort?: DataTableSortState | null;
  onSortChange?: (columnId: string) => void;
  /**
   * The table's layout (`useGridTableProps`). `grid` draws the lib's grid table: one line in every cell, the open
   * action pinned right, the unread count at the end of the title. Default `cards`.
   */
  layout?: TableLayout;
  /** Grid only: `'fill'` makes the table the page's scroll area. */
  maxHeight?: number | string;
  /** Grid only: the settings gear, with the viewer's column layout kept under the table's own key. */
  settings?: DataTableSettings;
}

export function TicketTableBody(props: TicketTableBodyProps) {
  const {
    tickets,
    isLoading,
    isPending,
    emptyState = DEFAULT_EMPTY_STATE,
    stickyHeaderOffset,
    pager,
    refresh,
    totalCount,
    itemName,
    isArchived,
    actionsColumn,
    columnFilters,
    onColumnFiltersChange,
    statusOptions,
    assigneeOptions,
    getUnreadCount,
    sort,
    onSortChange,
    layout,
    maxHeight,
    settings,
  } = props;
  // A paged list draws its page size, a list read whole its typical count (`LiveTableRows`).
  const rows = props.skeletonRows === undefined ? { pageSize: props.pageSize } : { skeletonRows: props.skeletonRows };
  const { isUserDeleted } = useUserStatusMap(tickets.map(ticket => ticket.assignedTo));
  const sortable = !!onSortChange;
  // Client identity: the Requester column (null while the gate is off).
  const requesterColumn = useRequesterColumn(tickets);

  const columns = useMemo<ColumnDef<Dialog>[]>(() => {
    const base = withRequesterColumn(
      getTicketTableColumns({
        isArchived,
        statusOptions,
        assigneeOptions,
        isUserDeleted,
        sortable,
        getUnreadCount,
      }),
      requesterColumn,
    );
    const openColumn = getTicketOpenColumn(getUnreadCount);
    return actionsColumn ? [...base, actionsColumn, openColumn] : [...base, openColumn];
  }, [
    isArchived,
    actionsColumn,
    statusOptions,
    assigneeOptions,
    getUnreadCount,
    isUserDeleted,
    sortable,
    requesterColumn,
  ]);

  // While the first page is read the table holds one page of placeholder rows, drawn with the real cells.
  const loadingCount = props.skeletonRows ?? props.pageSize;
  const loadingRows = useMemo(
    () => (isLoading ? loadingPlaceholderRows<Dialog>(loadingCount) : null),
    [isLoading, loadingCount],
  );

  const table = useDataTable<Dialog>({
    data: loadingRows ?? tickets,
    columns,
    getRowId: row => String(row.id),
    enableSorting: false,
    state: columnFilters !== undefined ? { columnFilters } : undefined,
    onColumnFiltersChange,
  });

  return (
    <LoadingWhen loading={!!isLoading}>
      <LiveTable
        table={table}
        {...rows}
        isPending={isPending}
        stickyHeader={!!stickyHeaderOffset}
        stickyHeaderOffset={stickyHeaderOffset}
        sort={sort}
        onSortChange={onSortChange}
        emptyState={emptyState}
        rowHref={ticketRowHref}
        pager={pager}
        refresh={refresh}
        totalCount={totalCount}
        itemName={itemName}
        loadingCells={!!isLoading}
        layout={layout}
        maxHeight={maxHeight}
        settings={settings}
      />
    </LoadingWhen>
  );
}
