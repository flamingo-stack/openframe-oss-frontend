'use client';

import { normalizeOSType } from '@flamingo-stack/openframe-frontend-core';
import { MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { Button } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { formatRelativeTime } from '@flamingo-stack/openframe-frontend-core/utils';
import { DetailPanel, DetailRow } from '@/app/(app)/monitoring/profiles/detail-panel';
import { MachineProfileResults } from '@/app/(app)/monitoring/profiles/machine-profile-results';
import type { ProfileResultRow } from '@/app/(app)/monitoring/profiles/profile-device-results';
import { useMachineProfiles } from '@/app/(app)/monitoring/profiles/use-profiles';
import { EmptyState, SectionLoadError } from '@/app/components/shared';
import { InfoCell } from '@/app/components/shared/info-cell';
import { useHydrated } from '@/app/hooks/use-hydrated';
import { MdmEnrollmentState } from '@/generated/schema-enums';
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
  NOT_IN_SCOPE: 'Out of scope',
  NOT_SUPPORTED: 'Not supported',
  OTHER_MDM: 'Managed by another MDM',
  WIPED: 'Wiped',
} satisfies Record<MdmEnrollmentState, string>;

type Unsupported = { title: string; description: string };

const MACOS: Unsupported = {
  title: "macOS can't enroll in MDM yet",
  description: "Apple MDM comes later: profiles, disk encryption, Lock and Wipe aren't available on Macs.",
};

/** Why this device has no MDM, when it cannot have one; `null` for a device that can enroll. */
function unsupportedReason(device: Device, state: string | undefined): Unsupported | null {
  if (normalizeOSType(device.osType) === 'MACOS') return MACOS;
  if (state === MdmEnrollmentState.OTHER_MDM)
    return {
      title: 'Another MDM manages this device',
      description: "So OpenFrame doesn't enroll it: profiles, Lock and Wipe aren't available.",
    };
  if (state !== MdmEnrollmentState.NOT_SUPPORTED) return null;
  if ([device.osVersion, device.operating_system].some(name => name && /server/i.test(name)))
    return {
      title: "Windows Server can't enroll in MDM",
      description: "Profiles, disk encryption, Lock and Wipe aren't available.",
    };
  return {
    title: "Windows Home can't enroll in MDM",
    description: 'Profiles, disk encryption, Lock and Wipe need Windows Pro, Enterprise or Education.',
  };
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
  const unsupported = device && unsupportedReason(device, mdm?.state);

  if (unsupported)
    return (
      <EmptyState
        icon={<MonitorIcon className="size-6 text-ods-text-secondary" />}
        title={unsupported.title}
        description={unsupported.description}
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
              <InfoCell value={enrollmentLabels[mdm.state] ?? 'Unknown'} label="MDM" />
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
