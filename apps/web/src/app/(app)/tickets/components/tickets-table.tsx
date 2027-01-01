/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
/* oxlint-disable openframe/component-shape -- Over 10 props or 3 effects since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import {
  DataTable,
  type ColumnFiltersState,
  type DataTableSortState,
  type OnChangeFn,
  PageError,
  PageLayout,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { UseCursorPagerReturn } from '@flamingo-stack/openframe-frontend-core/hooks';
import { type ReactNode, useCallback, useMemo, useRef, useState } from 'react';
import { HeldEmailsNotice } from '@/app/(app)/settings/email-to-ticket/components/held/held-emails-notice';
import { FilterButton } from '@/app/components/shared/filter-button';
import { scrollListToTop } from '@/app/components/shared/scroll-list-to-top';
import { useGridTableProps } from '@/app/hooks/use-table-layout';
import { useAssigneeFilterOptions } from '../hooks/use-assignee-filter-options';
import { ASSIGNEE_FILTER_PAGE_SIZE } from '../hooks/use-assignee-options';
import { emphasizeNewTicketAction, useTicketsActions } from '../hooks/use-tickets-actions';
import { TICKETS_PAGE_SIZE, useTicketsQuery } from '../hooks/use-tickets-query';
import type { TicketListSort } from '../services/ticket-service.types';
import { useTicketStatusesQuery } from '../statuses/hooks/use-ticket-statuses-query';
import type { Dialog } from '../types/dialog.types';
import { countModalFilters } from '../utils/count-modal-filters';
import { toggleTicketListSort } from '../utils/ticket-list-sort';
import type { StatusOption } from './status-autocomplete';
import { type StatusFilterOption, TicketTableBody } from './ticket-table-columns';
import { NO_TICKETS_MATCH, TICKET_COLUMNS } from './ticket-table-layout';
import { TicketTagFilter } from './ticket-tag-filter';
import { TicketsEmptyState } from './tickets-empty-state';
import { TicketsFilterModal } from './tickets-filter-modal';

// Per-row unread count comes from the ticket entity itself (`Ticket.unreadMessageCount`): the
// client-chat messages no technician has read yet, one counter shared by all of them. Viewing
// the ticket's client chat marks them read (`TicketNotificationsAutoReader`), which clears the
// badge for every technician. The bell/drawer/sidebar counts are per user and separate.
const getUnreadCount = (ticket: Dialog) => ticket.unreadMessageCount;

interface TicketsTableProps {
  isArchived: boolean;
  statusFilters?: string[];
  organizationIds?: string[];
  assigneeIds?: string[];
  /** Only tickets with unread client-chat messages (the row badge). */
  unreadOnly?: boolean;
  /**
   * Applies status/assignee/customer/new-messages atomically in ONE call — the
   * values are URL params, and two sequential writes would clobber each other.
   * Fired by the column-header filters (md+) and the Filter Tickets modal alike.
   */
  onFiltersChange?: (filters: {
    status: string[];
    assigneeIds: string[];
    organizationIds: string[];
    unreadOnly: boolean;
    /** Only from the Filter Tickets modal, whose Sort section is applied with the filters. */
    sort?: TicketListSort;
  }) => void;
  backButton?: { label?: string; onClick: () => void };
  selector?: ReactNode;
  /** The search box's value: it runs ahead of the URL by the debounce. */
  search: string;
  onSearchChange: (value: string) => void;
  /**
   * The search the list is read with: the URL's value, written together with the cursor drop, so a new search and an
   * old cursor never meet in one request.
   */
  querySearch: string;
  /**
   * The list's page in the URL (`useCursorPager` over `PAGED_LISTS.tickets`), owned by the view beside the filters:
   * their writes drop its cursor (`resetKeys`), and its `resetOn` carries them and the sort.
   */
  pager: UseCursorPagerReturn;
  tagIds: string[];
  onTagIdsChange: (ids: string[]) => void;
  /**
   * Sort by ticket number, newest first by default. The owner keeps it in the
   * URL; the table only flips the direction on a TICKET-header click (md+) or
   * hands the modal's choice back through `onFiltersChange` (mobile).
   */
  sort: TicketListSort;
  onSortChange: (sort: TicketListSort) => void;
}

export function TicketsTable({
  isArchived,
  statusFilters,
  organizationIds,
  assigneeIds,
  unreadOnly,
  onFiltersChange,
  backButton,
  selector,
  search,
  onSearchChange,
  querySearch,
  pager,
  tagIds,
  onTagIdsChange,
  sort,
  onSortChange,
}: TicketsTableProps) {
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  // The new grid table, behind the app's one table flag; card rows while it is off. The
  // archive keeps a column layout of its own.
  const tableGrid = useGridTableProps(isArchived ? 'tickets-archive' : 'tickets');
  // Around the table: a new sort or filter returns the list to its first row, wherever it scrolls.
  const listRef = useRef<HTMLDivElement>(null);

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
    archived: isArchived,
    search: querySearch,
    statusFilters,
    organizationIds,
    assigneeIds,
    tagIds,
    unreadOnly,
    sort,
    pager,
  });

  // The header only draws the arrow; the sort state itself lives with the URL owner.
  const sortState: DataTableSortState = { id: TICKET_COLUMNS.title.id, desc: sort.direction === 'DESC' };
  const handleSortChange = (columnId: string) => {
    if (columnId !== TICKET_COLUMNS.title.id) return;
    onSortChange(toggleTicketListSort(sort));
    scrollListToTop(listRef.current);
  };

  const statusesQuery = useTicketStatusesQuery({ enabled: !isArchived });
  const resolvedStatusId = statusesQuery.data?.snapshot?.find(s => s.kind === 'RESOLVED')?.id;
  // The list sends the status ids as they are: a filter that does not name Resolved lists no resolved ticket.
  const listsResolved = !statusFilters?.length || (!!resolvedStatusId && statusFilters.includes(resolvedStatusId));
  // Every filter the list is read with, so that "Archive Resolved" archives the resolved tickets it lists. All but the
  // search, which the archive request does not take: it is off while there is text in the box.
  const archiveFilter = useMemo(
    () => ({ organizationIds, assigneeIds, tagIds, unreadOnly }),
    [organizationIds, assigneeIds, tagIds, unreadOnly],
  );
  const {
    actions: baseActions,
    menuActions,
    dialog: ticketsActionsDialog,
  } = useTicketsActions({
    isLoading,
    enabled: !isArchived,
    resolvedStatusId: listsResolved ? resolvedStatusId : undefined,
    filter: archiveFilter,
    // The box, and the list still read with its last text.
    isSearching: Boolean(search.trim() || querySearch.trim()),
  });

  // Status filter options (value = status id).
  const statusOptions = useMemo<StatusFilterOption[] | undefined>(() => {
    if (isArchived) return undefined;
    return (statusesQuery.data?.snapshot ?? [])
      .filter(s => s.kind !== 'ARCHIVED')
      .map(s => ({ id: s.id, value: s.id, label: s.name }));
  }, [isArchived, statusesQuery.data]);

  // The same statuses for the mobile modal's dropdown, with the color swatch.
  const statusModalOptions = useMemo<StatusOption[]>(() => {
    if (isArchived) return [];
    return (statusesQuery.data?.snapshot ?? [])
      .filter(s => s.kind !== 'ARCHIVED')
      .map(s => ({ value: s.id, label: s.name, color: s.color }));
  }, [isArchived, statusesQuery.data]);

  // Assignee filter options (value = user id) for the ASSIGNEE column header —
  // the same list the board's Assignee autocomplete shows, flattened. The header
  // filter has no search box, so the filtered-by users are asked for by id: a
  // selection past the first page keeps its row.
  const assigneeOptionsQuery = useAssigneeFilterOptions({
    enabled: !isArchived,
    selectedIds: assigneeIds,
    pageSize: ASSIGNEE_FILTER_PAGE_SIZE,
  });
  const assigneeOptions = useMemo<StatusFilterOption[] | undefined>(() => {
    if (isArchived) return undefined;
    const { options, selectedOptions = [] } = assigneeOptionsQuery;
    // Where the people list is refused, the people a link filters by are rows too, so that they can be unticked.
    const unlisted = selectedOptions.filter(selected => !options.some(option => option.value === selected.value));
    return [...options, ...unlisted].map(option => ({
      id: String(option.value),
      value: String(option.value),
      label: option.rowLabel ?? option.label,
    }));
  }, [isArchived, assigneeOptionsQuery]);

  const columnFilters = useMemo<ColumnFiltersState>(() => {
    const filters: ColumnFiltersState = [];
    if (statusFilters && statusFilters.length > 0) filters.push({ id: 'status', value: statusFilters });
    if (assigneeIds && assigneeIds.length > 0) filters.push({ id: 'assignee', value: assigneeIds });
    return filters;
  }, [statusFilters, assigneeIds]);

  const onColumnFiltersChange = useCallback<OnChangeFn<ColumnFiltersState>>(
    updater => {
      if (isArchived) return;
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      onFiltersChange?.({
        status: (next.find(f => f.id === 'status')?.value as string[] | undefined) ?? [],
        assigneeIds: (next.find(f => f.id === 'assignee')?.value as string[] | undefined) ?? [],
        // The header has neither a customer nor a new-messages filter — carry the current values through.
        organizationIds: organizationIds ?? [],
        unreadOnly: unreadOnly ?? false,
      });
      scrollListToTop(listRef.current);
    },
    [columnFilters, isArchived, onFiltersChange, organizationIds, unreadOnly],
  );

  const handleModalApply = useCallback(
    (filters: {
      organizationIds: string[];
      assigneeIds: string[];
      unreadOnly: boolean;
      status?: string[];
      sort?: TicketListSort;
    }) => {
      if (isArchived) return;
      onFiltersChange?.({
        status: filters.status ?? [],
        assigneeIds: filters.assigneeIds,
        organizationIds: filters.organizationIds,
        unreadOnly: filters.unreadOnly,
        sort: filters.sort,
      });
      scrollListToTop(listRef.current);
    },
    [isArchived, onFiltersChange],
  );

  const title = isArchived ? 'Archived Tickets' : 'Tickets';
  const emptyTableState = {
    title: isArchived ? 'No archived tickets found. Try adjusting your search or filters.' : NO_TICKETS_MATCH,
  };

  // The archive has no status/assignee/customer/new-messages filters at all.
  const hasFilterModal = !isArchived;

  // Only an answered empty FIRST page: an empty later page keeps the table while its cursor is dropped.
  const showEmptyState =
    !isLoading &&
    !isPending &&
    pager.isFirstPage &&
    !querySearch &&
    (statusFilters?.length ?? 0) === 0 &&
    (organizationIds?.length ?? 0) === 0 &&
    (assigneeIds?.length ?? 0) === 0 &&
    tagIds.length === 0 &&
    !unreadOnly &&
    tickets.length === 0;

  const actions = useMemo(() => emphasizeNewTicketAction(baseActions, showEmptyState), [baseActions, showEmptyState]);

  if (error) {
    // Retry reads the same page: a failed read (offline, a 5xx) keeps the cursor.
    return <PageError message={error} onRetry={() => void refetch()} />;
  }

  return (
    <>
      <PageLayout
        title={title}
        backButton={backButton}
        actions={actions.length > 0 ? actions : undefined}
        menuActions={menuActions.length > 0 ? menuActions : undefined}
        actionsVariant="menu-primary"
        selector={selector}
        className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
        contentClassName="flex flex-col"
      >
        <HeldEmailsNotice className="pb-[var(--spacing-system-l)]" />
        <div ref={listRef}>
          <DataTable.Frame>
            {/* Default rich empty state (no data, no query): search + filters are hidden per the
              Figma data-placeholder-onboarding pattern — only the title bar chrome stays. */}
            {!showEmptyState && (
              <DataTable.Frame.Toolbar className="-mx-[var(--spacing-system-l)] -mt-[var(--spacing-system-l)] flex flex-col gap-[var(--spacing-system-xxs)] px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)] pt-[var(--spacing-system-l)]">
                <TicketTagFilter
                  search={search}
                  onSearchChange={onSearchChange}
                  tagIds={tagIds}
                  onTagIdsChange={onTagIdsChange}
                  filterButton={
                    hasFilterModal ? (
                      // Shown on every breakpoint, unlike the board's: the column
                      // headers carry status/assignee on md+ but have no room for the
                      // "New Messages Only" checkbox, so the modal is its desktop surface too.
                      <FilterButton
                        activeCount={countModalFilters({
                          organizationIds,
                          assigneeIds,
                          unreadOnly,
                          status: statusFilters,
                        })}
                        onClick={() => setFilterModalOpen(true)}
                      />
                    ) : undefined
                  }
                />
              </DataTable.Frame.Toolbar>
            )}

            {hasFilterModal && (
              <TicketsFilterModal
                isOpen={filterModalOpen}
                onClose={() => setFilterModalOpen(false)}
                organizationIds={organizationIds ?? []}
                assigneeIds={assigneeIds ?? []}
                unreadOnly={unreadOnly ?? false}
                status={{ value: statusFilters ?? [], options: statusModalOptions }}
                sort={{ value: sort }}
                onApply={handleModalApply}
              />
            )}

            {showEmptyState ? (
              <TicketsEmptyState />
            ) : (
              <TicketTableBody
                tickets={tickets}
                // While the flag is read the table draws its loading rows: it never draws one layout and swaps.
                isLoading={isLoading || tableGrid.loading}
                isPending={isPending}
                layout={tableGrid.layout}
                settings={tableGrid.settings}
                emptyState={emptyTableState}
                pageSize={TICKETS_PAGE_SIZE}
                isArchived={isArchived}
                statusOptions={statusOptions}
                assigneeOptions={assigneeOptions}
                columnFilters={isArchived ? undefined : columnFilters}
                onColumnFiltersChange={isArchived ? undefined : onColumnFiltersChange}
                getUnreadCount={getUnreadCount}
                sort={sortState}
                onSortChange={handleSortChange}
                // While the flag is read the table draws its loading rows, with the pager waiting.
                pager={tableGrid.loading ? null : pagerFooter}
                refresh={refresh}
                totalCount={filteredCount}
                itemName="ticket"
              />
            )}
          </DataTable.Frame>
        </div>
      </PageLayout>
      {ticketsActionsDialog}
    </>
  );
}

export function CurrentTickets(props: Omit<TicketsTableProps, 'isArchived'>) {
  return <TicketsTable isArchived={false} {...props} />;
}

export function ArchivedTickets(props: Omit<TicketsTableProps, 'isArchived'>) {
  return <TicketsTable isArchived={true} {...props} />;
}
