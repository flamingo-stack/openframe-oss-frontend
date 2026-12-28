'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import { type Permission, pageRestrictedMessage, pageRestrictedTitle } from '@/lib/access';
import { getLandingPath } from '@/lib/app-mode';

/** The access message itself: which area, which level, who can change it, and the way back to the landing page. */
export function AreaRestrictedScreen({ permission }: { permission: Permission }) {
  return (
    <LockedScreen
      title={pageRestrictedTitle(permission)}
      description={pageRestrictedMessage(permission)}
      actions={
        <Button variant="outline" href={getLandingPath()}>
          Go to home
        </Button>
      }
    />
  );
}
