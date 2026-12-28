'use client';

import { notFound } from 'next/navigation';
import { useFeatureFlagGate } from '@/app/hooks/use-feature-flag';
import type { FeatureFlagGate } from '@/lib/feature-flags';

/**
 * Whether OS patching exists (the `os-patching` FE flag): the OS & Updates tab, its pages and the Windows Update
 * sections of a device's OS tab. Off, none of it is drawn and no os-update operation is sent.
 */
export function useOsPatchingGate(): FeatureFlagGate {
  return useFeatureFlagGate('os-patching');
}

/**
 * An OS & Updates route's gate, on top of the Software module's: `loading` until both flags answer, and a definitive
 * "off" of either 404s (throwing while a flag is unanswered is unrecoverable, see `use-feature-flag.ts`).
 */
export function useOsPatchingPageGate(): 'loading' | 'on' {
  const software = useFeatureFlagGate('software-management');
  const os = useOsPatchingGate();
  if (software === 'off' || os === 'off') notFound();
  return software === 'on' && os === 'on' ? 'on' : 'loading';
}
