import { Link01Icon, XmarkIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  type Row,
  TruncateText,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { liveColumnMeta, type TableSkeletonColumn } from '@/app/components/shared';
import { ValueGridCell } from '@/app/components/shared/value-grid-cell';
import { ProfileActionButton } from '../profile-action-button';
import type { LinkRecord } from '../user-detail/link-device-modal';
import { NotLinkedTag } from './linked-accounts-cells';
import type { ProfileDeviceRow } from './profile-devices-rows';
import { REMOVE_DEVICE_LABEL } from './use-remove-device';

const DEVICE_COLUMNS = {
  device: { id: 'device', header: 'Device', width: 'flex-1 min-w-0' },
  addedBy: { id: 'addedBy', header: 'Added By', width: 'flex-1 min-w-0', hideAt: 'md' },
  status: { id: 'status', header: 'Status', width: 'flex-none content-md:w-36 content-md:shrink-0' },
  addedOn: { id: 'addedOn', header: 'Added On', width: 'flex-1 min-w-0', hideAt: 'lg' },
  action: { id: 'action', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

type DeviceCell = { row: Row<ProfileDeviceRow> };

/** The device; a phone, with no column for it, has who added it under it. */
function NameCell({ row }: { row: ProfileDeviceRow }) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText>{row.name ?? ''}</TruncateText>
      <div data-loading-optional className="min-w-0 content-md:hidden">
        <TruncateText variant="h6" tone="secondary">
          {row.addedBy ?? ''}
        </TruncateText>
      </div>
    </div>
  );
}

/** That OpenFrame manages the device, or that no device is linked to the directory's record. */
function StatusCell({ row }: { row: ProfileDeviceRow }) {
  if (row.status === null) return <NotLinkedTag />;
  return <TruncateText tone="secondary">{row.status ?? ''}</TruncateText>;
}

export interface DeviceActions {
  onRemove: (device: { machineId: string; name: string }) => void;
  /** The device being removed. */
  removing: string | null;
  /** What Remove needs (Manage on Devices, RBAC): unmet, the icon is disabled and its tooltip says why. */
  removeRequires: ActionRequirement;
  onLink: (record: LinkRecord) => void;
  /** What Link needs (Manage on Cloud tenants, RBAC). */
  linkRequires: ActionRequirement;
}

/** Remove on a device of the person's; Link on a record, where it can be linked. */
function ActionCell({ row, actions, grid }: { row: ProfileDeviceRow; actions: DeviceActions; grid?: boolean }) {
  const { machineId, name, link } = row;
  if (link) {
    return (
      <ProfileActionButton
        grid={grid}
        label="Link Device"
        name={name}
        icon={<Link01Icon className="h-5 w-5" />}
        onClick={() => actions.onLink(link)}
        requires={actions.linkRequires}
      />
    );
  }
  if (row.status === null) return null;
  return (
    <ProfileActionButton
      grid={grid}
      label={REMOVE_DEVICE_LABEL}
      name={name}
      icon={<XmarkIcon className="h-5 w-5" />}
      onClick={() => {
        // One at a time: the spinner is on the device being removed.
        if (machineId && name && !actions.removing) actions.onRemove({ machineId, name });
      }}
      requires={actions.removeRequires}
      loading={machineId !== undefined && actions.removing === machineId}
    />
  );
}

/** The Devices table's columns (Figma IAM, 3.2). */
export function profileDeviceColumns(actions: DeviceActions): ColumnDef<ProfileDeviceRow>[] {
  return [
    {
      id: DEVICE_COLUMNS.device.id,
      header: DEVICE_COLUMNS.device.header,
      cell: ({ row }: DeviceCell) => <NameCell row={row.original} />,
      enableSorting: false,
      size: 240,
      meta: liveColumnMeta(DEVICE_COLUMNS.device, {
        gridCell: ({ row }: DeviceCell) => <DataTable.Cell text={row.original.name ?? ''} />,
      }),
    },
    {
      id: DEVICE_COLUMNS.addedBy.id,
      header: DEVICE_COLUMNS.addedBy.header,
      cell: ({ row }: DeviceCell) => <TruncateText>{row.original.addedBy ?? ''}</TruncateText>,
      enableSorting: false,
      size: 170,
      meta: liveColumnMeta(DEVICE_COLUMNS.addedBy),
    },
    {
      id: DEVICE_COLUMNS.status.id,
      header: DEVICE_COLUMNS.status.header,
      cell: ({ row }: DeviceCell) => <StatusCell row={row.original} />,
      enableSorting: false,
      size: 150,
      meta: liveColumnMeta(DEVICE_COLUMNS.status, {
        gridCell: ({ row }: DeviceCell) =>
          row.original.status === null ? (
            <DataTable.Cell tag={<NotLinkedTag />} />
          ) : (
            <ValueGridCell value={row.original.status} tone="secondary" />
          ),
      }),
    },
    {
      id: DEVICE_COLUMNS.addedOn.id,
      header: DEVICE_COLUMNS.addedOn.header,
      cell: ({ row }: DeviceCell) => <TruncateText tone="secondary">{row.original.addedOn ?? ''}</TruncateText>,
      enableSorting: false,
      size: 450,
      meta: liveColumnMeta(DEVICE_COLUMNS.addedOn, {
        gridCell: ({ row }: DeviceCell) => <ValueGridCell value={row.original.addedOn} tone="secondary" />,
      }),
    },
    {
      id: DEVICE_COLUMNS.action.id,
      cell: ({ row }: DeviceCell) => <ActionCell row={row.original} actions={actions} />,
      enableSorting: false,
      enableHiding: false,
      size: GRID_ACTION_COLUMN_SIZE,
      meta: liveColumnMeta(DEVICE_COLUMNS.action, {
        gridKind: 'action',
        gridCell: ({ row }: DeviceCell) => <ActionCell row={row.original} actions={actions} grid />,
      }),
    },
  ];
}
