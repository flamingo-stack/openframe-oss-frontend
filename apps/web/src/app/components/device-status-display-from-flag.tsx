'use client';

import { DeviceStatusDisplayProvider } from '@flamingo-stack/openframe-frontend-core/components/features';
import type { ReactNode } from 'react';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { drawsNewForm } from '@/lib/feature-flags';

/**
 * How every device view shows a device's status, from the `device-managed-status` flag: the lifecycle tag and the
 * connectivity icon when on, the look from before when off (`DeviceStatusDisplay`). Around the whole shell, so the
 * Mingo panel's pickers follow it too. Until the flags answer it is the look the answer keeps (`drawsNewForm`): the
 * lifecycle tag on SaaS, the look from before on a self-hosted tenant.
 */
export function DeviceStatusDisplayFromFlag({ children }: { children: ReactNode }) {
  const managedStatus = drawsNewForm(useFeatureFlagGate('device-managed-status'));
  return (
    <DeviceStatusDisplayProvider display={managedStatus ? 'lifecycle' : 'legacy'}>
      {children}
    </DeviceStatusDisplayProvider>
  );
}
