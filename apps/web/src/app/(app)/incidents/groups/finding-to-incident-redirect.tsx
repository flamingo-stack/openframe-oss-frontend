'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { LoadingWhen, useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { IncidentDetailsView } from '../components/incident-details-view';
import { useIncident } from '../hooks/use-incident';
import { IncidentGroupDetailsView } from './incident-group-details-view';
import { insightGroupGlobalId } from './insight-group-route';

/**
 * A link to a finding (a notification, a Mingo record chip, an older bookmark) while incidents are grouped: the page
 * moves to the finding's incident, keeping the other params (an open Mingo dialog). A finding outside any group (one
 * recorded before grouping) keeps its own page. While the finding is read the incident's page draws its loading form.
 */
export function FindingToIncidentRedirect({ incidentId }: { incidentId: string }) {
  return (
    <LoadingSuspense label="Loading incident">
      <FindingToIncidentRedirectReader incidentId={incidentId} />
    </LoadingSuspense>
  );
}

/** The incident's page in its loading form: a finding's id names no incident, so nothing may be read with it. */
function GroupLoading({ findingId }: { findingId: string }) {
  return (
    <LoadingWhen loading>
      <IncidentGroupDetailsView groupId={findingId} />
    </LoadingWhen>
  );
}

function FindingToIncidentRedirectReader({ incidentId }: { incidentId: string }) {
  if (useLoadingScope()) return <GroupLoading findingId={incidentId} />;
  return <FindingToIncidentRedirectQuery incidentId={incidentId} />;
}

function FindingToIncidentRedirectQuery({ incidentId }: { incidentId: string }) {
  const { insightGroupId } = useIncident(incidentId);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const target = insightGroupId ? insightGroupGlobalId(insightGroupId) : null;
  useEffect(() => {
    if (!target) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set('id', target);
    params.delete('tab');
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [target, pathname, router, searchParams]);
  if (target) return <GroupLoading findingId={incidentId} />;
  return <IncidentDetailsView incidentId={incidentId} />;
}
