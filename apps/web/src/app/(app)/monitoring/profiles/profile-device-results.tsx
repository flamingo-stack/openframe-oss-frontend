'use client';

import { MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { EmptyState } from '@/app/components/shared';
import { ProfileDeviceTable } from './profile-device-table';

/** The profile page's devices: the table, or, while the profile reaches no device, the empty state in its place. */
export function ProfileDeviceResults({
  profileId,
  customerIds,
  deviceTotal,
}: {
  profileId: string;
  customerIds: readonly string[];
  deviceTotal: number;
}) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-m)]">
      <h2 className="text-ods-text-secondary text-h5">Devices</h2>
      {deviceTotal ? (
        <ProfileDeviceTable profileId={profileId} customerIds={customerIds} />
      ) : (
        <EmptyState
          icon={<MonitorIcon className="size-6 text-ods-text-secondary" />}
          title="No devices yet"
          description="None of this profile's customers has a Windows device in MDM yet."
        />
      )}
    </section>
  );
}
