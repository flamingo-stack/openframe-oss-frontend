'use client';

import { MailboxIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type AutoRefreshControlProps,
  Button,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { CursorPagerFooterProps } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useEffect } from 'react';
import type { mailboxesTableQuery$variables } from '@/__generated__/mailboxesTableQuery.graphql';
import { singleColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { EmptyState, oneLineEmptyState } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { routes } from '@/lib/routes';
import { MAILBOX_COLUMNS, MAILBOX_TABLE_COLUMNS } from './mailbox-columns';
import { getMailboxRowId, type MailboxRow, mailboxRowHref } from './mailbox-row';

export const MAILBOXES_PAGE_SIZE = 20;

export type MailboxesFilter = mailboxesTableQuery$variables['filter'];
export type MailboxesSort = mailboxesTableQuery$variables['sort'];

interface MailboxesRowsProps {
  /** Deferred: they feed the query. */
  filter: MailboxesFilter;
  sort: MailboxesSort;
  debouncedSearch: string;
  /** Live: what the headers draw, so a tick or a click lands instantly. */
  statusSelection: readonly string[];
  onStatusSelectionChange: (next: string[]) => void;
  ticketsSort: 'asc' | 'desc' | null;
  onToggleTicketsSort: () => void;
  /** A refetch is in flight and the rows on screen are the previous result. */
  isPending: boolean;
  /** No mailbox at all (not a search or funnel miss): the view drops its toolbar. */
  onEmptyChange: (isEmpty: boolean) => void;
  /**
   * The query's answer: the page's rows, the total that matches, the pager (`null` while the first page is read) and
   * the auto-refresh picker.
   */
  page: {
    rows: readonly MailboxRow[];
    totalCount: number;
    pager: CursorPagerFooterProps | null;
    refresh: AutoRefreshControlProps | null;
  };
}

/** Why a search or a funnel found nothing: names what is set, both when both are. */
function noMatchMessage(search: string, filtered: boolean): string {
  if (search && filtered)
    return `No mailboxes match "${search}" and the selected status. Try adjusting your search or filters.`;
  if (search) return `No mailboxes found matching "${search}". Try adjusting your search.`;
  return 'No mailboxes match the selected status. Try adjusting your filters.';
}

/** The Mailboxes table, or the page's empty state when there is no mailbox at all. */
export function MailboxesRows({
  page: { rows, totalCount, pager, refresh },
  filter,
  debouncedSearch,
  statusSelection,
  onStatusSelectionChange,
  ticketsSort,
  onToggleTicketsSort,
  isPending,
  onEmptyChange,
}: MailboxesRowsProps) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid('email-to-ticket-mailboxes');
  const { columnFilters, onColumnFiltersChange } = singleColumnFilter(
    MAILBOX_COLUMNS.status.id,
    statusSelection,
    onStatusSelectionChange,
  );
  const table = useDataTable<MailboxRow>({
    data: loading ? loadingPlaceholderRows<MailboxRow>(MAILBOXES_PAGE_SIZE) : (rows as MailboxRow[]),
    columns: MAILBOX_TABLE_COLUMNS,
    getRowId: getMailboxRowId,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  // A search or a funnel that finds nothing keeps the table; no mailbox at all gets the page's empty state. An empty
  // LATER page (a cursor about to be dropped) keeps the table and its pager, so First stays reachable.
  const showEmptyState =
    !loading && !debouncedSearch && !filter && !isPending && (pager?.isFirstPage ?? true) && rows.length === 0;
  useEffect(() => {
    onEmptyChange(showEmptyState);
  }, [showEmptyState, onEmptyChange]);

  if (showEmptyState) {
    return <NoMailboxes />;
  }
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={MAILBOXES_PAGE_SIZE}
      loadingCells={loading}
      itemName="result"
      totalCount={totalCount}
      isPending={isPending}
      sort={ticketsSort ? { id: MAILBOX_COLUMNS.tickets.id, desc: ticketsSort === 'desc' } : null}
      onSortChange={onToggleTicketsSort}
      emptyState={oneLineEmptyState(noMatchMessage(debouncedSearch, !!filter))}
      rowHref={mailboxRowHref}
      pager={pager}
      refresh={refresh}
    />
  );
}

/** Connect mailbox, disabled with the reason for a person limited to some customers: a new mailbox is for all of them. */
function NoMailboxes() {
  const everyCustomer = useEveryCustomerRequirement('TICKETS_MANAGE');
  const requires = useCustomerLimit() === 'limited' ? everyCustomer : undefined;
  return (
    <EmptyState
      icon={<MailboxIcon />}
      title="No mailboxes connected yet"
      description="Connect a support mailbox: the emails forwarded from it become tickets."
      button={
        <RequirementTooltip requires={requires} className="w-full content-md:w-auto">
          <Button
            variant="outline"
            href={routes.settings.emailToTicket.new()}
            disabled={isUnmet(requires)}
            className="w-full content-md:w-auto"
          >
            Connect mailbox
          </Button>
        </RequirementTooltip>
      }
    />
  );
}
