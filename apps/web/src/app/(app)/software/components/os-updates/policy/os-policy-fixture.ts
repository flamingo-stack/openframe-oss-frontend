import type { incidentSettings_settings$data } from '@/__generated__/incidentSettings_settings.graphql';
import { DayOfWeek, OsProductType, OsUpdateIncidentSeverity } from '@/generated/schema-enums';
import type { StoredOsPolicy } from './os-policy-stored-fields';

type IncidentSettingsData = Omit<incidentSettings_settings$data, ' $fragmentType'>;

/**
 * Incident settings as the server returns them, in a fragment's place: the tests mock `readInlineData` to hand the
 * reference back as its data, so the fields go where the reference would.
 */
export function incidentSettingsRef(settings: Partial<IncidentSettingsData> = {}): StoredOsPolicy['incidentSettings'] {
  const data: IncidentSettingsData = {
    createIncident: true,
    severity: OsUpdateIncidentSeverity.HIGH,
    createTicket: true,
    ticketStatusId: null,
    ticketAssigneeId: null,
    ...settings,
  };
  return data as unknown as StoredOsPolicy['incidentSettings'];
}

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
    incidentSettings: incidentSettingsRef(),
    machineIds: ['m-1', 'm-2'],
    organizationIds: ['org-1'],
    osProductType: OsProductType.WORKSTATION,
    ...overrides,
  };
}
