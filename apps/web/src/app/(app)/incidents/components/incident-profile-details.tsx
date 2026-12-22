'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import { useLoadingScope } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { ContentErrorBoundary } from '@/app/components/shared';
import { TableLayoutScope } from '@/app/components/shared/table-layout-scope';
import { useIncidentProfile } from '../hooks/use-incident-profile';
import { IncidentProfileSettingsTable } from './incident-profile-settings-table';

/** A profile incident's "Profile Details": each setting of the profile, with what the device last reported. */
export function IncidentProfileDetails({ incidentId }: { incidentId: string }) {
  if (useWindowsMdmProfilesGate() !== 'on') return null;
  return (
    <ContentErrorBoundary fallback={() => null}>
      <IncidentProfileDetailsIsland incidentId={incidentId} />
    </ContentErrorBoundary>
  );
}

function IncidentProfileDetailsIsland({ incidentId }: { incidentId: string }) {
  return (
    <LoadingSuspense label="Loading the profile details" className="contents">
      <IncidentProfileDetailsReader incidentId={incidentId} />
    </LoadingSuspense>
  );
}

function IncidentProfileDetailsReader({ incidentId }: { incidentId: string }) {
  // Most incidents have no profile: the section appears with its answer rather than holding a place for it.
  if (useLoadingScope()) return null;
  return <IncidentProfileDetailsQuery incidentId={incidentId} />;
}

function IncidentProfileDetailsQuery({ incidentId }: { incidentId: string }) {
  const profile = useIncidentProfile(incidentId);
  if (!profile) return null;
  return (
    <TableLayoutScope>
      <IncidentProfileSettingsTable profile={profile} />
    </TableLayoutScope>
  );
}
