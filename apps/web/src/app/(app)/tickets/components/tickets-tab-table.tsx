'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  LoadingWhen,
  PageError,
  SearchInput,
  DataTable,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { singleColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { EmptyState, type EmptyStateProps, oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { ResponsiveActionButton } from '@/app/components/shared/responsive-action-button';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useUserStatusMap } from '@/app/hooks/use-user-status-map';
import { CustomerTabHeader } from '../../customers/components/details-tabs/customer-tab-header';
import { TICKETS_PAGE_SIZE, useTicketsQuery } from '../hooks/use-tickets-query';
import { useTicketsTabParams } from '../hooks/use-tickets-tab-params';
import { useRequesterColumn, withRequesterColumn } from '../requester/use-requester-column';
import { useRequesterViewColumns } from '../requester/use-requester-view-columns';
import type { Dialog } from '../types/dialog.types';
import { getTicketOpenColumn, getTicketTableColumns, ticketRowHref } from './ticket-table-columns';
import { NO_TICKETS_MATCH, TICKET_COLUMNS } from './ticket-table-layout';
import { getTicketTypeColumn } from './ticket-type-column';

const NO_MATCH = oneLineEmptyState(NO_TICKETS_MATCH);

export interface TicketsTabTableProps {
  /** The server-side scope of the tab: a customer's tickets, or the tickets a person raised. */
  scope: { organizationIds: string[] } | { requesterIds: string[] };
  /** The key the tab's saved table layout is stored under. */
  gridKey: string;
  /** A line under the tab's title. */
  subtitle?: string;
  /**
   * What the tab shows when the scope has no open ticket: one line in the table, or a whole empty state in place of the
   * search and the table.
   */
  empty: string | Pick<EmptyStateProps, 'icon' | 'title' | 'description'>;
  /** The header's New Ticket action; none on a scope that takes no new ticket. */
  newTicket?: { label: string; onClick: () => void };
  /**
   * True while the page around the tab is still loading (no scope yet): the tab draws its loading form and reads
   * nothing.
   */
  waiting?: boolean;
  /**
   * The tab has the TYPE column and its funnel (the customer's), while `ticket-types` is on: `ticketsType` in the URL,
   * sent as `TicketFilterInput.types`.
   */
  typeFilter?: boolean;
  /**
   * The tab of the person who raised the tickets (Figma IAM, 3.3): the ticket, how we know, its status and when it was
   * created, with no search; a `ticketsSearch` left in the URL is ignored.
   */
  requesterView?: boolean;
}

/**
 * A detail page's Tickets tab (a customer's, a person's): the open tickets in one scope, with the shared ticket
 * columns, the Requester column under client identity, a search, the pager and a New Ticket action. The search and
 * the page live in the URL under the tab's prefix (`ticketsSearch`, `ticketsCursor`, …). Archived tickets stay on the
 * archive. No sort: the list keeps the board order (`order ASC`), the order its cursors are issued under.
 */
export function TicketsTabTable({
  scope,
  gridKey,
  subtitle,
  empty,
  newTicket,
  waiting = false,
  typeFilter = false,
  requesterView = false,
}: TicketsTabTableProps) {
  // The TYPE column and its funnel (`Ticket.type`, `TicketFilterInput.types`): a backend without them refuses the whole
  // query, so while the flag is read the list waits, and with it off neither is sent.
  const typeGate = useFeatureFlagGate('ticket-types');
  const withType = typeFilter && typeGate === 'on';
  const typeWaiting = typeFilter && typeGate === 'loading';
  // With the flag off a `ticketsType` left in the URL is ignored.
  const {
    search,
    setSearch,
    querySearch: urlSearch,
    types,
    setTypes,
    pager,
    prefix,
  } = useTicketsTabParams({ typeFilter });
  const querySearch = requesterView ? '' : urlSearch;
  const tableGrid = useTableGrid(gridKey);
  // New Ticket creates a ticket wherever the tab is (a customer's, a person's): Manage on Tickets (RBAC).
  const manageTickets = usePermissionRequirement('TICKETS_MANAGE');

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
    types: withType ? types : undefined,
    withType,
    enabled: !waiting && !typeWaiting,
    pager,
    prefix,
  });

  const { isUserDeleted } = useUserStatusMap(tickets.map(ticket => ticket.assignedTo));
  // The shared ticket columns and the trailing open-in-new-tab action state their own grid form (widths, one-line
  // cells, the action column). With the type flag on TYPE follows TICKET; client identity adds the Requester column
  // after TICKET (none while its gate is off).
  const requesterColumn = useRequesterColumn(tickets);
  const [title, ...rest] = getTicketTableColumns({ isArchived: false, isUserDeleted });
  const requesterViewColumns = useRequesterViewColumns(tickets, { enabled: requesterView });
  const columns: ColumnDef<Dialog>[] = [
    ...(requesterView
      ? requesterViewColumns
      : withRequesterColumn(withType ? [title, getTicketTypeColumn(), ...rest] : [title, ...rest], requesterColumn)),
    getTicketOpenColumn(),
  ];
  // The funnel's ticks are the URL's: a pick writes `ticketsType` and drops the cursor in the same write.
  const typeColumnFilter = singleColumnFilter(TICKET_COLUMNS.type.id, types, setTypes);

  const loading = waiting || typeWaiting || isLoading;
  // While the page or the first page of tickets is read the table holds one page of placeholder rows, drawn with the
  // real cells (each cell draws its own loading form).
  const table = useDataTable<Dialog>({
    data: loading ? loadingPlaceholderRows<Dialog>(TICKETS_PAGE_SIZE) : tickets,
    columns,
    getRowId: (row: Dialog) => String(row.id),
    enableSorting: false,
    ...(withType && {
      state: { columnFilters: typeColumnFilter.columnFilters },
      onColumnFiltersChange: typeColumnFilter.onColumnFiltersChange,
    }),
  });

  if (error) {
    // Retry reads the same page: a failed read (offline, a 5xx) keeps the cursor.
    return <PageError message={error} onRetry={() => void refetch()} />;
  }

  const filtered = !!querySearch || (withType && types.length > 0);
  // An empty LATER page (a cursor about to be dropped) keeps the table and its pager.
  const noTickets = !loading && !isPending && !filtered && pager.isFirstPage && tickets.length === 0;

  return (
    <DataTable.Frame className="flex flex-col gap-[var(--spacing-system-l)]">
      <CustomerTabHeader
        title="Tickets"
        subtitle={subtitle}
        rightActions={
          newTicket && (
            <ResponsiveActionButton
              label={newTicket.label}
              icon={<PlusCircleIcon className="h-5 w-5 text-ods-text-secondary" />}
              onClick={newTicket.onClick}
              requires={manageTickets}
            />
          )
        }
      />

      {noTickets && typeof empty !== 'string' ? (
        <EmptyState {...empty} />
      ) : (
        <>
          {/* Pinned search row — vertical `py/-my` of `spacing-l` extends bg above
              and below without adding layout space. When pinned, the bar has
              breathing room on top, and the table's column header docks flush below. */}
          {!requesterView && (
            <DataTable.Frame.Toolbar className="-my-[var(--spacing-system-l)] py-[var(--spacing-system-l)]">
              <SearchInput value={search} onChange={setSearch} placeholder="Search for Tickets" showDropdown={false} />
            </DataTable.Frame.Toolbar>
          )}

          {/* The first page is a client read: the table draws its own loading state in this scope. */}
          <LoadingWhen loading={loading}>
            <LiveTable
              {...tableGrid}
              table={table}
              pageSize={TICKETS_PAGE_SIZE}
              isPending={isPending}
              itemName={requesterView ? 'result' : 'ticket'}
              totalCount={filteredCount}
              // A search, or a type pick, that matched nothing says so; the tab's own line is for a scope with no open ticket.
              emptyState={filtered ? NO_MATCH : typeof empty === 'string' ? oneLineEmptyState(empty) : empty}
              rowHref={ticketRowHref}
              // While the page or the first page of tickets is read the pager waits.
              pager={loading ? null : pagerFooter}
              refresh={refresh}
              loadingCells={loading}
            />
          </LoadingWhen>
        </>
      )}
    </DataTable.Frame>
  );
}
