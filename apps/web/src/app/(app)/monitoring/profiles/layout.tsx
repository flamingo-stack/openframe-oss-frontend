'use client';

import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { useWindowsMdmProfilesGate } from './use-windows-mdm-profiles-gate';

export default function WindowsMdmProfilesLayout({ children }: { children: ReactNode }) {
  const gate = useWindowsMdmProfilesGate();
  if (gate === 'off') notFound();
  return gate === 'on' ? children : null;
}
