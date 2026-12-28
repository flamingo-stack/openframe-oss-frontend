'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import { ADMIN_ROLE_RESTRICTED_MESSAGE, ADMIN_ROLE_RESTRICTED_TITLE } from '@/lib/access';
import { getLandingPath } from '@/lib/app-mode';

/** The access message of a page only the Owner and Admins may open. */
export function AdminRoleRestrictedScreen() {
  return (
    <LockedScreen
      title={ADMIN_ROLE_RESTRICTED_TITLE}
      description={ADMIN_ROLE_RESTRICTED_MESSAGE}
      actions={
        <Button variant="outline" href={getLandingPath()}>
          Go to home
        </Button>
      }
    />
  );
}
