'use client';

import { normalizeOSType } from '@flamingo-stack/openframe-frontend-core';
import { MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { MAC_OS_MDM_NOTICE, mdmCardStatus, mdmNotice } from '@/app/(app)/devices/mdm/utils/mdm-presentation';
import { DetailPanel } from '@/app/(app)/monitoring/profiles/detail-panel';
import { DetailRow } from '@/app/(app)/monitoring/profiles/detail-row';
import { MachineProfileResults } from '@/app/(app)/monitoring/profiles/machine-profile-results';
import type { ProfileResultRow } from '@/app/(app)/monitoring/profiles/profile-result-row';
import { useMachineProfiles } from '@/app/(app)/monitoring/profiles/use-profiles';
import { EmptyState, SectionLoadError } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useHydrated } from '@/app/hooks/use-hydrated';
import type { MdmEnrollmentState } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDate } from '@/lib/format-date';
import { routes } from '@/lib/routes';
import type { Device } from '../../types/device.types';

const enrollmentLabels: Readonly<Partial<Record<string, string>>> = {
  MANAGED: 'Enrolled',
  UNENROLLED: 'Not enrolled',
  PENDING: 'Pending',
  LEAVING: 'Removing enrollment',
  REMOVED: 'Enrollment removed',
  NOT_SUPPORTED: 'Not supported',
  OTHER_MDM: 'Managed by another MDM',
  WIPED: 'Wiped',
} satisfies Record<MdmEnrollmentState, string>;

/**
 * `mdmCardStatus` draws no value for the statuses whose design has no card (pending, leaving, removed), and there is
 * no status before enrollment; this tab still draws the card for them, so they keep their enrollment state's name.
 */
function enrollmentValue({ status, state }: { status?: string | null; state: string }): string {
  return (status ? mdmCardStatus(status) : null) ?? enrollmentLabels[state] ?? 'Unknown';
}

function windowsVersion(device: Device): string | null {
  if (!device.osVersion) return null;
  return device.osBuild ? `${device.osVersion} · build ${device.osBuild}` : device.osVersion;
}

export function MdmProfilesTab({ device }: { device: Device | null }) {
  const isMac = normalizeOSType(device?.osType) === 'MACOS';
  const machineId = isMac ? '' : (device?.machineId ?? '');
  const query = useMachineProfiles(machineId);
  const hydrated = useHydrated();
  const mdm = query.data;
  const rows = mdm?.profiles.map((profile, index): ProfileResultRow => ({
    // A built-in profile has no id, and two can share a name.
    key: profile.profileId ?? `${profile.name}:${index}`,
    profileId: profile.profileId ?? null,
    machineId,
    name: profile.name,
    customer: null,
    status: profile.status,
    detail: profile.detail ?? null,
    updatedAt: profile.updatedAt ?? null,
    incidentId: profile.incidentId ?? null,
  }));
  // NOT_SUPPORTED and OTHER_MDM are spelled alike in both enums, so the state stands in for a status the backend
  // left unset.
  const unsupported = isMac ? MAC_OS_MDM_NOTICE : mdm && mdmNotice({ ...mdm, status: mdm.status ?? mdm.state });

  if (unsupported)
    return (
      <EmptyState
        icon={<MonitorIcon className="size-6 text-ods-text-secondary" />}
        title={unsupported.title}
        description={unsupported.body}
      />
    );

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)] px-[var(--spacing-system-l)]">
      {query.isError && <SectionLoadError message="Couldn't load Windows MDM." onRetry={() => void query.refetch()} />}
      <section className="flex flex-col gap-[var(--spacing-system-m)]">
        <h2 className="text-h5">Enrollment</h2>
        {mdm ? (
          <DetailPanel>
            <DetailRow>
              <InfoCell value={enrollmentValue(mdm)} label="MDM" />
              <InfoCell value={hydrated ? formatDate(mdm.enrolledAt) : EMPTY_VALUE} label="Enrolled on" />
              <InfoCell
                value={hydrated && mdm.lastCheckInAt ? formatRelativeTime(mdm.lastCheckInAt) : EMPTY_VALUE}
                label="Last MDM check-in"
              />
            </DetailRow>
            {device && (
              <DetailRow>
                <InfoCell value={windowsVersion(device)} label="Windows" />
              </DetailRow>
            )}
          </DetailPanel>
        ) : (
          query.isSuccess && <p className="text-ods-text-secondary">Windows MDM enrollment status is unavailable.</p>
        )}
      </section>
      <section className="flex flex-col gap-[var(--spacing-system-m)]">
        <div className="flex flex-wrap items-center justify-between gap-[var(--spacing-system-s)]">
          <h2 className="text-h5">Profiles on this device</h2>
          <Button href={routes.monitoring.profiles} variant="outline" size="small">
            Manage Profiles
          </Button>
        </div>
        <MachineProfileResults rows={rows} loading={query.isPending && Boolean(machineId)} />
      </section>
    </div>
  );
}
