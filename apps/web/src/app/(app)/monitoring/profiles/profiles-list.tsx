'use client';

import { SearchIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  type ColumnDef,
  type ColumnFiltersState,
  Input,
  PageLayout,
  Tag,
  TruncateText,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { CURSOR_PAGER_KEYS, prefixedParamName, useApiParams } from '@flamingo-stack/openframe-frontend-core/hooks';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { INCIDENT_SEVERITY_LABELS, labelOf } from '@/app/(app)/incidents/utils/incident-labels';
import type { AvatarOption } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { SectionLoadError } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useAutoRefresh } from '@/app/hooks/use-auto-refresh';
import { useClientPager } from '@/app/hooks/use-client-pager';
import { useSearchParam } from '@/app/hooks/use-search-param';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { pluralNoun } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { PROFILE_STATUSES } from './profile-contract';
import { profileDeviceTotal, statusCountKey } from './profile-metrics';
import { type ProfileListItem, useProfileCustomers, useProfiles } from './use-profiles';

const PAGE_SIZE = 20;

/**
 * The tab's pager keys (`profilesCursor`, …), beside its refresh key: Policies and Queries share the page's URL. The
 * page's tab switch clears them.
 */
const PAGER_PREFIX = 'profiles';
export const PROFILES_PAGER_PARAMS = CURSOR_PAGER_KEYS.map(key => prefixedParamName(PAGER_PREFIX, key));

const CUSTOMERS_FILTER = 'customers';
const STATUS_FILTER = 'status';

function filterValues(filters: ColumnFiltersState, id: string): string[] {
  const value = filters.find(filter => filter.id === id)?.value;
  return Array.isArray(value) ? value : [];
}

/**
 * The column filters, applied before the page is cut: the list is read whole and paged here, so a filter the table
 * applied itself would narrow only the page on screen.
 */
function matchesFilters(profile: ProfileListItem, filters: ColumnFiltersState): boolean {
  const customers = filterValues(filters, CUSTOMERS_FILTER);
  const statuses = PROFILE_STATUSES.filter(({ value }) => filterValues(filters, STATUS_FILTER).includes(value));
  return (
    (!customers.length || customers.some(id => profile.organizationIds.includes(id))) &&
    (!statuses.length || statuses.some(({ value }) => profile[statusCountKey[value]] > 0))
  );
}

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

export function WindowsProfiles() {
  return (
    <TableLayoutScope>
      <ProfilesList />
    </TableLayoutScope>
  );
}

function ProfilesList() {
  const router = useRouter();
  // The Monitoring page owns `search` across its tabs (a tab switch clears it), so the box writes it to the URL. A
  // search drops the tab's cursor in the same write.
  const { params, setParams } = useApiParams(
    { search: { type: 'string', default: '' } },
    { resetKeys: PROFILES_PAGER_PARAMS, resetHistory: 'push' },
  );
  const { search, setSearch } = useSearchParam(params.search, value => setParams({ search: value }), 300);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const refresh = useAutoRefresh({ prefix: PAGER_PREFIX });
  const query = useProfiles(refresh.queryInterval);
  const grid = useTableGrid('mdm-profiles');
  const customers = useProfileCustomers((query.data ?? []).flatMap(profile => profile.organizationIds));
  const columns = useMemo(() => makeColumns(customers.data ?? []), [customers.data]);
  const term = params.search.trim().toLowerCase();
  const visibleProfiles = query.data?.filter(
    profile => profile.name.toLowerCase().includes(term) && matchesFilters(profile, columnFilters),
  );
  const { pageRows, pager } = useClientPager(visibleProfiles, {
    prefix: PAGER_PREFIX,
    pageSize: PAGE_SIZE,
    resetOn: `${params.search}|${JSON.stringify(columnFilters)}`,
  });
  const table = useDataTable({
    data: pageRows,
    columns,
    getRowId: row => row.id,
    state: { columnFilters },
    onColumnFiltersChange: setColumnFilters,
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
            totalCount={visibleProfiles?.length}
            pager={pager}
            refresh={refresh.control}
            rowHref={row => routes.monitoring.profile(row.id)}
            {...grid}
          />
        )
      )}
    </PageLayout>
  );
}
