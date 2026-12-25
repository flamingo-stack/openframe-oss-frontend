'use client';

import { InfoHint, TruncateText } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { needsPermissionReason } from '@/lib/access';

/** Access the signed-in person may not see, with the reason: never the empty mark, which reads as "none". */
export function HiddenAccess() {
  return (
    <span className="pointer-events-auto flex min-w-0 items-center gap-[var(--spacing-system-xxs)]">
      <TruncateText tone="secondary">Hidden</TruncateText>
      <InfoHint label="hidden access">{needsPermissionReason('USERS_AND_ROLES_VIEW')}</InfoHint>
    </span>
  );
}
