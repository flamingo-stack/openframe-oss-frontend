'use client';

import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { isSaasTenantMode } from '@/lib/app-mode';

export default function WindowsMdmProfilesLayout({ children }: { children: ReactNode }) {
  const gate = useFeatureFlagGate('windows-mdm-profiles');
  if (gate === 'off' || !isSaasTenantMode()) notFound();
  return gate === 'on' ? children : null;
}
