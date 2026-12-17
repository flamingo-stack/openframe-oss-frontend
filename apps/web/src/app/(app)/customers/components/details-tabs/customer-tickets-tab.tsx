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
import { singleColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { ResponsiveActionButton } from '@/app/components/shared/responsive-action-button';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useStickyToolbar } from '@/app/hooks/use-sticky-toolbar';
import { useUserStatusMap } from '@/app/hooks/use-user-status-map';
import { routes } from '@/lib/routes';
import {
  getTicketOpenColumn,
  getTicketTableColumns,
  ticketRowHref,
} from '../../../tickets/components/ticket-table-columns';
import { TICKET_COLUMNS } from '../../../tickets/components/ticket-table-layout';
import { getTicketTypeColumn } from '../../../tickets/components/ticket-type-column';
import { TICKETS_PAGE_SIZE, useTicketsQuery } from '../../../tickets/hooks/use-tickets-query';
import { useTicketsTabParams } from '../../../tickets/hooks/use-tickets-tab-params';
import type { Dialog } from '../../../tickets/types/dialog.types';
import { CustomerTabHeader } from './customer-tab-header';

const NO_TICKETS = oneLineEmptyState('No tickets found for this customer.');
const NO_MATCH = oneLineEmptyState('No tickets found. Try adjusting your search or filters.');

interface CustomerTicketsTabProps {
  organizationId: string;
}

export function CustomerTicketsTab({ organizationId }: CustomerTicketsTabProps) {
  const router = useRouter();
  // While the customer loads the tab is drawn in the page's loading scope (no id, nothing fetched).
  const scoped = useLoadingScope();
  // The TYPE column and its funnel (`Ticket.type`, `TicketFilterInput.types`): a backend without them refuses the whole
  // query, so while the flag is read the list waits, and with it off neither is sent.
  const typeGate = useFeatureFlagGate('ticket-types');
  const withType = typeGate === 'on';
  // The search, the type funnel and the page live in the URL under the tab's prefix (`ticketsSearch`, `ticketsType`,
  // `ticketsCursor`, …). With the flag off a `ticketsType` left in the URL is ignored.
  const { search, setSearch, querySearch, types, setTypes, pager, prefix } = useTicketsTabParams({ typeFilter: true });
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
    types: withType ? types : undefined,
    withType,
    // While the customer loads the tab draws itself in a loading scope with no id: nothing is fetched then.
    enabled: !!organizationId && typeGate !== 'loading',
    pager,
    prefix,
  });

  const { isUserDeleted } = useUserStatusMap(tickets.map(ticket => ticket.assignedTo));
  // The shared ticket columns (with the flag on, TYPE after TICKET) and the trailing open-in-new-tab action: each states
  // its own grid form (widths, one-line cells, the action column), so the tab takes them as they are.
  const columns = useMemo<ColumnDef<Dialog>[]>(() => {
    const [title, ...rest] = getTicketTableColumns({ isArchived: false, isUserDeleted });
    return withType
      ? [title, getTicketTypeColumn(), ...rest, getTicketOpenColumn()]
      : [title, ...rest, getTicketOpenColumn()];
  }, [isUserDeleted, withType]);
  // The funnel's ticks are the URL's: a pick writes `ticketsType` and drops the cursor in the same write.
  const typeFilter = singleColumnFilter(TICKET_COLUMNS.type.id, types, setTypes);

  const loading = scoped || isLoading || typeGate === 'loading';
  // While the customer or the first page is read the table holds one page of placeholder rows, drawn with the real
  // cells (each cell draws its own loading form).
  const loadingRows = useMemo(() => (loading ? loadingPlaceholderRows<Dialog>(TICKETS_PAGE_SIZE) : null), [loading]);

  const table = useDataTable<Dialog>({
    data: loadingRows ?? tickets,
    columns,
    getRowId: (row: Dialog) => String(row.id),
    enableSorting: false,
    ...(withType && {
      state: { columnFilters: typeFilter.columnFilters },
      onColumnFiltersChange: typeFilter.onColumnFiltersChange,
    }),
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
          emptyState={withType && (querySearch || types.length > 0) ? NO_MATCH : NO_TICKETS}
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
