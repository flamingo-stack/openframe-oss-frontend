'use client';

import {
  type ColumnDef,
  type DataTableFilterOption,
  type DataTableSortState,
  type Row,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, useState } from 'react';
import { graphql, useFragment } from 'react-relay';
import type {
  deviceUpdatesTable_updates$data,
  deviceUpdatesTable_updates$key,
} from '@/__generated__/deviceUpdatesTable_updates.graphql';
import { liveColumnMeta, oneLineEmptyState } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { NO_ITEMS } from '@/app/components/shared/no-next-page';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useClientPager } from '@/app/hooks/use-client-pager';
import { routes } from '@/lib/routes';
import { singleColumnFilter } from '../../shared/column-filters';
import { nextSortState } from '../shared/next-sort-state';
import { DeviceUpdateDateCell } from './device-update-date-cell';
import { DeviceUpdateKbCell } from './device-update-kb-cell';
import { deviceUpdateName } from './device-update-name';
import { DeviceUpdateNameCell } from './device-update-name-cell';
import { DeviceUpdateStabilityCell } from './device-update-stability-cell';
import { DeviceUpdateStatusCell } from './device-update-status-cell';
import {
  DEVICE_UPDATES_COLUMNS as COLUMNS,
  DEVICE_UPDATES_PAGE_SIZE,
  DEVICE_UPDATES_PAGER_PREFIX,
  DEVICE_UPDATES_SKELETON_ROWS,
} from './device-updates-columns';
import { deviceUpdateStatusOptions, visibleDeviceUpdates } from './device-updates-rows';

const deviceUpdatesTableFragment = graphql`
  fragment deviceUpdatesTable_updates on DeviceOsUpdate @relay(plural: true) {
    identifier
    status
    installedAt
    lastInstallFailedAt
    osUpdate {
      id
    }
    ...deviceUpdateName_update
    ...deviceUpdateNameCell_update
    ...deviceUpdateKbCell_update
    ...deviceUpdateStatusCell_update
    ...deviceUpdateDateCell_update
    ...deviceUpdateStabilityCell_update
  }
`;

type UpdateRow = deviceUpdatesTable_updates$data[number];

/** The update's page, for a row the device reported as pending (one installed unseen has none). */
function updateHref(row: UpdateRow): string | null {
  return row.osUpdate ? routes.software.osUpdate(row.osUpdate.id) : null;
}

function buildColumns(hasPolicy: boolean, statusOptions: DataTableFilterOption[]): ColumnDef<UpdateRow>[] {
  const column = (
    key: Exclude<keyof typeof COLUMNS, 'open'>,
    size: number,
    cell: (row: UpdateRow) => ReactNode,
    extra?: object,
  ) => ({
    id: COLUMNS[key].id,
    header: COLUMNS[key].header,
    cell: ({ row }: { row: Row<UpdateRow> }) => cell(row.original),
    size,
    meta: liveColumnMeta(COLUMNS[key], extra),
  });
  return [
    column('update', 360, row => <DeviceUpdateNameCell update={row} />),
    column('kb', 130, row => <DeviceUpdateKbCell update={row} />),
    column('status', 260, row => <DeviceUpdateStatusCell update={row} hasPolicy={hasPolicy} />, {
      filter: { options: statusOptions },
    }),
    column('date', 130, row => <DeviceUpdateDateCell update={row} />),
    column('stability', 130, row => <DeviceUpdateStabilityCell update={row} />),
    openRowColumn<UpdateRow>(COLUMNS.open, row => {
      const href = updateHref(row);
      return href ? { label: `Open ${deviceUpdateName(row)}`, href } : null;
    }),
  ];
}

const SETTINGS_KEY = 'device-os-updates';
const getRowId = (row: UpdateRow) => row.identifier;
const NO_OPTIONS: DataTableFilterOption[] = [];

interface DeviceUpdatesTableProps {
  updates: deviceUpdatesTable_updates$key | null;
  hasPolicy: boolean;
}

/**
 * The device's updates (designs D1, D1b): pending first, then installed, newest first, as the backend orders them; the
 * Status funnel, the DATE sort and the pager work on the list in hand, which the backend sends whole.
 */
export function DeviceUpdatesTable({ updates: ref, hasPolicy }: DeviceUpdatesTableProps) {
  const rows = useFragment(deviceUpdatesTableFragment, useLoadingScope() ? null : ref);
  const tableGrid = useTableGrid(SETTINGS_KEY);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [sort, setSort] = useState<DataTableSortState | null>(null);
  const visible = rows ? visibleDeviceUpdates(rows, statuses, sort) : undefined;
  const { pageRows, pager } = useClientPager(visible, {
    prefix: DEVICE_UPDATES_PAGER_PREFIX,
    pageSize: DEVICE_UPDATES_PAGE_SIZE,
    resetOn: `${statuses.join(',')}|${sort ? `${sort.id}:${sort.desc}` : ''}`,
  });
  const columns = buildColumns(hasPolicy, rows ? deviceUpdateStatusOptions(rows) : NO_OPTIONS);
  const { columnFilters, onColumnFiltersChange } = singleColumnFilter(COLUMNS.status.id, statuses, setStatuses);
  const table = useDataTable<UpdateRow>({
    data: rows ? pageRows : (NO_ITEMS as UpdateRow[]),
    columns,
    getRowId,
    enableSorting: false,
    // The pager slices the rows itself: TanStack's page reset on a new `data` is a state change, and a fresh array is
    // a render loop.
    manualPagination: true,
    state: { columnFilters },
    onColumnFiltersChange,
  });
  if (!rows) {
    return (
      <LiveTable
        {...tableGrid}
        columns={columns}
        pageSize={DEVICE_UPDATES_SKELETON_ROWS}
        itemName="update"
        stickyHeader={false}
      />
    );
  }
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      pageSize={DEVICE_UPDATES_PAGE_SIZE}
      itemName="update"
      totalCount={visible?.length ?? 0}
      stickyHeader={false}
      sort={sort}
      onSortChange={columnId => setSort(current => nextSortState(current, columnId))}
      pager={pager}
      emptyState={oneLineEmptyState(
        statuses.length > 0 ? 'No updates match this filter.' : 'No updates reported for this device yet.',
      )}
      rowHref={updateHref}
    />
  );
}
