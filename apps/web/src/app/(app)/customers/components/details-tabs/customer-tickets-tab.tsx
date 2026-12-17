'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  LoadingWhen,
  PageError,
  SearchInput,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useMemo } from 'react';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { ResponsiveActionButton } from '@/app/components/shared/responsive-action-button';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { useUserStatusMap } from '@/app/hooks/use-user-status-map';
import { routes } from '@/lib/routes';
import {
  getTicketOpenColumn,
  getTicketTableColumns,
  ticketRowHref,
} from '../../../tickets/components/ticket-table-columns';
import { TICKETS_PAGE_SIZE, useTicketsQuery } from '../../../tickets/hooks/use-tickets-query';
import { useTicketsTabParams } from '../../../tickets/hooks/use-tickets-tab-params';
import { useRequesterColumn, withRequesterColumn } from '../../../tickets/requester/use-requester-column';
import type { Dialog } from '../../../tickets/types/dialog.types';
import { CustomerTabHeader } from './customer-tab-header';

interface CustomerTicketsTabProps {
  organizationId: string;
}

export function CustomerTicketsTab({ organizationId }: CustomerTicketsTabProps) {
  const router = useRouter();
  // While the customer loads the tab is drawn in the page's loading scope (no id, nothing fetched).
  const scoped = useLoadingScope();
  // The search and the page live in the URL under the tab's prefix (`ticketsSearch`, `ticketsCursor`, …).
  const { search, setSearch, querySearch, pager, prefix } = useTicketsTabParams();
  const { toolbarRef, containerStyle, stickyHeaderOffset } = useStickyToolbar();
  // The layout the customer's page asks for.
  const tableGrid = useTableGrid('customer-tickets');

  // Scoped on the server (`TicketFilterInput.organizationIds`): a ticket counts as the customer's
  // only through its own `organizationId`, not through the owning machine's current organization. No sort: the list
  // keeps the board order (`order ASC`), the order its cursors are issued under.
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
    organizationIds: [organizationId],
    // While the customer loads the tab draws itself in a loading scope with no id: nothing is fetched then.
    enabled: !!organizationId,
    pager,
    prefix,
  });

  const { isUserDeleted } = useUserStatusMap(tickets.map(ticket => ticket.assignedTo));
  // The shared ticket columns and the trailing open-in-new-tab action: both state their own grid form (widths, one-line
  // cells, the action column), so the tab takes them as they are.
  // Client identity: the Requester column (null while the gate is off).
  const requesterColumn = useRequesterColumn(tickets);
  const columns = useMemo<ColumnDef<Dialog>[]>(
    () => [
      ...withRequesterColumn(getTicketTableColumns({ isArchived: false, isUserDeleted }), requesterColumn),
      getTicketOpenColumn(),
    ],
    [isUserDeleted, requesterColumn],
  );

  const loading = scoped || isLoading;
  // While the customer or the first page is read the table holds one page of placeholder rows, drawn with the real
  // cells (each cell draws its own loading form).
  const loadingRows = useMemo(() => (loading ? loadingPlaceholderRows<Dialog>(TICKETS_PAGE_SIZE) : null), [loading]);

  const table = useDataTable<Dialog>({
    data: loadingRows ?? tickets,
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
            label="New Ticket"
            icon={<PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />}
            onClick={() => router.push(routes.tickets.new())}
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
          emptyState={oneLineEmptyState('No tickets found for this customer.')}
          rowHref={ticketRowHref}
          // While the customer or the first page is read the pager waits.
          pager={loading ? null : pagerFooter}
          refresh={refresh}
          loadingCells={loading}
        />
      </LoadingWhen>
    </div>
  );
}
