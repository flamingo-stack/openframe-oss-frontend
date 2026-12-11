'use client';

import { Tag } from '@flamingo-stack/openframe-frontend-core/components/ui';
import type { MdmProfileStatus } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { presentationFor } from '@/lib/exhaustive-map';
import { PROFILE_STATUS_LABELS } from './profile-contract';

const statusVariants = {
  VERIFIED: 'success',
  VERIFYING: 'selectedCyan',
  PENDING: 'warning',
  FAILED: 'error',
} as const satisfies Record<MdmProfileStatus, string>;

export function ProfileStatusTag({ status }: { status: string }) {
  // A loading row has no status yet (`loadingPlaceholderRows`).
  if (!status) return <Tag label="" loading />;
  const label = presentationFor(PROFILE_STATUS_LABELS, status);
  const variant = presentationFor(statusVariants, status);
  return label && variant ? <Tag label={label} variant={variant} /> : EMPTY_VALUE;
}
