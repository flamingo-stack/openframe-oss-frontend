'use client';

import { type ColumnDef, Tag, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { INCIDENT_SEVERITY_LABELS, labelOf } from '@/app/(app)/incidents/utils/incident-labels';
import type { AvatarOption } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { openRowColumn } from '@/app/components/shared/open-row-column';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { pluralNoun } from '@/lib/pluralize';
import { DISK_ENCRYPTION_COPY, profileHref, type ProfileListEntry } from './disk-encryption-contract';
import { PROFILE_STATUS_FILTER_OPTIONS } from './profile-contract';
import { profileDeviceTotal } from './profile-metrics';

export const CUSTOMERS_FILTER = 'customers';
export const STATUS_FILTER = 'status';

/** A profile's row: its Customers cell names its customer once the names are read, else counts them. */
export type ProfileListRow = ProfileListEntry & { customersLabel: string };

/**
 * The rows with their Customers label. The label is part of the row, not of the column: the table redraws a cell when
 * its row changes, and the names land after the rows.
 */
export function withCustomersLabel(
  rows: readonly ProfileListEntry[],
  customers: readonly AvatarOption[],
): ProfileListRow[] {
  const names = new Map(customers.map(({ value, label }) => [value, label]));
  return rows.map(row => {
    const ids = row.organizationIds;
    const name = ids.length === 1 ? names.get(ids[0]) : undefined;
    return { ...row, customersLabel: name ?? `${ids.length} ${pluralNoun(ids.length, 'customer')}` };
  });
}

/** A row the table holds while the list is read (`loadingPlaceholderRows`): an id and nothing else. */
function isPlaceholder(profile: ProfileListRow): boolean {
  return profile.incidentRule === undefined;
}

function ProfileStatusCell({ profile }: { profile: ProfileListRow }) {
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

/** The profiles list's columns; `customers` fills the Customers column's filter. */
export function profileListColumns(customers: readonly AvatarOption[]): ColumnDef<ProfileListRow>[] {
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
      // A loading row has no label yet (`loadingPlaceholderRows`).
      cell: ({ row }) => <TruncateText>{row.original.customersLabel ?? ''}</TruncateText>,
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
          filter: { options: PROFILE_STATUS_FILTER_OPTIONS },
        },
      ),
      cell: ({ row }) => <ProfileStatusCell profile={row.original} />,
    },
    {
      id: 'added',
      header: 'Added',
      size: 110,
      cell: ({ row: { original } }) =>
        isPlaceholder(original) ? (
          <TruncateText>{''}</TruncateText>
        ) : original.builtIn ? (
          DISK_ENCRYPTION_COPY.added
        ) : (
          formatDate(original.createdAt)
        ),
    },
    openRowColumn({ id: 'open', width: 'w-12 shrink-0 flex-none', align: 'right' }, profile => ({
      label: `Open ${profile.name} in a new tab`,
      href: profileHref(profile),
    })),
  ];
}
