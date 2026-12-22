'use client';

import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { AreaGate } from '@/app/components/access/area-gate';
import { useWindowsMdmProfilesGate } from './use-windows-mdm-profiles-gate';

/** Behind its flag (404 when off), and with roles on View on Devices, which the backend checks on the profiles' reads. */
export default function WindowsMdmProfilesLayout({ children }: { children: ReactNode }) {
  const gate = useWindowsMdmProfilesGate();
  if (gate === 'off') notFound();
  return gate === 'on' ? <AreaGate permission="DEVICES_VIEW">{children}</AreaGate> : null;
}
