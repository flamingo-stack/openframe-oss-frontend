'use client';

import { Tag, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useFragment } from 'react-relay';
import type { osPolicyIncidentsCell_policy$key } from '@/__generated__/osPolicyIncidentsCell_policy.graphql';
import { OsUpdateIncidentSeverity } from '@/generated/schema-enums';
import { presentationFor } from '@/lib/exhaustive-map';
import { INCIDENT_SEVERITY_LABEL } from '../shared/os-update-presentation';

const osPolicyIncidentsCellFragment = graphql`
  fragment osPolicyIncidentsCell_policy on OsUpdatePolicy {
    incidentSettings {
      createIncident
      severity
    }
  }
`;

const INCIDENT_TAG = {
  [OsUpdateIncidentSeverity.LOW]: 'grey',
  [OsUpdateIncidentSeverity.MEDIUM]: 'warning',
  [OsUpdateIncidentSeverity.HIGH]: 'error',
  [OsUpdateIncidentSeverity.CRITICAL]: 'critical',
} satisfies Record<OsUpdateIncidentSeverity, 'grey' | 'warning' | 'error' | 'critical'>;

/** INCIDENTS column: the severity of the incidents the policy opens, or Off. */
export function OsPolicyIncidentsCell({ policy }: { policy: osPolicyIncidentsCell_policy$key }) {
  const data = useFragment(osPolicyIncidentsCellFragment, useLoadingScope() ? null : policy);
  if (!data) return <Tag label="" size="compact" />;
  const { createIncident, severity } = data.incidentSettings;
  if (!createIncident || !severity) return <span>Off</span>;
  return (
    <Tag
      label={presentationFor(INCIDENT_SEVERITY_LABEL, severity) ?? severity}
      variant={presentationFor(INCIDENT_TAG, severity) ?? 'grey'}
      size="compact"
    />
  );
}
