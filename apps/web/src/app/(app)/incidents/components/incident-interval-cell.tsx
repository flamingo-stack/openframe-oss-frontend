'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentIntervalCellSourceQuery as SourceQueryType } from '@/__generated__/incidentIntervalCellSourceQuery.graphql';
import { ContentErrorBoundary } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { INCIDENT_SOURCE_FLAG } from '@/lib/feature-flags';
import { formatInterval } from '../utils/format-interval';
import { INCIDENT_SOURCE_LABELS, labelOf } from '../utils/incident-labels';
import type { Incident } from '../utils/incident-transform';

/**
 * What opened the incident. Its own read, only while `incident-source` is on: a backend before the field refuses the
 * whole document, so it is not in the record's.
 */
const incidentIntervalCellSourceQuery = graphql`
  query incidentIntervalCellSourceQuery($id: ID!) {
    insight(id: $id) {
      source
    }
  }
`;

/**
 * How often the detecting query runs. Nothing polls for an incident no query detected (a Windows MDM profile the device
 * refused): with `incident-source` on, the cell says what opened it instead of an empty interval. Which of the two it
 * is comes with the record and, with no interval, with the flag: until then its label is a bar too, unless the flag is
 * off.
 */
export function IntervalCell({ incident }: { incident?: Incident }) {
  const sourceGate = useFeatureFlagGate(INCIDENT_SOURCE_FLAG);
  if (incident?.interval === null && sourceGate === 'on') return <IncidentSourceCell incidentId={incident.id} />;
  const undecided = incident?.interval === null && sourceGate === 'loading';
  return (
    <InfoCell
      loading={!incident || undecided}
      value={!incident || incident.interval === null ? EMPTY_VALUE : formatInterval(incident.interval)}
      label="Interval"
      labelSkeletonWidth={sourceGate === 'off' ? undefined : 'w-16'}
    />
  );
}

function IncidentSourceCell({ incidentId }: { incidentId: string }) {
  return (
    <ContentErrorBoundary fallback={() => <InfoCell value={EMPTY_VALUE} label="Source" />}>
      <IncidentSourceIsland incidentId={incidentId} />
    </ContentErrorBoundary>
  );
}

function IncidentSourceIsland({ incidentId }: { incidentId: string }) {
  return (
    <LoadingSuspense label="Loading the source" className="contents">
      <IncidentSourceReader incidentId={incidentId} />
    </LoadingSuspense>
  );
}

function IncidentSourceReader({ incidentId }: { incidentId: string }) {
  if (useLoadingScope()) return <InfoCell value="" label="Source" />;
  return <IncidentSourceLive incidentId={incidentId} />;
}

function IncidentSourceLive({ incidentId }: { incidentId: string }) {
  const { insight } = useLazyLoadQuery<SourceQueryType>(
    incidentIntervalCellSourceQuery,
    { id: incidentId },
    { fetchPolicy: 'store-or-network' },
  );
  return <InfoCell value={labelOf(INCIDENT_SOURCE_LABELS, insight.source)} label="Source" />;
}
