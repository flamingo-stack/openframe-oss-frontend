import { DayOfWeek, OsProductType, OsUpdateIncidentSeverity } from '@/generated/schema-enums';
import type { StoredOsPolicy } from './os-policy-stored-fields';

/** A stored policy as the server returns it, for tests; `overrides` replaces whole fields. */
export function storedPolicy(overrides: Partial<StoredOsPolicy> = {}): StoredOsPolicy {
  return {
    ' $fragmentType': 'osPolicyStoredFields_policy',
    id: 'policy-1',
    name: 'Workstations',
    enabled: true,
    restartDeadlineSeconds: 604800,
    restartCountdownSeconds: 300,
    installWindow: { daysOfWeek: [DayOfWeek.MONDAY, DayOfWeek.FRIDAY], fromTime: '01:00', toTime: '05:00' },
    daysAfterRelease: 3,
    incidentSettings: { createIncident: true, severity: OsUpdateIncidentSeverity.HIGH, createTicket: true },
    machineIds: ['m-1', 'm-2'],
    organizationIds: ['org-1'],
    osProductType: OsProductType.WORKSTATION,
    ...overrides,
  };
}
