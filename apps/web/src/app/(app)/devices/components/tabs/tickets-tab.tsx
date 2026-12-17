'use client';

import { TagIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  type DataTableSettings,
  LoadingWhen,
  PageError,
  SearchInput,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo } from 'react';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import type { TableLayout } from '@/app/hooks/use-table-layout';
import { useUserStatusMap } from '@/app/hooks/use-user-status-map';
import {
  getTicketOpenColumn,
  getTicketTableColumns,
  ticketRowHref,
} from '../../../tickets/components/ticket-table-columns';
import { DEVICE_TICKET_COLUMNS } from '../../../tickets/components/ticket-table-layout';
import { TICKETS_PAGE_SIZE, useTicketsQuery } from '../../../tickets/hooks/use-tickets-query';
import { useTicketsTabParams } from '../../../tickets/hooks/use-tickets-tab-params';
import { useRequesterColumn, withRequesterColumn } from '../../../tickets/requester/use-requester-column';
import type { Dialog } from '../../../tickets/types/dialog.types';
import type { Device } from '../../types/device.types';
import { TabEmptyState } from './tab-empty-state';

/**
 * The grid table's settings: the gear's menu of columns, with the viewer's layout (hidden columns, their order, resized
 * widths) kept in the browser under this table's own key (the Tickets page's table has another).
 */
const DEVICE_TICKETS_TABLE_SETTINGS: DataTableSettings = { storageKey: 'device-tickets' };

interface TicketsTabProps {
  device: Device | null;
  /**
   * The table's layout. `grid` draws the lib's grid table (48px one-line rows, the ticket column pinned, the open
   * action pinned right, the gear menu), at the tab's natural height: the page scrolls. The columns' grid form (sizes,
   * one-line cells, the open action column) is the shared ticket columns' own. Default `cards`.
   */
  tableLayout?: TableLayout;
}

export function TicketsTab({ device, tableLayout = 'cards' }: TicketsTabProps) {
  // The device has not answered (the page's loading scope), or the first page has not.
  const scoped = useLoadingScope();
  // The search and the page live in the URL under the tab's prefix (`ticketsSearch`, `ticketsCursor`, …).
  const { search, setSearch, querySearch, pager, prefix } = useTicketsTabParams();
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();

  // Scoped on the server by machine id (`TicketFilterInput.deviceIds`, the id the detail route
  // carries and the one `Ticket.deviceId` stores). A ticket whose device was unlinked is not the
  // device's any more, so the old owner-machine fallback is gone with the client-side matcher.
  const machineId = device?.machineId;
  // No sort: the list keeps the board order (`order ASC`), the order its cursors are issued under.
  const {
    dialogs: tickets,
    filteredCount,
    isLoading,
    isPending,
    error,
    refetch,
    pager: pagerFooter,
    refresh,
  } = useTicketsQuery({
    archived: false,
    search: querySearch,
    deviceIds: machineId ? [machineId] : [],
    enabled: Boolean(machineId),
    pager,
    prefix,
  });

  // Reuse the shared ticket columns, but drop the device/source column — it's redundant on a
  // device-scoped list — and keep the trailing open-in-new-tab action.
  // With SOURCE dropped the shared flex widths drift, so ASSIGNEE/STATUS are pinned to fixed
  // widths. Those widths live in `DEVICE_TICKET_COLUMNS`, the one declaration of this table's
  // layout.
  const { isUserDeleted } = useUserStatusMap(tickets.map(ticket => ticket.assignedTo));

  // Client identity: the Requester column (null while the gate is off).
  const requesterColumn = useRequesterColumn(tickets);
  const columns = useMemo<ColumnDef<Dialog>[]>(() => {
    const widthById = new Map(DEVICE_TICKET_COLUMNS.map(column => [column.id, column.width]));
    const base = getTicketTableColumns({ isArchived: false, isUserDeleted })
      .filter(column => (column as { accessorKey?: string }).accessorKey !== 'source')
      .map(column => {
        const key = (column as { accessorKey?: string }).accessorKey;
        const width = key ? widthById.get(key) : undefined;
        if (key === 'status' && column.meta?.filter) {
          // STATUS is the last data column here: anchor its filter dropdown to
          // the header's right edge so it doesn't overflow past the table.
          return {
            ...column,
            meta: {
              ...column.meta,
              ...(width && { width }),
              filter: { ...column.meta.filter, placement: 'bottom-end' as const },
            },
          };
        }
        return width ? { ...column, meta: { ...column.meta, width } } : column;
      });
    return [...withRequesterColumn(base, requesterColumn), getTicketOpenColumn()];
  }, [isUserDeleted, requesterColumn]);

  const loading = scoped || isLoading;
  // While the device or the first page is read the table holds one page of placeholder rows, drawn with the real
  // cells (each cell draws its own loading form).
  const loadingRows = useMemo(() => (loading ? loadingPlaceholderRows<Dialog>(TICKETS_PAGE_SIZE) : null), [loading]);

  const table = useDataTable<Dialog>({
    data: loadingRows ?? tickets,
    columns,
    getRowId: (row: Dialog) => String(row.id),
    enableSorting: false,
  });

  if (!loading && error) {
    // Retry reads the same page: a failed read (offline, a 5xx) keeps the cursor.
    return <PageError message={error} onRetry={() => void refetch()} />;
  }

  // Empty table → show only the centered empty state: hide the column header always, and
  // hide the search too (unless a search is active or still loading).
  const hasSearch = querySearch.trim().length > 0;
  const isEmpty = tickets.length === 0;
  // An empty later page (its cursor is being dropped) keeps the table and its pager.
  const showChrome = loading || !isEmpty || hasSearch || !pager.isFirstPage;

  // Genuinely no tickets (no data before any search manipulation) → the plain
  // design empty state: icon + title + description only — the rich
  // onboarding version stays on the Tickets page. A search with zero matches
  // keeps the table chrome and its compact empty state below. Only an answered
  // empty FIRST page: an empty later page is a cursor the server ran past, and
  // the pager drops it.
  if (!loading && isEmpty && !isPending && pager.isFirstPage && !hasSearch) {
    return (
      <TabEmptyState
        icon={<TagIcon />}
        title="Ticket history empty"
        description="Conversations will appear here when available"
      />
    );
  }

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]" style={containerStyle}>
      {showChrome && (
        <div
          ref={toolbarRef}
          className="sticky top-0 z-20 -my-[var(--spacing-system-l)] bg-ods-bg py-[var(--spacing-system-l)]"
        >
          <SearchInput value={search} onChange={setSearch} placeholder="Search for Tickets" showDropdown={false} />
        </div>
      )}

      {/* The first page is a client read: the table draws its own loading state in this scope. */}
      <LoadingWhen loading={loading}>
        <LiveTable
          table={table}
          pageSize={TICKETS_PAGE_SIZE}
          isPending={isPending}
          stickyHeaderOffset={stickyHeaderOffset}
          showHeader={loading || !isEmpty}
          itemName="ticket"
          totalCount={filteredCount}
          emptyState={{
            icon: <TagIcon />,
            title: 'No tickets found',
            description: querySearch
              ? `No results for "${querySearch}".`
              : 'Tickets linked to this device will appear here.',
          }}
          rowHref={ticketRowHref}
          // While the device or the first page is read the pager waits.
          pager={loading ? null : pagerFooter}
          refresh={refresh}
          loadingCells={loading}
          // The grid table keeps the tab's natural height (the page scrolls); the card rows take neither option.
          layout={tableLayout}
          settings={DEVICE_TICKETS_TABLE_SETTINGS}
        />
      </LoadingWhen>
    </div>
  );
}
