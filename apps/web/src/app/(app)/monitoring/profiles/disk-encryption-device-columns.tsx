'use client';

import { type ColumnDef, Tag, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { diskEncryptionStateLabel } from '@/app/(app)/devices/mdm/utils/mdm-presentation';
import type { AvatarOption } from '@/app/(app)/tickets/hooks/use-ticket-options';
import { liveColumnMeta } from '@/app/components/shared/table-column-layout';
import { DiskEncryptionState } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { presentationFor } from '@/lib/exhaustive-map';
import { DISK_ENCRYPTION_STATE_FILTER_OPTIONS } from './disk-encryption-contract';
import { CUSTOMERS_FILTER } from './profile-list-columns';
import { profileResultColumns } from './profile-result-columns';
import type { ProfileResultRow } from './profile-result-row';

export const STATES_FILTER = 'states';
// No incident status is read for these rows: the cell links to the incident by its id.
const NO_INCIDENTS = new Map<string, never>();

const stateVariants = {
  [DiskEncryptionState.ENCRYPTED]: 'success',
  [DiskEncryptionState.ENCRYPTING]: 'selectedCyan',
  [DiskEncryptionState.VERIFYING]: 'selectedCyan',
  [DiskEncryptionState.PENDING]: 'warning',
  [DiskEncryptionState.FAILED]: 'error',
  [DiskEncryptionState.NOT_REQUIRED]: 'grey',
  [DiskEncryptionState.NOT_MANAGED]: 'grey',
} as const satisfies Record<DiskEncryptionState, string>;

function BitLockerStateTag({ state }: { state: string }) {
  // A loading row has no state yet (`loadingPlaceholderRows`).
  if (!state) return <Tag label="" loading />;
  return <Tag label={diskEncryptionStateLabel(state)} variant={presentationFor(stateVariants, state) ?? 'outline'} />;
}

export function diskEncryptionDeviceColumns(customers: readonly AvatarOption[]): ColumnDef<ProfileResultRow>[] {
  return profileResultColumns({
    customer: {
      id: CUSTOMERS_FILTER,
      filterOptions: customers.map(({ value, label }) => ({ id: value, label, value })),
    },
    status: {
      id: STATES_FILTER,
      header: 'BitLocker',
      size: 130,
      meta: liveColumnMeta(
        { id: STATES_FILTER, header: 'BitLocker', width: 'w-[130px]' },
        { filter: { options: DISK_ENCRYPTION_STATE_FILTER_OPTIONS } },
      ),
      cell: ({ row }) => <BitLockerStateTag state={row.original.status} />,
    },
    reason: {
      id: 'reason',
      header: 'Reason',
      size: 220,
      cell: ({ row }) => <TruncateText>{row.original.detail || EMPTY_VALUE}</TruncateText>,
    },
    incidents: NO_INCIDENTS,
  });
}
