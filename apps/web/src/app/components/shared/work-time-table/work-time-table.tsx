/* oxlint-disable max-lines -- Over 300 lines since before the limit (2026-11-23). Split it by responsibility when you
 * work on it, and never let it grow. */
/* oxlint-disable max-lines-per-function -- Over 150 lines in one function since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
/* oxlint-disable openframe/component-shape -- Over 10 props or 3 effects since before the limit (2026-11-23). Split
 * it by responsibility when you work on it, and never let it grow. */
'use client';

import { LoadingSuspense, TextLineSkeleton } from '@flamingo-stack/openframe-frontend-core/components';
import {
  ChartDonutIcon,
  ClockHistoryIcon,
  Filter01ListIcon,
  PenEditIcon,
  SearchIcon,
  TrashIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  actionColumn,
  type AutoRefreshControlProps,
  Button,
  type ColumnDef,
  type ColumnFiltersState,
  DashboardInfoCard,
  DataTable,
  type DataTableFilterOption,
  DatePicker,
  type DateRange,
  EntityImage,
  GRID_MIN_WIDTH,
  Input,
  LoadingWhen,
  type OnChangeFn,
  SquareAvatar,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  type CursorPagerFooterProps,
  useApiParams,
  useCursorPager,
  type UseCursorPagerReturn,
  useToast,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { format, isValid, parseISO } from 'date-fns';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { graphql, useLazyLoadQuery, useMutation } from 'react-relay';
import type { deleteTimeEntryMutation as DeleteTimeEntryMutationType } from '@/__generated__/deleteTimeEntryMutation.graphql';
import type { workTimeTableQuery as WorkTimeTableQueryType } from '@/__generated__/workTimeTableQuery.graphql';
import { customerContactEmail } from '@/app/(app)/customers/utils/customer-contact-email';
import { ASSIGNEE_FILTER_PAGE_SIZE, useAssigneeOptions } from '@/app/(app)/tickets/hooks/use-assignee-options';
import { useOrganizationOptions } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { type ManualEntryEditTarget, ManualEntryModal } from '@/app/components/manual-entry-modal';
import { ConfirmDialog } from '@/app/components/shared/confirm-dialog';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared/content-error-boundary';
import { DeletedUserAvatar, isDeletedUserStatus, isSelfDeletedUserStatus } from '@/app/components/shared/deleted-user';
import { EmptyState, oneLineEmptyState } from '@/app/components/shared/empty-state';
import { StaleCursorBoundary } from '@/app/components/shared/stale-cursor-boundary';
import { useDeferredQuery } from '@/app/hooks/use-deferred-query';
import { useLoadingPagedTable, usePagedTable } from '@/app/hooks/use-paged-table';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { useGridTableProps, useTableGridGate } from '@/app/hooks/use-table-layout';
import { deleteTimeEntryMutation } from '@/graphql/time-tracker/delete-time-entry-mutation';
import {
  formatDurationLabel,
  makeDeleteTimeEntryUpdater,
  subscribeTimeEntriesChanged,
  toInstantRange,
  toOrganizationGlobalId,
} from '@/graphql/time-tracker/time-tracker-helpers';
import { formatDate } from '@/lib/format-date';
import type { Instant } from '@/lib/graphql-scalars';
import { getFullImageUrl } from '@/lib/image-url';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { decodeGlobalId, ensureGlobalIdForType } from '@/lib/relay-id';
import { GridRowActionButton } from '../grid-row-action-button';
import { LiveTable, loadingPlaceholderRows } from '../live-table';
import { NO_ITEMS, noop } from '../no-next-page';
import { useTimeEntryRequirements } from './use-time-entry-requirements';

/**
 * The table's page and the stats above it. One page of entries per request, its cursor in the URL (`cursor`, or
 * under the host's prefix): no `@connection`, so a cursor from a link reads exactly its page. `employeeTimeEntries`
 * pages back on the server (`last` / `before`, `PAGED_LISTS.timeEntries`). The stats ride along: a page move asks for
 * them again with the same filter (the same answer).
 */
const workTimeTableQuery = graphql`
  query workTimeTableQuery(
    $filter: TimeEntryFilterInput
    $search: String
    $first: Int
    $after: String
    $last: Int
    $before: String
  ) {
    employeeTimeStats(filter: $filter) {
      todayTotalSeconds
      todayEntryCount
      periodTotalSeconds
      periodEntryCount
      averagePerDaySeconds
    }
    employeeTimeEntries(filter: $filter, search: $search, first: $first, after: $after, last: $last, before: $before) {
      filteredCount
      edges {
        node {
          ...timeEntryFields_timeEntry @relay(mask: false)
          user {
            id
            firstName
            lastName
            email
            status
            image {
              imageUrl
              hash
            }
          }
          organization {
            id
            organizationId
            name
            image {
              imageUrl
              hash
            }
            contactInformation {
              contacts {
                email
              }
            }
          }
        }
      }
      pageInfo {
        hasNextPage
        hasPreviousPage
        startCursor
        endCursor
      }
    }
  }
`;

/** Entries per page. */
const PAGE_SIZE = 20;

/** The stat figures the query answers, as numbers (the query's Long fields read as strings or numbers). */
interface WorkTimeStats {
  todayTotalSeconds: string | number;
  todayEntryCount: string | number;
  periodTotalSeconds: string | number;
  periodEntryCount: string | number;
  averagePerDaySeconds: string | number;
}

/**
 * The three stat cards above the table, in order: one list for the loaded cards and their loading state. Titles
 * are static (drawn for real while loading); the duration and the entry count are read. `AVG. PER DAY` has no
 * entry count.
 */
const STAT_CARDS: ReadonlyArray<{
  title: string;
  seconds: (stats: WorkTimeStats) => string | number;
  entries?: (stats: WorkTimeStats) => string | number;
}> = [
  { title: 'TODAY TOTAL', seconds: stats => stats.todayTotalSeconds, entries: stats => stats.todayEntryCount },
  { title: 'PERIOD TOTAL', seconds: stats => stats.periodTotalSeconds, entries: stats => stats.periodEntryCount },
  { title: 'AVG. PER DAY', seconds: stats => stats.averagePerDaySeconds },
];
const DAY_PARAM_FORMAT = 'yyyy-MM-dd';

function formatDayParam(date: Date | undefined): string | null {
  return date ? format(date, DAY_PARAM_FORMAT) : null;
}

function rangeFromParams(from: string, to: string): DateRange | undefined {
  const fromDate = from ? parseISO(from) : undefined;
  if (!fromDate || !isValid(fromDate)) return undefined;
  const toDate = to ? parseISO(to) : undefined;
  return { from: fromDate, to: toDate && isValid(toDate) ? toDate : undefined };
}

interface WorkTimeRow {
  id: string;
  durationSeconds: number;
  startedAt: Instant;
  ticketId: string | null;
  ticketNumber: number | null;
  ticketTitle: string | null;
  notes: string | null;
  /** Raw user id (matches assignee-option values), for editing/reassigning the employee. */
  userId: string | null;
  userName: string | null;
  /** Raw `User.status` from the payload (ACTIVE / DELETED / SELF_DELETED). */
  userStatus: string | null;
  userEmail: string | null;
  userImageUrl?: string;
  organizationId: string | null;
  organizationName: string | null;
  organizationEmail: string | null;
  organizationImageUrl?: string;
}

interface WorkTimeFilter {
  employeeIds: string[] | null;
  organizationIds: string[] | null;
  startedFrom: Instant | null;
  startedTo: Instant | null;
}

interface QueryVars {
  filter: WorkTimeFilter;
  search: string | null;
  first: number | null;
  after: string | null;
  last: number | null;
  before: string | null;
}

function EmployeeCell({ row }: { row: WorkTimeRow }) {
  // A row still being read: the avatar and both lines draw their own loading forms.
  const loading = useLoadingScope();
  const isDeleted = !loading && isDeletedUserStatus(row.userStatus);

  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      {isDeleted ? (
        <DeletedUserAvatar size="sm" />
      ) : (
        <SquareAvatar src={row.userImageUrl} fallback={row.userName ?? '?'} size="sm" variant="round" />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* An entry not read yet (no start) has no name to dash: the empty line draws its bar. */}
        <TruncateText>{row.userName ?? (row.startedAt ? '–' : '')}</TruncateText>
        {/* SELF_DELETED emails are synthetic (`deleted-{id}@deleted.invalid`) — hidden. */}
        {(loading || (row.userEmail && !isSelfDeletedUserStatus(row.userStatus))) && (
          <TruncateText variant="h6" tone="secondary" mono>
            {row.userEmail ?? ''}
          </TruncateText>
        )}
      </div>
    </div>
  );
}

/**
 * The employee cell's grid form, on one line: the avatar, the name, the email beside it. The deleted mark is not one
 * of the cell's leading kinds, so it sits before the cell.
 */
function EmployeeGridCell({ row }: { row: WorkTimeRow }) {
  if (useLoadingScope()) return <DataTable.Cell leading={{ type: 'avatar', name: '' }} text="" />;
  const name = row.userName ?? '–';
  // SELF_DELETED emails are synthetic (`deleted-{id}@deleted.invalid`): hidden, as in the card row.
  const email = row.userEmail && !isSelfDeletedUserStatus(row.userStatus) ? row.userEmail : undefined;
  if (isDeletedUserStatus(row.userStatus)) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-[var(--spacing-system-xsf)]">
        <DeletedUserAvatar size="sm" />
        <DataTable.Cell text={name} secondary={email} />
      </div>
    );
  }
  return (
    <DataTable.Cell
      leading={{ type: 'avatar', src: row.userImageUrl, name: row.userName ?? '?' }}
      text={name}
      secondary={email}
    />
  );
}

/*
 * The data columns. Each states what the grid layout reads beside the card layout's `meta.width`: a `size` (a
 * proposed width, to be confirmed by design), a `minSize` where the cell holds more than text, a one-line `gridCell`
 * and a `label` for the settings menu.
 */
const employeeColumn: ColumnDef<WorkTimeRow> = {
  id: 'employee',
  header: 'EMPLOYEE',
  cell: ({ row }) => <EmployeeCell row={row.original} />,
  enableSorting: false,
  size: 280,
  minSize: GRID_MIN_WIDTH.media,
  meta: {
    width: 'min-w-0 flex-1',
    label: 'Employee',
    gridCell: ({ row }) => <EmployeeGridCell row={row.original} />,
  },
};

const timeColumn: ColumnDef<WorkTimeRow> = {
  id: 'time',
  header: 'TIME',
  cell: ({ row }) => <TimeCell row={row.original} />,
  enableSorting: false,
  size: 200,
  meta: {
    width: 'w-24 content-md:w-32 shrink-0 flex-none',
    label: 'Time',
    gridCell: ({ row }) => <TimeGridCell row={row.original} />,
  },
};

const customerColumn: ColumnDef<WorkTimeRow> = {
  id: 'customer',
  header: 'CUSTOMER',
  cell: ({ row }) => <CustomerCell row={row.original} />,
  enableSorting: false,
  size: 280,
  minSize: GRID_MIN_WIDTH.media,
  meta: {
    width: 'min-w-0 flex-1',
    hideAt: 'md',
    label: 'Customer',
    gridCell: ({ row }) => <CustomerGridCell row={row.original} />,
  },
};

const ticketNotesColumn: ColumnDef<WorkTimeRow> = {
  id: 'ticketNotes',
  header: 'TICKET & NOTES',
  cell: ({ row }) => <TicketNotesCell row={row.original} />,
  enableSorting: false,
  size: 360,
  meta: {
    width: 'min-w-0 flex-1',
    hideAt: 'md',
    label: 'Ticket & notes',
    gridCell: ({ row }) => <TicketNotesGridCell row={row.original} />,
  },
};

/** The duration over the day it was logged; two bars while the row is read. */
function TimeCell({ row }: { row: WorkTimeRow }) {
  if (useLoadingScope()) {
    return (
      <div className="flex flex-col">
        <TextLineSkeleton type="h4" className="w-3/4" />
        <TextLineSkeleton type="h6" className="w-1/2" />
      </div>
    );
  }
  return (
    <div className="flex flex-col">
      <span className="font-mono text-ods-text-primary text-h4">{formatDurationLabel(row.durationSeconds)}</span>
      <span className="text-ods-text-secondary text-h6">{formatDate(row.startedAt)}</span>
    </div>
  );
}

/** The time cell's grid form, on one line: the duration, the day it was logged beside it. */
function TimeGridCell({ row }: { row: WorkTimeRow }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  return <DataTable.Cell text={formatDurationLabel(row.durationSeconds)} secondary={formatDate(row.startedAt)} />;
}

/** The customer's image, name and email; each its own loading form while the row is read. */
function CustomerCell({ row }: { row: WorkTimeRow }) {
  const loading = useLoadingScope();
  const { organizationName, organizationEmail, organizationImageUrl } = row;
  if (!loading && !organizationName) return <span className="text-ods-text-secondary text-h4">–</span>;
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <EntityImage src={organizationImageUrl} alt={organizationName ?? ''} className="size-12 content-md:size-12" />
      <div className="flex min-w-0 flex-1 flex-col">
        <TruncateText>{organizationName ?? ''}</TruncateText>
        {(loading || organizationEmail) && (
          <TruncateText variant="h6" tone="secondary" mono>
            {organizationEmail ?? ''}
          </TruncateText>
        )}
      </div>
    </div>
  );
}

/** The customer cell's grid form, on one line: the logo, the name, the contact email beside it. */
function CustomerGridCell({ row }: { row: WorkTimeRow }) {
  if (useLoadingScope()) return <DataTable.Cell leading={{ type: 'image', alt: '' }} text="" />;
  const { organizationName, organizationEmail, organizationImageUrl } = row;
  if (!organizationName) return <DataTable.Cell text="–" />;
  return (
    <DataTable.Cell
      leading={{ type: 'image', src: organizationImageUrl, alt: organizationName }}
      text={organizationName}
      secondary={organizationEmail ?? undefined}
    />
  );
}

/** The ticket & notes cell's grid form, on one line: the ticket, the entry's notes beside it. */
function TicketNotesGridCell({ row }: { row: WorkTimeRow }) {
  if (useLoadingScope()) return <DataTable.Cell text="" />;
  const { ticketNumber, ticketTitle, notes } = row;
  const ticketLabel = ticketTitle ? `${ticketNumber != null ? `${ticketNumber} – ` : ''}${ticketTitle}` : '–';
  return <DataTable.Cell text={ticketLabel} secondary={notes ?? undefined} />;
}

/** The ticket over the entry's notes; both draw their bars while the row is read. */
function TicketNotesCell({ row }: { row: WorkTimeRow }) {
  const loading = useLoadingScope();
  const { ticketNumber, ticketTitle, notes } = row;
  // An entry not read yet (no start) has no ticket to dash: the empty line draws its bar.
  const noTicket = row.startedAt ? '–' : '';
  const ticketLabel = ticketTitle ? `${ticketNumber != null ? `${ticketNumber} – ` : ''}${ticketTitle}` : noTicket;
  return (
    <div className="flex min-w-0 flex-col">
      <TruncateText>{ticketLabel}</TruncateText>
      {(loading || notes) && (
        <TruncateText variant="h6" tone="secondary">
          {notes ?? ''}
        </TruncateText>
      )}
    </div>
  );
}

/**
 * Delete and edit. Static chrome: drawn real while the row is read, and inert. A row the person may not change draws
 * them disabled with the reason.
 */
function EntryActionsCell({
  row,
  onEdit,
  onDelete,
  requires,
}: {
  row: WorkTimeRow;
  onEdit: (row: WorkTimeRow) => void;
  onDelete: (row: WorkTimeRow) => void;
  requires: ActionRequirement | undefined;
}) {
  const inert = useLoadingScope() || isUnmet(requires);
  return (
    <div className="flex items-center justify-end gap-[var(--spacing-system-xs)]">
      <RequirementTooltip requires={requires}>
        <Button
          variant="outline"
          size="icon"
          className="bg-ods-card"
          aria-label="Delete Entry"
          leftIcon={<TrashIcon className="h-5 w-5 text-ods-error" />}
          onClick={() => onDelete(row)}
          disabled={inert}
        />
      </RequirementTooltip>
      <RequirementTooltip requires={requires}>
        <Button
          variant="outline"
          size="icon"
          className="bg-ods-card"
          aria-label="Edit Entry"
          leftIcon={<PenEditIcon className="h-5 w-5" />}
          onClick={() => onEdit(row)}
          disabled={inert}
        />
      </RequirementTooltip>
    </div>
  );
}

/** Every row may be changed: the placeholder table's chrome. */
const noRequirement = () => undefined;

function buildColumns(
  showEmployee: boolean,
  showCustomer: boolean,
  onEdit: (row: WorkTimeRow) => void,
  onDelete: (row: WorkTimeRow) => void,
  /** RBAC: what changing this row's entry needs (`useTimeEntryRequirements`); unmet, its actions are drawn disabled. */
  requirementOf: (row: WorkTimeRow) => ActionRequirement | undefined,
  employeeFilterOptions: DataTableFilterOption[] = [],
  customerFilterOptions: DataTableFilterOption[] = [],
  /** The grid layout: each action is a column of its own. Card rows keep the two buttons in one cell. */
  grid = false,
): ColumnDef<WorkTimeRow>[] {
  const actionColumns: ColumnDef<WorkTimeRow>[] = grid
    ? [
        actionColumn<WorkTimeRow>({
          id: 'delete',
          cell: ({ row }) => (
            <GridRowActionButton
              label="Delete Entry"
              icon={<TrashIcon className="h-5 w-5 text-ods-error" />}
              onClick={() => onDelete(row.original)}
              requires={requirementOf(row.original)}
            />
          ),
        }),
        actionColumn<WorkTimeRow>({
          id: 'edit',
          cell: ({ row }) => (
            <GridRowActionButton
              label="Edit Entry"
              icon={<PenEditIcon className="h-5 w-5" />}
              onClick={() => onEdit(row.original)}
              requires={requirementOf(row.original)}
            />
          ),
        }),
      ]
    : [
        {
          id: 'actions',
          header: '',
          cell: ({ row }) => (
            <EntryActionsCell
              row={row.original}
              onEdit={onEdit}
              onDelete={onDelete}
              requires={requirementOf(row.original)}
            />
          ),
          enableSorting: false,
          meta: { width: 'w-24 content-md:w-28 shrink-0 flex-none', align: 'right' },
        },
      ];

  return [
    ...(showEmployee
      ? [
          {
            ...employeeColumn,
            meta: {
              ...employeeColumn.meta,
              filter: { options: employeeFilterOptions },
            },
          },
        ]
      : []),
    timeColumn,
    ...(showCustomer
      ? [
          {
            ...customerColumn,
            meta: {
              ...customerColumn.meta,
              filter: { options: customerFilterOptions },
            },
          },
        ]
      : []),
    ticketNotesColumn,
    ...actionColumns,
  ];
}

/**
 * The key of the viewer's saved column layout. The table draws a different column set in each of its hosts (the
 * Worktime page, a customer's tab with no customer column, an employee's page with no employee column), so each set
 * keeps a layout of its own.
 */
function workTimeStorageKey(showEmployee: boolean, showCustomer: boolean): string {
  if (showEmployee && showCustomer) return 'work-time';
  if (showEmployee) return 'work-time-customer';
  if (showCustomer) return 'work-time-employee';
  return 'work-time-entries';
}

function mapUserName(
  user: { firstName?: string | null; lastName?: string | null; email?: string | null } | null | undefined,
) {
  if (!user) return null;
  const name = `${user.firstName || ''} ${user.lastName || ''}`.trim();
  return name || user.email || null;
}

interface WorkTimeTableDataProps {
  showEmployee: boolean;
  showCustomer: boolean;
  /** Deferred — the page the URL names, with its filter and search. */
  vars: QueryVars;
  /** Refetch the page on screen silently (`useRefetchPage` over `vars`): the auto-refresh tick. */
  refetch: () => Promise<unknown>;
  /** A deferred value lags the URL: the rows on screen are the previous result. */
  isPending: boolean;
  /** The table's position in the URL: footer props, the stale check, the cursor drop. */
  pager: UseCursorPagerReturn;
  /** The host's URL prefix (the auto-refresh interval sits beside the table's other params). */
  paramPrefix: string | undefined;
  onEdit: (row: WorkTimeRow) => void;
  onDelete: (row: WorkTimeRow) => void;
  /** RBAC: what changing a row's entry needs; nothing while the table is a placeholder. */
  requirementOf?: (row: WorkTimeRow) => ActionRequirement | undefined;
  employeeFilterOptions: DataTableFilterOption[];
  customerFilterOptions: DataTableFilterOption[];
  columnFilters: ColumnFiltersState;
  onColumnFiltersChange: OnChangeFn<ColumnFiltersState>;
  /** The caller allows the rich empty state here — see `WorkTimeTable`. */
  richEmptyState: boolean;
}

/**
 * The entries and the stats, under the stale-cursor boundary: a cursor the server refuses drops to the first page;
 * any other error goes up unchanged.
 */
function WorkTimeTableData(props: WorkTimeTableDataProps) {
  return (
    <StaleCursorBoundary cursor={props.vars.after} onStaleCursor={props.pager.dropCursor}>
      <WorkTimeTableDataLoading {...props} />
    </StaleCursorBoundary>
  );
}

/** Their own boundary, the whole output of its own component (the loading standard): in its scope the reader draws
 * the table pending. `contents`: the stat cards and the table stay two children of the frame, its gap between them. */
function WorkTimeTableDataLoading(props: WorkTimeTableDataProps) {
  return (
    <LoadingSuspense label="Loading work time" className="contents">
      <WorkTimeTableDataReader {...props} />
    </LoadingSuspense>
  );
}

function WorkTimeTableDataReader(props: WorkTimeTableDataProps) {
  if (useLoadingScope()) {
    return (
      <WorkTimeTableViewPending
        showEmployee={props.showEmployee}
        showCustomer={props.showCustomer}
        paramPrefix={props.paramPrefix}
      />
    );
  }
  return <WorkTimeTableDataLive {...props} />;
}

/**
 * The query container: reads the page the URL names and the stats, and renders {@link WorkTimeTableView} with them,
 * its footer and its auto-refresh.
 */
function WorkTimeTableDataLive({ vars, refetch, pager, paramPrefix, ...viewProps }: WorkTimeTableDataProps) {
  // The table's boundary gives each visit, and each Retry, a new key (`useRetryKey`).
  const retryKey = useRetryKey();
  const queryData = useLazyLoadQuery<WorkTimeTableQueryType>(workTimeTableQuery, vars, {
    fetchPolicy: 'store-and-network',
    fetchKey: retryKey,
  });
  const entries = queryData.employeeTimeEntries;
  const paged = usePagedTable({
    pager,
    pageInfo: entries.pageInfo,
    // What the server answered: an edge whose entry was just deleted still counts until the refetch answers.
    rowCount: entries.edges.length,
    prefix: paramPrefix,
    refetch,
    isPending: viewProps.isPending,
  });

  const rows = useMemo<WorkTimeRow[]>(
    () =>
      entries.edges
        .filter(edge => edge.node != null)
        .map(edge => {
          const org = edge.node.organization;
          return {
            id: edge.node.id,
            durationSeconds: Number(edge.node.durationSeconds),
            startedAt: edge.node.startedAt,
            ticketId: edge.node.ticketId ?? null,
            ticketNumber: edge.node.ticketNumber ?? null,
            ticketTitle: edge.node.ticketTitle ?? null,
            notes: edge.node.notes ?? null,
            userId: edge.node.user?.id ? (decodeGlobalId(edge.node.user.id)?.rawId ?? edge.node.user.id) : null,
            userName: mapUserName(edge.node.user),
            userStatus: edge.node.user?.status ?? null,
            userEmail: edge.node.user?.email ?? null,
            userImageUrl: getFullImageUrl(edge.node.user?.image?.imageUrl, edge.node.user?.image?.hash),
            organizationId: org?.organizationId ?? null,
            organizationName: org?.name ?? null,
            organizationEmail:
              customerContactEmail(org?.contactInformation?.contacts?.map(contact => contact?.email)) ?? null,
            organizationImageUrl: getFullImageUrl(org?.image?.imageUrl, org?.image?.hash),
          };
        }),
    [entries.edges],
  );

  return (
    <WorkTimeTableView
      {...viewProps}
      stats={queryData.employeeTimeStats}
      rows={rows}
      totalCount={entries.filteredCount}
      pager={paged.pager}
      refresh={paged.refresh}
    />
  );
}

/**
 * The stats row and the entry table, from props. The Suspense fallback renders it with no data in a loading
 * scope: the stat cards and the table draw their own loading states (a full page of rows).
 */
function WorkTimeTableView({
  showEmployee,
  showCustomer,
  stats,
  rows,
  totalCount,
  isPending,
  pager,
  refresh,
  onEdit,
  onDelete,
  requirementOf = noRequirement,
  employeeFilterOptions,
  customerFilterOptions,
  columnFilters,
  onColumnFiltersChange,
  richEmptyState,
}: Omit<WorkTimeTableDataProps, 'vars' | 'refetch' | 'pager' | 'paramPrefix'> & {
  /** The stats; null while they are read. */
  stats: WorkTimeStats | null;
  rows: WorkTimeRow[];
  totalCount?: number;
  /** The First · Prev · Next footer (`usePagedTable`); `null` while the page is read. */
  pager: CursorPagerFooterProps | null;
  /** The auto-refresh picker above the table (`usePagedTable`). */
  refresh?: AutoRefreshControlProps;
}) {
  const loading = useLoadingScope();
  // The new grid table, behind the app's one table flag; card rows while it is off. The stat cards and the filters
  // sit above the table and two of its hosts are sections of a longer page, so the page scrolls, not the table: the
  // column header pins under the filters (the frame's toolbar).
  const tableGrid = useGridTableProps(workTimeStorageKey(showEmployee, showCustomer));
  const grid = tableGrid.layout === 'grid';
  const columns = useMemo(
    () =>
      buildColumns(
        showEmployee,
        showCustomer,
        onEdit,
        onDelete,
        requirementOf,
        employeeFilterOptions,
        customerFilterOptions,
        grid,
      ),
    [showEmployee, showCustomer, onEdit, onDelete, requirementOf, employeeFilterOptions, customerFilterOptions, grid],
  );
  // In a loading scope the table holds one page of placeholder rows, drawn with the real cells.
  const loadingRows = useMemo(() => (loading ? loadingPlaceholderRows<WorkTimeRow>(PAGE_SIZE) : null), [loading]);
  const table = useDataTable<WorkTimeRow>({
    data: loadingRows ?? rows,
    columns,
    getRowId: row => row.id,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  return (
    <>
      <div className="flex flex-col gap-[var(--spacing-system-m)] content-md:flex-row">
        {STAT_CARDS.map(card => (
          <DashboardInfoCard
            key={card.title}
            className="flex-1"
            title={card.title}
            value={stats ? formatDurationLabel(Number(card.seconds(stats))) : ''}
            subValue={stats && card.entries ? `${card.entries(stats)} entries` : undefined}
            loadingShowsSubValue={!!card.entries}
            valueClassName="font-mono"
          />
        ))}
      </div>

      {/* "No work time yet" is the first page's to say, and only once the rows on screen are the URL's: an empty LATER
          page (a cursor about to be dropped) keeps the table, so First stays reachable. */}
      {!loading && richEmptyState && rows.length === 0 && !isPending && (pager?.isFirstPage ?? true) ? (
        // No footer button: the other sections link their onboarding guide here, and
        // Worktime has no guide article to link to (`ONBOARDING_GUIDE_SLUGS` has no
        // entry for it), so the block ends with the bullets.
        <EmptyState
          icon={<ClockHistoryIcon />}
          title="No work time yet"
          description="Time logged against tickets and customers — from the timer or added by hand — is collected here, with the totals above kept in step."
          actions={[
            { icon: <ClockHistoryIcon />, label: 'Log time against a ticket, a customer, or neither' },
            { icon: <Filter01ListIcon />, label: 'Filter by employee, customer, or date range' },
            { icon: <ChartDonutIcon />, label: 'Track daily totals and the average per day' },
          ]}
        />
      ) : (
        <LiveTable
          table={table}
          pageSize={PAGE_SIZE}
          itemName="result"
          totalCount={totalCount}
          emptyState={oneLineEmptyState('No work time entries for this period.')}
          isPending={isPending}
          pager={pager}
          refresh={refresh}
          loadingCells={loading}
          layout={tableGrid.layout}
          settings={tableGrid.settings}
        />
      )}
    </>
  );
}

/** {@link WorkTimeTableView} with nothing read yet: what the Suspense fallback and the loading scope render. */
interface WorkTimeTablePendingProps {
  showEmployee: boolean;
  showCustomer: boolean;
  /** The host's URL prefix: the auto-refresh interval the loading picker draws, as the loaded one does. */
  paramPrefix: string | undefined;
}

function WorkTimeTableViewPending({ showEmployee, showCustomer, paramPrefix }: WorkTimeTablePendingProps) {
  // The loaded table's row above the rows: the pager waiting and the auto-refresh picker.
  const controls = useLoadingPagedTable(paramPrefix);
  return (
    <WorkTimeTableView
      showEmployee={showEmployee}
      showCustomer={showCustomer}
      stats={null}
      rows={NO_ITEMS}
      isPending={false}
      {...controls}
      onEdit={noop}
      onDelete={noop}
      employeeFilterOptions={NO_ITEMS}
      customerFilterOptions={NO_ITEMS}
      columnFilters={NO_ITEMS}
      onColumnFiltersChange={noop}
      richEmptyState={false}
    />
  );
}

export interface WorkTimeTableProps {
  /** Scope to one employee (employee details page). Raw user id — encoded to a global id internally. */
  employeeId?: string;
  /** Scope to one customer (customer details Worktime tab). Must be the org's Relay global id. */
  organizationGlobalId?: string;
  /** Show the Employee column (who logged the time). */
  showEmployee?: boolean;
  /** Show the Customer column (which organization the time is for). */
  showCustomer?: boolean;
  /**
   * Controlled "Add Work Time" modal — the trigger lives in the page/section header.
   * Omit both to render a display-only table without an add affordance.
   */
  addWorkTimeOpen?: boolean;
  onAddWorkTimeOpenChange?: (open: boolean) => void;
  /** Pre-select + lock this customer in the "Add Work Time" modal. Memoize to keep it stable. */
  addDefaultCustomer?: { id: string; label: string; imageUrl?: string };
  /**
   * The URL prefix of the table's params, where its host shares the URL with other tables (a customer's tabs: `wt` →
   * `wtSearch`, `wtFrom`, `wtCursor`, …). Omitted, the params keep their plain names (`search`, `from`, `cursor`, …).
   */
  paramPrefix?: string;
}

/**
 * The filters above the table: one frame, drawn by the loading form and the loaded one. A `DataTable.Frame`: the
 * filters (its toolbar, a direct child) pin over the rows as the page scrolls, and the column header pins under them.
 */
const WORK_TIME_FRAME_CLASS = 'flex flex-col gap-[var(--spacing-system-l)]';

/**
 * The filters with nothing typed and the table in its loading state: what the component is in a loading scope,
 * where it reads nothing (no option lists, no entries).
 */
function WorkTimeTablePending(props: WorkTimeTablePendingProps) {
  return (
    <DataTable.Frame className={WORK_TIME_FRAME_CLASS}>
      <WorkTimeFilters search="" onSearchChange={noop} range={undefined} onRangeChange={noop} />
      <WorkTimeTableViewPending {...props} />
    </DataTable.Frame>
  );
}

/** The search box and the date range above the table: the toolbar of the frame around it. */
function WorkTimeFilters({
  search,
  onSearchChange,
  range,
  onRangeChange,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  range: DateRange | undefined;
  onRangeChange: (range: DateRange | undefined) => void;
}) {
  return (
    <DataTable.Frame.Toolbar className="flex flex-col gap-[var(--spacing-system-m)] content-md:flex-row content-md:items-start">
      <Input
        userValue
        value={search}
        onChange={e => onSearchChange(e.target.value)}
        placeholder="Search for Work Time"
        startAdornment={<SearchIcon className="h-4 w-4 content-md:h-6 content-md:w-6" />}
        className="w-full content-md:flex-1"
      />
      <DatePicker
        mode="range"
        value={range}
        onChange={onRangeChange}
        formatDate={formatDate}
        numberOfMonths={2}
        placeholder="Select dates"
        className="content-md:w-[276px]"
      />
    </DataTable.Frame.Toolbar>
  );
}

/**
 * Stats + search/date filters + paged time-entry table (First · Prev · Next, the cursor in
 * the URL) + edit/delete (and optional add) modals. Shared by the employee details page
 * (single employee), the tenant Worktime page (all users, Employee + Customer columns), and
 * the customer details Worktime tab (one customer, Employee column, its params under
 * `paramPrefix`). The header/title and the "Add Work Time" trigger are owned by the caller;
 * this owns the data and the modals. In a loading scope it draws its own loading state and
 * reads nothing.
 */
export function WorkTimeTable(props: WorkTimeTableProps) {
  const scoped = useLoadingScope();
  // While the table flag is read the table draws its loading state: it never draws one layout and swaps to the other.
  const flagLoading = useTableGridGate() === 'loading';
  if (scoped || flagLoading) {
    return (
      <LoadingWhen loading>
        <WorkTimeTablePending
          showEmployee={!!props.showEmployee}
          showCustomer={!!props.showCustomer}
          paramPrefix={props.paramPrefix}
        />
      </LoadingWhen>
    );
  }
  return <LiveWorkTimeTable {...props} />;
}

function LiveWorkTimeTable({
  employeeId,
  organizationGlobalId,
  showEmployee = false,
  showCustomer = false,
  addWorkTimeOpen,
  onAddWorkTimeOpenChange,
  addDefaultCustomer,
  paramPrefix,
}: WorkTimeTableProps) {
  const { toast } = useToast();
  // RBAC: other people's entries only for the Owner and Admins, one's own with Time entries Manage (`TimeEntryAccess`):
  // a row the person may not change draws its actions disabled with the reason, and only the Owner and Admins pick the
  // employee of an entry.
  const { entryOf, forEveryone } = useTimeEntryRequirements();
  const rowRequirement = (row: WorkTimeRow) => entryOf(row.userId);

  // A change to the search, the dates or a funnel drops the pager's cursor in the SAME URL write (one history entry on
  // page 2+, so Back returns to the old view).
  const { params, setParam, setParams } = useApiParams(
    {
      search: { type: 'string', default: '' },
      employeeIds: { type: 'array', default: [] },
      organizationIds: { type: 'array', default: [] },
      from: { type: 'string', default: '' },
      to: { type: 'string', default: '' },
    },
    { prefix: paramPrefix, resetKeys: CURSOR_PAGER_KEYS, resetHistory: 'push' },
  );
  const pager = useCursorPager({
    prefix: paramPrefix,
    pageSize: PAGE_SIZE,
    ...PAGED_LISTS.timeEntries,
    resetOn: JSON.stringify(params),
  });
  // The box keeps the typed search; the shared hook debounces it into the URL, which is what the query reads.
  const { search, setSearch } = useSearchParam(params.search, value => setParam('search', value), 300);

  // The picker's own range, so a half-picked range (a start, no end yet) stays drawn while the URL catches up. The
  // query reads the URL's range below, never this one: the URL write that carries new dates drops the cursor in the
  // same navigation, so the two never meet in one request.
  const [range, setRangeState] = useState<DateRange | undefined>(() => rangeFromParams(params.from, params.to));
  const setRange = useCallback(
    (next: DateRange | undefined) => {
      setRangeState(next);
      setParams({ from: formatDayParam(next?.from), to: formatDayParam(next?.to) });
    },
    [setParams],
  );
  // Adopt an externally-changed range (back/forward, a shared link) into the picker during render.
  const [lastParams, setLastParams] = useState({ from: params.from, to: params.to });
  if (params.from !== lastParams.from || params.to !== lastParams.to) {
    setLastParams({ from: params.from, to: params.to });
    if ((formatDayParam(range?.from) ?? '') !== params.from || (formatDayParam(range?.to) ?? '') !== params.to) {
      setRangeState(rangeFromParams(params.from, params.to));
    }
  }
  const urlRange = useMemo(() => rangeFromParams(params.from, params.to), [params.from, params.to]);

  const [editTarget, setEditTarget] = useState<ManualEntryEditTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkTimeRow | null>(null);

  const [deleteEntry, isDeleting] = useMutation<DeleteTimeEntryMutationType>(deleteTimeEntryMutation);

  const employeeFilterIds = params.employeeIds;
  const customerFilterIds = params.organizationIds;

  // The header filter has no search box: the filtered-by employees are asked for by id, so a selection past
  // the first page keeps its row.
  const { options: employeeOptionsRaw } = useAssigneeOptions({
    enabled: showEmployee,
    selectedIds: employeeFilterIds,
    pageSize: ASSIGNEE_FILTER_PAGE_SIZE,
  });
  const { options: customerOptionsRaw } = useOrganizationOptions('', showCustomer);

  const employeeFilterOptions = useMemo<DataTableFilterOption[]>(
    () => employeeOptionsRaw.map(option => ({ id: option.value, label: option.label, value: option.value })),
    [employeeOptionsRaw],
  );
  const customerFilterOptions = useMemo<DataTableFilterOption[]>(
    () => customerOptionsRaw.map(option => ({ id: option.value, label: option.label, value: option.value })),
    [customerOptionsRaw],
  );

  const columnFilters = useMemo<ColumnFiltersState>(
    () => [
      ...(employeeFilterIds.length ? [{ id: 'employee', value: employeeFilterIds }] : []),
      ...(customerFilterIds.length ? [{ id: 'customer', value: customerFilterIds }] : []),
    ],
    [employeeFilterIds, customerFilterIds],
  );

  const onColumnFiltersChange = useCallback<OnChangeFn<ColumnFiltersState>>(
    updater => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      const byId = Object.fromEntries(next.map(entry => [entry.id, entry.value as string[]]));
      setParams({ employeeIds: byId.employee ?? [], organizationIds: byId.customer ?? [] });
    },
    [columnFilters, setParams],
  );

  // The rich empty state means "this workspace has logged no time at all", so it is
  // suppressed in the two scoped mountings (an employee's details, a customer's tab)
  // and whenever a search, date range or column filter is narrowing the list: an empty
  // result under a query is not an empty section, and it keeps the plain message that
  // says which period came back empty.
  const richEmptyState =
    !employeeId &&
    !organizationGlobalId &&
    !params.search &&
    !urlRange?.from &&
    employeeFilterIds.length === 0 &&
    customerFilterIds.length === 0;

  // Memoized for its identity, not for speed: `useDeferredQuery` tells a pending refetch by comparing references.
  const filter = useMemo<WorkTimeFilter>(() => {
    const dateRange = urlRange?.from ? toInstantRange(urlRange.from, urlRange.to ?? urlRange.from) : null;
    const employeeIds = employeeId
      ? [ensureGlobalIdForType('User', employeeId)]
      : employeeFilterIds.length
        ? employeeFilterIds.map(id => ensureGlobalIdForType('User', id))
        : null;
    const organizationIds = organizationGlobalId
      ? [organizationGlobalId]
      : customerFilterIds.length
        ? customerFilterIds.map(id => toOrganizationGlobalId(id)).filter((id): id is string => id != null)
        : null;
    return {
      employeeIds,
      organizationIds,
      startedFrom: dateRange?.startedFrom ?? null,
      startedTo: dateRange?.startedTo ?? null,
    };
  }, [employeeId, organizationGlobalId, employeeFilterIds, customerFilterIds, urlRange]);

  // Deferred, page included: a filter, search or page move keeps the current rows on screen (dimmed) while the next
  // ones are read, instead of dropping the table to its loading state.
  const { deferredFilters, deferredSearch, deferredPage, isPending } = useDeferredQuery(
    filter,
    params.search,
    pager.variables,
  );
  // One page per request, its cursor in the URL, read forward or back. Memoized for its identity: the page refetch
  // below is built on it, and the timer's subscription depends on that.
  const vars = useMemo<QueryVars>(
    () => ({ filter: deferredFilters, search: deferredSearch || null, ...deferredPage }),
    [deferredFilters, deferredSearch, deferredPage],
  );

  // An entry added, edited or deleted here, or by the timer elsewhere, reads the page on screen again (the stats with
  // it): the page has no connection to edit in place. A failed refetch keeps the page as it was; the next one, or the
  // auto-refresh, corrects it.
  const refetch = useRefetchPage<WorkTimeTableQueryType>(workTimeTableQuery, vars);
  const refetchPage = useCallback(() => {
    refetch().catch(noop);
  }, [refetch]);

  useEffect(
    () =>
      subscribeTimeEntriesChanged(changedUserId => {
        if (!employeeId || changedUserId === employeeId) refetchPage();
      }),
    [employeeId, refetchPage],
  );

  const handleConfirmDelete = useCallback(() => {
    if (!deleteTarget) return;
    deleteEntry({
      variables: { id: deleteTarget.id },
      // The record leaves the store at once (the timer's recent entries read it too); the page is read again for the
      // entry that moves up into it and for the totals.
      updater: makeDeleteTimeEntryUpdater(deleteTarget.id),
      onCompleted: () => {
        toast({ title: 'Time entry deleted', variant: 'success' });
        setDeleteTarget(null);
        refetchPage();
      },
      onError: err => {
        toast({ title: 'Failed to delete time entry', description: err.message, variant: 'destructive' });
      },
    });
  }, [deleteTarget, deleteEntry, refetchPage, toast]);

  return (
    <DataTable.Frame className={WORK_TIME_FRAME_CLASS}>
      <WorkTimeFilters search={search} onSearchChange={setSearch} range={range} onRangeChange={setRange} />

      <ContentErrorBoundary label="WorkTimeTable" message="Couldn't load work time entries.">
        <WorkTimeTableData
          showEmployee={showEmployee}
          showCustomer={showCustomer}
          vars={vars}
          refetch={refetch}
          isPending={isPending}
          pager={pager}
          paramPrefix={paramPrefix}
          onEdit={setEditTarget}
          onDelete={setDeleteTarget}
          requirementOf={rowRequirement}
          employeeFilterOptions={employeeFilterOptions}
          customerFilterOptions={customerFilterOptions}
          columnFilters={columnFilters}
          onColumnFiltersChange={onColumnFiltersChange}
          richEmptyState={richEmptyState}
        />
      </ContentErrorBoundary>

      {onAddWorkTimeOpenChange && (
        <ManualEntryModal
          isOpen={!!addWorkTimeOpen}
          onClose={() => onAddWorkTimeOpenChange(false)}
          userId={employeeId}
          selectableUser={!employeeId && forEveryone}
          defaultCustomer={addDefaultCustomer}
          onSuccess={refetchPage}
        />
      )}
      <ManualEntryModal
        isOpen={!!editTarget}
        entry={editTarget}
        userId={employeeId}
        selectableUser={!employeeId && forEveryone}
        onClose={() => setEditTarget(null)}
        onSuccess={refetchPage}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={open => {
          if (!open) setDeleteTarget(null);
        }}
        title="Delete Entry"
        description={
          deleteTarget ? (
            <>
              <span className="text-ods-error">{formatDurationLabel(deleteTarget.durationSeconds)}</span> logged on{' '}
              <span className="text-ods-error">{formatDate(deleteTarget.startedAt)}</span> will be permanently removed
              and subtracted from totals.
            </>
          ) : null
        }
        confirmLabel="Delete Entry"
        variant="destructive"
        isPending={isDeleting}
        pendingLabel="Deleting..."
        onConfirm={handleConfirmDelete}
      />
    </DataTable.Frame>
  );
}
