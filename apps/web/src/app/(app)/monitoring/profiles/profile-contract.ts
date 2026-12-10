import { z } from 'zod';
import { INCIDENT_SEVERITY_LABELS, labelOf } from '@/app/(app)/incidents/utils/incident-labels';
import { TICKET_STATUS_KIND } from '@/app/(app)/tickets/utils/ticket-statistics';
import { MdmProfileSeverity, MdmProfileStatus } from '@/generated/schema-enums';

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

export const MDM_PROFILES_QUERY_KEY = ['mdm-profiles'] as const;

/**
 * Every profile read's key: a delete or a retry finds a profile's reads by these prefixes; only `devicesPageStatuses` reads a key's layout.
 * The customer reads sit outside `all` on purpose: a profile change does not change a customer's name or devices.
 */
export const profileKeys = {
  all: MDM_PROFILES_QUERY_KEY,
  list: [...MDM_PROFILES_QUERY_KEY, 'list'] as const,
  defaults: [...MDM_PROFILES_QUERY_KEY, 'defaults'] as const,
  profile: (id: string) => [...MDM_PROFILES_QUERY_KEY, 'profile', id] as const,
  /** Every page and status filter of one profile's device results. */
  devices: (profileId: string) => [...MDM_PROFILES_QUERY_KEY, 'devices', profileId] as const,
  devicesPage: (profileId: string, statuses: readonly MdmProfileStatus[], after: string | null) =>
    [...MDM_PROFILES_QUERY_KEY, 'devices', profileId, statuses, after] as const,
  machine: (machineId: string) => [...MDM_PROFILES_QUERY_KEY, 'machine', machineId] as const,
  incidents: (machineIds: readonly string[]) => [...MDM_PROFILES_QUERY_KEY, 'incidents', machineIds] as const,
  customers: (organizationIds: readonly string[]) => ['mdm-profile-customers', organizationIds] as const,
  customerDeviceCounts: (organizationIds: readonly string[]) =>
    ['mdm-profile-customer-device-counts', organizationIds] as const,
};

/** The status filter of a `profileKeys.devicesPage` key: a retry patches every page of the profile under its filter. */
export function devicesPageStatuses(key: readonly unknown[]): readonly unknown[] {
  const statuses = key[profileKeys.devices('').length];
  return Array.isArray(statuses) ? statuses : [];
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

/** What the form holds while the record it starts from is read: drawn in the loading scope, never sent. */
export const LOADING_PROFILE_FORM: ProfileForm = {
  name: '',
  organizationIds: [],
  payload: '',
  incidentRule: {
    createIncident: true,
    severity: MdmProfileSeverity.MEDIUM,
    createTicket: false,
    ticketStatusId: null,
    ticketAssigneeId: null,
  },
};

/**
 * The rule as the API takes it. The form keeps a ticket status and technician while automatic tickets are off (they
 * come back when tickets are switched on), but the API checks both whether or not it opens a ticket, so a status
 * deleted since, or a technician gone, would refuse every later save of a profile that opens none.
 */
export function profileRuleInput(rule: ProfileIncidentRule): ProfileIncidentRule {
  // Tickets come from incidents: the form shows them on only with both switches on, and the API refuses a rule that
  // asks for tickets without incidents.
  if (rule.createIncident && rule.createTicket) return rule;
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
  if (!rule.createIncident || !rule.createTicket) return 'Off';
  if (!names) return 'On';
  return ['On', names.status, names.assignee ?? 'Unassigned'].filter(Boolean).join(' · ');
}

export type ProfileAssignment = z.infer<typeof profileAssignmentSchema>;
export type ProfileForm = z.infer<typeof profileFormSchema>;

export const PROFILE_STATUSES = [
  { value: MdmProfileStatus.VERIFIED, label: 'Verified' },
  { value: MdmProfileStatus.VERIFYING, label: 'Verifying' },
  { value: MdmProfileStatus.PENDING, label: 'Pending' },
  { value: MdmProfileStatus.FAILED, label: 'Failed' },
] as const;

export function isProfileRetryAvailable(status: string, profileId: string | null | undefined): boolean {
  return status === MdmProfileStatus.FAILED && Boolean(profileId);
}

export function getTicketStatusId(
  statusId: string | null,
  statuses: readonly { id: string; isSystem: boolean; kind: string }[],
): string | null {
  return (
    statusId ?? statuses.find(status => status.isSystem && status.kind === TICKET_STATUS_KIND.TECH_REQUIRED)?.id ?? null
  );
}
