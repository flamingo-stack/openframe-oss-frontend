import type { IncidentGroup } from './insight-group-fields';

/** A grouped incident as the details page reads it: tests change only what they are about. */
export function incidentGroup(overrides: Partial<IncidentGroup> = {}): IncidentGroup {
  return {
    id: 'SW5zaWdodEdyb3VwOjZiMWZjNjIxMTY4NmM4NmJhOGQwMmJiYg',
    insightGroupId: '6b1fc6211686c86ba8d02bbb',
    title: 'SSH is turned on',
    check: 'ssh_enabled',
    type: 'SECURITY',
    severity: 'MEDIUM',
    status: 'NEW',
    snoozedUntil: null,
    acknowledgedUntil: null,
    detectedAt: '2026-12-14T12:34:00Z',
    lastDetectedAt: '2026-12-16T14:59:00Z',
    deviceCount: 7,
    organizationId: 'org-1',
    organizationName: 'Default',
    assignee: null,
    acknowledgedAt: null,
    acknowledgedByName: null,
    resolvedBySystem: false,
    autoResolvedAt: null,
    organizationImageUrl: undefined,
    ...overrides,
  };
}
