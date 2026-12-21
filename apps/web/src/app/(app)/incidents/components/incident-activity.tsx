'use client';

import { LoadError } from '@flamingo-stack/openframe-frontend-core';
import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  AnnouncedLoadingScope,
  type ColumnDef,
  DataTable,
  type Row,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useCursorPager } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { formatAuditUtcTime } from '@/app/(app)/logs-page/audit/lib/audit-time';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable } from '@/app/components/shared/live-table';
import { SectionLoadError } from '@/app/components/shared/section-load-error';
import { INVALID_CURSOR } from '@/app/components/shared/stale-cursor-boundary';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import { useLoadingPagedTable } from '@/app/hooks/use-paged-table';
import { useQueryPage } from '@/app/hooks/use-query-page';
import { apiClient } from '@/lib/api-client';
import { PAGED_LISTS } from '@/lib/paged-lists';
import { sessionPollsAllowed } from '@/lib/session-poll';
import { useIncident } from '../hooks/use-incident';
import { incidentQueryKeys } from '../utils/query-keys';

interface IncidentActivityEvent {
  eventId: string;
  occurredAt: string;
  action: string;
  actionLabel: string;
  actorName: string;
  deviceName: string | null;
  /**
   * What the label cannot say; null for most actions. A customer email's: to whom and from which mailbox it went, and
   * for one not sent, why (saas-api `IncidentEmailSummary`). Its three actions (`insight_group.customer_email.send`,
   * `.unconfirmed`, `.fail`) are all recorded as SUCCESS: the action, and so its label, is what tells them apart.
   */
  summary: string | null;
}

interface IncidentActivityPage {
  events: IncidentActivityEvent[];
  nextCursor: string | null;
}

export interface ActivityRefreshRequest {
  groupId: string;
  requestedAt: number;
}

/** A row as its cells read it; every field but `id` is absent on a loading row. */
interface ActivityRow {
  id: string;
  time?: string;
  action?: string;
  /** The second line: the device the action was on, or the event's summary. */
  detail?: string;
  actor?: string;
}

/** saas-api answers 20 events a page (`IncidentReportHistoryReader.ACTIVITY_PAGE_SIZE`) and takes no page size. */
const ACTIVITY_PAGE_SIZE = 20;
/** The pager's URL prefix: the details page also carries `id`, `tab` and overlay params. */
const ACTIVITY_PREFIX = 'activity';
const ACTIVITY_TABLE_KEY = 'incident-activity';
/** Waits for Pinot to index an audit event after the action succeeds. */
const ACTIVITY_REFRESH_DELAYS = [1200, 3000, 6500, 12000];
const ACTIVITY_LOADING_LABEL = 'Loading incident activity';
const ACTIVITY_LOAD_ERROR = "Couldn't load incident activity.";

const ACTIVITY_COLUMNS = {
  time: { id: 'time', header: 'Time', width: 'w-64 shrink-0', hideAt: 'md' },
  action: { id: 'action', header: 'Action', width: 'flex-1 min-w-0' },
  by: { id: 'by', header: 'By', width: 'w-56 shrink-0', hideAt: 'md' },
} satisfies Record<string, TableSkeletonColumn>;

type Cell = { row: Row<ActivityRow> };

const COLUMNS: ColumnDef<ActivityRow>[] = [
  {
    id: ACTIVITY_COLUMNS.time.id,
    header: ACTIVITY_COLUMNS.time.header,
    cell: ({ row }: Cell) => <DataTable.Cell text={row.original.time ?? ''} />,
    enableSorting: false,
    size: 260,
    meta: liveColumnMeta(ACTIVITY_COLUMNS.time),
  },
  {
    id: ACTIVITY_COLUMNS.action.id,
    header: ACTIVITY_COLUMNS.action.header,
    cell: ({ row }: Cell) => <DataTable.Cell text={row.original.action ?? ''} secondary={row.original.detail} />,
    enableSorting: false,
    size: 440,
    meta: liveColumnMeta(ACTIVITY_COLUMNS.action, { gridSecondLine: true }),
  },
  {
    id: ACTIVITY_COLUMNS.by.id,
    header: ACTIVITY_COLUMNS.by.header,
    cell: ({ row }: Cell) => <DataTable.Cell text={row.original.actor ?? ''} />,
    enableSorting: false,
    size: 220,
    meta: liveColumnMeta(ACTIVITY_COLUMNS.by),
  },
];

const getRowId = (row: ActivityRow) => row.id;

async function readActivity(groupId: string, after: string | null, signal: AbortSignal) {
  const cursorQuery = after ? `?${new URLSearchParams({ after })}` : '';
  const response = await apiClient.get<IncidentActivityPage>(
    `/api/v1/incidents/${encodeURIComponent(groupId)}/activity${cursorQuery}`,
    { signal },
  );
  if (!response.ok) {
    const failure = new Error(response.error || ACTIVITY_LOAD_ERROR);
    // saas-api answers this endpoint with 400 only for an `after` it cannot read: useQueryPage then reads page 1.
    throw after && response.status === 400 ? Object.assign(failure, { code: INVALID_CURSOR }) : failure;
  }
  const activityPage = response.data;
  if (activityPage == null || !Array.isArray(activityPage.events)) throw new Error(ACTIVITY_LOAD_ERROR);
  return activityPage;
}

function toActivityRow({
  eventId,
  occurredAt,
  actionLabel,
  actorName,
  deviceName,
  summary,
}: IncidentActivityEvent): ActivityRow {
  return {
    id: eventId,
    time: formatAuditUtcTime(occurredAt),
    action: actionLabel,
    detail: deviceName ?? summary ?? undefined,
    actor: actorName,
  };
}

/** The table while the first page is read: the pager waiting, the auto-refresh picker, the real cells' placeholders. */
function ActivityTableLoading() {
  const tableGrid = useTableGrid(ACTIVITY_TABLE_KEY);
  const controls = useLoadingPagedTable(ACTIVITY_PREFIX);
  return (
    <LiveTable
      {...tableGrid}
      columns={COLUMNS}
      pageSize={ACTIVITY_PAGE_SIZE}
      stickyHeader={false}
      itemName="event"
      {...controls}
    />
  );
}

function IncidentActivityHistory({
  groupId,
  refreshRequest,
}: {
  groupId: string;
  refreshRequest?: ActivityRefreshRequest;
}) {
  const subscriptionOpen = useSubscriptionOpen();
  const queryClient = useQueryClient();
  const tableGrid = useTableGrid(ACTIVITY_TABLE_KEY);
  const pager = useCursorPager({
    prefix: ACTIVITY_PREFIX,
    pageSize: ACTIVITY_PAGE_SIZE,
    ...PAGED_LISTS.incidentActivity,
  });
  const history = useQueryPage({
    queryKey: incidentQueryKeys.activity(groupId),
    pager,
    fetchPage: (page, signal) => readActivity(groupId, page.after, signal),
    pageInfo: page => ({ hasNextPage: page.nextCursor != null, endCursor: page.nextCursor }),
    rowCount: page => page.events.length,
    enabled: subscriptionOpen,
    prefix: ACTIVITY_PREFIX,
    // A return to the tab reads the page again: an action taken on Overview is listed here.
    staleTime: 0,
  });
  // A manual memo on purpose: TanStack compares `data` by identity.
  const rows = useMemo(() => history.data?.events.map(toActivityRow) ?? [], [history.data]);
  const table = useDataTable<ActivityRow>({ data: rows, columns: COLUMNS, getRowId, enableSorting: false });

  useEffect(() => {
    const shouldRefreshActivity = subscriptionOpen && refreshRequest != null && refreshRequest.groupId === groupId;
    if (!shouldRefreshActivity) return undefined;

    const elapsed = Date.now() - refreshRequest.requestedAt;
    const timers = ACTIVITY_REFRESH_DELAYS.filter(delay => delay >= elapsed).map(delay =>
      window.setTimeout(
        () => {
          if (sessionPollsAllowed()) {
            void queryClient.refetchQueries({ queryKey: incidentQueryKeys.activity(groupId), type: 'active' });
          }
        },
        Math.max(0, delay - elapsed),
      ),
    );
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [groupId, queryClient, refreshRequest, subscriptionOpen]);

  if (history.isLoading) {
    return (
      <AnnouncedLoadingScope label={ACTIVITY_LOADING_LABEL}>
        <ActivityTableLoading />
      </AnnouncedLoadingScope>
    );
  }
  if (history.error && rows.length === 0) {
    return <LoadError message={ACTIVITY_LOAD_ERROR} onRetry={() => void history.refetch()} />;
  }
  return (
    <div className="flex flex-col">
      {history.error && <SectionLoadError message={ACTIVITY_LOAD_ERROR} onRetry={() => void history.refetch()} />}
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={ACTIVITY_PAGE_SIZE}
        stickyHeader={false}
        itemName="event"
        isPending={history.isPending}
        emptyState={oneLineEmptyState('No actions have been recorded for this incident.')}
        pager={history.pager}
        refresh={history.refresh}
      />
    </div>
  );
}

interface IncidentActivityProps {
  incidentId: string;
  refreshRequest?: ActivityRefreshRequest;
}

function IncidentActivityReader(props: IncidentActivityProps) {
  if (useLoadingScope()) return <ActivityTableLoading />;
  return <IncidentActivityLive {...props} />;
}

function IncidentActivityLive({ incidentId, refreshRequest }: IncidentActivityProps) {
  const { insightGroupId } = useIncident(incidentId);
  if (!insightGroupId) return null;
  return <IncidentActivityHistory groupId={insightGroupId} refreshRequest={refreshRequest} />;
}

function IncidentActivityBoundary(props: IncidentActivityProps) {
  return (
    <LoadingSuspense label={ACTIVITY_LOADING_LABEL}>
      <IncidentActivityReader {...props} />
    </LoadingSuspense>
  );
}

export function IncidentActivity(props: IncidentActivityProps) {
  return (
    // A paged list in the app's table layout, as the devices list is. A tab of a details page: the page scrolls.
    <TableLayoutScope>
      <IncidentActivityBoundary {...props} />
    </TableLayoutScope>
  );
}

/** What Was Done on a grouped incident's page, which knows its raw group id without reading a finding. */
export function IncidentGroupActivity({
  groupId,
  refreshRequest,
}: {
  groupId: string;
  refreshRequest?: ActivityRefreshRequest;
}) {
  const scoped = useLoadingScope();
  return (
    <TableLayoutScope>
      {scoped ? (
        <ActivityTableLoading />
      ) : (
        <IncidentActivityHistory groupId={groupId} refreshRequest={refreshRequest} />
      )}
    </TableLayoutScope>
  );
}
