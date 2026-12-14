'use client';

import { type ColumnDef, TruncateText, useDataTable } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { graphql } from 'react-relay';
import type { incidentProfileSettingsTableQuery } from '@/__generated__/incidentProfileSettingsTableQuery.graphql';
import { settingName } from '@/app/(app)/monitoring/profiles/profile-settings';
import { LiveTable } from '@/app/components/shared/live-table';
import { useTableGrid } from '@/app/components/shared/table-layout-scope';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { useNonSuspendingQuery } from '@/app/hooks/use-non-suspending-query';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
import type { IncidentProfile } from '../hooks/use-incident-profile';

/** The settings the profile sets: a section of the incident's page, read without holding the page for it. */
const settingsQuery = graphql`
  query incidentProfileSettingsTableQuery($id: ID!, $list: Boolean!) {
    mdmProfile(id: $id) @include(if: $list) {
      locUris
    }
  }
`;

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

/** A profile sets one setting as a rule; the table holds that row while the profile is read. */
const PROFILE_SETTINGS_SKELETON_ROWS = 1;

export function IncidentProfileSettingsTable({ profile }: { profile: IncidentProfile }) {
  const settings = useNonSuspendingQuery<incidentProfileSettingsTableQuery>(settingsQuery, {
    id: profile.profileId,
    list: true,
  });
  const hydrated = useHydrated();
  const reported = hydrated && profile.updatedAt ? formatDateTime(profile.updatedAt) : EMPTY_VALUE;
  const rows = (settings.data.mdmProfile?.locUris ?? []).map((locUri): SettingRow => ({
    locUri,
    result: profile.detail,
    reported,
  }));
  const grid = useTableGrid('incident-profile-settings');
  const table = useDataTable({ data: rows, columns, getRowId: row => row.locUri, enableSorting: false });
  // A profile deleted since, or one that sets nothing, has no settings to show; nor has a read that failed.
  if (!settings.isLoading && !rows.length) return null;

  return (
    <section data-loading-optional className="flex flex-col gap-[var(--spacing-system-m)]">
      <h2 className="text-ods-text-primary text-h2">Profile Details</h2>
      {settings.isLoading ? (
        <LiveTable columns={columns} skeletonRows={PROFILE_SETTINGS_SKELETON_ROWS} itemName="setting" {...grid} />
      ) : (
        <LiveTable table={table} skeletonRows={PROFILE_SETTINGS_SKELETON_ROWS} itemName="setting" {...grid} />
      )}
    </section>
  );
}
