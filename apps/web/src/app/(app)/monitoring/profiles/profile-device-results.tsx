'use client';

import { MonitorIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { EmptyState } from '@/app/components/shared';
import { ProfileDeviceTable } from './profile-device-table';

/** The profile page's devices: the table, or, while the profile reaches no device, the empty state in its place. */
export function ProfileDeviceResults({ profileId, deviceTotal }: { profileId: string; deviceTotal: number }) {
  if (!deviceTotal)
    return (
      <EmptyState
        icon={<MonitorIcon className="size-6 text-ods-text-secondary" />}
        title="No devices yet"
        description="None of this profile's customers has a Windows device in MDM yet."
      />
    );
  return <ProfileDeviceTable profileId={profileId} />;
}
