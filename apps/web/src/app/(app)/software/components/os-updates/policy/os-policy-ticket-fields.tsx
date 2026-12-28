'use no memo';
'use client';

import { type Control, useController } from 'react-hook-form';
import { ProfileTicketFields } from '@/app/(app)/monitoring/profiles/profile-ticket-fields';
import type { OsPolicyFormValues } from './os-policy-schema';

interface OsPolicyTicketFieldsProps {
  control: Control<OsPolicyFormValues>;
  disabled: boolean;
}

/** Default Status and Default Assignee of the policy's tickets (design P2c), the same two the Windows profiles have. */
export function OsPolicyTicketFields({ control, disabled }: OsPolicyTicketFieldsProps) {
  const { field: status } = useController({ control, name: 'ticketStatusId' });
  const { field: assignee } = useController({ control, name: 'ticketAssigneeId' });
  return (
    <ProfileTicketFields
      rule={{ ticketStatusId: status.value, ticketAssigneeId: assignee.value }}
      onChange={next => {
        if (next.ticketStatusId !== status.value) status.onChange(next.ticketStatusId);
        if (next.ticketAssigneeId !== assignee.value) assignee.onChange(next.ticketAssigneeId);
      }}
      disabled={disabled}
    />
  );
}
