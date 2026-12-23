'use client';

import {
  DataTable,
  type DataTableBodyProps,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { cn } from '@flamingo-stack/openframe-frontend-core/utils';
import { useMemo } from 'react';
import { SectionLoadError } from '@/app/components/shared';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { DEVICE_LOGS_PAGE_SIZE, deviceLogColumns, type DeviceLogRow } from './device-log-columns';
import type { DeviceLogEntry } from './device-log-entry';

interface DeviceLogsTableProps {
  rows: DeviceLogRow[];
  deviceHostname: string | undefined;
  selectedKey: string | null;
  onSelect: (key: string, entry: DeviceLogEntry) => void;
  /** The table's own loading rows (one page) in place of its rows. */
  loading?: boolean;
  /** The rows on screen are the last list's while the next one is read: dimmed, never unmounted. */
  isPending?: boolean;
  /** The live tail: its "at top" sentinel, under the column header, and whether its last read failed. */
  liveTail?: { topRef: (node: HTMLDivElement | null) => void; failed: boolean };
  footer?: { hasNextPage: boolean; isFetchingNextPage: boolean; onLoadMore: () => void };
  endOfList?: boolean;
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
  selectedKey,
  onSelect,
  loading = false,
  isPending = false,
  liveTail,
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
          <DataTable.Header loading={loading} />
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
          {footer && <DataTable.InfiniteFooter {...footer} skeletonRows={DEVICE_LOGS_PAGE_SIZE} />}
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
