import { InsightStatus } from '@/generated/schema-enums';
import { formatDateTime } from '@/lib/format-date';
import { parseInstant } from '@/lib/graphql-scalars';
import { INCIDENT_SOURCE_LABELS, labelOf } from '../utils/incident-labels';
import type { IncidentGroupRow } from './insight-group-row-fields';

const MINUTE_MS = 60_000;

/** How long until `until`, rounded up: "45m left", "3h left", "2d left"; "Due now" once it has passed. */
export function formatTimeLeft(until: string, now: Date): string {
  const at = parseInstant(until);
  if (!at) return '';
  const minutes = Math.ceil((at.getTime() - now.getTime()) / MINUTE_MS);
  if (minutes <= 0) return 'Due now';
  if (minutes < 60) return `${minutes}m left`;
  const hours = Math.ceil(minutes / 60);
  if (hours < 24) return `${hours}h left`;
  return `${Math.ceil(hours / 24)}d left`;
}

/**
 * The line under a row's status tag: how long an acknowledgement has left before the incident is New again, until
 * when a snooze holds, and whether OpenFrame resolved it. Nothing for New: the Detected column says when.
 */
export function groupStatusTime(row: IncidentGroupRow, now: Date = new Date()): string {
  if (row.status === InsightStatus.ACKNOWLEDGED && row.acknowledgedUntil) {
    return formatTimeLeft(row.acknowledgedUntil, now);
  }
  if (row.status === InsightStatus.SNOOZED && row.snoozedUntil) {
    return `Until ${formatDateTime(row.snoozedUntil)}`;
  }
  if (row.status === InsightStatus.RESOLVED && row.resolvedBySystem) {
    return 'By OpenFrame';
  }
  return '';
}

/** What opened the incident, by its label; empty for a row still being read. */
export function sourceText(row: Pick<IncidentGroupRow, 'source'>): string {
  return row.source ? labelOf(INCIDENT_SOURCE_LABELS, row.source) : '';
}
