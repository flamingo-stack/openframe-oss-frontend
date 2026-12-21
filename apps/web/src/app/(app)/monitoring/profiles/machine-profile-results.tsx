'use client';

import {
  actionColumn,
  type AutoRefreshControlProps,
  type ColumnDef,
  TruncateText,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useWindowsMdmGate } from '@/app/(app)/devices/mdm/hooks/use-windows-mdm-gate';
import { LiveTable } from '@/app/components/shared/live-table';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { formatDate } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import { MachineProfileRowActions } from './profile-device-row-actions';
import { ProfileIncidentCell } from './profile-incident-cell';
import type { ProfileResultRow } from './profile-result-row';
import { ProfileStatusTag } from './profile-status-tag';
import { type ProfileIncident, useProfileIncidents } from './use-profile-incidents';

/**
 * Where a row leads: its profile's page, or for the built-in Disk encryption profile (the one row with no id) the Disk
 * encryption page, which also needs Windows MDM's own flag (the MDM tab already needs `windows-mdm-profiles`).
 */
function rowHref(row: ProfileResultRow, diskEncryptionPage: boolean): string | null {
  if (row.profileId) return routes.monitoring.profile(row.profileId);
  return diskEncryptionPage ? routes.monitoring.diskEncryption : null;
}

function machineColumns(
  incidents: ReadonlyMap<string, ProfileIncident>,
  diskEncryptionPage: boolean,
): ColumnDef<ProfileResultRow>[] {
  return [
    {
      id: 'profile',
      header: 'Profile',
      size: 240,
      enableHiding: false,
      cell: ({ row }) => <TruncateText>{row.original.name}</TruncateText>,
    },
    { id: 'status', header: 'Status', size: 130, cell: ({ row }) => <ProfileStatusTag status={row.original.status} /> },
    { id: 'since', header: 'Since', size: 130, cell: ({ row }) => formatDate(row.original.updatedAt) },
    {
      id: 'incident',
      header: 'Incident',
      size: 150,
      cell: ({ row }) => <ProfileIncidentCell incidentId={row.original.incidentId} incidents={incidents} showAge />,
    },
    actionColumn<ProfileResultRow>({
      id: 'menu',
      cell: ({ row }) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          <MachineProfileRowActions row={row.original} />
        </div>
      ),
    }),
    openRowColumn({ id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' }, (row: ProfileResultRow) => {
      const href = rowHref(row, diskEncryptionPage);
      return href ? { label: `Open ${row.name} in a new tab`, href } : null;
    }),
  ];
}

/** A device in MDM usually carries the built-in profile and a few of its customer's. */
const MACHINE_PROFILES_SKELETON_ROWS = 4;

/** The device page's MDM tab: the profiles on one device. */
export function MachineProfileResults({
  rows,
  loading,
  refresh,
}: {
  rows?: ProfileResultRow[];
  loading: boolean;
  refresh: AutoRefreshControlProps | null;
}) {
  const router = useRouter();
  const incidents = useProfileIncidents(rows?.some(row => row.incidentId) ? [rows[0].machineId] : []);
  const diskEncryptionPage = useWindowsMdmGate() === 'on';
  const columns = machineColumns(incidents, diskEncryptionPage);
  const grid = useTableGrid('device-mdm-profiles');
  const table = useDataTable({ data: rows ?? [], columns, getRowId: row => row.key, enableSorting: false });
  if (loading)
    return (
      <LiveTable
        columns={columns}
        skeletonRows={MACHINE_PROFILES_SKELETON_ROWS}
        itemName="configuration profile"
        refresh={refresh}
        {...grid}
      />
    );
  return rows ? (
    <LiveTable
      table={table}
      skeletonRows={MACHINE_PROFILES_SKELETON_ROWS}
      itemName="configuration profile"
      refresh={refresh}
      // A row is not a link: its Incident cell is a link of its own, and an anchor cannot hold one.
      onRowClick={row => {
        const href = rowHref(row, diskEncryptionPage);
        if (href) router.push(href);
      }}
      {...grid}
    />
  ) : null;
}
