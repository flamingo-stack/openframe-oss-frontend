'use client';

import { LoadingSuspense } from '@flamingo-stack/openframe-frontend-core/components';
import {
  type ColumnDef,
  TruncateText,
  useDataTable,
  useLoadingScope,
} from '@flamingo-stack/openframe-frontend-core/components/ui';
import Link from 'next/link';
import { graphql, useLazyLoadQuery } from 'react-relay';
import type { incidentProfileQuery as IncidentProfileQueryType } from '@/__generated__/incidentProfileQuery.graphql';
import { settingName } from '@/app/(app)/monitoring/profiles/profile-detail';
import { useProfile } from '@/app/(app)/monitoring/profiles/use-profiles';
import { useWindowsMdmProfilesGate } from '@/app/(app)/monitoring/profiles/use-windows-mdm-profiles-gate';
import { ContentErrorBoundary } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { LiveTable } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import { SummaryCell } from './incident-summary-cell';
import { SummaryRow } from './incident-summary-row';

/** The profile that raised the incident, and what the incident's device last reported for each of its profiles. */
const incidentProfileQuery = graphql`
  query incidentProfileQuery($id: ID!) {
    insight(id: $id) {
      mdmProfileId
      machine {
        mdm {
          profiles {
            profileId
            name
            detail
            updatedAt
          }
        }
      }
    }
  }
`;

/** The incident's profile and the device's last report of it; `null` for an incident no profile raised. */
function useIncidentProfile(incidentId: string) {
  const { insight } = useLazyLoadQuery<IncidentProfileQueryType>(
    incidentProfileQuery,
    { id: incidentId },
    { fetchPolicy: 'store-or-network' },
  );
  const profileId = insight.mdmProfileId;
  if (!profileId) return null;
  const report = insight.machine?.mdm?.profiles.find(profile => profile.profileId === profileId);
  return {
    profileId,
    name: report?.name ?? null,
    detail: report?.detail ?? null,
    updatedAt: report?.updatedAt ?? null,
  };
}

type IncidentProfile = NonNullable<ReturnType<typeof useIncidentProfile>>;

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

type SettingRow = { locUri: string; result: string | null; reported: string };

const columns: ColumnDef<SettingRow>[] = [
  {
    id: 'setting',
    header: 'Setting',
    size: 260,
    enableHiding: false,
    // A loading row has no setting yet (`loadingPlaceholderRows`).
    cell: ({ row }) => <TruncateText>{row.original.locUri ? settingName(row.original.locUri) : ''}</TruncateText>,
  },
  {
    id: 'result',
    header: 'Result',
    size: 260,
    cell: ({ row }) => <TruncateText>{row.original.result || EMPTY_VALUE}</TruncateText>,
  },
  { id: 'reported', header: 'Reported', size: 160, cell: ({ row }) => row.original.reported },
];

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
    <LoadingSuspense label="Loading the profile details">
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
  return profile ? <ProfileSettingsTable profile={profile} /> : null;
}

/** A profile sets one setting as a rule; the table holds that row while the profile is read. */
const PROFILE_SETTINGS_SKELETON_ROWS = 1;

function ProfileSettingsTable({ profile }: { profile: IncidentProfile }) {
  const settings = useProfile(profile.profileId);
  const hydrated = useHydrated();
  const reported = hydrated && profile.updatedAt ? formatDateTime(profile.updatedAt) : EMPTY_VALUE;
  const rows = (settings.data?.locUris ?? []).map((locUri): SettingRow => ({
    locUri,
    result: profile.detail,
    reported,
  }));
  const grid = useTableGrid('incident-profile-settings');
  const table = useDataTable({ data: rows, columns, getRowId: row => row.locUri, enableSorting: false });
  if (settings.isError || (settings.isSuccess && !rows.length)) return null;

  return (
    <section data-loading-optional className="flex flex-col gap-[var(--spacing-system-m)]">
      <h2 className="text-ods-text-primary text-h2">Profile Details</h2>
      {settings.isPending ? (
        <LiveTable columns={columns} skeletonRows={PROFILE_SETTINGS_SKELETON_ROWS} itemName="setting" {...grid} />
      ) : (
        <LiveTable table={table} skeletonRows={PROFILE_SETTINGS_SKELETON_ROWS} itemName="setting" {...grid} />
      )}
    </section>
  );
}
