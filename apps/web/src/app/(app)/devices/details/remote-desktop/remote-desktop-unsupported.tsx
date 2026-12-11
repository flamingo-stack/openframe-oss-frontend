'use client';

import { NoData, PageLayout } from '@flamingo-stack/openframe-frontend-core';
import { MonitorOffIcon } from '@flamingo-stack/openframe-frontend-core/components/icons-v2';
import { useDeviceColumnParents } from '@/app/(app)/devices/hooks/use-device-column-parents';
import { REMOTE_DESKTOP_TITLE } from './remote-desktop-title';

/**
 * Remote Desktop's dead end on a phone-sized window (with the approval flow on). Its own component: the device level
 * in the header's breadcrumbs is read only here (CU-17tkuw6dnq7).
 */
export function RemoteDesktopUnsupported({ deviceId, onBack }: { deviceId: string; onBack: () => void }) {
  useDeviceColumnParents(deviceId);
  return (
    <PageLayout
      title={REMOTE_DESKTOP_TITLE}
      className="h-full overflow-hidden px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      backButton={{ label: 'Back', onClick: onBack }}
    >
      <div className="flex min-h-0 flex-1 items-center justify-center">
        <NoData icon={<MonitorOffIcon />} description="Remote desktop is not supported on mobile devices." />
      </div>
    </PageLayout>
  );
}
