'use client';

import { actionColumn, type ColumnDef, Tag, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { diskEncryptionStateLabel } from '@/app/(app)/devices/mdm/utils/mdm-presentation';
import type { AvatarOption } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import type { DiskEncryptionState } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { presentationFor } from '@/lib/exhaustive-map';
import { formatDate } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import { DISK_ENCRYPTION_STATE_FILTER_OPTIONS } from './disk-encryption-contract';
import { ProfileDeviceRowActions } from './profile-device-row-actions';
import { ProfileIncidentCell } from './profile-incident-cell';
import type { ProfileResultRow } from './profile-result-row';

export const CUSTOMERS_FILTER = 'customers';
export const STATES_FILTER = 'states';
// No incident status is read for these rows: the cell links to the incident by its id.
const NO_INCIDENTS = new Map<string, never>();

const stateVariants = {
  ENCRYPTED: 'success',
  ENCRYPTING: 'selectedCyan',
  VERIFYING: 'selectedCyan',
  PENDING: 'warning',
  FAILED: 'error',
  NOT_REQUIRED: 'grey',
  NOT_MANAGED: 'grey',
} as const satisfies Record<DiskEncryptionState, string>;

function BitLockerStateTag({ state }: { state: string }) {
  // A loading row has no state yet (`loadingPlaceholderRows`).
  if (!state) return <Tag label="" loading />;
  return <Tag label={diskEncryptionStateLabel(state)} variant={presentationFor(stateVariants, state) ?? 'outline'} />;
}

export function diskEncryptionDeviceColumns(customers: readonly AvatarOption[]): ColumnDef<ProfileResultRow>[] {
  return [
    {
      id: 'device',
      header: 'Device',
      size: 160,
      enableHiding: false,
      cell: ({ row }) => <TruncateText>{row.original.name}</TruncateText>,
    },
    {
      id: CUSTOMERS_FILTER,
      header: 'Customer',
      size: 190,
      meta: liveColumnMeta(
        { id: CUSTOMERS_FILTER, header: 'Customer', width: 'w-[190px]' },
        { filter: { options: customers.map(({ value, label }) => ({ id: value, label, value })) } },
      ),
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
      id: STATES_FILTER,
      header: 'BitLocker',
      size: 130,
      meta: liveColumnMeta(
        { id: STATES_FILTER, header: 'BitLocker', width: 'w-[130px]' },
        { filter: { options: DISK_ENCRYPTION_STATE_FILTER_OPTIONS } },
      ),
      cell: ({ row }) => <BitLockerStateTag state={row.original.status} />,
    },
    {
      id: 'reason',
      header: 'Reason',
      size: 220,
      cell: ({ row }) => <TruncateText>{row.original.detail || EMPTY_VALUE}</TruncateText>,
    },
    { id: 'since', header: 'Since', size: 110, cell: ({ row }) => formatDate(row.original.updatedAt) },
    {
      id: 'incident',
      header: 'Incident',
      size: 110,
      cell: ({ row }) => <ProfileIncidentCell incidentId={row.original.incidentId} incidents={NO_INCIDENTS} />,
    },
    actionColumn<ProfileResultRow>({
      id: 'actions',
      cell: ({ row }) => (
        <div data-no-row-click className="pointer-events-auto flex items-center justify-end">
          <ProfileDeviceRowActions row={row.original} />
        </div>
      ),
    }),
  ];
}
