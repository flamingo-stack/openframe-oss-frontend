'use client';

import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { LockedScreen } from '@/app/components/shared/locked-screen';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import {
  everyCustomerPageMessage,
  needsEveryCustomer,
  type Permission,
  pageRestrictedMessage,
  pageRestrictedTitle,
} from '@/lib/access';
import { getLandingPath } from '@/lib/app-mode';

/** The access message itself: which area, which level, who can change it, and the way back to the landing page. */
export function AreaRestrictedScreen({ permission }: { permission: Permission }) {
  if (needsEveryCustomer(permission)) return <EveryCustomerAreaScreen permission={permission} />;
  return <RestrictedScreen permission={permission} description={pageRestrictedMessage(permission)} />;
}

/** An area closed to a person limited to some customers, whatever their role: they read that, not that the role is short. */
function EveryCustomerAreaScreen({ permission }: { permission: Permission }) {
  const message = useCustomerLimit() === 'limited' ? everyCustomerPageMessage : pageRestrictedMessage;
  return <RestrictedScreen permission={permission} description={message(permission)} />;
}

function RestrictedScreen({ permission, description }: { permission: Permission; description: string }) {
  return (
    <LockedScreen
      title={pageRestrictedTitle(permission)}
      description={description}
      actions={
        <Button variant="outline" href={getLandingPath()}>
          Go to home
        </Button>
      }
    />
  );
}
