'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { ContentErrorBoundary } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { routes } from '@/lib/routes';
import { useIncidentProfile } from '../hooks/use-incident-profile';
import { SummaryCell } from './incident-summary-cell';
import { SummaryRow } from './incident-summary-row';

/** The summary card's Profile strip on a profile's incident: the profile's name, linking to its page. */
export function IncidentProfileRow({ incidentId }: { incidentId: string }) {
  if (useWindowsMdmProfilesGate() !== 'on') return null;
  return (
    <ContentErrorBoundary fallback={() => null}>
      <IncidentProfileRowIsland incidentId={incidentId} />
    </ContentErrorBoundary>
  );
}

function IncidentProfileRowIsland({ incidentId }: { incidentId: string }) {
  return (
    <LoadingSuspense label="Loading the profile">
      <IncidentProfileRowReader incidentId={incidentId} />
    </LoadingSuspense>
  );
}

function IncidentProfileRowReader({ incidentId }: { incidentId: string }) {
  // Most incidents have no profile: the strip appears with its answer rather than holding a row for it.
  if (useLoadingScope()) return null;
  return <IncidentProfileRowQuery incidentId={incidentId} />;
}

function IncidentProfileRowQuery({ incidentId }: { incidentId: string }) {
  const profile = useIncidentProfile(incidentId);
  if (!profile) return null;
  return (
    <SummaryRow>
      <SummaryCell>
        <InfoCell
          value={
            <Link
              href={routes.monitoring.profile(profile.profileId)}
              className="text-ods-accent underline hover:text-ods-accent-hover"
            >
              {profile.name ?? 'Open profile'}
            </Link>
          }
          label="Profile"
        />
      </SummaryCell>
    </SummaryRow>
  );
}
