/**
 * Every react-query incident read hangs off the `['incidents']` root, so one `invalidateQueries` reaches them all.
 * Adding an incident query means adding its key here, never a literal at the call site.
 */
export const incidentQueryKeys = {
  all: ['incidents'] as const,
  /** What Was Done, one group's audit trail (useQueryPage adds the page). */
  activity: (groupId: string) => [...incidentQueryKeys.all, 'activity', groupId] as const,
  /** The cyber insurance report's preview snapshot. */
  insuranceReport: (groupId: string) => [...incidentQueryKeys.all, 'insurance-report', groupId] as const,
};
