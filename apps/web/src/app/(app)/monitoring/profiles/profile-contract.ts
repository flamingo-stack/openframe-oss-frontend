import { z } from 'zod';

const MAX_PROFILE_NAME_LENGTH = 255;

export const MDM_PROFILES_QUERY_KEY = ['mdm-profiles'] as const;

export const profileRuleSchema = z.object({
  createIncident: z.boolean(),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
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
  payload: z.string().refine(value => value.trim().length > 0, 'Upload or paste Windows SyncML XML.'),
});

export type ProfileIncidentRule = z.infer<typeof profileRuleSchema>;
export function profileFailureSummary(rule?: { createIncident: boolean; createTicket: boolean; severity: string }) {
  if (!rule) return 'Use Incident Defaults';
  if (!rule.createIncident) return 'Off · No incident';
  const severity = rule.severity.charAt(0) + rule.severity.slice(1).toLowerCase();
  return `${severity} · ${rule.createTicket ? 'Incident + ticket' : 'Incident'}`;
}

export type ProfileAssignment = z.infer<typeof profileAssignmentSchema>;
export type ProfileForm = z.infer<typeof profileFormSchema>;

export const PROFILE_STATUSES = [
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'VERIFYING', label: 'Verifying' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'FAILED', label: 'Failed' },
] as const;

export type ProfileStatus = (typeof PROFILE_STATUSES)[number]['value'];

export function isProfileRetryAvailable(status: string, profileId: string | null | undefined): boolean {
  return status === 'FAILED' && Boolean(profileId);
}

export function getTicketStatusId(
  statusId: string | null,
  statuses: readonly { id: string; isSystem: boolean; kind: string }[],
): string | null {
  return statusId ?? statuses.find(status => status.isSystem && status.kind === 'TECH_REQUIRED')?.id ?? null;
}
