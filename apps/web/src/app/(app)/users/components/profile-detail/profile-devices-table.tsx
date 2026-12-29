'use client';

import { useDataTable, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo } from 'react';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { routes } from '@/lib/routes';
import type { LinkRecord } from '../user-detail/link-device-modal';
import { profileDeviceColumns } from './profile-devices-columns';
import type { ProfileDeviceRow } from './profile-devices-rows';
import { useRemoveDevice } from './use-remove-device';

const SKELETON_ROWS = 2;
const getRowId = (row: ProfileDeviceRow) => row.id;
const rowHref = (row: ProfileDeviceRow) => (row.machineId ? routes.devices.details(row.machineId) : null);

/** The person's devices, with Remove or Link on each, from the rows it is handed (none drawn in a loading scope). */
export function ProfileDevicesTable({
  personId,
  rows,
  onLink,
}: {
  personId: string;
  rows: readonly ProfileDeviceRow[];
  onLink: (record: LinkRecord) => void;
}) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid('profile-devices');
  // The primary user is the device's (`clearMachinePrimaryUser`, Manage on Devices, RBAC), as on the device pages.
  const removeRequires = usePermissionRequirement('DEVICES_MANAGE');
  // Link writes the directory's record (Manage on Cloud tenants), as on Tenant Management's user page.
  const linkRequires = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const { remove, removing } = useRemoveDevice({ id: personId });
  const placeholderRows = useMemo(
    () => (loading ? loadingPlaceholderRows<ProfileDeviceRow>(SKELETON_ROWS) : null),
    [loading],
  );
  const table = useDataTable<ProfileDeviceRow>({
    data: placeholderRows ?? (rows as ProfileDeviceRow[]),
    columns: profileDeviceColumns({ onRemove: remove, removing, removeRequires, onLink, linkRequires }),
    getRowId,
    enableSorting: false,
  });
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      skeletonRows={SKELETON_ROWS}
      loadingCells={loading}
      itemName="result"
      rowHref={rowHref}
    />
  );
}
