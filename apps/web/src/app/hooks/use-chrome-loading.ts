'use client';

import { FAIL_OPEN_AFTER_MS, useFailOpen } from './use-fail-open';
import { useFeatureFlagsReady } from './use-feature-flag';
import { useNavigationPermissionsLoading } from './use-navigation-flags';

/**
 * Whether the shell's sidebar and header still draw their placeholders: until the flags and, with roles on, the
 * permissions `/me` lists have answered, since the entries follow both, and for as long as the shell itself is
 * `waiting` on something of its own (the onboarding progress). Bounded: after `FAIL_OPEN_AFTER_MS` they draw what
 * they have.
 */
export function useChromeLoading(waiting: boolean): boolean {
  const flagsReady = useFeatureFlagsReady();
  // RBAC: without this wait an entry the person cannot open shows for a moment, then leaves.
  const permissionsLoading = useNavigationPermissionsLoading();
  return useFailOpen(!flagsReady || permissionsLoading || waiting, FAIL_OPEN_AFTER_MS);
}
