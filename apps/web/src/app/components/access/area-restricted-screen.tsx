'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import { needsEveryCustomer, type Permission, pageRestrictedMessage, pageRestrictedTitle } from '@/lib/access';
import { getLandingPath } from '@/lib/app-mode';
import { EveryCustomerAreaMessage } from './every-customer-area-message';

/** The access message itself: which area, which level, who can change it, and the way back to the landing page. */
export function AreaRestrictedScreen({ permission }: { permission: Permission }) {
  return (
    <LockedScreen
      title={pageRestrictedTitle(permission)}
      description={
        needsEveryCustomer(permission) ? (
          <EveryCustomerAreaMessage permission={permission} />
        ) : (
          pageRestrictedMessage(permission)
        )
      }
      actions={
        <Button variant="outline" href={getLandingPath()}>
          Go to home
        </Button>
      }
    />
  );
}
