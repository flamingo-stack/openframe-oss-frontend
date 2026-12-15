'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  AnnouncedLoadingScope,
  Button,
  type ColumnDef,
  DataTable,
  type DataTableInfiniteFooterProps,
  type Row,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useContentMdUp } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { oneLineEmptyState } from '@/app/components/shared/empty-state';
import { LiveTable } from '@/app/components/shared/live-table';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { TableLayoutScope, type TableGridProps, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useSubscriptionOpen } from '@/app/components/subscription-lock/subscription-guard';
import type { TableLayout } from '@/app/hooks/use-table-layout';
import { apiClient } from '@/lib/api-client';
import { formatUtcDateTimeWithSeconds } from '@/lib/format-date';
import { sessionPollMeta, sessionPollsAllowed, sessionRetry } from '@/lib/session-poll';
import { useIncident } from '../hooks/use-incident';

interface IncidentActivityEvent {
  eventId: string;
  occurredAt: string;
  action: string;
  actionLabel: string;
  actorName: string;
  deviceName: string | null;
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
  device?: string;
  actor?: string;
}

/** Waits for Pinot to index an audit event after the action succeeds. */
const ACTIVITY_REFRESH_DELAYS = [0, 1200, 3000, 6500, 12000];
const ACTIVITY_LOADING_LABEL = 'Loading incident activity';
const ACTIVITY_SKELETON_ROWS = 3;

const ACTIVITY_COLUMNS = {
  time: { id: 'time', header: 'Time', width: 'w-64 shrink-0' },
  action: { id: 'action', header: 'Action', width: 'flex-1 min-w-0' },
  by: { id: 'by', header: 'By', width: 'w-56 shrink-0' },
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
    cell: ({ row }: Cell) => <DataTable.Cell text={row.original.action ?? ''} secondary={row.original.device} />,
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

/**
 * Card rows under 720px of content: the three columns would leave Action no width, so one column carries the row, its
 * details below. The grid scrolls sideways instead and keeps its columns.
 */
const NARROW_COLUMNS: ColumnDef<ActivityRow>[] = [
  {
    id: ACTIVITY_COLUMNS.action.id,
    header: ACTIVITY_COLUMNS.action.header,
    cell: ({ row }: Cell) => (
      <DataTable.Cell
        text={row.original.action ?? ''}
        secondary={[row.original.device, row.original.time, row.original.actor].filter(Boolean).join(' · ')}
      />
    ),
    enableSorting: false,
    meta: liveColumnMeta(ACTIVITY_COLUMNS.action, { gridSecondLine: true }),
  },
];

const ACTIVITY_TABLE_KEY = 'incident-activity';

function useActivityColumns(layout: TableLayout) {
  const contentMdUp = useContentMdUp();
  return layout === 'cards' && contentMdUp === false ? NARROW_COLUMNS : COLUMNS;
}

const getRowId = (row: ActivityRow) => row.id;

async function readActivity(groupId: string, after: string | null, signal: AbortSignal) {
  const cursorQuery = after ? `?${new URLSearchParams({ after })}` : '';
  const response = await apiClient.get<IncidentActivityPage>(
    `/api/v1/incidents/${encodeURIComponent(groupId)}/activity${cursorQuery}`,
    { signal },
  );
  const activityPage = response.ok ? response.data : undefined;
  const hasActivityPage = activityPage != null && Array.isArray(activityPage.events);
  if (!hasActivityPage) {
    throw new Error('Could not load incident activity.');
  }
  return activityPage;
}

/** Pages can overlap while Pinot indexes new events: the first copy of an event wins. */
function toActivityRows(events: IncidentActivityEvent[]): ActivityRow[] {
  const rows = new Map<string, ActivityRow>();
  for (const { eventId, occurredAt, actionLabel, actorName, deviceName } of events) {
    if (rows.has(eventId)) continue;
    rows.set(eventId, {
      id: eventId,
      time: `${formatUtcDateTimeWithSeconds(occurredAt)} UTC`,
      action: actionLabel,
      device: deviceName ?? undefined,
      actor: actorName,
    });
  }
  return [...rows.values()];
}

function ActivityTableLoading() {
  const tableGrid = useTableGrid(ACTIVITY_TABLE_KEY);
  const columns = useActivityColumns(tableGrid.layout);
  return (
    <LiveTable
      {...tableGrid}
      columns={columns}
      skeletonRows={ACTIVITY_SKELETON_ROWS}
      stickyHeader={false}
      showRowCount={false}
    />
  );
}

interface ActivityTableProps {
  rows: ActivityRow[];
  footer: Omit<DataTableInfiniteFooterProps, 'skeletonRows'>;
}

function ActivityTable(props: ActivityTableProps) {
  const tableGrid = useTableGrid(ACTIVITY_TABLE_KEY);
  const columns = useActivityColumns(tableGrid.layout);
  // A row redraws only when its data changes, never for new columns: a layout change mounts a new table.
  return (
    <ActivityTableWith
      key={columns === NARROW_COLUMNS ? 'narrow' : 'wide'}
      tableGrid={tableGrid}
      columns={columns}
      {...props}
    />
  );
}

function ActivityTableWith({
  rows,
  footer,
  tableGrid,
  columns,
}: ActivityTableProps & { tableGrid: TableGridProps; columns: ColumnDef<ActivityRow>[] }) {
  const table = useDataTable<ActivityRow>({ data: rows, columns, getRowId, enableSorting: false });
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      skeletonRows={ACTIVITY_SKELETON_ROWS}
      stickyHeader={false}
      showRowCount={false}
      emptyState={oneLineEmptyState('No actions have been recorded for this incident.')}
      footer={footer}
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
  const history = useInfiniteQuery({
    queryKey: ['incident-activity', groupId],
    queryFn: ({ pageParam, signal }) => readActivity(groupId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last, _pages, _lastParam, pageParams) =>
      last.nextCursor && !pageParams.includes(last.nextCursor) ? last.nextCursor : null,
    enabled: subscriptionOpen,
    staleTime: 0,
    retry: sessionRetry(1),
    meta: sessionPollMeta,
  });
  const { refetch } = history;
  // A manual memo on purpose: TanStack compares `data` by identity.
  const rows = useMemo(() => toActivityRows(history.data?.pages.flatMap(page => page.events) ?? []), [history.data]);

  useEffect(() => {
    const shouldRefreshActivity = subscriptionOpen && refreshRequest != null && refreshRequest.groupId === groupId;
    if (!shouldRefreshActivity) return undefined;

    const elapsed = Date.now() - refreshRequest.requestedAt;
    const timers = ACTIVITY_REFRESH_DELAYS.filter(delay => delay >= elapsed || delay === 0).map(delay =>
      window.setTimeout(
        () => {
          if (sessionPollsAllowed()) void refetch({ cancelRefetch: false });
        },
        Math.max(0, delay - elapsed),
      ),
    );
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
    };
  }, [groupId, refetch, refreshRequest, subscriptionOpen]);

  if (history.isPending) {
    return (
      <AnnouncedLoadingScope label={ACTIVITY_LOADING_LABEL}>
        <ActivityTableLoading />
      </AnnouncedLoadingScope>
    );
  }

  const failed = history.isError && !history.isFetchNextPageError;
  return (
    <div className="flex flex-col gap-[var(--spacing-system-m)]">
      {failed && (
        <div className="flex items-center gap-[var(--spacing-system-m)]">
          <p role="alert" className="text-ods-text-primary">
            Could not load incident activity.
          </p>
          <Button
            type="button"
            variant="outline"
            size="small"
            loading={history.isFetching}
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </div>
      )}
      {!(failed && rows.length === 0) && (
        <ActivityTable
          rows={rows}
          footer={{
            // A next page started during a refresh refetch would cancel it, and the event the refresh waits for with it.
            hasNextPage: history.hasNextPage && !history.isRefetching,
            isFetchingNextPage: history.isFetchingNextPage,
            onLoadMore: () => void history.fetchNextPage(),
          }}
        />
      )}
      {history.isFetchNextPageError && (
        <p role="alert" className="text-ods-text-primary">
          Could not load more incident activity.
        </p>
      )}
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

export function IncidentActivity(props: IncidentActivityProps) {
  return (
    // Its layout follows the app's table flag, as the devices list does. A tab of a details page: the page scrolls.
    <TableLayoutScope>
      <LoadingSuspense label={ACTIVITY_LOADING_LABEL}>
        <IncidentActivityReader {...props} />
      </LoadingSuspense>
    </TableLayoutScope>
  );
}
