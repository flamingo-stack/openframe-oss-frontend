'use client';

import { DeviceTypeTile, getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { ColumnDef, Row } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type {
  cantManageDevicesTable_devices$data,
  cantManageDevicesTable_devices$key,
} from '@/__generated__/cantManageDevicesTable_devices.graphql';
import { ValueText } from '@/app/components/shared/value-text';
import { routes } from '@/lib/routes';
import { ModalTable } from './modal-table';
import { DELETED_DEVICE_NAME, manageabilityReason } from './os-update-presentation';

const cantManageDevicesTableFragment = graphql`
  fragment cantManageDevicesTable_devices on OsUpdateNotManageableDevice @relay(plural: true) {
    machineId
    reasons
    machine {
      machineId
      hostname
      displayName
      nickname
      type
      organization {
        name
      }
    }
  }
`;

type CantManageRow = cantManageDevicesTable_devices$data[number];

/** WHY (designs P1d, U1d): the reasons the agent named, or that it named none. */
function whyLabel(reasons: readonly string[]): string {
  return reasons.length > 0 ? reasons.map(manageabilityReason).join('; ') : 'Not reported';
}

/** The device beside its type's tile, as every device table draws it; a device gone from the tenant by that name. */
function DeviceCell({ row }: { row: CantManageRow }) {
  const { machine } = row;
  if (!machine) return <ValueText value={DELETED_DEVICE_NAME} />;
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      <DeviceTypeTile type={machine.type} />
      <ValueText value={getDeviceName(machine) || machine.machineId} />
    </div>
  );
}

const COLUMNS: ColumnDef<CantManageRow>[] = [
  {
    id: 'device',
    header: 'Device',
    cell: ({ row }: { row: Row<CantManageRow> }) => <DeviceCell row={row.original} />,
    meta: { width: 'flex-1 min-w-0' },
  },
  {
    id: 'customer',
    header: 'Customer',
    cell: ({ row }: { row: Row<CantManageRow> }) => <ValueText value={row.original.machine?.organization?.name} />,
    meta: { width: 'flex-1 min-w-0' },
  },
  {
    id: 'why',
    header: 'Why',
    cell: ({ row }: { row: Row<CantManageRow> }) => (
      <ValueText value={row.original.reasons ? whyLabel(row.original.reasons) : null} />
    ),
    meta: { width: 'flex-1 min-w-0' },
  },
];

const getRowId = (row: CantManageRow) => row.machineId;
const rowHref = (row: CantManageRow) => (row.machine ? routes.devices.details(row.machineId, { tab: 'os' }) : null);

/** The devices OpenFrame can't manage (designs P1d, U1d): each with its customer and why, opening its OS tab. */
export function CantManageDevicesTable({ devices: ref }: { devices: cantManageDevicesTable_devices$key | null }) {
  const rows = useFragment(cantManageDevicesTableFragment, ref) ?? null;
  return <ModalTable rows={rows} columns={COLUMNS} getRowId={getRowId} rowHref={rowHref} />;
}
