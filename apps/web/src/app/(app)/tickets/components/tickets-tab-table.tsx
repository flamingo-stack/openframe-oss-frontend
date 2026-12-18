'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  LoadingWhen,
  PageError,
  SearchInput,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { ResponsiveActionButton } from '@/app/components/shared/responsive-action-button';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { useUserStatusMap } from '@/app/hooks/use-user-status-map';
import { CustomerTabHeader } from '../../customers/components/details-tabs/customer-tab-header';
import { TICKETS_PAGE_SIZE, useTicketsQuery } from '../hooks/use-tickets-query';
import { useTicketsTabParams } from '../hooks/use-tickets-tab-params';
import { useRequesterColumn, withRequesterColumn } from '../requester/use-requester-column';
import type { Dialog } from '../types/dialog.types';
import { getTicketOpenColumn, getTicketTableColumns, ticketRowHref } from './ticket-table-columns';

export interface TicketsTabTableProps {
  /** The server-side scope of the tab: a customer's tickets, or the tickets a person raised. */
  scope: { organizationIds: string[] } | { requesterIds: string[] };
  /** The key the tab's saved table layout is stored under. */
  gridKey: string;
  /** The line the table shows when the scope has no open ticket. */
  emptyText: string;
  /** The header's New Ticket action. */
  newTicket: { label: string; onClick: () => void };
  /**
   * True while the page around the tab is still loading (no scope yet): the tab draws its loading form and reads
   * nothing.
   */
  waiting?: boolean;
}

/**
 * A detail page's Tickets tab (a customer's, a person's): the open tickets in one scope, with the shared ticket
 * columns, the Requester column under client identity, a search, the pager and a New Ticket action. The search and
 * the page live in the URL under the tab's prefix (`ticketsSearch`, `ticketsCursor`, …). Archived tickets stay on the
 * archive. No sort: the list keeps the board order (`order ASC`), the order its cursors are issued under.
 */
export function TicketsTabTable({ scope, gridKey, emptyText, newTicket, waiting = false }: TicketsTabTableProps) {
  const { search, setSearch, querySearch, pager, prefix } = useTicketsTabParams();
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  const tableGrid = useTableGrid(gridKey);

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
    ...scope,
    enabled: !waiting,
    pager,
    prefix,
  });

  const { isUserDeleted } = useUserStatusMap(tickets.map(ticket => ticket.assignedTo));
  // The shared ticket columns and the trailing open-in-new-tab action state their own grid form (widths, one-line
  // cells, the action column). Client identity adds the Requester column (none while the gate is off).
  const requesterColumn = useRequesterColumn(tickets);
  const columns: ColumnDef<Dialog>[] = [
    ...withRequesterColumn(getTicketTableColumns({ isArchived: false, isUserDeleted }), requesterColumn),
    getTicketOpenColumn(),
  ];

  const loading = waiting || isLoading;
  // While the page or the first page of tickets is read the table holds one page of placeholder rows, drawn with the
  // real cells (each cell draws its own loading form).
  const table = useDataTable<Dialog>({
    data: loading ? loadingPlaceholderRows<Dialog>(TICKETS_PAGE_SIZE) : tickets,
    columns,
    getRowId: (row: Dialog) => String(row.id),
    enableSorting: false,
  });

  if (error) {
    // Retry reads the same page: a failed read (offline, a 5xx) keeps the cursor.
    return <PageError message={error} onRetry={() => void refetch()} />;
  }

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]" style={containerStyle}>
      <CustomerTabHeader
        title="Tickets"
        rightActions={
          <ResponsiveActionButton
            label={newTicket.label}
            icon={<PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />}
            onClick={newTicket.onClick}
          />
        }
      />

      {/* Sticky search row — vertical `py/-my` of `spacing-l` extends bg above
          and below without adding layout space. When pinned, the bar has
          breathing room on top, and the DataTable header (sticky at top-[96px]
          = 24 + 48 + 24) docks flush below. */}
      <div
        ref={toolbarRef}
        className="sticky top-0 z-20 -my-[var(--spacing-system-l)] bg-ods-bg py-[var(--spacing-system-l)]"
      >
        <SearchInput value={search} onChange={setSearch} placeholder="Search for Tickets" showDropdown={false} />
      </div>

      {/* The first page is a client read: the table draws its own loading state in this scope. */}
      <LoadingWhen loading={loading}>
        <LiveTable
          {...tableGrid}
          table={table}
          pageSize={TICKETS_PAGE_SIZE}
          isPending={isPending}
          stickyHeaderOffset={stickyHeaderOffset}
          itemName="ticket"
          totalCount={filteredCount}
          emptyState={oneLineEmptyState(emptyText)}
          rowHref={ticketRowHref}
          // While the page or the first page of tickets is read the pager waits.
          pager={loading ? null : pagerFooter}
          refresh={refresh}
          loadingCells={loading}
        />
      </LoadingWhen>
    </div>
  );
}
