'use client';

import { MailboxIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { EmptyState } from '@/app/components/shared';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { useEveryCustomerRequirement } from '@/app/hooks/use-every-customer-requirement';
import { routes } from '@/lib/routes';

/**
 * The Mailboxes page with no mailbox at all. Its Connect mailbox is disabled with the reason for a person limited to some
 * customers: a new mailbox is for all of them.
 */
export function NoMailboxes() {
  const everyCustomer = useEveryCustomerRequirement('TICKETS_MANAGE');
  const requires = useCustomerLimit() === 'limited' ? everyCustomer : undefined;
  return (
    <EmptyState
      icon={<MailboxIcon />}
      title="No mailboxes connected yet"
      description="Connect a support mailbox: the emails forwarded from it become tickets."
      button={
        <RequirementTooltip requires={requires} className="w-full content-md:w-auto">
          <Button
            variant="outline"
            href={routes.settings.emailToTicket.new()}
            disabled={isUnmet(requires)}
            className="w-full content-md:w-auto"
          >
            Connect mailbox
          </Button>
        </RequirementTooltip>
      }
    />
  );
}
