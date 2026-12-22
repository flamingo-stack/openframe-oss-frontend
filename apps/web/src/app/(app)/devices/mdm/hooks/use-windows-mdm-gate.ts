'use client';

import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { isSaasTenantMode } from '@/lib/app-mode';
import { type FeatureFlagGate, featureFlags } from '@/lib/feature-flags';

/**
 * Whether Windows MDM exists here: the MDM schema is SaaS only, so any other app mode is a definitive 'off' whatever
 * the `windows-mdm` flag says.
 */
export function useWindowsMdmGate(): FeatureFlagGate {
  const gate = useFeatureFlagGate('windows-mdm');
  return isSaasTenantMode() ? gate : 'off';
}

/** `useWindowsMdmGate() === 'on'` outside React (a send's context snapshot). */
export function windowsMdmEnabled(): boolean {
  return isSaasTenantMode() && featureFlags.windowsMdm.enabled();
}
