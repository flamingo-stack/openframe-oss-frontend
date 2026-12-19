'use client';

import { TerminalMonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ColumnDef, useDataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useEffect } from 'react';
import { EmptyState, oneLineEmptyState } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import type { usePagedTable } from '@/app/hooks/use-paged-table';
import { pluralize } from '@/lib/pluralize';
import { multiColumnFilter } from '../../shared/column-filters';
import type { SoftwareListFrameRenderProps } from '../../shared/software-list-frame';
import { type OsUpdateDeviceRow, osUpdateDeviceHref } from './os-update-device-row';
import { OS_UPDATE_DEVICES_PAGE_SIZE as PAGE_SIZE, OS_UPDATE_DEVICES_SETTINGS_KEY } from './os-update-devices-columns';

interface OsUpdateDevicesRowsProps {
  rows: OsUpdateDeviceRow[];
  list: SoftwareListFrameRenderProps;
  /** A status is ticked: an empty page is a miss, not an update with no devices. */
  filtered: boolean;
  totalCount: number;
  notManageableCount: number;
  columns: ColumnDef<OsUpdateDeviceRow>[];
  paged: ReturnType<typeof usePagedTable>;
}

const getRowId = (row: OsUpdateDeviceRow) => row.machineId;

/** The page of devices it is handed: the table, or the empty state for an update no device has yet, and the note under it. */
export function OsUpdateDevicesRows({
  rows,
  list,
  filtered,
  totalCount,
  notManageableCount,
  columns,
  paged,
}: OsUpdateDevicesRowsProps) {
  const tableGrid = useTableGrid(OS_UPDATE_DEVICES_SETTINGS_KEY);
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(list.selections, list.onSelectionsChange);
  const table = useDataTable<OsUpdateDeviceRow>({
    data: rows,
    columns,
    getRowId,
    enableSorting: false,
    manualPagination: true,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  const empty = !filtered && !list.isPending && rows.length === 0 && paged.pager.isFirstPage;
  const { onEmptyChange } = list;
  useEffect(() => {
    onEmptyChange(empty);
  }, [empty, onEmptyChange]);

  return (
    <div className="grid grid-cols-1 gap-[var(--spacing-system-s)]">
      {empty ? (
        <EmptyState
          icon={<TerminalMonitorIcon />}
          title="No devices yet"
          description="Devices that need this update or have installed it will be listed here."
        />
      ) : (
        <LiveTable
          {...tableGrid}
          table={table}
          pageSize={PAGE_SIZE}
          stickyHeaderOffset={list.stickyHeaderOffset}
          itemName="device"
          totalCount={totalCount}
          sort={list.sortState}
          onSortChange={list.onSortChange}
          isPending={list.isPending}
          emptyState={oneLineEmptyState('No devices match these filters.')}
          rowHref={osUpdateDeviceHref}
          pager={paged.pager}
          refresh={paged.refresh}
        />
      )}
      {notManageableCount > 0 && (
        <p className="text-ods-text-secondary text-h6">
          {pluralize(notManageableCount, 'more device')} OpenFrame can&apos;t manage{' '}
          {notManageableCount === 1 ? 'is' : 'are'} not listed.
        </p>
      )}
    </div>
  );
}
