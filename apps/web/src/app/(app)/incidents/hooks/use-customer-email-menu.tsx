'use client';

import { type ActionsMenuGroup, unmetRequirement } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useState } from 'react';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { usePermissionOrAdminGate, usePermissionRequirement, useRolesGate } from '@/app/hooks/use-permission-gate';
import { INCIDENT_CUSTOMER_EMAIL_FLAG, INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';
import { IncidentCustomerEmailDialog } from '../customer-email/incident-customer-email-dialog';
import type { IncidentGroup } from '../groups/insight-group-fields';

type CustomerEmailTarget = Pick<IncidentGroup, 'id' | 'organizationId'>;

/**
 * Email Customer in a grouped incident's ⋯ menu, whatever its status, where saas-api serves it: grouping and
 * email-to-ticket on, and the item's own flag. It needs Manage on Incidents, the permission the operations check, and
 * View on Tickets for the mailboxes the dialog offers: with roles on (RBAC) everyone sees it, disabled with the reason
 * without them; with roles off only the Owner and Admins, as before. Until all of that has answered yes there is no item
 * and nothing is read.
 */
export function useCustomerEmailMenu(group: CustomerEmailTarget, onQueued: () => void) {
  const emailFlag = useFeatureFlag(INCIDENT_CUSTOMER_EMAIL_FLAG);
  const groupsFlag = useFeatureFlag(INCIDENT_GROUPS_FLAG);
  const emailToTicketFlag = useFeatureFlag('email-to-ticket');
  const roles = useRolesGate();
  const admin = usePermissionOrAdminGate('INCIDENTS_MANAGE');
  const manageIncidents = usePermissionRequirement('INCIDENTS_MANAGE');
  const viewTickets = usePermissionRequirement('TICKETS_VIEW');
  const requires = unmetRequirement(manageIncidents, viewTickets);
  const [open, setOpen] = useState(false);
  const canEmail = emailFlag && groupsFlag && emailToTicketFlag && (roles === 'on' || admin === 'allowed');
  // Losing the right (a flag turned off) closes the dialog.
  if (!canEmail && open) setOpen(false);
  if (!canEmail) return { menuActions: undefined, dialog: null };

  const menuActions: ActionsMenuGroup[] = [
    { requires, items: [{ id: 'customer-email', label: 'Email Customer', onClick: () => setOpen(true) }] },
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
