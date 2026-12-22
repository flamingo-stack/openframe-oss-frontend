'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentAttackTechniqueRowQuery as IncidentAttackTechniqueRowQueryType } from '@/__generated__/incidentAttackTechniqueRowQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { IncidentAttackTechniqueLink } from './incident-attack-technique-link';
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

/**
 * Its own read behind its own boundary: a Tenant API older than `attackTechnique` rejects the whole query, which must
 * leave the card as it was. The fallback is an element because a falsy one renders the boundary's default error.
 */
export function IncidentAttackTechniqueRow({ incidentId }: { incidentId: string }) {
  return (
    <ContentErrorBoundary resetKey={incidentId} fallback={() => <span hidden />}>
      <IncidentAttackTechniqueIsland incidentId={incidentId} />
    </ContentErrorBoundary>
  );
}

function IncidentAttackTechniqueIsland({ incidentId }: { incidentId: string }) {
  return (
    <LoadingSuspense className="contents" status={false}>
      <IncidentAttackTechniqueReader incidentId={incidentId} />
    </LoadingSuspense>
  );
}

function IncidentAttackTechniqueReader({ incidentId }: { incidentId: string }) {
  if (useLoadingScope()) return null;
  return <IncidentAttackTechniqueQuery incidentId={incidentId} />;
}

function IncidentAttackTechniqueQuery({ incidentId }: { incidentId: string }) {
  const retryKey = useRetryKey();
  const { insight } = useLazyLoadQuery<IncidentAttackTechniqueRowQueryType>(
    incidentAttackTechniqueRowQuery,
    { id: incidentId },
    { fetchKey: retryKey },
  );
  const technique = insight.attackTechnique;
  if (!technique) return null;

  return (
    <SummaryRow>
      <SummaryCell>
        <IncidentAttackTechniqueLink technique={{ id: technique.id, name: technique.name, url: technique.url }} />
      </SummaryCell>
    </SummaryRow>
  );
}
