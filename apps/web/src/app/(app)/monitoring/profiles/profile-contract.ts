import { z } from 'zod';
import { INCIDENT_SEVERITY_LABELS, labelOf } from '@/app/(app)/incidents/utils/incident-labels';
import { TICKET_STATUS_KIND } from '@/app/(app)/tickets/utils/ticket-statistics';
import { MdmProfileSeverity, MdmProfileStatus } from '@/generated/schema-enums';
import { ensureGlobalIdForType, rawIdOfType } from '@/lib/relay-id';
import { routes } from '@/lib/routes';

const MAX_PROFILE_NAME_LENGTH = 255;
/** The API's cap on a profile's SyncML, in UTF-8 bytes (1.5 MiB). */
export const MAX_PROFILE_BYTES = 1_572_864;
export const PROFILE_TOO_LARGE = 'Windows profiles must be no larger than 1.5 MiB.';
const XML_DECLARATION = /^<\?xml\s+[^?]+\?>/;

/** The payload without a leading XML declaration, which the API refuses and exported files carry. */
export function stripXmlDeclaration(payload: string): string {
  const start = payload.trimStart();
  return XML_DECLARATION.test(start) ? start.replace(XML_DECLARATION, '').trimStart() : payload;
}

/** Measured as the API measures it: UTF-8 bytes of the payload that is sent. */
export function isProfileTooLarge(payload: string): boolean {
  return new TextEncoder().encode(stripXmlDeclaration(payload)).length > MAX_PROFILE_BYTES;
}

export const profileRuleSchema = z.object({
  createIncident: z.boolean(),
  severity: z.enum(MdmProfileSeverity),
  createTicket: z.boolean(),
  ticketStatusId: z.string().nullable(),
  ticketAssigneeId: z.string().nullable(),
});

export const profileAssignmentSchema = z.object({
  organizationIds: z.array(z.string().min(1)).min(1, 'Select at least one customer.'),
  incidentRule: profileRuleSchema,
});

export const profileFormSchema = profileAssignmentSchema.extend({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a profile name.')
    .max(MAX_PROFILE_NAME_LENGTH, `Enter a name of up to ${MAX_PROFILE_NAME_LENGTH} characters.`),
  payload: z
    .string()
    .refine(value => value.trim().length > 0, 'Upload or paste Windows SyncML XML.')
    .refine(value => !isProfileTooLarge(value), PROFILE_TOO_LARGE),
});

export type ProfileIncidentRule = z.infer<typeof profileRuleSchema>;

/**
 * The rule as the API takes it. The form keeps a ticket status and technician while automatic tickets are off (they
 * come back when tickets are switched on), but the API checks both whether or not it opens a ticket, so a status
 * deleted since, or a technician gone, would refuse every later save of a profile that opens none.
 */
export function profileRuleInput(rule: ProfileIncidentRule): ProfileIncidentRule {
  // Tickets come from incidents: the form shows them on only with both switches on, and the API refuses a rule that
  // asks for tickets without incidents.
  if (opensTickets(rule)) return rule;
  return { ...rule, createTicket: false, ticketStatusId: null, ticketAssigneeId: null };
}

/** The profile's incident setting as its page and Mingo's draft state it: "On · Medium severity", or "Off". */
export function profileIncidentSummary(rule: { createIncident: boolean; severity: string }): string {
  return rule.createIncident ? `On · ${labelOf(INCIDENT_SEVERITY_LABELS, rule.severity)} severity` : 'Off';
}

/** The profile's ticket setting: "On · Tech Required · Unassigned" with the ticket's names, "On" without, or "Off". */
export function profileTicketSummary(
  rule: { createIncident: boolean; createTicket: boolean },
  names?: { status: string | null; assignee: string | null },
): string {
  if (!opensTickets(rule)) return 'Off';
  if (!names) return 'On';
  return ['On', names.status, names.assignee ?? 'Unassigned'].filter(Boolean).join(' · ');
}

export type ProfileAssignment = z.infer<typeof profileAssignmentSchema>;
export type ProfileForm = z.infer<typeof profileFormSchema>;

/** Each status's label, in the order the Status filters list them. */
export const PROFILE_STATUS_LABELS = {
  VERIFIED: 'Verified',
  VERIFYING: 'Verifying',
  PENDING: 'Pending',
  FAILED: 'Failed',
} as const satisfies Record<MdmProfileStatus, string>;

export const PROFILE_STATUS_FILTER_OPTIONS = Object.entries(PROFILE_STATUS_LABELS).map(([value, label]) => ({
  id: value,
  label,
  value,
}));

/** Tickets come from incidents: a rule opens one only with both switches on. */
export function opensTickets(rule: { createIncident: boolean; createTicket: boolean }): boolean {
  return rule.createIncident && rule.createTicket;
}

export function isProfileRetryAvailable(status: string, profileId: string | null | undefined): boolean {
  return status === MdmProfileStatus.FAILED && Boolean(profileId);
}

/** A result row's incident: its page reads the global id, and a row may carry the stored one. */
export function profileIncidentHref(incidentId: string): string {
  return routes.incidents.details(ensureGlobalIdForType('Insight', incidentId));
}

/** The status with this id, whether the id is the stored one or the global one. */
export function findTicketStatus<T extends { id: string }>(statuses: readonly T[], id: string | null): T | undefined {
  if (!id) return undefined;
  const rawId = rawIdOfType('TicketStatusDefinition', id);
  return statuses.find(status => rawIdOfType('TicketStatusDefinition', status.id) === rawId);
}

export function getTicketStatusId(
  statusId: string | null,
  statuses: readonly { id: string; isSystem: boolean; kind: string }[],
): string | null {
  return (
    statusId ?? statuses.find(status => status.isSystem && status.kind === TICKET_STATUS_KIND.TECH_REQUIRED)?.id ?? null
  );
}
