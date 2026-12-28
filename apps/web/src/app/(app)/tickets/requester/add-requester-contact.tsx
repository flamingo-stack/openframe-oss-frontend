'use client';

import { PlusCircleIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { type ActionRequirement, Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { isUnmet, RequirementTooltip } from '@/app/components/access/requirement-tooltip';
import { usePermissionRequirement } from '@/app/hooks/use-permission-gate';
import { rawIdOfType } from '@/lib/relay-id';
import { ADD_CONTACT_TITLE } from '../../users/components/users-list/add-contact-form';
import { AddContactModal } from '../../users/components/users-list/add-contact-modal';
import { useSetTicketRequester } from '../hooks/use-ticket-detail-mutations';

interface AddRequesterContactProps {
  ticketId: string;
  /** The ticket's customer: a requester has to be there. None on a ticket with no customer, so the window asks. */
  organizationId: string | null;
  /** Who wrote the email the ticket came from: the window opens with this address. */
  senderAddress: string | undefined;
  /** Manage on Tickets (RBAC). The contact itself needs Manage on Cloud tenants, as on the Users list. */
  requires: ActionRequirement;
}

/**
 * Add Contact on a ticket from email that matched nobody (Figma IAM, 8.5): the sender becomes a contact of the ticket's
 * customer, and that contact the ticket's requester. The backend matches a sender only when the ticket is created, so
 * the page sets the requester itself.
 */
export function AddRequesterContact({ ticketId, organizationId, senderAddress, requires }: AddRequesterContactProps) {
  const [open, setOpen] = useState(false);
  const manageContacts = usePermissionRequirement('CLOUD_TENANTS_MANAGE');
  const needed = isUnmet(requires) ? requires : manageContacts;
  const setRequester = useSetTicketRequester(ticketId);

  return (
    <>
      <RequirementTooltip requires={needed} className="w-fit">
        <Button
          variant="outline"
          size="small"
          className="w-fit"
          leftIcon={<PlusCircleIcon />}
          onClick={() => setOpen(true)}
          disabled={setRequester.isPending || isUnmet(needed)}
        >
          {ADD_CONTACT_TITLE}
        </Button>
      </RequirementTooltip>
      {open && (
        <AddContactModal
          organizationId={organizationId ?? undefined}
          email={senderAddress}
          onClose={() => setOpen(false)}
          onAdded={profileId => setRequester.mutate(rawIdOfType('Profile', profileId))}
        />
      )}
    </>
  );
}
