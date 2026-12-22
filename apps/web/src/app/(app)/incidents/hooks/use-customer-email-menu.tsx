'use client';

import type { ActionsMenuGroup } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { usePermissionOrAdminGate } from '@/app/hooks/use-permission-gate';
import { INCIDENT_CUSTOMER_EMAIL_FLAG, INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { IncidentCustomerEmailDialog } from '../customer-email/incident-customer-email-dialog';
import type { IncidentGroup } from '../groups/insight-group-fields';

type CustomerEmailTarget = Pick<IncidentGroup, 'id' | 'organizationId'>;

/**
 * Email Customer in a grouped incident's ⋯ menu, whatever its status. Only with Manage on Incidents, the permission the
 * operations check (before roles: the Owner and Admins), and only where saas-api serves them: grouping and
 * email-to-ticket on, and
 * the item's own flag. Until all of that has answered yes there is no item and nothing is read.
 */
export function useCustomerEmailMenu(group: CustomerEmailTarget, onQueued: () => void) {
  const emailFlag = useFeatureFlag(INCIDENT_CUSTOMER_EMAIL_FLAG);
  const groupsFlag = useFeatureFlag(INCIDENT_GROUPS_FLAG);
  const emailToTicketFlag = useFeatureFlag('email-to-ticket');
  const mayEmail = usePermissionOrAdminGate('INCIDENTS_MANAGE') === 'allowed';
  const [open, setOpen] = useState(false);
  const canEmail = emailFlag && groupsFlag && emailToTicketFlag && mayEmail;
  // Losing the right (a flag turned off) closes the dialog.
  if (!canEmail && open) setOpen(false);
  if (!canEmail) return { menuActions: undefined, dialog: null };

  const menuActions: ActionsMenuGroup[] = [
    { items: [{ id: 'customer-email', label: 'Email Customer', onClick: () => setOpen(true) }] },
  ];
  const dialog = open && (
    <IncidentCustomerEmailDialog
      key={group.id}
      groupId={group.id}
      organizationId={group.organizationId}
      onClose={() => setOpen(false)}
      onQueued={onQueued}
    />
  );
  return { menuActions, dialog };
}
