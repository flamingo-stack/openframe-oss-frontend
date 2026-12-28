'use client';

import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import { isSaasTenantMode } from '@/lib/app-mode';
import { type FeatureFlagGate, featureFlags } from '@/lib/feature-flags';

/**
 * Whether Windows configuration profiles exist here: the MDM profile API is saas-api only, so any other app mode
 * is a definitive 'off' whatever the `windows-mdm-profiles` flag says.
 */
export function useWindowsMdmProfilesGate(): FeatureFlagGate {
  const gate = useFeatureFlagGate('windows-mdm-profiles');
  return isSaasTenantMode() ? gate : 'off';
}

/** `useWindowsMdmProfilesGate() === 'on'` outside React (a send's context snapshot). */
export function windowsMdmProfilesEnabled(): boolean {
  return isSaasTenantMode() && featureFlags.windowsMdmProfiles.enabled();
}
