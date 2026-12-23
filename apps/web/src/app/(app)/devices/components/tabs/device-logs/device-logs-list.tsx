'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { ClipboardListIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  DataTable,
  type DataTableBodyProps,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useToast } from '@flamingo-stack/openframe-frontend-core/hooks';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useCallback, useMemo, useState } from 'react';
import { fetchQuery, graphql, useLazyLoadQuery, usePaginationFragment, useRelayEnvironment } from 'react-relay';
import type { deviceLogsList_query$data, deviceLogsList_query$key } from '@/__generated__/deviceLogsList_query.graphql';
import type { deviceLogsListPaginationQuery } from '@/__generated__/deviceLogsListPaginationQuery.graphql';
import type { deviceLogsListQuery, deviceLogsListQuery$variables } from '@/__generated__/deviceLogsListQuery.graphql';
import { SectionLoadError, useRetryKey } from '@/app/components/shared';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { useDeviceLogsLiveTail } from '../../../hooks/use-device-logs-live-tail';
import { useIsAtTop } from '../../../hooks/use-is-at-top';
import { uniqueRowKeys } from '../../../utils/device-log-time';
import { deviceLogColumns, type DeviceLogRow } from './device-log-columns';
import { type DeviceLogEntry, toDeviceLogEntry } from './device-log-entry';

const PAGE_SIZE = 100;

export type DeviceLogsFilter = NonNullable<deviceLogsListQuery$variables['filter']>;

// `machineIds` / `organizationIds` omitted (null) is every device / every customer
// in the tenant; an empty list is a request the API rejects, so callers hand over
// undefined instead of [].
const deviceLogsListQueryNode = graphql`
  query deviceLogsListQuery(
    $machineIds: [String!]
    $organizationIds: [String!]
    $filter: DeviceLogFilterInput
    $first: Int!
    $after: String
  ) {
    ...deviceLogsList_query
      @arguments(
        machineIds: $machineIds
        organizationIds: $organizationIds
        filter: $filter
        first: $first
        after: $after
      )
  }
`;

// Keyed on the devices, the customers and the filter: cursors belong to the filter that made them.
const deviceLogsListFragment = graphql`
  fragment deviceLogsList_query on Query
  @refetchable(queryName: "deviceLogsListPaginationQuery")
  @argumentDefinitions(
    machineIds: { type: "[String!]" }
    organizationIds: { type: "[String!]" }
    filter: { type: "DeviceLogFilterInput" }
    first: { type: "Int!" }
    after: { type: "String" }
  ) {
    deviceLogs(
      machineIds: $machineIds
      organizationIds: $organizationIds
      filter: $filter
      first: $first
      after: $after
    ) @connection(key: "deviceLogsList_deviceLogs", filters: ["machineIds", "organizationIds", "filter"]) {
      edges {
        cursor
        node {
          ...deviceLogEntry_entry
        }
      }
    }
  }
`;

interface DeviceLogsListProps {
  /** The devices to read, 1-50; omitted = every device in the tenant. Never an empty list. */
  machineIds?: readonly string[];
  /** The customers to read, 1-50, intersected with `machineIds`; omitted = every customer. Never an empty list. */
  organizationIds?: readonly string[];
  filter: DeviceLogsFilter;
  /**
   * The one device the list belongs to; omitted on a multi-device list, which draws a Device column (see
   * `deviceLogColumns`).
   */
  deviceHostname?: string;
  /** The rows lag the controls while a filter change is in flight. */
  isPending: boolean;
  /** How often the head of the list is re-read: the auto-refresh picker's interval; null when it is off. */
  refreshMs: number | null;
  hasFilters: boolean;
  onResetFilters: () => void;
  /** The empty state's second line; the default speaks of the range and filters. */
  emptyDescription?: string;
  /** The row open in the Log Details drawer, by its row id; null when the drawer is closed. */
  selectedKey: string | null;
  onSelect: (key: string, entry: DeviceLogEntry) => void;
  /**
   * The list's identity (its filter): a new one remounts the list INSIDE its boundary, so a filter change in a
   * transition keeps the rows on screen. A `key` on `DeviceLogsList` itself would remount the boundary too.
   */
  listKey?: string;
}

const NO_ROWS: DeviceLogRow[] = [];

type DeviceLogNode = deviceLogsList_query$data['deviceLogs']['edges'][number]['node'];

const rowsByNode = new WeakMap<DeviceLogNode, DeviceLogRow>();

/**
 * The line's row, the same object while its node is: Relay keeps an unchanged node's identity when a page arrives,
 * and the table draws again only the rows whose object changed. Without it each older page redrew every line read.
 */
function deviceLogRow(node: DeviceLogNode, id: string): DeviceLogRow {
  const known = rowsByNode.get(node);
  if (known?.id === id) return known;
  const row = { ...toDeviceLogEntry(node), id };
  rowsByNode.set(node, row);
  return row;
}

/**
 * The list, newest first, as a table; older pages on scroll, the head re-read by the live tail. Remounted per filter
 * (`listKey`). With its own boundary: in its scope the reader draws the table's own loading rows. Its layout (cards or
 * grid) is the `TableLayoutScope` above it.
 *
 * Every filter is a visit of its own, read under a key of its own: a filter picked again after another would take the
 * answer its first visit left behind (docs/agents/relay.md, "A key per visit"). Counted here, above the Suspense, where
 * the count outlives a list that is still loading. An error boundary per filter would sit under the Suspense, to keep
 * the old rows on screen, and get another key each time the loading list is tried again.
 */
export function DeviceLogsList({ listKey, ...props }: DeviceLogsListProps) {
  const [visit, setVisit] = useState({ listKey, count: 0 });
  if (visit.listKey !== listKey) setVisit({ listKey, count: visit.count + 1 });

  return (
    <LoadingSuspense label="Loading logs">
      <DeviceLogsListReader key={listKey} visit={visit.count} {...props} />
    </LoadingSuspense>
  );
}

interface DeviceLogsVisitProps extends Omit<DeviceLogsListProps, 'listKey'> {
  /** Which visit of a filter this is: a part of the read's key. */
  visit: number;
}

/**
 * In a loading scope (the device has not answered, the table flag or its boundary's fallback) it draws the table with
 * its loading rows, and runs no query.
 */
function DeviceLogsListReader(props: DeviceLogsVisitProps) {
  if (useLoadingScope()) {
    return (
      <DeviceLogsTable
        rows={NO_ROWS}
        deviceHostname={props.deviceHostname}
        selectedKey={null}
        onSelect={props.onSelect}
        loading
      />
    );
  }
  return <DeviceLogsListQuery {...props} />;
}

function DeviceLogsListQuery({
  machineIds,
  organizationIds,
  filter,
  deviceHostname,
  isPending,
  refreshMs,
  hasFilters,
  onResetFilters,
  emptyDescription = 'Nothing matched the current range and filters.',
  selectedKey,
  onSelect,
  visit,
}: DeviceLogsVisitProps) {
  const environment = useRelayEnvironment();
  const { toast } = useToast();
  const retryKey = useRetryKey();
  const variables = useMemo(
    () => ({
      machineIds: machineIds ?? null,
      organizationIds: organizationIds ?? null,
      filter,
      first: PAGE_SIZE,
      after: null,
    }),
    [machineIds, organizationIds, filter],
  );
  const queryData = useLazyLoadQuery<deviceLogsListQuery>(deviceLogsListQueryNode, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${visit}`,
  });
  const { data, loadNext, hasNext, isLoadingNext } = usePaginationFragment<
    deviceLogsListPaginationQuery,
    deviceLogsList_query$key
  >(deviceLogsListFragment, queryData);
  const edges = data.deviceLogs.edges;

  // The same first page, network-only: the connection is replaced from the store, so nothing is merged by hand.
  const reload = useCallback(
    () =>
      fetchQuery<deviceLogsListQuery>(environment, deviceLogsListQueryNode, variables, { fetchPolicy: 'network-only' }),
    [environment, variables],
  );
  const { ref: topRef, atTop } = useIsAtTop<HTMLDivElement>();
  const { failed: tailFailed } = useDeviceLogsLiveTail({
    reload,
    intervalMs: refreshMs ?? 0,
    enabled: refreshMs !== null && !isPending && !isLoadingNext,
    atTop,
  });

  // A failed page parks the footer, which then offers Load more (its own retry); the toast says why.
  const fetchNextPage = () => {
    if (!hasNext || isLoadingNext) return;
    loadNext(PAGE_SIZE, {
      onComplete: error => {
        if (!error) return;
        toast({
          title: 'Error loading older logs',
          description: getRelayErrorMessage(error, 'Failed to load older logs'),
          variant: 'destructive',
        });
      },
    });
  };

  // Memoized for its identity, not for speed: the table rebuilds its row model on a new `data`. The cursor is the
  // line's timestamp, so lines sharing one get a suffix to stay unique as row ids.
  const rows = useMemo<DeviceLogRow[]>(() => {
    const keys = uniqueRowKeys(edges.map(edge => edge.cursor));
    return edges.map((edge, index) => deviceLogRow(edge.node, keys[index]));
  }, [edges]);

  return (
    <DeviceLogsTable
      rows={rows}
      deviceHostname={deviceHostname}
      selectedKey={selectedKey}
      onSelect={onSelect}
      isPending={isPending}
      // A filter change in flight with no rows of the old list to dim: its loading rows, not the empty state.
      loading={isPending && rows.length === 0}
      topRef={topRef}
      tailFailed={tailFailed}
      footer={{
        // Not while the next list is on its way: an older page of these rows is a Loki scan nobody will see.
        hasNextPage: hasNext && !isPending,
        isFetchingNextPage: isLoadingNext,
        onLoadMore: fetchNextPage,
      }}
      endOfList={rows.length > 0 && !hasNext}
      emptyState={{
        icon: <ClipboardListIcon />,
        title: 'No logs in this range',
        description: emptyDescription,
        buttonLabel: hasFilters ? 'Reset filters' : undefined,
        onButtonClick: hasFilters ? onResetFilters : undefined,
      }}
    />
  );
}

interface DeviceLogsTableProps {
  rows: DeviceLogRow[];
  deviceHostname: string | undefined;
  selectedKey: string | null;
  onSelect: (key: string, entry: DeviceLogEntry) => void;
  /** The table's own loading rows (one page) in place of its rows. */
  loading?: boolean;
  /** The rows on screen are the last list's while the next one is read: dimmed, never unmounted. */
  isPending?: boolean;
  /** The live tail's "at top" sentinel, under the column header. */
  topRef?: (node: HTMLDivElement | null) => void;
  tailFailed?: boolean;
  footer?: { hasNextPage: boolean; isFetchingNextPage: boolean; onLoadMore: () => void };
  endOfList?: boolean;
  emptyState?: DataTableBodyProps<DeviceLogRow>['emptyState'];
}

/**
 * The lines as a table, in the layout its page's scope asks for (`useTableGrid`), one saved column layout per
 * column set: a device's list and the tenant-wide one (with its Device column). A row opens the Log Details drawer and
 * stays marked while it is open (`activeRowId`); the row's open button is the way to it from the keyboard.
 */
function DeviceLogsTable({
  rows,
  deviceHostname,
  selectedKey,
  onSelect,
  loading = false,
  isPending = false,
  topRef,
  tailFailed = false,
  footer,
  endOfList = false,
  emptyState,
}: DeviceLogsTableProps) {
  const tableGrid = useTableGrid(deviceHostname === undefined ? 'troubleshooting-device-logs' : 'device-logs');
  // Memoized for its identity, not for speed: the table rebuilds its column model on new `columns`.
  const columns = useMemo(
    () => deviceLogColumns({ deviceHostname, onOpen: row => onSelect(row.id, row) }),
    [deviceHostname, onSelect],
  );
  const table = useDataTable<DeviceLogRow>({
    data: rows,
    columns,
    getRowId: row => row.id,
    enableSorting: false,
  });

  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-s)]">
      {tailFailed && <SectionLoadError message="Auto-update failed. Retrying in 30 seconds." />}
      <div
        aria-busy={isPending || footer?.isFetchingNextPage}
        className={cn(
          'transition-opacity motion-reduce:transition-none',
          // The dim waits half a second, and lifts at once: a fast answer swaps the rows without a flash.
          isPending && !loading && 'opacity-60 delay-500',
        )}
      >
        <DataTable table={table} {...tableGrid}>
          <DataTable.Header loading={loading} />
          {/* Right under the header, above the first row: see `useIsAtTop`. */}
          <div ref={topRef} data-device-logs-top aria-hidden="true" className="h-0" />
          <DataTable.Body
            loading={loading}
            skeletonRows={PAGE_SIZE}
            compact
            emptyState={emptyState}
            activeRowId={selectedKey}
            onRowClick={(row: DeviceLogRow) => onSelect(row.id, row)}
          />
          {footer && <DataTable.InfiniteFooter {...footer} skeletonRows={PAGE_SIZE} />}
        </DataTable>
      </div>
      {endOfList && (
        <p className="py-[var(--spacing-system-s)] text-center text-ods-text-secondary text-h6">
          No older logs in this range
        </p>
      )}
    </div>
  );
}
