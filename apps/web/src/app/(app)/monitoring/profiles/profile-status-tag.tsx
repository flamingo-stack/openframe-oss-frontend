'use client';

import { Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { MdmProfileStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { PROFILE_STATUSES } from './profile-contract';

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
