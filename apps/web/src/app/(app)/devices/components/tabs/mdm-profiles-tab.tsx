'use client';

import { Button, Card } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { useMemo } from 'react';
import { ProfileResultsTable } from '@/app/(app)/monitoring/profiles/profile-device-results';
import { useMachineProfiles } from '@/app/(app)/monitoring/profiles/use-profiles';
import { SectionLoadError } from '@/app/components/shared';
import { useHydrated } from '@/app/hooks/use-hydrated';
import type { MdmEnrollmentState } from '@/generated/schema-enums';
import { EMPTY_VALUE } from '@/lib/empty-value';
import { formatDateTime } from '@/lib/format-date';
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

export function MdmProfilesTab({ device }: { device: Device | null }) {
  const machineId = device?.machineId ?? '';
  const query = useMachineProfiles(machineId);
  const hydrated = useHydrated();
  const mdm = query.data;
  const rows = useMemo(
    () =>
      mdm?.profiles.map(profile => ({
        key: profile.profileId ?? profile.name,
        profileId: profile.profileId ?? null,
        machineId,
        name: profile.name,
        customer: null,
        status: profile.status,
        detail: profile.detail ?? null,
        updatedAt: profile.updatedAt ?? null,
        incidentId: profile.incidentId ?? null,
      })),
    [mdm, machineId],
  );

  return (
    <div className="flex flex-col gap-[var(--spacing-system-l)] px-[var(--spacing-system-l)]">
      {query.isError && <SectionLoadError message="Couldn't load Windows MDM." onRetry={() => void query.refetch()} />}
      {mdm ? (
        <Card variant="panel" className="p-[var(--spacing-system-m)]">
          <dl className="grid grid-cols-2 gap-[var(--spacing-system-m)] content-lg:grid-cols-3">
            <div>
              <dt className="text-ods-text-secondary text-h6">Enrollment</dt>
              <dd className="text-h4">{enrollmentLabels[mdm.state] ?? 'Unknown'}</dd>
            </div>
            <div>
              <dt className="text-ods-text-secondary text-h6">Enrolled</dt>
              <dd className="text-h4">{hydrated ? formatDateTime(mdm.enrolledAt) : EMPTY_VALUE}</dd>
            </div>
            <div>
              <dt className="text-ods-text-secondary text-h6">Last check-in</dt>
              <dd className="text-h4">{hydrated ? formatDateTime(mdm.lastCheckInAt) : EMPTY_VALUE}</dd>
            </div>
          </dl>
        </Card>
      ) : (
        query.isSuccess && <p className="text-ods-text-secondary">Windows MDM enrollment status is unavailable.</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-[var(--spacing-system-s)]">
        <h2 className="text-h3">Configuration Profiles</h2>
        <Button href={routes.monitoring.root({ tab: 'profiles' })} variant="outline">
          Manage Profiles
        </Button>
      </div>
      <ProfileResultsTable rows={rows} loading={query.isPending} showProfile />
    </div>
  );
}
