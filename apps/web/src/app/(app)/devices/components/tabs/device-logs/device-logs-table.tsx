'use client';

import {
  DataTable,
  type DataTableBodyProps,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useMemo } from 'react';
import { singleColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import { SectionLoadError } from '@/app/components/shared';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import type { DeviceLogLevel } from '@/generated/schema-enums';
import { DEVICE_LOGS_PAGE_SIZE, deviceLogColumns, type DeviceLogRow } from './device-log-columns';
import type { DeviceLogEntry } from './device-log-entry';

/** The Level column's filter. */
export interface DeviceLogLevelFilter {
  /** Empty = every level. */
  levels: readonly DeviceLogLevel[];
  onChange: (levels: string[]) => void;
  /** Drawn, inert: the list's loading form. */
  pending?: boolean;
}

interface DeviceLogsTableProps {
  rows: DeviceLogRow[];
  deviceHostname: string | undefined;
  levelFilter: DeviceLogLevelFilter;
  selectedKey: string | null;
  onSelect: (key: string, entry: DeviceLogEntry) => void;
  /**
   * The table's own loading rows (one page) in place of its rows. The header stays live: a filter picked in it must
   * not lose its focus to the rows it asked for. In a loading scope the header draws its loading form by itself.
   */
  loading?: boolean;
  /** The rows on screen are the last list's while the next one is read: dimmed, never unmounted. */
  isPending?: boolean;
  /** The live tail: its "at top" sentinel, under the column header, and whether its last read failed. */
  liveTail?: { topRef: (node: HTMLDivElement | null) => void; failed: boolean };
  footer?: {
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    onLoadMore: () => void;
    /** The oldest line of the range is on screen. */
    endOfList: boolean;
  };
  emptyState?: DataTableBodyProps<DeviceLogRow>['emptyState'];
}

/**
 * The lines as a table, in the layout its page's scope asks for (`useTableGrid`), one saved column layout per
 * column set: a device's list and the tenant-wide one (with its Device column). A row opens the Log Details drawer and
 * stays marked while it is open (`activeRowId`); the row's open button is the way to it from the keyboard.
 */
export function DeviceLogsTable({
  rows,
  deviceHostname,
  levelFilter,
  selectedKey,
  onSelect,
  loading = false,
  isPending = false,
  liveTail,
  footer,
  emptyState,
}: DeviceLogsTableProps) {
  const tableGrid = useTableGrid(deviceHostname === undefined ? 'troubleshooting-device-logs' : 'device-logs');
  const levelFilterPending = levelFilter.pending ?? false;
  // Memoized for its identity, not for speed: the table rebuilds its column model on new `columns`.
  const columns = useMemo(
    () => deviceLogColumns({ deviceHostname, levelFilterPending, onOpen: row => onSelect(row.id, row) }),
    [deviceHostname, levelFilterPending, onSelect],
  );
  const { columnFilters, onColumnFiltersChange } = singleColumnFilter(
    'level',
    levelFilter.levels,
    levelFilter.onChange,
  );
  const table = useDataTable<DeviceLogRow>({
    data: rows,
    columns,
    getRowId: row => row.id,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-s)]">
      {liveTail?.failed && <SectionLoadError message="Auto-update failed. Retrying in 30 seconds." />}
      <div
        aria-busy={isPending || footer?.isFetchingNextPage}
        className={cn(
          'transition-opacity motion-reduce:transition-none',
          // The dim waits half a second, and lifts at once: a fast answer swaps the rows without a flash.
          isPending && !loading && 'opacity-60 delay-500',
        )}
      >
        <DataTable table={table} {...tableGrid}>
          <DataTable.Header />
          {/* Right under the header, above the first row: see `useIsAtTop`. */}
          <div ref={liveTail?.topRef} data-device-logs-top aria-hidden="true" className="h-0" />
          <DataTable.Body
            loading={loading}
            skeletonRows={DEVICE_LOGS_PAGE_SIZE}
            compact
            emptyState={emptyState}
            activeRowId={selectedKey}
            onRowClick={(row: DeviceLogRow) => onSelect(row.id, row)}
          />
          {footer && (
            <DataTable.InfiniteFooter
              hasNextPage={footer.hasNextPage}
              isFetchingNextPage={footer.isFetchingNextPage}
              onLoadMore={footer.onLoadMore}
              skeletonRows={DEVICE_LOGS_PAGE_SIZE}
            />
          )}
        </DataTable>
      </div>
      {footer?.endOfList && (
        <p className="py-[var(--spacing-system-s)] text-center text-ods-text-secondary text-h6">
          No older logs in this range
        </p>
      )}
    </div>
  );
}
