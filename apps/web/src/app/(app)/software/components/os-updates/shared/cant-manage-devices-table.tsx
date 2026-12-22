'use client';

import { getDeviceName } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { ColumnDef, Row } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type {
  cantManageDevicesTable_devices$data,
  cantManageDevicesTable_devices$key,
} from '@/__generated__/cantManageDevicesTable_devices.graphql';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { ValueText } from '@/app/components/shared/value-text';
import { routes } from '@/lib/routes';
import { DeviceNameCell } from './device-name-cell';
import { ModalTable, OPEN_DEVICE_COLUMN } from './modal-table';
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
      connectivity
      lastSeen
      organization {
        name
      }
    }
  }
`;

type CantManageRow = cantManageDevicesTable_devices$data[number];

/** WHY (designs P1d, U1d): the reasons the agent named, or that it named none. */
function whyLabel(reasons: readonly string[]): string {
  return reasons.length > 0 ? reasons.map(reason => manageabilityReason(reason).why).join('; ') : 'Not reported';
}

/** A device gone from the tenant by that name. */
function DeviceCell({ row }: { row: CantManageRow }) {
  const { machine } = row;
  if (!machine) return <ValueText value={DELETED_DEVICE_NAME} />;
  return <DeviceNameCell device={machine} name={getDeviceName(machine) || machine.machineId} />;
}

const getRowId = (row: CantManageRow) => row.machineId;
const rowHref = (row: CantManageRow) => (row.machine ? routes.devices.details(row.machineId, { tab: 'os' }) : null);

/** Device, Customer, Why: the Turn On preview's columns (design U1d). */
export const CANT_MANAGE_COLUMNS: ColumnDef<CantManageRow>[] = [
  {
    id: 'device',
    header: 'Device',
    cell: ({ row }: { row: Row<CantManageRow> }) => <DeviceCell row={row.original} />,
    size: 220,
  },
  {
    id: 'customer',
    header: 'Customer',
    cell: ({ row }: { row: Row<CantManageRow> }) => <ValueText value={row.original.machine?.organization?.name} />,
    size: 180,
  },
  {
    id: 'why',
    header: 'Why',
    cell: ({ row }: { row: Row<CantManageRow> }) => (
      <ValueText value={row.original.reasons ? whyLabel(row.original.reasons) : null} />
    ),
    size: 340,
  },
];

/** The same with a ↗ that opens the device: the devices modal's columns (design P1d). */
export const CANT_MANAGE_COLUMNS_WITH_OPEN: ColumnDef<CantManageRow>[] = [
  ...CANT_MANAGE_COLUMNS,
  openRowColumn<CantManageRow>(OPEN_DEVICE_COLUMN, row => {
    const href = rowHref(row);
    return href ? { label: 'Open device in new tab', href } : null;
  }),
];

interface CantManageDevicesTableProps {
  devices: cantManageDevicesTable_devices$key | null;
  columns: ColumnDef<CantManageRow>[];
}

/** The devices OpenFrame can't manage (designs P1d, U1d): each with its customer and why, opening its OS tab. */
export function CantManageDevicesTable({ devices: ref, columns }: CantManageDevicesTableProps) {
  const rows = useFragment(cantManageDevicesTableFragment, ref) ?? null;
  return <ModalTable rows={rows} columns={columns} getRowId={getRowId} rowHref={rowHref} />;
}
