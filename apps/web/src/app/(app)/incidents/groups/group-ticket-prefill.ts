import type { TicketPrefill } from '@/lib/routes';
import { TICKET_PREFILL_DESCRIPTION_MAX } from '../utils/ticket-prefill';
import type { IncidentGroup } from './insight-group-fields';
import type { IncidentLead } from './use-incident-lead';

/**
 * What Create Ticket on a grouped incident starts the new-ticket form from. The ticket is filed from the finding that
 * opened the incident and linked to the whole incident (`insightGroupId`): the form adds the incident's other devices
 * itself.
 */
export function groupTicketPrefill(group: IncidentGroup, lead: IncidentLead | null): TicketPrefill {
  // A deleted assignee is not offered by the ticket picker: the ticket starts unassigned.
  const assignee = group.assignee && !group.assignee.deleted ? group.assignee : undefined;
  return {
    title: group.title,
    description: lead?.description?.slice(0, TICKET_PREFILL_DESCRIPTION_MAX),
    organizationId: group.organizationId,
    organizationName: group.organizationName || undefined,
    deviceId: lead?.member.machineId,
    deviceName: lead?.member.deviceName,
    assigneeId: assignee?.id,
    assigneeName: assignee?.name,
    insightId: lead?.member.insightId,
    insightTitle: group.title,
    insightGroupId: group.insightGroupId,
  };
}
