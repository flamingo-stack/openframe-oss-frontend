'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  DeviceTypeTile,
  OSTypeBadge,
  renderDeviceTypeIcon,
} from '@flamingo-stack/openframe-frontend-core/components/features';
import {
  CheckCircleIcon,
  Link01Icon,
  MinusCircleIcon,
  MonitorIcon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ActionRequirement,
  type AutoRefreshControlProps,
  Button,
  type ColumnDef,
  DataTable,
  GRID_ACTION_COLUMN_SIZE,
  GRID_MIN_WIDTH,
  type Row,
  Tag,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { memo, useMemo, useState } from 'react';
import { graphql, readInlineData, useLazyLoadQuery } from 'react-relay';
import type { userDevicesTab_record$key } from '@/__generated__/userDevicesTab_record.graphql';
import type {
  userDevicesTabQuery$data,
  userDevicesTabQuery as UserDevicesTabQueryType,
} from '@/__generated__/userDevicesTabQuery.graphql';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { liveColumnMeta, oneLineEmptyState, useRetryKey } from '@/app/components/shared';
import { LiveTable, loadingPlaceholderRows } from '@/app/components/shared/live-table';
import { OpenRowButton } from '@/app/components/shared/open-row-button';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import type { TableSkeletonColumn } from '@/app/components/shared/table-column-layout';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { useRefetchPage } from '@/app/hooks/use-refetch-page';
import { toCustomer } from '@/graphql/directory/customer-claim-fields';
import { toCustomerOption } from '@/graphql/directory/customer-option';
import { type LinkMachine, toLinkMachine } from '@/graphql/directory/link-machine-fields';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { openInNewTab } from '@/lib/open-in-new-tab';
import { routes } from '@/lib/routes';
import { deviceOrigin, matchedKeysLabel, recordDetail } from '../../utils/device-presentation';
import { CustomerCell, CustomerGridCell, type UserRow } from '../users-list/user-row-cells';
import { LinkDeviceModal, type LinkRecord } from './link-device-modal';
import { UserTabHeading } from './user-tab-heading';

/** The list's auto-refresh interval in the URL (`devicesRefresh`), read by its loading form and its loaded one. */
const DEVICES_REFRESH_PREFIX = 'devices';

const userDevicesTabRecordFragment = graphql`
  fragment userDevicesTab_record on OrgDevice @inline {
    id
    displayName
    source
    sourceId
    operatingSystem
    lastSeenAt
    linkable
    connection {
      name
      provider
    }
    customers {
      ...customerOption_organization
    }
    suggestions {
      matchedKeys
      machine {
        ...linkMachineFields_machine
      }
    }
  }
`;

/**
 * The selected account's devices (S3), read whole. `managed` holds the agent machines linked to its directory records,
 * `unmanaged` the records no agent runs on (D23).
 */
const userDevicesTabQuery = graphql`
  query userDevicesTabQuery($id: ID!) {
    directoryAccount(id: $id) {
      devices {
        managed {
          machine {
            ...linkMachineFields_machine
          }
          directoryDevice {
            ...userDevicesTab_record
          }
        }
        unmanaged {
          directoryDevice {
            ...userDevicesTab_record
          }
        }
      }
    }
  }
`;

type Devices = NonNullable<userDevicesTabQuery$data['directoryAccount']>['devices'];

const DEVICE_COLUMNS = {
  device: { id: 'device', header: 'Device', width: 'flex-[2] min-w-0' },
  // A phone keeps the device, its status and the open button (Figma 1019:35893).
  status: { id: 'status', header: 'Status', width: 'flex-none content-md:w-48 content-md:shrink-0' },
  os: { id: 'os', header: 'OS', width: 'flex-1 min-w-0', hideAt: 'md' },
  customer: { id: 'customer', header: 'Customer', width: 'flex-[2] min-w-0', hideAt: 'lg' },
  // Figma's "..." holds Update Status, which is not in the contract (F5): its slot carries Link instead.
  actions: { id: 'actions', width: 'w-12 shrink-0 flex-none content-md:w-28', align: 'right' },
  // The grid only: there every action is a column of its own, so Link leaves the card rows' shared `actions` cell.
  link: { id: 'link', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

const SUGGESTED_COLUMNS = {
  device: { id: 'device', header: 'Entra ID Device', width: 'flex-1 min-w-0' },
  match: { id: 'match', header: 'Possible Match', width: 'flex-1 min-w-0', hideAt: 'md' },
  why: { id: 'why', header: 'Why', width: 'flex-1 min-w-0', hideAt: 'md' },
  link: { id: 'link', width: 'w-12 shrink-0 flex-none', align: 'right' },
} satisfies Record<string, TableSkeletonColumn>;

/** A row as its cells read it; every field but `id` is absent on a loading row. */
interface DeviceRow {
  id: string;
  name?: string;
  detail?: string;
  /** The agent machine linked to the record: its row reads MANAGED and opens the device page. */
  machine?: LinkMachine | null;
  os?: string | null;
  customer?: UserRow;
  /** What Link opens with; null when the record cannot carry an agent (D27) or is linked. */
  link?: LinkRecord | null;
}

/** One record with a possible match (D24): the first suggestion is POSSIBLE MATCH, its keys WHY. */
interface SuggestedRow {
  id: string;
  name?: string;
  detail?: string;
  match?: LinkMachine;
  why?: string;
  link?: LinkRecord;
}

function readRecord(ref: userDevicesTab_record$key) {
  const record = readInlineData(userDevicesTabRecordFragment, ref);
  const origin = deviceOrigin(record.source, record.sourceId);
  const suggestions = record.suggestions.map(suggestion => ({
    machine: toLinkMachine(suggestion.machine),
    why: matchedKeysLabel(suggestion.matchedKeys),
  }));
  return {
    id: record.id,
    name: record.displayName,
    detail: recordDetail(origin, record.lastSeenAt),
    os: record.operatingSystem,
    customer: {
      id: record.id,
      customers: record.customers.map(customer => toCustomer(toCustomerOption(customer))),
      tenant: record.connection,
    } satisfies UserRow,
    suggestions,
    link: record.linkable
      ? ({
          id: record.id,
          name: record.displayName,
          origin: origin.name,
          suggestions: suggestions.map(suggestion => suggestion.machine),
        } satisfies LinkRecord)
      : null,
  };
}

/** One table (D23): the machines first, then the records no agent runs on. */
function toDeviceRows({ managed, unmanaged }: Devices): DeviceRow[] {
  return [
    ...managed.map(({ machine, directoryDevice }): DeviceRow => {
      const record = readRecord(directoryDevice);
      const linked = machine ? toLinkMachine(machine) : null;
      return {
        id: record.id,
        // A machine deleted outright reads null until the next match (contract §11.2): the record stands in for it.
        name: linked?.name ?? record.name,
        detail: linked?.hostname ?? record.detail,
        machine: linked,
        os: record.os,
        customer: record.customer,
        link: null,
      };
    }),
    ...unmanaged.map(({ directoryDevice }): DeviceRow => {
      const record = readRecord(directoryDevice);
      return {
        id: record.id,
        name: record.name,
        detail: record.detail,
        machine: null,
        os: record.os,
        customer: record.customer,
        link: record.link,
      };
    }),
  ];
}

function toSuggestedRows({ unmanaged }: Devices): SuggestedRow[] {
  return unmanaged.flatMap(({ directoryDevice }) => {
    const record = readRecord(directoryDevice);
    const [best] = record.suggestions;
    if (!best || !record.link) return [];
    return [
      {
        id: record.id,
        name: record.name,
        detail: record.detail,
        match: best.machine,
        why: best.why,
        link: record.link,
      },
    ];
  });
}

function DeviceCell({ row }: { row: DeviceRow }) {
  const loading = useLoadingScope();
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      {row.machine && (
        <span data-loading-optional className="shrink-0">
          <DeviceTypeTile type={row.machine.type} />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col justify-center">
        <TruncateText className={loading ? 'w-32' : undefined}>{row.name ?? ''}</TruncateText>
        <TruncateText variant="h6" tone="secondary" className={loading ? 'w-24' : undefined}>
          {row.detail ?? ''}
        </TruncateText>
      </div>
    </div>
  );
}

const GRID_DEVICE_ICON_CLASS = 'h-5 w-5';

/** DEVICE column in the grid layout: one line, a machine's type icon, the name, then the card's second line. */
function DeviceGridCell({ row }: { row: DeviceRow }) {
  return (
    <DataTable.Cell
      leading={
        row.machine
          ? {
              type: 'icon',
              icon: renderDeviceTypeIcon(row.machine.type ?? undefined, GRID_DEVICE_ICON_CLASS) ?? (
                <MonitorIcon className={GRID_DEVICE_ICON_CLASS} />
              ),
            }
          : undefined
      }
      // A row still being read has no name: the cell draws it as a bar.
      text={row.name ?? ''}
      secondary={row.detail}
    />
  );
}

/** MANAGED or NOT SUPPORTED (Figma 1014:1660). */
function StatusCell({ row }: { row: DeviceRow }) {
  if (row.machine) {
    return <Tag label="Managed" variant="success" icon={<CheckCircleIcon size={16} />} className="w-fit" />;
  }
  return (
    <Tag
      label="Not supported"
      variant="grey"
      icon={<MinusCircleIcon size={16} />}
      loading={row.name === undefined}
      className="w-fit"
    />
  );
}

/** The OS mark and the provider's own OS string (Figma 1014:1707); a string the mark does not know keeps the text. */
function OsCell({ row }: { row: DeviceRow }) {
  return (
    <div className="flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
      <OSTypeBadge osType={row.os ?? undefined} iconOnly iconSize="w-4 h-4 content-md:w-6 content-md:h-6" />
      <TruncateText loading={row.os === undefined}>{row.os ?? EMPTY_VALUE}</TruncateText>
    </div>
  );
}

/**
 * `grid`: the button's form in a grid table's action column, the 40px button with no border or fill of its own (the
 * shared `OpenRowButton`'s grid form).
 */
function LinkButton({
  name,
  onClick,
  requires,
  grid = false,
}: {
  name: string;
  onClick: () => void;
  /** What linking needs (Manage on Devices, RBAC): unmet, the button is disabled with the reason. */
  requires: ActionRequirement;
  grid?: boolean;
}) {
  return (
    <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
      <RequirementTooltip requires={requires}>
        <Button
          variant={grid ? 'transparent' : 'outline'}
          size="icon"
          onClick={onClick}
          disabled={isUnmet(requires)}
          leftIcon={<Link01Icon className="h-5 w-5" />}
          aria-label={`Link ${name}`}
          className={grid ? 'size-10 border-0 md:size-10' : 'bg-ods-card'}
        />
      </RequirementTooltip>
    </div>
  );
}

/** Link only on a record that can carry an agent; a phone links from Suggested Devices (Figma 1019:35893). */
function ActionsCell({
  row,
  onLink,
  requires,
}: {
  row: DeviceRow;
  onLink: (record: LinkRecord) => void;
  requires: ActionRequirement;
}) {
  const { link, machine, name } = row;
  return (
    <div className="flex items-center justify-end gap-[var(--spacing-system-xs)]">
      {link && (
        <div data-loading-optional className="hidden content-md:block">
          <LinkButton name={link.name} onClick={() => onLink(link)} requires={requires} />
        </div>
      )}
      <OpenRowButton
        label={`Open ${name ?? 'device'} in new tab`}
        disabled={!machine}
        onClick={machine ? openInNewTab(routes.devices.details(machine.machineId)) : () => undefined}
      />
    </div>
  );
}

const getRowId = (row: { id: string }) => row.id;
const DEVICES_SKELETON_ROWS = 2;
const SUGGESTED_SKELETON_ROWS = 1;

/**
 * The card rows' last column holds both actions (Link, from `content-md`, and open). The grid draws one action column
 * per action, so it gets these two in its place: Link on a record that can carry an agent, and open, inert on a record
 * no machine is linked to.
 */
function gridActionColumns(onLink: (record: LinkRecord) => void, requires: ActionRequirement): ColumnDef<DeviceRow>[] {
  const linkCell = ({ row }: { row: Row<DeviceRow> }) => {
    const { link } = row.original;
    return link ? <LinkButton grid name={link.name} onClick={() => onLink(link)} requires={requires} /> : null;
  };
  return [
    {
      id: DEVICE_COLUMNS.link.id,
      cell: linkCell,
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      enableHiding: false,
      meta: liveColumnMeta(DEVICE_COLUMNS.link, { gridKind: 'action', gridCell: linkCell }),
    },
    openRowColumn<DeviceRow>(DEVICE_COLUMNS.actions, row => ({
      label: `Open ${row.name ?? 'device'} in new tab`,
      href: row.machine ? routes.devices.details(row.machine.machineId) : null,
    })),
  ];
}

/**
 * The columns. Each data column also states what the grid layout reads: a `size` (its designed width) and a one-line
 * `gridCell` where the card cell has a second line (the status and the OS are one line already). `grid`: the table
 * draws the grid layout, whose actions are columns of their own (`gridActionColumns`). `requires`: what Link needs.
 */
function deviceColumns(
  onLink: (record: LinkRecord) => void,
  grid: boolean,
  requires: ActionRequirement,
): ColumnDef<DeviceRow>[] {
  return [
    {
      id: DEVICE_COLUMNS.device.id,
      header: DEVICE_COLUMNS.device.header,
      cell: ({ row }: { row: Row<DeviceRow> }) => <DeviceCell row={row.original} />,
      enableSorting: false,
      size: 340,
      minSize: GRID_MIN_WIDTH.icon,
      meta: liveColumnMeta(DEVICE_COLUMNS.device, {
        gridCell: ({ row }: { row: Row<DeviceRow> }) => <DeviceGridCell row={row.original} />,
      }),
    },
    {
      id: DEVICE_COLUMNS.status.id,
      header: DEVICE_COLUMNS.status.header,
      cell: ({ row }: { row: Row<DeviceRow> }) => <StatusCell row={row.original} />,
      enableSorting: false,
      size: 200,
      meta: liveColumnMeta(DEVICE_COLUMNS.status),
    },
    {
      id: DEVICE_COLUMNS.os.id,
      header: DEVICE_COLUMNS.os.header,
      cell: ({ row }: { row: Row<DeviceRow> }) => <OsCell row={row.original} />,
      enableSorting: false,
      size: 200,
      minSize: GRID_MIN_WIDTH.icon,
      meta: liveColumnMeta(DEVICE_COLUMNS.os, { label: 'OS' }),
    },
    {
      id: DEVICE_COLUMNS.customer.id,
      header: DEVICE_COLUMNS.customer.header,
      cell: ({ row }: { row: Row<DeviceRow> }) => (
        <CustomerCell row={row.original.customer ?? { id: row.original.id }} />
      ),
      enableSorting: false,
      size: 280,
      minSize: GRID_MIN_WIDTH.media,
      meta: liveColumnMeta(DEVICE_COLUMNS.customer, {
        gridCell: ({ row }: { row: Row<DeviceRow> }) => (
          <CustomerGridCell row={row.original.customer ?? { id: row.original.id }} />
        ),
      }),
    },
    ...(grid
      ? gridActionColumns(onLink, requires)
      : [
          {
            id: DEVICE_COLUMNS.actions.id,
            cell: ({ row }: { row: Row<DeviceRow> }) => (
              <ActionsCell row={row.original} onLink={onLink} requires={requires} />
            ),
            enableSorting: false,
            meta: liveColumnMeta(DEVICE_COLUMNS.actions),
          },
        ]),
  ];
}

/** The record's name over where it comes from; a phone has no match column, so its second line names the match (1019:35893). */
function SuggestedDeviceCell({ row }: { row: SuggestedRow }) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText>{row.name ?? ''}</TruncateText>
      <div className="min-w-0 content-md:hidden">
        <TruncateText variant="h6" tone="secondary">
          {`May be ${row.match?.name ?? ''}`}
        </TruncateText>
      </div>
      <div className="hidden min-w-0 content-md:block">
        <TruncateText variant="h6" tone="secondary">
          {row.detail ?? ''}
        </TruncateText>
      </div>
    </div>
  );
}

function PossibleMatchCell({ row }: { row: SuggestedRow }) {
  return (
    <div className="flex min-w-0 flex-col justify-center">
      <TruncateText>{row.match?.name ?? ''}</TruncateText>
      <TruncateText variant="h6" tone="secondary">
        Managed by OpenFrame
      </TruncateText>
    </div>
  );
}

/** ENTRA ID DEVICE column in the grid layout: one line, the record's name, then where it comes from. */
function SuggestedDeviceGridCell({ row }: { row: SuggestedRow }) {
  return <DataTable.Cell text={row.name ?? ''} secondary={row.detail} />;
}

/** POSSIBLE MATCH column in the grid layout: one line, the machine's name, then who manages it. */
function PossibleMatchGridCell({ row }: { row: SuggestedRow }) {
  return <DataTable.Cell text={row.match?.name ?? ''} secondary="Managed by OpenFrame" />;
}

/**
 * The columns. Each data column also states what the grid layout reads: a `size` (its designed width), a `label` in
 * sentence case, and a one-line `gridCell` where the card cell has a second line. Link is the grid's action column.
 */
function suggestedColumns(
  onLink: (record: LinkRecord) => void,
  requires: ActionRequirement,
): ColumnDef<SuggestedRow>[] {
  return [
    {
      id: SUGGESTED_COLUMNS.device.id,
      header: SUGGESTED_COLUMNS.device.header,
      cell: ({ row }: { row: Row<SuggestedRow> }) => <SuggestedDeviceCell row={row.original} />,
      enableSorting: false,
      size: 340,
      meta: liveColumnMeta(SUGGESTED_COLUMNS.device, {
        label: 'Entra ID device',
        gridCell: ({ row }: { row: Row<SuggestedRow> }) => <SuggestedDeviceGridCell row={row.original} />,
      }),
    },
    {
      id: SUGGESTED_COLUMNS.match.id,
      header: SUGGESTED_COLUMNS.match.header,
      cell: ({ row }: { row: Row<SuggestedRow> }) => <PossibleMatchCell row={row.original} />,
      enableSorting: false,
      size: 320,
      meta: liveColumnMeta(SUGGESTED_COLUMNS.match, {
        label: 'Possible match',
        gridCell: ({ row }: { row: Row<SuggestedRow> }) => <PossibleMatchGridCell row={row.original} />,
      }),
    },
    {
      id: SUGGESTED_COLUMNS.why.id,
      header: SUGGESTED_COLUMNS.why.header,
      cell: ({ row }: { row: Row<SuggestedRow> }) => <TruncateText>{row.original.why ?? ''}</TruncateText>,
      enableSorting: false,
      size: 220,
      meta: liveColumnMeta(SUGGESTED_COLUMNS.why),
    },
    {
      id: SUGGESTED_COLUMNS.link.id,
      cell: ({ row }: { row: Row<SuggestedRow> }) => {
        const { link } = row.original;
        return link ? <LinkButton name={link.name} onClick={() => onLink(link)} requires={requires} /> : null;
      },
      enableSorting: false,
      size: GRID_ACTION_COLUMN_SIZE,
      enableHiding: false,
      meta: liveColumnMeta(SUGGESTED_COLUMNS.link, {
        gridKind: 'action',
        gridCell: ({ row }: { row: Row<SuggestedRow> }) => {
          const { link } = row.original;
          return link ? <LinkButton grid name={link.name} onClick={() => onLink(link)} requires={requires} /> : null;
        },
      }),
    },
  ];
}

function DevicesTable({
  rows,
  onLink,
  requires,
  refresh,
}: {
  rows: readonly DeviceRow[] | null;
  onLink: (record: LinkRecord) => void;
  requires: ActionRequirement;
  refresh?: AutoRefreshControlProps;
}) {
  const loading = useLoadingScope();
  const tableGrid = useTableGrid('user-devices');
  const placeholderRows = useMemo(
    () => (loading ? loadingPlaceholderRows<DeviceRow>(DEVICES_SKELETON_ROWS) : null),
    [loading],
  );
  const table = useDataTable<DeviceRow>({
    data: placeholderRows ?? ((rows ?? []) as DeviceRow[]),
    columns: deviceColumns(onLink, tableGrid.layout === 'grid', requires),
    getRowId,
    enableSorting: false,
  });
  return (
    <LiveTable
      {...tableGrid}
      table={table}
      skeletonRows={DEVICES_SKELETON_ROWS}
      loadingCells={loading}
      stickyHeader={false}
      itemName="result"
      emptyState={oneLineEmptyState('No devices.')}
      refresh={refresh}
    />
  );
}

function SuggestedDevices({
  rows,
  onLink,
  requires,
}: {
  rows: readonly SuggestedRow[];
  onLink: (record: LinkRecord) => void;
  requires: ActionRequirement;
}) {
  const tableGrid = useTableGrid('user-device-matches');
  const table = useDataTable<SuggestedRow>({
    data: rows as SuggestedRow[],
    columns: suggestedColumns(onLink, requires),
    getRowId,
    enableSorting: false,
  });
  return (
    <section className="flex flex-col gap-[var(--spacing-system-xs)]">
      <div className="flex flex-col">
        <UserTabHeading title="Suggested Devices" />
        <p className="text-ods-text-secondary text-h6">
          Records from Entra ID that may be devices already in OpenFrame. Link them one at a time.
        </p>
      </div>
      <LiveTable
        {...tableGrid}
        table={table}
        skeletonRows={SUGGESTED_SKELETON_ROWS}
        stickyHeader={false}
        itemName="result"
        emptyState={oneLineEmptyState('No suggestions.')}
      />
    </section>
  );
}

/** The tab (Figma 1014:1660): the devices, then the records that may be one of them. */
/** The tab's sections, from the devices read (`null` while they are), with the table's auto-refresh picker once they are. */
function DevicesSections({
  devices,
  onLinked,
  refresh,
}: {
  devices: Devices | null;
  onLinked: () => void;
  refresh?: AutoRefreshControlProps;
}) {
  const [linking, setLinking] = useState<LinkRecord | null>(null);
  // Linking a record to an OpenFrame device writes the device (Manage on Devices, RBAC): Link is drawn disabled without.
  const manageDevices = usePermissionRequirement('DEVICES_MANAGE');
  const rows = devices ? toDeviceRows(devices) : null;
  const suggested = devices ? toSuggestedRows(devices) : [];
  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)]">
      <div className="flex flex-col gap-[var(--spacing-system-xs)]">
        <UserTabHeading title="Devices" />
        {/* The table's own empty state, as on the other two tabs. */}
        {rows?.length === 0 ? (
          <DataTable.Empty {...oneLineEmptyState('No devices are tied to this user.')} />
        ) : (
          <DevicesTable rows={rows} onLink={setLinking} requires={manageDevices} refresh={refresh} />
        )}
      </div>
      {suggested.length > 0 && <SuggestedDevices rows={suggested} onLink={setLinking} requires={manageDevices} />}
      {linking && (
        <LinkDeviceModal
          key={linking.id}
          record={linking}
          onClose={() => setLinking(null)}
          onLinked={() => {
            setLinking(null);
            onLinked();
          }}
        />
      )}
    </div>
  );
}

/** User page → Devices (Figma 1014:1660). `memo`'d: `TabNavigation` defers the body. */
export const UserDevicesTab = memo(function UserDevicesTabImpl({
  id,
  loading = false,
}: {
  id: string;
  loading?: boolean;
}) {
  return (
    <LoadingSuspense live label="Loading devices" gated={loading}>
      <UserDevicesReader id={id} />
    </LoadingSuspense>
  );
});

function UserDevicesReader({ id }: { id: string }) {
  // The loaded table's auto-refresh picker, on the URL's interval (no timer: the loaded table runs it).
  const { control: refresh } = useAutoRefresh({ prefix: DEVICES_REFRESH_PREFIX });
  if (useLoadingScope()) return <DevicesSections devices={null} onLinked={() => undefined} refresh={refresh} />;
  return <UserDevicesQuery id={id} />;
}

function UserDevicesQuery({ id }: { id: string }) {
  const retryKey = useRetryKey();
  // A link moves a record between the lists (contract §5: the UI refetches after a mutation).
  const [links, setLinks] = useState(0);
  const variables = { id };
  const { directoryAccount } = useLazyLoadQuery<UserDevicesTabQueryType>(userDevicesTabQuery, variables, {
    fetchPolicy: 'store-and-network',
    fetchKey: `${retryKey}:${links}`,
  });
  // The devices in one read, so the auto-refresh reads them again silently, under the tab's own key
  // (`devicesRefresh`) beside the user page's other tabs.
  const refetch = useRefetchPage<UserDevicesTabQueryType>(userDevicesTabQuery, variables);
  const { control: refresh } = useAutoRefresh({ prefix: DEVICES_REFRESH_PREFIX, refetch });
  // A missing account is the header's to say ("User not found").
  if (!directoryAccount) return null;
  return (
    <DevicesSections
      devices={directoryAccount.devices}
      onLinked={() => setLinks(count => count + 1)}
      refresh={refresh}
    />
  );
}
