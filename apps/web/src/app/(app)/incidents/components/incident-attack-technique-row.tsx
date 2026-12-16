'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentAttackTechniqueRowQuery as IncidentAttackTechniqueRowQueryType } from '@/__generated__/incidentAttackTechniqueRowQuery.graphql';
import { ContentErrorBoundary } from '@/app/components/shared';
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
  const { insight } = useLazyLoadQuery<IncidentAttackTechniqueRowQueryType>(incidentAttackTechniqueRowQuery, {
    id: incidentId,
  });
  const technique = insight.attackTechnique;
  if (!technique) return null;

  return (
    <SummaryRow>
      <SummaryCell>
        <InfoCell label="MITRE ATT&CK" value={`${technique.id} · ${technique.name}`} href={technique.url} />
      </SummaryCell>
    </SummaryRow>
  );
}
