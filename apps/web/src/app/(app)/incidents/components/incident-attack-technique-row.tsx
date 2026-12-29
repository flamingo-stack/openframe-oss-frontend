'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentAttackTechniqueRowQuery as IncidentAttackTechniqueRowQueryType } from '@/__generated__/incidentAttackTechniqueRowQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { SummaryCell } from './incident-summary-cell';
import { SummaryRow } from './incident-summary-row';

const incidentAttackTechniqueRowQuery = graphql`
  query incidentAttackTechniqueRowQuery($id: ID!) {
    insight(id: $id) {
      attackTechnique {
        id
        name
        url
      }
    }
  }
`;

interface IncidentAttackTechniqueProps {
  incidentId: string;
  inline?: boolean;
}

/**
 * Its own read behind its own boundary: a Tenant API older than `attackTechnique` rejects the whole query, which must
 * leave the card as it was. The fallback is an element because a falsy one renders the boundary's default error.
 */
export function IncidentAttackTechniqueRow(props: IncidentAttackTechniqueProps) {
  return (
    <ContentErrorBoundary resetKey={props.incidentId} fallback={() => <span hidden />}>
      <IncidentAttackTechniqueIsland {...props} />
    </ContentErrorBoundary>
  );
}

function IncidentAttackTechniqueIsland(props: IncidentAttackTechniqueProps) {
  return (
    <LoadingSuspense className="contents" status={false}>
      <IncidentAttackTechniqueReader {...props} />
    </LoadingSuspense>
  );
}

function IncidentAttackTechniqueReader(props: IncidentAttackTechniqueProps) {
  if (useLoadingScope()) return null;
  return <IncidentAttackTechniqueQuery {...props} />;
}

function IncidentAttackTechniqueQuery({ incidentId, inline = false }: IncidentAttackTechniqueProps) {
  const retryKey = useRetryKey();
  const { insight } = useLazyLoadQuery<IncidentAttackTechniqueRowQueryType>(
    incidentAttackTechniqueRowQuery,
    { id: incidentId },
    { fetchKey: retryKey },
  );
  const technique = insight.attackTechnique;
  if (!technique) return null;

  const link = <InfoCell label="MITRE ATT&CK" value={`${technique.id} · ${technique.name}`} href={technique.url} />;
  if (inline) return link;

  return (
    <SummaryRow>
      <SummaryCell>{link}</SummaryCell>
    </SummaryRow>
  );
}
