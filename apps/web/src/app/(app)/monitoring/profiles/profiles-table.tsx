'use client';

import { SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  Input,
  PageLayout,
  Tag,
  TruncateText,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import {
  CURSOR_PAGER_KEYS,
  prefixedParamName,
  useApiParams,
  useCursorPager,
} from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { INCIDENT_SEVERITY_LABELS, labelOf } from '@/app/(app)/incidents/utils/incident-labels';
import { multiColumnFilter } from '@/app/(app)/software/components/shared/column-filters';
import type { AvatarOption } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { SectionLoadError } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { pluralNoun } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { PROFILE_STATUSES } from './profile-contract';
import { profileDeviceTotal } from './profile-metrics';
import { type ProfileListItem, useProfileCustomers, useProfilesPage } from './use-profiles';

const PAGE_SIZE = 20;
const REFRESH_PREFIX = 'profiles';
const PAGER_PREFIX = 'profileConnection';
const PROFILES_PAGER_PARAMS = CURSOR_PAGER_KEYS.flatMap(key => [
  prefixedParamName(PAGER_PREFIX, key),
  prefixedParamName(REFRESH_PREFIX, key),
]);
export const PROFILES_RESET_PARAMS = [...PROFILES_PAGER_PARAMS, 'profilesCustomers', 'profilesStatuses'];

const CUSTOMERS_FILTER = 'customers';
const STATUS_FILTER = 'status';
const EMPTY_PROFILE_ROWS: ProfileListItem[] = [];

/** A row the table holds while the list is read (`loadingPlaceholderRows`): an id and nothing else. */
function isPlaceholder(profile: ProfileListItem): boolean {
  return profile.incidentRule === undefined;
}

function ProfileStatusCell({ profile }: { profile: ProfileListItem }) {
  if (isPlaceholder(profile)) return <Tag label="" loading />;
  const total = profileDeviceTotal(profile);
  if (!total) return <span className="text-ods-text-secondary text-h6">No devices</span>;
  return (
    <span className="flex min-w-0 items-center gap-[var(--spacing-system-xs)]">
      {profile.failed > 0 && <Tag label={`${profile.failed} Failed`} variant="error" />}
      <span className={profile.failed > 0 ? 'text-ods-text-secondary text-h6' : undefined}>
        {profile.verified}/{total} verified
      </span>
    </span>
  );
}

function makeColumns(customers: readonly AvatarOption[]): ColumnDef<ProfileListItem>[] {
  const customerNames = new Map(customers.map(({ value, label }) => [value, label]));
  return [
    {
      id: 'name',
      enableHiding: false,
      header: 'Name',
      size: 260,
      accessorKey: 'name',
      cell: ({ row }) => <TruncateText>{row.original.name}</TruncateText>,
    },
    {
      id: CUSTOMERS_FILTER,
      header: 'Customers',
      size: 170,
      meta: liveColumnMeta(
        { id: CUSTOMERS_FILTER, header: 'Customers', width: 'w-[170px]' },
        {
          filter: { options: customers.map(({ value, label }) => ({ id: value, label, value })) },
        },
      ),
      cell: ({ row }) => {
        if (isPlaceholder(row.original)) return <TruncateText>{''}</TruncateText>;
        const ids = row.original.organizationIds;
        const label = ids.length === 1 ? customerNames.get(ids[0]) : undefined;
        return <TruncateText>{label ?? `${ids.length} ${pluralNoun(ids.length, 'customer')}`}</TruncateText>;
      },
    },
    {
      id: 'severity',
      header: 'Severity',
      size: 110,
      cell: ({ row: { original } }) =>
        isPlaceholder(original) ? (
          <TruncateText>{''}</TruncateText>
        ) : original.incidentRule.createIncident ? (
          labelOf(INCIDENT_SEVERITY_LABELS, original.incidentRule.severity)
        ) : (
          EMPTY_VALUE
        ),
    },
    {
      id: STATUS_FILTER,
      header: 'Status',
      size: 200,
      meta: liveColumnMeta(
        { id: STATUS_FILTER, header: 'Status', width: 'flex-1 min-w-0' },
        {
          filter: { options: PROFILE_STATUSES.map(({ label, value }) => ({ id: value, label, value })) },
        },
      ),
      cell: ({ row }) => <ProfileStatusCell profile={row.original} />,
    },
    {
      id: 'added',
      header: 'Added',
      size: 110,
      cell: ({ row }) => formatDate(row.original.createdAt),
    },
    openRowColumn({ id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' }, profile => ({
      label: `Open ${profile.name} in a new tab`,
      href: routes.monitoring.profile(profile.id),
    })),
  ];
}

export function ProfilesTable() {
  const router = useRouter();
  // The Monitoring page owns `search` across its tabs (a tab switch clears it), so the box writes it to the URL. A
  // search drops the tab's cursor in the same write.
  const { params, setParams } = useApiParams(
    {
      search: { type: 'string', default: '' },
      profilesCustomers: { type: 'array', default: [] },
      profilesStatuses: { type: 'array', default: [] },
    },
    { resetKeys: PROFILES_PAGER_PARAMS, resetHistory: 'push' },
  );
  const { search, setSearch } = useSearchParam(params.search, value => setParams({ search: value }), 300);
  const statuses = PROFILE_STATUSES.map(({ value }) => value).filter(status =>
    params.profilesStatuses.includes(status),
  );
  const { columnFilters, onColumnFiltersChange } = multiColumnFilter(
    { [CUSTOMERS_FILTER]: params.profilesCustomers, [STATUS_FILTER]: statuses },
    next => setParams({ profilesCustomers: next.customers, profilesStatuses: next.status }),
  );
  const pager = useCursorPager({
    prefix: PAGER_PREFIX,
    pageSize: PAGE_SIZE,
    serverPrev: true,
    resetOn: JSON.stringify(params),
  });
  const refresh = useAutoRefresh({ prefix: REFRESH_PREFIX });
  const query = useProfilesPage(
    {
      ...pager.variables,
      search: params.search.trim(),
      filter: { organizationIds: params.profilesCustomers, statuses },
    },
    refresh.queryInterval,
  );
  const grid = useTableGrid('mdm-profiles');
  const customers = useProfileCustomers(query.data?.organizationIds ?? []);
  const columns = makeColumns(customers.data ?? []);
  const { cursor, dropCursor } = pager;
  const emptyPage = query.data?.rows.length === 0;
  useEffect(() => {
    if (cursor && emptyPage) dropCursor();
  }, [cursor, dropCursor, emptyPage]);
  const table = useDataTable({
    data: query.data?.rows ?? EMPTY_PROFILE_ROWS,
    columns,
    getRowId: row => row.id,
    state: { columnFilters },
    onColumnFiltersChange,
  });

  return (
    <PageLayout
      title="Configuration Profiles"
      actions={[{ label: 'Add Profile', variant: 'accent', onClick: () => router.push(routes.monitoring.profileNew) }]}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      {query.isError && (
        <SectionLoadError message="Couldn't load configuration profiles." onRetry={() => void query.refetch()} />
      )}
      <Input
        userValue
        aria-label="Search configuration profiles"
        placeholder="Search for Configuration Profiles"
        value={search}
        onChange={event => setSearch(event.target.value)}
        startAdornment={<SearchIcon />}
      />
      {query.isPending ? (
        <LiveTable
          columns={columns}
          pageSize={PAGE_SIZE}
          itemName="result"
          pager={null}
          refresh={refresh.control}
          {...grid}
        />
      ) : (
        query.data && (
          <LiveTable
            table={table}
            pageSize={PAGE_SIZE}
            itemName="result"
            totalCount={query.data.filteredCount}
            pager={pager.footerProps(query.data.pageInfo)}
            refresh={refresh.control}
            rowHref={row => routes.monitoring.profile(row.id)}
            {...grid}
          />
        )
      )}
    </PageLayout>
  );
}
