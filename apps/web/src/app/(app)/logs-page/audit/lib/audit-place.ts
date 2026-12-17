import { subDays } from 'date-fns';
import type { AuditEventFilterInput } from '@/__generated__/auditLogTableQuery.graphql';
import {
  AUDIT_FILTER_COLUMNS,
  AUDIT_RETENTION_DAYS,
  type AuditFilterColumn,
  type AuditSelections,
} from './audit-filters';

/**
 * The audit list on the page of one thing (a device's Activity tab, a recording's Audit Log section) instead of the
 * whole log (Logs › Audit log, which has no place). Pure: the list, the places and their tests share these rules.
 */

/** The part of a place's list filter the place fixes: its own events. */
export type AuditPlaceFilter = Pick<AuditEventFilterInput, 'deviceIds' | 'targetTypes' | 'targetIds'>;

export interface AuditListPlace {
  /** Carried by every read of the list: its rows and its funnels' counts alike. */
  filter: AuditPlaceFilter;
  /** The funnel columns the place shows (Time is always first); a tick of any other funnel is ignored. */
  columns: readonly AuditFilterColumn[];
  /** The search box with its chips and the Time control. Without it the list reads the default window, unsearched. */
  toolbar: boolean;
  /** The search box's placeholder, with `toolbar`. */
  searchPlaceholder?: string;
  /** While its first page is empty and no tick narrows it, the list is left out, its header included. */
  hideWhenEmpty: boolean;
}

/** The device's Activity: no "device" in it, since every row is this device's. */
export const DEVICE_AUDIT_SEARCH_PLACEHOLDER = 'Search by person, email, target, or a full event or request ID';

/**
 * A device's Activity tab: everything done to the device or from it, its results of bulk runs included (`deviceIds`
 * matches the event's device, child events too). Every funnel but Customer: one device is one customer's.
 */
export function deviceAuditPlace(machineId: string): AuditListPlace {
  return {
    filter: { deviceIds: [machineId] },
    columns: ['actor', 'action', 'target', 'outcome'],
    toolbar: true,
    searchPlaceholder: DEVICE_AUDIT_SEARCH_PLACEHOLDER,
    hideWhenEmpty: false,
  };
}

/** The line above a device's Activity table. */
export function deviceAuditNote(deviceName: string): string {
  return `Everything done to ${deviceName} or from it: technicians, the person at the customer, Mingo, the agent, and this device's results of bulk runs.`;
}

/** The target type of a remote session's events (start, end, the recording played, downloaded, kept, released). */
export const REMOTE_SESSION_TARGET_TYPE = 'REMOTE_SESSION';

/**
 * A recording's Audit Log section: the events of its session, by the session as their target (`targetIds` holds the
 * session id). Actor, Action and Outcome: the target is always this session, the customer always the device's. With
 * no search and no Time control (a session is short, the default window covers it). Left out while the session has
 * no events, unless it is past the retention (`keepWhenEmpty`), where the section says why it is empty.
 */
export function sessionAuditPlace(sessionId: string, { keepWhenEmpty }: { keepWhenEmpty: boolean }): AuditListPlace {
  return {
    filter: { targetTypes: [REMOTE_SESSION_TARGET_TYPE], targetIds: [sessionId] },
    columns: ['actor', 'action', 'outcome'],
    toolbar: false,
    hideWhenEmpty: !keepWhenEmpty,
  };
}

/** The target type of a grouped incident's events (a device joined, acknowledged, snoozed, resolved, a report). */
const INSIGHT_GROUP_TARGET_TYPE = 'INSIGHT_GROUP';

/**
 * A grouped incident's Timeline: its events by the incident as their target (`targetIds` holds the raw group id), the
 * system's (a device joined, the incident resolved itself) and people's alike. Actor, Action and Outcome: the target is
 * always this incident.
 */
export function incidentAuditPlace(insightGroupId: string): AuditListPlace {
  return {
    filter: { targetTypes: [INSIGHT_GROUP_TARGET_TYPE], targetIds: [insightGroupId] },
    columns: ['actor', 'action', 'outcome'],
    toolbar: false,
    hideWhenEmpty: false,
  };
}

export const SESSION_PAST_RETENTION_NOTE = `This session is older than the ${AUDIT_RETENTION_DAYS}-day retention: its events from then are in the archive.`;

/** The session started before the oldest day the audit log keeps: its own events are gone from the list. */
export function sessionPastRetention(startedAt: string, nowMs: number): boolean {
  const started = Date.parse(startedAt);
  return Number.isFinite(started) && started < subDays(nowMs, AUDIT_RETENTION_DAYS).getTime();
}

/** The ticks a list reads: those of a funnel the place does not show read as none. */
export function placeSelections(selections: AuditSelections, place: AuditListPlace | undefined): AuditSelections {
  if (!place) return selections;
  const shown = (column: AuditFilterColumn) => place.columns.includes(column);
  return {
    actor: shown('actor') ? selections.actor : [],
    action: shown('action') ? selections.action : [],
    target: shown('target') ? selections.target : [],
    customer: shown('customer') ? selections.customer : [],
    outcome: shown('outcome') ? selections.outcome : [],
  };
}

/**
 * A place's list filter: the list's (`auditListFilter`) with the place's fixed part, and never `topLevelOnly`: on a
 * place every event of the thing is listed, child events too (a device's result of a bulk run is a child event), each
 * with its child mark. Without a place: the list's filter as it is.
 */
export function placeListFilter(
  listFilter: AuditEventFilterInput,
  place: AuditListPlace | undefined,
): AuditEventFilterInput {
  if (!place) return listFilter;
  const { topLevelOnly: _chainStartersOnly, ...filter } = listFilter;
  return { ...filter, ...place.filter };
}

/** The funnel columns a list shows: the place's, else every one. */
export function auditListColumns(place: AuditListPlace | undefined): readonly AuditFilterColumn[] {
  return place?.columns ?? AUDIT_FILTER_COLUMNS;
}
