'use client';

import type { PageActionButton } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { type ReactNode, Suspense } from 'react';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentProfileActionQuery as IncidentProfileActionQuery } from '@/__generated__/incidentProfileActionQuery.graphql';
import { ContentErrorBoundary, useRetryKey } from '@/app/components/shared';
import { useFeatureFlag } from '@/app/hooks/use-feature-flag';
import { routes } from '@/lib/routes';

const incidentProfileActionQuery = graphql`
  query incidentProfileActionQuery($id: ID!) {
    insight(id: $id) {
      mdmProfileId
    }
  }
`;

interface IncidentProfileActionProps {
  incidentId: string;
  children: (action?: PageActionButton) => ReactNode;
}

export function IncidentProfileAction({ incidentId, children }: IncidentProfileActionProps) {
  if (!useFeatureFlag('windows-mdm-profiles')) return children();

  return (
    <ContentErrorBoundary
      resetKey={incidentId}
      fallback={retry => children({ label: 'Retry Profile Link', variant: 'outline', onClick: retry })}
    >
      <Suspense fallback={children()}>
        <IncidentProfileActionReader incidentId={incidentId}>{children}</IncidentProfileActionReader>
      </Suspense>
    </ContentErrorBoundary>
  );
}

function IncidentProfileActionReader({ incidentId, children }: IncidentProfileActionProps) {
  const fetchKey = useRetryKey();
  const { insight } = useLazyLoadQuery<IncidentProfileActionQuery>(
    incidentProfileActionQuery,
    { id: incidentId },
    {
      fetchKey,
    },
  );
  if (!insight.mdmProfileId) return children();

  return children({ label: 'Open Profile', variant: 'outline', href: routes.monitoring.profile(insight.mdmProfileId) });
}
