import { InsightStatus } from '@/generated/schema-enums';

/** The status moves a group takes: the group mutations have no reopen or archive. */
export type IncidentGroupTransition =
  typeof InsightStatus.ACKNOWLEDGED | typeof InsightStatus.SNOOZED | typeof InsightStatus.RESOLVED;

/**
 * Which group mutation each status accepts, as the API states them: `acknowledgeInsightGroup` new | snoozed →
 * acknowledged, `snoozeInsightGroup` new → snoozed, `resolveInsightGroup` any open status → resolved. The server
 * has no table for groups (`insightStatusTransitions` is the per-finding one, which also lets an acknowledged
 * finding snooze), so this restates the mutations' rules and drifts with them.
 */
const GROUP_TRANSITIONS: Readonly<Record<string, readonly IncidentGroupTransition[]>> = {
  [InsightStatus.NEW]: [InsightStatus.ACKNOWLEDGED, InsightStatus.SNOOZED, InsightStatus.RESOLVED],
  [InsightStatus.ACKNOWLEDGED]: [InsightStatus.RESOLVED],
  [InsightStatus.SNOOZED]: [InsightStatus.ACKNOWLEDGED, InsightStatus.RESOLVED],
};

export function groupTransitionsFrom(status: string): readonly IncidentGroupTransition[] {
  return GROUP_TRANSITIONS[status] ?? [];
}

/** Still being worked: a group in any of these has devices that can be resolved. */
const OPEN_GROUP_STATUSES: readonly InsightStatus[] = [
  InsightStatus.NEW,
  InsightStatus.ACKNOWLEDGED,
  InsightStatus.SNOOZED,
];

export function isOpenGroupStatus(status: string): boolean {
  return (OPEN_GROUP_STATUSES as readonly string[]).includes(status);
}
