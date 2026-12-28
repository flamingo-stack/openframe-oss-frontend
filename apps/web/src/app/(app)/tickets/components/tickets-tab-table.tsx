'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  DataTable,
  LoadingWhen,
  PageError,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
import type { singleColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { EmptyState, type EmptyStateProps, oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { ResponsiveActionButton } from '@/app/components/shared/responsive-action-button';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { CustomerTabHeader } from '../../customers/components/details-tabs/customer-tab-header';
import { TICKETS_PAGE_SIZE, type useTicketsQuery } from '../hooks/use-tickets-query';
import type { Dialog } from '../types/dialog.types';
import { getTicketOpenColumn, ticketRowHref } from './ticket-table-columns';
import { NO_TICKETS_MATCH } from './ticket-table-layout';

const NO_MATCH = oneLineEmptyState(NO_TICKETS_MATCH);

export interface TicketsTabTableProps {
  /** The page of tickets the tab reads, in its own scope. */
  list: ReturnType<typeof useTicketsQuery>;
  /** The tab's columns; the open-in-new-tab action follows them. */
  columns: ColumnDef<Dialog>[];
  /** The key the tab's saved table layout is stored under. */
  gridKey: string;
  /** Nothing is read yet, the scope or a flag the read waits for included: the table draws its loading form. */
  loading: boolean;
  /** The page in the URL is the first one: with no ticket on it, the scope has none. */
  isFirstPage: boolean;
  /** A line under the tab's title. */
  subtitle?: string;
  /**
   * What the tab shows when the scope has no open ticket: one line in the table, or a whole empty state in place of the
   * toolbar and the table.
   */
  empty: string | Pick<EmptyStateProps, 'icon' | 'title' | 'description'>;
  /** The header's New Ticket action; none on a scope that takes no new ticket. */
  newTicket?: { label: string; onClick: () => void };
  /** What narrows the list; none on a tab that shows its whole scope. */
  filter?: {
    /** The search, pinned over the table. */
    toolbar: ReactNode;
    /** Something narrows the list now: an empty answer is "no match", not an empty scope. */
    active: boolean;
    /** The funnel of one of the columns. */
    column?: ReturnType<typeof singleColumnFilter>;
  };
  /** What the pager counts. */
  itemName?: string;
}

/**
 * The frame of a detail page's Tickets tab (a customer's, a person's): the title with New Ticket, the toolbar, the
 * table with its loading, empty and failed states, and the pager. Each tab brings its own read and columns.
 */
export function TicketsTabTable({
  list,
  columns,
  gridKey,
  loading,
  isFirstPage,
  subtitle,
  empty,
  newTicket,
  filter,
  itemName = 'ticket',
}: TicketsTabTableProps) {
  const { dialogs: tickets, isPending } = list;
  const tableGrid = useTableGrid(gridKey);
  // New Ticket creates a ticket wherever the tab is: Manage on Tickets (RBAC).
  const manageTickets = usePermissionRequirement('TICKETS_MANAGE');

  // While the page or the first page of tickets is read the table holds one page of placeholder rows, drawn with the
  // real cells (each cell draws its own loading form).
  const table = useDataTable<Dialog>({
    data: loading ? loadingPlaceholderRows<Dialog>(TICKETS_PAGE_SIZE) : tickets,
    columns: [...columns, getTicketOpenColumn()],
    getRowId: (row: Dialog) => String(row.id),
    enableSorting: false,
    ...(filter?.column && {
      state: { columnFilters: filter.column.columnFilters },
      onColumnFiltersChange: filter.column.onColumnFiltersChange,
    }),
  });

  if (list.error) {
    // Retry reads the same page: a failed read (offline, a 5xx) keeps the cursor.
    return <PageError message={list.error} onRetry={() => void list.refetch()} />;
  }

  // An empty LATER page (a cursor about to be dropped) keeps the table and its pager.
  const noTickets = !loading && !isPending && !filter?.active && isFirstPage && tickets.length === 0;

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
          {filter && (
            <DataTable.Frame.Toolbar className="-my-[var(--spacing-system-l)] py-[var(--spacing-system-l)]">
              {filter.toolbar}
            </DataTable.Frame.Toolbar>
          )}

          {/* The first page is a client read: the table draws its own loading state in this scope. */}
          <LoadingWhen loading={loading}>
            <LiveTable
              {...tableGrid}
              table={table}
              pageSize={TICKETS_PAGE_SIZE}
              isPending={isPending}
              itemName={itemName}
              totalCount={list.filteredCount}
              // A search, or a type pick, that matched nothing says so; the tab's own line is for a scope with no open ticket.
              emptyState={filter?.active ? NO_MATCH : typeof empty === 'string' ? oneLineEmptyState(empty) : empty}
              rowHref={ticketRowHref}
              // While the page or the first page of tickets is read the pager waits.
              pager={loading ? null : list.pager}
              refresh={list.refresh}
              loadingCells={loading}
            />
          </LoadingWhen>
        </>
      )}
    </DataTable.Frame>
  );
}
