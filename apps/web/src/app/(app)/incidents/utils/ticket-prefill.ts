import type { TicketPrefill } from '@/lib/routes';
import type { Incident } from './incident-transform';

/**
 * The description travels to the new-ticket form in the URL. Detecting-query
 * descriptions are a paragraph, but nothing caps them, and a query string past
 * a few KB is refused by the gateway rather than degraded — so the prefill
 * carries the head of it and the form keeps the rest editable.
 */
export const TICKET_PREFILL_DESCRIPTION_MAX = 1000;

/** What Create Ticket on an incident starts the new-ticket form from (`routes.tickets.new`). */
export function ticketPrefillFor(incident: Incident): TicketPrefill {
  // A deleted assignee is not offered by the ticket picker — the ticket starts unassigned.
  const assignee = incident.assignee && !incident.assignee.deleted ? incident.assignee : undefined;
  return {
    title: incident.title,
    description: incident.description?.slice(0, TICKET_PREFILL_DESCRIPTION_MAX),
    organizationId: incident.organizationId,
    organizationName: incident.organizationName || undefined,
    deviceId: incident.machineId,
    deviceName: incident.deviceName,
    assigneeId: assignee?.id,
    assigneeName: assignee?.name,
    insightId: incident.insightId,
    insightTitle: incident.title,
    insightGroupId: incident.insightGroupId ?? undefined,
  };
}
