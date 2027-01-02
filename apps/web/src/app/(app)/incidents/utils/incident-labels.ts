import {
  type InsightAffectedType,
  type InsightSeverity,
  type InsightSource,
  InsightStatus,
  type InsightType,
} from '@/generated/schema-enums';

export const INCIDENT_TYPE_LABELS: Record<InsightType, string> = {
  SECURITY: 'Security',
  IT: 'IT',
};

/** What opened an incident. The search matches these names on the server, so they are the backend's own. */
export const INCIDENT_SOURCE_LABELS: Record<InsightSource, string> = {
  CHECK_FAILED: 'Check',
  ANOMALY: 'Anomaly',
  POLICY_FAILED: 'Policy',
  PROFILE_FAILED: 'MDM',
  APP_UPDATE_FAILED: 'App update',
  OS_UPDATE_FAILED: 'OS update',
  CORRELATION: 'Correlation',
};

/** What an incident or a finding is about: the Affected funnel's types. */
export const INCIDENT_AFFECTED_TYPE_LABELS: Record<InsightAffectedType, string> = {
  DEVICE: 'Device',
  USER: 'User',
  CLOUD_TENANT: 'Cloud tenant',
};

export const INCIDENT_SEVERITY_LABELS: Record<InsightSeverity, string> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  MEDIUM: 'Medium',
  LOW: 'Low',
  INFO: 'Info',
};

export const INCIDENT_STATUS_LABELS: Record<InsightStatus, string> = {
  NEW: 'New',
  ACKNOWLEDGED: 'Acknowledged',
  SNOOZED: 'Snoozed',
  RESOLVED: 'Resolved',
  ARCHIVED: 'Archived',
};

/**
 * Label for an enum value read out of a Relay artifact, whose type is widened
 * with `"%future added value"`: a member this build does not know shows its
 * raw value rather than nothing.
 */
export function labelOf(labels: Record<string, string>, value: string): string {
  return labels[value] ?? value;
}

/** How a transition INTO each status is named: the menu item, and the past tense the toast uses. */
export const INCIDENT_TRANSITION_ACTIONS: Record<InsightStatus, { label: string; done: string }> = {
  NEW: { label: 'Reopen', done: 'reopened' },
  ACKNOWLEDGED: { label: 'Acknowledge', done: 'acknowledged' },
  SNOOZED: { label: 'Snooze', done: 'snoozed' },
  RESOLVED: { label: 'Resolve', done: 'resolved' },
  ARCHIVED: { label: 'Archive', done: 'archived' },
};

/**
 * Everything still in play: what the device Incidents tab and Mingo's incident
 * context list by default. ARCHIVED is filed away by definition and only
 * appears when asked for.
 */
export const WORKING_SET_STATUSES: readonly InsightStatus[] = [
  InsightStatus.NEW,
  InsightStatus.ACKNOWLEDGED,
  InsightStatus.SNOOZED,
  InsightStatus.RESOLVED,
];

/** The Current Incidents tab: what still needs a hand. Snoozed and Archived have tabs of their own. */
export const CURRENT_INCIDENT_STATUSES: readonly InsightStatus[] = [
  InsightStatus.NEW,
  InsightStatus.ACKNOWLEDGED,
  InsightStatus.RESOLVED,
];

export const SNOOZED_INCIDENT_STATUSES: readonly InsightStatus[] = [InsightStatus.SNOOZED];
export const ARCHIVED_INCIDENT_STATUSES: readonly InsightStatus[] = [InsightStatus.ARCHIVED];

/** Every status — what a list that is not a status tab (the device page's) may filter by. */
export const ALL_INCIDENT_STATUSES: readonly InsightStatus[] = Object.values(InsightStatus);
