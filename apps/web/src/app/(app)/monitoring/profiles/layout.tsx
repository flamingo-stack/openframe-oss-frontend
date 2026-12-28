'use client';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { useWindowsMdmProfilesGate } from './use-windows-mdm-profiles-gate';

/**
 * The profiles' routes, by their flag: 404 when off, and while it is read the page draws its loading form and reads
 * nothing. With roles on (RBAC, CU-17tkuw6b73x) they need View on Devices, which the backend checks on the profiles'
 * reads.
 */
export default function WindowsMdmProfilesLayout({ children }: { children: ReactNode }) {
  const gate = useWindowsMdmProfilesGate();
  if (gate === 'off') return notFound();
  return (
    <AreaGate permission="DEVICES_VIEW">
      <LoadingWhen loading={gate === 'loading'}>{children}</LoadingWhen>
    </AreaGate>
  );
}
