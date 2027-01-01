'use client';

import { PageLayout } from '@flamingo-stack/openframe-frontend-core';
import type { ReactNode } from 'react';
import { useDeviceColumnParents } from '../../hooks/use-device-column-parents';

/**
 * The flow's own page. Its own component so that the device level in the header's breadcrumbs is read only while it
 * is on screen: the session, mounted in its place, hands its own.
 */
export function RemoteAccessGatePage({
  deviceId,
  title,
  onBack,
  children,
}: {
  deviceId: string;
  title: string;
  onBack: () => void;
  children: ReactNode;
}) {
  useDeviceColumnParents(deviceId);
  return (
    <PageLayout
      title={title}
      className="h-full overflow-hidden px-[var(--spacing-system-l)] pb-[var(--spacing-system-l)]"
      backButton={{ label: 'Back', onClick: onBack }}
    >
      {/* Black canvas panel like the session surface itself - the state
          mockups draw every flow state inside it. */}
      {/* oxlint-disable-next-line eslint-js/no-restricted-syntax -- the bars around a picture of another screen are black in every theme */}
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto rounded-lg bg-black">
        <div className="flex w-full max-w-[420px] flex-col items-center gap-[var(--spacing-system-mf)] p-[var(--spacing-system-l)]">
          {children}
        </div>
      </div>
    </PageLayout>
  );
}
