'use client';

import { MonitorIcon, Refresh02VrIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  ActionsMenuDropdown,
  actionColumn,
  type ColumnDef,
  type ColumnFiltersState,
  Tag,
  TruncateText,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  prefixedParamName,
  useApiParams,
  useCursorPager,
  useToast,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { IncidentStatusTag } from '@/app/(app)/incidents/components/incident-tags';
import { EmptyState, SectionLoadError } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import type { MdmProfileStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import type { Instant } from '@/lib/graphql-scalars';
import { getRelayErrorMessage } from '@/lib/handle-api-error';
import { routes } from '@/lib/routes';
import { isProfileRetryAvailable, PROFILE_STATUSES } from './profile-contract';
import {
  PROFILE_DEVICES_PAGE_SIZE,
  type ProfileIncident,
  useProfileDevices,
  useProfileIncidents,
  useRetryProfile,
} from './use-profiles';

export type ProfileResultRow = {
  key: string;
  profileId: string | null;
  machineId: string;
  name: string;
  customer: { id: string; name: string } | null;
  status: string;
  detail: string | null;
  updatedAt: Instant | null;
  incidentId: string | null;
};

const MENU_ICON = 'size-6 text-ods-text-secondary';

/**
 * The device table's pager keys (`devicesCursor`, …) and its refresh key. Its status filter stays `status`, the param
 * a link to a profile's failed devices carries (`routes.monitoring.profile(id, { status })`).
 */
const PAGER_PREFIX = 'devices';
const DEVICES_PAGER_PARAMS = CURSOR_PAGER_KEYS.map(key => prefixedParamName(PAGER_PREFIX, key));
const STATUS_FILTER = 'status';

const statusVariants = {
  VERIFIED: 'success',
  VERIFYING: 'selectedCyan',
  PENDING: 'warning',
  FAILED: 'error',
} as const satisfies Record<MdmProfileStatus, string>;

export function ProfileStatusTag({ status }: { status: string }) {
  // A loading row has no status yet (`loadingPlaceholderRows`).
  if (!status) return <Tag label="" loading />;
  const match = PROFILE_STATUSES.find(entry => entry.value === status);
  return match ? <Tag label={match.label} variant={statusVariants[match.value]} /> : EMPTY_VALUE;
}

const defaultResults: Partial<Record<string, string>> = {
  VERIFIED: 'Applied and checked',
  VERIFYING: 'Waiting for verification',
  PENDING: 'Waiting for the device',
} satisfies Partial<Record<MdmProfileStatus, string>>;

/** The row's incident: its status tag (and, on a device, its age), linking to it; "Open" while its status is read. */
export function IncidentCell({
  incidentId,
  incidents,
  showAge,
}: {
  incidentId: string | null;
  incidents: ReadonlyMap<string, ProfileIncident> | undefined;
  showAge?: boolean;
}) {
  if (!incidentId) return EMPTY_VALUE;
  const incident = incidents?.get(incidentId);
  return (
    <Link
      href={routes.incidents.details(incidentId)}
      data-no-row-click
      className="flex min-w-0 items-center gap-[var(--spacing-system-xs)] text-ods-accent hover:underline"
    >
      {incident ? <IncidentStatusTag status={incident.status} /> : 'Open'}
      {incident && showAge && (
        <span className="truncate text-ods-text-secondary text-h6">{formatRelativeTime(incident.detectedAt)}</span>
      )}
    </Link>
  );
}

function DeviceRowActions({ row }: { row: ProfileResultRow }) {
  const router = useRouter();
  const retry = useRetryProfile();
  const { toast } = useToast();
  const { profileId, machineId, status } = row;

  async function retryProfile(id: string) {
    try {
      await retry.mutateAsync({ profileId: id, machineId });
      toast({ title: 'Profile retry requested', variant: 'success' });
    } catch (error) {
      toast({ title: 'Could not retry the profile', description: getRelayErrorMessage(error), variant: 'destructive' });
    }
  }

  return (
    <ActionsMenuDropdown
      groups={[
        {
          items: [
            ...(profileId && isProfileRetryAvailable(status, profileId)
              ? [
                  {
                    id: 'retry',
                    label: 'Retry Profile',
                    icon: <Refresh02VrIcon className={MENU_ICON} />,
                    disabled: retry.isPending,
                    onClick: () => void retryProfile(profileId),
                  },
                ]
              : []),
            {
              id: 'open-device',
              label: 'Open Device',
              icon: <MonitorIcon className={MENU_ICON} />,
              onClick: () => router.push(routes.devices.details(machineId)),
            },
          ],
        },
      ]}
    />
  );
}

function deviceColumns(incidents: ReadonlyMap<string, ProfileIncident> | undefined): ColumnDef<ProfileResultRow>[] {
  return [
    {
      id: 'device',
      header: 'Device',
      size: 160,
      enableHiding: false,
      cell: ({ row }) => <TruncateText>{row.original.name}</TruncateText>,
    },
    {
      id: 'customer',
      header: 'Customer',
      size: 190,
      cell: ({ row: { original } }) =>
        original.customer ? (
          <Link
            href={routes.customers.details(original.customer.id)}
            data-no-row-click
            className="min-w-0 text-ods-accent underline hover:text-ods-accent-hover"
          >
            <TruncateText>{original.customer.name}</TruncateText>
          </Link>
        ) : (
          EMPTY_VALUE
        ),
    },
    {
      id: STATUS_FILTER,
      header: 'Status',
      size: 130,
      meta: liveColumnMeta(
        { id: STATUS_FILTER, header: 'Status', width: 'w-[130px]' },
        { filter: { options: PROFILE_STATUSES.map(({ label, value }) => ({ id: value, label, value })) } },
      ),
      cell: ({ row }) => <ProfileStatusTag status={row.original.status} />,
    },
    {
      id: 'result',
      header: 'Result',
      size: 220,
      cell: ({ row }) => (
        <TruncateText>{row.original.detail || defaultResults[row.original.status] || EMPTY_VALUE}</TruncateText>
      ),
    },
    { id: 'since', header: 'Since', size: 110, cell: ({ row }) => formatDate(row.original.updatedAt) },
    {
      id: 'incident',
      header: 'Incident',
      size: 110,
      cell: ({ row }) => <IncidentCell incidentId={row.original.incidentId} incidents={incidents} />,
    },
    actionColumn<ProfileResultRow>({
      id: 'actions',
      cell: ({ row }) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          <DeviceRowActions row={row.original} />
        </div>
      ),
    }),
  ];
}

/** The profile page's devices: the table, or, while the profile reaches no device, the empty state in its place. */
export function ProfileDeviceResults({ profileId, deviceTotal }: { profileId: string; deviceTotal: number }) {
  if (!deviceTotal)
    return (
      <EmptyState
        icon={<MonitorIcon className="size-6 text-ods-text-secondary" />}
        title="No devices yet"
        description="None of this profile's customers has a Windows device in MDM yet."
      />
    );
  return <ProfileDeviceTable profileId={profileId} />;
}

function ProfileDeviceTable({ profileId }: { profileId: string }) {
  const router = useRouter();
  const { params, setParams } = useApiParams(
    { [STATUS_FILTER]: { type: 'array', default: [] } },
    { resetKeys: DEVICES_PAGER_PARAMS, resetHistory: 'push' },
  );
  const statuses = PROFILE_STATUSES.filter(({ value }) => params[STATUS_FILTER].includes(value)).map(
    ({ value }) => value,
  );
  const pager = useCursorPager({ prefix: PAGER_PREFIX, pageSize: PROFILE_DEVICES_PAGE_SIZE, resetOn: statuses.join() });
  const refresh = useAutoRefresh({ prefix: PAGER_PREFIX });
  const query = useProfileDevices(profileId, statuses, pager.variables.after, refresh.queryInterval);
  const rows = query.data?.edges.map(({ node }): ProfileResultRow => ({
    key: node.machine.machineId,
    profileId,
    machineId: node.machine.machineId,
    name: node.machine.displayName || node.machine.hostname || node.machine.machineId,
    customer: node.machine.organization,
    status: node.status,
    detail: node.detail ?? null,
    updatedAt: node.updatedAt ?? null,
    incidentId: node.incidentId ?? null,
  }));
  const incidents = useProfileIncidents((rows ?? []).filter(row => row.incidentId).map(row => row.machineId));
  const columns = deviceColumns(incidents.data);
  const columnFilters: ColumnFiltersState = statuses.length ? [{ id: STATUS_FILTER, value: statuses }] : [];
  const grid = useTableGrid('mdm-profile-devices');
  const table = useDataTable({
    data: rows ?? [],
    columns,
    getRowId: row => row.key,
    enableSorting: false,
    state: { columnFilters },
    onColumnFiltersChange: updater => {
      const next = typeof updater === 'function' ? updater(columnFilters) : updater;
      const value = next.find(filter => filter.id === STATUS_FILTER)?.value;
      setParams({ [STATUS_FILTER]: Array.isArray(value) ? value : [] });
    },
  });

  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      <h2 className="text-h5">Devices</h2>
      {query.isError && (
        <SectionLoadError message="Couldn't load device results." onRetry={() => void query.refetch()} />
      )}
      {query.isPending ? (
        <LiveTable
          columns={columns}
          pageSize={PROFILE_DEVICES_PAGE_SIZE}
          itemName="result"
          pager={null}
          refresh={refresh.control}
          {...grid}
        />
      ) : (
        <LiveTable
          table={table}
          pageSize={PROFILE_DEVICES_PAGE_SIZE}
          itemName="result"
          pager={pager.footerProps(query.data?.pageInfo)}
          refresh={refresh.control}
          isPending={query.isPlaceholderData}
          // A row is not a link: its Customer and Incident cells are links of their own, and an anchor cannot hold one.
          onRowClick={row => router.push(routes.devices.details(row.machineId))}
          {...grid}
        />
      )}
    </section>
  );
}
