'use client';

import {
  type ColumnDef,
  type Row,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { ReactNode } from 'react';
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
import { pluralize } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { DeviceUpdateDateCell } from './device-update-date-cell';
import { DeviceUpdateKbCell } from './device-update-kb-cell';
import { deviceUpdateName } from './device-update-name';
import { DeviceUpdateNameCell } from './device-update-name-cell';
import { DeviceUpdateStatusCell } from './device-update-status-cell';
import { DEVICE_UPDATES_COLUMNS as COLUMNS, DEVICE_UPDATES_SKELETON_ROWS } from './device-updates-columns';

const deviceUpdatesTableFragment = graphql`
  fragment deviceUpdatesTable_updates on DeviceOsUpdate @relay(plural: true) {
    identifier
    osUpdate {
      id
    }
    ...deviceUpdateName_update
    ...deviceUpdateNameCell_update
    ...deviceUpdateKbCell_update
    ...deviceUpdateStatusCell_update
    ...deviceUpdateDateCell_update
  }
`;

type UpdateRow = deviceUpdatesTable_updates$data[number];

/** The update's page, for a row the device reported as pending (one installed unseen has none). */
function updateHref(row: UpdateRow): string | null {
  return row.osUpdate ? routes.software.osUpdate(row.osUpdate.id) : null;
}

function buildColumns(hasPolicy: boolean): ColumnDef<UpdateRow>[] {
  const column = (key: Exclude<keyof typeof COLUMNS, 'open'>, size: number, cell: (row: UpdateRow) => ReactNode) => ({
    id: COLUMNS[key].id,
    header: COLUMNS[key].header,
    cell: ({ row }: { row: Row<UpdateRow> }) => cell(row.original),
    size,
    meta: liveColumnMeta(COLUMNS[key]),
  });
  return [
    column('update', 360, row => <DeviceUpdateNameCell update={row} />),
    column('kb', 130, row => <DeviceUpdateKbCell update={row} />),
    column('status', 260, row => <DeviceUpdateStatusCell update={row} hasPolicy={hasPolicy} />),
    column('date', 130, row => <DeviceUpdateDateCell update={row} />),
    openRowColumn<UpdateRow>(COLUMNS.open, row => {
      const href = updateHref(row);
      return href ? { label: `Open ${deviceUpdateName(row)}`, href } : null;
    }),
  ];
}

const SETTINGS_KEY = 'device-os-updates';
const getRowId = (row: UpdateRow) => row.identifier;

interface DeviceUpdatesTableProps {
  updates: deviceUpdatesTable_updates$key | null;
  hasPolicy: boolean;
}

/** The device's updates (design D1): pending first, then installed, newest first, as the backend orders them. */
export function DeviceUpdatesTable({ updates: ref, hasPolicy }: DeviceUpdatesTableProps) {
  const rows = useFragment(deviceUpdatesTableFragment, useLoadingScope() ? null : ref);
  const tableGrid = useTableGrid(SETTINGS_KEY);
  const columns = buildColumns(hasPolicy);
  const table = useDataTable<UpdateRow>({
    // Relay's own array (or one shared empty one): a new `data` rebuilds every row.
    data: (rows ?? NO_ITEMS) as UpdateRow[],
    columns,
    getRowId,
    enableSorting: false,
    // The server pages: TanStack's page reset on a new `data` is a state change, and a fresh array is a render loop.
    manualPagination: true,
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
    <div className="flex flex-col gap-[var(--spacing-system-s)]">
      <p className="text-ods-text-secondary text-h6">{pluralize(rows.length, 'update')}</p>
      <LiveTable
        {...tableGrid}
        table={table}
        pageSize={Math.max(rows.length, 1)}
        showRowCount={false}
        stickyHeader={false}
        emptyState={oneLineEmptyState('No updates reported for this device yet.')}
        rowHref={updateHref}
      />
    </div>
  );
}
