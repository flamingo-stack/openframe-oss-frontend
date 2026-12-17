'use client';

import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { isSaasTenantMode } from '@/lib/app-mode';
import { type FeatureFlagGate, INCIDENT_GROUPS_FLAG } from '@/lib/feature-flags';

/**
 * Whether the Incidents module exists here: the insights API is saas-api only, so
 * any other app mode is a definitive 'off' whatever the `insights` flag says.
 */
export function useIncidentsGate(): FeatureFlagGate {
  const gate = useFeatureFlagGate('insights');
  return isSaasTenantMode() ? gate : 'off';
}

/** Whether incidents are grouped (`InsightGroup`): the module above, and `incident-groups` on top of it. */
export function useIncidentGroupsGate(): FeatureFlagGate {
  const incidents = useIncidentsGate();
  const groups = useFeatureFlagGate(INCIDENT_GROUPS_FLAG);
  return incidents === 'on' ? groups : incidents;
}
