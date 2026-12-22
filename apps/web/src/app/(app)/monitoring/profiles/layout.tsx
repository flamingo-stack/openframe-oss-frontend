'use client';

import { LoadingWhen } from '@flamingo-stack/openframe-frontend-core/components/ui';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { useWindowsMdmProfilesGate } from './use-windows-mdm-profiles-gate';

/** The profiles' routes, by their gate. While it is read the page draws its loading form and reads nothing. */
export default function WindowsMdmProfilesLayout({ children }: { children: ReactNode }) {
  const gate = useWindowsMdmProfilesGate();
  if (gate === 'off') return notFound();
  return <LoadingWhen loading={gate === 'loading'}>{children}</LoadingWhen>;
}
