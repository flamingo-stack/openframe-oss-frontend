'use client';

import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { useFeatureWithView } from '@/app/hooks/use-permission-gate';
import { isSaasTenantMode } from '@/lib/app-mode';
import {
  type FeatureFlagGate,
  INCIDENT_AFFECTED_FLAG,
  INCIDENT_GROUPS_FLAG,
  INCIDENT_SOURCE_FLAG,
} from '@/lib/feature-flags';

/**
 * Whether the Incidents module exists here for this person: the insights API is saas-api only, so
 * any other app mode is a definitive 'off' whatever the `insights` flag says; with roles on its
 * reads need View on Incidents (RBAC, CU-17tkuw6b73x).
 */
export function useIncidentsGate(): FeatureFlagGate {
  const gate = useFeatureWithView(useFeatureFlagGate('insights'), 'INCIDENTS_VIEW');
  return isSaasTenantMode() ? gate : 'off';
}

/** Whether incidents are grouped (`InsightGroup`): the module above, and `incident-groups` on top of it. */
export function useIncidentGroupsGate(): FeatureFlagGate {
  const incidents = useIncidentsGate();
  const groups = useFeatureFlagGate(INCIDENT_GROUPS_FLAG);
  return incidents === 'on' ? groups : incidents;
}

/**
 * Whether grouped incidents name what they affect (`incident-affected` on top of grouping). "Not answered" is off: the
 * grouped list renders only after the flags answer, and an incident's page draws just its loading form before that.
 */
export function useIncidentAffected(): boolean {
  const groups = useIncidentGroupsGate();
  const affected = useFeatureFlagGate(INCIDENT_AFFECTED_FLAG);
  return groups === 'on' && affected === 'on';
}

/**
 * Whether grouped incidents say what opened them (`incident-source` on top of `incident-affected`: a backend that
 * serves the source serves what an incident affects too, so the list needs no operation with one and not the other).
 * "Not answered" is off, as in {@link useIncidentAffected}.
 */
export function useIncidentSource(): boolean {
  const affected = useIncidentAffected();
  const source = useFeatureFlagGate(INCIDENT_SOURCE_FLAG);
  return affected && source === 'on';
}
