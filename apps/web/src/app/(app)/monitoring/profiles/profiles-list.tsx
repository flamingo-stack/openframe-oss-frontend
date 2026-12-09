'use client';

import {
  LayersIcon,
  PlusCircleIcon,
  SearchIcon,
  Settings02Icon,
} from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import {
  Button,
  type ColumnDef,
  type ColumnFiltersState,
  DashboardInfoCard,
  Input,
  PageLayout,
  TruncateText,
  useDataTable,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useGenerateWithAiAction } from '@/app/(app)/mingo/hooks/use-generate-with-ai-action';
import { DIALOG_INTENT } from '@/app/(app)/tickets/constants';
import type { AvatarOption } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { SectionLoadError } from '@/app/components/shared';
import { LiveTable } from '@/app/components/shared/live-table';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { TableLayoutScope, useTableGrid } from '@/app/components/shared/table-layout-scope';
import { isSaasTenantMode } from '@/lib/app-mode';
import { formatDate } from '@/lib/format-date';
import { pluralNoun } from '@/lib/pluralize';
import { routes } from '@/lib/routes';
import { profileFailureSummary, PROFILE_STATUSES } from './profile-contract';
import { ProfileDefaultsDialog } from './profile-defaults-dialog';
import { profileMetrics } from './profile-metrics';
import { type ProfileListItem, useProfileCustomers, useProfiles } from './use-profiles';

const EMPTY_PROFILES: readonly ProfileListItem[] = [];

export const PROFILES_HREF = routes.monitoring.root({ tab: 'profiles' });

function profileStatusSummary(profile: ProfileListItem, includeFailed = true): string {
  return PROFILE_STATUSES.filter(({ value }) => includeFailed || value !== 'FAILED')
    .map(({ value, label }) => ({ label, count: statusCount(profile, value) }))
    .filter(({ count }) => count > 0)
    .map(({ label, count }) => `${label} ${count}`)
    .join(' · ');
}

const statusCountKey = {
  VERIFIED: 'verified',
  VERIFYING: 'verifying',
  PENDING: 'pending',
  FAILED: 'failed',
} as const;

function statusCount(profile: ProfileListItem, status: keyof typeof statusCountKey): number {
  return profile[statusCountKey[status]];
}

function makeColumns(
  customers: readonly AvatarOption[],
  openFailedDevices: (id: string) => void,
): ColumnDef<ProfileListItem>[] {
  const customerNames = new Map(customers.map(({ value, label }) => [value, label]));
  return [
    {
      id: 'name',
      enableHiding: false,
      header: 'Name',
      size: 260,
      accessorKey: 'name',
      cell: ({ row }) => (
        <span className="flex min-w-0 items-center gap-[var(--spacing-system-s)]">
          <LayersIcon size={20} />
          <TruncateText>{row.original.name}</TruncateText>
        </span>
      ),
    },
    {
      id: 'customers',
      header: 'Customers',
      size: 150,
      accessorFn: row => row.organizationIds,
      filterFn: (row, _, values: string[]) =>
        !values?.length || values.some(id => row.original.organizationIds.includes(id)),
      meta: liveColumnMeta(
        { id: 'customers', header: 'Customers', width: 'w-[150px]' },
        {
          filter: { options: customers.map(({ value, label }) => ({ id: value, label, value })) },
        },
      ),
      cell: ({ row }) => {
        const ids = row.original.organizationIds ?? [];
        const label = ids.length === 1 ? customerNames.get(ids[0]) : undefined;
        return <TruncateText>{label ?? `${ids.length} ${pluralNoun(ids.length, 'customer')}`}</TruncateText>;
      },
    },
    {
      id: 'status',
      header: 'Status',
      size: 280,
      accessorFn: profile => profileStatusSummary(profile),
      filterFn: (row, _, values: (keyof typeof statusCountKey)[]) =>
        !values?.length || values.some(value => statusCount(row.original, value) > 0),
      meta: liveColumnMeta(
        { id: 'status', header: 'Status', width: 'flex-1 min-w-0' },
        {
          filter: { options: PROFILE_STATUSES.map(({ label, value }) => ({ id: value, label, value })) },
        },
      ),
      cell: ({ row: { original } }) => {
        const status = profileStatusSummary(original, false);
        return (
          <div className="flex flex-wrap items-baseline gap-x-[var(--spacing-system-xs)] text-h6">
            {status && <span>{status}</span>}
            {original.failed > 0 ? (
              <>
                {status && <span aria-hidden="true">·</span>}
                <Button
                  type="button"
                  variant="link"
                  data-no-row-click
                  noPaddingX
                  className="h-auto text-h6"
                  onClick={() => openFailedDevices(original.id)}
                >
                  Failed {original.failed}
                </Button>
              </>
            ) : (
              !status && 'No devices'
            )}
          </div>
        );
      },
    },
    {
      id: 'failure',
      header: 'When it fails',
      size: 170,
      cell: ({ row }) => {
        const rule = row.original.incidentRule;
        const summary = profileFailureSummary(rule);
        if (rule && !rule.createIncident) return summary;
        return <TruncateText>{summary}</TruncateText>;
      },
    },
    {
      id: 'added',
      header: 'Added',
      size: 140,
      cell: ({ row }) => formatDate(row.original.createdAt),
    },
    openRowColumn({ id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right', hideAt: 'md' }, profile => ({
      label: `Open ${profile.name} in a new tab`,
      href: routes.monitoring.profile(profile.id),
    })),
  ];
}

export function WindowsProfiles() {
  return isSaasTenantMode() ? (
    <TableLayoutScope>
      <ProfilesList />
    </TableLayoutScope>
  ) : null;
}

function ProfilesList() {
  const router = useRouter();
  const query = useProfiles();
  const [search, setSearch] = useState('');
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [showDefaults, setShowDefaults] = useState(false);
  const generateWithAi = useGenerateWithAiAction(DIALOG_INTENT.CREATE_PROFILE);
  const grid = useTableGrid('mdm-profiles');
  const profiles = query.data ?? EMPTY_PROFILES;
  const customers = useProfileCustomers(profiles.flatMap(profile => profile.organizationIds));
  const columns = useMemo(
    () => makeColumns(customers.data ?? [], id => router.push(routes.monitoring.profile(id, { status: 'FAILED' }))),
    [customers.data, router],
  );
  const metrics = profileMetrics(query.data);
  const filter = search.trim().toLowerCase();
  const visibleProfiles = useMemo(
    () => (filter ? profiles.filter(profile => profile.name.toLowerCase().includes(filter)) : [...profiles]),
    [filter, profiles],
  );
  const table = useDataTable({
    data: visibleProfiles,
    columns,
    getRowId: row => row.id,
    clientSideFiltering: true,
    state: { columnFilters },
    onColumnFiltersChange: setColumnFilters,
  });

  return (
    <PageLayout
      title="Configuration Profiles"
      subtitle="Apply Windows settings over MDM. Use Policies to check device compliance."
      actions={[
        {
          label: 'Incident Defaults',
          variant: 'outline',
          icon: <Settings02Icon size={24} />,
          onClick: () => setShowDefaults(true),
        },
        {
          label: 'Add Profile',
          variant: 'accent',
          icon: <PlusCircleIcon size={24} />,
          onClick: () => router.push(routes.monitoring.profileNew),
          iconAction: generateWithAi,
        },
      ]}
      className="px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
    >
      {query.isError && (
        <SectionLoadError message="Couldn't load configuration profiles." onRetry={() => void query.refetch()} />
      )}
      <div className="grid grid-cols-2 gap-[var(--spacing-system-m)] content-lg:grid-cols-4">
        <DashboardInfoCard
          title="Total Profiles"
          caption="Custom Windows profiles"
          value={metrics.totalProfiles}
          loading={query.isPending}
        />
        <DashboardInfoCard
          title="Verified"
          value={metrics.verified.value}
          caption="In place on PCs"
          showProgress
          percentage={metrics.verified.percentage}
          percentageDisplay="plain"
          progressSize={{ base: 24, md: 40 }}
          valueClassName="text-h3"
          progressVariant="success"
          loading={query.isPending}
        />
        <DashboardInfoCard
          title="Failed"
          value={metrics.failed.value}
          loading={query.isPending}
          caption="Refused by a PC"
          showProgress
          progressVariant="error"
          percentageDisplay="plain"
          percentage={metrics.failed.percentage}
        />
        <DashboardInfoCard
          title="Pending"
          value={metrics.pending.value}
          loading={query.isPending}
          caption="Waiting for the PC"
          showProgress
          progressVariant="warning"
          percentageDisplay="plain"
          percentage={metrics.pending.percentage}
        />
      </div>
      <Input
        userValue
        aria-label="Search configuration profiles"
        placeholder="Search for Configuration Profiles"
        value={search}
        onChange={event => setSearch(event.target.value)}
        startAdornment={<SearchIcon />}
      />
      {query.isPending ? (
        <LiveTable columns={columns} skeletonRows={5} itemName="configuration profile" {...grid} />
      ) : (
        query.data && (
          <LiveTable
            table={table}
            skeletonRows={5}
            itemName="configuration profile"
            rowHref={row => routes.monitoring.profile(row.id)}
            {...grid}
          />
        )
      )}
      {showDefaults && (
        <ProfileDefaultsDialog existingProfileCount={query.data?.length} onClose={() => setShowDefaults(false)} />
      )}
    </PageLayout>
  );
}
