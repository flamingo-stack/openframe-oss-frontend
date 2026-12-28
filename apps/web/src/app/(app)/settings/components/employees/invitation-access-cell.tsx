'use client';

import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { invitationAccessCell_invitation$key } from '@/__generated__/invitationAccessCell_invitation.graphql';
import { useCustomerLimit } from '@/app/hooks/use-customer-limit';
import { invitationAccess } from './person-access';
import { PersonAccessCell } from './person-access-cell';
import { PersonAccessGridCell } from './person-access-grid-cell';

const invitationAccessCellFragment = graphql`
  fragment invitationAccessCell_invitation on Invitation {
    ...personAccess_invitation
  }
`;

interface InvitationAccessCellProps {
  invitation: invitationAccessCell_invitation$key;
  column: 'role' | 'customers';
}

/** A row still being read (a loading scope) has no fragment to read: null, and the cell draws its loading form. */
function useInvitationAccess(invitation: invitationAccessCell_invitation$key) {
  const data = useFragment(invitationAccessCellFragment, useLoadingScope() ? null : invitation);
  const viewer = useCustomerLimit();
  return data ? invitationAccess(data, viewer) : null;
}

/** ROLE and CUSTOMERS of the invitations table while roles are drawn: what the invitee will get. */
export function InvitationAccessCell({ invitation, column }: InvitationAccessCellProps) {
  return <PersonAccessCell access={useInvitationAccess(invitation)} column={column} />;
}

export function InvitationAccessGridCell({ invitation, column }: InvitationAccessCellProps) {
  return <PersonAccessGridCell access={useInvitationAccess(invitation)} column={column} />;
}
