'use client';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import { ContentErrorBoundary } from '@/app/components/shared';
import { INCIDENT_RECORD } from '@/app/components/shared/page-records';
import { useRequiredIdParam } from '@/app/hooks/use-required-id-param';
import { routes } from '@/lib/routes';
import { IncidentDetailsView } from '../components/incident-details-view';
import { FindingToIncidentRedirect } from '../groups/finding-to-incident-redirect';
import { IncidentGroupDetailsView } from '../groups/incident-group-details-view';
import { isInsightGroupId } from '../groups/insight-group-route';
import { useIncidentGroupsGate, useIncidentsGate } from '../hooks/use-incidents-gate';

export default function IncidentDetailsPage() {
  const gate = useIncidentsGate();
  const groupsGate = useIncidentGroupsGate();
  // A missing `?id=` goes back to the list instead of asking the API for "".
  const id = useRequiredIdParam(routes.incidents.list);
  // The id names a grouped incident (`InsightGroup.id`) or a finding (`Insight.id`).
  const grouped = id !== null && isInsightGroupId(id);

  // Same gate as the list: only a definitive "off" 404s (`notFound()` throws — see `use-feature-flag.ts`). A grouped
  // incident needs `incident-groups` on top of it.
  if (gate === 'off' || (grouped && groupsGate === 'off')) {
    notFound();
  }
  if (id === null) {
    return null;
  }

  // While a flag is unanswered the page draws itself in a loading scope: each part its own skeleton.
  // Keyed by id: a finding's link lands on this page again (and may send the user on to its incident), so each record is
  // a visit of its own, read under a new retry key (`useRetryKey`).
  return (
    <ContentErrorBoundary
      key={id}
      title="Incident"
      message="Couldn't load this incident."
      listHref={routes.incidents.list}
      record={INCIDENT_RECORD}
    >
      <LoadingWhen loading={groupsGate === 'loading'}>
        {grouped ? (
          <IncidentGroupDetailsView groupId={id} />
        ) : groupsGate === 'on' ? (
          <FindingToIncidentRedirect incidentId={id} />
        ) : (
          <IncidentDetailsView incidentId={id} />
        )}
      </LoadingWhen>
    </ContentErrorBoundary>
  );
}
